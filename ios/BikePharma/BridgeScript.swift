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
