// The one screen (Sam, 5 Nov): after sign in a person never picks a panel. Every panel of their login opens here in a frame
// (/p/<key>/), the panel's own sidebar is hidden (inshell.css) and its menu items are shown together in this one menu.
// A click on an item shows that panel and clicks the same item inside it, so each panel keeps working exactly as before.
'use strict';
(async () => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const post = (u, b) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b || {}) });
  const toLogin = () => { location.href = '/__gate/login'; };
  let me;
  try { const r = await fetch('/__gate/me', { cache: 'no-store' }); if (r.status === 401) return toLogin(); me = await r.json(); }
  catch { $('groups').innerHTML = '<p class="wait">Cannot reach the server. Check the internet and reload.</p>'; return; }
  // inside the customer app (Sam, 1 Dec: the app showed this front door's sign-in page): kept on this phone, so a sign-out or a
  // lost sign-in goes back to the app's own start screen (login.js), even when the phone loses this front door's cookies
  try {
    let app = me.app || '';
    if (!app && document.referrer) { const o = new URL(document.referrer).origin; if (/^(https?|capacitor):\/\/localhost(:\d+)?$/.test(o)) app = o; }
    if (app) localStorage.setItem('bs-app', app);
  } catch { /* private window */ }

  // short names for the menu headings
  const NAMES = { admin: 'Admin', cashier: 'Cashier', floor: 'Service floor', maintainer: 'Service spares', desk: 'Workshop desk', accounts: 'Accounts',
    counter: 'Counter', spares: 'Spares manager', supervisor: 'Supervisor', motolab: 'The Moto Lab', inventory: 'Inventory' };
  // the person's own panel first, the shared Inventory after it
  const list = me.panels.slice().sort((a, b) => (a.key === 'inventory') - (b.key === 'inventory'));
  // a panel the person sees only a part of has its own heading (30 Nov: the Admin panel's bill desk = "Bills", the managers'
  // sales report = "Reports"), so only the owners and the accountant see "Admin"
  const G = list.map(p => ({ key: p.key, name: p.label || NAMES[p.key] || p.name, items: [], frame: null, state: 'wait', shut: false, obs: null, t: 0 }));
  // Sam 8 Dec 10:37 PM IST: the attendance (owners: everyone; Sultan, Ganesh, Mehek: their own staff) is one more part of this
  // same menu, its pages under "Attendance" as a panel's (read from its own hidden menu, admin.js), not a second panel with its
  // own top bar and menu
  if (me.att) G.push({ key: 'att', name: 'Attendance', src: '/attendance/admin/', items: [], frame: null, state: 'wait', shut: false, obs: null, t: 0 });
  const byKey = k => G.find(g => g.key === k);
  const LAST = 'bs-last-' + me.email;
  let last = null; try { last = JSON.parse(localStorage.getItem(LAST) || 'null'); } catch { /* private window */ }
  // the front door's own pages, at the top of the menu: Vehicle number (VR Garage, Sam 27 Nov) and Catalogue (Bike Pharma's
  // Find Part with Bike Surgeon's stock, Sam 28 Nov; only once its key is set). 30 Nov (Sam): only the logins that have them
  // (the counter staff, the managers and the owners; ticks in Logins)
  const TOOLS = [];
  if (me.gaadi) TOOLS.push({ key: 'gaadi', name: 'Vehicle number', frame: null, svg: '<rect x="2.5" y="6.5" width="19" height="11" rx="2.5"/><path d="M6.5 12h2.5M11 12h2M15 12h2.5"/>' });
  if (me.cat) TOOLS.push({ key: 'cat', name: 'Find Part', frame: null, svg: '<path d="M3.5 5.5c2.6-1 5.4-1 8.5.8v13c-3.1-1.8-5.9-1.8-8.5-.8z"/><path d="M20.5 5.5c-2.6-1-5.4-1-8.5.8v13c3.1-1.8 5.9-1.8 8.5-.8z"/>' });
  // Website enquiries (Sam 2 Dec 22:22 IST): what the website's chatbot was asked for; the owners and the logins with its tick (8 Dec)
  if (me.enq != null) TOOLS.push({ key: 'enq', name: 'Website enquiries', frame: null, badge: Number(me.enq) || 0, svg: '<path d="M4 5.5h16v10.5H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>' });
  const toolOf = k => TOOLS.find(t => t.key === k);
  // the panels read this (inshell.js): without the Vehicle number page their buttons to it hide (the details stay as text)
  window.__bsTools = { gaadi: !!toolOf('gaadi') };
  let cur = (last && (toolOf(last.key) || byKey(last.key)) ? last.key : G[0] && G[0].key) || '';
  // 1 Dec (Sam, the staff login in the app: "web app lagging"): a phone opens only the panels that are used. Every panel of a
  // login open together (11 for the owner) shares the phone's one main thread, and the big ones (Inventory) drew their pages
  // there too, so the page on screen lagged. On a phone (and in the app) a panel opens when its part of the menu is opened;
  // a computer opens them all as before.
  const PHONE = (() => { try { return matchMedia('(max-width: 900px), (pointer: coarse)').matches; } catch { return false; } })();
  // Sam 11 Dec 10:59 AM IST ("jahan light network aata hai wahan open hi nahi ho raha"): on a weak network (the browser's own
  // measure: 2G / 3G speed, or data saver on) a computer also opens only the panel on screen; the others open when their part
  // of the menu is opened, so the page on screen gets the whole connection
  const SLOW = (() => { try { const c = navigator.connection; return !!(c && (c.saveData || /^(slow-2g|2g|3g)$/.test(String(c.effectiveType || '')))); } catch { return false; } })();
  if (G.length > 3 || PHONE || SLOW) G.forEach(g => { g.shut = g.key !== cur; });

  // Sam 8 Dec 9:37 PM IST: The Moto Lab in its own white and red with its logo. A Moto Lab login (its panels are only The Moto
  // Lab's) has it on every page; any other login while The Moto Lab is on screen (show). The panels read __bsML (inshell.js).
  const ML = !!me.ml, HTML = document.documentElement;
  window.__bsML = ML;
  if (ML) { HTML.classList.add('ml'); document.title = 'The Moto Lab'; }
  $('who').textContent = me.owner ? 'Owner · everything in one place' : ML ? 'The Moto Lab · your pages' : 'Your pages';
  $('mename').textContent = me.name; $('memail').textContent = me.email;
  $('av').textContent = (String(me.name || '').match(/[A-Za-z]+/g) || ['?']).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  if (me.owner) { $('logins').hidden = false; $('appcust').hidden = false; $('appdb').hidden = false; }

  // ---- the panels in frames ------------------------------------------------------------------------------------------
  const docOf = g => { try { return g.frame && g.frame.contentDocument; } catch { return null; } };
  function makeFrame(g) {
    if (g.frame) return;
    const f = document.createElement('iframe');
    f.title = g.name; f.src = (g.src || `/p/${g.key}/`) + (g.go ? '#' + g.go : ''); g.go = '';
    f.addEventListener('load', () => watch(g));
    g.frame = f; $('frames').append(f);
    if (g.key === cur) f.classList.add('show');
    arm(g);
  }
  // Sam 14 Dec 4:48 PM IST ("admin panel not open ... sab slow"): a panel whose page does not come at all (its server stuck)
  // said "Loading…" for ever; after 25 s it says so, with Try again (the page still opens by itself if it comes later)
  function arm(g) {
    clearTimeout(g.nl);
    g.nl = setTimeout(() => { if (g.state === 'wait' && !g.items.length) { g.state = 'bad'; g.msg = `${g.name} is not answering just now.`; draw(); } }, 25000);
  }
  function watch(g) {
    const d = docOf(g);
    if (!d || !d.location || d.location.pathname.startsWith('/__gate/')) return toLogin();
    if (d.documentElement) { d.documentElement.classList.toggle('bs-no-gaadi', !toolOf('gaadi')); d.documentElement.classList.toggle('bs-ctr', !!window.__bsCtr); d.documentElement.classList.toggle('bs-ml', ML); }
    if (g.obs) g.obs.disconnect();
    g.state = 'load'; read(g);
    g.obs = new MutationObserver(() => { clearTimeout(g.t); g.t = setTimeout(() => read(g), 120); });
    g.obs.observe(d.body || d.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    // a page without a menu after a while = a problem page (the panel is down or its PIN is wrong)
    setTimeout(() => { if (!g.items.length) { g.state = 'bad'; g.msg = ((docOf(g) || {}).body || {}).innerText || ''; draw(); } }, 12000);
  }
  // the panel's own menu: <aside class="side"> <nav class="navg"> <h4>group</h4> <button class="nav [on]"> icon <span>label</span> <span class="badge">
  // Sam 8 Dec 9:33 IST (his list, login by login): the items this login does not see, by panel (front-door/server MENU_HIDE)
  const HID = me.hide || {};
  function read(g) {
    const d = docOf(g); if (!d) return;
    const items = [], hid = new Set(HID[g.key] || []);
    let off = false;   // the panel shows a page that is not in this login's menu (it opens on its Today)
    d.querySelectorAll('aside.side nav.navg').forEach((nav, ni) => {
      const h = nav.querySelector('h4'); const sub = h ? h.textContent.trim() : '';
      nav.querySelectorAll('.nav').forEach((b, bi) => {
        const label = (b.querySelector('span:not(.badge)') || b).textContent.trim(); if (!label) return;
        if (hid.has(label)) { if (b.classList.contains('on')) off = true; return; }
        const badge = b.querySelector('.badge');
        const svg = b.querySelector('svg');
        items.push({ ni, bi, sub, label, on: b.classList.contains('on'), badge: badge ? badge.textContent.trim() : '', blink: !!(badge && badge.classList.contains('blink')),
          icon: svg ? svg.innerHTML : '' });
      });
    });
    // the panels draw the logo in white for the dark menu: use the same one here
    // the menu keeps its own dark logo (/__gate/logo.svg): the panels' logos are drawn for their dark sidebars (28 Nov: white menu)
    const sig = JSON.stringify(items);
    if (items.length) g.state = 'ok';
    if (sig !== g.sig) { g.sig = sig; g.items = items; draw(); }
    if (off && items.length && g.key === cur && Date.now() - (g.offAt || 0) > 2000) { g.offAt = Date.now(); firstPage(g, d); }
  }
  // the panel on screen opened a page this login does not have in its menu: its first page in the menu instead
  function firstPage(g, d) {
    const it = g.items[0], lab = x => (x.querySelector('span:not(.badge)') || x).textContent.trim();
    const b = [...d.querySelectorAll('aside.side nav.navg .nav')].find(x => lab(x) === it.label);
    if (b) b.click();
  }
  function open(g, it) {
    show(g.key);
    const d = docOf(g);
    if (d && it) {
      const navs = d.querySelectorAll('aside.side nav.navg');
      let b = navs[it.ni] && navs[it.ni].querySelectorAll('.nav')[it.bi];
      const lab = x => (x.querySelector('span:not(.badge)') || x).textContent.trim();
      if (!b || lab(b) !== it.label) b = [...d.querySelectorAll('aside.side nav.navg .nav')].find(x => lab(x) === it.label);
      if (b) b.click();
      try { localStorage.setItem(LAST, JSON.stringify({ key: g.key, label: it.label })); } catch { /* private window */ }
    }
    closeMenu();
    setTimeout(() => read(g), 60);
  }
  // no: a vehicle number for Vehicle number; "reg=..." / "vin=..." for the Catalogue
  function toolFrame(t, no) {
    if (t.key === 'cat') return catFrame(t, no);
    if (t.key === 'enq') {
      if (!t.frame) { const f = document.createElement('iframe'); f.title = t.name; f.src = '/__gate/enq'; t.frame = f; $('frames').append(f); }
      return t.frame;
    }
    if (!t.frame) {
      const f = document.createElement('iframe');
      f.title = t.name; f.src = '/__gate/gaadi' + (no ? '#' + encodeURIComponent(no) : '');
      t.frame = f; $('frames').append(f);
    } else if (no) { try { t.frame.contentWindow.location.hash = no; } catch { t.frame.src = '/__gate/gaadi#' + encodeURIComponent(no); } }
    return t.frame;
  }
  // Find Part (Sam 1 Dec 23:18 IST): Bike Surgeon's own page on this server (/__gate/fp, findpart.js), a plain frame of this
  // screen (its sign in; a vehicle from the Vehicle number page comes as a message); its address is asked once
  function catFrame(t, go) {
    if (t.frame && t.bad) { t.frame.remove(); t.frame = null; t.bad = false; }   // it did not open last time: once more
    if (!t.frame) {
      const f = document.createElement('iframe');
      f.title = t.name; f.setAttribute('allow', 'clipboard-write');
      t.frame = f; t.go = go || ''; $('frames').append(f); if (cur === t.key) f.classList.add('show');
      fetch('/__gate/cat-open', { cache: 'no-store' }).then(r => { if (r.status === 401) { toLogin(); return {}; } return r.json(); })
        .then(d => { if (d.url && /^\/__gate\/fp$/.test(d.url)) f.src = d.url + (t.go ? '#' + t.go : ''); else f.srcdoc = '<p style="font:16px system-ui,sans-serif;padding:24px">Find Part is not switched on yet.</p>'; })
        .catch(() => { f.srcdoc = '<p style="font:16px system-ui,sans-serif;padding:24px">Cannot reach the server. Check the internet and open Find Part again.</p>'; t.bad = true; });
    } else if (go) {
      if (!t.frame.getAttribute('src')) t.go = go;   // its address is still being asked
      else { try { t.frame.contentWindow.postMessage({ bsCat: go }, location.origin); } catch { /* frame gone */ } }
    }
    return t.frame;
  }
  function show(key, no) {
    cur = key;
    const t = toolOf(key); if (t) toolFrame(t, no);
    TOOLS.forEach(x => { if (x.frame) x.frame.classList.toggle('show', x.key === key); });
    G.forEach(g => { if (g.key === key) makeFrame(g); if (g.frame) g.frame.classList.toggle('show', g.key === key); });
    draw();
  }
  // A panel asks for a popup while it is not the one on screen (Inventory: new stock waiting for the manager's price).
  // The popup shows here, over everything; Open shows that panel on the asked page.
  addEventListener('message', e => {
    if (e.origin === location.origin && e.data && typeof e.data.bsGaadi === 'string') {
      if (!toolOf('gaadi')) return;   // not on for this login (its buttons are hidden too)
      const no = e.data.bsGaadi.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16); show('gaadi', no); return;
    }
    // the Vehicle number page opens that bike's parts in the Catalogue (only this screen's own pages may ask)
    if (e.origin === location.origin && e.data && typeof e.data.bsCat === 'string' && toolOf('cat')) {
      const [k, v] = e.data.bsCat.split('='), val = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 30);
      if ((k === 'reg' || k === 'vin') && val.length >= 4) show('cat', k + '=' + val);
      return;
    }
    // a panel opens a page of another panel (the Cashier's Make bill: the Admin panel's jc-<job card>); a login without
    // that panel is told so
    if (e.origin === location.origin && e.data && e.data.bsOpen && typeof e.data.bsOpen === 'object') {
      const key = String(e.data.bsOpen.panel || ''), route = String(e.data.bsOpen.route || '');
      if (!/^[a-z0-9-]{1,30}$/.test(key) || !/^[a-z0-9-]{1,40}$/.test(route) || !G.some(x => x.frame && x.frame.contentWindow === e.source)) return;
      const g = G.find(x => x.key === key);
      if (!g) { try { e.source.postMessage({ bsOpenNo: key }, location.origin); } catch { /* frame gone */ } return; }
      if (!g.frame) { g.go = route; show(g.key); return; }
      show(g.key); try { g.frame.contentWindow.postMessage({ bsGo: route }, location.origin); } catch { /* frame gone */ }
      return;
    }
    if (e.origin !== location.origin || !e.data || !e.data.bsNag) return;
    const g = G.find(x => x.frame && x.frame.contentWindow === e.source); if (!g || g.key === cur) return;
    const n = e.data.bsNag;
    nagPop(n, () => { show(g.key); try { g.frame.contentWindow.postMessage({ bsGo: n.route }, location.origin); } catch { /* frame gone */ } });
  });
  function nagPop(n, go) {
    const old = document.getElementById('bsnag'); if (old) old.remove();
    const el = document.createElement('div'); el.id = 'bsnag';
    el.style.cssText = 'position:fixed;inset:0;background:rgba(15,15,15,.5);display:flex;align-items:flex-start;justify-content:center;padding:80px 16px 16px;z-index:9999';
    el.innerHTML = `<div role="alertdialog" aria-labelledby="bsnag-h" style="background:#fff;color:#111;border-radius:20px;width:480px;max-width:100%;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,.3);font:15px/1.45 system-ui,sans-serif">
      <h2 id="bsnag-h" style="font-size:18px;margin:0 0 10px">${esc(String(n.title || ''))}</h2><p style="margin:0 0 16px">${esc(String(n.text || ''))}</p>
      <button type="button" id="bsnag-go" style="background:#FFC400;border:0;border-radius:10px;padding:10px 16px;font-weight:700;cursor:pointer">${esc(String(n.button || 'Open'))}</button>
      <button type="button" id="bsnag-x" style="background:#fff;border:1px solid #ccc;border-radius:10px;padding:10px 16px;margin-left:8px;cursor:pointer">Later</button></div>`;
    document.body.appendChild(el);
    el.querySelector('#bsnag-x').onclick = () => el.remove();
    el.querySelector('#bsnag-go').onclick = () => { el.remove(); go(); };
  }
  // Sam 4 Dec 2026 (inventory, point 1): the big New stock popup for the Supervisor and the Manager on any page. Once the
  // Inventory is open it asks the server itself (and asks for the popup above while another panel is on screen); until then
  // (a phone opens a panel only when its menu is used) the front door asks for it: once a minute, a tiny question.
  const invG = byKey('inventory');
  if (invG) {
    const seen = new Set(); let nagAt = 0, off = false;
    const pl = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
    const invAsk = async () => {
      if (off || invG.frame || document.hidden) return;
      let d = null;
      try { const r = await fetch('/p/inventory/api/flow/nag', { cache: 'no-store' }); if (r.status === 401 || r.status === 403) { off = true; return; } if (!r.ok) return; d = await r.json(); } catch { return; }
      if (!d || typeof d !== 'object' || !Array.isArray(d.bills)) return;
      if (!d.who) { off = true; return; }   // not the Supervisor or the Manager: nothing to ask
      const fresh = d.bills.some(b => !seen.has(b.id)); d.bills.forEach(b => seen.add(b.id));
      if (!d.bills.length || invG.frame || (!fresh && Date.now() - nagAt < 30 * 60000)) return;
      nagAt = Date.now();
      const sup = d.who === 'supervisor', n = d.bills.length, it = Number(d.items) || 0;
      const route = sup && n === 1 ? `fbill/${Number(d.bills[0].id)}` : sup ? 'newstock' : 'pricing';
      nagPop(sup ? { title: `Inventory · New stock: ${pl(n, 'bill')} to check`, text: `${pl(it, 'item')} came. Give each item its counter, write a remark where something is not right, then send it to the Manager.`, button: 'Open New stock' }
        : { title: `Inventory · New stock: ${pl(it, 'item')} for your price`, text: `${pl(n, 'bill')} waiting. Check the MRP, the pieces and the purchase discount, then set the selling price today.`, button: 'Open New stock · price' },
      () => { if (invG.frame) { show('inventory'); try { invG.frame.contentWindow.postMessage({ bsGo: route.replace('/', '-') }, location.origin); } catch { /* frame gone */ } } else { invG.go = route; show('inventory'); } });
    };
    setTimeout(invAsk, 4000); setInterval(invAsk, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) invAsk(); });
  }

  // ---- the counter strip (Sam 4 Dec 13:38 IST: "i need to in top every where that thing"): a counter's login sees its
  // counter (number, its 2 brand logos, its people) on top of every page, as on the Parts requests. The Admin panel knows the
  // login's counter and the logos (built in, or the owner's own from Settings > Workflow > Counters). The pages' own counter
  // logos hide under it (bs-ctr, inshell.css).
  window.__bsCtr = false;
  let ctrSig = '';
  function ctrBar(c) {
    const sig = JSON.stringify(c); if (sig === ctrSig) return; ctrSig = sig;
    const box = $('frames'); let el = $('ctrbar');
    window.__bsCtr = !!c; box.classList.toggle('has-ctr', !!c);
    G.forEach(g => { const d = docOf(g); if (d && d.documentElement) d.documentElement.classList.toggle('bs-ctr', !!c); });
    if (!c) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'ctrbar'; el.className = 'ctrbar'; box.prepend(el); }
    el.textContent = '';
    if (c.logos.length) {
      const lg = document.createElement('span'); lg.className = 'lgs';
      c.logos.forEach(x => { const i = document.createElement('img'); i.src = x.src; i.alt = x.alt; i.title = x.alt; lg.append(i); });
      el.append(lg);
    }
    const tx = document.createElement('span'), b = document.createElement('b'), sm = document.createElement('small');
    tx.className = 'tx'; b.textContent = 'Counter ' + c.n; sm.textContent = c.sub; tx.append(b, sm); el.append(tx);
  }
  async function ctrLoad() {
    if (!byKey('admin')) return;
    try {
      const r = await fetch('/p/admin/api/wf/settings', { cache: 'no-store' });
      if (!r.ok) return;   // keep what is shown
      const s = await r.json(), n = Number(s && s.mine) || 0;
      const c = n >= 1 && n <= 9 && Array.isArray(s.counters) ? s.counters.find(x => x && x.n === n) : null;
      if (!c) return ctrBar(null);
      const brands = Array.isArray(c.brands) ? c.brands : [], logos = Array.isArray(c.logos) ? c.logos : [];
      const name = String(c.name || '').slice(0, 40), who = (Array.isArray(c.who) ? c.who : []).map(String).join(', ').slice(0, 120);
      ctrBar({ n, sub: [name !== 'Counter ' + n ? name : '', String(c.lab || '').slice(0, 40), who].filter(Boolean).join(' · '),
        logos: [0, 1].filter(i => /^[A-Za-z0-9]{1,16}$/.test(String(logos[i] || ''))).map(i => ({ src: `/p/admin/api/wf/logo/${n}/${i + 1}?v=${logos[i]}`, alt: String(brands[i] || '').slice(0, 30) })) });
    } catch { /* no internet just now: keep what is shown */ }
  }

  // ---- the menu --------------------------------------------------------------------------------------------------------
  const num = s => { const m = String(s).match(/\d+/); return m && !/\//.test(s) ? Number(m[0]) : 0; };
  function draw() {
    const html = G.map((g, gi) => {
      // a shut part shows only its urgent (blinking) counts, such as new stock waiting for a price: adding up every count
      // in it (thousands of low-stock parts too) gave a meaningless "ADMIN 7397" (Sam 27 Nov)
      const sum = g.items.reduce((t, x) => t + (x.blink ? num(x.badge) : 0), 0);
      let body = '';
      if (g.state === 'bad' && !g.items.length) body = `<p class="wait">${esc(g.msg ? g.msg.slice(0, 160) : 'This part did not open.')}</p><button type="button" class="it" data-re="${gi}">Try again</button>`;
      else if (!g.items.length) body = '<p class="wait">Loading…</p>';
      else {
        let sub = null;
        body = g.items.map((x, ii) => {
          const head = x.sub && x.sub !== sub && !/^(menu|main)$/i.test(x.sub) ? `<div class="sub">${esc(x.sub)}</div>` : ''; sub = x.sub;
          const on = g.key === cur && x.on;
          return `${head}<button type="button" class="it ${on ? 'on' : ''}" data-g="${gi}" data-i="${ii}" ${on ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${x.icon}</svg><span>${esc(x.label)}</span>${x.badge ? `<span class="badge ${x.blink ? 'blink' : ''}">${esc(x.badge)}</span>` : ''}</button>`;
        }).join('');
      }
      const head = G.length > 1 ? `<button type="button" class="gh" data-sh="${gi}" aria-expanded="${!g.shut}"><span>${esc(g.name)}</span>${g.shut && sum ? `<span class="sum blink">${sum}</span>` : ''}<span class="arr">▾</span></button>` : '';
      return `<section class="grp ${g.shut ? 'shut' : ''}">${head}<div class="items">${body}</div></section>`;
    }).join('');
    const tOn = toolOf(cur);
    const tool = !TOOLS.length ? '' : `<section class="grp tool"><div class="items">${TOOLS.map(t => `<button type="button" class="it ${cur === t.key ? 'on' : ''}" data-tool="${t.key}" ${cur === t.key ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${t.svg}</svg><span>${t.name}</span>${t.badge ? `<span class="badge blink">${t.badge}</span>` : ''}</button>`).join('')}</div></section>`;
    const box = $('groups'), top = $('menu').scrollTop;
    box.innerHTML = tool + html; $('menu').scrollTop = top;
    const g = byKey(cur), on = g && g.items.find(x => x.on);
    const onL = on ? (g.key === 'att' && on.label !== 'Attendance' ? 'Attendance · ' + on.label : on.label) : '';
    $('mtitle').textContent = tOn ? tOn.name : on ? onL : g ? g.name : ML ? 'The Moto Lab' : 'Bike Surgeon';
    // The Moto Lab on screen: its panel, or the Admin panel's The Moto Lab page (the owners' report of the store)
    const admMl = !!(g && g.key === 'admin' && on && on.label === 'The Moto Lab'), mlOn = cur === 'motolab' || admMl;
    document.title = (tOn ? tOn.name + ' · ' : on ? onL + ' · ' : '') + (ML || mlOn ? 'The Moto Lab' : 'Bike Surgeon');
    HTML.classList.toggle('ml-on', mlOn);
    const ad = byKey('admin'), adDoc = ad && docOf(ad); if (adDoc && adDoc.documentElement) adDoc.documentElement.classList.toggle('ml-page', admMl);
  }
  $('groups').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tool) { const t = toolOf(b.dataset.tool); if (!t) return; show(t.key); try { localStorage.setItem(LAST, JSON.stringify({ key: t.key, label: t.name })); } catch { /* private window */ } closeMenu(); return; }
    if (b.dataset.sh != null) { const g = G[+b.dataset.sh]; g.shut = !g.shut; makeFrame(g); draw(); return; }
    if (b.dataset.re != null) { const g = G[+b.dataset.re]; g.state = 'wait'; g.items = []; g.sig = ''; if (g.frame) { g.frame.src = g.src || `/p/${g.key}/`; arm(g); } else makeFrame(g); draw(); return; }
    if (b.dataset.g != null) { const g = G[+b.dataset.g]; open(g, g.items[+b.dataset.i]); }
  });

  // phone: the menu slides in
  const sh = document.querySelector('.sh');
  const closeMenu = () => { sh.classList.remove('open'); $('burger').setAttribute('aria-expanded', 'false'); };
  $('burger').addEventListener('click', () => { const o = !sh.classList.contains('open'); sh.classList.toggle('open', o); $('burger').setAttribute('aria-expanded', String(o)); });
  $('shade').addEventListener('click', closeMenu);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeMenu(); $('mepop').hidden = true; } });

  // sign out, password, logins
  $('mebtn').addEventListener('click', () => { const p = $('mepop'); p.hidden = !p.hidden; $('mebtn').setAttribute('aria-expanded', String(!p.hidden)); });
  document.addEventListener('click', e => { if (!e.target.closest('.me')) $('mepop').hidden = true; });
  $('out').addEventListener('click', () => post('/__gate/logout').finally(toLogin));
  $('logins').addEventListener('click', () => { location.href = '/__gate/logins'; });
  $('appcust').addEventListener('click', () => { location.href = '/__gate/appcust'; });
  $('appdb').addEventListener('click', () => { location.href = '/__gate/appdb'; });
  $('pw').addEventListener('click', async () => {
    const old = prompt('Your current password'); if (!old) return;
    const pw = prompt('New password (at least 8 letters or numbers)'); if (!pw) return;
    const r = await post('/__gate/password', { old, password: pw }); const d = await r.json().catch(() => ({}));
    alert(r.ok ? 'Password changed.' : d.error || 'Could not change it.');
  });

  // signed out somewhere else (or the login switched off): the whole screen goes to sign in, not a panel's own PIN page
  const still = () => fetch('/__gate/me', { cache: 'no-store' }).then(r => {
    if (r.status === 401) return toLogin();
    if (!r.ok) return;
    return r.json().then(m => { const t = toolOf('enq'); if (t && m && m.enq != null && Number(m.enq) !== t.badge) { t.badge = Number(m.enq) || 0; draw(); } });
  }).catch(() => {});
  setInterval(still, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) still(); });

  // start: the last page first, the other panels a moment later (their menus fill in as they load)
  if (toolOf(cur)) show(cur);
  draw();
  ctrLoad(); setInterval(ctrLoad, 300000);   // the owner may change a counter's logo: seen within 5 minutes
  const first = byKey(cur);
  if (first) {
    makeFrame(first);
    if (last && last.key === cur) first.frame.addEventListener('load', () => {
      let n = 0; const go = () => { const it = first.items.find(x => x.label === last.label);
        if (it) { if (!it.on) open(first, it); } else if (++n < 30) setTimeout(go, 300); };
      setTimeout(go, 300);
    }, { once: true });
  }
  // the other panels one after another, each when the one before has loaded (or after 10 s), so they do not slow the open page;
  // the open page gets a head start of 1.5 s for its own data (28 Nov, Sam: "data load hone me bahut time"). Once loaded, a
  // panel that is not on screen rests (inshell.js): it asks the server once in 30 s instead of every 3-4 s.
  // Sam 11 Dec: the others start only once the open page has drawn its data (its menu is read), not at the frame's first
  // load, so the page on screen is not slowed by the others' data; and each next panel when the one before has drawn its own
  // Sam 14 Dec 4:48 PM IST ("login karta hoon to itna time kyun ... fatafat open hona chahiye"): one stuck panel (the Admin
  // panel did not answer) held up every panel after it for 12 s each, and the screen waited 20 s when it was the open one. Now
  // two panels load at a time on a computer, a panel whose page has not even started coming after 5 s no longer holds up the
  // next, and the others start at most 4 s after the open page asked for its own
  const queue = PHONE || SLOW ? [] : G.filter(g => g !== first);
  const drawn = (g, fn, max) => { const t0 = Date.now(); const ck = () => { if (g.state === 'ok' || g.state === 'bad' || Date.now() - t0 > max) fn(); else setTimeout(ck, 250); }; ck(); };
  const next = () => { const g = queue.shift(); if (!g) return; if (g.frame) return next();
    makeFrame(g); let done = false; const go = () => { if (!done) { done = true; next(); } };
    g.frame.addEventListener('load', () => drawn(g, () => setTimeout(go, 300), 10000), { once: true });
    setTimeout(() => { if (g.state === 'wait') go(); }, 5000); setTimeout(go, 12000); };
  const lanes = () => { next(); setTimeout(next, 400); };
  if (first && first.frame) { let started = false; const begin = () => { if (!started) { started = true; lanes(); } };
    first.frame.addEventListener('load', () => drawn(first, () => setTimeout(begin, 1500), 15000), { once: true });
    setTimeout(() => { if (first.state === 'wait' || first.state === 'bad') begin(); }, 4000); setTimeout(begin, 15000); }
  else lanes();
})();
