"""Royal Enfield dealer DMS (Microsoft Dynamics 365, royalenfield.operations.dynamics.com, company REIN) - weekly MRP list.

29b (Sam 2026-12-19 "part master ka ek option he jisme sabhi part numbers with MRP milta he", "server pe hi karna he automatically"):
  Parts workspace > Spare master > Open in Microsoft Office > Export to Excel: every RE part with MRP, NDP, GST, MOQ, model family.
  The .xlsx is saved as data/royal_enfield/mrp/re_dms_spare_master_<date>.xlsx; the Royal Enfield EPC sync (royal_enfield.py read_mrp)
  takes the newest file there as its MRP list (columns Material Code + MRP), reports the changes and the app gets the new MRPs.
Login: RE_DMS_USER, RE_DMS_PASS from .env (Microsoft sign-in). The browser profile is kept in data/re_dms/browser with
  "Stay signed in", so most weeks no sign-in is needed. If Microsoft asks for a code, Sam types it on the same small Enter code
  page TVS uses (link by email); if it asks to approve on the Authenticator app, the email says which number to tap.
  The code / approval is never read or guessed by this tool.
Only reads and exports: no save, post or delete button is ever touched. Inventory check (other dealers' stock) is not opened.
Probe (read only, no export): python sync.py re_dms --probe  -> logs in and says what Microsoft asked for.
"""
import os, re, glob, time, logging
from common import env, data_dir, load_json, save_json, today, Report

log = logging.getLogger('brand_sync.re_dms')
BASE = env('RE_DMS_BASE', 'https://royalenfield.operations.dynamics.com').rstrip('/')
WORKSPACE = f"{BASE}/?whr={env('RE_DMS_WHR', 'rebridge.co.in')}&cmp={env('RE_DMS_COMPANY', 'REIN')}&mi={env('RE_DMS_WORKSPACE', 'PwcPartsWorkspace')}"
TILE = env('RE_DMS_TILE', 'Spare master')
BUSY = "Please wait. We're processing your request."
CODE_BOX = '#idTxtBx_SAOTCC_OTC, input[name="otc"]'
PUSH_NO = '#idRichContext_DisplaySign'
PUSH_HINTS = ['text=Approve sign in request', '#idDiv_SAOTCAS_Title']
PICK_PROOF = '#idDiv_SAOTCS_Proofs'


def num(v):
    try: return float(str(v).replace(',', '').replace('₹', '').strip())
    except (TypeError, ValueError): return None


class REDms:
    name = 'Royal Enfield DMS'
    pdfs = False

    def __init__(self):
        self.dir = data_dir('re_dms')
        self.state_path = os.path.join(self.dir, 'state.json')
        self.state = load_json(self.state_path, None) or {}

    def shot(self, page, name):
        p = os.path.join(data_dir('logs'), f're_dms_{name}_{today()}.png')
        try: page.screenshot(path=p)
        except Exception: pass
        return p

    @staticmethod
    def vis(page, sel):
        try: return page.locator(sel).first.is_visible()
        except Exception: return False

    @staticmethod
    def on_portal(page):
        return 'operations.dynamics.com' in page.url and page.locator("[data-dyn-controlname='NavBarDashboard']").count() > 0

    def idle(self, page, secs=300):
        end = time.time() + secs
        page.wait_for_timeout(1000)
        while time.time() < end and self.vis(page, f'text={BUSY}'):
            page.wait_for_timeout(1000)

    # ---------- Microsoft sign-in ----------
    def login(self, page, rep, probe=False):
        page.goto(WORKSPACE, wait_until='domcontentloaded', timeout=180000)
        sent_user = sent_pw = mailed = False
        state = {'user': False, 'pw': False, 't0': time.time()}
        end = time.time() + (180 if probe else 60 * int(env('RE_DMS_MFA_WAIT', '60')))
        last = ''
        while time.time() < end:
            if probe and page.url.split('?')[0] != last:
                last = page.url.split('?')[0]; print('  page:', last, flush=True)
            if self.on_portal(page):
                log.info('RE DMS: signed in'); return 'already' if not (sent_user or sent_pw or state['user'] or state['pw']) else 'password'
            if 'login.microsoftonline.com' not in page.url and 'login.live.com' not in page.url:
                # RE Bridge (rebridge.royalenfield.com): "RE Employee Login" or "Dealer Login" -> Dealer Login, then its own form
                dl = page.get_by_role('button', name=re.compile(r'Dealer Login', re.I))
                if not dl.count(): dl = page.get_by_text(re.compile(r'^\s*Dealer Login\s*$', re.I))
                if dl.count() and dl.first.is_visible():
                    dl.first.click(); page.wait_for_timeout(4000); continue
                r = self.other_form(page, probe, state)
                if r: return r
                page.wait_for_timeout(2000); continue
            for err in ('#usernameError', '#passwordError', '#idTD_Error', '#idSpan_SAOTCC_Error_OTC'):
                if self.vis(page, err):
                    msg = page.locator(err).first.inner_text().strip()
                    self.shot(page, 'login_error')
                    raise SystemExit(f'RE DMS: Microsoft sign-in error: {msg[:200]}')
            if self.vis(page, CODE_BOX):                                       # code from SMS / Authenticator
                if probe: return 'code'
                code = self.get_code(page)
                page.fill(CODE_BOX, code); page.click('#idSubmit_SAOTCC_Continue, #idSIButton9'); page.wait_for_timeout(4000); continue
            if self.vis(page, PUSH_NO) or any(self.vis(page, s) for s in PUSH_HINTS):  # approve on the Authenticator app
                if probe: return 'approve'
                if not mailed:
                    n = page.locator(PUSH_NO).first.inner_text().strip() if self.vis(page, PUSH_NO) else ''
                    from notify import send
                    send(f'Royal Enfield DMS (Microsoft) sign-in: approve it on your Authenticator app'
                         + (f', number {n}' if n else '') + '. The weekly RE MRP download is waiting.', subject='Approve RE DMS sign-in')
                    log.warning('RE DMS: waiting for approval on the Authenticator app %s', n); mailed = True
                page.wait_for_timeout(3000); continue
            if self.vis(page, PICK_PROOF):                                      # "verify your identity": pick the first way offered
                if probe: return 'choose'
                page.locator(f'{PICK_PROOF} [role="button"], {PICK_PROOF} .table').first.click(); page.wait_for_timeout(3000); continue
            if self.vis(page, 'input[name="loginfmt"]') and not sent_user:
                page.fill('input[name="loginfmt"]', env('RE_DMS_USER', required=True)); page.click('#idSIButton9')
                sent_user = True; page.wait_for_timeout(3000); continue
            if self.vis(page, 'input[name="passwd"]') and not sent_pw:
                page.fill('input[name="passwd"]', env('RE_DMS_PASS', required=True)); page.click('#idSIButton9')
                sent_pw = True; page.wait_for_timeout(4000); continue
            head = ''
            try: head = page.evaluate("() => (document.querySelector('[role=heading], .text-title, #kmsiTitle') || {}).innerText || ''").strip()
            except Exception: pass
            if self.vis(page, '#KmsiCheckboxField') or re.search(r'stay signed in', head, re.I):
                if self.vis(page, '#KmsiCheckboxField'): page.check('#KmsiCheckboxField')
                page.click('#idSIButton9'); page.wait_for_timeout(3000); continue
            # Microsoft asks once per new browser: "Do you trust rebridge.co.in?" (RE's own dealer sign-in). Continue only for that domain.
            if self.vis(page, '#idSIButton9') and re.search(r'Do you trust\s+' + re.escape(env('RE_DMS_WHR', 'rebridge.co.in')) + r'\s*\?',
                                                            page.evaluate("() => document.body.innerText"), re.I):
                page.click('#idSIButton9'); page.wait_for_timeout(3000); continue
            page.wait_for_timeout(2000)
        if probe:
            self._form = {'url': page.url.split('?')[0], 'fields': page.evaluate(self.FORM_JS)[:25],
                          'text': page.evaluate("() => document.body.innerText.replace(/\\s+/g, ' ').slice(0, 400)")}
            return 'unknown'
        raise SystemExit(f"RE DMS: sign-in did not finish in time ({self.shot(page, 'login_timeout')})")

    FORM_JS = r"""() => [...document.querySelectorAll('input, button, a[role=button]')].filter(e => e.offsetParent && e.type !== 'hidden')
      .map(e => [e.tagName.toLowerCase(), e.type || '', e.name || e.id || '', (e.placeholder || e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 40)])"""

    def other_form(self, page, probe, st):
        """29b: the dealer sign-in page after RE Bridge (not Microsoft's): user / password boxes, or a code box"""
        def box(rx):
            for sel in ('input:visible',):
                for e in page.locator(sel).all():
                    try:
                        t = ' '.join(filter(None, [e.get_attribute('type'), e.get_attribute('name'), e.get_attribute('id'), e.get_attribute('placeholder'), e.get_attribute('aria-label')])).lower()
                    except Exception:
                        continue
                    if re.search(rx, t): return e
            return None
        def submit():
            b = page.locator('button[type=submit]:visible, input[type=submit]:visible')
            if not b.count(): b = page.get_by_role('button', name=re.compile(r'log\s*in|sign\s*in|submit|continue|next|verify', re.I))
            if b.count(): b.first.click()
            else: page.keyboard.press('Enter')
            page.wait_for_timeout(4000)
        code = box(r'otp|one.?time|verification|\bcode\b')
        if code is not None and not st.get('code'):
            if probe: self._form = {'url': page.url.split('?')[0], 'fields': page.evaluate(self.FORM_JS)[:25]}; return 'code'
            code.fill(self.get_code(page)); st['code'] = True; submit(); return None
        pw = box(r'password')
        user = box(r'email|user|login|dealer|mobile|phone|\bid\b')
        if user is not None and not st['user'] and not (user.input_value() or '').strip():
            user.fill(env('RE_DMS_USER', required=True)); st['user'] = True
            if pw is None: submit()
            return None
        if pw is not None and not st['pw']:
            pw.fill(env('RE_DMS_PASS', required=True)); st['pw'] = True; submit(); return None
        if probe and time.time() - st['t0'] > 90:
            self._form = {'url': page.url.split('?')[0], 'fields': page.evaluate(self.FORM_JS)[:25]}
            return 'unknown'
        return None

    def get_code(self, page):
        from brands.tvs import OtpPage
        from notify import send_code_link
        f = os.path.join(self.dir, 'code.txt')
        if os.path.exists(f): os.remove(f)
        port = int(env('TVS_OTP_PORT', '8768'))      # the website already passes /tvs-otp/ on to this port; TVS runs at another time
        op = OtpPage(port)
        link = f"{env('TVS_OTP_LINK_BASE', f'http://SERVER-IP:{port}').rstrip('/')}/tvs-otp/{op.code}"
        log.warning('RE DMS: Microsoft sent a sign-in code. Enter it here: %s (or write it into %s)', link, f)
        send_code_link(link)
        end = time.time() + 60 * int(env('RE_DMS_MFA_WAIT', '60'))
        try:
            while time.time() < end:
                if os.path.exists(f):
                    op.otp = re.sub(r'\D', '', open(f).read()) or None; os.remove(f)
                if op.otp: return op.otp
                page.wait_for_timeout(3000)
        finally:
            op.close()
        raise SystemExit('RE DMS: sign-in code nahi mila, MRP list nahi aayi.')

    # ---------- Spare master export ----------
    def export(self, page, dest):
        tile = page.get_by_role('button', name=TILE, exact=True)
        if not tile.count():
            page.goto(WORKSPACE, wait_until='domcontentloaded', timeout=180000); self.idle(page)
        tile = page.get_by_role('button', name=TILE, exact=True).first
        tile.wait_for(state='visible', timeout=180000); tile.click(); self.idle(page)
        page.locator("input[aria-label='Material Code']").first.wait_for(timeout=180000); self.idle(page)
        page.get_by_role('button', name=re.compile(r'Open in Microsoft Office', re.I)).first.click(); page.wait_for_timeout(2000)
        item = page.get_by_role('menuitem', name=re.compile(r'^\s*Export to Excel\b', re.I)).first
        try:
            item.wait_for(state='visible', timeout=20000)
        except Exception:
            head = page.get_by_text(re.compile(r'^\s*Export to Excel\s*$', re.I)).first
            item = head.locator("xpath=following::*[self::button or @role='menuitem' or @role='button'][1]").first
        got = []
        page.on('download', lambda d: got.append(d))
        item.click()
        end, clicked = time.time() + 20 * 60, False
        while time.time() < end and not got:
            b = page.get_by_role('button', name=re.compile(r'^\s*Download\s*$', re.I))
            if not clicked and b.count() and b.first.is_visible():
                b.first.click(); clicked = True                                 # the Export to Excel dialog's Download button
            page.wait_for_timeout(1000)
        if not got:
            raise RuntimeError(f"Spare master: Export to Excel ne file nahi di ({self.shot(page, 'no_export')})")
        got[0].save_as(dest)

    @staticmethod
    def count(path):
        import openpyxl
        ws = openpyxl.load_workbook(path, read_only=True, data_only=True).active
        head, n, priced = None, 0, 0
        for r in ws.iter_rows(values_only=True):
            cells = ['' if c is None else str(c).strip() for c in r]
            if head is None:
                if any(c.lower() == 'material code' for c in cells): head = [c.lower() for c in cells]
                continue
            pc, mc = head.index('material code'), (head.index('mrp') if 'mrp' in head else None)
            if len(cells) > pc and cells[pc]:
                n += 1
                if mc is not None and len(cells) > mc and (num(cells[mc]) or 0) > 0: priced += 1
        if head is None or 'mrp' not in head:
            raise RuntimeError(f'{os.path.basename(path)}: Material Code / MRP column nahi mila')
        return n, priced

    # ---------- run ----------
    def browser(self, p):
        return p.chromium.launch_persistent_context(
            data_dir('re_dms', 'browser'), headless=env('RE_DMS_HEADLESS', '1') == '1', accept_downloads=True,
            args=['--no-sandbox', '--disable-dev-shm-usage'], viewport={'width': 1500, 'height': 900})

    def probe(self):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            ctx = self.browser(p); page = ctx.pages[0] if ctx.pages else ctx.new_page()
            try:
                print('RE DMS probe: opening', WORKSPACE, flush=True)
                how = self.login(page, None, probe=True)
                if how == 'unknown':
                    print('RE DMS: ye login page pehchana nahi:', getattr(self, '_form', None)); how = None
                if how: print({'already': 'RE DMS: pehle se signed in (saved session), koi code nahi chahiye',
                       'password': 'RE DMS: email + password se signed in, Microsoft ne koi code / approval nahi maanga',
                       'code': 'RE DMS: Microsoft sign-in code maang raha he (SMS / Authenticator code)',
                       'approve': 'RE DMS: Microsoft Authenticator app pe approve maang raha he',
                       'choose': 'RE DMS: Microsoft "verify your identity" me tarika chunne ko keh raha he'}[how])
                if getattr(self, '_form', None) and how: print('  page fields:', self._form)
                print('screenshot:', self.shot(page, 'probe'))
            finally:
                ctx.close()

    def test_export(self):
        """Login + Spare master export into data/re_dms/last_export.xlsx; prints counts and a few rows. Changes nothing else."""
        from playwright.sync_api import sync_playwright
        tmp = os.path.join(self.dir, 'last_export.xlsx')
        with sync_playwright() as p:
            ctx = self.browser(p); page = ctx.pages[0] if ctx.pages else ctx.new_page()
            page.set_default_timeout(180000)
            try:
                print('RE DMS test: login...', flush=True)
                self.login(page, None)
                print('RE DMS test: Spare master export (kuch minute lag sakte he)...', flush=True)
                t = time.time(); self.export(page, tmp)
                print(f'  file: {tmp} ({os.path.getsize(tmp) // 1024} KB, {int(time.time() - t)} s)', flush=True)
            except Exception as e:
                print('RE DMS test FAIL:', str(e)[:400], '| screenshot:', self.shot(page, 'test_fail')); return
            finally:
                ctx.close()
        import openpyxl
        ws = openpyxl.load_workbook(tmp, read_only=True, data_only=True).active
        for i, r in enumerate(ws.iter_rows(values_only=True)):
            print('  ', [c for c in r][:16])
            if i >= 4: break
        n, priced = self.count(tmp)
        print(f'RE DMS test OK: {n} rows, {priced} with MRP')

    def api_probe(self):
        """Does the DMS let this login read data straight from its OData API (/data)? Reads only."""
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            ctx = self.browser(p); page = ctx.pages[0] if ctx.pages else ctx.new_page()
            page.set_default_timeout(180000)
            try:
                self.login(page, None)
                page.wait_for_timeout(5000)
                r = page.evaluate("""async () => {
                  const out = {};
                  const get = async (u, n) => { try { const r = await fetch(u, {headers: {Accept: 'application/json'}});
                      const t = await r.text(); return [r.status, t.length, t.slice(0, n)]; } catch (e) { return ['ERR', 0, String(e)]; } };
                  const sd = await get('/data/', 50);
                  out.service = sd.slice(0, 2);
                  try {
                    const names = JSON.parse((await (await fetch('/data/', {headers: {Accept: 'application/json'}})).text())).value.map(x => x.name);
                    out.count = names.length;
                    out.match = names.filter(n => /spare|mrp|ndp|price|releasedprod|releasedproductsv2|item|part/i.test(n)).slice(0, 120);
                  } catch (e) { out.listErr = String(e).slice(0, 200); }
                  out.rp = await get("/data/ReleasedProductsV2?$top=2&cross-company=true", 1500);
                  out.cnt = await get("/data/ReleasedProductsV2/$count?cross-company=true", 50);
                  return out;
                }""")
                print('service /data/:', r.get('service'), '| entity sets:', r.get('count'), r.get('listErr', ''))
                print('matching entity names:', r.get('match'))
                print('ReleasedProductsV2 top 2:', r.get('rp'))
                print('ReleasedProductsV2 count:', r.get('cnt'))
            finally:
                ctx.close()

    def run(self, full=False, report=None):
        rep = report or Report(self.name)
        from playwright.sync_api import sync_playwright
        out = data_dir('royal_enfield', 'mrp')
        dest = os.path.join(out, f're_dms_spare_master_{today()}.xlsx')
        tmp = os.path.join(self.dir, 'last_export.xlsx')
        with sync_playwright() as p:
            ctx = self.browser(p); page = ctx.pages[0] if ctx.pages else ctx.new_page()
            page.set_default_timeout(180000)
            try:
                self.login(page, rep)
                self.export(page, tmp)
            finally:
                ctx.close()
        n, priced = self.count(tmp)
        last = int(self.state.get('count') or 0)
        if n < 1000 or (last and n < 0.7 * last):
            rep.add('MRP list nahi li', f'Spare master me sirf {n} parts (pichli baar {last}): file {tmp} me rakhi, MRP nahi badla')
            return rep, []
        os.replace(tmp, dest)
        for f in sorted(glob.glob(os.path.join(out, 're_dms_spare_master_*.xlsx')))[:-4]:   # keep the last 4 weeks
            os.remove(f)
        self.state.update({'last_run': today(), 'count': n, 'priced': priced, 'file': os.path.basename(dest)})
        save_json(self.state_path, self.state)
        rep.add('Spare master liya', f'{n} parts, {priced} ke MRP; Royal Enfield sync ise MRP list ki tarah lega ({os.path.basename(dest)})')
        return rep, []
