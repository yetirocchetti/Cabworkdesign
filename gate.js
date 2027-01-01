// A light curtain over the whole site (owner, 2026-11-27; again over the contractor sample, 2027-01-01),
// with a one-day cookie. It keeps passers-by and crawlers out; it is not real security: the check
// runs in the browser and these files are public. The password is kept here only as its SHA-256.
(function () {
  var HASH = '9441024eb2ef00224fabf6be7916fa10e00e9cdd5f8a9e6f81afbbb44f00faa2';
  var COOKIE = 'cw_gate';
  var open = document.cookie.split('; ').indexOf(COOKIE + '=1') !== -1;
  var form = document.currentScript.hasAttribute('data-form');   // only password.html carries the form
  var root = document.currentScript.src.replace(/gate\.js.*$/, '');
  if (!form) {
    if (!open) { document.documentElement.style.visibility = 'hidden'; location.replace(root + 'password.html'); }
    return;
  }
  // Back to the page of this site that sent the visitor here, or the front page.
  function enter() {
    var from = document.referrer;
    location.replace(from.indexOf(root) === 0 && from.indexOf(root + 'password.html') !== 0 ? from : root);
  }
  if (open) { enter(); return; }
  document.addEventListener('DOMContentLoaded', function () {
    var f = document.getElementById('gate'), input = document.getElementById('gate-pw'), err = document.getElementById('gate-err');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      crypto.subtle.digest('SHA-256', new TextEncoder().encode(input.value)).then(function (buf) {
        var hex = Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
        if (hex === HASH) {
          document.cookie = COOKIE + '=1; max-age=86400; path=/; SameSite=Lax; Secure';
          enter();
        } else { err.hidden = false; input.value = ''; input.focus(); }
      });
    });
  });
})();
