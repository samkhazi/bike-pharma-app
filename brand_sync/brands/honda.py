"""Honda dealer e-catalogue (honda2wheelerparts.com).

Login: HONDA_USER, HONDA_PASS from .env, plus the verification code (captcha) shown on the Honda login page.
  The code is never read or solved by this tool: the server takes a picture of the code image exactly as the
  login page shows it and puts it on a small page on this server (http://<server>:HONDA_CODE_PORT/honda-code/<code>,
  the link is logged and emailed). Sam looks at the picture and types the code there himself.
  "Remember me" is ticked and the browser profile is kept in data/honda/browser, so while Honda keeps the login
  alive no code is needed.
Data (weekly, all inside the logged-in page, using the page's own encryptAES/decryptAES):
  Service.svc/GetModelSearchData        all model codes (MODELID, MODELNAME, SERIES)
  Service.svc/GetPartseacrhjqgriddata   catPartType 2: every part with where-used (model, assembly), MRP, NS
                                        catPartType 1: accessories / service kits / oil / tools / merchandise with MRP
  For new models and changed assemblies only:
    GetAggrigateData -> ViewFillCategory -> GetIllustrationPartsJQ (ref no, qty, MRP, history flag)
    ImageHandler.ashx Factor=3.00       the diagram, 3x sharp (about 2,500 px), saved exactly as Honda serves it
    PartHistory.aspx                    old part numbers of parts marked 'H'
  BindAccKitPartList                    what is inside each kit
Only reads: no basket, order or save buttons are ever clicked.
Server update: HONDA_MRP_WEBHOOK (+ HONDA_MRP_WEBHOOK_TOKEN) gets MRP changes as JSON, like HERO_MRP_WEBHOOK.
"""
import os, re, csv, json, gzip, time, html, hashlib, secrets, logging, threading, datetime, collections
from notify import send_code_link
from common import env, data_dir, load_json, save_json, today, Report, mrp_guard, keep_gone

log = logging.getLogger('brand_sync.honda')
BASE = 'https://honda2wheelerparts.com'
SEED = env('HONDA_SEED') or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'seed', 'honda', 'seed.json.gz')
MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

JS = r"""
window.hE = v => encryptAES(String(v), secretkye, ivkey);
window.hPost = async (m, body) => {
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetch('/Service.svc/' + m, {method: 'POST', credentials: 'same-origin',
        headers: {'Content-Type': 'application/json; charset=utf-8'}, body: JSON.stringify(body)});
      if (!r.ok) throw 'HTTP ' + r.status;
      const j = await r.json();
      let d = j.d;
      if (typeof d === 'string') { try { d = decryptAES(d, secretkye, ivkey); } catch (e) {} try { d = JSON.parse(d); } catch (e) {} }
      return d;
    } catch (e) { if (k === 2) throw String(e); await new Promise(r => setTimeout(r, 3000)); }
  }
};
window.hC = (m, p) => { const b = {}; for (const k in p) b[k] = p[k] === null ? null : hE(p[k]); return hPost(m, b); };
window.hList = (d, key) => Array.isArray(d) ? d : (d && d[key]) || (d && typeof d === 'object' ? d[Object.keys(d)[0]] : null) || [];
window.hModels = async () => hList(await hC('GetModelSearchData', {SerchType: '1', SearchStr: '', PageID: 2}), 'Model');
window.hSearch = async (type) => {           // slim rows so the 289k-row answer stays small
  const d = await hC('GetPartseacrhjqgriddata', {partno: '', catPartType: type});
  const rows = hList(d, 'tbl_PartSearch');
  if (type === '2') return rows.map(r => [r.MODEL, r.MODELID, r.AGGREGATE, r.GROUPNO, r.ASSEMBLYNAME, r.ASSEMBLYID,
                                         r.PARTNO, r.DESCRIPTION, r.PRICE1, r.NS, r.QTY, r.CATEGORY, r.VEHICLE]);
  return rows.map(r => [r.ID, r.PARTNO, r.DESCRIPTION, r.PRICE1, r.VEHICLE, r.ACCTYPENAME, r.ACCTYPEID, r.NS]);
};
window.hAggs = async mid => hList(await hC('GetAggrigateData', {ModelId: mid}), 'Aggrigate');
window.hAsms = async aid => { const d = await hC('ViewFillCategory', {index: aid, Count: 4, inactive: 0, pagetype: 2});
  return (d && d.TBL_ASSEMBLY) || []; };
window.hParts = async (asm, mid) => {
  const n = {_search: false, nd: Date.now(), rows: -1, page: 1, sidx: 'Priority', sord: 'asc', Id: hE(asm), ModelId: hE(mid),
             SelDate: hE(''), svinno: hE(''), isSbom: hE(''), sbomId: hE(''), SessionDate: hE('')};
  const d = await hPost('GetIllustrationPartsJQ', n);
  window._hLab = d && d.labels;   // 19c: every number's place on the diagram (XPOINT, YPOINT, LWIDTH, LHEIGHT), as Honda's own page uses it
  return (d && d.rows || []).map(r => ({ref: r.RefNo || r.LabelText || '', pn: r.PartNo, desc: r.Description, qty: r.Qty,
    mrp: r.Price1, hist: r.History, apid: r.AssemblyPartId, apmid: r.AssPartModId, pid: r.PartId, start: r.StartDate,
    end: r.EndDate, color: r.ColorCode, ns: r.NS, remark: r.Remark}));
};
window.hKit = async id => { const d = await hC('BindAccKitPartList', {iPartID: id});
  return (d && d.BindControlData || []).map(k => [k.PARTNO, k.DESCRIPTION, k.QUANTITY]); };
0;   // end on a value: Playwright calls a script whose last value is a function (same fix as Hero 15b)
"""

HIST_JS = r"""
async () => {
  for (let i = 0; i < 60; i++) {
    if (window.$ && $('#orderList').length && $.fn.jqGrid) {
      const d = $('#orderList').jqGrid('getRowData');
      if (d.length) return d.map(r => ({pn: r.PartNo, desc: r.Description, mrp: r.PRICE1, start: r.STARTDATE, end: r.ENDDATE,
                                        both: /Left_Right_Arrow/.test(r.InterImage || '')}));
    }
    await new Promise(r => setTimeout(r, 500));
  }
  return [];
}
"""


def jdate(s):
    """'/Date(1459621800000+0530)/' -> datetime.date (India time)"""
    m = re.search(r'Date\((-?\d+)', str(s or ''))
    if not m: return None
    return (datetime.datetime.utcfromtimestamp(int(m.group(1)) / 1000) + datetime.timedelta(hours=5, minutes=30)).date()


def num(v):
    try: return float(str(v).replace(',', '').strip())
    except (TypeError, ValueError): return None


def ccof(code):
    code = code or ''
    if re.match(r'CRF1[01]00', code): return code[3:7] + 'cc'
    m = re.search(r'(\d{2,})', code)
    if code.startswith('EFS') or not m: return 'Electric'
    d = m.group(1)
    return (d[:3] if len(d) >= 4 else d) + 'cc'


def figkey(f): return [int(x) if x.isdigit() else x for x in re.split(r'(\d+)', str(f or ''))]


class CodePage:
    """Small page on the server that shows Sam the Honda login code picture; Sam types the code himself."""
    def __init__(self, port):
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
        from urllib.parse import parse_qs
        self.code = secrets.token_urlsafe(12)
        self.img, self.msg, self.answer, self.fresh = b'', 'Type the code shown below.', None, False
        me = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a): pass
            def page(self):
                b = (f'<html><head><meta name="viewport" content="width=device-width"></head>'
                     f'<body style="font-family:sans-serif;padding:24px"><h3>Enter code</h3><p>{html.escape(me.msg)}</p>'
                     f'<img src="/honda-code/{me.code}/img.png?t={time.time()}" style="border:1px solid #999;min-width:180px;image-rendering:pixelated"><br><br>'
                     f'<form method="post"><input name="code" autocomplete="off" autofocus style="font-size:24px;width:180px"> '
                     f'<button style="font-size:20px">Submit</button></form><br>'
                     f'<form method="post"><input type="hidden" name="fresh" value="1"><button>Can\'t read it, show a new code</button></form>'
                     f'</body></html>').encode()
                self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(b)
            def do_GET(self):
                p = self.path.split('?')[0].rstrip('/')
                if p == f'/honda-code/{me.code}/img.png':
                    self.send_response(200); self.send_header('Content-Type', 'image/png'); self.send_header('Cache-Control', 'no-store')
                    self.end_headers(); self.wfile.write(me.img); return
                if p != f'/honda-code/{me.code}':
                    self.send_response(404); self.end_headers(); return
                self.page()
            def do_POST(self):
                if self.path.split('?')[0].rstrip('/') != f'/honda-code/{me.code}':
                    self.send_response(404); self.end_headers(); return
                q = parse_qs(self.rfile.read(int(self.headers.get('Content-Length') or 0)).decode())
                if q.get('fresh'):
                    me.fresh = True; me.msg = 'A new code is coming. Refresh this page in 10 seconds.'
                else:
                    me.answer = (q.get('code') or [''])[0].strip() or None
                    me.msg = 'Code received, logging in. Refresh this page in 30 seconds.' if me.answer else 'The box was empty. Enter the code again.'
                self.page()
        self.srv = ThreadingHTTPServer((env('CODE_BIND', '0.0.0.0'), port), H)   # Bike Pharma server: 127.0.0.1, the website passes /honda-code/ on
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def close(self):
        self.srv.shutdown()


class Honda:
    name = 'Honda'
    pdfs = False                 # run() builds its own PDFs (only new/changed models) and Excel
    price_label = 'MRP from Honda e-catalogue'

    def __init__(self):
        self.dir = data_dir('honda')
        self.state_path = os.path.join(self.dir, 'state.json')
        self.state = load_json(self.state_path, None)
        self.seed = None
        if self.state is None:
            self.state = {'models': {}, 'asm': {}, 'mrp': {}, 'acc': {}, 'kits': {}, 'hist': {}, 'crawled': {}, 'todo': []}
            if os.path.exists(SEED):
                # 23 Oct 2026 full download (264 models, 33,509 parts, 2,686 accessories, 202 kits, old numbers):
                # the first run reports only what changed on the site after 23 Oct
                self.seed = json.load(gzip.open(SEED, 'rt', encoding='utf-8'))
                for k in ('models', 'mrp', 'acc', 'kits', 'hist'):
                    self.state[k] = self.seed[k]

    # ---------- login ----------
    def shot(self, page, name):
        p = os.path.join(data_dir('logs'), f'honda_{name}_{today()}.png')
        try: page.screenshot(path=p)
        except Exception: pass
        return p

    @staticmethod
    def logged_in(page):
        u = page.url.lower()
        if 'login' in u or 'signin' in u or page.locator('#txt_EmailAdd, #txtloginName').count():
            log.info('Honda: login form still on the page (%s)', page.url)
            return False
        try:
            page.wait_for_function("() => typeof encryptAES === 'function' && typeof secretkye !== 'undefined'", timeout=20000)
        except Exception:
            log.info('Honda: page has no encryptAES (%s)', page.url); return False
        try:
            page.evaluate(JS)
            return len(page.evaluate('() => hModels()')) > 0
        except Exception as e:
            log.warning('Honda: logged-in check failed: %s', str(e).split('\n')[0][:200])
            return False

    def open_login(self, page):
        # on the server the code picture is drawn without a real src (src = Login.aspx#), so wait for the box
        # to be on screen instead of naturalWidth; the screenshot below takes it exactly as the page shows it
        ok = "() => { const i = document.querySelector('#imgCode'); return i && i.getBoundingClientRect().width > 0 && document.readyState === 'complete' }"
        if getattr(self, '_errs_page', None) is not page:     # listen once per page (open_login runs again after each try)
            self._errs_page, self.errs = page, []
            page.on('pageerror', lambda e: self.errs.append(str(e)[:150]))
            page.on('console', lambda m: m.type == 'error' and self.errs.append(m.text[:150]))
            self.scripts = {}
            page.on('response', lambda r: r.request.resource_type == 'script' and self.scripts.__setitem__(r.url[:120], r.status))
            page.on('requestfailed', lambda r: r.resource_type == 'script' and self.scripts.__setitem__(r.url[:120], 'failed ' + str(r.failure)[:60]))
        errs = self.errs
        for t in range(3):
            try:
                # 15r: Honda's real login page is SignInNew.aspx (Login.aspx is the old one: no Retailer choice, no encryptAES)
                page.goto(BASE + env('HONDA_LOGIN_PAGE', '/SignInNew.aspx'), wait_until='domcontentloaded', timeout=90000)
                page.wait_for_function(ok, timeout=60000)
                # the page draws the code with its own imageShow() (the same as its refresh); if the picture is
                # still empty, ask the page to draw it, then wait for a real picture
                drawn = "() => { const i = document.querySelector('#imgCode'); return i && i.complete && i.naturalWidth > 0 }"
                try:
                    page.wait_for_function(drawn, timeout=10000)
                except Exception:
                    page.evaluate("() => { if (typeof imageShow === 'function') imageShow(); 0; }")
                    try:
                        page.wait_for_function(drawn, timeout=20000)
                    except Exception:
                        src = page.evaluate("() => (document.querySelector('#imgCode').getAttribute('src') || '').slice(0, 60)")
                        raise RuntimeError(f'code picture empty (src {src!r}, page errors: {"; ".join(errs[-3:]) or "none"})')
                page.wait_for_timeout(1000)
                break
            except Exception as e:
                # the code picture did not load: keep a screenshot + what the page was, then try again
                shot = self.shot(page, f'login_page_{t + 1}')
                try: where = f'{page.url} | {page.title()}'
                except Exception: where = '?'
                log.warning('Honda login page: code picture did not load (try %d/3, %s). Page: %s. Screenshot: %s',
                            t + 1, str(e).split('\n')[0], where, shot)
                if t == 2:
                    raise SystemExit(f'Honda login page ka code picture nahi khula (3 baar). Page: {where}. Screenshot: {shot}')
                page.wait_for_timeout(20000)
        # 15q: the login page asks who is logging in (Retailer / ...): pick HONDA_LOGIN_TYPE (default Retailer), as Sam does
        kind = env('HONDA_LOGIN_TYPE', 'Retailer')
        picked = page.evaluate("""k => {
          const re = new RegExp(k, 'i');
          for (const s of document.querySelectorAll('select')) {
            const o = [...s.options].find(o => re.test(o.text));
            if (o) { s.value = o.value; s.dispatchEvent(new Event('change', {bubbles: true}));
                     if (window.$) $(s).val(o.value).trigger('change'); return 'select ' + (s.id || s.name) + ' = ' + o.text.trim(); }
          }
          for (const i of document.querySelectorAll('input[type=radio]')) {
            const l = (i.labels && i.labels[0] && i.labels[0].innerText) || i.value || '';
            if (re.test(l)) { i.click(); return 'radio ' + (i.id || i.name) + ' = ' + l.trim(); }
          }
          return '';
        }""", kind)
        log.info('Honda: login type %s: %s', kind, picked or 'not found on the page')
        page.fill(self.first(page, '#txt_EmailAdd', '#txtloginName'), env('HONDA_USER', required=True))
        page.fill(self.first(page, '#txt_Password', '#txtPassword'), env('HONDA_PASS', required=True))
        if page.locator('#chkRemember').count() and not page.is_checked('#chkRemember'):
            page.check('#chkRemember')
        return page.locator('#imgCode').screenshot()      # the picture exactly as the login page shows it

    @staticmethod
    def first(page, *sels):
        for x in sels:
            if page.locator(x).count():
                return x
        return sels[0]

    def otp_step(self, page, cp, end):
        """After the code, Honda may ask for an OTP (boxes txtotp1..). Sam types it on the same link page."""
        boxes = page.locator('[id^=txtotp]')
        try:
            if not boxes.count() or not boxes.first.is_visible():
                return
        except Exception:
            return
        cp.msg = 'Honda sent an OTP to your phone / email. Enter it here and tap Submit.'
        log.warning('Honda asks for an OTP. Enter it on the same link.')
        from notify import send
        send_code_link(cp.link)
        while time.time() < end:
            if cp.answer:
                otp, cp.answer = re.sub(r'\D', '', cp.answer), None
                n = boxes.count()
                for k in range(n):
                    boxes.nth(k).fill(otp[k] if k < len(otp) else '')
                log.info('Honda: OTP mila (%d digit), verify kar raha hai', len(otp))
                page.click('#btnVerify')
                try: page.wait_for_load_state('networkidle', timeout=60000)
                except Exception: pass
                page.wait_for_timeout(4000)
                cp.msg = 'OTP sent, logging in. Refresh this page in 30 seconds.'
                return
            time.sleep(2)

    def auto_login(self, page):
        """captcha login page ke #vercode se khud bharti hai (code wahan plain hai). Password expire ho to naya
        bana ke .env me likh deti hai. Kuch bhi galat lage to False: phir purana code-page wala raasta chalta hai."""
        self.open_login(page)
        code = page.evaluate("() => (document.querySelector('#vercode')||{}).value || ''")
        if not code:
            return False
        page.type('#txtVerification', code, delay=80)
        page.click(self.first(page, '#btn_Login', '#btnEnter'))
        try: page.wait_for_load_state('networkidle', timeout=60000)
        except Exception: pass
        page.wait_for_timeout(4000)
        if page.locator('#txtNewPassword').count() and page.locator('#txtNewPassword').is_visible():
            old = env('HONDA_PASS', required=True)
            new = old + '1'
            page.fill('#txtNewPassword', new)
            page.fill('#txtConfirmPassword', new)
            page.click('#btnPassword')
            try: page.wait_for_load_state('networkidle', timeout=60000)
            except Exception: pass
            page.wait_for_timeout(4000)
            if 'home' not in page.url.lower():
                page.goto(BASE + '/Home.aspx', wait_until='domcontentloaded'); page.wait_for_timeout(3000)
            if not self.logged_in(page):
                return False
            self.save_pass(new)
            log.warning('Honda: password expire tha, naya bana ke .env me likh diya (%s)', new)
            return True
        if 'home' not in page.url.lower():
            page.goto(BASE + '/Home.aspx', wait_until='domcontentloaded'); page.wait_for_timeout(3000)
        return self.logged_in(page)

    def save_pass(self, new):
        """naya password .env me (file ka baaki sab waisa hi)"""
        try:
            from common import ROOT
            p = os.path.join(ROOT, '.env')
            t = open(p, encoding='utf-8').read()
            open(p, 'w', encoding='utf-8').write(re.sub(r'(?m)^HONDA_PASS=.*$', 'HONDA_PASS=' + new, t))
        except Exception as e:
            log.warning('Honda: .env me naya password likhne me dikkat: %s', e)

    def login(self, page):
        page.goto(BASE + '/Home.aspx', wait_until='domcontentloaded')
        page.wait_for_timeout(3000)
        if self.logged_in(page):
            log.info('Honda: still logged in (saved browser profile)'); return
        said = []
        if env('HONDA_AUTO_CODE', '1') != '0':        # captcha khud bhar ke dekho, mail tabhi jab na ho
            for t_ in range(2):
                if self.auto_login(page):
                    log.info('Honda login ok (captcha khud bhari)'); return
                log.warning('Honda: auto captcha try %d fail, agli koshish', t_ + 1)
        page.on('dialog', lambda d: (said.append(d.message), d.dismiss()))
        port = int(env('HONDA_CODE_PORT', '8766'))
        cp = CodePage(port)
        cp.img = self.open_login(page)
        link = f"{env('HONDA_CODE_LINK_BASE', f'http://SERVER-IP:{port}').rstrip('/')}/honda-code/{cp.code}"
        wait = int(env('HONDA_CODE_WAIT', '180'))
        cp.link = link
        msg = (f'Honda needs the login code. Open this link and type the code shown:\n{link}\n\n'
               f'Waiting up to {wait} minutes.')
        log.warning(msg)
        send_code_link(link)
        end = time.time() + 60 * wait
        try:
            while time.time() < end:
                if cp.fresh:
                    cp.fresh = False
                    cp.img = self.open_login(page); cp.msg = 'New code. Type the code shown below.'
                if cp.answer:
                    code, cp.answer = cp.answer, None
                    said.clear()
                    log.info('Honda: code mila (%d akshar), login kar raha hai', len(code))
                    page.fill('#txtVerification', code)
                    net = []
                    def seen(r):
                        try:
                            if r.request.method == 'POST' or r.status >= 300:
                                net.append(f'{r.request.method} {r.url.split("?")[0][-60:]} {r.status}')
                        except Exception: pass
                    page.on('response', seen)
                    try:   # what the page's own checks say before Enter (CheckLoginText decides if SubmitLogin runs)
                        pre = page.evaluate("() => { let c; try { c = typeof CheckLoginText === 'function' ? CheckLoginText() : 'none'; } catch (e) { c = 'error: ' + e; }"
                                            " return 'CheckLoginText=' + c + ', SubmitLogin=' + typeof SubmitLogin + ', encryptAES=' + typeof encryptAES }")
                    except Exception as e:
                        pre = f'check failed: {e}'
                    log.info('Honda: before Enter: %s', pre)
                    try:   # SubmitLogin needs the page's encryptAES (from one of its script files): give it time to load
                        page.wait_for_function("() => typeof encryptAES === 'function'", timeout=30000)
                    except Exception:
                        log.warning('Honda: encryptAES never loaded. Scripts: %s',
                                    ' ; '.join(f'{u} {st}' for u, st in self.scripts.items()) or 'none seen')
                    page.click(self.first(page, '#btn_Login', '#btnEnter'))
                    try: page.wait_for_load_state('networkidle', timeout=60000)
                    except Exception: pass
                    page.wait_for_timeout(4000)
                    self.otp_step(page, cp, end)
                    page.remove_listener('response', seen)
                    try:
                        lbl = page.evaluate("() => { const e = document.querySelector('#lblmessage'); return e ? e.innerText.trim() : '' }")
                    except Exception:
                        lbl = ''
                    log.info('Honda: after Enter: %s | requests: %s | message: %s | page errors: %s', page.url,
                             ' ; '.join(net[:8]) or 'none', lbl or 'none', ' ; '.join(self.errs[-3:]) or 'none')
                    if 'home' not in page.url.lower():
                        page.goto(BASE + '/Home.aspx', wait_until='domcontentloaded'); page.wait_for_timeout(3000)
                    if self.logged_in(page):
                        cp.msg = 'Logged in. You can close this page.'
                        log.info('Honda login ok'); return
                    why = ' / '.join(said)
                    if not why:
                        # no alert: say what the page shows (its own message label, address, title)
                        try:
                            lbl = page.evaluate("() => [...document.querySelectorAll('#lblmessage, .error, .alert, [id*=lblMsg], [id*=lblError]')].map(e => e.innerText.trim()).filter(Boolean).join(' / ')")
                            why = f"{lbl or 'koi message nahi'} | page: {page.url} | {page.title()}"
                        except Exception as e:
                            why = f'login nahi hua ({e})'
                    self.shot(page, 'login_try')
                    if re.search(r'password|user|email|invalid user|not exist|blocked|lock', why, re.I) and not re.search(r'code|verification|captcha', why, re.I):
                        cp.msg = f'Honda said: {why}. Check HONDA_USER / HONDA_PASS in .env.'
                        raise SystemExit(f'Honda login failed: {why}. HONDA_USER / HONDA_PASS check karo.')
                    log.warning('Honda: login nahi hua (%s). Naya code link pe hai.', why)
                    cp.img = self.open_login(page)
                    cp.msg = f'Wrong code ({why}). Type the new code below.'
                time.sleep(2)
        finally:
            cp.close()
        raise SystemExit(f'Honda: {wait} minute me code nahi mila, sync nahi chala.')

    # ---------- reading ----------
    def ensure_session(self, page):
        if 'home.aspx' not in page.url.lower():
            page.goto(BASE + '/Home.aspx', wait_until='domcontentloaded'); page.wait_for_timeout(2000)
        page.evaluate(JS)

    def img_path(self, h):
        return os.path.join(data_dir('honda', 'img'), h + '.jpg')

    def asm_path(self, mid, aid):
        return os.path.join(data_dir('honda', 'asm'), f'{mid}_{aid}.json')

    def history(self, ctx, rows):
        """old part numbers for parts marked 'H' that we don't know yet (PartHistory.aspx, read only)"""
        need = [r for r in rows if r.get('hist') == 'H' and r['pn'] not in self.state['hist']]
        if not need:
            return
        hp = ctx.new_page()
        try:
            for r in need:
                d = jdate(r.get('start'))
                url = (f"{BASE}/PartHistory.aspx?ID={r['apid']}&ModelID={r['mid']}&STARTDATE={d.strftime('%d-%b-%Y') if d else ''}"
                       f"&AssemblyPartMODID={r.get('apmid') or 0}&pId={r['pid']}&Type=Part&HType=Multi")
                try:
                    hp.goto(url, wait_until='domcontentloaded')
                    h = hp.evaluate(HIST_JS)
                except Exception as e:
                    log.warning('history %s: %s', r['pn'], e); continue
                olds = [x for x in h if x['pn'] and x['pn'] != r['pn']]
                self.state['hist'][r['pn']] = [[x['pn'], x['desc'], num(x['mrp']), x['start'], (x['end'] or '').strip(), x['both']] for x in olds]
                time.sleep(0.3)
        finally:
            hp.close()

    def crawl_model(self, page, ctx, code, mid, meta):
        """all assemblies of one model: parts with ref no + 3x diagram, saved under data/honda/asm and img"""
        self.ensure_session(page)
        aggs = page.evaluate('m => hAggs(m)', mid)
        asms = []
        for a in aggs:
            lst = page.evaluate('a => hAsms(a)', a['ID'])
            for k in range(2):
                if lst:
                    break
                # session lost its place (e.g. after the big part list) - reopen and ask again
                page.goto(BASE + '/Home.aspx', wait_until='domcontentloaded'); page.wait_for_timeout(3000 + 4000 * k); page.evaluate(JS)
                page.evaluate('m => hAggs(m)', mid)
                lst = page.evaluate('a => hAsms(a)', a['ID'])
            for s in lst:
                if not s.get('INACTIVE'):
                    asms.append([a.get('CATEGORYNAME') or '', s.get('FIGNO') or '', (s.get('CATEGORYNAME') or '').strip(), s['ID']])
        if aggs and not asms:
            raise RuntimeError(f'Honda {code}: assemblies list empty (session issue) - will retry next run')
        out, allrows = [], []
        before = {a[3]: a[4] for a in (self.state['crawled'].get(code) or {}).get('asms', [])}
        newpic = set((self.state['crawled'].get(code) or {}).get('newpic', []))
        for agg, fig, name, aid in asms:
            rows = page.evaluate('([a, m]) => hParts(a, m)', [aid, mid])      # also tells the server which diagram to serve
            r = page.request.get(f'{BASE}/ImageHandler.ashx?Type=Part&PartId=-1,&Factor=3.00&time={aid}_{int(time.time() * 1000)}', timeout=120000)
            h = ''
            if r.ok and len(r.body()) > 3000 and (r.headers.get('content-type') or '').startswith('image'):
                b = r.body(); h = hashlib.sha1(b).hexdigest()[:20]
                p = self.img_path(h)
                if not os.path.exists(p): open(p, 'wb').write(b)          # bytes exactly as Honda serves them
            for x in rows: x['mid'] = mid
            save_json(self.asm_path(mid, aid), {'rows': keep_gone(load_json(self.asm_path(mid, aid), {}).get('rows') or [], rows), 'labels': self.labels(page), 'fetched': today()})   # 24zi: parts Honda took off stay, marked gone
            out.append([agg, fig, name, aid, h])
            if h and before.get(aid) and before[aid] != h:      # 16d: Honda changed this diagram's picture
                newpic.add(aid); log.info('Honda %s: new picture for %s %s', code, fig, name)
            allrows += rows
            time.sleep(float(env('HONDA_DELAY', '0.2')))
        self.history(ctx, allrows)
        # 24zi: a diagram Honda took off this model stays (its saved parts file), marked with the day it went
        nowa = {a[3] for a in out}
        for a in (self.state['crawled'].get(code) or {}).get('asms', []):
            if a[3] not in nowa: out.append(list(a[:5]) + [a[5] if len(a) > 5 and a[5] else today()])
        self.state['crawled'][code] = {**meta, 'mid': mid, 'asms': out, 'date': today(), 'newpic': sorted(newpic)}

    # ---------- sync ----------
    def labels(self, page):
        """19c: the numbers' places Honda sent with the last hParts: [[number, x, y, w, h], ...] in the page's picture pixels (Factor 1)"""
        raw = page.evaluate('() => window._hLab || ""')
        try:
            arr = (json.loads(raw) if isinstance(raw, str) else raw or {}).get('yourArray') or []
        except ValueError:
            return []
        out = []
        for L in arr:
            t = str(L.get('LABELTEXT') or '').strip().upper()
            try: v = [float(L[k]) for k in ('XPOINT', 'YPOINT', 'LWIDTH', 'LHEIGHT')]
            except (KeyError, TypeError, ValueError): continue
            if t and v[2] > 0 and v[3] > 0: out.append([t] + v)
        return out

    @staticmethod
    def img_size(f):
        """(w, h) of a JPEG or PNG file, or None"""
        try: b = open(f, 'rb').read(512 * 1024)
        except OSError: return None
        if b[:8] == b'\x89PNG\r\n\x1a\n' and len(b) >= 24: return int.from_bytes(b[16:20], 'big'), int.from_bytes(b[20:24], 'big')
        i = 2
        while b[:2] == b'\xff\xd8' and i + 9 < len(b):
            if b[i] != 0xFF: i += 1; continue
            mk = b[i + 1]
            if mk in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF): return int.from_bytes(b[i + 7:i + 9], 'big'), int.from_bytes(b[i + 5:i + 7], 'big')
            if mk in (0xD8, 0x01) or 0xD0 <= mk <= 0xD7: i += 2; continue
            i += 2 + int.from_bytes(b[i + 2:i + 4], 'big')
        return None

    def lab_path(self, aid):
        return os.path.join(data_dir('honda', 'labels'), f'{aid}.json')

    def labels_publish(self):
        """19c: honda/coords.json {assembly id: [w, h, [[number, x, y, w, h]]]} for the server (w, h = the picture at Factor 1)"""
        coords = {}
        for code, c in (self.state.get('crawled') or {}).items():
            for agg, fig, name, aid, h, *_ in c.get('asms') or []:
                if str(aid) in coords: continue
                L = load_json(self.asm_path(c['mid'], aid), {}).get('labels') or []
                wh = self.img_size(self.img_path(h)) if h else None
                if not L or not wh: continue
                f = 3.0 if max(x[1] + x[3] for x in L) <= wh[0] / 3 * 1.05 and max(x[2] + x[4] for x in L) <= wh[1] / 3 * 1.05 else 1.0   # the picture is read at Factor 3
                coords[str(aid)] = [round(wh[0] / f, 2), round(wh[1] / f, 2), L]
        # 19d: the uploaded diagrams (labels/<assembly id>.json: places + the size of Honda's picture at Factor 1)
        d = data_dir('honda', 'labels')
        for f in os.listdir(d):
            aid = f[:-5]
            if not f.endswith('.json') or aid in coords: continue
            x = load_json(os.path.join(d, f), {})
            if x.get('labels') and x.get('w') and x.get('h'): coords[aid] = [x['w'], x['h'], x['labels']]
        save_json(os.path.join(self.dir, 'coords.json'), coords)
        log.info('Honda: number places for %d diagrams', len(coords))
        return len(coords)

    def fill_labels(self):
        """sync.py honda --labels: the numbers' places of every diagram already downloaded (only the part list is asked again, no pictures)"""
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            ctx = p.chromium.launch_persistent_context(data_dir('honda', 'browser'), args=['--disable-dev-shm-usage', '--js-flags=--max-old-space-size=4096'], headless=env('HONDA_HEADFUL', '') == '',
                                                       viewport={'width': 1500, 'height': 900})
            page = ctx.pages[0] if ctx.pages else ctx.new_page(); page.set_default_timeout(120000)
            try:
                self.login(page); self.ensure_session(page)
                done, todo = set(), [(c['mid'], a[3]) for c in (self.state.get('crawled') or {}).values() for a in c.get('asms') or [] if not (len(a) > 5 and a[5])]
                for k, (mid, aid) in enumerate(todo, 1):
                    path = self.asm_path(mid, aid)
                    if aid in done: continue
                    d = load_json(path, None)
                    if not d or d.get('labels'): done.add(aid); continue
                    try:
                        page.evaluate('([a, m]) => hParts(a, m)', [aid, mid]); d['labels'] = self.labels(page)
                    except Exception as e:
                        log.warning('Honda labels %s_%s: %s', mid, aid, str(e)[:160]); self.ensure_session(page); continue
                    save_json(path, d); done.add(aid)
                    if k % 200 == 0: log.info('Honda labels: %d/%d', k, len(todo)); self.labels_publish()
                    time.sleep(float(env('HONDA_DELAY', '0.2')))
                # 19d: the diagrams from Sam's upload (the Honda build lists them in labels_todo.json): places + Honda's picture size at Factor 1
                up = [x for x in load_json(os.path.join(self.dir, 'labels_todo.json'), []) if str(x[1]) not in done and not os.path.exists(self.lab_path(x[1]))]
                log.info('Honda labels: %d uploaded diagrams to read', len(up))
                for k, (mid, aid) in enumerate(up, 1):
                    try:
                        page.evaluate('([a, m]) => hParts(a, m)', [str(aid), str(mid)]); L = self.labels(page)
                        r = page.request.get(f'{BASE}/ImageHandler.ashx?Type=Part&PartId=-1,&Factor=1.00&time={aid}_{int(time.time() * 1000)}', timeout=120000)
                        wh = None
                        if r.ok and (r.headers.get('content-type') or '').startswith('image'):
                            tmp = self.lab_path(aid) + '.img'; open(tmp, 'wb').write(r.body()); wh = self.img_size(tmp); os.remove(tmp)
                    except Exception as e:
                        log.warning('Honda labels %s_%s: %s', mid, aid, str(e)[:160]); self.ensure_session(page); continue
                    save_json(self.lab_path(aid), {'mid': mid, 'labels': L, 'w': wh[0] if wh else 0, 'h': wh[1] if wh else 0, 'fetched': today()})
                    if k % 200 == 0: log.info('Honda labels (upload): %d/%d', k, len(up)); self.labels_publish()
                    time.sleep(float(env('HONDA_DELAY', '0.2')))
            finally:
                ctx.close()
        return self.labels_publish()

    def probe(self):
        """19b (Sam 10 Nov: Honda's own site lights the part and its number on the diagram, both ways): what the site sends for that,
        read only, one diagram. Writes data/logs/honda_probe_<date>.txt and prints it."""
        from playwright.sync_api import sync_playwright
        out = []
        def say(*a): out.append(' '.join(str(x) for x in a)); print(out[-1], flush=True)
        with sync_playwright() as p:
            ctx = p.chromium.launch_persistent_context(data_dir('honda', 'browser'), args=['--disable-dev-shm-usage'], headless=env('HONDA_HEADFUL', '') == '',
                                                       viewport={'width': 1500, 'height': 900})
            page = ctx.pages[0] if ctx.pages else ctx.new_page(); page.set_default_timeout(120000)
            seen = []
            page.on('response', lambda r: seen.append((r.request.method, r.url[:220], r.headers.get('content-type', ''), r.status)))
            try:
                self.login(page); self.ensure_session(page)
                code = next((c for c, m in self.state['models'].items() if m.get('mid')), None)
                mid = self.state['models'][code]['mid'] if code else page.evaluate('() => hModels()')[0]['MODELID']
                aggs = page.evaluate('m => hAggs(m)', mid); asm = page.evaluate('a => hAsms(a)', aggs[0]['ID'])[0]
                say('MODEL', code, mid, 'ASM', asm.get('FIGNO'), asm.get('CATEGORYNAME'), asm['ID'])
                n = {'_search': False, 'nd': int(time.time() * 1000), 'rows': -1, 'page': 1, 'sidx': 'Priority', 'sord': 'asc'}
                raw = page.evaluate('([a, m, n]) => hPost("GetIllustrationPartsJQ", Object.assign(n, {Id: hE(a), ModelId: hE(m), SelDate: hE(""), svinno: hE(""), isSbom: hE(""), sbomId: hE(""), SessionDate: hE("")}))', [asm['ID'], mid, n])
                say('JQ KEYS', sorted((raw or {}).keys()))
                rows = (raw or {}).get('rows') or []
                say('ROW0', json.dumps(rows[0] if rows else {}, ensure_ascii=False)[:1500])
                for k, v in (raw or {}).items():
                    if k != 'rows': say('JQ', k, json.dumps(v, ensure_ascii=False)[:600])
                pid = (rows[0].get('AssemblyPartId') or rows[0].get('PartId')) if rows else -1
                for q in ['Type=Part&PartId=-1,&Factor=3.00', f'Type=Part&PartId={pid},&Factor=3.00']:
                    r = page.request.get(f'{BASE}/ImageHandler.ashx?{q}&time={asm["ID"]}_{int(time.time() * 1000)}', timeout=120000)
                    say('IMG', q, r.status, r.headers.get('content-type'), len(r.body()), r.body()[:60])
                page.goto(BASE + '/Quickreference.aspx', wait_until='domcontentloaded'); page.wait_for_timeout(5000)
                html = page.content(); say('QR PAGE', page.url, len(html))
                srcs = page.evaluate('() => [...document.scripts].map(s => s.src).filter(Boolean)')
                texts = [html] + [page.request.get(u, timeout=60000).text() for u in srcs if 'honda2wheelerparts' in u or u.startswith('/')]
                found = set()
                for t in texts:
                    found |= set(re.findall(r'Service\.svc/(\w+)', t)) | set(re.findall(r'(\w+\.ashx[^\'"\s]{0,80})', t))
                say('CALLS', sorted(found)[:80])
                for t in texts:
                    for m in re.finditer(r'(?i)(coord|hotspot|<area|imagemap|labelx|xpos|ypos|offsetx|highlight)', t):
                        say('CTX', t[max(0, m.start() - 160):m.start() + 200].replace('\n', ' ')); break
                say('NET', [x for x in seen if 'honda2wheelerparts' in x[1] and not re.search(r'\.(css|png|gif|woff2?)(\?|$)', x[1])][-40:])
            finally:
                ctx.close()
        f = os.path.join(data_dir('logs'), f'honda_probe_{today()}.txt'); open(f, 'w', encoding='utf-8').write('\n'.join(out)); print('saved', f)

    def run(self, full=False, report=None):
        rep = report or Report(self.name)
        from playwright.sync_api import sync_playwright
        built = []
        with sync_playwright() as p:
            ctx = p.chromium.launch_persistent_context(data_dir('honda', 'browser'), args=['--disable-dev-shm-usage', '--js-flags=--max-old-space-size=4096'],   # 15s: big part list crashed the tab (small /dev/shm, JS heap)
                                                       headless=env('HONDA_HEADFUL', '') == '',
                                                       viewport={'width': 1500, 'height': 900})
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            if env('HONDA_FRESH_LOGIN'):                     # test: forget the saved login, do the full login (code + OTP)
                ctx.clear_cookies(); log.info('Honda: saved login cleared (HONDA_FRESH_LOGIN)')
            page.set_default_timeout(120000)
            try:
                self.login(page)
                self.ensure_session(page)
                models = page.evaluate('() => hModels()')
                log.info('Honda: %d models, reading full part list (takes ~6 min)', len(models))
                search = page.evaluate("() => hSearch('2')")
                acc = page.evaluate("() => hSearch('1')")
                if len({r[6] for r in search}) < 0.9 * len(self.state['mrp'] or {}):
                    raise RuntimeError(f'Honda part list gave only {len(search)} rows - stopping, nothing changed')
                todo = self.merge_search(rep, models, search, full)
                save_json(self.state_path, self.state)                     # 15t: MRP / where-used kept even if a model fails below
                fails = 0
                for i, code in enumerate(todo):
                    m = self.state['models'][code]
                    log.info('Honda: downloading %s (%d/%d)', code, i + 1, len(todo))
                    try:
                        self.crawl_model(page, ctx, code, m['mid'], m)
                    except Exception as e:
                        # 15t: one model failing does not stop the run; it stays in todo for the next run
                        fails += 1
                        log.warning('Honda %s skipped: %s', code, str(e).split('\n')[0][:200])
                        rep.add('Agli baar', f'{code}: {str(e).split(chr(10))[0][:120]}')
                        if fails >= 5:
                            log.warning('Honda: 5 models failed, rest wait for the next run'); break
                        page.goto(BASE + '/Home.aspx', wait_until='domcontentloaded'); page.wait_for_timeout(3000)
                        continue
                    fails = 0
                    self.state['todo'] = [c for c in self.state['todo'] if c != code]
                    save_json(self.state_path, self.state)                 # resume here if the run stops
                    built.append(code)
                kits = self.read_kits(page, acc)
            finally:
                ctx.close()
        self.merge_acc(rep, acc, kits)
        self.labels_publish()
        self.state['last_run'] = today()
        save_json(self.state_path, self.state)
        self.write_files(rep, built)
        return rep, built

    def merge_search(self, rep, models, search, full):
        st = self.state
        first = not st['asm']
        newm = {}
        for m in models:
            c = (m.get('MODELNAME') or '').strip()
            if c and c not in newm:
                newm[c] = {'mid': m['MODELID'], 'series': (m.get('SERIES') or '').strip(), 'type': (m.get('TYPENAME') or '').strip()}
        if len(newm) < 0.8 * max(1, len(st['models'])):
            raise RuntimeError(f'Honda gave only {len(newm)} models (last time {len(st["models"])}) - stopping')
        todo = set(st.get('todo') or [])
        for c in sorted(set(newm) - set(st['models'])):
            rep.add('Naya model', f"{newm[c]['series']} {ccof(c)} [{c}]"); todo.add(c)
        for c in sorted(set(st['models']) - set(newm)):
            rep.add('Site se hata model', f"{st['models'][c].get('series')} [{c}]")
        # where-used: assembly -> parts
        asm, mrp, pm = {}, {}, collections.defaultdict(set)
        for code, mid, agg, fig, name, aid, pn, desc, price, ns, qty, cat, veh in search:
            pn = (pn or '').strip().upper()
            if not pn: continue
            k = f'{code}|{agg}|{fig}|{(name or "").strip()}'
            a = asm.setdefault(k, {'aid': aid, 'mid': mid, 'parts': set()})
            a['parts'].add(pn)
            pm[code].add(pn)
            o = mrp.get(pn)
            if not o or (o['mrp'] in (None, 0) and price):
                mrp[pn] = {'desc': (desc or '').strip(), 'mrp': num(price), 'ns': ns or ''}
        known_all = set(st['mrp'])
        if first and self.seed:
            sm = self.seed['model_parts']
            for c, ps in sorted(pm.items()):
                if c in sm and set(sm[c]) != ps:
                    add, gone = sorted(ps - set(sm[c])), sorted(set(sm[c]) - ps)
                    rep.add('Parts badle', f"{c}: +{len(add)} naye, -{len(gone)} hataye" + (f" (naye: {', '.join(add[:8])})" if add else ''))
                    todo.add(c)
        elif not first:
            for k, a in sorted(asm.items()):
                o = st['asm'].get(k)
                code = k.split('|')[0]
                if o is None:
                    if code in st['models']:
                        rep.add('Naya diagram', k.replace('|', ' - ')); todo.add(code)
                elif not o.get('gone') and set(o['parts']) - set(o.get('gone_parts') or {}) != a['parts']:   # 24zi: parts kept as gone are not Honda's now
                    op = set(o['parts']) - set(o.get('gone_parts') or {})
                    add, gone = sorted(a['parts'] - op), sorted(op - a['parts'])
                    rep.add('Parts badle', f"{k.replace('|', ' - ')}: +{len(add)} naye, -{len(gone)} hataye"
                            + (f" (naye: {', '.join(add[:8])})" if add else ''))
                    todo.add(code)
        if known_all:
            for pn in sorted(set(mrp) - known_all)[:500]:
                rep.add('Naya part number', f"{pn} {mrp[pn]['desc']} MRP {mrp[pn]['mrp']}")
        self.changes = []
        for pn, v in sorted(mrp.items()):
            o = st['mrp'].get(pn)
            if o: v['mrp'] = mrp_guard(st, rep, pn, o.get('mrp'), v['mrp'], v['desc'])
            if o and v['mrp'] is not None and o.get('mrp') is not None and abs(v['mrp'] - o['mrp']) >= 0.5:
                self.changes.append({'part_no': pn, 'old_mrp': o['mrp'], 'new_mrp': v['mrp'], 'name': v['desc']})
        for c in self.changes[:300]:
            rep.add('MRP badla', f"{c['part_no']} {c['name']}: Rs {c['old_mrp']:g} -> Rs {c['new_mrp']:g}")
        self.gone = sorted({k for k, v in st['mrp'].items() if not (v or {}).get('gone')} - set(mrp)) if known_all else []
        if self.gone:
            rep.add('Part list se hata', f'{len(self.gone)} parts (list Excel me)')
        if full:
            todo |= set(newm)
        st['models'] = newm
        # 24zi (Sam 2026-11-29 "remove nhi hona he"): a diagram or part Honda took off stays, marked gone with the day it went
        old_asm, T = st.get('asm') or {}, today()
        new_asm = {k: {'aid': a['aid'], 'mid': a['mid'], 'parts': sorted(a['parts'])} for k, a in asm.items()}
        if known_all:
            for k, o in old_asm.items():
                n = new_asm.get(k)
                if n is None: new_asm[k] = dict(o, gone=o.get('gone') or T); continue
                lost = [x for x in o.get('parts', []) if x not in set(n['parts'])]
                if lost:
                    g = dict(o.get('gone_parts') or {}); [g.setdefault(x, T) for x in lost]
                    n['parts'] = sorted(set(n['parts']) | set(lost)); n['gone_parts'] = g
            mrp = {**{pn: dict(v, gone=v.get('gone') or T) for pn, v in (st.get('mrp') or {}).items() if pn not in mrp}, **mrp}
        st['asm'] = new_asm
        st['mrp'] = mrp
        st['model_parts'] = {c: len(v) for c, v in pm.items()}
        self.where = pm
        self.search = search
        st['todo'] = sorted(c for c in todo if c in newm)
        return st['todo']

    def read_kits(self, page, acc):
        """kit contents; opening the accessories page first is what makes Honda answer BindAccKitPartList"""
        page.request.get(BASE + '/AccessoriesListing.aspx?Type=Figure&Id=1224', timeout=120000)   # same login session
        self.ensure_session(page)
        ids = sorted({r[0] for r in acc if r[0]})
        out = {}
        for i in range(0, len(ids), 50):
            part = page.evaluate('async ids => { const o = {}; for (const id of ids) { try { const k = await hKit(id); if (k.length) o[id] = k; } catch (e) {} } return o; }',
                                 ids[i:i + 50])
            out.update({str(k): v for k, v in part.items()})
        log.info('Honda: %d accessories, %d kits', len(ids), len(out))
        return out

    def merge_acc(self, rep, acc, kits):
        st = self.state
        new = {}
        for aid, pn, desc, price, sec, title, tid, ns in acc:
            pn = (pn or '').strip().upper()
            if not pn: continue
            a = new.setdefault(str(aid), {'pn': pn, 'desc': (desc or '').strip(), 'mrp': num(price), 'sec': sec or '', 'models': []})
            if title and title not in a['models']: a['models'].append(title)
        if st['acc']:
            for k, a in sorted(new.items(), key=lambda kv: kv[1]['pn']):
                o = st['acc'].get(k)
                if o: a['mrp'] = mrp_guard(st, rep, a['pn'], o.get('mrp'), a['mrp'], a['desc'])
                if not o:
                    rep.add('Naya accessory / kit', f"{a['pn']} {a['desc']} ({a['sec']}: {', '.join(a['models'][:4])}) MRP {a['mrp']}")
                elif a['mrp'] is not None and o.get('mrp') is not None and abs(a['mrp'] - o['mrp']) >= 0.5:
                    self.changes.append({'part_no': a['pn'], 'old_mrp': o['mrp'], 'new_mrp': a['mrp'], 'name': a['desc']})
                    rep.add('MRP badla (accessory)', f"{a['pn']} {a['desc']}: Rs {o['mrp']:g} -> Rs {a['mrp']:g}")
        if st['kits']:
            for k, v in sorted(kits.items()):
                o = st['kits'].get(k)
                if o is not None and sorted(map(tuple, o)) != sorted(map(tuple, v)):
                    rep.add('Kit ke andar badla', f"{new.get(k, {}).get('pn', k)} {new.get(k, {}).get('desc', '')}")
                elif o is None and k in st['acc']:
                    rep.add('Kit ke andar badla', f"{new.get(k, {}).get('pn', k)} {new.get(k, {}).get('desc', '')} (ab kit hai)")
        st['acc'], st['kits'] = new, kits
        self.push(self.changes)

    # ---------- files ----------
    def write_files(self, rep, built):
        import builders, openpyxl
        out = data_dir('output', 'Honda')
        src = f'Source: Honda e-catalogue (honda2wheelerparts.com), synced {today()}. Price column: MRP from Honda e-catalogue.'
        prices = self.prices()
        if built and env('SKIP_PDFS') != '1':     # the Bike Pharma server builds its own catalogue, no PDFs
            vs = [v for v in self.variants() if v['key'] in set(built)]
            paths = builders.build_pdfs(vs, os.path.join(out, 'PDF', 'Models'), prices, None, src)
            rep.add('Files update hui', f'{len(paths)} model PDFs (naye / badle hue models)')
        st = self.state
        where = getattr(self, 'where', None)
        if where is None:
            return
        with open(os.path.join(out, f'mrp_changes_{today()}.csv'), 'w', newline='', encoding='utf-8') as f:
            w = csv.writer(f); w.writerow(['part_no', 'old_mrp', 'new_mrp', 'name'])
            for c in self.changes: w.writerow([c['part_no'], c['old_mrp'], c['new_mrp'], c['name']])
        used = collections.defaultdict(set); asmn = collections.defaultdict(set)
        for code, mid, agg, fig, name, aid, pn, *_ in self.search:
            pn = (pn or '').strip().upper()
            used[pn].add(code); asmn[pn].add(f'{fig} {name}'.strip())
        ser = {c: f"{m['series']} {ccof(c)}" for c, m in st['models'].items()}
        wb = openpyxl.Workbook(); wb.remove(wb.active)
        def sheet(title, head, rows, widths):
            ws = wb.create_sheet(title); ws.append(head)
            for r in rows: ws.append(r)
            for i, wd in enumerate(widths): ws.column_dimensions[openpyxl.utils.get_column_letter(i + 1)].width = wd
            ws.freeze_panes = 'A2'
        sheet('All Parts A-Z', ['Part No', 'Description', 'MRP (Rs)', 'NS', 'Models', 'Model codes', 'No. of model codes', 'Assemblies', 'Purana part no.'],
              [[pn, v['desc'], v['mrp'], v['ns'], ', '.join(sorted({ser.get(c, c) for c in used[pn]}, key=figkey))[:800],
                ', '.join(sorted(used[pn])), len(used[pn]), ', '.join(sorted(asmn[pn]))[:500],
                ', '.join(h[0] for h in st['hist'].get(pn, []))] for pn, v in sorted(st['mrp'].items())],
              [16, 36, 10, 5, 50, 40, 8, 50, 18])
        sheet('Accessories & Kits', ['Part No', 'Description', 'MRP (Rs)', 'Section', 'Models', 'Kit ke andar (Part No · Naam · Qty)'],
              [[a['pn'], a['desc'], a['mrp'], a['sec'], ', '.join(a['models']), ' | '.join(f'{k[0]} · {k[1]} · {k[2]}' for k in st['kits'].get(k, []))]
               for k, a in sorted(st['acc'].items(), key=lambda kv: (kv[1]['sec'], kv[1]['pn']))],
              [18, 36, 10, 16, 40, 80])
        sheet('MRP Badla', ['Part No', 'Naam', 'Purana MRP', 'Naya MRP'],
              [[c['part_no'], c['name'], c['old_mrp'], c['new_mrp']] for c in self.changes], [16, 36, 11, 11])
        sheet('List se Hata', ['Part No'], [[pn] for pn in self.gone], [16])
        wb.save(os.path.join(out, 'Honda_All_Parts.xlsx'))
        # old <-> new, both ways
        wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Purana -> Naya'
        ws.append(['Purana Part No', 'Purana Naam', 'Purana MRP', 'Kab tak', 'Naya Part No', 'Naya Naam', 'Naya MRP', 'Dono chalte hain'])
        back = collections.defaultdict(list)
        for new, olds in sorted(st['hist'].items()):
            for o in olds:
                back[new].append(o[0])
                ws.append([o[0], o[1], o[2], o[4], new, (st['mrp'].get(new) or {}).get('desc', ''), (st['mrp'].get(new) or {}).get('mrp'), 'Haan' if o[5] else ''])
        ws2 = wb.create_sheet('Naya -> Purane')
        ws2.append(['Naya Part No', 'Naam', 'MRP', 'Purane Part No'])
        for new, olds in sorted(back.items()):
            ws2.append([new, (st['mrp'].get(new) or {}).get('desc', ''), (st['mrp'].get(new) or {}).get('mrp'), ', '.join(olds)])
        for w_ in (ws, ws2):
            w_.freeze_panes = 'A2'
            for col in 'ABCDEFGH': w_.column_dimensions[col].width = 18
        wb.save(os.path.join(out, 'Honda_Purana_Naya.xlsx'))

    def push(self, changes):
        url = env('HONDA_MRP_WEBHOOK')
        if not url or not changes:
            return
        import requests
        h = {'Content-Type': 'application/json'}
        if env('HONDA_MRP_WEBHOOK_TOKEN'): h['Authorization'] = 'Bearer ' + env('HONDA_MRP_WEBHOOK_TOKEN')
        for i in range(0, len(changes), 2000):
            r = requests.post(url, headers=h, timeout=120, data=json.dumps({'source': 'honda_ecat', 'date': today(), 'changes': changes[i:i + 2000]}))
            log.info('webhook %s: HTTP %s', url, r.status_code)

    def rebuild(self):
        """python sync.py honda --rebuild: rebuild PDFs of every downloaded model from saved data, no login"""
        import builders
        rep = Report(self.name)
        out = data_dir('output', 'Honda')
        src = f'Source: Honda e-catalogue (honda2wheelerparts.com), synced {self.state.get("last_run", "")}. Price column: MRP from Honda e-catalogue.'
        paths = builders.build_pdfs(list(self.variants()), os.path.join(out, 'PDF', 'Models'), self.prices(), None, src)
        rep.add('Files update hui', f'{len(paths)} model PDFs dobara bane')
        return rep

    # ---------- data for the PDF builder ----------
    def prices(self):
        p = {pn: v['mrp'] for pn, v in self.state['mrp'].items() if v.get('mrp')}
        p.update({a['pn']: a['mrp'] for a in self.state['acc'].values() if a.get('mrp')})
        return p

    def variants(self):
        for code, m in sorted(self.state['crawled'].items()):
            plates, starts = [], []
            for agg, fig, name, aid, h, *_ in sorted(m['asms'], key=lambda x: (0 if x[0] == 'ENGINE' else 1, figkey(x[1]))):
                d = load_json(self.asm_path(m['mid'], aid), None)
                if not d or not d['rows']:
                    continue
                rows = []
                for r in d['rows']:
                    pn = (r.get('pn') or '').strip().upper()
                    dt = jdate(r.get('start'))
                    if dt: starts.append(dt)
                    note = []
                    if self.state['hist'].get(pn): note.append('Purana: ' + ', '.join(o[0] for o in self.state['hist'][pn]))
                    if r.get('color'): note.append('Colour ' + r['color'])
                    if r.get('ns') == 'NS': note.append('NS')
                    rows.append({'sn': str(r.get('ref') or ''), 'pn': pn, 'desc': (r.get('desc') or '') + (f" ({'; '.join(note)})" if note else ''),
                                 'qty': r.get('qty')})
                img = self.img_path(h) if h else ''
                plates.append({'title': f'{fig} {name.title()}'.strip(), 'img': img if img and os.path.exists(img) else '', 'rows': rows})
            if not plates:
                continue
            d0 = min(starts) if starts else None
            series = m.get('series') or code
            yield {'brand': 'Honda', 'family': m.get('type') or 'Honda', 'model': series, 'variant': f'{series} {ccof(code)}',
                   'sku': code, 'bom': '', 'mfg': d0.strftime('%Y-%m') if d0 else '', 'vertical': (m.get('type') or '').upper(),
                   'plates': plates, 'key': code}
