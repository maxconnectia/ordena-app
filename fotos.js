/* Ordena · fotos de los productos: se achican, se guardan en el celular y se suben cuando hay señal */
(function () {
  'use strict';
  var BD = 'ordena-fotos', ALM = 'trabajos';
  var enMemoria = [];            // respaldo si el navegador no deja usar IndexedDB
  var oyentes = [], alSubir = [], enviando = false, timer = null, empresaActiva = null, fallidos = {}, sinSenal = false;

  /* ---------- almacenamiento local (IndexedDB) ---------- */
  function abrir() {
    return new Promise(function (ok, no) {
      try {
        var r = indexedDB.open(BD, 1);
        r.onupgradeneeded = function () { r.result.createObjectStore(ALM, { keyPath: 'id' }); };
        r.onsuccess = function () { ok(r.result); };
        r.onerror = function () { no(r.error); };
      } catch (e) { no(e); }
    });
  }
  function operar(modo, fn) {
    return abrir().then(function (db) {
      return new Promise(function (ok, no) {
        var t = db.transaction(ALM, modo), req = fn(t.objectStore(ALM));
        t.oncomplete = function () { db.close(); ok(req && req.result); };
        t.onerror = t.onabort = function () { db.close(); no(t.error); };
      });
    });
  }
  function todos() { return operar('readonly', function (s) { return s.getAll(); }).then(function (l) { return l || []; }).catch(function () { return enMemoria.slice(); }); }
  function guardar(job) {
    return operar('readwrite', function (s) { return s.put(job); }).catch(function () { enMemoria.push(job); });
  }
  function quitar(id) {
    enMemoria = enMemoria.filter(function (j) { return j.id !== id; });
    return operar('readwrite', function (s) { return s.delete(id); }).catch(function () { });
  }
  function cuenta() { return todos().then(function (l) { return l.filter(function (j) { return !empresaActiva || j.empresa_id === empresaActiva; }).length; }); }
  function avisar() { oyentes.forEach(function (f) { try { f(); } catch (e) { } }); }

  /* ---------- achicar la foto: lado mayor 1280 px, JPEG de unos 100 a 200 KB ---------- */
  function aBlob(canvas, calidad) {
    return new Promise(function (ok, no) { canvas.toBlob(function (b) { b ? ok(b) : no(new Error('No se pudo preparar la foto.')); }, 'image/jpeg', calidad); });
  }
  function leerImagen(file) {
    return new Promise(function (ok, no) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); ok(img); };
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error('No se pudo leer la foto.')); };
      img.src = url;
    });
  }
  async function comprimir(file) {
    var img;
    try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { img = await leerImagen(file); }
    var w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
    if (!w || !h) throw new Error('No se pudo leer la foto.');
    var lado = 1280, blob = null;
    for (var vuelta = 0; vuelta < 2; vuelta++) {
      var k = Math.min(1, lado / Math.max(w, h)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      var cal = [0.8, 0.7, 0.6];
      for (var i = 0; i < cal.length; i++) { blob = await aBlob(c, cal[i]); if (blob.size <= 200 * 1024) break; }
      if (blob.size <= 200 * 1024) break;
      lado = 960;
    }
    if (img.close) try { img.close(); } catch (e) { }
    return blob;
  }

  /* ---------- cola de subida ---------- */
  async function encolar(job) { await guardar(job); avisar(); programar(300); }
  function programar(ms) { clearTimeout(timer); timer = setTimeout(procesar, ms); }
  async function procesar() {
    if (enviando || !empresaActiva) return;
    var N = window.Nube; if (!N || !N.subirFoto) return;
    enviando = true;
    try {
      var lista = (await todos()).filter(function (j) { return j.empresa_id === empresaActiva && !fallidos[j.id]; })
        .sort(function (a, b) { return (a.creado || 0) - (b.creado || 0); });
      for (var i = 0; i < lista.length; i++) {
        var j = lista[i];
        try {
          var r = await N.subirFoto(j);
          await quitar(j.id); sinSenal = false; avisar();
          alSubir.forEach(function (f) { try { f(j, r); } catch (e) { } });
        } catch (e) {
          if (N.esRed(e)) { sinSenal = true; avisar(); programar(15000); break; }
          fallidos[j.id] = (e && e.message) || 'error'; avisar();   // no se reintenta en esta sesión; la foto sigue guardada en el celular
        }
      }
    } finally { enviando = false; }
  }
  function reintentarFallidas() { fallidos = {}; avisar(); programar(100); }
  window.addEventListener('online', function () { sinSenal = false; programar(200); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) programar(500); });
  setInterval(function () { if (!enviando) programar(10); }, 20000);

  window.Fotos = {
    comprimir: comprimir, encolar: encolar, cuenta: cuenta, todos: todos,
    activar: function (empresaId) { empresaActiva = empresaId; fallidos = {}; avisar(); programar(500); },
    alCambiar: function (f) { oyentes.push(f); }, alSubir: function (f) { alSubir.push(f); },
    sinSenal: function () { return sinSenal; }, fallidas: function () { return Object.keys(fallidos).length; }, reintentarFallidas: reintentarFallidas
  };
})();
