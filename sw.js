/* Ordena · permite abrir la app sin señal. Sube el número de versión cuando publiques cambios. */
var C = 'ordena-v12';
var ARCH = ['./', 'index.html', 'app.css', 'app.js', 'nube.js', 'lector.js', 'fflate.js', 'importar.js', 'fotos.js', 'config.js', 'supabase.js', 'zxing-reader.js', 'zxing_reader.wasm', 'icono-48.png', 'icono-96.png', 'icono-192.png', 'icono-512.png', 'icono-maskable-512.png', 'apple-touch-icon.png', 'marca.svg', 'logo.svg', 'logo-oscuro.svg', 'texto.svg', 'fuentes/bricolage.woff2', 'fuentes/figtree.woff2', 'fuentes/plexmono-500.woff2', 'fuentes/plexmono-700.woff2', 'manifest.webmanifest'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(C).then(function (c) { return c.addAll(ARCH.map(function (u) { return new Request(u, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== C; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.open(C).then(function (c) {
    return c.match(r, { ignoreSearch: true }).then(function (hit) {
      var red = fetch(r.url, { cache: 'no-cache' }).then(function (res) { if (res && res.ok) c.put(r, res.clone()); return res; }).catch(function () { return hit; });
      return hit || red;
    });
  }));
});
