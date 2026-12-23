/* Ordena · lector de códigos de barras con la cámara en vivo.
   Usa el lector del celular (BarcodeDetector) si existe; si no, zxing compilado a WebAssembly (iPhone y otros). */
(function () {
  'use strict';
  var FORMATOS_ZW = ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code128', 'Code39', 'ITF', 'QRCode', 'DataMatrix'];
  var FORMATOS_BD = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code', 'data_matrix'];
  var zwP = null, flujo = null, video = null, activo = false, det = null, onCodigo = null, lienzo = null, ctx = null;
  var visto = '', vistoT = 0, aceptadoT = 0, usandoWasm = false, enPausa = false, lazo = 0;
  var HUECO_MS = 700, ENFRIAR_MS = 500;

  function cargarZW() {
    if (zwP) return zwP;
    zwP = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = 'zxing-reader.js';
      s.onload = function () {
        if (!self.ZXingWASM) { rej(new Error('zw')); return; }
        self.ZXingWASM.setZXingModuleOverrides({ locateFile: function (p, pref) { return p.slice(-5) === '.wasm' ? 'zxing_reader.wasm' : pref + p; } });
        res(self.ZXingWASM);
      };
      s.onerror = function () { rej(new Error('zw')); };
      document.head.append(s);
    });
    zwP.catch(function () { zwP = null; });
    return zwP;
  }
  function tieneDetector() { return typeof self.BarcodeDetector === 'function'; }

  async function iniciar(videoEl, alLeer) {
    detener();
    video = videoEl; onCodigo = alLeer;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('sin-camara');
    try {
      flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    } catch (e) {
      var err = new Error(e && e.name === 'NotAllowedError' ? 'permiso' : 'sin-camara'); err.original = e; throw err;
    }
    video.srcObject = flujo; video.setAttribute('playsinline', ''); video.muted = true;
    try { await video.play(); } catch (e) { }
    det = null; usandoWasm = false;
    if (tieneDetector()) {
      try { det = new self.BarcodeDetector({ formats: FORMATOS_BD }); } catch (e) { try { det = new self.BarcodeDetector(); } catch (e2) { det = null; } }
    }
    if (!det) { await cargarZW(); usandoWasm = true; }
    lienzo = lienzo || document.createElement('canvas');
    activo = true; enPausa = false; visto = ''; vistoT = 0; aceptadoT = 0;
    bucle(++lazo);
  }
  function detener() {
    activo = false; enPausa = false; lazo++;
    if (flujo) { flujo.getTracks().forEach(function (t) { t.stop(); }); flujo = null; }
    if (video) { try { video.srcObject = null; } catch (e) { } }
  }
  /* Una lectura por vez: al leer un código la cámara se congela. Sigue cuando la persona lo pide. */
  function pausar() {
    if (!activo) return;
    activo = false; enPausa = true; lazo++;
    if (video) { try { video.pause(); } catch (e) { } }
  }
  async function reanudar() {
    var vivo = flujo && flujo.getVideoTracks().some(function (t) { return t.readyState === 'live'; });
    if (!vivo || !video) return false;
    try { await video.play(); } catch (e) { }
    enPausa = false; activo = true;
    /* si la misma etiqueta sigue frente a la cámara, no se vuelve a leer hasta que salga del cuadro */
    vistoT = Date.now(); aceptadoT = Date.now();
    bucle(++lazo);
    return true;
  }
  function sacarCodigo() {
    if (!video || video.readyState < 2 || !video.videoWidth) return Promise.resolve(null);
    if (!usandoWasm) {
      return det.detect(video).then(function (rs) {
        if (!rs || !rs.length) return null;
        var b = rs.reduce(function (a, x) { return ((x.boundingBox && x.boundingBox.width) || 0) > ((a.boundingBox && a.boundingBox.width) || 0) ? x : a; });
        return b.rawValue || null;
      }).catch(function () { return null; });
    }
    var ancho = Math.min(960, video.videoWidth), alto = Math.round(video.videoHeight * ancho / video.videoWidth);
    lienzo.width = ancho; lienzo.height = alto;
    var c = lienzo.getContext('2d', { willReadFrequently: true });
    c.drawImage(video, 0, 0, ancho, alto);
    var datos = c.getImageData(0, 0, ancho, alto);
    return self.ZXingWASM.readBarcodes(datos, { formats: FORMATOS_ZW, tryHarder: true, tryRotate: false, tryInvert: false, tryDownscale: true, maxNumberOfSymbols: 1 })
      .then(function (rs) { for (var i = 0; i < rs.length; i++) if (rs[i].isValid && rs[i].text) return rs[i].text; return null; })
      .catch(function () { return null; });
  }
  function bucle(id) {
    if (!activo || id !== lazo) return;
    var t0 = Date.now();
    sacarCodigo().then(function (txt) {
      if (!activo || id !== lazo) return;
      var ahora = Date.now();
      if (txt) {
        /* mismo código sin interrupción = la misma etiqueta; si salió del cuadro y volvió = otra etiqueta */
        var nuevo = txt !== visto || (ahora - vistoT) > HUECO_MS;
        visto = txt; vistoT = ahora;
        if (nuevo && (ahora - aceptadoT) > ENFRIAR_MS) { aceptadoT = ahora; pausar(); try { onCodigo(txt); } catch (e) { } return; }
      }
      setTimeout(function () { bucle(id); }, Math.max(30, 90 - (Date.now() - t0)));
    });
  }
  async function linterna(prender) {
    if (!flujo) return false;
    var t = flujo.getVideoTracks()[0];
    try {
      var cap = t.getCapabilities ? t.getCapabilities() : {};
      if (!cap.torch) return false;
      await t.applyConstraints({ advanced: [{ torch: !!prender }] });
      return true;
    } catch (e) { return false; }
  }
  function puedeLinterna() {
    try { var t = flujo && flujo.getVideoTracks()[0]; var cap = t && t.getCapabilities ? t.getCapabilities() : {}; return !!cap.torch; } catch (e) { return false; }
  }
  window.Lector = { iniciar: iniciar, detener: detener, pausar: pausar, reanudar: reanudar, pausado: function () { return enPausa; }, linterna: linterna, puedeLinterna: puedeLinterna, activo: function () { return activo; }, motor: function () { return usandoWasm ? 'wasm' : 'nativo'; } };
})();
