/* Find Part in the chatbot of the Bike Surgeon website (Sam, 2 Dec 2026 22:22 IST). The website's index.html loads it with one line:
     <script src="https://panel.bikesurgeon.online/__pub/partbot.js" defer></script>
   It works inside the website's own chatbot (#chatbotWindow, #chatMessages, #chatInput, the site's own message and button
   styles). "Find Part" (or "Spare Parts"), or a message that asks for a part, starts it: the vehicle number (VR Garage) or the
   brand and model, then the bike's parts to tap or type. Every part is available (the shop arranges it); the customer can send
   an enquiry with their mobile number, which the staff see in the ERP (Website enquiries). The website's other answers
   (its script.js) stay as they are. Only part NAMES come here: no part numbers, prices or catalogue pages. */
(() => {
  'use strict';
  if (window.__bsPartBot) return;
  window.__bsPartBot = true;
  const SRC = (document.currentScript && document.currentScript.src) || '';
  const API = /^https?:/.test(SRC) ? new URL('pb/', SRC).href : 'https://panel.bikesurgeon.online/__pub/pb/';

  // ---------------- words ----------------------------------------------------------------------------------------------------
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const cap = s => { const t = String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80); return t.charAt(0).toUpperCase() + t.slice(1); };
  // a vehicle number in what was typed (KA17AB1234, KA 17 AB 1234, 22BH1234AA)
  function regIn(s) {
    const m = String(s || '').toUpperCase().match(/\b[A-Z]{2}[\s-]?\d{1,2}[\s-]?[A-Z]{0,3}[\s-]?\d{1,4}\b|\b\d{2}[\s-]?BH[\s-]?\d{4}[\s-]?[A-Z]{1,2}\b/);
    if (!m) return '';
    const r = m[0].replace(/[^A-Z0-9]/g, '');
    return r.length >= 6 && (/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(r) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(r)) ? r : '';
  }
  function phoneOf(v) {
    let d = String(v || '').replace(/\D/g, '');
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2); else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    return /^[6-9]\d{9}$/.test(d) ? d : '';
  }
  // the words customers use -> the catalogue's words
  const SYN = {
    filter: ['filter', 'element', 'cleaner'], element: ['element', 'filter'], mirror: ['mirror', 'rearview', 'view'],
    indicator: ['indicator', 'winker', 'blinker', 'turn'], winker: ['winker', 'indicator', 'blinker'], blinker: ['blinker', 'winker', 'indicator'],
    headlight: ['headlight', 'headlamp', 'head'], headlamp: ['headlamp', 'headlight', 'head'], taillight: ['taillight', 'taillamp', 'tail'],
    light: ['light', 'lamp'], lamp: ['lamp', 'light'], bulb: ['bulb', 'lamp'],
    silencer: ['silencer', 'muffler', 'exhaust'], muffler: ['muffler', 'silencer', 'exhaust'], exhaust: ['exhaust', 'muffler', 'silencer'],
    mudguard: ['mudguard', 'fender'], fender: ['fender', 'mudguard'],
    shocker: ['shock', 'cushion', 'absorber', 'suspension'], shock: ['shock', 'cushion', 'absorber', 'suspension'], suspension: ['suspension', 'cushion', 'fork', 'shock'],
    petrol: ['petrol', 'fuel'], fuel: ['fuel', 'petrol'], accelerator: ['accelerator', 'throttle'], throttle: ['throttle', 'accelerator'],
    self: ['self', 'starter', 'starting'], starter: ['starter', 'starting', 'self'], meter: ['meter', 'speedometer', 'speedo'], speedometer: ['speedometer', 'meter', 'speedo'],
    tyre: ['tyre', 'tire'], tire: ['tire', 'tyre'], disc: ['disc', 'disk'], disk: ['disk', 'disc'],
    carburetor: ['carburetor', 'carburettor', 'carb'], carburettor: ['carburettor', 'carburetor', 'carb'], carb: ['carb', 'carburetor', 'carburettor'],
    cdi: ['cdi', 'ecu', 'ignition'], wiring: ['wiring', 'harness', 'wire'], harness: ['harness', 'wiring', 'wire'],
    visor: ['visor', 'windscreen', 'windshield', 'screen'], handle: ['handle', 'handlebar', 'grip'], plate: ['plate', 'disk', 'disc', 'friction'],
    pads: ['pad'], shoes: ['shoe'], gasket: ['gasket', 'packing'], packing: ['packing', 'gasket'], key: ['key', 'lock'], lock: ['lock', 'key'],
    kit: ['kit', 'set'], set: ['set', 'kit'], seat: ['seat', 'saddle'], footrest: ['footrest', 'step', 'foot'], guard: ['guard', 'protector'],
    cover: ['cover', 'cowl', 'panel'], number: ['number', 'license', 'licence'], spark: ['spark'], plug: ['plug'],
  };
  const STOP = new Set(('a an the for of my me i need want wanted required require please pls give get do you have is it are there any available availability '
    + 'price cost rate part parts spare spares bike scooter scooty motorcycle vehicle find search show kya hai chahiye ka ki ke mera meri mujhe and with to in on new').split(' '));
  // bolts, screws and washers: not in the lists to tap (a search still finds them)
  const HARDWARE = /^(bolt|bolts|screw|screws|nut|nuts|washer|washers|rivet|rivets|clip|clips|circlip|cotter|grommet|collar|band|stud|dowel|spacer|tie|clamp)\b/i;
  const PARTISH = /\b(parts?|spares?|brakes?|shoes?|pads?|discs?|disks?|clutch|plates?|cables?|filters?|element|chains?|sprockets?|mirrors?|bulbs?|headlights?|headlamps?|indicators?|winkers?|horns?|battery|batteries|tyres?|tires?|tubes?|rims?|bearings?|pistons?|rings?|gaskets?|seals?|spark|plugs?|carb|carburett?or|silencer|muffler|mudguard|fender|seats?|stands?|handle|levers?|grips?|locks?|meter|speedometer|covers?|guards?|tank|shocker|shocks?|absorbers?|fork|belts?|rollers?|starter|kick|cdi|ecu|wiring|harness|switch|visor|footrest|pedal|lights?|lamps?|accelerator|throttle|kits?)\b/i;
  // the website's own questions (service, booking, live video ...): its own chatbot answers them
  const SITE_Q = /\b(service|servicing|book|booking|appointment|live|stream|streaming|video|warranty|pickup|pick up|drop|timing|timings|open|address|location|where|contact|app|download|offer|discount|hello|hi|hey)\b/i;
  function near1(a, b) {   // one letter changed, added, left out, or two side by side swapped
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
    if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
    const [s, l] = a.length < b.length ? [a, b] : [b, a];
    return s.slice(i) === l.slice(i + 1);
  }
  const wordHit = (alts, nw) => alts.some(a => nw.some(w => w === a || (a.length >= 3 && w.startsWith(a)) || (w.length >= 4 && a.startsWith(w)) || (a.length >= 4 && w.length >= 4 && near1(a, w))));

  // ---------------- the chat -------------------------------------------------------------------------------------------------
  const S = { mode: '', bike: null, key: '', label: '', reg: '', regY: 0, P: null, models: null, brands: null, cart: [], finds: [], note: '', pend: '',
    sid: Math.random().toString(36).slice(2, 12), live: null, liveT: 0, swallow: false, ph: '', regFor: '' };
  // the parts asked for, each with its bike (and vehicle number): another bike's part says its bike in the enquiry
  const mainBike = () => S.label || (S.cart.length && S.cart.every(c => c.b === S.cart[0].b) ? S.cart[0].b : '');
  const regSent = () => (S.reg && (!S.regFor || S.regFor === mainBike()) ? S.reg : '');
  const cartText = () => { const m = mainBike(), r = regSent(); return S.cart.map(c => (c.b && (c.b !== m || (c.r && c.r !== r)) ? `${c.n} (${c.b}${c.r && c.r !== r ? `, ${c.r}` : ''})` : c.n)); };
  const addPart = n => { if (S.cart.some(c => c.n === n && c.b === S.label)) return;
    S.cart.push({ n, b: S.label, vb: S.bike ? S.bike.vb : '', vm: S.bike ? S.bike.vm : '', r: S.reg && S.regFor && S.regFor === S.label ? S.reg : '' }); if (S.cart.length > 20) S.cart.shift(); };
  let box, input, win;
  const scroll = () => { box.scrollTop = box.scrollHeight; };
  const fine = () => { try { return matchMedia('(pointer: fine)').matches; } catch { return true; } };
  const focus = () => { if (fine()) try { input.focus({ preventScroll: true }); } catch { /* old browser */ } };
  function bot(html, cls) {
    const m = document.createElement('div');
    m.className = 'message bot pb-m' + (cls ? ' ' + cls : '');
    m.innerHTML = `<div class="message-avatar"><i class="fas fa-robot"></i></div><div class="message-content">${html}</div>`;
    box.appendChild(m); scroll(); return m;
  }
  function you(text) {
    const m = document.createElement('div'), c = document.createElement('div');
    m.className = 'message user pb-m'; c.className = 'message-content'; c.textContent = text;
    m.appendChild(c); box.appendChild(m); scroll();
  }
  const chip = (t, act, v, cls) => `<button type="button" class="quick-reply-btn pb-chip${cls ? ' ' + cls : ''}" data-pb="${act}"${v != null ? ` data-v="${esc(v)}"` : ''}${S.key && act === 'sec' ? ` data-k="${esc(S.key)}"` : ''}>${esc(t)}</button>`;
  const chips = (arr, long) => `<div class="quick-replies pb-chips${long ? ' pb-scroll' : ''}">${arr.filter(Boolean).join('')}</div>`;
  const callChip = () => { const a = document.querySelector('a[href^="tel:"]'); return a ? `<a class="quick-reply-btn pb-chip pb-call" href="${esc(a.getAttribute('href'))}">📞 Call showroom</a>` : ''; };
  const dropLive = () => { clearTimeout(S.liveT); if (S.live) { S.live.remove(); S.live = null; } };
  const ph = t => { if (!S.ph) S.ph = input.getAttribute('placeholder') || ''; input.setAttribute('placeholder', t || S.ph); input.setAttribute('inputmode', /mobile/i.test(t || '') ? 'tel' : 'text'); };
  async function wait(p, text) {
    const m = bot(`<span class="pb-dots" role="status" aria-label="${esc(text || 'Please wait')}"><i></i><i></i><i></i></span>${text ? ` <span class="pb-small">${esc(text)}</span>` : ''}`, 'pb-wait');
    const t0 = Date.now();
    try { return await p; } finally { const d = Date.now() - t0; if (d < 350) await new Promise(r => setTimeout(r, 350 - d)); m.remove(); }
  }
  async function get(path, ms = 15000) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
    try {
      const r = await fetch(API + path, { signal: ac.signal, credentials: 'omit', mode: 'cors' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(d.error || 'busy'), { status: r.status });
      return d;
    } finally { clearTimeout(t); }
  }
  async function post(path, body) {
    const r = await fetch(API + path, { method: 'POST', credentials: 'omit', mode: 'cors', keepalive: path === 'seen', headers: { 'content-type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'busy'), { status: r.status });
    return d;
  }
  const seen = (q, how) => { post('seen', { sid: S.sid, bike: S.label, q, how }).catch(() => {}); };

  // ---------------- the steps ------------------------------------------------------------------------------------------------
  function down() {
    S.mode = 'note'; ph('Your bike and the part you need');
    bot('Sorry, our part finder is busy right now. Type your bike and the part you need, and our showroom will call you.' + chips([callChip()]));
  }
  async function brandList() {
    if (S.brands) return S.brands;
    try { const d = await get('brands'); S.brands = d.on && d.brands && d.brands.length ? d.brands : null; } catch { S.brands = null; }
    return S.brands;
  }
  async function askBike(lead) {
    dropLive(); S.mode = 'bike'; S.bike = null; S.key = ''; S.label = ''; S.P = null;
    const br = S.brands || await wait(brandList());
    if (!br) return down();
    ph('Vehicle number, or bike model');
    bot(`${lead ? esc(lead) + '<br>' : '🔍 Let\'s find your part!<br>'}Type your <b>vehicle number</b> (like KA17AB1234), or pick your bike's brand:`
      + chips(br.map(b => chip(b.brand, 'brand', b.vb)).concat(chip('Other brand', 'other'))));
    focus();
  }
  // "brake shoe for activa", "KA17AB1234 clutch plate", "honda": the bike from the words, then the part
  async function start(text) {
    dropLive();
    const reg = regIn(text);
    if (PARTISH.test(text || '')) S.pend = String(text).replace(/\b[A-Z]{2}[\s-]?\d{1,2}[\s-]?[A-Z]{0,3}[\s-]?\d{1,4}\b|\b\d{2}[\s-]?BH[\s-]?\d{4}[\s-]?[A-Z]{1,2}\b/gi, ' ').trim();
    if (reg) return byReg(reg);
    if (!text) return askBike();
    const br = await wait(brandList()), t = norm(text);
    if (!br) return down();
    const b = br.find(x => t === norm(x.brand) || t === x.vb || t === norm(x.vb));
    if (b) return pickBrand(b.vb);
    const g = await wait(get('guess?t=' + encodeURIComponent(text.slice(0, 120))).catch(() => null));
    if (g && g.bike) return setBike(g.bike, 'Your bike: ');
    if (g && g.cands && g.cands.length) return pickCands(g.cands, 'Which one is your bike?', 0);
    if (g && g.brand) return pickBrand(g.brand);
    return askBike(S.pend ? 'Sure! First, tell us your bike.' : '');
  }
  async function byReg(reg) {
    dropLive(); S.mode = 'bike'; S.reg = reg; S.regFor = '';
    let d;
    try { d = await wait(get('reg?no=' + encodeURIComponent(reg), 35000), 'Checking your vehicle number…'); } catch { d = { why: 'busy' }; }
    if (d.bike) return setBike(d.bike, 'Your bike: ');
    S.regY = Number(d.y) || 0;
    if (d.cands && d.cands.length) return pickCands(d.cands, `Which one is your bike?${d.seen ? ` (RC: ${d.seen})` : ''}`, S.regY);
    if (d.hint) return pickBrand(d.hint);
    return askBike(d.why === 'notfound' ? 'We could not find this vehicle number.' : 'We could not check this number right now.');
  }
  function pickCands(cands, text, y) {
    S.mode = 'bike';
    bot(esc(text) + chips(cands.map(c => chip(`${c.brand} ${c.vm}`, 'bike', JSON.stringify({ vb: c.vb, brand: c.brand, vm: c.vm, y: y || 0 })))
      .concat(chip('Another model', 'brands'))));
  }
  const modelsOf = (d, q) => {
    const ws = norm(q).split(' ').filter(Boolean);
    if (!ws.length) return d.models;
    return d.models.filter(x => { const n = norm(x.vm), nw = n.split(' '), joined = n.replace(/ /g, ''); return ws.every(w => nw.some(t => t.startsWith(w)) || joined.includes(w)); });
  };
  const modelChips = (d, list) => chips(list.slice(0, 120).map(x => chip(x.vm, 'bike', JSON.stringify({ vb: d.vb, brand: d.brand, vm: x.vm, y: S.regY || 0 }))), true);
  async function pickBrand(vb) {
    dropLive();
    let d = S.models && S.models.vb === vb ? S.models : null;
    if (!d) {
      try { d = await wait(get('models?vb=' + encodeURIComponent(vb))); } catch { return down(); }
      if (!d || d.on === false || !d.models || !d.models.length) return down();
      S.models = d;
    }
    S.mode = 'model'; ph(`Type your ${d.brand} model`);
    S.mlist = bot(`Which <b>${esc(d.brand)}</b> model? Type its name or tap yours:<div class="pb-list">${modelChips(d, d.models)}</div>` + chips([chip('⬅ Brands', 'brands')]));
    focus();
  }
  function prepare(d) {
    const all = [], words = [], idx = new Map();
    d.secs.forEach(s => s.p.forEach(n => { const k = norm(n); if (!k || idx.has(k)) return; idx.set(k, all.length); all.push(n); words.push(k.split(' ')); }));
    return { secs: d.secs, all, words, idx, yrs: d.yrs || '' };
  }
  const secChips = () => chips(S.P.secs.map((s, i) => chip(s.n, 'sec', i)), true);
  async function setBike(b, lead) {
    dropLive();
    S.bike = { vb: b.vb, brand: b.brand, vm: b.vm, y: Number(b.y) || 0 };
    S.label = `${b.brand} ${b.vm}`; S.key = `${b.vb}|${b.vm}|${S.bike.y}`; S.P = null;
    if (S.reg && !S.regFor) S.regFor = S.label;
    S.bikeWords = new Set(norm(S.label).split(' '));
    S.mode = 'part'; ph('Type a part name, like brake shoe');
    let d = null;
    try { d = await wait(get(`parts?vb=${encodeURIComponent(b.vb)}&vm=${encodeURIComponent(b.vm)}${S.bike.y ? '&y=' + S.bike.y : ''}`, 35000), 'Loading parts…'); } catch { d = null; }
    const head = `${lead ? esc(lead) : '🏍️ '}<b>${esc(S.label)}</b>`;
    if (!d || !d.secs || !d.secs.length) {
      bot(`${head}<br>Type the part you need (like <i>brake shoe</i>, <i>clutch plate</i>):` + chips([chip('🏍️ Change bike', 'brands')]));
    } else {
      S.P = prepare(d);
      bot(`${head}${S.P.yrs ? ` <span class="pb-small">(${esc(S.P.yrs)})</span>` : ''}<br>Which part do you need? Type its name (like <i>brake shoe</i>, <i>clutch plate</i>), or pick a section:`
        + secChips() + chips([chip('🏍️ Change bike', 'brands')]));
    }
    if (S.pend) { const q = S.pend; S.pend = ''; find(q); }
    focus();
  }
  function showSec(i) {
    const s = S.P && S.P.secs[i];
    if (!s) return;
    const main = s.p.filter(n => !HARDWARE.test(n)), list = main.length ? main : s.p;
    bot(`<b>${esc(s.n)}</b>: tap your part` + chips(list.slice(0, 150).map(n => chip(n, 'part', n)), true) + chips([chip('⬅ All sections', 'secs')]));
  }
  // the parts whose names have every word typed (the catalogue's words for them too); else the ones with some
  function search(q) {
    const P = S.P;
    const ws = norm(q).split(' ').filter(w => w && !STOP.has(w) && !(S.bikeWords && S.bikeWords.has(w)));
    if (!P || !ws.length) return { strong: [], weak: [], ws };
    const alts = ws.map(w => SYN[w] || (w.length > 3 && w.endsWith('s') && SYN[w.slice(0, -1)]) || [w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w]);
    const strong = [], weak = [];
    for (let i = 0; i < P.all.length; i++) {
      const nw = P.words[i];
      let n = 0;
      for (const a of alts) if (wordHit(a, nw)) n++;
      const len = nw.length + (HARDWARE.test(P.all[i]) ? 30 : 0);
      if (n === alts.length) strong.push([i, len]); else if (n && alts.length > 1) weak.push([i, -n * 100 + len]);
    }
    strong.sort((a, b) => a[1] - b[1]); weak.sort((a, b) => a[1] - b[1]);
    return { strong: strong.map(x => x[0]), weak: weak.map(x => x[0]), ws };
  }
  function find(q) {
    dropLive();
    S.finds.push(cap(q)); if (S.finds.length > 20) S.finds.shift();
    seen(cap(q), 'typed');
    if (!S.P) return result(cap(q), true);
    const r = search(q);
    if (!r.ws.length) return bot('Please type the part name, like <i>brake shoe</i> or <i>clutch plate</i>.');
    const name = i => S.P.all[i];
    if (r.strong.length === 1) return result(name(r.strong[0]));
    if (r.strong.length) return bot(`Parts for “${esc(q)}”: tap yours` + chips(r.strong.slice(0, 20).map(i => chip(name(i), 'part', name(i))), true) + chips([chip(`Ask for “${cap(q)}”`, 'ask', cap(q))]));
    if (r.weak.length) return bot('Did you mean one of these?' + chips(r.weak.slice(0, 12).map(i => chip(name(i), 'part', name(i))), true) + chips([chip(`No, ask for “${cap(q)}”`, 'ask', cap(q))]));
    return result(cap(q), true);   // not in the catalogue's words: still available, the showroom arranges it
  }
  function result(name, typed) {
    dropLive();
    addPart(name);
    if (!typed) seen(name, 'pick');
    S.mode = S.bike ? 'part' : 'note2';
    bot(`<span class="pb-ok">✅ Available</span><br><b>${esc(name)}</b>${S.label ? ` for your <b>${esc(S.label)}</b>` : ''} is available. We will arrange it for you.`
      + '<br><span class="pb-small">For more details, contact our showroom or send an enquiry. We will call you.</span>'
      + chips([chip('📩 Send enquiry', 'enq'), callChip(), chip('➕ Another part', 'more'), chip('🏍️ Change bike', 'brands')]));
  }
  function askPhone() {
    dropLive();
    const list = S.cart.length ? cartText() : S.note ? [S.note] : [], m = mainBike();
    S.mode = 'phone'; ph('Your 10-digit mobile number');
    bot(`📩 Enquiry: <b>${esc(list.join(', ') || 'spare parts')}</b>${m ? ` · ${esc(m)}` : ''}<br>Please type your <b>10-digit mobile number</b>. Our showroom will call you.` + chips([chip('Cancel', 'cancel')]));
    focus();
  }
  async function sendEnq(text) {
    const phone = phoneOf(text);
    if (!phone) return bot('Please type a valid 10-digit mobile number, like 98XXXXXX10.');
    try {
      const m = mainBike(), src = S.bike && S.label === m ? S.bike : (S.cart.find(c => c.b === m) || {});
      const d = await wait(post('enq', { phone, reg: regSent(), vb: m ? src.vb || '' : '', vm: m ? src.vm || '' : '', bike: m, parts: cartText(), finds: S.finds.slice(-10),
        note: S.note, page: location.href, hp: '' }), 'Sending…');
      S.cart = []; S.note = ''; S.finds = [];
      S.mode = S.bike ? 'part' : ''; ph(S.bike ? 'Type a part name, like brake shoe' : '');
      bot(`✅ Thank you! Your enquiry${d.id ? ` (No. ${d.id})` : ''} is sent. Our showroom will call you soon on ******${phone.slice(-4)}.`
        + chips([chip('🔍 Find another part', 'more'), callChip(), chip('🏠 Main menu', 'menu')]));
    } catch (e) {
      bot(`Sorry, we could not send it${e.status === 429 || e.status === 400 ? ': ' + esc(e.message) : ' right now'}. Please call our showroom.` + chips([callChip(), chip('Try again', 'enq')]));
    }
  }
  function menu() {
    dropLive(); S.mode = ''; ph('');
    const first = box.querySelector('.quick-replies:not(.pb-chips)');
    const m = bot('How else can I help you?');
    if (first) m.querySelector('.message-content').appendChild(first.cloneNode(true));
  }
  function more() {
    if (!S.bike) return askBike();
    S.mode = 'part'; ph('Type a part name, like brake shoe');
    bot(`Which other part for your <b>${esc(S.label)}</b>? Type its name${S.P ? ', or pick a section:' : ':'}` + (S.P ? secChips() : '') + chips([chip('🏍️ Change bike', 'brands')]));
    focus();
  }

  // what was typed (Enter or the send button) while the part finder is on, or a message that asks for a part
  function take(text) {
    if (S.mode && S.mode !== 'phone' && S.mode !== 'note' && !PARTISH.test(text) && !regIn(text) && SITE_Q.test(text) && site()) return away(text);
    you(text); input.value = ''; dropLive();
    const reg = regIn(text);
    switch (S.mode) {
      case 'phone': return sendEnq(text);
      case 'note': S.note = String(text).replace(/\s+/g, ' ').trim().slice(0, 300); return askPhone();
      case 'note2': addPart(cap(text)); return askPhone();
      case 'model': {
        if (reg) return byReg(reg);
        const list = modelsOf(S.models, text);
        if (list.length === 1 || (list.length && norm(list[0].vm) === norm(text))) return setBike({ vb: S.models.vb, brand: S.models.brand, vm: list[0].vm, y: S.regY || 0 });
        if (list.length) return bot('Tap your model:' + modelChips(S.models, list));
        if (PARTISH.test(text)) { S.pend = text; S.mlist = bot(`Noted: <b>${esc(cap(text))}</b>. Now type or tap your <b>${esc(S.models.brand)}</b> model:<div class="pb-list">${modelChips(S.models, S.models.models)}</div>`); return undefined; }
        return start(text);
      }
      case 'part':
        if (reg) return byReg(reg);
        return find(text);
      default: return start(text);
    }
  }
  // a question for the website's own chatbot: it answers (its sendMessage reads the box)
  function site() { try { return typeof sendMessage === 'function' ? sendMessage : null; } catch { return null; } }   // eslint-disable-line no-undef
  function away(text) { dropLive(); S.mode = ''; ph(''); input.value = text; try { site()(); } catch { /* the website's own bot */ } }
  const wants = text => !!S.mode || PARTISH.test(text) || /\bfind\s*part\b/i.test(text) || (!!regIn(text) && !SITE_Q.test(text));

  function act(a, v, el) {
    const label = (el.textContent || '').trim();
    if (a === 'sec' && el.dataset.k && el.dataset.k !== S.key) return;   // a list of another bike
    input.value = ''; dropLive();
    you(a === 'part' ? v : label);
    switch (a) {
      case 'brand': return pickBrand(v);
      case 'bike': { let b = null; try { b = JSON.parse(v); } catch { return; } return setBike(b, '🏍️ '); }
      case 'brands': S.reg = ''; S.regFor = ''; S.regY = 0; return askBike();
      case 'other': S.bike = null; S.label = ''; S.key = ''; S.P = null; if (S.regFor) { S.reg = ''; S.regFor = ''; } S.mode = 'note'; ph('Your bike and the part you need'); return bot('Please type your bike (brand and model) and the part you need:');
      case 'sec': return showSec(+v);
      case 'secs': return S.P ? bot('Pick a section:' + secChips()) : more();
      case 'part': return result(v);
      case 'ask': return result(v, true);
      case 'enq': return S.cart.length || S.note ? askPhone() : more();
      case 'more': return more();
      case 'cancel': S.mode = S.bike ? 'part' : ''; ph(S.bike ? 'Type a part name, like brake shoe' : ''); return bot('OK. You can send the enquiry any time.' + chips([chip('📩 Send enquiry', 'enq'), chip('➕ Another part', 'more')]));
      case 'menu': return menu();
      case 'start': return askBike();
      default: return undefined;
    }
  }
  // live: the models or the parts that match what is being typed
  function live() {
    const t = input.value.trim();
    if (S.mode === 'model' && S.models && S.mlist && S.mlist.isConnected) {
      const l = S.mlist.querySelector('.pb-list'), list = modelsOf(S.models, t);
      if (l) l.innerHTML = list.length ? modelChips(S.models, list) : `<p class="pb-small">No ${esc(S.models.brand)} model named “${esc(t)}”. Check the name, or type your vehicle number.</p>`;
      return;
    }
    if (S.mode !== 'part' || !S.P || t.length < 2 || regIn(t)) { dropLive(); return; }
    const r = search(t), ids = (r.strong.length ? r.strong : r.weak).slice(0, 8);
    if (!ids.length) { dropLive(); return; }
    const html = `<span class="pb-small">Matching parts (tap one, or press Enter)</span>` + chips(ids.map(i => chip(S.P.all[i], 'part', S.P.all[i])));
    if (S.live && S.live.isConnected) { S.live.querySelector('.message-content').innerHTML = html; scroll(); } else S.live = bot(html, 'pb-live');
  }

  // ---------------- into the website's chatbot ------------------------------------------------------------------------------
  const CSS = `.pb-chips.pb-scroll{max-height:min(250px,40vh);overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
:where(.pb-chips){display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
:where(.pb-chip){cursor:pointer;text-align:left;line-height:1.25}
.pb-call{text-decoration:none;display:inline-flex;align-items:center}
.pb-ok{display:inline-block;background:#15803d;color:#fff;font-weight:700;font-size:12px;letter-spacing:.02em;padding:3px 10px;border-radius:999px;margin-bottom:6px}
.pb-small{font-size:12px;opacity:.8}
.pb-dots{display:inline-flex;gap:4px;vertical-align:middle;padding:4px 0}
.pb-dots i{width:7px;height:7px;border-radius:50%;background:currentColor;opacity:.3;animation:pbdot 1s infinite ease-in-out}
.pb-dots i:nth-child(2){animation-delay:.15s}.pb-dots i:nth-child(3){animation-delay:.3s}
@keyframes pbdot{0%,80%,100%{opacity:.25;transform:translateY(0)}40%{opacity:.9;transform:translateY(-3px)}}
:where(.message.user.pb-m){display:flex}:where(.message.user.pb-m>.message-content){margin-left:auto}
@media (prefers-reduced-motion:reduce){.pb-dots i{animation:none;opacity:.6}}`;
  function setup() {
    win = document.getElementById('chatbotWindow'); box = document.getElementById('chatMessages'); input = document.getElementById('chatInput');
    if (!win || !box || !input) { console.warn('Bike Surgeon part finder: no chatbot on this page'); return; }
    const st = document.createElement('style'); st.id = 'pb-style'; st.textContent = CSS; document.head.appendChild(st);
    // the welcome's "Spare Parts" becomes "Find Part", first
    const btns = [...box.querySelectorAll('.quick-reply-btn')];
    if (!btns.some(b => /find\s*part/i.test(b.textContent))) {
      const sp = btns.find(b => /spare\s*part/i.test(b.textContent + ' ' + (b.getAttribute('onclick') || '')));
      if (sp) { sp.textContent = '🔍 Find Part'; if (sp.parentNode.firstElementChild !== sp) sp.parentNode.insertBefore(sp, sp.parentNode.firstElementChild); }
    }
    // clicks: our buttons, the "Find Part" / "Spare Parts" buttons, the send button (before the website's own handlers)
    document.addEventListener('click', e => {
      const t = e.target && e.target.closest ? e.target.closest('button, a') : null;
      if (!t || !win.contains(t)) {
        if (t && t.closest('.chatbot-button')) brandList();   // the chat opens: the brands ready
        return;
      }
      if (t.classList.contains('pb-call')) return;
      if (t.dataset.pb) { e.preventDefault(); e.stopImmediatePropagation(); act(t.dataset.pb, t.dataset.v || '', t); return; }
      if (t.classList.contains('chatbot-send-btn')) {
        const text = input.value.trim();
        if (text && wants(text)) { e.preventDefault(); e.stopImmediatePropagation(); take(text); }
        return;
      }
      if (t.classList.contains('quick-reply-btn')) {
        if (/find\s*part|spare\s*part/i.test(t.textContent + ' ' + (t.getAttribute('onclick') || ''))) {
          e.preventDefault(); e.stopImmediatePropagation();
          you('Find Part'); S.pend = ''; return S.bike ? more() : askBike();
        }
        dropLive(); S.mode = ''; ph('');   // another of the website's own answers (Booking, Pricing ...)
      }
    }, true);
    // Enter in the box (the website listens to keypress)
    document.addEventListener('keydown', e => {
      if (e.target !== input || e.key !== 'Enter' || e.isComposing || e.shiftKey) return;
      const text = input.value.trim();
      if (!text || !wants(text)) return;
      e.preventDefault(); e.stopImmediatePropagation(); S.swallow = true; take(text);
    }, true);
    document.addEventListener('keypress', e => { if (e.target === input && e.key === 'Enter' && S.swallow) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    document.addEventListener('keyup', e => { if (e.target === input && e.key === 'Enter') S.swallow = false; }, true);
    input.addEventListener('input', () => { clearTimeout(S.liveT); S.liveT = setTimeout(live, 110); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
})();
