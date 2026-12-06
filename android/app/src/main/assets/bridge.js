/* Bike Pharma Android app: put at the top of the app screens (app.html) by the app itself, before their own scripts.
   The phone does what a browser would: print and save bills, share, copy, voice search, OTP from the SMS, Back closes a sheet first.
   %TOKEN% is new on every app start, so only this page (not a frame from another site) can call the app. */
(function () {
  'use strict';
  if (window.BPNative) return;
  var A = window.__bpa, T = '%TOKEN%';
  if (!A || !A.call) return;
  var waits = {}, speakers = {}, next = 0;

  function call(m, a) {
    try { var r = A.call(T, m, JSON.stringify(a || {})); return r == null ? '' : String(r); } catch (e) { return ''; }
  }
  function abortErr(m) { try { return new DOMException(m || 'Stopped', 'AbortError'); } catch (e) { var x = new Error(m || 'Stopped'); x.name = 'AbortError'; return x; } }

  /* answers from the phone */
  Object.defineProperty(window, '__bpn', {
    configurable: false, writable: false, enumerable: false,
    value: function (d) {
      if (!d) return;
      if (d.sp) { var s = speakers[d.sp]; if (s) s._from(d); return; }
      var w = waits[d.id];
      if (!w) return;
      delete waits[d.id];
      if (d.ok) w.ok(d.v); else w.bad(d.e);
    }
  });

  /* ---------- files: a bill or list the page makes (blob or data link with download=) goes to Downloads ---------- */
  var blobs = {};
  try {
    var mk = URL.createObjectURL, rv = URL.revokeObjectURL;
    URL.createObjectURL = function (o) { var u = mk.call(URL, o); try { if (o instanceof Blob) blobs[u] = o; } catch (e) {} return u; };
    URL.revokeObjectURL = function (u) { setTimeout(function () { delete blobs[u]; try { rv.call(URL, u); } catch (e) {} }, 60000); };
  } catch (e) {}

  function toBase64(blob) {
    return new Promise(function (ok, bad) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result); ok(s.slice(s.indexOf(',') + 1)); };
      r.onerror = function () { bad(r.error); };
      r.readAsDataURL(blob);
    });
  }
  function save(data, name, type) {
    var blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
    return toBase64(blob).then(function (b64) {
      var id = ++next, step = 262144;
      if (call('saveStart', { id: id, name: String(name || 'file'), type: String(type || blob.type || '') }) !== '1') throw new Error('Could not save');
      for (var i = 0; i < b64.length; i += step) {
        if (call('saveChunk', { id: id, b64: b64.slice(i, i + step) }) !== '1') throw new Error('Could not save');
      }
      call('saveEnd', { id: id });
      return true;
    });
  }
  function saveUrl(href, name) {
    var b = blobs[href];
    var got = b ? Promise.resolve(b) : fetch(href).then(function (r) { return r.blob(); });
    return got.then(function (blob) { return save(blob, name, blob.type); }).catch(function () { call('toast', { text: 'Could not save the file. Please try again.' }); });
  }
  Object.defineProperty(window, '__bpSaveUrl', { value: saveUrl });
  function grab(a) {
    var href = a.getAttribute('href') || '';
    if (!a.hasAttribute('download') || !/^(blob|data):/i.test(href)) return false;
    saveUrl(a.href || href, a.getAttribute('download') || 'file');
    return true;
  }
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (grab(this)) return; return click.apply(this, arguments); };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
    if (a && grab(a)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  /* ---------- what the app screens can ask the phone (same names as the iPhone app) ---------- */
  var N = {
    android: true,
    platform: 'android',
    version: '%VERSION%',
    print: function (html, title) { return call('print', { html: String(html || ''), title: String(title || document.title || 'Bike Pharma') }) === '1'; },
    save: save,
    share: function (d) { d = d || {}; return call('share', { text: String(d.text || ''), url: String(d.url || ''), title: String(d.title || '') }) === '1'; },
    copy: function (t) { return call('copy', { text: String(t == null ? '' : t) }) === '1'; },
    vibrate: function (ms) { return call('vibrate', { ms: +ms || 30 }) === '1'; }
  };
  Object.defineProperty(window, 'BPNative', { value: N, writable: false, configurable: false });

  window.print = function () {
    var copy = document.documentElement.cloneNode(true);
    Array.prototype.forEach.call(copy.querySelectorAll('script'), function (s) { s.parentNode.removeChild(s); });
    N.print('<!doctype html>' + copy.outerHTML, document.title);
  };

  /* share and copy: the phone's own share sheet and clipboard */
  if (!navigator.share) {
    try {
      Object.defineProperty(navigator, 'share', { configurable: true, value: function (d) {
        d = d || {};
        if (d.files && d.files.length) return Promise.reject(new DOMException('Files cannot be shared from here', 'NotSupportedError'));
        return N.share(d) ? Promise.resolve() : Promise.reject(abortErr('Share failed'));
      } });
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: function (d) { return !(d && d.files && d.files.length); } });
    } catch (e) {}
  }
  (function () {
    var w = function (t) { return N.copy(t) ? Promise.resolve() : Promise.reject(new DOMException('Copy failed', 'NotAllowedError')); };
    var r = function () { return Promise.resolve(call('paste', {})); };
    try {
      if (navigator.clipboard) { navigator.clipboard.writeText = w; navigator.clipboard.readText = r; }
      else Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: w, readText: r } });
    } catch (e) {}
  })();

  /* ---------- OTP: the phone reads it from the SMS (the phone asks the customer once: Allow) ---------- */
  (function () {
    var get = function (o) {
      return new Promise(function (ok, bad) {
        var sig = o && o.signal;
        if (sig && sig.aborted) { bad(abortErr()); return; }
        var id = ++next;
        waits[id] = { ok: function (v) { ok({ type: 'otp', id: 'otp', code: String(v && v.code || '') }); }, bad: function (e) { bad(abortErr(e)); } };
        if (sig) sig.addEventListener('abort', function () { if (waits[id]) { delete waits[id]; call('otpStop', { id: id }); bad(abortErr()); } });
        call('otp', { id: id });
      });
    };
    try { if (!window.OTPCredential) Object.defineProperty(window, 'OTPCredential', { configurable: true, writable: true, value: function OTPCredential() {} }); } catch (e) {}
    var c = navigator.credentials, before = c && c.get ? c.get.bind(c) : null;
    var both = function (o) {
      if (o && o.otp) return get(o);
      return before ? before(o) : Promise.reject(new DOMException('Not supported', 'NotSupportedError'));
    };
    try {
      if (c) c.get = both;
      else Object.defineProperty(navigator, 'credentials', { configurable: true, value: { get: both } });
    } catch (e) {}
  })();

  /* ---------- voice search: the phone's own speech recognizer (Hindi, English, Kannada) ---------- */
  (function () {
    if (call('speechAvail', {}) !== '1') {
      try { Object.defineProperty(window, 'SpeechRecognition', { configurable: true, writable: true, value: undefined }); } catch (e) {}
      try { Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, writable: true, value: undefined }); } catch (e) {}
      return;
    }
    function List(alts, fin) {
      var r = alts.map(function (t, i) { return { transcript: String(t), confidence: i ? 0.5 : 0.9 }; });
      r.isFinal = !!fin;
      r.item = function (i) { return r[i]; };
      return r;
    }
    function SR() {
      this.lang = ''; this.interimResults = false; this.maxAlternatives = 1; this.continuous = false; this.grammars = null;
      this.onstart = this.onaudiostart = this.onspeechstart = this.onspeechend = this.onaudioend = this.onresult = this.onnomatch = this.onerror = this.onend = null;
      this._id = 0; this._on = {};
    }
    SR.prototype.addEventListener = function (t, f) { (this._on[t] = this._on[t] || []).push(f); };
    SR.prototype.removeEventListener = function (t, f) { var a = this._on[t] || [], i = a.indexOf(f); if (i >= 0) a.splice(i, 1); };
    SR.prototype._fire = function (t, e) {
      e = e || {}; e.type = t; e.target = e.currentTarget = this;
      var h = this['on' + t], me = this;
      try { if (typeof h === 'function') h.call(me, e); } catch (x) { setTimeout(function () { throw x; }); }
      (this._on[t] || []).slice().forEach(function (f) { try { f.call(me, e); } catch (x) { setTimeout(function () { throw x; }); } });
    };
    SR.prototype._from = function (d) {
      if (d.ev === 'result') {
        var res = [List(d.alts || [], d.fin)];
        res.item = function (i) { return res[i]; };
        this._fire('result', { results: res, resultIndex: 0 });
      } else if (d.ev === 'error') {
        this._fire('error', { error: d.error || 'aborted', message: '' });
      } else if (d.ev === 'end') {
        delete speakers[this._id]; this._id = 0;
        this._fire('end');
      } else {
        this._fire(d.ev);
      }
    };
    SR.prototype.start = function () {
      if (this._id) throw new DOMException('Already listening', 'InvalidStateError');
      var id = ++next;
      this._id = id; speakers[id] = this;
      call('speechStart', { id: id, lang: this.lang || document.documentElement.lang || 'en-IN', interim: !!this.interimResults, max: Math.max(1, this.maxAlternatives | 0) });
    };
    SR.prototype.stop = function () { if (this._id) call('speechStop', { id: this._id }); };
    SR.prototype.abort = function () { if (this._id) call('speechAbort', { id: this._id }); };
    try { Object.defineProperty(window, 'SpeechRecognition', { configurable: true, writable: true, value: SR }); } catch (e) {}
    try { Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, writable: true, value: SR }); } catch (e) {}
  })();

  /* ---------- Back: an open sheet or picture closes first, like tapping outside it ---------- */
  Object.defineProperty(window, '__bpBack', { value: function () {
    try {
      var z = document.querySelector('.fpz');
      if (z) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); if (!document.contains(z)) return 'closed'; }
      var s = document.querySelectorAll('.scrim');
      if (s.length) {
        var d = s[s.length - 1];
        if (typeof d.onclick === 'function') d.onclick({ target: d, currentTarget: d, preventDefault: function () {}, stopPropagation: function () {} });
        if (document.contains(d)) d.remove();
        return 'closed';
      }
    } catch (e) {}
    return '';
  } });

  /* ---------- the phone's top and bottom bars take the colour of the screen under them ---------- */
  function rgb(c) {
    var m = /rgba?\(([^)]+)\)/.exec(c || '');
    if (!m) return null;
    var p = m[1].split(/[\s,\/]+/).filter(Boolean).map(parseFloat);
    return [p[0] || 0, p[1] || 0, p[2] || 0, p.length > 3 ? p[3] : 1];
  }
  function colourAt(x, y) {
    var els = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [], layers = [];
    for (var i = 0; i < els.length; i++) {
      var c = rgb(getComputedStyle(els[i]).backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
    }
    if (!layers.length || layers[layers.length - 1][3] < 1) {
      var b = rgb(getComputedStyle(document.body).backgroundColor);
      layers.push(b && b[3] >= 1 ? b : (document.documentElement.dataset.theme === 'dark' ? [18, 18, 18, 1] : [255, 255, 255, 1]));
    }
    var out = layers[layers.length - 1].slice(0, 3);
    for (var j = layers.length - 2; j >= 0; j--) {
      var a = layers[j][3];
      out = [0, 1, 2].map(function (k) { return layers[j][k] * a + out[k] * (1 - a); });
    }
    return '#' + out.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join('');
  }
  var lastBars = '', barsSoon = 0;
  function bars() {
    barsSoon = 0;
    if (document.hidden) return;
    var w = window.innerWidth, h = window.innerHeight;
    if (!w || !h) return;
    var top = colourAt(w / 2, 1), bottom = colourAt(w / 2, h - 1), key = top + bottom;
    if (key !== lastBars) { lastBars = key; call('bars', { top: top, bottom: bottom }); }
  }
  function barsLater() { if (!barsSoon) barsSoon = setTimeout(bars, 120); }
  /* the app asks again when its opening screen has gone */
  Object.defineProperty(window, '__bpBars', { value: function () { lastBars = ''; bars(); } });

  /* ---------- the first screen is up: the app's opening screen can go ---------- */
  /* how long it took, by the app screens' own clock (ms since they began to load), for the app's log */
  function timing() {
    var o = {};
    try {
      o.t = Math.round(performance.now());
      var n = performance.getEntriesByType('navigation')[0];
      if (n) o.dom = Math.round(n.domContentLoadedEventEnd);
      performance.getEntriesByType('resource').forEach(function (e) {
        if (!o.boot && /\/api\/boot(\?|$)/.test(e.name)) o.boot = [Math.round(e.startTime), Math.round(e.responseEnd), Math.round((e.decodedBodySize || 0) / 1024)];
      });
    } catch (e) {}
    return o;
  }
  (function () {
    var done = false, mo = null;
    function check() {
      if (done) return;
      var vp = document.getElementById('vp');
      if (!vp || !vp.firstElementChild || vp.textContent.trim().length < 20) return;
      done = true;
      if (mo) mo.disconnect();
      setTimeout(function () {
        bars();
        call('ready', timing());
        new MutationObserver(barsLater).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
        window.addEventListener('resize', barsLater);
        document.addEventListener('visibilitychange', function () { lastBars = ''; barsLater(); });
        document.addEventListener('transitionend', barsLater, true);
      }, 30);
    }
    mo = new MutationObserver(check);
    mo.observe(document, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', check);
    window.addEventListener('load', check);
  })();

  /* a phone app, not a page: no grey flash on tap, no text selection or picture menu on buttons and pictures */
  (function () {
    var st = document.createElement('style');
    st.textContent = 'html{-webkit-tap-highlight-color:transparent}button,[role=button],a,img,label,svg{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}';
    (document.head || document.documentElement).appendChild(st);
  })();
})();
