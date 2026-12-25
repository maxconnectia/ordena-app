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
    codigo: [/^codigo( del)?( producto| articulo| item)?$/, /^cod( del)?( producto| articulo)?$/, /^codigo( interno)?$/, /^sku$/, /^referencia interna$/],
    nombre: [/^nombre/, /^descripcion/, /^producto$/, /^articulo$/, /^item$/, /^detalle$/],
    referencia: [/^referencia( de fabrica)?$/],
    precio: [/^precio( de)?( venta)?( 1)?$/, /^precio$/, /^valor( de)? venta$/, /^p ?v ?p$/],
    barras: [/^codigo de barras$/, /^cod barras$/, /^barras$/, /^ean$/, /^upc$/],
    categoria: [/^categoria/, /^linea$/, /^grupo$/, /^familia$/],
    marca: [/^marca$/],
    color: [/^color$/],
    talla: [/^talla$/],
    costo: [/^costo$/, /^costo (unitario|promedio)$/, /^precio (de )?costo$/],
    existencia: [/^cantidad( actual| inicial| fisica| en sistema)?$/, /^existencias?( actual| actuales)?$/, /^stock( actual)?$/, /^saldo( inventario)?$/, /^unidades$/, /^cant$/]
  };
  var CAMPOS = ['codigo', 'nombre', 'referencia', 'precio', 'barras', 'categoria', 'marca', 'color', 'talla', 'costo', 'existencia'];
  var TEXTOS = { referencia: 80, categoria: 80, marca: 80, color: 40, talla: 40 };
  function celda(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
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
  /* Cantidad del inventario: acepta 0, negativos (Siigo los trae) y hasta 2 decimales */
  function cantidadNum(v) {
    if (v == null || v === '') return null;
    var s = String(v).trim(), neg = /^\(.*\)$/.test(s) || /^-/.test(s);
    s = s.replace(/[^\d.,]/g, '');
    if (!s) return null;
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
    else s = s.replace(',', '.');
    var n = Number(s); if (!isFinite(n)) return null;
    n = Math.round(n * 100) / 100; if (Math.abs(n) > 9999999) return null;
    return neg ? -n : n;
  }
  function codigoTxt(v) {
    var s = String(v == null ? '' : v).trim();
    if (/^\d+\.0+$/.test(s)) s = s.split('.')[0];
    if (/^\d(\.\d+)?e\+\d+$/i.test(s)) { try { s = BigInt(Math.round(Number(s))).toString(); } catch (e) { } }
    return s.replace(/\s+/g, '');
  }
  /* Fila del encabezado cuando no se reconocen las columnas: la que tiene más casillas llenas entre las primeras 15 (si empatan, la primera) */
  function filaEncabezado(filas) {
    var mejor = 0, max = 0;
    for (var i = 0; i < Math.min(filas.length, 15); i++) {
      var n = (filas[i] || []).filter(function (x) { return celda(x) !== ''; }).length;
      if (n > max) { max = n; mejor = i; }
    }
    return mejor;
  }
  function titulos(fila) { return (fila || []).map(celda); }
  /* Si el archivo no tiene una columna de código, el código es lo que se escanea: el código de barras (o, si tampoco hay, la referencia) */
  function hayDatos(m) { return m.precio != null || m.costo != null || m.existencia != null; }
  function conCodigo(m) {
    if (m.codigo == null && m.nombre != null) {
      if (m.barras != null) { m.codigo = m.barras; m.barras = null; }
      else if (m.referencia != null) { m.codigo = m.referencia; m.referencia = null; }
    }
    return m;
  }
  var PRINCIPALES = ['codigo', 'nombre', 'precio', 'barras'];
  var CONOCIDOS = { referencia: 'Referencia', categoria: 'Categoría', marca: 'Marca', color: 'Color', talla: 'Talla', costo: 'Costo', existencia: 'Cantidad' };
  /* analizar(filas)        -> reconoce las columnas por su nombre
     analizar(filas, mapa)  -> usa lo elegido a mano: { ini, codigo, nombre, precio, barras, otras:[columnas a conservar] }
     Las columnas que no son código, nombre, precio ni barras se conservan: las conocidas (referencia, marca, categoría, color, talla, costo)
     van a su campo y cualquier otra va a "extras" con el título que tenga en el Excel del cliente.
     devuelve { ok, ini, cols, cabecera, columnas[], otras[], items[], descartadas, repetidas } */
  function analizar(filas, mapa) {
    var ini = -1, cols = null;
    if (mapa) {
      ini = mapa.ini || 0; cols = {};
      PRINCIPALES.forEach(function (k) { if (mapa[k] != null && mapa[k] !== '' && !isNaN(Number(mapa[k]))) cols[k] = Number(mapa[k]); });
    } else {
      for (var i = 0; i < Math.min(filas.length, 15); i++) {
        var m = conCodigo(detectar(filas[i] || [])); if (m.codigo != null && m.nombre != null) { ini = i; cols = m; break; }
      }
      /* sin columna de nombre: sirve si trae código y algún dato (precio, costo o cantidad) para productos que ya están */
      if (!cols) for (var i3 = 0; i3 < Math.min(filas.length, 15); i3++) {
        var m3 = detectar(filas[i3] || []);
        if (m3.codigo == null && m3.barras != null) { m3.codigo = m3.barras; m3.barras = null; }   // sin columna de código: sirve el código de barras (la referencia no)
        if (m3.codigo != null && m3.nombre == null && hayDatos(m3)) { ini = i3; cols = m3; break; }
      }
      if (!cols) {
        ini = filaEncabezado(filas);
        var pa = conCodigo(detectar(filas[ini] || [])), parcial = {};
        PRINCIPALES.forEach(function (k) { if (pa[k] != null) parcial[k] = pa[k]; });
        return { ok: false, ini: ini, cols: parcial, cabecera: titulos(filas[ini]) };
      }
      var soloPrincipales = {}; PRINCIPALES.forEach(function (k) { if (cols[k] != null) soloPrincipales[k] = cols[k]; }); cols = soloPrincipales;
    }
    var cabecera = titulos(filas[ini]);
    var auto = detectar(filas[ini] || []);
    var soloDatos = cols.nombre == null && cols.codigo != null && (!mapa || !!mapa.soloDatos) && (cols.precio != null || ['costo', 'existencia'].some(function (k) { return auto[k] != null && auto[k] !== cols.codigo; }));
    if (cols.codigo == null || (cols.nombre == null && !soloDatos) || cols.codigo === cols.nombre) return { ok: false, ini: ini, cols: cols, cabecera: cabecera };

    /* columnas que sobran: todas las que tienen título y no son principales; por defecto se conservan las que traen datos */
    var usadas = PRINCIPALES.map(function (k) { return cols[k]; }).filter(function (x) { return x != null; });
    var campoDe = {};
    Object.keys(CONOCIDOS).forEach(function (k) { if (auto[k] != null && usadas.indexOf(auto[k]) < 0) campoDe[auto[k]] = k; });
    var conDatos = {};
    for (var r0 = ini + 1; r0 < Math.min(filas.length, ini + 3000); r0++) { var f0 = filas[r0] || []; for (var c0 = 0; c0 < cabecera.length; c0++) if (!conDatos[c0] && celda(f0[c0]) !== '') conDatos[c0] = true; }
    var columnas = [];
    cabecera.forEach(function (t, i) { if (t && usadas.indexOf(i) < 0 && conDatos[i]) columnas.push({ i: i, titulo: t, campo: campoDe[i] ? CONOCIDOS[campoDe[i]] : null }); });
    var otras = (mapa && mapa.otras ? mapa.otras : columnas.map(function (c) { return c.i; })).filter(function (i) { return usadas.indexOf(i) < 0 && cabecera[i]; });
    /* nombre de cada columna extra, sin repetir */
    var clave = {}, vistas = {};
    otras.forEach(function (i) { var n = cabecera[i].slice(0, 60), k = n, j = 2; while (vistas[k]) k = n + ' (' + (j++) + ')'; vistas[k] = true; clave[i] = k; });

    var vistos = {}, items = [], desc = 0, rep = 0;
    for (var r = ini + 1; r < filas.length; r++) {
      var f = filas[r] || [], cod = codigoTxt(f[cols.codigo]), nom = cols.nombre == null ? '' : celda(f[cols.nombre]);
      if (!cod || (!nom && !soloDatos)) { if (cod || nom) desc++; continue; }
      var it = { codigo: cod.slice(0, 60) }, ex = null, nex = 0;
      if (nom) it.nombre = nom.slice(0, 200);
      if (cols.precio != null) { var pr = numero(f[cols.precio]); if (pr != null) it.precio = pr; }
      if (cols.barras != null) { var br = codigoTxt(f[cols.barras]); if (br && br !== it.codigo) it.barras = br.slice(0, 60); }
      for (var q = 0; q < otras.length; q++) {
        var i2 = otras[q], k2 = campoDe[i2];
        if (k2 === 'costo') { var co = numero(f[i2]); if (co != null) it.costo = co; continue; }
        if (k2 === 'existencia') { var ca = cantidadNum(f[i2]); if (ca != null) it.existencia = ca; continue; }
        var t2 = celda(f[i2]); if (!t2 || /^(n\/?a|na|-)$/i.test(t2)) continue;
        if (k2) { if (!(k2 === 'referencia' && t2 === '0')) it[k2] = t2.slice(0, TEXTOS[k2]); }
        else if (nex < 40) { ex = ex || {}; ex[clave[i2]] = t2.slice(0, 200); nex++; }
      }
      if (ex) it.extras = ex;
      if (soloDatos && !nom && it.precio == null && it.costo == null && it.existencia == null) { desc++; continue; }
      if (vistos[cod] != null) { rep++; items[vistos[cod]] = it; } else { vistos[cod] = items.length; items.push(it); }
    }
    return { ok: true, ini: ini, cols: cols, cabecera: cabecera, columnas: columnas, otras: otras, items: items, descartadas: desc, repetidas: rep, soloDatos: soloDatos };
  }
  window.Importar = { leerArchivo: leerArchivo, analizar: analizar, leerCSV: leerCSV, _leerXlsx: leerXlsx };
})();
