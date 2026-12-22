/* Ordena · permite abrir la app sin señal. Sube el número de versión cuando publiques cambios. */
var C = 'ordena-v1';
var ARCH = ['./', 'index.html', 'app.css', 'app.js', 'nube.js', 'lector.js', 'fflate.js', 'importar.js', 'config.js', 'supabase.js', 'zxing-reader.js', 'zxing_reader.wasm', 'icono-48.png', 'icono-96.png', 'icono-192.png', 'icono-512.png', 'manifest.webmanifest'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(C).then(function (c) { return c.addAll(ARCH); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== C; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.open(C).then(function (c) {
    return c.match(r, { ignoreSearch: true }).then(function (hit) {
      var red = fetch(r).then(function (res) { if (res && res.ok) c.put(r, res.clone()); return res; }).catch(function () { return hit; });
      return hit || red;
    });
  }));
});
