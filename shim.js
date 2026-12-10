/* Pancake game shim. Added to the start of every hosted game's page by tools/build_site.py.
   Hosted games run in a sandboxed frame with no access to Pancake's own storage or cookies.
   Pancake passes the game's saved data in the page address (#pancake=...), and this shim
   removes it from the address straight away. It gives the game a private localStorage that Pancake saves for it, reports load
   errors to Pancake, and does nothing when the game page is opened on its own. */
(function () {
  var P = {};
  try {
    var m = /(?:^#|&)pancake=([^&]*)/.exec(location.hash || '');
    if (m) {
      var n = JSON.parse(decodeURIComponent(m[1]));
      if (n && n.pk === 1) P = n;
      // Remove Pancake's data from the address before the game's own code runs.
      try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {}
    }
  } catch (e) {}
  if (!P.id || window.parent === window) return;
  function send(msg) { msg.pk = 1; msg.id = P.id; try { window.parent.postMessage(msg, '*'); } catch (e) {} }
  function store(init, persist) {
    var d = Object.create(null), t = 0;
    if (init && typeof init === 'object') for (var k in init) d[k] = String(init[k]);
    function flush() { if (!persist) return; clearTimeout(t); t = setTimeout(function () { var o = {}; for (var k in d) o[k] = d[k]; send({ type: 'save', data: o }); }, 300); }
    var api = {
      getItem: function (k) { k = String(k); return k in d ? d[k] : null; },
      setItem: function (k, v) { d[String(k)] = String(v); flush(); },
      removeItem: function (k) { delete d[String(k)]; flush(); },
      clear: function () { for (var k in d) delete d[k]; flush(); },
      key: function (i) { var ks = Object.keys(d); return i < ks.length ? ks[i] : null; },
      get length() { return Object.keys(d).length; }
    };
    if (typeof Proxy !== 'function') return api;
    return new Proxy(api, {
      get: function (o, k) { if (k in o) return o[k]; return typeof k === 'string' && k in d ? d[k] : undefined; },
      set: function (o, k, v) { if (!(k in o)) o.setItem(k, v); return true; },
      deleteProperty: function (o, k) { if (!(k in o)) o.removeItem(k); return true; },
      has: function (o, k) { return k in o || k in d; },
      ownKeys: function () { return Object.keys(d); },
      getOwnPropertyDescriptor: function (o, k) { return k in d ? { value: d[k], enumerable: true, configurable: true, writable: true } : undefined; }
    });
  }
  var blocked = false;
  try { void window.localStorage.length; } catch (e) { blocked = true; }
  if (blocked) {
    try { Object.defineProperty(window, 'localStorage', { value: store(P.ls, true), configurable: true }); } catch (e) {}
    try { Object.defineProperty(window, 'sessionStorage', { value: store({}, false), configurable: true }); } catch (e) {}
    try { void document.cookie; } catch (e) {
      var jar = '';
      try { Object.defineProperty(document, 'cookie', { get: function () { return jar; }, set: function (v) { var p = String(v).split(';')[0]; jar = jar ? jar + '; ' + p : p; }, configurable: true }); } catch (e2) {}
    }
  }
  var errs = 0;
  window.addEventListener('error', function (ev) { if (errs++ < 3) send({ type: 'error', msg: String((ev && ev.message) || 'Error').slice(0, 200) }); });
  window.addEventListener('load', function () { send({ type: 'ready' }); });
})();
