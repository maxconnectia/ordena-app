/* Ordena · pantallas: entrada, administrador y conteo */
(function () {
  'use strict';
  var N = window.Nube, L = window.Lector, F = window.Fotos;
  var VERSION = '0.23';
  var DEMO_MAX = 10;   // la demo permite hasta 10 productos (subidos y contados)
  var S = { ctx: null, empresa: null, sede: null, conteo: null, zonas: [], zonaId: null, cat: {}, catId: {}, alts: {}, nCat: 0, cargandoCat: false,
    propios: {}, ultimos: [], qty: 1, tab: 'contar', admin: false, ultimoCodigo: null, tot: null, timerTot: null, timerConteo: null, camaraQuerida: false, foto: null, resItem: null, urls: {}, fichas: {}, fotosPend: 0 };
  var raiz = document.getElementById('app');

  /* ---------- utilidades ---------- */
  function h(tag, props) {
    var el = document.createElement(tag); props = props || {};
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v === false || v == null) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) el.append(x.nodeType ? x : document.createTextNode(x)); });
      else el.append(c.nodeType ? c : document.createTextNode(c));
    }
    return el;
  }
  function $(id) { return document.getElementById(id); }
  function fmt(n) { return Number(n || 0).toLocaleString('es-CO'); }
  function plata(n) { return n == null ? '' : '$' + Number(n).toLocaleString('es-CO'); }
  function hora(iso) { try { return new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function nom(p) { return p ? (p.nombre || 'Sin nombre') : 'Sin ficha'; }
  function norm(c) { c = String(c || '').replace(/\s+/g, ''); if (/^0\d{12}$/.test(c)) c = c.slice(1); return c; }
  var tt = null;
  /* Mensaje de confirmación propio de Ordena (en vez del cuadro gris del navegador) */
  function confirmar(o) {
    return new Promise(function (res) {
      var previo = document.activeElement, velo;
      function tecla(ev) { if (ev.key === 'Escape') { ev.preventDefault(); fin(false); } }
      function fin(v) { document.removeEventListener('keydown', tecla, true); if (velo) velo.remove(); try { if (previo && previo.focus) previo.focus(); } catch (e) { } res(v); }
      var no = h('button', { class: 'btn btn-s', type: 'button', id: 'dlg-no', text: o.no || 'Cancelar', onclick: function () { fin(false); } });
      var si = h('button', { class: 'btn ' + (o.peligro ? 'btn-rojo' : 'btn-p'), type: 'button', id: 'dlg-ok', text: o.si || 'Aceptar', onclick: function () { fin(true); } });
      velo = h('div', { class: 'velo', id: 'dlg', onclick: function (ev) { if (ev.target === velo) fin(false); } },
        h('div', { class: 'dlg', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-titulo', 'aria-describedby': o.texto ? 'dlg-texto' : false },
          h('h3', { id: 'dlg-titulo', text: o.titulo }),
          o.texto ? h('p', { id: 'dlg-texto', class: 'dlg-t', text: o.texto }) : null,
          o.ojo ? h('p', { class: 'dlg-ojo', id: 'dlg-ojo', text: o.ojo }) : null,
          h('div', { class: 'dlg-bot' }, no, si)));
      document.body.appendChild(velo);
      document.addEventListener('keydown', tecla, true);
      (o.peligro ? no : si).focus();
    });
  }
  function aviso(msg) { var t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove('on'); }, 2600); }
  function msgError(e) {
    var m = (e && e.message) || String(e || '');
    if (N.esRed(e)) return 'Sin conexión. Revisa tu internet e inténtalo de nuevo.';
    if (/extras/i.test(m) && /schema cache|column/i.test(m)) return 'Falta un paso en la base de datos para guardar las columnas propias. Avisa a MaxConnect.';
    if (/crear_demo|schema cache|Could not find the function/i.test(m)) return 'La demo todavía no está lista. Avísale a quien te envió el enlace.';
    if (/limite_demo_productos/.test(m)) return 'La demo permite hasta ' + DEMO_MAX + ' productos.';
    if (/limite_demo_contados|limite_demo_lecturas/.test(m)) return 'La demo permite contar hasta ' + DEMO_MAX + ' productos distintos.';
    if (/limite_demo_registros/.test(m)) return 'Eso no está disponible en la demo.';
    if (/demo_llena/.test(m)) return 'La demo está llena por ahora. Inténtalo más tarde.';
    if (/codigo_invalido/.test(m)) return 'Ese código no existe o ya venció. Pídele uno nuevo al administrador.';
    if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
    if (/anonymous/i.test(m) && /disabled|not allowed/i.test(m)) return 'El administrador debe activar "Allow anonymous sign-ins" en Supabase.';
    if (/already registered|already exists/i.test(m)) return 'Ese correo ya tiene cuenta. Usa "Entrar".';
    if (/Password should be|at least 6/i.test(m)) return 'La contraseña debe tener mínimo 6 caracteres.';
    if (/rate limit|too many/i.test(m)) return 'Demasiados intentos. Espera un momento.';
    if (/row-level security|42501|permission/i.test(m)) return 'No tienes permiso para eso.';
    return m || 'Algo salió mal.';
  }
  var audio = null;
  function preparaAudio() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { } }
  function pitar(ok) {
    try {
      if (audio) { var o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = ok ? 1000 : 300; g.gain.value = 0.15; o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + (ok ? 0.08 : 0.25)); }
    } catch (e) { }
    try { if (navigator.vibrate) navigator.vibrate(ok ? 40 : [80, 60, 80]); } catch (e) { }
  }
  function dispositivo() {
    var d = N.lget('ordena.disp', null);
    if (!d) { d = (/iPhone|iPad/.test(navigator.userAgent) ? 'iphone-' : /Android/.test(navigator.userAgent) ? 'android-' : 'web-') + Math.random().toString(36).slice(2, 6); N.lset('ordena.disp', d); }
    return d;
  }

  /* ---------- pantallas de entrada ---------- */
  function pintar(...nodos) { stopTimers(); L.detener(); raiz.replaceChildren(...nodos.filter(Boolean)); $('top').hidden = true; $('nav').hidden = true; $('sync').hidden = true; $('btn-salir').hidden = true; $('sub').textContent = ''; }
  function cargando(txt) { pintar(h('div', { class: 'centro' }, h('img', { class: 'logo-g latir', src: 'marca.webp', alt: '' }), h('p', { class: 'mut', text: txt || 'Cargando…' }))); }
  function stopTimers() { clearInterval(S.timerTot); clearInterval(S.timerConteo); S.timerTot = S.timerConteo = null; }

  /* Contar es solo desde el celular. El administrador sí puede trabajar en el PC. */
  function esPC() { try { return window.matchMedia('(pointer: fine)').matches && window.innerWidth >= 900; } catch (e) { return false; } }
  function avisoSoloCelular(cod, conSalir) {
    var enlace = location.origin + location.pathname + (cod ? '?c=' + encodeURIComponent(cod) : '');
    return h('div', { class: 'card', id: 'solo-celular' },
      h('h3', { class: 'ic ic-equipo', text: 'Para contar, usa tu celular' }),
      h('p', { class: 'mut', text: 'Contar es solo desde el celular. Abre este enlace en tu celular' + (cod ? ' y entra con el código.' : ' e ingresa con tu código.') }),
      h('div', { class: 'enlace-pc', text: enlace }),
      h('button', { class: 'btn btn-p btn-w', type: 'button', text: 'Copiar enlace', onclick: function () {
        try { navigator.clipboard.writeText(enlace).then(function () { aviso('Enlace copiado.'); }, function () { aviso('Copia el enlace a mano.'); }); } catch (e) { aviso('Copia el enlace a mano.'); }
      } }),
      conSalir ? h('button', { class: 'btn btn-s btn-w', type: 'button', text: 'Salir', onclick: salirYa }) : null);
  }
  function pantallaSoloCelular() {
    pintar(h('div', { class: 'portada' }, h('h1', { class: 'sr', text: 'Ordena' }), h('img', { class: 'logo-full', src: 'logo.webp', width: 1000, height: 796, alt: 'Ordena, tu inventario' })), avisoSoloCelular('', true));
  }

  function pantallaInicio(mensaje) {
    var cod = h('input', { type: 'text', class: 'cod', maxlength: '8', autocomplete: 'off', autocapitalize: 'characters', inputmode: 'text', placeholder: 'ABC123', 'aria-label': 'Código de hoy' });
    var nom = h('input', { type: 'text', maxlength: '60', autocomplete: 'name', placeholder: 'Tu nombre (opcional)', 'aria-label': 'Tu nombre' });
    var err = h('div', { class: 'aviso mal', hidden: true });
    var go = h('button', { class: 'btn btn-p btn-w', type: 'submit', text: 'Entrar' });
    var form = h('form', { class: 'card', onsubmit: async function (ev) {
      ev.preventDefault(); err.hidden = true;
      var c = cod.value.trim().toUpperCase(); if (c.length < 4) { err.textContent = 'Escribe el código que te dio el administrador.'; err.hidden = false; return; }
      go.disabled = true; go.textContent = 'Entrando…';
      try { await N.entrarCodigo(c, nom.value.trim()); await arrancar(); }
      catch (e) { err.textContent = msgError(e); err.hidden = false; go.disabled = false; go.textContent = 'Entrar'; }
    } }, h('label', { class: 'l' }, 'Código de hoy', cod), h('label', { class: 'l' }, 'Tu nombre', nom), err, go);
    var pc = esPC(), qc = '';
    try { qc = (new URLSearchParams(location.search).get('c') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); } catch (e) { }
    pintar(
      h('div', { class: 'portada' }, h('h1', { class: 'sr', text: 'Ordena' }), h('img', { class: 'logo-full', src: 'logo.webp', width: 1000, height: 796, alt: 'Ordena, tu inventario' }),
        h('p', { class: 'frase', text: pc ? 'Administra tu inventario desde el computador.' : 'Entra con el código que te dio tu administrador.' })),
      mensaje ? h('div', { class: 'aviso', text: mensaje }) : null,
      pc ? avisoSoloCelular(qc, false) : form,
      h('div', { class: 'sep', text: 'o' }),
      h('button', { class: 'btn btn-s btn-w', type: 'button', text: 'Soy administrador', onclick: pantallaAdmin })
    );
    if (pc) return;
    try {
      var q = new URLSearchParams(location.search).get('c');
      if (q) { cod.value = q.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); history.replaceState(null, '', location.pathname); }
    } catch (e) { }
    setTimeout(function () { cod.focus(); }, 50);
  }

  /* ---------- demo: entrar sin correo ni contraseña (enlace con ?demo=Nombre de la tienda) ---------- */
  function demoParam() {
    try { var q = new URLSearchParams(location.search); return q.has('demo') ? (/^(1|si|sí|true|ok)$/i.test(String(q.get('demo') || '')) ? '' : String(q.get('demo') || '')) : null; } catch (e) { return null; }
  }
  function pantallaDemo(nombre) {
    var nom = String(nombre || '').replace(/\s+/g, ' ').trim().slice(0, 50);
    var err = h('div', { class: 'aviso mal', hidden: true });
    var go = h('button', { class: 'btn btn-p btn-w', id: 'b-demo', type: 'button', text: 'Entrar a la demo' });
    go.addEventListener('click', async function () {
      err.hidden = true; go.disabled = true; go.textContent = 'Preparando tu tienda…';
      try { await N.crearDemo(nom); try { history.replaceState(null, '', location.pathname); } catch (e) { } await arrancar(); }
      catch (e) { err.textContent = msgError(e); err.hidden = false; go.disabled = false; go.textContent = 'Entrar a la demo'; }
    });
    pintar(
      h('div', { class: 'portada' }, h('h1', { class: 'sr', text: 'Ordena' }), h('img', { class: 'logo-full', src: 'logo.webp', width: 1000, height: 796, alt: 'Ordena, tu inventario' }),
        h('p', { class: 'frase', text: nom ? 'Demo para ' + nom : 'Conoce cómo funciona' })),
      h('div', { class: 'card' },
        h('ul', { class: 'ventajas' },
          h('li', { text: 'Crea un código para cada persona que va a contar y compárteselo por WhatsApp.' }),
          h('li', { text: 'Cada una escanea los productos con la cámara de su celular.' }),
          h('li', { text: 'Tú ves los totales al instante.' })),
        err, go,
        h('p', { class: 'mut', style: 'text-align:center;margin:12px 0 0', text: 'App de prueba' })));
  }

  function cabecera(titulo, sub) {
    return h('div', { class: 'portada mini' }, h('img', { class: 'logo-g', src: 'marca.webp', alt: '' }), h('h2', { text: titulo }), sub ? h('p', { class: 'mut', text: sub }) : null);
  }
  function pantallaAdmin(nueva, mensaje) {
    var crear = nueva === true;
    var mail = h('input', { type: 'email', autocomplete: 'email', placeholder: 'correo@ejemplo.com', required: true, 'aria-label': 'Correo' });
    var pass = h('input', { type: 'password', autocomplete: crear ? 'new-password' : 'current-password', placeholder: 'Contraseña', required: true, minlength: '6', 'aria-label': 'Contraseña' });
    var err = h('div', { class: mensaje ? 'aviso ok' : 'aviso mal', hidden: !mensaje, text: mensaje || '' });
    var go = h('button', { class: 'btn btn-p btn-w', type: 'submit', text: crear ? 'Crear cuenta' : 'Entrar' });
    var form = h('form', { class: 'card', onsubmit: async function (ev) {
      ev.preventDefault(); err.hidden = true; go.disabled = true; go.textContent = 'Un momento…';
      try {
        if (crear) await N.crearCuenta(mail.value.trim(), pass.value); else await N.entrarAdmin(mail.value.trim(), pass.value);
        await arrancar();
      } catch (e) {
        if (e && e.confirmar) { err.className = 'aviso ok'; err.textContent = 'Te enviamos un correo. Confirma tu cuenta con el enlace y luego entra aquí.'; }
        else { err.className = 'aviso mal'; err.textContent = msgError(e); }
        err.hidden = false; go.disabled = false; go.textContent = crear ? 'Crear cuenta' : 'Entrar';
      }
    } }, h('label', { class: 'l' }, 'Correo', mail), h('label', { class: 'l' }, 'Contraseña', pass), err, go);
    pintar(
      cabecera(crear ? 'Crear cuenta de administrador' : 'Administrador', crear ? 'Con tu correo y una contraseña.' : 'Entra con tu correo.'),
      form,
      h('button', { class: 'btn btn-s btn-w', type: 'button', text: crear ? 'Ya tengo cuenta' : 'Crear cuenta nueva', onclick: function () { pantallaAdmin(!crear); } }),
      h('button', { class: 'btn btn-s btn-w', type: 'button', text: 'Volver', onclick: function () { pantallaInicio(); } })
    );
  }

  function pantallaCrearEmpresa() {
    var nom = h('input', { type: 'text', maxlength: '80', placeholder: 'Ej: Variedades COCO', required: true, 'aria-label': 'Nombre del negocio' });
    var sede = h('input', { type: 'text', maxlength: '80', value: 'Principal', required: true, 'aria-label': 'Nombre de la tienda o sede' });
    var err = h('div', { class: 'aviso mal', hidden: true });
    var go = h('button', { class: 'btn btn-p btn-w', type: 'submit', text: 'Crear mi negocio' });
    pintar(cabecera('Tu negocio', 'Solo se hace una vez.'),
      h('form', { class: 'card', onsubmit: async function (ev) {
        ev.preventDefault(); err.hidden = true; go.disabled = true;
        try { await N.crearEmpresa(nom.value.trim(), sede.value.trim()); await arrancar(); }
        catch (e) { err.textContent = msgError(e); err.hidden = false; go.disabled = false; }
      } }, h('label', { class: 'l' }, 'Nombre del negocio', nom), h('label', { class: 'l' }, 'Nombre de la tienda o sede', sede), err, go),
      h('button', { class: 'btn btn-s btn-w', type: 'button', text: 'Salir', onclick: salirYa }));
  }
  function pantallaError(txt) {
    pintar(h('div', { class: 'centro' }, h('p', { class: 'aviso mal', text: txt }), h('button', { class: 'btn btn-p', text: 'Reintentar', onclick: arrancar }),
      h('button', { class: 'btn btn-s', text: 'Salir', onclick: salirYa })));
  }
  async function salirYa() { await N.salir(); S.ctx = null; pantallaInicio(); }
  async function pedirSalir() {
    guardarPendiente();
    var e = N.estado(), ojo = '';
    if (e.pendientes || e.malas) ojo = 'Tienes ' + (e.pendientes + e.malas) + ' lecturas sin enviar. Si sales ahora se pierden.';
    else if (S.fotosPend) ojo = 'Tienes ' + textoFotos() + '. Espera a que se suban antes de salir.';
    var demo = S.demo && S.admin;
    if (await confirmar({ titulo: demo ? '¿Salir de la demo?' : '¿Salir de Ordena?', texto: demo ? 'Si sales, esta tienda de prueba se pierde.' : '', ojo: ojo, si: 'Salir', peligro: !!(demo || ojo) })) salirYa();
  }

  /* ---------- arranque ---------- */
  function quitarArranque() { var x = $('arranque'); if (!x) return; x.classList.add('fuera'); setTimeout(function () { if (x.parentNode) x.parentNode.removeChild(x); }, 300); }
  async function arrancar() { setTimeout(quitarArranque, 10000); try { await arrancar0(); } finally { quitarArranque(); } }
  async function arrancar0() {
    /* Al volver del enlace del correo, la dirección trae la sesión en el "#": se limpia y se pide entrar */
    var hv = location.hash || '';
    if (/access_token=|error_description=|error_code=/.test(hv)) {
      var vencio = !/access_token=/.test(hv);
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
      pantallaAdmin(false, vencio ? 'El enlace del correo venció. Entra con tu correo y contraseña; si no puedes, crea la cuenta otra vez.' : 'Listo, tu correo quedó confirmado. Entra con tu correo y contraseña.');
      return;
    }
    cargando('Entrando…');
    var ctx = null;
    try { ctx = await N.contexto(); }
    catch (e) {
      var guardado = N.lget('ordena.ctx', null);
      if (N.esRed(e) && guardado && guardado.user) { ctx = guardado; ctx.sinRed = true; }
      else if (N.esRed(e)) { pantallaError(msgError(e)); return; }
      else { pantallaError(msgError(e)); return; }
    }
    var dm = demoParam();
    if (dm !== null && (!ctx || ctx.rol === 'sin-sesion')) { pantallaDemo(dm); return; }
    if (dm !== null) { try { history.replaceState(null, '', location.pathname); } catch (e) { } }
    if (!ctx) { pantallaInicio(); return; }
    if (ctx.rol === 'sin-sesion') { await N.salir(); pantallaInicio('Tu entrada ya no es válida. Escribe un código nuevo.'); return; }
    if (ctx.rol === 'admin' && !ctx.empresa) { pantallaCrearEmpresa(); return; }
    if (ctx.rol !== 'admin' && esPC()) { pantallaSoloCelular(); return; }
    if (!ctx.sinRed) N.lset('ordena.ctx', { rol: ctx.rol, user: { id: ctx.user.id, is_anonymous: ctx.user.is_anonymous }, nombre: ctx.nombre, empresa: ctx.empresa, sede: ctx.sede, sedes: ctx.sedes, acceso: ctx.acceso });
    montar(ctx);
  }

  function montar(ctx) {
    S.ctx = ctx; S.empresa = ctx.empresa; S.sede = ctx.sede; S.admin = ctx.rol === 'admin'; S.demo = /\s[·\-]\s*demo$/i.test(String((ctx.empresa && ctx.empresa.nombre) || ''));
    S.propios = {}; S.ultimos = []; S.conteo = null; S.zonas = []; S.tab = S.admin ? 'equipo' : 'contar';
    S.zonaId = N.lget('ordena.zona.' + ctx.user.id, null);
    N.abrirCola(ctx.user.id); S.foto = null; S.resItem = null; S.pend = null; clearTimeout(S.timerCam); F.activar(ctx.empresa.id); contarFotos();
    $('sub').textContent = (S.empresa.nombre || '') + (S.sede && S.sede.nombre && S.sede.nombre.trim().toLowerCase() !== 'principal' ? ' · ' + S.sede.nombre : '');
    $('top').hidden = false; $('sync').hidden = false; $('btn-salir').hidden = false; $('nav').hidden = !S.admin;
    raiz.replaceChildren(construirContar(), h('section', { id: 'p-equipo', hidden: true }), h('section', { id: 'p-totales', hidden: true }));
    marcarTab(); pintarResultado(null); pintarFoto(); pintarQty(); pintarTu(); pintarUltimos(); pintarCat();
    pintarSync(N.estado());
    if (!ctx.acceso) { bloqueo('Tu jornada terminó. Pídele al administrador un código nuevo.', true); return; }
    cargarConteo(true);
    cargarCatalogo();
    if (S.admin) pintarEquipo();
    clearInterval(S.timerConteo); S.timerConteo = setInterval(function () { if (S.tab === 'contar' && !document.hidden) cargarConteo(false); }, 20000);
  }

  /* ---------- sincronización ---------- */
  function textoFotos() { return S.fotosPend + (S.fotosPend === 1 ? ' foto por subir' : ' fotos por subir'); }
  function pintarSync(e) {
    var c = $('sync'); if (!c) return;
    var txt, est;
    if (e.malas) { est = 'mal'; txt = e.malas + ' sin guardar'; }
    else if (e.pendientes && e.sinSenal) { est = 'red'; txt = 'Sin señal · ' + e.pendientes + ' por enviar'; }
    else if (e.pendientes) { est = 'pend'; txt = e.pendientes + ' por enviar' + (S.fotosPend ? ' · ' + textoFotos() : ''); }
    else if (S.fotosPend) { est = F.sinSenal() ? 'red' : 'pend'; txt = textoFotos(); }
    else { est = 'ok'; txt = 'Guardado'; }
    c.dataset.e = est; c.textContent = txt;
    var b = $('banda');
    if (b) {
      if (e.malas) { b.hidden = false; b.className = 'aviso mal'; b.replaceChildren(h('b', { text: e.malas + (e.malas === 1 ? ' lectura no se pudo guardar. ' : ' lecturas no se pudieron guardar. ') }), 'Puede ser de un conteo ya cerrado o de una jornada vencida. ', h('button', { class: 'btn btn-s btn-c', text: 'Reintentar', onclick: function () { N.reintentarMalas(); } })); }
      else if (e.fallos >= 3 && e.pendientes) { b.hidden = false; b.className = 'aviso'; b.textContent = 'No se pueden enviar ' + e.pendientes + ' lecturas por ahora (' + (e.error || 'error') + '). No cierres la app; se reintenta sola.'; }
      else b.hidden = true;
    }
  }
  N.alCambiar(pintarSync);
  function contarFotos() { F.cuenta().then(function (n) { S.fotosPend = n; pintarSync(N.estado()); }); }
  F.alCambiar(contarFotos);
  F.alSubir(function (job, r) {
    /* el producto ya existe en el servidor: se anota en el catálogo de este celular */
    var viejo = S.catId[r.id] || S.cat[r.codigo];
    var p = viejo || { id: r.id, codigo: r.codigo, nombre: '', precio: null };
    p.foto_path = r.foto_path || p.foto_path || null;
    S.cat[p.codigo] = p; S.catId[p.id] = p; if (!viejo) S.nCat++;
    pintarCat();
    if (r.ya && job.blob) aviso('Ese producto ya tenía foto. Dejé la que estaba.');
  });

  /* ---------- conteo, zonas, catálogo ---------- */
  async function cargarConteo(primera) {
    try {
      var c = await N.conteoAbierto(S.sede.id), z = await N.zonas(S.sede.id);
      var cambio = (c && c.id) !== (S.conteo && S.conteo.id);
      S.conteo = c; S.zonas = z;
      N.lset('ordena.conteo.' + S.ctx.user.id, { conteo: c, zonas: z });
      if (S.zonaId && !z.some(function (x) { return x.id === S.zonaId; })) S.zonaId = null;
      if (cambio || primera) { await cargarPropios(); }
      pintarZonas(); pintarEstadoConteo();
    } catch (e) {
      if (primera) {
        var g = N.lget('ordena.conteo.' + S.ctx.user.id, null);
        if (g) { S.conteo = g.conteo; S.zonas = g.zonas || []; await cargarPropios(true); pintarZonas(); pintarEstadoConteo(); }
        else pintarEstadoConteo(msgError(e));
      }
    }
  }
  async function cargarPropios(sinRed) {
    S.propios = {};
    if (!S.conteo) { pintarTu(); return; }
    if (!sinRed) {
      try { (await N.misLecturas(S.conteo.id, S.ctx.user.id)).forEach(function (r) { S.propios[r.codigo] = (S.propios[r.codigo] || 0) + r.cantidad; }); } catch (e) { }
    }
    N.pendientes().forEach(function (f) { if (f.conteo_id === S.conteo.id) S.propios[f.codigo] = (S.propios[f.codigo] || 0) + f.cantidad; });
    S.demoNet = {};
    if (S.demo) {
      if (!sinRed) { try { (await N.contadosEmpresa(S.empresa.id)).forEach(function (r) { S.demoNet[r.codigo] = (S.demoNet[r.codigo] || 0) + r.cantidad; }); } catch (e) { } }
      N.pendientes().forEach(function (f) { S.demoNet[f.codigo] = (S.demoNet[f.codigo] || 0) + f.cantidad; });
    }
    pintarTu();
  }
  async function cargarCatalogo() {
    if (S.cargandoCat) return;
    S.cargandoCat = true;
    var clave = 'ordena.cat.' + S.empresa.id;
    var g = N.lget(clave, null);
    if (g) indexar(g);
    pintarCat();
    try {
      var d = await N.catalogo(S.empresa.id, function (n) { S.nCat = n; pintarCat('Cargando catálogo… ' + fmt(n)); });
      indexar(d); N.lset(clave, d);
    } catch (e) { }
    S.cargandoCat = false; pintarCat();
    if (S.tab === 'totales') pintarListaTot();
  }
  function indexar(d) {
    S.cat = {}; S.catId = {}; S.alts = {};
    d.productos.forEach(function (p) { S.cat[p.codigo] = p; S.catId[p.id] = p; });
    d.alternos.forEach(function (a) { S.alts[a.codigo] = a.producto_id; });
    S.nCat = d.productos.length;
  }
  function buscar(raw) {
    var c = norm(raw), p = S.cat[c] || S.cat[raw];
    if (p) return p;
    var id = S.alts[c] || S.alts[raw];
    return id ? (S.catId[id] || null) : null;
  }

  /* ---------- pantalla CONTAR ---------- */
  function bloqueo(txt, definitivo, accion) {
    var b = $('bloqueo'); if (!b) return;
    b.hidden = !txt; b.replaceChildren();
    if (txt) { b.append(h('p', { text: txt })); if (definitivo) b.append(h('button', { class: 'btn btn-s btn-c', text: 'Salir', onclick: salirYa })); if (accion) b.append(accion); }
    var cuerpo = $('cuerpo-contar'); if (cuerpo) cuerpo.hidden = !!txt;
    if (txt) L.detener();
  }
  /* Iniciar conteo: crea el conteo de hoy, o lo retoma si estaba en pausa */
  async function iniciarConteoYa(btn, nombre) {
    if (btn) btn.disabled = true;
    try {
      if (S.conteo && S.conteo.estado === 'pausado') { await N.reanudarConteo(S.conteo.id); S.conteo.estado = 'abierto'; }
      else { S.conteo = await N.abrirConteo(S.empresa.id, S.sede.id, nombre || ('Conteo ' + hoyTxt())); S.propios = {}; }
      pintarTu(); pintarEstadoConteo(); if ($('p-equipo') && !$('p-equipo').hidden) pintarEquipo(); aviso('Conteo iniciado. Ya puedes contar.');
    } catch (e) { if (btn) btn.disabled = false; aviso(msgError(e)); }
  }
  function enPausa() { return !!(S.conteo && S.conteo.estado === 'pausado'); }
  function contando() { return !!(S.conteo && S.conteo.estado !== 'pausado'); }
  function pintarEstadoConteo(err) {
    if (!$('bloqueo')) return;
    if (err) { bloqueo('No se pudo consultar el conteo: ' + err); return; }
    if (!S.conteo) {
      if (S.admin) {
        var ab = h('button', { class: 'btn btn-p btn-w', type: 'button', text: 'Iniciar conteo', onclick: function () { iniciarConteoYa(ab); } });
        bloqueo('Todavía no has iniciado el conteo. Pulsa Iniciar conteo para empezar a contar.', false, ab);
      } else bloqueo('Todavía no han iniciado el conteo. Espera a que el administrador lo inicie.');
      return;
    }
    if (enPausa()) {
      if (S.admin) {
        var re = h('button', { class: 'btn btn-p btn-w', type: 'button', text: 'Iniciar conteo', onclick: function () { iniciarConteoYa(re); } });
        bloqueo('La jornada está finalizada (conteo en pausa). Pulsa Iniciar conteo para seguir donde quedaste.', false, re);
      } else bloqueo('La jornada de hoy terminó. Cuando el administrador inicie el conteo, podrás seguir.');
      return;
    }
    if (S.ctx && S.ctx.acceso === false) return;
    bloqueo(null);
    $('conteo-nombre').textContent = S.conteo.nombre;
  }
  function pintarZonas() {
    var s = $('zona'); if (!s) return;
    s.replaceChildren(h('option', { value: '', text: 'Sin zona' }));
    S.zonas.forEach(function (z) { s.append(h('option', { value: z.id, text: z.nombre })); });
    s.value = S.zonaId || '';
    $('fila-zona').hidden = !S.zonas.length;
  }
  function pintarCat(txt) {
    var e = $('cat-estado'); if (!e) return;
    e.textContent = txt || (S.nCat ? 'Catálogo: ' + fmt(S.nCat) + ' productos' : 'Sin catálogo cargado: los códigos se guardan igual.');
    pintarPractica();
  }
  function pintarPractica() {
    var e = $('practica'); if (!e) return;
    var lista = S.demo ? Object.keys(S.cat).sort().map(function (k) { return S.cat[k]; }).filter(function (p) { return p && p.nombre; }).slice(0, 4) : [];
    e.hidden = !lista.length; if (!lista.length) { e.replaceChildren(); return; }
    e.replaceChildren(h('p', { class: 'mut', style: 'margin:0 0 8px', text: 'Practica sin cámara: toca un producto para contarlo.' }),
      h('div', { class: 'chips' }, lista.map(function (p) {
        return h('button', { class: 'chip-p', type: 'button', onclick: function () { preparaAudio(); sumar(p.codigo, S.qty, true); } }, h('b', { text: p.nombre }), h('small', { text: plata(p.precio) }));
      })));
  }
  function pintarTu() {
    var e = $('tu'); if (!e) return;
    var u = 0, p = 0; Object.keys(S.propios).forEach(function (k) { if (S.propios[k]) { u += S.propios[k]; p++; } });
    e.replaceChildren(h('span', { text: 'Contado por ti' }), h('span', { text: fmt(u) + (u === 1 ? ' producto · ' : ' productos · ') + fmt(p) + (p === 1 ? ' referencia' : ' referencias') }));
  }
  function pintarQty() { $('qty').textContent = S.qty; if (S.pend) pintarPendiente(); }
  function pintarResultado(item) {
    var r = $('res'); if (!r) return;
    S.resItem = item;
    if (!item) { r.replaceChildren(h('p', { class: 'mut', text: 'Aquí aparecerá el producto que escanees.' })); return; }
    var url = item.fotoUrl || (item.fotoPath && S.urls[item.fotoPath]) || null;
    if (!url && item.fotoPath && !S.urls[item.fotoPath]) pedirFoto(item);
    pedirFicha(item);
    r.classList.toggle('por-guardar', !!item.pendiente);
    r.replaceChildren.apply(r, [
      h('div', { class: 't' }, url ? h('img', { class: 'res-foto', src: url, alt: '' }) : null, h('span', { class: 'n', text: item.nombre || 'Sin ficha' }), h('span', { class: 'q', text: (item.cant > 0 ? '+' : '') + item.cant })),
      h('div', { class: 't' }, h('span', { class: 'c', text: item.codigo }), item.etiqueta ? h('span', { class: 'tag ok', text: item.etiqueta }) : item.nombre ? h('span', { class: 'mut', text: plata(item.precio) }) : h('span', { class: 'tag', text: 'No está en el catálogo' })),
      item.detalle ? h('div', { class: 'mut', text: item.detalle }) : null,
      fichaTxt(item) ? h('div', { class: 'mut', text: fichaTxt(item) }) : null,
      item.nuevoCodigo ? h('div', { class: 'aviso', text: 'Código nuevo generado por Ordena. Anótalo en el producto para no contarlo dos veces.' }) : null,
      item.pendiente ? h('div', { class: 'aviso-g', text: 'Elige cuántas unidades hay con − y +. Luego toca «Guardar y escanear otro».' }) : h('div', { class: 'mut', text: 'Tú llevas ' + fmt(S.propios[item.codigo] || 0) + ' de este producto' }),
      item.pendiente ? h('button', { class: 'btn btn-s btn-w', type: 'button', text: 'Solo guardar', onclick: function () { guardarPendiente(); } }) : null
    ].filter(Boolean));
  }
  /* Las demás columnas que el cliente subió (categoría, cantidad, proveedor…) se piden al reconocer el producto y se muestran en la tarjeta */
  function fichaTxt(item) {
    var f = item && item.pid ? S.fichas[item.pid] : null; if (!f) return '';
    var partes = []; if (f.categoria) partes.push(f.categoria);
    var ex = f.extras || {}; Object.keys(ex).slice(0, 8).forEach(function (k) { if (ex[k] !== '' && ex[k] != null) partes.push(k + ': ' + ex[k]); });
    var t = partes.join(' · '); return t.length > 180 ? t.slice(0, 177) + '…' : t;
  }
  function pedirFicha(item) {
    if (!item || !item.pid || S.fichas[item.pid] !== undefined) return;
    S.fichas[item.pid] = null;
    N.fichaProducto(item.pid).then(function (f) {
      S.fichas[item.pid] = f || {};
      if (S.resItem && S.resItem.pid === item.pid) { if (S.resItem.pendiente && S.pend) pintarPendiente(); else pintarResultado(S.resItem); }
    }).catch(function () { delete S.fichas[item.pid]; });
  }
  function pedirFoto(item) {
    S.urls[item.fotoPath] = S.urls[item.fotoPath] || null;
    N.urlFoto(item.fotoPath).then(function (u) { if (!u) return; S.urls[item.fotoPath] = u; if (S.resItem === item) pintarResultado(item); else if (item.pendiente && S.pend) pintarPendiente(); }).catch(function () { delete S.urls[item.fotoPath]; });
  }
  function pintarUltimos() {
    var u = $('ultimos'); if (!u) return;
    u.replaceChildren.apply(u, S.ultimos.slice(0, 12).map(function (it) {
      return h('li', { class: it.anulado ? 'anulado' : '' },
        h('div', { class: 'tx' }, h('b', { text: it.nombre || 'Sin ficha' }), h('small', { text: it.codigo + ' · ' + hora(it.t) })),
        h('span', { class: 'q' + (it.cant < 0 ? ' neg' : ''), text: (it.cant > 0 ? '+' : '') + it.cant }),
        it.anulado ? null : h('button', { class: 'x', 'aria-label': 'Deshacer', text: '✕', onclick: function () { deshacer(it); } }));
    }));
  }
  /* Demo: solo se pueden contar hasta 10 productos distintos */
  function demoLleno(cod) {
    if (!S.demo || !S.demoNet) return false;
    if ((S.demoNet[cod] || 0) !== 0) return false;
    return Object.keys(S.demoNet).filter(function (k) { return S.demoNet[k] !== 0; }).length >= DEMO_MAX;
  }
  function avisoDemoLleno() { aviso('La demo permite contar hasta ' + DEMO_MAX + ' productos. Para contar más, pide la versión completa.'); }
  function sumar(raw, cant, manual, nuevoCodigo, deCamara) {
    if (S.pend && !deCamara) { guardarPendiente(); cant = 1; }
    if (!contando()) { aviso(enPausa() ? 'La jornada está finalizada. No se puede contar.' : 'El conteo no está iniciado.'); return false; }
    var cod = norm(raw); if (!cod) return false;
    var p = buscar(raw);
    if (demoLleno(p ? p.codigo : cod)) { avisoDemoLleno(); return false; }
    if (S.demo && !p && (S.foto || nuevoCodigo) && (S.nCat || 0) >= DEMO_MAX) { aviso('La demo permite hasta ' + DEMO_MAX + ' productos.'); return false; }
    var fila = { id: N.uuid(), empresa_id: S.empresa.id, conteo_id: S.conteo.id, zona_id: S.zonaId || null, producto_id: p ? p.id : null,
      codigo: p ? p.codigo : cod, leido: (nuevoCodigo ? 'nuevo:' : manual ? 'manual:' : '') + String(raw).slice(0, 110), cantidad: cant, dispositivo: dispositivo(), creado: new Date().toISOString() };
    N.encolar(fila);
    S.propios[fila.codigo] = (S.propios[fila.codigo] || 0) + cant;
    if (S.demo && S.demoNet) S.demoNet[fila.codigo] = (S.demoNet[fila.codigo] || 0) + cant;
    var item = { id: fila.id, pid: p ? p.id : null, codigo: fila.codigo, nombre: p ? (p.nombre || 'Producto nuevo') : null, precio: p ? p.precio : null, detalle: detalleDe(p), cant: cant, t: fila.creado, anulado: false, fila: fila,
      fotoPath: p ? p.foto_path : null, nuevoCodigo: !!nuevoCodigo };
    /* Paso 1: si hay foto lista, se queda con este producto (o se crea si no existía) */
    var foto = S.foto;
    if (foto && p && p.foto_path) { aviso('Ese producto ya tiene foto. Dejé la que estaba.'); S.foto = null; URL.revokeObjectURL(foto.url); foto = null; pintarFoto(); }
    if (foto || nuevoCodigo) {
      F.encolar({ id: N.uuid(), empresa_id: S.empresa.id, user_id: S.ctx.user.id, producto_id: p ? p.id : null, codigo: fila.codigo, blob: foto ? foto.blob : null, creado: Date.now() });
    }
    if (!p && (foto || nuevoCodigo)) { item.nombre = 'Producto nuevo'; item.etiqueta = 'Producto nuevo para el catálogo'; }
    if (foto) {
      item.fotoUrl = foto.url; item.etiqueta = 'Foto guardada para el catálogo';
      if (S.resItem && S.resItem.fotoUrl && S.resItem.fotoUrl !== foto.url) { try { URL.revokeObjectURL(S.resItem.fotoUrl); } catch (e) { } }
      S.foto = null; pintarFoto();
    }
    S.ultimos.unshift(item); if (S.ultimos.length > 60) S.ultimos.pop();
    pintarResultado(item); pintarUltimos(); pintarTu();
    if (!deCamara) { avisoLectura(!!p); }
    if (S.qty !== 1) { S.qty = 1; pintarQty(); }
    return true;
  }
  function avisoLectura(conFicha) {
    var f = $('flash'); if (f) { f.className = 'flash on' + (conFicha ? '' : ' mal'); setTimeout(function () { f.className = 'flash'; }, 420); }
    pitar(conFicha);
  }
  /* ---------- Cámara: una lectura por vez ----------
     Al leer un código la cámara se congela y queda "por guardar". La persona elige la cantidad y toca el botón de la cámara. */
  /* Línea corta para reconocer el producto: referencia, marca, talla y color si los tiene */
  function detalleDe(p) {
    if (!p) return '';
    return [p.referencia ? 'Ref. ' + p.referencia : '', p.marca || '', p.talla ? 'Talla ' + p.talla : '', p.color || ''].filter(Boolean).join(' · ');
  }
  function pintarPendiente() {
    var pe = S.pend; if (!pe) return;
    pintarResultado({ pendiente: true, codigo: pe.p ? pe.p.codigo : pe.cod, nombre: pe.p ? (pe.p.nombre || 'Producto nuevo') : null, precio: pe.p ? pe.p.precio : null, pid: pe.p ? pe.p.id : null, detalle: detalleDe(pe.p), cant: S.qty, fotoPath: pe.p ? pe.p.foto_path : null });
  }
  function pintarBotonCamara() {
    var b = $('b-cam'), c = document.querySelector('.camara'); if (!b) return;
    var pausada = !!(S.pend || L.pausado());
    if (c) c.classList.toggle('pausada', pausada);
    if (S.pend) { b.hidden = false; b.disabled = false; b.textContent = 'Guardar y escanear otro'; }
    else if (L.pausado()) { b.hidden = false; b.disabled = false; b.textContent = 'Escanear otro'; }
    else if (L.activo()) { b.hidden = true; }
    else { b.hidden = false; b.disabled = false; b.textContent = 'Activar cámara'; }
  }
  function lecturaCamara(txt) {
    var cod = norm(txt);
    if (!cod) { L.reanudar(); return; }
    if (!contando()) { aviso(enPausa() ? 'La jornada está finalizada. No se puede contar.' : 'El conteo no está iniciado.'); L.reanudar(); return; }
    var pr = buscar(txt);
    if (demoLleno(pr ? pr.codigo : cod)) { avisoDemoLleno(); L.reanudar(); return; }
    S.pend = { raw: txt, cod: cod, p: pr };
    pintarPendiente(); pintarBotonCamara(); avisoLectura(!!S.pend.p);
    try { var rr = $('res'); if (rr && rr.scrollIntoView) rr.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { }
    clearTimeout(S.timerCam);
    /* si nadie toca nada por 2 minutos, se apaga la cámara para ahorrar batería (el botón la vuelve a abrir) */
    S.timerCam = setTimeout(function () { if (L.pausado()) { L.detener(); pintarBotonCamara(); } }, 120000);
  }
  function guardarPendiente() {
    var pe = S.pend; if (!pe) return false;
    S.pend = null; clearTimeout(S.timerCam);
    var ok = sumar(pe.raw, S.qty, false, false, true);
    pintarBotonCamara();
    return ok;
  }
  async function botonCamara() {
    preparaAudio();
    guardarPendiente();
    if (L.pausado() && await L.reanudar()) { clearTimeout(S.timerCam); pintarBotonCamara(); return; }
    activarCamara();
  }
  function deshacer(it) {
    if (it.anulado) return;
    it.anulado = true;
    if (!N.quitarDeCola(it.id)) {
      /* ya estaba en el servidor: se registra una lectura contraria */
      N.encolar({ id: N.uuid(), empresa_id: it.fila.empresa_id, conteo_id: it.fila.conteo_id, zona_id: it.fila.zona_id, producto_id: it.fila.producto_id,
        codigo: it.fila.codigo, leido: 'deshacer', cantidad: -it.cant, dispositivo: it.fila.dispositivo, creado: new Date().toISOString() });
    }
    S.propios[it.codigo] = (S.propios[it.codigo] || 0) - it.cant;
    if (S.demo && S.demoNet) S.demoNet[it.codigo] = (S.demoNet[it.codigo] || 0) - it.cant;
    pintarUltimos(); pintarTu(); aviso('Deshecho: ' + (it.nombre || it.codigo));
  }
  async function activarCamara() {
    preparaAudio();
    var b = $('b-cam'); b.disabled = true; b.textContent = 'Abriendo cámara…';
    try {
      await L.iniciar($('video'), lecturaCamara);
      S.camaraQuerida = true; pintarBotonCamara(); $('b-luz').hidden = !L.puedeLinterna();
    } catch (e) {
      b.disabled = false; b.textContent = 'Activar cámara';
      aviso(e && e.message === 'permiso' ? 'Permite el uso de la cámara en tu navegador.' : 'No se pudo abrir la cámara. Puedes escribir el código.');
    }
  }
  /* Paso 1: foto del producto */
  function pintarFoto() {
    var z = $('foto-zona'); if (!z) return;
    if (!S.foto) { z.replaceChildren(h('button', { class: 'btn btn-foto btn-w', id: 'b-foto', type: 'button', text: 'Tomar foto del producto', onclick: function () { $('f-foto').click(); } })); return; }
    z.replaceChildren(h('div', { class: 'foto-lista' },
      h('img', { src: S.foto.url, alt: 'Foto del producto' }),
      h('div', { class: 'foto-t' }, h('b', { text: 'Foto lista' }), h('span', { class: 'mut', text: 'Se guarda con el código que escanees ahora.' })),
      h('div', { class: 'foto-b' },
        h('button', { class: 'btn btn-s btn-c', type: 'button', text: 'Otra foto', onclick: function () { $('f-foto').click(); } }),
        h('button', { class: 'btn btn-s btn-c', type: 'button', text: 'Quitar', onclick: function () { URL.revokeObjectURL(S.foto.url); S.foto = null; pintarFoto(); } }))));
  }
  async function elegirFoto(ev) {
    var f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
    try {
      var blob = await F.comprimir(f);
      if (S.foto) URL.revokeObjectURL(S.foto.url);
      S.foto = { blob: blob, url: URL.createObjectURL(blob) };
      pintarFoto(); aviso('Foto lista. Ahora escanea el código.');
    } catch (e) { aviso('No se pudo leer la foto. Inténtalo otra vez.'); }
  }
  /* Producto sin etiqueta: Ordena le asigna el siguiente código de la numeración */
  async function sinCodigo() {
    if (!contando()) { aviso(enPausa() ? 'La jornada está finalizada. No se puede contar.' : 'El conteo no está iniciado.'); return; }
    if (S.demo && (S.nCat || 0) >= DEMO_MAX) { aviso('La demo permite hasta ' + DEMO_MAX + ' productos.'); return; }
    if (!(await confirmar({ titulo: '¿Este producto no tiene código de barras ni QR?', texto: 'Ordena le dará un código nuevo para poder contarlo.', si: 'Sí, generar código' }))) return;
    preparaAudio();
    try {
      var n = await N.reservarCodigo(S.empresa.id);
      if (Number(n) < 1000) { aviso('El administrador debe definir la numeración de etiquetas (pestaña Preparar).'); return; }
      sumar(String(n), S.qty, false, true);
    } catch (e) {
      var m = (e && e.message) || '';
      aviso(N.esRed(e) ? 'Necesitas señal para darle un código nuevo.' : /consecutivo/i.test(m) ? 'El administrador debe definir la numeración de etiquetas (pestaña Preparar).' : msgError(e));
    }
  }
  function construirContar() {
    var qty = h('b', { id: 'qty', text: '1' });
    var man = h('input', { type: 'text', id: 'man', autocomplete: 'off', placeholder: 'Escribe el código', 'aria-label': 'Código a mano' });
    return h('section', { id: 'p-contar' },
      h('div', { id: 'banda', class: 'aviso', hidden: true }),
      h('div', { id: 'bloqueo', class: 'card', hidden: true }),
      h('div', { id: 'cuerpo-contar' },
        h('div', { class: 'fila', style: 'margin-bottom:10px' }, h('span', { class: 'chip', id: 'conteo-nombre', style: 'flex:none;max-width:55%;overflow:hidden;text-overflow:ellipsis', text: '' }),
          h('div', { class: 'crece', id: 'fila-zona', hidden: true }, h('select', { id: 'zona', 'aria-label': 'Zona', onchange: function (e) { S.zonaId = e.target.value || null; N.lset('ordena.zona.' + S.ctx.user.id, S.zonaId); } }))),
        h('div', { class: 'paso' },
          h('div', { class: 'paso-t' }, h('span', { class: 'num', text: '1' }), h('div', {}, h('b', { text: 'Foto del producto' }), h('small', { text: 'Para el catálogo. Es opcional.' }))),
          h('div', { id: 'foto-zona' }),
          h('input', { type: 'file', id: 'f-foto', accept: 'image/*', capture: 'environment', hidden: true, onchange: elegirFoto })),
        h('div', { class: 'paso-t' }, h('span', { class: 'num', text: '2' }), h('div', {}, h('b', { text: 'Escanea el código de barras o QR' }), h('small', { text: 'Lee de a uno. Está en la etiqueta o atrás del producto.' }))),
        h('div', { class: 'camara' }, h('video', { id: 'video', playsinline: true, muted: true }), h('div', { class: 'mira' }), h('div', { class: 'flash', id: 'flash' }),
          h('button', { class: 'btn btn-p', id: 'b-cam', type: 'button', text: 'Activar cámara', onclick: botonCamara }),
          h('button', { class: 'btn btn-s luz', id: 'b-luz', type: 'button', hidden: true, text: 'Linterna', onclick: async function () { S.luz = !S.luz; var ok = await L.linterna(S.luz); if (!ok) { S.luz = false; aviso('Este celular no permite la linterna.'); } } })),
        h('div', { class: 'cant', style: 'margin:10px 0' }, h('span', { style: 'font-weight:700', text: '¿Cuántas unidades hay?' }),
          h('div', { class: 'step' }, h('button', { type: 'button', 'aria-label': 'Menos', text: '−', onclick: function () { S.qty = Math.max(1, S.qty - 1); pintarQty(); } }), qty,
            h('button', { type: 'button', 'aria-label': 'Más', text: '+', onclick: function () { S.qty = Math.min(999, S.qty + 1); pintarQty(); } }))),
        h('div', { class: 'res', id: 'res' }),
        h('p', { class: 'mut', style: 'margin:12px 0 6px', text: '¿No se puede escanear? Escribe el código.' }),
        h('form', { class: 'fila', style: 'margin:0 0 4px', onsubmit: function (ev) { ev.preventDefault(); preparaAudio(); if (sumar(man.value, S.qty, true)) { man.value = ''; } } },
          h('div', { class: 'crece' }, man), h('button', { class: 'btn btn-s', type: 'submit', text: 'Ingresar' })),
        h('div', { id: 'practica', class: 'practica', hidden: true }),
        h('button', { class: 'btn btn-p btn-w btn-nuevo', id: 'b-sincodigo', type: 'button', onclick: sinCodigo },
          h('i', { class: 'ico ico-nuevo', 'aria-hidden': 'true' }),
          h('span', { class: 'tx2' }, h('b', { text: 'Este producto no tiene código' }), h('small', { text: 'Generar uno nuevo con Ordena' }))),
        h('div', { class: 'tu', id: 'tu', style: 'margin:6px 0 10px' }),
        h('p', { class: 'mut', id: 'cat-estado', style: 'margin-bottom:10px' }),
        h('h3', { class: 'ic ic-lista', text: 'Últimas lecturas' }), h('ul', { class: 'lista', id: 'ultimos' })
      )
    );
  }

  /* ---------- pestañas del administrador ---------- */
  function marcarTab() {
    ['contar', 'equipo', 'totales'].forEach(function (t) {
      var p = $('p-' + t); if (p) p.hidden = S.tab !== t;
      var b = $('tab-' + t); if (b) b.setAttribute('aria-selected', S.tab === t ? 'true' : 'false');
    });
  }
  function irTab(t) {
    if (!S.ctx || !S.admin) return;
    S.tab = t; marcarTab(); clearInterval(S.timerTot); S.timerTot = null;
    if (t !== 'contar') { guardarPendiente(); L.detener(); }
    if (t === 'contar') { if (S.camaraQuerida && !L.activo() && !L.pausado()) activarCamara(); cargarConteo(false); }
    if (t === 'equipo') pintarEquipo();
    if (t === 'totales') { cargarCatalogo(); pintarTotales(); S.timerTot = setInterval(function () { if (!document.hidden && !S.totEditar) cargarTotales(); }, 15000); }
  }

  /* ---------- EQUIPO: conteo, códigos de jornada, zonas, etiquetas ---------- */
  async function pintarEquipo() {
    var p = $('p-equipo'); if (!p) return;
    if (!p.firstChild) p.replaceChildren(h('p', { class: 'mut', text: 'Cargando…' }));
    try {
      var r = await Promise.all([N.conteoAbierto(S.sede.id), N.zonas(S.sede.id), N.jornadas(S.empresa.id), N.consecutivo(S.empresa.id)]);
      S.conteo = r[0]; S.zonas = r[1]; S.jornadas = r[2]; S.siguiente = r[3];
    } catch (e) { p.replaceChildren(h('div', { class: 'aviso mal', text: msgError(e) }), h('button', { class: 'btn btn-s', text: 'Reintentar', onclick: pintarEquipo })); return; }
    p.replaceChildren.apply(p, [S.demo ? tarjetaDemo() : null, tarjetaJornadas(), tarjetaZonas(), tarjetaCatalogo(), tarjetaEtiquetas(), tarjetaConteo()].filter(Boolean));
  }
  function tarjetaDemo() {
    return h('div', { class: 'card demo-card', id: 'card-demo' },
      h('h3', { text: 'Estás en una demo' }),
      h('p', { class: 'mut', text: 'Es una tienda de prueba. Sigue estos pasos:' }),
      h('ol', { class: 'pasos-demo' },
        h('li', {}, h('span', {}, 'Con tus productos de verdad, haz en Excel una lista de ', h('b', { text: '10 productos' }), ' como la llenas normalmente: código, nombre, precio, cantidad…')),
        h('li', {}, h('span', {}, 'En ', h('b', { text: '«Subir mi inventario»' }), ', sube ese archivo.')),
        h('li', {}, h('span', {}, 'Toca ', h('b', { text: '«Iniciar conteo»' }), ' y escanea la etiqueta o el código de barras de esos productos. Ahí aparece su información.')),
        h('li', {}, h('span', {}, 'Mira lo contado en ', h('b', { text: '«Ver totales»' }), '.'))));
  }
  function hoyTxt() { return new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function tarjetaConteo() {
    var fecha = S.conteo ? new Date(S.conteo.abierto).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }) : '';
    var cerrar = h('button', { class: 'btn btn-d', type: 'button', text: 'Cerrar conteo', onclick: async function () {
      guardarPendiente();
      if (!(await confirmar({ titulo: '¿Cerrar el conteo?', texto: S.conteo.nombre + '\n\nDespués nadie podrá seguir contando en él. Podrás ver los totales.', si: 'Cerrar conteo', peligro: true }))) return;
      try { var c = S.conteo; await N.cerrarConteo(c.id); c.estado = 'cerrado'; S.ultimoCerrado = c; S.conteo = null; S.propios = {}; pintarTu(); pintarEstadoConteo(); pintarEquipo(); aviso('Conteo cerrado.'); } catch (e) { aviso(msgError(e)); }
    } });
    if (S.conteo && !enPausa()) {
      return h('div', { class: 'card' }, h('h3', { class: 'ic ic-conteo', text: 'Conteo en curso' }), h('div', { class: 'big', style: 'font-size:26px', text: S.conteo.nombre }),
        h('p', { class: 'mut', text: 'Iniciado el ' + fecha }),
        h('button', { class: 'btn btn-s btn-w', type: 'button', text: 'Finalizar jornada', onclick: async function () {
          guardarPendiente();
          if (!(await confirmar({ titulo: '¿Finalizar la jornada de hoy?', texto: 'Nadie podrá contar hasta que pulses Iniciar conteo otra vez. Todo lo contado se conserva.', si: 'Finalizar jornada' }))) return;
          try { await N.pausarConteo(S.conteo.id); S.conteo.estado = 'pausado'; pintarEstadoConteo(); pintarEquipo(); aviso('Jornada finalizada. El conteo quedó en pausa.'); } catch (e) { aviso(msgError(e)); }
        } }),
        h('p', { class: 'mut', style: 'margin:4px 0 10px;font-size:13px', text: 'Finalizar jornada: pausa el conteo por hoy. Mañana pulsas Iniciar conteo y sigues donde quedaste.' }),
        cerrar,
        h('p', { class: 'mut', style: 'margin:4px 0 0;font-size:13px', text: 'Cerrar conteo: lo termina por completo.' }));
    }
    if (enPausa()) {
      var re = h('button', { class: 'btn btn-p btn-w', type: 'button', text: 'Iniciar conteo', onclick: function () { iniciarConteoYa(re); } });
      return h('div', { class: 'card' }, h('h3', { class: 'ic ic-conteo', text: 'Conteo en pausa' }), h('div', { class: 'big', style: 'font-size:26px', text: S.conteo.nombre }),
        h('p', { class: 'mut', text: 'La jornada está finalizada. Todo lo contado se conserva.' }),
        re, h('p', { class: 'mut', style: 'margin:4px 0 10px;font-size:13px', text: 'Iniciar conteo: sigues donde quedaste.' }),
        cerrar, h('p', { class: 'mut', style: 'margin:4px 0 0;font-size:13px', text: 'Cerrar conteo: lo termina por completo.' }));
    }
    var nom = h('input', { type: 'text', maxlength: '80', value: 'Conteo ' + hoyTxt(), 'aria-label': 'Nombre del conteo' });
    var ini = h('button', { class: 'btn btn-p btn-w', type: 'button', text: 'Iniciar conteo', onclick: function () { if (!nom.value.trim()) return; iniciarConteoYa(ini, nom.value.trim()); } });
    return h('div', { class: 'card' }, h('h3', { class: 'ic ic-conteo', text: 'Conteo' }), h('p', { class: 'mut', text: 'Todavía no has iniciado el conteo. Ponle un nombre y pulsa Iniciar conteo.' }), nom, ini);
  }

  function tarjetaCatalogo() {
    var arch = h('input', { type: 'file', id: 'f-cat', accept: '.xlsx,.csv,.txt', hidden: true, onchange: elegirArchivoCat });
    return h('div', { class: 'card', id: 'card-cat' }, h('h3', { class: 'ic ic-catalogo', text: 'Subir mi inventario' }),
      h('p', { class: 'mut', text: S.nCat ? 'Tienes ' + fmt(S.nCat) + ' productos en tu inventario. Sube el inventario que tienes para luego cruzarlo con el conteo físico. No se borra nada.' : 'Sube el inventario que tienes para luego cruzarlo con el conteo físico.' }),
      h('div', { id: 'prev-cat' }), arch, h('button', { class: 'btn btn-s btn-w', type: 'button', text: 'Subir inventario', onclick: function () { arch.click(); } }),
      h('p', { class: 'mut', style: 'margin:8px 0 0;font-size:13px', text: 'Si tu inventario está en Excel o CSV, pulsa «Subir inventario».' }),
      S.demo ? h('p', { class: 'mut', style: 'margin:6px 0 0;font-size:13px', text: 'En la demo puedes subir hasta ' + DEMO_MAX + ' productos.' }) : null);
  }
  async function elegirArchivoCat(ev) {
    var f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
    var prev = $('prev-cat'); prev.replaceChildren(h('p', { class: 'mut', text: 'Leyendo ' + f.name + '…' }));
    try {
      var filas = await window.Importar.leerArchivo(f);
      var a = window.Importar.analizar(filas);
      pintarImportar(filas, Object.assign({ ini: a.ini, soloDatos: !!a.soloDatos }, a.cols || {}), !a.ok);
    } catch (e) { prev.replaceChildren(h('div', { class: 'aviso mal', text: (e && e.message) || 'No pude leer el archivo.' })); }
  }
  /* Vista previa de un Excel: muestra qué columna entendió para cada dato y deja cambiarla */
  function pintarImportar(filas, mapa, abierto) {
    var prev = $('prev-cat'), a = window.Importar.analizar(filas, mapa), cab = a.cabecera || [], recortados = 0;
    if (S.demo && a.ok) {   // demo: solo caben DEMO_MAX productos en total
      var cupo = Math.max(0, DEMO_MAX - (S.nCat || 0)), usados = 0;
      var caben = a.items.filter(function (it) { return S.cat[it.codigo] ? true : (it.nombre ? usados++ < cupo : false); });
      recortados = a.items.length - caben.length; a.items = caben;
    }
    var sinProducto = 0;   // archivo sin nombres: solo se actualizan los productos que ya están en el inventario
    if (a.ok && a.soloDatos) { var antes = a.items.length; a.items = a.items.filter(function (it) { return S.cat[it.codigo]; }); sinProducto = antes - a.items.length; }
    if (a.ok && !mapa.otras) mapa.otras = (a.columnas || []).map(function (c) { return c.i; });
    var cancelar = h('button', { class: 'btn btn-s', type: 'button', text: 'Cancelar', onclick: function () { prev.replaceChildren(); } });
    var lista = function (campo, etiqueta, opcional) {
      var sel = h('select', { 'aria-label': etiqueta });
      sel.append(h('option', { value: '', text: opcional ? '— Ninguna —' : 'Elige una columna', selected: mapa[campo] == null }));
      cab.forEach(function (t, i) { if (t) sel.append(h('option', { value: String(i), text: t.length > 42 ? t.slice(0, 41) + '…' : t, selected: mapa[campo] === i })); });
      sel.addEventListener('change', function () { mapa[campo] = sel.value === '' ? null : Number(sel.value); pintarImportar(filas, mapa, true); });
      return h('label', { class: 'campo-col' }, h('span', { text: etiqueta }), sel);
    };
    var columnas = h('div', { class: 'cols-excel' }, lista('codigo', 'Código', false), lista('nombre', 'Nombre', !!a.soloDatos), lista('precio', 'Precio de venta', true), lista('barras', 'Código de barras', true));
    var nombreCol = function (k) { return cab[a.cols[k]] || ''; };
    var caja = h('div', { class: 'card', style: 'background:var(--soft);margin:8px 0 0' });
    var falla = null;
    if (!a.ok) falla = (mapa.codigo != null && mapa.nombre != null) ? 'El código y el nombre deben ser columnas distintas.' : 'No supe cuáles columnas son el código y el nombre. Elígelas aquí abajo.';
    else if (!a.items.length) falla = a.soloDatos ? 'Ninguno de los códigos del archivo está en tu inventario. Primero sube el inventario con sus nombres.' : recortados ? 'La demo ya tiene ' + DEMO_MAX + ' productos, que es lo máximo.' : 'El archivo no tiene productos con código y nombre. Revisa las columnas.';
    if (falla) { caja.append(h('div', { class: 'aviso mal', text: falla }), columnas, cancelar); prev.replaceChildren(caja); return; }

    /* otras columnas del archivo: se conservan las marcadas (referencia, marca, color… o cualquiera que use el cliente) */
    var elegidas = a.otras;
    var otrasUI = (a.columnas || []).length ? h('div', { class: 'cols-otras' },
      h('p', { class: 'mut', style: 'margin:8px 0 4px', text: 'Otras columnas de tu archivo. Marca las que quieres guardar en cada producto:' }),
      (a.columnas || []).map(function (c) {
        var cb = h('input', { type: 'checkbox', 'aria-label': c.titulo, checked: elegidas.indexOf(c.i) >= 0 });
        cb.addEventListener('change', function () {
          var o = (mapa.otras || []).filter(function (x) { return x !== c.i; });
          if (cb.checked) o.push(c.i);
          mapa.otras = o; pintarImportar(filas, mapa, true);
        });
        return h('label', { class: 'chk-col' }, cb, h('span', { text: c.titulo + (c.campo && c.campo.toLowerCase() !== c.titulo.toLowerCase() ? ' · se guarda como ' + c.campo : '') }));
      })) : null;
    var nuevos = a.items.filter(function (it) { return !S.cat[it.codigo]; }).length, ya = a.items.length - nuevos;
    var muestra = a.items.slice(0, 3).map(function (it) { return h('li', {}, h('div', { class: 'tx' }, h('b', { text: it.nombre || (S.cat[it.codigo] && S.cat[it.codigo].nombre) || it.codigo }), h('small', { text: it.codigo + (it.precio ? ' · ' + plata(it.precio) : '') + (it.costo ? ' · costo ' + plata(it.costo) : '') + (it.existencia != null ? ' · cantidad ' + fmt(it.existencia) : '') }))); });
    var info = h('p', { class: 'mut', id: 'prog-cat', text: a.soloDatos ? fmt(a.items.length) + ' productos de tu inventario se van a actualizar.' + (sinProducto ? ' ' + fmt(sinProducto) + ' códigos del archivo no están en tu inventario y se dejan.' : '') : fmt(a.items.length) + ' productos: ' + fmt(nuevos) + ' nuevos y ' + fmt(ya) + ' que ya existen.' + (a.repetidas ? ' (' + fmt(a.repetidas) + ' repetidos en el archivo)' : '') + (a.descartadas ? ' (' + fmt(a.descartadas) + ' filas sin código o sin nombre, ignoradas)' : '') + (recortados ? ' Es una demo: solo se cargan ' + DEMO_MAX + ' productos, los primeros del archivo.' : '') });
    var go = h('button', { class: 'btn btn-p', type: 'button', text: (a.soloDatos ? 'Actualizar ' : 'Cargar ') + fmt(a.items.length) + ' productos', onclick: async function () {
      go.disabled = true; cancelar.disabled = true;
      try {
        var existentes = S.cat;
        await N.guardarProductos(S.empresa.id, a.items, existentes, function (n) { $('prog-cat').textContent = 'Guardando… ' + fmt(n) + ' de ' + fmt(a.items.length); });
        S.cargandoCat = false; await cargarCatalogo();
        var pares = a.items.filter(function (it) { return it.barras && S.cat[it.codigo] && !S.cat[it.barras]; }).map(function (it) { return { codigo: it.barras, producto_id: S.cat[it.codigo].id }; });
        if (pares.length) { await N.guardarAlternos(S.empresa.id, pares); S.cargandoCat = false; await cargarCatalogo(); }
        aviso(a.soloDatos ? 'Listo. Actualicé ' + fmt(a.items.length) + ' productos.' : 'Inventario cargado: ' + fmt(S.nCat) + ' productos.'); pintarEquipo();
      } catch (e) { $('prog-cat').textContent = 'No se pudo guardar: ' + msgError(e); go.disabled = false; cancelar.disabled = false; }
    } });
    var guardara = (a.columnas || []).filter(function (c) { return elegidas.indexOf(c.i) >= 0; }).map(function (c) { return c.titulo; });
    var resumen = h('p', { class: 'mut', id: 'cols-leidas', style: 'margin:0 0 8px' },
      'Leí así: código «' + nombreCol('codigo') + '»' + (a.cols.nombre != null ? ', nombre «' + nombreCol('nombre') + '»' : '') + (a.cols.precio != null ? ', precio «' + nombreCol('precio') + '»' : '') + (a.cols.barras != null ? ', barras «' + nombreCol('barras') + '»' : '') + '.' +
      (guardara.length ? ' También guardaré: ' + guardara.slice(0, 6).join(', ') + (guardara.length > 6 ? ' y ' + (guardara.length - 6) + ' más' : '') + '.' : ' No guardaré otras columnas.') +
      (a.items.some(function (it) { return it.costo != null || it.existencia != null; }) ? ' El costo y la cantidad solo los ves tú.' : ''));
    var cambiar = h('button', { class: 'btn btn-s btn-c', type: 'button', id: 'b-cols', text: 'Cambiar columnas', onclick: function () { pintarImportar(filas, mapa, true); } });
    caja.append.apply(caja, [info, resumen, abierto ? columnas : cambiar, abierto ? otrasUI : null, h('ul', { class: 'lista' }, muestra), go, cancelar].filter(Boolean));
    prev.replaceChildren(caja);
  }
  /* El enlace lleva el código, así la persona entra con un solo toque */
  function enlaceCon(cod) { return location.origin + location.pathname + '?c=' + encodeURIComponent(cod); }
  function mensajeWhats(cod, nombre) { return 'Hola' + (nombre ? ' ' + nombre : '') + ', entra a Ordena para contar: ' + enlaceCon(cod) + '\nTu código es ' + cod; }
  function copiarCodigo(cod) {
    var ok = function () { aviso('Código copiado.'); }, no = function () { aviso('Copia el código a mano.'); };
    try { navigator.clipboard.writeText(cod).then(ok, no); } catch (e) { no(); }
  }
  function compartirEnlace(cod, nombre) {
    var url = 'https://wa.me/?text=' + encodeURIComponent(mensajeWhats(cod, nombre));
    return h('a', { class: 'btn btn-p crece', target: '_blank', rel: 'noopener', href: url, text: 'Compartir enlace' });
  }
  function resumenPersonas() {
    var el = h('p', { class: 'cuentan', id: 'cuentan-hoy' });
    var cods = (S.jornadas || []).length;
    var texto = function (n) {
      var base = n === 0 ? 'Nadie ha contado todavía hoy' : n === 1 ? '1 persona contando hoy' : n + ' personas contando hoy';
      return base + (cods ? ' · ' + cods + (cods === 1 ? ' código creado' : ' códigos creados') : '');
    };
    el.textContent = S.conteo ? 'Calculando…' : (cods ? cods + (cods === 1 ? ' código creado' : ' códigos creados') + '. Al iniciar el conteo verás cuántas personas cuentan.' : 'Aún no hay personas. Crea un código por cada una.');
    if (S.conteo) {
      var d = new Date(); d.setHours(0, 0, 0, 0);
      N.personasContando(S.conteo.id, d.toISOString()).then(function (n) { var x = $('cuentan-hoy'); if (x) x.textContent = texto(n); }).catch(function () { var x = $('cuentan-hoy'); if (x) x.textContent = cods + (cods === 1 ? ' código creado' : ' códigos creados'); });
    }
    return el;
  }
  function tarjetaJornadas() {
    var nom = h('input', { type: 'text', maxlength: '60', placeholder: 'Nombre de la persona', 'aria-label': 'Nombre de la persona' });
    var nuevo = S.ultimoCodigo ? h('div', { class: 'card', style: 'background:var(--soft)' },
      h('p', { class: 'mut', style: 'margin:0 0 6px' }, 'Código para ', h('b', { text: S.ultimoCodigo.nombre })),
      h('div', { class: 'codigo-grande', id: 'cod-nuevo', text: S.ultimoCodigo.codigo }),
      h('div', { class: 'fila', style: 'margin-top:10px' },
        h('button', { class: 'btn btn-s', type: 'button', text: 'Copiar código', onclick: function () { copiarCodigo(S.ultimoCodigo.codigo); } }),
        compartirEnlace(S.ultimoCodigo.codigo, S.ultimoCodigo.nombre))) : null;
    var lista = h('ul', { class: 'lista' }, (S.jornadas || []).map(function (j) {
      return h('li', { class: 'persona' }, h('div', { class: 'tx' }, h('b', { text: j.nombre_persona }), h('small', { text: j.codigo })),
        h('div', { class: 'acc' },
          h('button', { class: 'btn btn-s btn-c', type: 'button', text: 'Copiar', 'aria-label': 'Copiar código de ' + j.nombre_persona, onclick: function () { copiarCodigo(j.codigo); } }),
          h('a', { class: 'btn btn-s btn-c', target: '_blank', rel: 'noopener', href: 'https://wa.me/?text=' + encodeURIComponent(mensajeWhats(j.codigo, j.nombre_persona)), 'aria-label': 'Compartir enlace con ' + j.nombre_persona, text: 'Compartir' }),
          h('button', { class: 'btn btn-d btn-c', type: 'button', text: 'Quitar', 'aria-label': 'Quitar a ' + j.nombre_persona, onclick: async function () { if (!(await confirmar({ titulo: '¿Quitar el código de ' + j.nombre_persona + '?', texto: 'Ya no podrá entrar con él.', si: 'Quitar', peligro: true }))) return; try { await N.cerrarJornada(j.id); pintarEquipo(); } catch (e) { aviso(msgError(e)); } } })));
    }));
    return h('div', { class: 'card' }, h('h3', { class: 'ic ic-equipo', text: 'Personas que van a contar' }), h('p', { class: 'mut', text: 'Crea un código por cada persona que va a contar.' }),
      nom, h('button', { class: 'btn btn-p', text: 'Crear código', onclick: async function () {
        if (!nom.value.trim()) { aviso('Escribe el nombre de la persona.'); return; }
        try { var c = await N.crearJornada(S.empresa.id, S.sede.id, nom.value.trim(), 720); S.ultimoCodigo = { codigo: c, nombre: nom.value.trim() }; pintarEquipo(); } catch (e) { aviso(msgError(e)); }
      } }), nuevo, (S.jornadas || []).length ? h('h3', { text: 'Códigos creados', style: 'margin-top:6px' }) : null, (S.jornadas || []).length ? lista : null, resumenPersonas());
  }
  function tarjetaZonas() {
    var nom = h('input', { type: 'text', maxlength: '60', placeholder: 'Ej: Vitrina 1, Bodega, Mostrador', 'aria-label': 'Nueva zona' });
    return h('div', { class: 'card' }, h('h3', { class: 'ic ic-zona', text: 'Zonas de la tienda' }), h('p', { class: 'mut', text: 'Así sabes dónde se contó cada cosa.' }),
      S.zonas.length ? h('ul', { class: 'lista' }, S.zonas.map(function (z) {
        return h('li', {}, h('div', { class: 'tx' }, h('b', { text: z.nombre })),
          h('button', { class: 'x', 'aria-label': 'Borrar zona', text: '✕', onclick: async function () { if (!(await confirmar({ titulo: '¿Borrar la zona "' + z.nombre + '"?', texto: 'Las lecturas ya hechas se conservan.', si: 'Borrar', peligro: true }))) return; try { await N.borrarZona(z.id); pintarEquipo(); } catch (e) { aviso(msgError(e)); } } }));
      })) : null,
      h('div', { class: 'fila' }, h('div', { class: 'crece' }, nom), h('button', { class: 'btn btn-s', text: 'Agregar', onclick: async function () {
        if (!nom.value.trim()) return; try { await N.crearZona(S.empresa.id, S.sede.id, nom.value.trim()); pintarEquipo(); } catch (e) { aviso(/duplicate|unique|23505/i.test(e.message || '') ? 'Esa zona ya existe.' : msgError(e)); }
      } })));
  }
  function tarjetaEtiquetas() {
    var def = Number(S.siguiente) >= 1000;
    var n = h('input', { type: 'number', inputmode: 'numeric', min: '1000', placeholder: 'Ej: 12350156', 'aria-label': 'Número desde el que empiezan los códigos nuevos' });
    return h('div', { class: 'card' }, h('h3', { class: 'ic ic-etiqueta', text: 'Numeración de etiquetas' }),
      h('p', { class: 'mut', text: 'Los productos que no traen código reciben uno nuevo de Ordena. Escribe desde qué número quieres generar los códigos.' }),
      def ? h('p', { class: 'mut', style: 'font-weight:700', text: 'El próximo código nuevo será el ' + S.siguiente + '.' }) : h('p', { class: 'aviso', text: 'Aún no lo has definido. Escribe el número desde el que quieres empezar.' }),
      h('div', { class: 'fila' }, h('div', { class: 'crece' }, n), h('button', { class: 'btn btn-s', text: def ? 'Cambiar' : 'Guardar', onclick: async function () {
        var v = Math.floor(Number(n.value)); if (!v || v < 1000) { aviso('Escribe un número de 4 cifras o más, por ejemplo 12350156.'); return; }
        if (def && v < S.siguiente && !(await confirmar({ titulo: '¿Bajar el número?', texto: 'Vas a bajar el número de ' + S.siguiente + ' a ' + v + '. Puede repetir códigos que ya existen.', si: 'Sí, bajarlo', peligro: true }))) return;
        try { await N.configurarConsecutivo(S.empresa.id, v); pintarEquipo(); aviso('Guardado.'); } catch (e) { aviso(msgError(e)); }
      } })));
  }

  /* ---------- TOTALES en vivo ---------- */
  async function cargarTotales() {
    if (!S.conteo) { try { S.conteo = await N.conteoAbierto(S.sede.id); } catch (e) { } }
    var cn = S.conteo;
    if (!cn) { try { cn = S.ultimoCerrado || (S.ultimoCerrado = await N.ultimoCerrado(S.sede.id)); } catch (e) { } }
    S.totConteo = cn || null;
    if (!cn) { S.tot = []; pintarListaTot(); return; }
    try { S.tot = await N.totales(cn.id); S.totError = null; } catch (e) { S.totError = msgError(e); }
    pintarListaTot();
    if (S.balAbierto && !(S.bal && S.bal.cargando)) cargarBalance();
  }
  /* ---------- BALANCE: lo que subiste (inventario) contra lo que contaste ---------- */
  async function cargarBalance() {
    var cn = S.totConteo; if (!cn) return;
    S.bal = { cargando: true }; pintarListaTot();
    try { S.bal = { datos: await N.balance(cn.id, 50) }; } catch (e) { S.bal = { error: msgError(e) }; }
    pintarListaTot();
  }
  function alternarBalance() {
    S.balAbierto = !S.balAbierto; S.balLista = null;
    if (S.balAbierto) cargarBalance(); else pintarListaTot();
  }
  function panelBalance() {
    var b = S.bal, d = b && b.datos;
    if (!b || b.cargando) return h('div', { class: 'card bal', id: 'panel-balance' }, h('p', { class: 'mut', text: 'Calculando el balance…' }));
    if (b.error) return h('div', { class: 'card bal', id: 'panel-balance' }, h('div', { class: 'aviso mal', text: b.error }));
    var n = function (k) { return Number(d[k] || 0); };
    var conInv = n('con_existencia') > 0;
    var base = n('igual') + n('menos') + n('mas') + n('sin_contar');
    var pct = base ? Math.round(n('igual') * 100 / base) : null;
    var NOMBRES = { menos: 'Contaste menos de lo que dice tu inventario', mas: 'Contaste más de lo que dice tu inventario', sin_contar: 'Tienen cantidad en tu inventario y no las contaste',
      fuera: 'Las contaste, pero no están en tu inventario', sin_nombre: 'Contadas sin nombre', sin_precio: 'Contadas sin precio', sin_costo: 'Contadas sin costo', sin_foto: 'Contadas sin foto' };
    var tile = function (k, etiqueta, mostrarSiempre) {
      var v = n(k); if (!v && !mostrarSiempre) return null;
      var on = S.balLista === k;
      return h('button', { type: 'button', class: 'bal-c' + (on ? ' on' : '') + (v ? '' : ' cero'), 'data-k': k, 'aria-pressed': on ? 'true' : 'false',
        onclick: function () { if (!v) return; S.balLista = on ? null : k; pintarListaTot(); } }, h('b', { text: fmt(v) }), h('span', { text: etiqueta }));
    };
    var lista = null;
    if (S.balLista && d.listas && d.listas[S.balLista]) {
      var filas = d.listas[S.balLista], total = n(S.balLista);
      lista = h('div', { class: 'bal-lista', id: 'bal-lista' }, h('p', { class: 'mut', style: 'margin:8px 0 6px;font-weight:700', text: NOMBRES[S.balLista] + ':' }),
        h('ul', { class: 'lista' }, filas.map(function (f) {
          return h('li', {}, h('div', { class: 'tx' }, h('b', { text: f.nombre || 'Sin nombre' }),
            h('small', { text: f.codigo + (f.existencia != null ? ' · inventario ' + fmt(f.existencia) : '') })), h('span', { class: 'q', text: fmt(f.contado) }));
        })),
        total > filas.length ? h('p', { class: 'mut', text: 'Muestro las primeras ' + fmt(filas.length) + ' de ' + fmt(total) + '. En el Excel del balance salen todas.' }) : null);
    }
    var hdr = h('div', { class: 'bal-t' }, h('h3', { text: 'Balance' }),
      h('p', { class: 'mut', style: 'margin:0', text: 'Cruza lo que subiste en «Subir mi inventario» con lo que contaste. ' + fmt(n('contadas')) + (n('contadas') === 1 ? ' referencia contada' : ' referencias contadas') + ' · ' + fmt(n('unidades')) + (n('unidades') === 1 ? ' unidad.' : ' unidades.') }));
    var comparar = conInv ? [
      h('div', { class: 'bal-grande' }, h('b', { text: pct == null ? '—' : pct + ' %' }), h('span', { text: 'de tus referencias coinciden' })),
      h('div', { class: 'bal-g' }, h('div', { class: 'bal-c fijo' }, h('b', { text: fmt(n('igual')) }), h('span', { text: 'Coinciden' })), tile('menos', 'Contaste menos', true), tile('mas', 'Contaste más', true), tile('sin_contar', 'Sin contar', true)),
      h('p', { class: 'mut', style: 'margin:10px 0 0', text: 'Diferencia total: ' + fmt(n('diferencia')) + (n('diferencia') === 1 ? ' unidad' : ' unidades') + (n('existencia_total') ? ' (' + Math.round(n('diferencia') * 100 / n('existencia_total')) + ' % de lo que dice tu inventario).' : '.') }),
      n('negativas') ? h('p', { class: 'mut', style: 'margin:6px 0 0', text: fmt(n('negativas')) + (n('negativas') === 1 ? ' producto trae' : ' productos traen') + ' cantidad negativa en tu inventario.' }) : null
    ] : [h('div', { class: 'aviso', text: 'Tu inventario no trae cantidades, así que no hay con qué comparar. Súbelo de nuevo con una columna «Cantidad».' })];
    var datos = h('div', { class: 'bal-g' }, tile('sin_nombre', 'Sin nombre', true), tile('sin_precio', 'Sin precio', true), tile('sin_costo', 'Sin costo', true), tile('sin_foto', 'Sin foto', true));
    return h('div', { class: 'card bal', id: 'panel-balance' }, [hdr].concat(comparar, [
      h('p', { class: 'mut', style: 'margin:14px 0 6px;font-weight:700', text: 'Datos que faltan, de lo que contaste:' }), datos,
      n('fuera') ? h('div', { class: 'bal-g', style: 'margin-top:8px' }, tile('fuera', 'No están en tu inventario', true)) : null,
      lista,
      h('button', { class: 'btn btn-s btn-c', id: 'b-excel-balance', type: 'button', style: 'margin-top:12px', text: 'Descargar Excel del balance', onclick: descargarBalance })
    ].filter(Boolean)));
  }
  async function descargarBalance() {
    var cn = S.totConteo; if (!cn || !window.fflate) { aviso('No se pudo preparar el Excel. Recarga la app.'); return; }
    var btn = $('b-excel-balance'); if (btn) btn.disabled = true;
    try {
      var f = await N.balanceFilas(cn.id);
      f = f.filter(function (x) { return x.visto || (x.existencia != null && Number(x.existencia) !== 0); });
      var num = function (v) { return v == null ? '' : Number(v); };
      var estado = function (x) {
        if (!x.en_catalogo) return 'No está en tu inventario';
        if (x.existencia == null) return 'Sin cantidad en tu inventario';
        if (!x.visto) return Number(x.existencia) > 0 ? 'Sin contar' : 'Cantidad negativa en tu inventario';
        var c = Number(x.contado), e = Number(x.existencia);
        return c === e ? 'Coincide' : c < e ? 'Contaste menos' : 'Contaste más';
      };
      var filas = [['Código', 'Producto', 'Precio', 'Costo', 'Cantidad en tu inventario', 'Contado', 'Diferencia', 'Estado']].concat(f.map(function (x) {
        return [String(x.codigo), x.nombre || '', num(x.precio), num(x.costo), num(x.existencia), Number(x.contado), x.existencia == null ? '' : Number(x.contado) - Number(x.existencia), estado(x)];
      }));
      var bin = armarXlsx(filas, [18, 44, 12, 12, 24, 12, 12, 30], 'Balance');
      var a = h('a', { href: URL.createObjectURL(new Blob([bin], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), download: 'balance-' + cn.nombre.replace(/[^\w\-]+/g, '-') + '.xlsx' });
      document.body.append(a); a.click(); a.remove();
      aviso('Excel del balance descargado. Búscalo en tus descargas.');
    } catch (e) { aviso(msgError(e)); }
    if (btn) btn.disabled = false;
  }
  function pintarTotales() {
    var p = $('p-totales'); if (!p) return;
    p.replaceChildren(h('div', { id: 'tot-cuerpo' }, h('p', { class: 'mut', text: 'Cargando…' })));
    cargarTotales();
  }
  function pintarListaTot() {
    var c = $('tot-cuerpo'); if (!c) return;
    var cn = S.totConteo;
    if (!cn) { c.replaceChildren(h('div', { class: 'aviso', text: 'Todavía no hay un conteo. Inicia uno en 1 · Preparar conteo.' })); return; }
    var t = S.tot || [], u = 0, prod = 0, sinFicha = 0;
    t.forEach(function (r) { u += r.cantidad; if (r.cantidad !== 0) prod++; var pf = buscar(r.codigo); if (!pf || !pf.nombre) sinFicha++; });
    var info = S.totInfo === 'sin' ? 'sin' : null;
    var q = ($('tot-q') && $('tot-q').value || '').trim().toLowerCase();
    var filas = t.filter(function (r) {
      var p = buscar(r.codigo);
      if (info === 'sin' && p && p.nombre) return false;
      return !q || r.codigo.toLowerCase().indexOf(q) >= 0 || (p && p.nombre.toLowerCase().indexOf(q) >= 0);
    }).sort(function (a, b) { return new Date(b.ultima) - new Date(a.ultima); });
    var enfoque = document.activeElement && document.activeElement.id === 'tot-q';
    var busca = $('tot-q') || h('input', { type: 'search', id: 'tot-q', placeholder: 'Buscar producto', 'aria-label': 'Buscar', oninput: pintarListaTot });
    function tarjetaSinNombre() {
      return h('button', { type: 'button', class: 'stat tocable' + (info === 'sin' ? ' on' : ''), id: 'stat-sin', 'aria-pressed': info === 'sin' ? 'true' : 'false', 'aria-controls': 'info-tot',
        onclick: function () { S.totInfo = info === 'sin' ? null : 'sin'; S.totEditar = null; pintarListaTot(); } },
        h('i', { class: 'ico ico-av', 'aria-hidden': 'true' }), h('b', { text: fmt(sinFicha) }), h('span', { text: 'sin nombre' }));
    }
    function tarjetaRefs() {
      return h('div', { class: 'stat', id: 'stat-refs' }, h('i', { class: 'ico ico-oro', 'aria-hidden': 'true' }), h('b', { text: fmt(prod) }), h('span', { text: prod === 1 ? 'referencia contada' : 'referencias contadas' }));
    }
    function panel() {
      if (!info) return null;
      var que, hacer;
      if (sinFicha) {
        que = sinFicha === 1 ? 'Es 1 referencia que ya contaste, pero todavía no tiene nombre. Solo se ve su código.' : 'Son ' + fmt(sinFicha) + ' referencias que ya contaste, pero todavía no tienen nombre. Solo se ve su código.';
        hacer = sinFicha === 1 ? 'Tócala en la lista de abajo, escríbele el nombre y pulsa Guardar.' : 'Toca cada una en la lista de abajo, escríbele el nombre y pulsa Guardar.';
      } else {
        que = 'Todas las referencias que has contado ya tienen nombre.'; hacer = 'No tienes que hacer nada.';
      }
      return h('div', { class: 'info-t', id: 'info-tot' }, h('p', {}, h('b', { text: 'Qué es: ' }), que), h('p', {}, h('b', { text: 'Qué hacer: ' }), hacer));
    }
    var admin = !!(S.ctx && S.ctx.rol === 'admin');
    function montoTxt(v) {
      var t = String(v == null ? '' : v).replace(/[\s$]/g, '').replace(/[.,](?=\d{3}(\D|$))/g, '');
      if (t === '') return null;
      return /^\d{1,12}$/.test(t) ? Number(t) : false;
    }
    function guardarProducto(r, p) {
      var e = S.totEdit; if (!e) return;
      var nombre = (e.nombre || '').trim();
      if (!nombre) { aviso('Escribe el nombre.'); var c0 = $('ed-nombre'); if (c0) c0.focus(); return; }
      var precio = admin ? montoTxt(e.precio) : null, costo = admin ? montoTxt(e.costo) : null;
      if (precio === false || costo === false) { aviso('En el precio y el costo escribe solo números.'); return; }
      var btn = $('b-guardar-prod'); if (btn) btn.disabled = true;
      var cambiaPrecio = admin && precio !== (p && p.precio != null ? Number(p.precio) : null);
      var cambiaCosto = admin && e.cargado && !e.sinCosto && costo !== e.costoOrig;
      N.editarProducto(S.empresa.id, r.codigo, nombre, cambiaPrecio ? precio : undefined, p && p.id).then(function (fila) {
        var viejo = S.catId[fila.id] || S.cat[fila.codigo];
        if (viejo) { viejo.nombre = fila.nombre; if (cambiaPrecio) viejo.precio = precio; } else { S.cat[fila.codigo] = fila; S.catId[fila.id] = fila; S.nCat++; }
        return cambiaCosto ? N.guardarAdmin(S.empresa.id, fila.codigo, { costo: costo }) : null;
      }).then(function () {
        S.totEditar = null; S.totEdit = null; S.totFoco = null; aviso('Listo. Producto guardado.'); pintarListaTot();
        if (S.balAbierto) cargarBalance();
      }).catch(function (er) { if (btn) btn.disabled = false; aviso(msgError(er)); });
    }
    function campoEd(etiqueta, id, valor, alCambiar, opc) {
      opc = opc || {};
      var inp = h('input', { type: 'text', id: id, autocomplete: 'off', 'aria-label': etiqueta, placeholder: opc.ph || '', value: valor || '', inputmode: opc.num ? 'numeric' : 'text',
        oninput: function (ev) { alCambiar(ev.target.value); }, onfocus: function () { S.totFoco = id; } });
      if (opc.off) inp.disabled = true;
      return h('label', { class: 'ed-campo' }, h('span', { text: etiqueta }), inp);
    }
    function abrirEditor(r, p) {
      S.totEditar = r.codigo; S.totFoco = 'ed-nombre'; S.totScroll = true;
      S.totEdit = { codigo: r.codigo, nombre: p ? p.nombre : '', precio: p && p.precio != null ? String(p.precio) : '', costo: '', costoOrig: null, cargado: !p || !admin, sinCosto: false, existencia: null };
      pintarListaTot();
      if (p && admin) N.datosAdmin(p.id).then(function (d) {
        var e = S.totEdit; if (!e || e.codigo !== r.codigo) return;
        e.cargado = true;
        if (d === false) e.sinCosto = true;
        else if (d) { e.costoOrig = d.costo != null ? Number(d.costo) : null; e.costo = e.costoOrig != null ? String(e.costoOrig) : ''; e.existencia = d.existencia != null ? Number(d.existencia) : null; }
        pintarListaTot();
      });
    }
    function filaTotal(r) {
      var p = buscar(r.codigo), sin = !(p && p.nombre);
      if (S.totEditar === r.codigo && S.totEdit) {
        var e = S.totEdit;
        return h('li', { class: 'editando' }, h('div', { class: 'tx' }, h('b', { text: sin ? 'Referencia sin nombre' : 'Editar producto' }), h('small', { text: r.codigo }),
            h('em', { text: 'Contado: ' + fmt(r.cantidad) + (e.existencia != null ? ' · En el inventario: ' + fmt(e.existencia) : '') })),
          h('form', { class: 'acc', onsubmit: function (ev) { ev.preventDefault(); guardarProducto(r, p); } },
            campoEd('Nombre', 'ed-nombre', e.nombre, function (v) { e.nombre = v; }, { ph: 'Escribe el nombre' }),
            admin ? campoEd('Precio de venta', 'ed-precio', e.precio, function (v) { e.precio = v; }, { num: true, ph: 'Ej. 12000' }) : null,
            admin && !e.sinCosto ? campoEd('Costo (solo lo ves tú)', 'ed-costo', e.costo, function (v) { e.costo = v; }, { num: true, ph: e.cargado ? 'Ej. 7000' : 'Cargando…', off: !e.cargado }) : null,
            h('button', { class: 'btn btn-p btn-c', id: 'b-guardar-prod', type: 'submit', text: 'Guardar' }),
            h('button', { class: 'btn btn-s btn-c', type: 'button', text: 'Cancelar', onclick: function () { S.totEditar = null; S.totEdit = null; pintarListaTot(); } })));
      }
      var puede = admin || sin, abrir = function () { abrirEditor(r, p); };
      var attrs = puede ? { class: sin ? 'sin' : 'toca', role: 'button', tabindex: '0', 'aria-label': (sin ? 'Ponerle nombre al producto ' : 'Editar el producto ') + r.codigo, onclick: abrir, onkeydown: function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abrir(); } } } : {};
      return h('li', attrs,
        h('div', { class: 'tx' }, h('b', { text: sin ? 'Referencia sin nombre' : p.nombre }), h('small', { text: r.codigo + (p && p.precio ? ' · ' + plata(p.precio) : '') }), sin ? h('em', { text: 'Toca para ponerle nombre' }) : null),
        h('span', { class: 'q', text: fmt(r.cantidad) }));
    }
    var yAntes = window.scrollY;
    c.replaceChildren.apply(c, [
      S.totError ? h('div', { class: 'aviso mal', text: S.totError }) : null,
      h('div', { class: 'card hero-t' }, h('h3', { text: cn.nombre }), h('div', { class: 'big', text: fmt(u) }), h('p', { class: 'mut', text: (u === 1 ? 'producto contado' : 'productos contados') + (cn.estado === 'cerrado' ? ' · conteo cerrado' : cn.estado === 'pausado' ? ' · conteo en pausa' : '') }),
        h('div', { class: 'stats' }, tarjetaRefs(), tarjetaSinNombre()),
        panel()),
      h('div', { style: 'margin-bottom:10px' }, busca),
      h('div', { class: 'fila', style: 'margin-bottom:12px' },
        h('button', { class: 'btn btn-s crece', text: 'Actualizar', onclick: cargarTotales }), h('button', { class: 'btn btn-s crece', id: 'b-excel', text: 'Descargar Excel', onclick: descargarExcel })),
      admin ? h('div', { style: 'margin-bottom:12px' }, h('button', { class: 'btn btn-p btn-c', id: 'b-balance', type: 'button', text: S.balAbierto ? 'Ocultar balance' : 'Balance', onclick: alternarBalance })) : null,
      admin && S.balAbierto ? panelBalance() : null,
      admin && !S.balAbierto && t.length ? h('p', { class: 'mut', style: 'margin:0 0 8px', text: 'Toca un producto para cambiar su nombre, precio o costo.' }) : null,
      info === 'sin' && sinFicha ? h('p', { class: 'mut', style: 'margin:0 0 8px', text: 'Mostrando solo las referencias sin nombre.' }) : null,
      h('ul', { class: 'lista' }, filas.slice(0, 150).map(filaTotal)),
      filas.length > 150 ? h('p', { class: 'mut', text: 'Mostrando 150 de ' + fmt(filas.length) + '. Usa la búsqueda.' }) : null,
      !t.length ? h('p', { class: 'mut', text: 'Todavía no se ha contado nada.' }) : null
    ].filter(Boolean));
    if (S.totEditar) {
      var cn2 = $(S.totFoco || 'ed-nombre');
      if (cn2) { if (S.totScroll) cn2.focus(); else cn2.focus({ preventScroll: true }); try { cn2.setSelectionRange(cn2.value.length, cn2.value.length); } catch (e) { } if (S.totScroll) { S.totScroll = false; try { cn2.scrollIntoView({ block: 'center' }); } catch (e) { } } }
    }
    if (!S.totScroll && !S.totEditar) { try { window.scrollTo(0, yAntes); } catch (e) { } }
    if (enfoque) { var b = $('tot-q'); b.focus({ preventScroll: true }); try { b.setSelectionRange(b.value.length, b.value.length); } catch (e) { } }
  }
  /* Excel de verdad (.xlsx): se arma aquí mismo, sin servidor. El código va como texto para no perder ceros. */
  function xml(v) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function colLetra(n) { return String.fromCharCode(65 + n); }
  function armarXlsx(filas, anchos, hojaNombre) {
    var f = window.fflate, u8 = f.strToU8;
    var hoja = filas.map(function (fila, r) {
      return '<row r="' + (r + 1) + '">' + fila.map(function (v, c) {
        var ref = colLetra(c) + (r + 1), estilo = r === 0 ? ' s="1"' : '';
        if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + estilo + '><v>' + v + '</v></c>';
        return '<c r="' + ref + '"' + estilo + ' t="inlineStr"><is><t xml:space="preserve">' + xml(v) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    var cols = '<cols>' + anchos.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>';
    var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    return f.zipSync({
      '[Content_Types].xml': u8(X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
      '_rels/.rels': u8(X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
      'xl/workbook.xml': u8(X + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + xml(hojaNombre || 'Conteo') + '" sheetId="1" r:id="rId1"/></sheets></workbook>'),
      'xl/_rels/workbook.xml.rels': u8(X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
      'xl/styles.xml': u8(X + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'),
      'xl/worksheets/sheet1.xml': u8(X + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + cols + '<sheetData>' + hoja + '</sheetData></worksheet>')
    });
  }
  async function descargarExcel() {
    if (!window.fflate) { aviso('No se pudo preparar el Excel. Recarga la app.'); return; }
    var datos = (S.tot || []).slice().sort(function (a, b) { return a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0; });
    /* los datos de cada producto (referencia, marca, columnas propias del cliente…) salen en el Excel si los tiene; si no hay red, sale lo básico */
    var det = {};
    try { (await N.productosDetalle(S.empresa.id)).forEach(function (p) { det[p.codigo] = p; }); } catch (e) { det = {}; }
    var fijas = [['referencia', 'Referencia'], ['marca', 'Marca'], ['categoria', 'Categoría'], ['talla', 'Talla'], ['color', 'Color']].filter(function (c) {
      return datos.some(function (r) { var d = det[r.codigo]; return d && d[c[0]]; });
    });
    var claves = [];
    datos.forEach(function (r) { var d = det[r.codigo]; if (d && d.extras) Object.keys(d.extras).forEach(function (k) { if (claves.indexOf(k) < 0) claves.push(k); }); });
    /* precio y cantidad del inventario (esta última solo para el administrador). El costo no sale aquí: está en el Excel del balance. */
    var adm = {};
    if (S.ctx && S.ctx.rol === 'admin') { try { (await N.datosAdminTodos(S.empresa.id)).forEach(function (a) { var pp = S.catId[a.producto_id]; if (pp) adm[pp.codigo] = a; }); } catch (e) { adm = {}; } }
    var conPrecio = datos.some(function (r) { var pp = buscar(r.codigo); return pp && pp.precio; });
    var conInv = datos.some(function (r) { return adm[r.codigo] && adm[r.codigo].existencia != null; });
    var cab = ['Código', 'Producto'].concat(conPrecio ? ['Precio'] : [], fijas.map(function (c) { return c[1]; }), claves, [conInv ? 'Contado' : 'Cantidad'], conInv ? ['Cantidad en tu inventario', 'Diferencia'] : []);
    var filas = [cab].concat(datos.map(function (r) {
      var p = buscar(r.codigo), d = det[r.codigo] || {}, ex = d.extras || {}, ad = adm[r.codigo] || {};
      var inv = ad.existencia == null ? '' : Number(ad.existencia);
      return [String(r.codigo), p ? (p.nombre || '') : ''].concat(conPrecio ? [p && p.precio != null ? Number(p.precio) : ''] : [],
        fijas.map(function (c) { return d[c[0]] || ''; }), claves.map(function (k) { return ex[k] == null ? '' : String(ex[k]); }), [Number(r.cantidad)],
        conInv ? [inv, inv === '' ? '' : Number(r.cantidad) - inv] : []);
    }));
    var bin = armarXlsx(filas, [18, 44].concat(conPrecio ? [12] : [], fijas.map(function () { return 16; }), claves.map(function () { return 18; }), [12], conInv ? [24, 12] : []));
    var nombre = 'conteo-' + (S.totConteo ? S.totConteo.nombre.replace(/[^\w\-]+/g, '-') : 'ordena') + '.xlsx';
    var a = h('a', { href: URL.createObjectURL(new Blob([bin], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), download: nombre });
    document.body.append(a); a.click(); a.remove();
    aviso('Excel descargado. Búscalo en tus descargas.');
  }

  /* ---------- arranque general ---------- */
  document.addEventListener('visibilitychange', function () { if (document.hidden) { guardarPendiente(); L.detener(); } else if (S.ctx && S.tab === 'contar' && S.camaraQuerida && !L.activo() && $('cuerpo-contar') && !$('cuerpo-contar').hidden) activarCamara(); });
  $('tab-contar').addEventListener('click', function () { irTab('contar'); });
  $('tab-equipo').addEventListener('click', function () { irTab('equipo'); });
  $('tab-totales').addEventListener('click', function () { irTab('totales'); });
  $('btn-salir').addEventListener('click', pedirSalir);
  $('version').textContent = 'v' + VERSION;
  window.OrdenaApp = { S: S, arrancar: arrancar };
  arrancar();

  /* Tarjeta para instalar el icono en el celular (Android / Chrome) */
  (function () {
    var evento = null, tarjeta = null;
    function leer() { try { return Number(localStorage.getItem('ordena-instalar') || 0); } catch (e) { return 0; } }
    function guardar() { try { localStorage.setItem('ordena-instalar', String(Date.now())); } catch (e) { } }
    function quitar() { if (tarjeta && tarjeta.parentNode) tarjeta.parentNode.removeChild(tarjeta); tarjeta = null; }
    function instalada() { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; }
    function mostrar() {
      if (!evento || tarjeta || instalada()) return;
      if (Date.now() - leer() < 7 * 24 * 3600 * 1000) return;
      tarjeta = h('div', { class: 'instalar', id: 'card-instalar', role: 'dialog', 'aria-label': 'Instalar Ordena' },
        h('img', { src: 'icono-96.png', alt: '', width: '44', height: '44' }),
        h('p', { text: 'Instala el icono de Ordena en tu celular para entrar más rápido.' }),
        h('div', { class: 'fila' },
          h('button', { class: 'btn btn-s', id: 'b-instalar-no', type: 'button', text: 'Cancelar', onclick: function () { guardar(); quitar(); } }),
          h('button', { class: 'btn btn-p', id: 'b-instalar-si', type: 'button', text: 'Instalar', onclick: function () {
            var e = evento; evento = null; quitar();
            try { e.prompt(); e.userChoice.then(function (r) { if (!r || r.outcome !== 'accepted') guardar(); }); } catch (er) { guardar(); }
          } })));
      document.body.appendChild(tarjeta);
    }
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); evento = e; setTimeout(mostrar, 1500); });
    window.addEventListener('appinstalled', function () { evento = null; quitar(); });
  })();
  if ('serviceWorker' in navigator && !window.__SB_MOCK__ && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(function () { });
  /* Cuando se publica una versión nueva, la página se recarga sola en un momento tranquilo (sin cámara ni foto a medias) */
  if ('serviceWorker' in navigator) {
    var teniaControl = !!navigator.serviceWorker.controller, recargando = false;
    var intentarRecarga = function () {
      if (recargando) return;
      if (S.foto || (L && L.activo && L.activo())) { setTimeout(intentarRecarga, 8000); return; }
      recargando = true; location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (teniaControl) intentarRecarga(); });
  }
})();
