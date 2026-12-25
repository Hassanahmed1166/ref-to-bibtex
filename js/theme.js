/** Shared theme handling: stored choice, else the OS preference. Loaded in <head> to avoid a flash. */
(function () {
  var VERSION = '6.0.1';                       // the only place the version number is set; see CHANGELOG.md. Also update ?v= in the four .html files
  window.AC_VERSION = VERSION;
  var KEY = 'authenticite-theme', root = document.documentElement;
  function stored() { try { return localStorage.getItem(KEY); } catch (_) { return null; } }
  function current() { return stored() || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'); }
  function apply(t) {
    root.setAttribute('data-theme', t);
    var b = document.getElementById('themeBtn');
    if (b) { b.textContent = t === 'dark' ? '☀ Light' : '☾ Dark'; b.setAttribute('aria-label', 'Switch to ' + (t === 'dark' ? 'light' : 'dark') + ' theme'); }
  }
  apply(current());
  document.addEventListener('DOMContentLoaded', function () {
    apply(root.getAttribute('data-theme'));
    document.querySelectorAll('[data-version]').forEach(function (e) { e.textContent = 'v' + VERSION; });
    var b = document.getElementById('themeBtn');
    if (b) b.addEventListener('click', function () {
      var t = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(KEY, t); } catch (_) {}
      apply(t);
    });
  });
})();
