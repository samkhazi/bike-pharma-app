// Bike Surgeon Attendance, the Android app (attendance/app): the shop screen with no "Turn on this screen" login.
// The key below is a shop screen on the server (update.sh adds it), so nobody logs in on the app. It is not a secret
// (Sam 30 Nov: no login): every mark still needs that staff member's own face, a blink and the shop's place (GPS or
// the shop's internet), checked by the server. This file runs first, before the attendance's own scripts.
(function () {
  var KEY = '5533d89fb02abc5e67c3cf71deaa307ce1ae547be76b145ed8b499b6579ba667';
  try {
    var t = JSON.parse(localStorage.getItem('bs_kiosk') || '""');
    if (!t) localStorage.setItem('bs_kiosk', JSON.stringify(KEY));
  } catch (e) { /* no storage: the page asks for the login */ }
  // the files are inside the app: no service worker
  try {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = function () { return Promise.reject(new Error('not in the app')); };
      navigator.serviceWorker.getRegistrations().then(function (rs) { rs.forEach(function (r) { r.unregister(); }); }).catch(function () {});
    }
  } catch (e) { /* none */ }
  var css = document.createElement('style');
  css.textContent = '#off{display:none!important}' +
    '.app-admin{display:inline-block;margin-top:12px;padding:9px 16px;border-radius:999px;border:1px solid #d0d0d0;color:#111;' +
    'background:#fff;text-decoration:none;font-weight:600;font-size:13px}';
  document.head.appendChild(css);
  // "Admin login" at the bottom of the shop screen (the admin pages open from the server, in the app)
  document.addEventListener('DOMContentLoaded', function () {
    var app = document.getElementById('app'), shown = false;
    if (app) new MutationObserver(function () {
      var f = app.querySelector('.kfoot');
      if (f && !f.querySelector('.app-admin')) {
        var a = document.createElement('a'); a.href = 'admin/'; a.className = 'app-admin'; a.textContent = 'Admin login';
        f.appendChild(a);
      }
      if (!shown && app.querySelector('.kbar')) { shown = true; console.log('BSATT staff list shown'); }
    }).observe(app, { childList: true, subtree: true });
    console.log('BSATT app-mode ready: face-api ' + (window.faceapi ? 'in the app' : 'MISSING') + ', key ' + (localStorage.getItem('bs_kiosk') ? 'set' : 'MISSING'));
    // the emulator check on GitHub (it has no internet): the face models load from inside the app and the face check gets ready
    var tries = 0, poll = setInterval(function () {
      var p = null;
      try { p = modelsReady; } catch (e) { p = null; }
      if (p) {
        clearInterval(poll);
        p.then(function () { console.log('BSATT models: all loaded (' + (window.faceapi && faceapi.tf ? faceapi.tf.getBackend() : '?') + ')'); }, function (e) { console.log('BSATT models: NOT loaded: ' + (e && e.message)); });
      } else if (++tries >= 60) { clearInterval(poll); console.log('BSATT models: NOT loaded (never asked)'); }
    }, 2000);
  });
})();
