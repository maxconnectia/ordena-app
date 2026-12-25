/* Ordena · conexión con Supabase, sesión y cola de lecturas sin señal */
(function () {
  'use strict';
  var CFG = window.ORDENA_CFG, sb = null;
  var CODIGOS_MALOS = ['42501', '23503', '23514', '23502', '22P02', '22003'];

  function uuid() {
    if (self.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function esRed(e) {
    if (!e) return false;
    if (e.code && /^(\d{5}|PGRST\d+)$/.test(e.code)) return false;
    if (e.status && e.status >= 400) return false;
    return /fetch|network|load failed|timeout|abort|offline|conexi/i.test((e.message || '') + ' ' + (e.name || ''));
  }
  function chk(r) { if (r && r.error) throw r.error; return r ? r.data : null; }
  function init() {
    if (sb) return sb;
    sb = window.__SB_MOCK__ || window.supabase.createClient(CFG.url, CFG.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'ordena-auth' }
    });
    return sb;
  }
  function lget(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

  /* ---------- sesión ---------- */
  async function sesion() { var r = await init().auth.getSession(); return r.data && r.data.session; }
  async function entrarAdmin(email, pass) { chk(await init().auth.signInWithPassword({ email: email, password: pass })); }
  async function crearCuenta(email, pass) {
    var d = chk(await init().auth.signUp({ email: email, password: pass, options: { emailRedirectTo: location.origin + location.pathname } }));
    if (!d || !d.session) { var e = new Error('confirmar_correo'); e.confirmar = true; throw e; }
  }
  async function entrarCodigo(codigo, nombre) {
    var s = await sesion();
    if (s && !s.user.is_anonymous) { await init().auth.signOut(); s = null; }
    if (!s) chk(await init().auth.signInAnonymously());
    return chk(await init().rpc('canjear_codigo', { p_codigo: codigo, p_nombre: nombre || null }));
  }
  async function salir() {
    try { var s = await sesion(); if (s && s.user.is_anonymous) await init().rpc('salir'); } catch (e) { }
    await init().auth.signOut();
  }

  /* ---------- contexto: quién es y en qué empresa trabaja ---------- */
  async function contexto() {
    var s = await sesion(); if (!s) return null;
    var u = s.user, c = init();
    var ms = chk(await c.from('miembros').select('empresa_id,rol').eq('user_id', u.id));
    if (u.is_anonymous && !ms.length) {
      var fila = chk(await c.from('sesiones').select('jornada_id,empresa_id,sede_id,nombre').eq('user_id', u.id).limit(1))[0];
      if (!fila) return { rol: 'sin-sesion', user: u };
      var e = chk(await c.from('empresas').select('id,nombre').eq('id', fila.empresa_id).limit(1))[0];
      var sd = chk(await c.from('sedes').select('id,nombre').eq('id', fila.sede_id).limit(1))[0];
      var ok = chk(await c.rpc('tiene_acceso', { emp: fila.empresa_id }));
      return { rol: 'emp', user: u, nombre: fila.nombre, empresa: e || { id: fila.empresa_id, nombre: '' }, sede: sd || { id: fila.sede_id, nombre: '' }, acceso: ok === true };
    }
    if (!ms.length) return { rol: 'admin', user: u, empresa: null };
    var emp = chk(await c.from('empresas').select('id,nombre').in('id', ms.map(function (m) { return m.empresa_id; })).order('nombre'))[0];
    var sedes = chk(await c.from('sedes').select('id,nombre').eq('empresa_id', emp.id).order('nombre'));
    return { rol: 'admin', user: u, empresa: emp, sede: sedes[0], sedes: sedes, acceso: true };
  }
  /* Demo: entra sin correo ni contraseña y recibe una tienda de prueba con productos de ejemplo */
  async function crearDemo(nombre) {
    var c = init(), s = await sesion();
    if (s && !s.user.is_anonymous) throw new Error('Ya tienes una sesión abierta. Sal primero para probar la demo.');
    if (!s) chk(await c.auth.signInAnonymously());
    return chk(await c.rpc('crear_demo', { p_nombre: nombre || 'Mi negocio' }));
  }
  async function crearEmpresa(nombre, sede) { return chk(await init().rpc('crear_empresa', { p_nombre: nombre, p_sede: sede || 'Principal' })); }

  /* ---------- conteo, zonas, equipo ---------- */
  async function conteoAbierto(sedeId) {
    return chk(await init().from('conteos').select('id,nombre,estado,abierto').eq('sede_id', sedeId).in('estado', ['abierto', 'pausado']).order('abierto', { ascending: false }).limit(1))[0] || null;
  }
  async function ultimoCerrado(sedeId) {
    return chk(await init().from('conteos').select('id,nombre,estado,abierto,cerrado').eq('sede_id', sedeId).eq('estado', 'cerrado').order('cerrado', { ascending: false }).limit(1))[0] || null;
  }
  async function pausarConteo(id) { chk(await init().from('conteos').update({ estado: 'pausado' }).eq('id', id)); }
  async function reanudarConteo(id) { chk(await init().from('conteos').update({ estado: 'abierto' }).eq('id', id)); }
  /* Personas distintas que contaron desde "desde". Si el servidor aún no tiene la función, se calcula con las últimas lecturas. */
  async function personasContando(conteoId, desde) {
    var r = await init().rpc('personas_contando', { p_conteo: conteoId, p_desde: desde });
    if (!r.error && r.data != null) return Number(r.data);
    var l = chk(await init().from('lecturas').select('user_id').eq('conteo_id', conteoId).gte('creado', desde).order('creado', { ascending: false }).limit(1000)), u = {};
    l.forEach(function (x) { u[x.user_id] = 1; });
    return Object.keys(u).length;
  }
  async function abrirConteo(emp, sede, nombre) {
    return chk(await init().from('conteos').insert({ empresa_id: emp, sede_id: sede, nombre: nombre }).select('id,nombre,estado,abierto').single());
  }
  async function cerrarConteo(id) { chk(await init().from('conteos').update({ estado: 'cerrado', cerrado: new Date().toISOString() }).eq('id', id)); }
  async function zonas(sedeId) { return chk(await init().from('zonas').select('id,nombre').eq('sede_id', sedeId).order('nombre')); }
  async function crearZona(emp, sede, nombre) { chk(await init().from('zonas').insert({ empresa_id: emp, sede_id: sede, nombre: nombre })); }
  async function borrarZona(id) { chk(await init().from('zonas').delete().eq('id', id)); }
  async function jornadas(empId) {
    var l = chk(await init().from('jornadas').select('id,codigo,nombre_persona,vence,abre').eq('empresa_id', empId).eq('activa', true).order('abre', { ascending: false }));
    var ya = Date.now();
    return l.filter(function (j) { return new Date(j.vence).getTime() > ya; });
  }
  async function crearJornada(emp, sede, nombre, horas) { return chk(await init().rpc('crear_jornada', { p_empresa: emp, p_sede: sede, p_nombre: nombre, p_horas: horas })); }
  async function cerrarJornada(id) { chk(await init().rpc('cerrar_jornada', { p_jornada: id })); }
  async function consecutivo(emp) {
    var f = chk(await init().from('consecutivos').select('siguiente').eq('empresa_id', emp).limit(1))[0];
    return f ? Number(f.siguiente) : null;
  }
  async function configurarConsecutivo(emp, n) { chk(await init().rpc('configurar_consecutivo', { p_empresa: emp, p_siguiente: n })); }

  /* ---------- lecturas de a páginas (el servidor entrega máximo 1000 por consulta) ---------- */
  async function paginar(construir, progreso) {
    var out = [], desde = 0, paso = 1000;
    for (;;) {
      var lote = chk(await construir().range(desde, desde + paso - 1));
      out = out.concat(lote);
      if (progreso) progreso(out.length);
      if (lote.length < paso) break;
      desde += paso;
    }
    return out;
  }
  function catalogo(empId, progreso) {
    return Promise.all([
      paginar(function () { return init().from('productos').select('id,codigo,nombre,precio,color,talla,variantes,estado,foto_path,referencia,marca').eq('empresa_id', empId).order('codigo'); }, progreso),
      paginar(function () { return init().from('producto_codigos').select('codigo,producto_id').eq('empresa_id', empId).order('codigo'); })
    ]).then(function (r) { return { productos: r[0], alternos: r[1] }; });
  }
  /* Todos los datos de cada producto, para el Excel del administrador. Si la base aún no tiene "extras", se piden sin ellos. */
  function productosDetalle(empId) {
    var base = 'codigo,referencia,categoria,marca,color,talla';
    var pedir = function (cols) { return paginar(function () { return init().from('productos').select(cols).eq('empresa_id', empId).order('codigo'); }); };
    return pedir(base + ',extras').catch(function () { return pedir(base); });
  }
  /* Lo que el cliente guardó de un producto además del nombre y el precio. Si la base aún no tiene "extras", devuelve solo la categoría. */
  async function fichaProducto(id) {
    var r = await init().from('productos').select('categoria,extras').eq('id', id).maybeSingle();
    if (r.error) { r = await init().from('productos').select('categoria').eq('id', id).maybeSingle(); }
    return r.error ? null : (r.data || null);
  }
  function misLecturas(conteoId, uid) {
    return paginar(function () { return init().from('lecturas').select('id,codigo,cantidad').eq('conteo_id', conteoId).eq('user_id', uid).order('creado'); });
  }
  /* Todas las lecturas de la empresa (solo para la demo, que es chica) */
  function contadosEmpresa(empId) {
    return paginar(function () { return init().from('lecturas').select('id,codigo,cantidad').eq('empresa_id', empId).order('creado'); });
  }
  function totales(conteoId) {
    return paginar(function () { return init().from('conteo_totales').select('codigo,cantidad,lecturas,personas,ultima').eq('conteo_id', conteoId).order('codigo'); });
  }


  /* ---------- catálogo: carga masiva desde Excel ---------- */
  async function guardarProductos(empId, items, existentes, progreso) {
    /* datos opcionales del Excel: solo se envía lo que trae cada fila, así no se borra lo que ya existe */
    var OPC = ['nombre', 'referencia', 'precio', 'categoria', 'marca', 'color', 'talla', 'extras'];
    var grupos = {}, admin = [];
    items.forEach(function (it) {
      /* el costo y la cantidad del Excel van aparte: solo los ve el administrador */
      if (it.costo != null || it.existencia != null) {
        var a = { codigo: it.codigo }; if (it.costo != null) a.costo = it.costo; if (it.existencia != null) a.existencia = it.existencia; admin.push(a);
      }
      var tieneProducto = !!existentes[it.codigo];
      if (!tieneProducto && !it.nombre) return;   /* sin nombre no se puede crear un producto nuevo */
      if (tieneProducto && !OPC.some(function (c) { return it[c] != null; })) return;   /* solo trae costo o cantidad: no hay nada que cambiar en el producto */
      var k = (tieneProducto ? 'e' : 'n') + OPC.map(function (c) { return it[c] != null ? '1' : '0'; }).join('');
      (grupos[k] = grupos[k] || []).push(it);
    });
    var hechos = 0;
    for (var k in grupos) {
      var lista = grupos[k], esNuevo = k.charAt(0) === 'n';
      for (var i = 0; i < lista.length; i += 500) {
        var lote = lista.slice(i, i + 500).map(function (it) {
          var o = { empresa_id: empId, codigo: it.codigo };
          if (esNuevo) o.origen = 'siigo';
          OPC.forEach(function (c) { if (it[c] != null) o[c] = it[c]; });
          return o;
        });
        chk(await init().from('productos').upsert(lote, { onConflict: 'empresa_id,codigo' }));
        hechos += lote.length; if (progreso) progreso(hechos);
      }
    }
    /* costo y cantidad: una vez que los productos ya existen */
    for (var j = 0; j < admin.length; j += 500) {
      chk(await init().rpc('fijar_datos_admin', { p_empresa: empId, p_filas: admin.slice(j, j + 500) }));
    }
    return hechos;
  }
  /* ---------- datos solo del administrador: costo y cantidad del Excel ---------- */
  async function datosAdmin(productoId) {
    var r = await init().from('producto_admin').select('costo,existencia').eq('producto_id', productoId).maybeSingle();
    return r.error ? false : (r.data || null);
  }
  function datosAdminTodos(empId) {
    return paginar(function () { return init().from('producto_admin').select('producto_id,costo,existencia').eq('empresa_id', empId).order('producto_id'); });
  }
  async function guardarAdmin(empId, codigo, datos) {
    var fila = { codigo: codigo };
    if ('costo' in datos) fila.costo = datos.costo; if ('existencia' in datos) fila.existencia = datos.existencia;
    chk(await init().rpc('fijar_datos_admin', { p_empresa: empId, p_filas: [fila] }));
  }
  /* Nombre y precio de un producto. Si todavía no existe en el catálogo, lo crea. */
  async function editarProducto(empId, codigo, nombre, precio, id) {
    var p = await nombrarProducto(empId, codigo, nombre, id);
    if (precio !== undefined) { chk(await init().from('productos').update({ precio: precio }).eq('id', p.id).eq('empresa_id', empId)); p.precio = precio; }
    return p;
  }
  /* ---------- balance: lo cargado contra lo contado ---------- */
  async function balance(conteoId, limite) { return chk(await init().rpc('balance_conteo', { p_conteo: conteoId, p_limite: limite || 50 })); }
  function balanceFilas(conteoId) {
    return paginar(function () { return init().rpc('balance_filas', { p_conteo: conteoId }).order('codigo'); });
  }
  async function guardarAlternos(empId, pares) {
    for (var i = 0; i < pares.length; i += 500) {
      var lote = pares.slice(i, i + 500).map(function (x) { return { empresa_id: empId, codigo: x.codigo, producto_id: x.producto_id, tipo: 'fabricante' }; });
      chk(await init().from('producto_codigos').upsert(lote, { onConflict: 'empresa_id,codigo', ignoreDuplicates: true }));
    }
  }

  /* ---------- fotos de los productos ---------- */
  async function productoDe(job) {
    var c = init(), q = c.from('productos').select('id,foto_path').eq('empresa_id', job.empresa_id);
    q = job.producto_id ? q.eq('id', job.producto_id) : q.eq('codigo', job.codigo);
    return chk(await q.limit(1))[0] || null;
  }
  /* Crea el producto si no existe y le pone la foto. Se puede repetir sin problema. */
  async function subirFoto(job) {
    var c = init(), p = await productoDe(job);
    if (!p) {
      chk(await c.from('productos').upsert({ id: job.id, empresa_id: job.empresa_id, codigo: job.codigo, nombre: job.nombre || '', origen: 'conteo' },
        { onConflict: 'empresa_id,codigo', ignoreDuplicates: true }));
      p = await productoDe(job);
    }
    if (!p) throw new Error('No se pudo crear el producto.');
    if (!job.blob) return { id: p.id, codigo: job.codigo, foto_path: p.foto_path || null, nuevo: true };
    if (p.foto_path) return { id: p.id, codigo: job.codigo, foto_path: p.foto_path, ya: true };
    var ruta = job.empresa_id + '/' + p.id + '.jpg';
    var s = await c.storage.from('fotos').upload(ruta, job.blob, { contentType: 'image/jpeg', upsert: true });
    if (s.error) throw s.error;
    chk(await c.from('productos').update({ foto_path: ruta }).eq('id', p.id));
    return { id: p.id, codigo: job.codigo, foto_path: ruta };
  }
  async function urlFoto(ruta) {
    var d = chk(await init().storage.from('fotos').createSignedUrl(ruta, 3600));
    return d && d.signedUrl;
  }
  /* Le pone nombre a un producto que se contó sin nombre. Si ni siquiera existe en el catálogo, lo crea. */
  async function nombrarProducto(empId, codigo, nombre, id) {
    nombre = String(nombre || '').trim();
    if (!nombre) throw new Error('Escribe el nombre.');
    var c = init(), cols = 'id,codigo,nombre,precio,foto_path';
    var q = c.from('productos').select(cols).eq('empresa_id', empId);
    var p = chk(await (id ? q.eq('id', id) : q.eq('codigo', codigo)).limit(1))[0];
    if (!p) {
      chk(await c.from('productos').upsert({ empresa_id: empId, codigo: codigo, nombre: nombre, origen: 'conteo' }, { onConflict: 'empresa_id,codigo', ignoreDuplicates: true }));
      p = chk(await c.from('productos').select(cols).eq('empresa_id', empId).eq('codigo', codigo).limit(1))[0];
    }
    if (!p) throw new Error('No se pudo guardar el nombre.');
    chk(await c.from('productos').update({ nombre: nombre }).eq('id', p.id).eq('empresa_id', empId));
    p.nombre = nombre;
    return p;
  }
  async function reservarCodigo(emp) { return chk(await init().rpc('reservar_codigos', { p_empresa: emp, p_cantidad: 1 })); }

  /* ---------- cola: cada lectura se guarda en el celular y se sube cuando hay señal ---------- */
  var cola = [], malas = [], clave = null, oyentes = [], enviando = false, sinSenal = false, fallos = 0, ultimoError = '';
  function guardarCola() { if (clave) { lset(clave + '.cola', cola); lset(clave + '.malas', malas); } }
  function estado() { return { pendientes: cola.length, malas: malas.length, sinSenal: sinSenal, fallos: fallos, error: ultimoError }; }
  function avisar() { var e = estado(); oyentes.forEach(function (f) { try { f(e); } catch (x) { } }); }
  function abrirCola(uid) { clave = 'ordena.' + uid; cola = lget(clave + '.cola', []); malas = lget(clave + '.malas', []); avisar(); }
  function encolar(fila) { cola.push(fila); guardarCola(); avisar(); programar(250); }
  function quitarDeCola(id) {
    for (var i = 0; i < cola.length; i++) if (cola[i].id === id) { cola.splice(i, 1); guardarCola(); avisar(); return true; }
    return false;
  }
  function pendientes() { return cola.slice(); }
  var timer = null;
  function programar(ms) { clearTimeout(timer); timer = setTimeout(enviar, ms); }
  async function enviar() {
    if (enviando || !clave) return;
    enviando = true;
    try {
      while (cola.length) {
        var lote = cola.slice(0, 200);
        var r = await init().from('lecturas').upsert(lote, { onConflict: 'id', ignoreDuplicates: true });
        if (!r.error) { cola.splice(0, lote.length); guardarCola(); sinSenal = false; fallos = 0; ultimoError = ''; avisar(); continue; }
        if (esRed(r.error)) { sinSenal = true; ultimoError = ''; avisar(); break; }
        /* el servidor rechazó algo: se prueba una por una para no frenar las buenas */
        var cortar = false;
        for (var i = 0; i < lote.length; i++) {
          var f = lote[i], r1 = await init().from('lecturas').upsert([f], { onConflict: 'id', ignoreDuplicates: true });
          if (!r1.error) { quitarDeCola(f.id); }
          else if (esRed(r1.error)) { sinSenal = true; cortar = true; break; }
          else if (CODIGOS_MALOS.indexOf(r1.error.code) >= 0) { malas.push({ fila: f, error: r1.error.message }); quitarDeCola(f.id); }
          else { fallos++; ultimoError = r1.error.message || 'Error'; cortar = true; break; }
        }
        guardarCola(); avisar();
        if (cortar) break;
      }
    } catch (e) {
      if (esRed(e)) sinSenal = true; else { fallos++; ultimoError = (e && e.message) || 'Error'; }
      avisar();
    } finally {
      enviando = false;
      if (cola.length) programar(sinSenal ? 8000 : 5000);
    }
  }
  function reintentarMalas() { malas.forEach(function (m) { cola.push(m.fila); }); malas = []; guardarCola(); avisar(); programar(100); }
  function listaMalas() { return malas.slice(); }
  function alVolverRed() { sinSenal = false; programar(100); }
  window.addEventListener('online', alVolverRed);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && cola.length) programar(200); });
  setInterval(function () { if (cola.length && !enviando) programar(10); }, 15000);

  window.Nube = {
    uuid: uuid, esRed: esRed, init: init,
    nombrarProducto: nombrarProducto,
    sesion: sesion, entrarAdmin: entrarAdmin, crearCuenta: crearCuenta, entrarCodigo: entrarCodigo, salir: salir,
    contexto: contexto, crearEmpresa: crearEmpresa, crearDemo: crearDemo,
    conteoAbierto: conteoAbierto, abrirConteo: abrirConteo, cerrarConteo: cerrarConteo,
    zonas: zonas, crearZona: crearZona, borrarZona: borrarZona,
    jornadas: jornadas, crearJornada: crearJornada, cerrarJornada: cerrarJornada,
    ultimoCerrado: ultimoCerrado, pausarConteo: pausarConteo, reanudarConteo: reanudarConteo, personasContando: personasContando, consecutivo: consecutivo, configurarConsecutivo: configurarConsecutivo, reservarCodigo: reservarCodigo, subirFoto: subirFoto, urlFoto: urlFoto,
    datosAdmin: datosAdmin, datosAdminTodos: datosAdminTodos, guardarAdmin: guardarAdmin, editarProducto: editarProducto, balance: balance, balanceFilas: balanceFilas,
    catalogo: catalogo, productosDetalle: productosDetalle, fichaProducto: fichaProducto, guardarProductos: guardarProductos, guardarAlternos: guardarAlternos, misLecturas: misLecturas, contadosEmpresa: contadosEmpresa, totales: totales,
    abrirCola: abrirCola, encolar: encolar, quitarDeCola: quitarDeCola, pendientes: pendientes, enviar: enviar,
    estado: estado, alCambiar: function (f) { oyentes.push(f); }, reintentarMalas: reintentarMalas, listaMalas: listaMalas,
    lget: lget, lset: lset
  };
})();
