/* Ordena · lectura de catálogos en Excel (.xlsx) o CSV, sin servidor: todo ocurre en el celular o el computador */
(function () {
  'use strict';
  var MAX_FILAS = 60000;
  function texto(u8) { return new TextDecoder('utf-8').decode(u8).replace(/^\ufeff/, ''); }
  function xml(s) { return new DOMParser().parseFromString(s, 'application/xml'); }
  function colIdx(ref) { var m = /^([A-Z]+)/.exec(ref || ''), n = 0; if (!m) return 0; for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64); return n - 1; }
  function hijos(el, nombre) { var out = []; for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && n.localName === nombre) out.push(n); return out; }
  function textoDe(el) { var t = ''; var ts = el.getElementsByTagName('t'); for (var i = 0; i < ts.length; i++) t += ts[i].textContent; return t; }

  function leerXlsx(buf) {
    var z = self.fflate.unzipSync(new Uint8Array(buf));
    var compartidas = [];
    if (z['xl/sharedStrings.xml']) {
      var si = xml(texto(z['xl/sharedStrings.xml'])).getElementsByTagName('si');
      for (var i = 0; i < si.length; i++) compartidas.push(textoDe(si[i]));
    }
    var ruta = 'xl/worksheets/sheet1.xml';
    try {
      var wb = xml(texto(z['xl/workbook.xml'])), s1 = wb.getElementsByTagName('sheet')[0];
      var rid = s1.getAttribute('r:id') || s1.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      var rels = xml(texto(z['xl/_rels/workbook.xml.rels'])).getElementsByTagName('Relationship');
      for (var j = 0; j < rels.length; j++) if (rels[j].getAttribute('Id') === rid) { var t = rels[j].getAttribute('Target'); ruta = t.charAt(0) === '/' ? t.slice(1) : 'xl/' + t; }
    } catch (e) { }
    if (!z[ruta]) throw new Error('No encontré la hoja de datos en el Excel.');
    var filas = [], rs = xml(texto(z[ruta])).getElementsByTagName('row');
    for (var r = 0; r < rs.length && r < MAX_FILAS; r++) {
      var fila = [], cs = hijos(rs[r], 'c');
      for (var k = 0; k < cs.length; k++) {
        var c = cs[k], tipo = c.getAttribute('t'), v = hijos(c, 'v')[0], val = '';
        if (tipo === 's') val = v ? (compartidas[parseInt(v.textContent, 10)] || '') : '';
        else if (tipo === 'inlineStr') val = textoDe(c);
        else if (v) val = v.textContent;
        fila[colIdx(c.getAttribute('r'))] = val;
      }
      filas.push(fila);
    }
    return filas;
  }
  function leerCSV(s) {
    s = s.replace(/^\ufeff/, '');
    var primera = s.split(/\r?\n/, 1)[0], sep = (primera.split(';').length > primera.split(',').length) ? ';' : ',';
    var filas = [], fila = [], campo = '', q = false;
    for (var i = 0; i < s.length && filas.length < MAX_FILAS; i++) {
      var ch = s[i];
      if (q) { if (ch === '"') { if (s[i + 1] === '"') { campo += '"'; i++; } else q = false; } else campo += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { fila.push(campo); campo = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; fila.push(campo); campo = ''; filas.push(fila); fila = []; }
      else campo += ch;
    }
    if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
    return filas;
  }
  async function leerArchivo(file) {
    var nombre = (file.name || '').toLowerCase();
    if (/\.xlsx$/.test(nombre)) return leerXlsx(await file.arrayBuffer());
    if (/\.(csv|txt)$/.test(nombre)) return leerCSV(texto(new Uint8Array(await file.arrayBuffer())));
    if (/\.xls$/.test(nombre)) throw new Error('Ese es un Excel antiguo (.xls). Ábrelo y guárdalo como .xlsx o CSV.');
    throw new Error('Usa un archivo .xlsx o .csv.');
  }

  function limpiar(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }
  var REGLAS = {
    codigo: [/^codigo( del)?( producto)?$/, /^codigo( interno)?$/, /^sku$/, /^referencia interna$/],
    nombre: [/^nombre/, /^descripcion/, /^producto$/],
    referencia: [/^referencia( de fabrica)?$/],
    precio: [/^precio( de)?( venta)?( 1)?$/, /^precio$/, /^valor( de)? venta$/],
    barras: [/^codigo de barras$/, /^barras$/, /^ean$/]
  };
  function detectar(cab) {
    var m = {}; var L = cab.map(limpiar);
    Object.keys(REGLAS).forEach(function (campo) {
      for (var r = 0; r < REGLAS[campo].length && m[campo] == null; r++)
        for (var i = 0; i < L.length; i++) if (REGLAS[campo][r].test(L[i]) && Object.keys(m).every(function (k) { return m[k] !== i; })) { m[campo] = i; break; }
    });
    return m;
  }
  function numero(v) {
    if (v == null || v === '') return null;
    var s = String(v).trim().replace(/[^\d.,-]/g, '');
    if (!s) return null;
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
    else s = s.replace(',', '.');
    var n = Math.round(Number(s)); return isFinite(n) && n > 0 ? n : null;
  }
  function codigoTxt(v) {
    var s = String(v == null ? '' : v).trim();
    if (/^\d+\.0+$/.test(s)) s = s.split('.')[0];
    if (/^\d(\.\d+)?e\+\d+$/i.test(s)) { try { s = BigInt(Math.round(Number(s))).toString(); } catch (e) { } }
    return s.replace(/\s+/g, '');
  }
  /* devuelve { ok, cols, items[], descartadas, repetidas, cabecera } */
  function analizar(filas) {
    var ini = -1, cols = null;
    for (var i = 0; i < Math.min(filas.length, 15); i++) {
      var m = detectar(filas[i] || []); if (m.codigo != null && m.nombre != null) { ini = i; cols = m; break; }
    }
    if (!cols) return { ok: false, cabecera: (filas[0] || []).map(function (x) { return String(x || '').replace(/\s+/g, ' ').trim(); }).filter(Boolean) };
    var vistos = {}, items = [], desc = 0, rep = 0;
    for (var r = ini + 1; r < filas.length; r++) {
      var f = filas[r] || [], cod = codigoTxt(f[cols.codigo]), nom = String(f[cols.nombre] == null ? '' : f[cols.nombre]).replace(/\s+/g, ' ').trim();
      if (!cod || !nom) { if (cod || nom) desc++; continue; }
      var it = { codigo: cod.slice(0, 60), nombre: nom.slice(0, 200) };
      if (cols.referencia != null) { var rf = String(f[cols.referencia] == null ? '' : f[cols.referencia]).trim(); if (rf && !/^(n\/?a|na|0|-)$/i.test(rf)) it.referencia = rf.slice(0, 80); }
      if (cols.precio != null) { var pr = numero(f[cols.precio]); if (pr != null) it.precio = pr; }
      if (cols.barras != null) { var br = codigoTxt(f[cols.barras]); if (br && br !== it.codigo) it.barras = br.slice(0, 60); }
      if (vistos[cod] != null) { rep++; items[vistos[cod]] = it; } else { vistos[cod] = items.length; items.push(it); }
    }
    return { ok: true, cols: cols, items: items, descartadas: desc, repetidas: rep };
  }
  window.Importar = { leerArchivo: leerArchivo, analizar: analizar, leerCSV: leerCSV, _leerXlsx: leerXlsx };
})();
