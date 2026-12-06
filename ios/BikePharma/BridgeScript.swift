import Foundation

/// Small helpers added to the Bike Pharma screens inside the iPhone app.
enum BridgeScript {
    static let atStart = #"""
    (function () {
      if (window.BPNative) return;
      function post(m) {
        try { window.webkit.messageHandlers.bp.postMessage(m); return true; } catch (e) { return false; }
      }
      function toBase64(blob) {
        return new Promise(function (ok, bad) {
          var r = new FileReader();
          r.onload = function () { var s = String(r.result); ok(s.slice(s.indexOf(',') + 1)); };
          r.onerror = function () { bad(r.error); };
          r.readAsDataURL(blob);
        });
      }
      var N = {
        ios: true,
        print: function (html, title) {
          return post({ kind: 'print', html: String(html || ''), title: String(title || document.title || 'Bike Pharma') });
        },
        save: function (data, name, type) {
          var blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
          return toBase64(blob).then(function (b) { return post({ kind: 'save', b64: b, name: String(name || 'file') }); });
        },
        share: function (d) {
          d = d || {};
          return post({ kind: 'share', text: String(d.text || d.title || ''), url: String(d.url || '') });
        }
      };
      Object.defineProperty(window, 'BPNative', { value: N, writable: false, configurable: false });

      window.print = function () {
        var copy = document.documentElement.cloneNode(true);
        Array.prototype.forEach.call(copy.querySelectorAll('script'), function (s) { s.parentNode.removeChild(s); });
        N.print('<!doctype html>' + copy.outerHTML, document.title);
      };

      function grab(a) {
        var href = a.getAttribute('href') || '';
        if (!a.hasAttribute('download') || !/^(blob|data):/i.test(href)) return false;
        var name = a.getAttribute('download') || 'file';
        fetch(href).then(function (r) { return r.blob(); }).then(function (b) { return N.save(b, name); }).catch(function () {});
        return true;
      }
      var click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (grab(this)) return;
        return click.apply(this, arguments);
      };
      document.addEventListener('click', function (e) {
        var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
        if (a && grab(a)) { e.preventDefault(); e.stopImmediatePropagation(); }
      }, true);

      if (!navigator.share) {
        try { navigator.share = function (d) { N.share(d); return Promise.resolve(); }; } catch (e) {}
      }

      var geoWait = {}, geoNext = 0;
      window.__bpGeo = function (id, ok, lat, lng, acc, code, msg) {
        var w = geoWait[id]; delete geoWait[id];
        if (!w) return;
        if (ok) {
          if (w.s) w.s({ coords: { latitude: lat, longitude: lng, accuracy: acc, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() });
        } else if (w.e) {
          w.e({ code: code, message: msg, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
        }
      };
      if (navigator.geolocation) {
        var g = navigator.geolocation;
        try {
          g.getCurrentPosition = function (s, e) {
            var id = ++geoNext;
            geoWait[id] = { s: s, e: e };
            if (!post({ kind: 'location', id: id })) window.__bpGeo(id, false, 0, 0, 0, 2, 'Location is not available');
          };
          g.watchPosition = function (s, e) { g.getCurrentPosition(s, e); return 0; };
          g.clearWatch = function () {};
        } catch (e) {}
      }

      /* the iPhone's top bar takes the colour of the screen under it */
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
          var b = document.body ? rgb(getComputedStyle(document.body).backgroundColor) : null;
          layers.push(b && b[3] >= 1 ? b : (document.documentElement.dataset.theme === 'dark' ? [18, 18, 18, 1] : [255, 255, 255, 1]));
        }
        var out = layers[layers.length - 1].slice(0, 3);
        for (var j = layers.length - 2; j >= 0; j--) {
          var a = layers[j][3];
          out = [0, 1, 2].map(function (k) { return layers[j][k] * a + out[k] * (1 - a); });
        }
        return '#' + out.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join('');
      }
      var lastTop = '', barsSoon = 0;
      function bars() {
        barsSoon = 0;
        if (document.hidden || !window.innerWidth || !window.innerHeight) return;
        var top = colourAt(window.innerWidth / 2, 1);
        if (top !== lastTop) { lastTop = top; post({ kind: 'bars', top: top }); }
      }
      function barsLater() { if (!barsSoon) barsSoon = setTimeout(bars, 120); }
      Object.defineProperty(window, '__bpBars', { value: function () { lastTop = ''; bars(); } });

      /* the first screen is drawn: the opening screen can go */
      (function () {
        var done = false, mo = null;
        function check() {
          if (done) return;
          var vp = document.getElementById('vp');
          if (!vp || !vp.firstElementChild || vp.textContent.trim().length < 20) return;
          done = true;
          if (mo) mo.disconnect();
          requestAnimationFrame(function () {
            requestAnimationFrame(function () {
              bars();
              post({ kind: 'ready' });
              new MutationObserver(barsLater).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
              window.addEventListener('resize', barsLater);
              document.addEventListener('visibilitychange', function () { lastTop = ''; barsLater(); });
              document.addEventListener('transitionend', barsLater, true);
            });
          });
        }
        mo = new MutationObserver(check);
        mo.observe(document, { childList: true, subtree: true });
        document.addEventListener('DOMContentLoaded', check);
        window.addEventListener('load', check);
      })();
    })();
    """#

    static let atEnd = #"""
    (function () {
      var s = document.createElement('style');
      s.textContent = 'a,img{-webkit-touch-callout:none}';
      (document.head || document.documentElement).appendChild(s);
    })();
    """#
}
