/* =====================================================================
   Inventario de Tornillería — app.js (interfaz)
   Pantallas: Inicio · Productos · Historial · Ajustes
   Flujos guiados en panel inferior: identificarse, sacar / recibir material,
   ver producto, crear o editar producto y personas con acceso.
   Depende de config.js (CONFIG) y api.js (datos y utilidades).
   ===================================================================== */
'use strict';

/* ---------------------------------------------------------------------
   1) ÍCONOS Y TEXTOS
   --------------------------------------------------------------------- */
const svg = (d, w = 1.9) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICO = {
  tornillo: svg('<path d="M8 3h8l2 3-2 3H8L6 6z"/><path d="M10 9v9l2 3 2-3V9"/><path d="M10 12.5l4-1.5M10 15.5l4-1.5"/>', 1.8),
  resorte: svg('<path d="M12 2.5v2"/><path d="M7.5 5.5l9 1.75-9 1.75 9 1.75-9 1.75 9 1.75-9 1.75 9 1.75"/><path d="M12 19.5v2"/>', 1.8),
  puntilla: svg('<path d="M6 3.5h12v2.2H6z"/><path d="M11 5.7h2v12.3l-1 3.5-1-3.5z"/>', 1.8),
  sacar: svg('<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>', 2.2),
  recibir: svg('<path d="M12 5v14M5.5 12.5 12 19l6.5-6.5"/>', 2.2),
  inicio: svg('<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9v11h5v-6h3v6h5V9"/>'),
  productos: svg('<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>'),
  historial: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  ajustes: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  persona: svg('<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c.9-3.9 3.8-6 7.5-6s6.6 2.1 7.5 6"/>'),
  personas: svg('<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20c.8-3.5 3.3-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.7.8 2.7 2.5 3 5.2"/>'),
  buscar: svg('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>', 2),
  chev: svg('<path d="m9 5.5 6.5 6.5L9 18.5"/>', 2.4),
  atras: svg('<path d="M15 5.5 8.5 12l6.5 6.5"/>', 2.4),
  mas: svg('<path d="M12 5v14M5 12h14"/>', 2.2),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 2.4),
  alerta: svg('<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.2v.3"/>', 2),
  equis: svg('<path d="M6 6l12 12M18 6 6 18"/>', 2.2),
  borrar: svg('<path d="M9 5h11v14H9l-6-7z"/><path d="m12.5 9.5 5 5M17.5 9.5l-5 5"/>', 1.8),
  candado: svg('<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>'),
  solicitudes: svg('<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4V2.8h6V4"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4"/>'),
  baseDatos: svg('<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6"/><path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>'),
  carpeta: svg('<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>'),
};

/* Perfiles y lo que puede hacer cada uno */
const ROL = { admin: 'Administrador', operario: 'Almacén', compras: 'Compras', solicitante: 'Solicitudes' };
const ROL_DESC = {
  operario: 'Saca y recibe material, entrega solicitudes',
  compras: 'Recibe material y ve lo que hay que pedir',
  solicitante: 'Pide material al almacén',
  admin: 'Todo, incluidas personas, conexión y copias',
};
const PERMISOS = {
  sacar: ['admin', 'operario'],
  recibir: ['admin', 'operario', 'compras'],
  pedir: ['admin', 'operario', 'solicitante'],
  atender: ['admin', 'operario'],
};
const puede = (accion) => !!S.sesion && PERMISOS[accion].includes(S.sesion.rol);
const ESTADO_SOL = {
  PENDIENTE: { txt: 'Pendiente', clase: 'bajo' },
  ENTREGADA: { txt: 'Entregada', clase: 'ok' },
  RECHAZADA: { txt: 'Rechazada', clase: 'agotado' },
  CANCELADA: { txt: 'Cancelada', clase: 'inactivo' },
};

const CAT = {
  Tornillo: { plural: 'Tornillos', ico: ICO.tornillo, clase: 'c-tor', ejemplo: 'M6 x 20 mm  ·  1/4" x 2"' },
  Resorte: { plural: 'Resortes', ico: ICO.resorte, clase: 'c-res', ejemplo: 'Alambre 2 mm x L50 mm' },
  Puntilla: { plural: 'Puntillas', ico: ICO.puntilla, clase: 'c-pun', ejemplo: '2" Calibre 12' },
};
const UNI = {
  'Unidad': { s: 'unidad', p: 'unidades', f: true, etiqueta: 'Unidades' },
  'Caja x 100': { s: 'caja', p: 'cajas', f: true, etiqueta: 'Cajas de 100' },
  'Kilogramo': { s: 'kilo', p: 'kilos', f: false, etiqueta: 'Kilos' },
};
const ESTADO = {
  ok: { txt: 'Disponible', msg: 'Hay suficiente' },
  bajo: { txt: 'Quedan pocos', msg: 'Quedan pocos · conviene pedir más' },
  agotado: { txt: 'Agotado', msg: 'Agotado · hay que pedir más' },
  inactivo: { txt: 'Desactivado', msg: 'Este producto está desactivado' },
};

const uni = (unidad, n) => { const u = UNI[unidad]; if (!u) return unidad || ''; return Number(n) === 1 ? u.s : u.p; };
const cant = (unidad, n) => `${fmtN(n)} ${uni(unidad, n)}`;
const nombreProd = (p) => `${p.categoria} ${p.calibre_medida}`;
const icoCat = (cat, grande) => `<span class="ico-cat ${CAT[cat]?.clase || ''}${grande ? ' grande' : ''}">${CAT[cat]?.ico || ''}</span>`;
const iniciales = (n) => String(n || '').replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';
const primerNombre = (n) => String(n || '').replace(/\(.*?\)/g, '').trim().split(/\s+/)[0] || '';
const avatar = (n, extra = '') => `<span class="avatar ${extra}">${esc(iniciales(n))}</span>`;
const num = (s) => Number(String(s ?? '').replace(',', '.').trim());
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const fmtLarga = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtHora = new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit' });
const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

function etiquetaDia(iso) {
  const d = new Date(iso), hoy = new Date(), ayer = new Date();
  ayer.setDate(hoy.getDate() - 1);
  if (d.toDateString() === hoy.toDateString()) return 'Hoy';
  if (d.toDateString() === ayer.toDateString()) return 'Ayer';
  return capital(fmtLarga.format(d));
}
function haceCuanto(iso) {
  const seg = (new Date(iso) - Date.now()) / 1000;
  if (seg > -60) return 'ahora';
  if (seg > -3600) return rtf.format(Math.round(seg / 60), 'minute');
  if (seg > -86400) return rtf.format(Math.round(seg / 3600), 'hour');
  return rtf.format(Math.round(seg / 86400), 'day');
}

/* ---------------------------------------------------------------------
   2) ESTADO
   --------------------------------------------------------------------- */
const S = {
  productos: [],
  solicitudes: [],
  sfEstado: 'PENDIENTE',  // filtro de la pestaña Solicitudes
  sol: null,              // panel de solicitud abierto
  copia: null,            // panel de copia de seguridad
  conexion: null,         // panel de conexión
  recientes: [],
  hist: [],
  sesion: null,
  vista: 'inicio',
  pf: { q: '', cat: 'Todos', reponer: false },          // filtros de Productos
  hf: { tipo: '', q: '', id: '', desde: '', hasta: '' }, // filtros de Historial
  hoja: null,       // tipo de panel abierto
  login: null,
  mov: null,
  prod: null,
  op: null,
  pendiente: null,  // acción a continuar después de identificarse
  ultimaOT: '',
  ultimoDestino: '',
  ultimaActividad: Date.now(),
};
let api;
const prodPorId = (id) => S.productos.find((p) => p.id_producto === id);
const esAdmin = () => S.sesion?.rol === 'admin';

/* ---------------------------------------------------------------------
   3) AVISOS Y ERRORES
   --------------------------------------------------------------------- */
let avisoTimer;
function aviso(msg, tipo = '') {
  const a = $('#aviso');
  a.innerHTML = `${tipo === 'ok' ? ICO.check : tipo === 'error' ? ICO.alerta : ''}<span>${esc(msg)}</span>`;
  a.className = `aviso visible ${tipo}`;
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => { a.className = 'aviso'; }, tipo === 'error' ? 4500 : 2600);
}
function manejarError(e, destino) {
  console.error(e);
  if (e.hint === 'SESION_INVALIDA') {
    establecerSesion(null);
    aviso('Tu sesión terminó. Identifícate de nuevo.', 'error');
    abrirLogin();
    return;
  }
  const el = typeof destino === 'string' ? $(destino) : destino;
  if (el) el.textContent = e.message;
  else aviso(e.message || 'Algo salió mal. Intenta de nuevo.', 'error');
}

/* ---------------------------------------------------------------------
   4) PANEL INFERIOR (HOJA)
   --------------------------------------------------------------------- */
const NOTA_PIN_DEMO = 'PIN de prueba: Jefe de Almacén 2580 · Carlos (almacén) 1470 · Laura (compras) 3690 · Pedro (solicitudes) 7410.';
const hojaEl = () => $('#hoja');
function abrirHoja(tipo, html) {
  S.hoja = tipo;
  $('#hoja-cont').innerHTML = html;
  const d = hojaEl();
  if (!d.open) d.showModal();
  const cuerpo = $('.hoja-cuerpo', d);
  if (cuerpo) cuerpo.scrollTop = 0;
}
function cerrarHoja() { const d = hojaEl(); if (d.open) d.close(); }
function navHoja(titulo, { izq = 'Cancelar', izqAccion = 'cerrar-hoja', der = '', derAccion = '' } = {}) {
  const atras = izq === 'Atrás';
  return `<div class="hoja-nav">
    ${izq ? `<button class="nav-btn" type="button" data-accion="${izqAccion}">${atras ? ICO.atras : ''}${esc(izq)}</button>` : '<span></span>'}
    <h2>${esc(titulo)}</h2>
    ${der ? `<button class="nav-btn der" type="button" data-accion="${derAccion}">${esc(der)}</button>` : '<span></span>'}
  </div>`;
}

/* ---------------------------------------------------------------------
   5) SESIÓN CON PIN
   --------------------------------------------------------------------- */
function establecerSesion(s) {
  S.sesion = s;
  guardarSesion(s);
  const b = $('#btn-perfil');
  if (s) {
    b.className = 'btn-perfil con-sesion';
    b.textContent = iniciales(s.nombre);
    b.setAttribute('aria-label', `Tu cuenta: ${s.nombre}`);
  } else {
    b.className = 'btn-perfil';
    b.innerHTML = ICO.persona;
    b.setAttribute('aria-label', 'Identificarme');
  }
  $('#p-nuevo').hidden = !esAdmin();
  pintarBadgeSolicitudes();
  pintarVista();
}

async function abrirLogin(pendiente) {
  if (pendiente) S.pendiente = pendiente;
  S.login = { paso: 'quien', id: null, nombre: '', pin: '', error: '', ok: false, enviando: false };
  abrirHoja('login', `${navHoja('Identifícate')}
    <div class="hoja-cuerpo">
      <h2 class="pregunta">¿Quién eres?</h2>
      <div class="lista" id="login-lista"><div class="cargando">Cargando…</div></div>
      ${MODO_DEMO ? `<p class="nota demo"><b>Modo de prueba.</b> ${NOTA_PIN_DEMO}</p>` : ''}
    </div>`);
  try {
    const ops = await api.listarOperarios();
    const lista = $('#login-lista');
    if (!lista) return;
    lista.innerHTML = ops.length
      ? ops.map((o) => `<button class="fila" type="button" data-accion="login-elegir" data-id="${esc(o.id_operario)}" data-nombre="${esc(o.nombre)}">
          ${avatar(o.nombre)}<span class="fila-txt"><span class="fila-tit">${esc(o.nombre)}</span>${o.rol ? `<span class="fila-sub">${esc(ROL[o.rol] || o.rol)}</span>` : ''}</span>${ICO.chev.replace('<svg', '<svg class="chev"')}</button>`).join('')
      : '<div class="fila-vacia">Todavía no hay personas creadas.<br>El administrador debe crearse primero en Supabase (ver README).</div>';
  } catch (e) {
    const lista = $('#login-lista');
    if (lista) lista.innerHTML = `<div class="fila-vacia">${esc(e.message)}</div>`;
  }
}

function pintarPin() {
  const L = S.login;
  const n = Math.max(4, L.pin.length);
  const puntos = Array.from({ length: n }, (_, i) => `<i class="${i < L.pin.length ? 'lleno' : ''}"></i>`).join('');
  const teclas = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => `<button class="tecla" type="button" data-accion="pin-tecla" data-k="${k}">${k}</button>`).join('');
  abrirHoja('login', `${navHoja('', { izq: 'Atrás', izqAccion: 'login-volver' })}
    <div class="hoja-cuerpo centro">
      ${avatar(L.nombre, 'grande')}
      <h2 class="pin-tit">Hola, ${esc(primerNombre(L.nombre))}</h2>
      <p class="intro" style="margin:0">Escribe tu PIN</p>
      <div class="puntos${L.error ? ' temblar' : ''}" aria-label="${L.pin.length} dígitos escritos">${puntos}</div>
      <p class="error-txt" role="alert">${esc(L.error)}</p>
      <div class="teclado">${teclas}<span></span>
        <button class="tecla" type="button" data-accion="pin-tecla" data-k="0">0</button>
        <button class="tecla tecla-borrar" type="button" data-accion="pin-tecla" data-k="borrar" aria-label="Borrar">${ICO.borrar}</button>
      </div>
      <button class="btn btn-primario btn-ancho" type="button" data-accion="pin-entrar" ${L.pin.length < 4 || L.enviando ? 'disabled' : ''}>${L.enviando ? 'Entrando…' : 'Entrar'}</button>
    </div>`);
}

function teclaPin(k) {
  const L = S.login;
  if (!L || L.paso !== 'pin' || L.enviando) return;
  if (k === 'borrar') L.pin = L.pin.slice(0, -1);
  else if (/^\d$/.test(k) && L.pin.length < 8) L.pin += k;
  L.error = '';
  pintarPin();
}

async function entrarPin() {
  const L = S.login;
  if (!L || L.pin.length < 4 || L.enviando) return;
  L.enviando = true; pintarPin();
  try {
    const r = await api.iniciarSesion(L.id, L.pin);
    if (!r?.ok) { L.enviando = false; L.error = r?.error || 'No fue posible entrar.'; L.pin = ''; pintarPin(); return; }
    L.ok = true;
    try { localStorage.setItem('inv-tornilleria.ultimoOperario', L.id); } catch { /* sin almacenamiento */ }
    S.ultimaActividad = Date.now();
    establecerSesion({ token: r.token, id_operario: r.id_operario, nombre: r.nombre, rol: r.rol, expira_en: r.expira_en });
    cerrarHoja();
    aviso(`Hola, ${primerNombre(r.nombre)}`, 'ok');
    if (S.pendiente) { const f = S.pendiente; S.pendiente = null; f(); }
  } catch (e) {
    L.enviando = false; L.error = e.message; L.pin = ''; pintarPin();
  }
}

async function cerrarSesion(msg) {
  const s = S.sesion;
  establecerSesion(null);
  if (s) { try { await api.cerrarSesion(s.token); } catch { /* el token vence solo */ } }
  if (msg) aviso(msg);
}

function vigilarInactividad() {
  const marcar = () => { S.ultimaActividad = Date.now(); };
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, marcar, { passive: true }));
  setInterval(() => {
    const s = S.sesion;
    if (!s) return;
    if (Date.now() - S.ultimaActividad > CONFIG.MINUTOS_INACTIVIDAD * 60000) cerrarSesion('Se cerró tu sesión por inactividad.');
    else if (s.expira_en && new Date(s.expira_en) < new Date()) cerrarSesion('Tu sesión del turno terminó.');
  }, 30000);
}

/* ---------------------------------------------------------------------
   6) NAVEGACIÓN
   --------------------------------------------------------------------- */
function mostrarVista(v) {
  if (!['inicio', 'productos', 'solicitudes', 'historial', 'ajustes'].includes(v)) v = 'inicio';
  S.vista = v;
  $$('.vista').forEach((s) => s.classList.toggle('activa', s.id === `v-${v}`));
  $$('.tab').forEach((t) => { const on = t.dataset.vista === v; t.classList.toggle('activo', on); t.setAttribute('aria-current', on ? 'page' : 'false'); });
  if (location.hash !== `#${v}`) history.replaceState(null, '', `#${v}`);
  window.scrollTo({ top: 0 });
  pintarVista();
  if (v === 'historial') cargarHistorial();
}
function pintarVista() {
  if (S.vista === 'inicio') pintarInicio();
  else if (S.vista === 'productos') pintarProductos();
  else if (S.vista === 'solicitudes') pintarSolicitudes();
  else if (S.vista === 'historial') pintarHistorial();
  else if (S.vista === 'ajustes') pintarAjustes();
}

/* ---------------------------------------------------------------------
   7) INICIO
   --------------------------------------------------------------------- */
function filaProducto(p, accion = 'ver-prod') {
  const est = estadoStock(p);
  const deshab = accion === 'm-elegir' && S.mov?.tipo === 'SALIDA' && Number(p.stock_actual) <= 0;
  return `<button class="fila${deshab ? ' deshabilitada' : ''}" type="button" data-accion="${deshab ? '' : accion}" data-id="${esc(p.id_producto)}" ${deshab ? 'aria-disabled="true"' : ''}>
    ${icoCat(p.categoria)}
    <span class="fila-txt"><span class="fila-tit">${esc(nombreProd(p))}</span><span class="fila-sub">${esc(p.material_acabado)}</span></span>
    <span class="fila-der"><span class="num">${fmtN(p.stock_actual)}</span>
      ${est === 'ok' ? `<span class="u">${esc(uni(p.unidad_medida, p.stock_actual))}</span>` : `<span class="estado ${est}">${ESTADO[est].txt}</span>`}</span>
    ${ICO.chev.replace('<svg', '<svg class="chev"')}
  </button>`;
}
function filaMovimiento(m, conHora) {
  const pr = m.productos || prodPorId(m.id_producto) || {};
  const entra = m.tipo_movimiento === 'ENTRADA';
  const det = [m.nombre_operario, m.orden_trabajo, m.referencia_destino].filter(Boolean).map(esc).join(' · ');
  return `<div class="fila">
    <span class="ico-mov ${entra ? 'in' : 'out'}" title="${entra ? 'Entró' : 'Salió'}">${entra ? ICO.recibir : ICO.sacar}</span>
    <span class="fila-txt"><span class="fila-tit">${esc(pr.categoria ? `${pr.categoria} ${pr.calibre_medida}` : m.id_producto)}</span><span class="fila-sub">${det}</span></span>
    <span class="fila-der"><span class="num ${entra ? 'cant-in' : ''}">${entra ? '+' : '−'}${fmtN(m.cantidad)}</span>
      <span class="u">${esc(uni(pr.unidad_medida, m.cantidad))} · ${conHora ? esc(fmtHora.format(new Date(m.fecha_hora))) : esc(haceCuanto(m.fecha_hora))}</span></span>
  </div>`;
}

function pintarInicio() {
  const activos = S.productos.filter((p) => p.activo !== false);
  const bajos = activos.filter((p) => estadoStock(p) === 'bajo');
  const agotados = activos.filter((p) => estadoStock(p) === 'agotado');
  const reponer = [...agotados, ...bajos];
  const h = new Date().getHours();
  const saludo = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  const s = S.sesion;

  $('#v-inicio').innerHTML = `
    <div class="titulo">
      <p class="antetitulo">${esc(capital(fmtLarga.format(new Date())))}</p>
      <h1>${saludo}${s ? `, ${esc(primerNombre(s.nombre))}` : ''}</h1>
      <div class="resumen-linea">
        <button class="dato" type="button" data-accion="ir" data-vista="productos"><span class="punto ok"></span>${activos.length} productos</button>
        ${bajos.length ? `<button class="dato" type="button" data-accion="ver-reponer"><span class="punto bajo"></span>${bajos.length} quedan pocos</button>` : ''}
        ${agotados.length ? `<button class="dato" type="button" data-accion="ver-reponer"><span class="punto agotado"></span>${agotados.length} agotados</button>` : ''}
      </div>
    </div>

    ${s ? '' : `<div class="tarjeta tarjeta-login">
      <span class="ico-circ">${ICO.candado}</span>
      <p><b>Identifícate para registrar</b>Puedes mirar todo sin entrar.</p>
      <button class="btn btn-chico btn-primario" type="button" data-accion="login">Entrar</button>
    </div>`}

    ${avisoCopiaPendiente()}
    ${accionesInicio()}
    ${!s ? '<p class="nota centro">¿Necesitas material del almacén? <button class="enlace" type="button" data-accion="flujo" data-tipo="SOLICITUD" style="font-size:14px">Pídelo aquí</button></p>' : ''}

    ${seccionSolicitudesInicio()}

    ${s?.rol === 'solicitante' ? '' : `<section class="seccion">
      <div class="seccion-cab"><h2>Hay que pedir</h2>${reponer.length > 4 ? '<button class="enlace" type="button" data-accion="ver-reponer">Ver todo</button>' : ''}</div>
      <div class="lista">${reponer.length
        ? reponer.slice(0, 4).map((p) => filaProducto(p)).join('')
        : `<div class="fila-vacia">${ICO.check}Todo en orden. No falta nada.</div>`}</div>
    </section>

    <section class="seccion">
      <div class="seccion-cab"><h2>Últimos movimientos</h2>${S.recientes.length ? '<button class="enlace" type="button" data-accion="ir" data-vista="historial">Ver todo</button>' : ''}</div>
      <div class="lista">${S.recientes.length
        ? S.recientes.slice(0, 5).map((m) => filaMovimiento(m)).join('')
        : '<div class="fila-vacia">Todavía no hay movimientos.</div>'}</div>
    </section>`}`;
}

function botonAccion(tipo) {
  const A = {
    SALIDA: ['accion-sacar', ICO.sacar, 'Sacar material', 'Para una obra u orden de trabajo'],
    ENTRADA: ['accion-recibir', ICO.recibir, 'Recibir material', 'Compras o devoluciones'],
    SOLICITUD: ['accion-sacar', ICO.solicitudes, 'Pedir material', 'El almacén lo prepara y te lo entrega'],
  }[tipo];
  return `<button class="accion ${A[0]}" type="button" data-accion="flujo" data-tipo="${tipo}">
    <span class="accion-ico">${A[1]}</span><span class="accion-tit">${A[2]}</span><span class="accion-desc">${A[3]}</span></button>`;
}
function accionesInicio() {
  const rol = S.sesion?.rol;
  const tipos = rol === 'compras' ? ['ENTRADA'] : rol === 'solicitante' ? ['SOLICITUD'] : ['SALIDA', 'ENTRADA'];
  return `<div class="acciones${tipos.length === 1 ? ' una' : ''}">${tipos.map(botonAccion).join('')}</div>`;
}
function seccionSolicitudesInicio() {
  const s = S.sesion;
  if (!s) return '';
  if (puede('atender')) {
    const pend = S.solicitudes.filter((x) => x.estado === 'PENDIENTE');
    if (!pend.length) return '';
    return `<section class="seccion">
      <div class="seccion-cab"><h2>Por entregar</h2><button class="enlace" type="button" data-accion="ir" data-vista="solicitudes">Ver todas (${pend.length})</button></div>
      <div class="lista">${pend.slice(0, 3).map(filaSolicitud).join('')}</div></section>`;
  }
  if (s.rol === 'solicitante') {
    const mias = S.solicitudes.filter((x) => x.id_solicitante === s.id_operario);
    return `<section class="seccion">
      <div class="seccion-cab"><h2>Mis solicitudes</h2>${mias.length ? '<button class="enlace" type="button" data-accion="ir" data-vista="solicitudes">Ver todas</button>' : ''}</div>
      <div class="lista">${mias.length ? mias.slice(0, 4).map(filaSolicitud).join('') : '<div class="fila-vacia">Todavía no has pedido nada.</div>'}</div></section>`;
  }
  return '';
}

/* ---------------------------------------------------------------------
   8) PRODUCTOS
   --------------------------------------------------------------------- */
function filtrarProductos({ q = '', cat = 'Todos', reponer = false, incluirInactivos = false } = {}) {
  return S.productos
    .filter((p) => incluirInactivos || p.activo !== false)
    .filter((p) => cat === 'Todos' || p.categoria === cat)
    .filter((p) => !reponer || ['bajo', 'agotado'].includes(estadoStock(p)))
    .filter((p) => !q || coincide([p.id_producto, p.categoria, p.calibre_medida, p.material_acabado, p.ubicacion_almacen, p.descripcion].join(' '), q))
    .sort((a, b) => a.categoria.localeCompare(b.categoria) || a.calibre_medida.localeCompare(b.calibre_medida, 'es', { numeric: true }));
}
function listaAgrupada(items, accion) {
  const grupos = ['Tornillo', 'Resorte', 'Puntilla'].map((c) => [c, items.filter((p) => p.categoria === c)]).filter(([, g]) => g.length);
  if (grupos.length === 1) return `<div class="lista">${grupos[0][1].map((p) => filaProducto(p, accion)).join('')}</div>`;
  return grupos.map(([c, g]) => `<h3 class="lista-cab">${CAT[c].plural} · ${g.length}</h3><div class="lista">${g.map((p) => filaProducto(p, accion)).join('')}</div>`).join('');
}
function pintarProductos() {
  const f = S.pf;
  $$('#p-cat .seg').forEach((b) => b.classList.toggle('activo', b.dataset.cat === f.cat));
  $('#p-reponer').checked = f.reponer;
  const items = filtrarProductos({ ...f, incluirInactivos: esAdmin() });
  const total = S.productos.filter((p) => p.activo !== false).length;
  $('#p-sub').textContent = `${total} productos en el almacén.`;
  $('#p-lista').innerHTML = items.length
    ? listaAgrupada(items, 'ver-prod')
    : `<div class="lista"><div class="fila-vacia">${f.reponer && !f.q ? `${ICO.check}No hay nada por pedir aquí.` : 'No encontramos productos con esa búsqueda.'}</div></div>`;
}

/* Detalle de producto: los botones dependen del perfil */
function botonesProducto(p) {
  const id = esc(p.id_producto), rol = S.sesion?.rol;
  const b = {
    SALIDA: (cls) => `<button class="btn ${cls} btn-ancho" type="button" data-accion="flujo" data-tipo="SALIDA" data-id="${id}" ${Number(p.stock_actual) <= 0 ? 'disabled' : ''}>${ICO.sacar}Sacar</button>`,
    ENTRADA: (cls) => `<button class="btn ${cls} btn-ancho" type="button" data-accion="flujo" data-tipo="ENTRADA" data-id="${id}">${ICO.recibir}Recibir</button>`,
    SOLICITUD: (cls) => `<button class="btn ${cls} btn-ancho" type="button" data-accion="flujo" data-tipo="SOLICITUD" data-id="${id}">${ICO.solicitudes}Pedir este material</button>`,
  };
  if (rol === 'compras') return b.ENTRADA('btn-primario');
  if (rol === 'solicitante') return b.SOLICITUD('btn-primario');
  return `<div class="dos-botones">${b.SALIDA('btn-primario')}${b.ENTRADA('')}</div>`;
}
function abrirProducto(id) {
  const p = prodPorId(id);
  if (!p) return;
  const est = estadoStock(p);
  const activo = p.activo !== false;
  abrirHoja('producto', `${navHoja('', { izq: '', der: 'Listo', derAccion: 'cerrar-hoja' })}
    <div class="hoja-cuerpo">
      <div class="detalle-hero">${icoCat(p.categoria, true)}<h2>${esc(nombreProd(p))}</h2><p>${esc(p.material_acabado)}</p></div>
      <div class="detalle-cant">
        <span class="grande">${fmtN(p.stock_actual)}</span>
        <span class="u">${esc(uni(p.unidad_medida, p.stock_actual))} disponibles</span>
        <span class="msg ${est}"><span class="punto ${est === 'inactivo' ? '' : est}"></span>${ESTADO[est].msg}</span>
      </div>
      ${activo ? botonesProducto(p) : ''}
      <div class="lista bloque">
        <div class="fila fila-dato sin-ico"><span class="fila-tit">Dónde está</span><span class="valor">${esc(p.ubicacion_almacen || 'Sin ubicación')}</span></div>
        <div class="fila fila-dato sin-ico"><span class="fila-tit">Avisar cuando queden</span><span class="valor">${esc(cant(p.unidad_medida, p.stock_minimo))}</span></div>
        <div class="fila fila-dato sin-ico"><span class="fila-tit">Se cuenta por</span><span class="valor">${esc(UNI[p.unidad_medida]?.etiqueta || p.unidad_medida)}</span></div>
        <div class="fila fila-dato sin-ico"><span class="fila-tit">Código</span><span class="valor">${esc(p.id_producto)}</span></div>
        ${p.descripcion ? `<div class="fila fila-dato sin-ico"><span class="fila-tit">Detalle</span><span class="valor">${esc(p.descripcion)}</span></div>` : ''}
      </div>
      <div class="lista bloque">
        <button class="fila sin-ico fila-accion" type="button" data-accion="hist-prod" data-id="${esc(p.id_producto)}"><span class="fila-txt">Ver sus movimientos</span>${ICO.chev.replace('<svg', '<svg class="chev"')}</button>
        ${esAdmin() ? `<button class="fila sin-ico fila-accion" type="button" data-accion="editar-prod" data-id="${esc(p.id_producto)}"><span class="fila-txt">Editar producto</span>${ICO.chev.replace('<svg', '<svg class="chev"')}</button>` : ''}
      </div>
    </div>`);
}

/* ---------------------------------------------------------------------
   9) FLUJO GUIADO: SACAR / RECIBIR MATERIAL
   --------------------------------------------------------------------- */
const PASOS = ['material', 'cantidad', 'detalles', 'revisar'];

function iniciarFlujo(tipo, id) {
  if (!S.sesion) { abrirLogin(() => iniciarFlujo(tipo, id)); return; }
  const acc = { SALIDA: 'sacar', ENTRADA: 'recibir', SOLICITUD: 'pedir' }[tipo];
  if (!puede(acc)) {
    const que = { sacar: 'sacar material', recibir: 'recibir material', pedir: 'hacer solicitudes' }[acc];
    aviso(`Tu perfil (${ROL[S.sesion.rol]}) no permite ${que}.`, 'error');
    return;
  }
  const p = id ? prodPorId(id) : null;
  if (p && tipo === 'SALIDA' && Number(p.stock_actual) <= 0) { aviso('Ese producto está agotado.', 'error'); return; }
  const conOT = tipo !== 'ENTRADA';
  S.mov = {
    tipo, id: p ? p.id_producto : null, desdeProducto: !!p, paso: p ? 'cantidad' : 'material',
    cantidad: '', ot: conOT ? S.ultimaOT : '', destino: conOT ? S.ultimoDestino : '',
    nota: '', q: '', cat: 'Todos', enviando: false, resultado: null, error: '',
  };
  pintarFlujo();
}

function validarCantidad() {
  const M = S.mov, p = prodPorId(M.id);
  if (!p) return { ok: false, msg: '' };
  const v = num(M.cantidad);
  if (M.cantidad === '' || !Number.isFinite(v) || v <= 0) return { ok: false, msg: '' };
  if (p.unidad_medida !== 'Kilogramo' && !Number.isInteger(v)) return { ok: false, msg: `Escribe un número entero de ${uni(p.unidad_medida, 2)}.` };
  if (M.tipo === 'SALIDA' && v > Number(p.stock_actual)) return { ok: false, msg: `Solo hay ${cant(p.unidad_medida, p.stock_actual)}.` };
  if (M.tipo === 'SOLICITUD' && v > Number(p.stock_actual)) return { ok: true, v, msg: `Ahora solo hay ${cant(p.unidad_medida, p.stock_actual)}. Puedes pedirlo igual; el almacén te avisará.` };
  return { ok: true, v };
}

function pintarFlujo() {
  const M = S.mov, salida = M.tipo === 'SALIDA', pide = M.tipo === 'SOLICITUD', conOT = salida || pide, p = prodPorId(M.id);
  const titulo = pide ? 'Pedir material' : salida ? 'Sacar material' : 'Recibir material';
  const verbo = pide ? 'necesitas' : salida ? 'vas a sacar' : 'recibiste';
  const i = PASOS.indexOf(M.paso);
  const primero = M.paso === 'material' || (M.paso === 'cantidad' && M.desdeProducto);
  const nav = M.paso === 'listo'
    ? navHoja(titulo, { izq: '', der: 'Cerrar', derAccion: 'cerrar-hoja' })
    : navHoja(titulo, primero ? {} : { izq: 'Atrás', izqAccion: 'm-atras' });
  const progreso = M.paso === 'listo' ? '' : `<div class="progreso"><span style="width:${((i + 1) / PASOS.length) * 100}%"></span></div><p class="paso-txt">Paso ${i + 1} de ${PASOS.length}</p>`;
  let cuerpo = '', pie = '';

  if (M.paso === 'material') {
    cuerpo = `<h2 class="pregunta">${pide ? '¿Qué necesitas?' : salida ? '¿Qué vas a sacar?' : '¿Qué recibiste?'}</h2>
      <div class="buscar">${ICO.buscar}<input id="m-q" type="search" placeholder="Busca por medida o material" autocomplete="off" value="${esc(M.q)}" aria-label="Buscar material"></div>
      <div class="segmentos" id="m-cat">${['Todos', 'Tornillo', 'Resorte', 'Puntilla'].map((c) =>
        `<button class="seg${M.cat === c ? ' activo' : ''}" type="button" data-accion="m-cat" data-cat="${c}">${c === 'Todos' ? 'Todos' : CAT[c].plural}</button>`).join('')}</div>
      <div id="m-lista"></div>
      ${esAdmin() && !salida ? '<p class="nota">¿Es un producto nuevo? <button class="enlace" type="button" data-accion="nuevo-prod" style="font-size:14px">Agregarlo al catálogo</button></p>' : ''}`;
  } else if (M.paso === 'cantidad') {
    const u = UNI[p.unidad_medida] || { p: p.unidad_medida, f: true };
    const kg = p.unidad_medida === 'Kilogramo';
    const val = validarCantidad();
    cuerpo = `<div class="prod-mini">${icoCat(p.categoria)}<div><b>${esc(nombreProd(p))}</b><span class="s">${esc(p.material_acabado)}</span></div></div>
      <h2 class="pregunta">${u.f ? '¿Cuántas' : '¿Cuántos'} ${esc(u.p)} ${verbo}?</h2>
      <div class="stepper">
        <button class="stepper-btn" type="button" data-accion="m-menos" aria-label="Uno menos">−</button>
        <input id="m-cant" type="text" inputmode="${kg ? 'decimal' : 'numeric'}" autocomplete="off" placeholder="0" value="${esc(M.cantidad)}" aria-label="Cantidad">
        <button class="stepper-btn" type="button" data-accion="m-mas" aria-label="Uno más">+</button>
      </div>
      <p class="stepper-u">${esc(u.p)}</p>
      <p class="disp">${conOT ? 'Hay' : 'Ahora hay'} <b>${esc(cant(p.unidad_medida, p.stock_actual))}</b> en el almacén</p>
      <p class="error-txt centro" id="m-err" role="alert" ${val.ok ? 'style="color:var(--naranja)"' : ''}>${esc(val.msg || '')}</p>`;
    pie = `<button class="btn btn-primario btn-ancho" id="m-sig" type="button" data-accion="m-continuar" ${val.ok ? '' : 'disabled'}>Continuar</button>`;
  } else if (M.paso === 'detalles') {
    cuerpo = conOT
      ? `<h2 class="pregunta">¿Para qué es?</h2>
        <div class="grupo">
          <label class="campo"><span>Orden de trabajo <em>obligatorio</em></span><input id="m-ot" data-m="ot" value="${esc(M.ot)}" placeholder="Ej. OT-2026-0141" autocomplete="off" autocapitalize="characters"></label>
          <label class="campo"><span>¿A dónde va?</span><input data-m="destino" value="${esc(M.destino)}" placeholder="Obra, área o vehículo (opcional)" autocomplete="off"></label>
          <label class="campo"><span>Nota</span><input data-m="nota" value="${esc(M.nota)}" placeholder="Opcional" autocomplete="off"></label>
        </div>
        <p class="ayuda">El número de la orden de trabajo está en el documento del trabajo. Si no lo tienes, pídeselo a tu supervisor.</p>`
      : `<h2 class="pregunta">¿De dónde viene?</h2>
        <div class="grupo">
          <label class="campo"><span>Proveedor, factura u orden de compra</span><input data-m="destino" value="${esc(M.destino)}" placeholder="Opcional" autocomplete="off"></label>
          <label class="campo"><span>Nota</span><input data-m="nota" value="${esc(M.nota)}" placeholder="Ej. devolución de la obra Torre Norte" autocomplete="off"></label>
        </div>
        <p class="ayuda">Estos datos son opcionales, pero ayudan a saber de dónde llegó el material.</p>`;
    cuerpo += '<p class="error-txt" id="m-err" role="alert"></p>';
    pie = '<button class="btn btn-primario btn-ancho" type="button" data-accion="m-continuar">Continuar</button>';
  } else if (M.paso === 'revisar') {
    const v = num(M.cantidad);
    const queda = salida ? Number(p.stock_actual) - v : Number(p.stock_actual) + v;
    const filas = [
      ['Producto', nombreProd(p)],
      ['Material', p.material_acabado],
      [pide ? 'Pides' : salida ? 'Sacas' : 'Recibes', cant(p.unidad_medida, v)],
      pide ? ['Hay en almacén', cant(p.unidad_medida, p.stock_actual)] : ['Quedarán', cant(p.unidad_medida, queda)],
      conOT && ['Orden de trabajo', M.ot],
      M.destino && [conOT ? 'Va para' : 'Viene de', M.destino],
      M.nota && ['Nota', M.nota],
      [pide ? 'Pide' : 'Registra', S.sesion.nombre],
    ].filter(Boolean);
    cuerpo = `<div class="resumen-hero">${icoCat(p.categoria, true)}
        <p class="frase">Vas a ${pide ? 'pedir' : salida ? 'sacar' : 'recibir'} <b>${esc(cant(p.unidad_medida, v))}</b><br>de ${esc(nombreProd(p))}</p></div>
      <div class="lista">${filas.map(([k, val]) => `<div class="fila fila-dato sin-ico"><span class="fila-tit">${esc(k)}</span><span class="valor">${esc(val)}</span></div>`).join('')}</div>
      <p class="error-txt" id="m-err" role="alert">${esc(M.error)}</p>`;
    const txtBtn = pide ? 'Enviar solicitud' : salida ? 'Confirmar salida' : 'Confirmar entrada';
    pie = `<button class="btn ${salida || pide ? 'btn-primario' : 'btn-verde'} btn-ancho" type="button" data-accion="m-confirmar" ${M.enviando ? 'disabled' : ''}>${M.enviando ? 'Guardando…' : txtBtn}</button>`;
  } else if (M.paso === 'listo' && pide) {
    const r = M.resultado;
    cuerpo = `<div class="centro listo">
        <div class="check-grande">${ICO.check}</div>
        <h2>Solicitud enviada</h2>
        <p>Pediste <b>${esc(cant(p.unidad_medida, r.cantidad))}</b> de ${esc(nombreProd(p))}.<br>
        Es la solicitud <b>#${esc(r.id_solicitud)}</b>. El almacén la preparará; verás cuando esté <b>Entregada</b> en la pestaña Solicitudes.</p>
      </div>`;
    pie = `<button class="btn btn-primario btn-ancho" type="button" data-accion="m-otro">Pedir otro producto</button>
      <button class="btn btn-ancho" type="button" data-accion="cerrar-hoja">Terminar</button>`;
  } else if (M.paso === 'listo') {
    const r = M.resultado, est = estadoStock(p);
    cuerpo = `<div class="centro listo">
        <div class="check-grande">${ICO.check}</div>
        <h2>Listo</h2>
        <p>Se registró ${salida ? 'la salida' : 'la entrada'} de ${esc(cant(p.unidad_medida, r.cantidad))}.<br>
        Ahora ${Number(r.saldo_resultante) === 1 ? 'queda' : 'quedan'} <b>${esc(cant(p.unidad_medida, r.saldo_resultante))}</b> de ${esc(nombreProd(p))}.</p>
        ${est === 'bajo' || est === 'agotado' ? `<div class="alerta ${est}">${ICO.alerta}<span>${est === 'agotado' ? 'Se acabó este producto.' : 'Quedan pocos.'} Avisa a quien hace las compras para pedir más.</span></div>` : ''}
      </div>`;
    pie = `<button class="btn btn-primario btn-ancho" type="button" data-accion="m-otro">${salida ? 'Sacar otro producto' : 'Recibir otro producto'}</button>
      <button class="btn btn-ancho" type="button" data-accion="cerrar-hoja">Terminar</button>`;
  }

  abrirHoja('mov', `${nav}${progreso}<div class="hoja-cuerpo">${cuerpo}</div>${pie ? `<div class="hoja-pie">${pie}</div>` : ''}`);
  if (M.paso === 'material') pintarListaMaterial();
  if (M.paso === 'cantidad' && !('ontouchstart' in window)) setTimeout(() => $('#m-cant')?.focus(), 60);
}

function pintarListaMaterial() {
  const M = S.mov, el = $('#m-lista');
  if (!el) return;
  $$('#m-cat .seg').forEach((b) => b.classList.toggle('activo', b.dataset.cat === M.cat));
  const items = filtrarProductos({ q: M.q, cat: M.cat });
  el.innerHTML = items.length ? listaAgrupada(items, 'm-elegir') : '<div class="lista"><div class="fila-vacia">No encontramos productos con esa búsqueda.</div></div>';
}

function actualizarCantidad() {
  const val = validarCantidad();
  const err = $('#m-err'), btn = $('#m-sig');
  if (err) { err.textContent = val.msg || ''; err.style.color = val.ok ? 'var(--naranja)' : ''; }
  if (btn) btn.disabled = !val.ok;
}

function pasoSiguiente() {
  const M = S.mov;
  if (M.paso === 'cantidad') {
    if (!validarCantidad().ok) return;
    M.paso = 'detalles';
  } else if (M.paso === 'detalles') {
    M.ot = M.ot.trim(); M.destino = M.destino.trim(); M.nota = M.nota.trim();
    if (M.tipo !== 'ENTRADA' && !M.ot) { $('#m-err').textContent = 'Escribe el número de la orden de trabajo.'; $('#m-ot')?.focus(); return; }
    M.paso = 'revisar'; M.error = '';
  }
  pintarFlujo();
}

function pasoAnterior() {
  const M = S.mov;
  const i = PASOS.indexOf(M.paso);
  if (i > 0) { M.paso = PASOS[i - 1]; M.error = ''; pintarFlujo(); }
}

async function confirmarMovimiento() {
  const M = S.mov;
  if (M.enviando) return;
  const p = prodPorId(M.id);
  M.enviando = true; M.error = ''; pintarFlujo();
  try {
    const r = M.tipo === 'SOLICITUD'
      ? await api.crearSolicitud(S.sesion.token, { id_producto: p.id_producto, cantidad: num(M.cantidad), orden_trabajo: M.ot, destino: M.destino, nota: M.nota })
      : await api.registrarMovimiento(S.sesion.token, {
        id_producto: p.id_producto, tipo: M.tipo, cantidad: num(M.cantidad),
        orden_trabajo: M.tipo === 'SALIDA' ? M.ot : null, referencia_destino: M.destino, observaciones: M.nota,
      });
    if (M.tipo !== 'ENTRADA') { S.ultimaOT = M.ot; S.ultimoDestino = M.destino; }
    M.resultado = r; M.enviando = false; M.paso = 'listo';
    await cargarDatos();
    if (S.mov === M) pintarFlujo();
  } catch (e) {
    M.enviando = false;
    if (e.hint === 'SESION_INVALIDA') { manejarError(e); return; }
    M.error = e.message;
    if (e.hint === 'STOCK_INSUFICIENTE') await cargarDatos();
    pintarFlujo();
  }
}

/* ---------------------------------------------------------------------
   10) CREAR / EDITAR PRODUCTO (administrador)
   --------------------------------------------------------------------- */
function codigoMaterial(m) {
  const t = norm(m);
  const mapa = [['inox', 'INOX'], ['galv', 'GALV'], ['8.8', 'G88'], ['templ', 'TEMP'], ['piano', 'TEMP'], ['zinc', 'ZN'],
    ['fosfat', 'FOS'], ['bronce', 'BRZ'], ['laton', 'LAT'], ['carbono', 'AC'], ['brillante', 'BR'], ['acero', 'AC']];
  const hit = mapa.find(([k]) => t.includes(k));
  return hit ? hit[1] : quitarTildes(m).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}
function sugerirCodigo() {
  const F = S.prod;
  if (!F || F.modo !== 'nuevo' || F.codigoManual) return;
  const cal = quitarTildes(F.calibre).toUpperCase().replace(/CALIBRE/g, 'C').replace(/ALAMBRE/g, '').replace(/\bMM\b/g, '').replace(/[^A-Z0-9]/g, '').slice(0, 16);
  F.codigo = [PREFIJO_CAT[F.categoria], cal, codigoMaterial(F.material)].filter(Boolean).join('-');
  const t = $('#pf-cod-txt');
  if (t) t.textContent = F.codigo || '—';
}

function abrirFormProducto(id) {
  if (!esAdmin()) { abrirLogin(() => abrirFormProducto(id)); return; }
  const p = id ? prodPorId(id) : null;
  S.prod = p
    ? { modo: 'editar', id: p.id_producto, categoria: p.categoria, unidad: p.unidad_medida, calibre: p.calibre_medida, material: p.material_acabado,
        minimo: String(p.stock_minimo), ubicacion: p.ubicacion_almacen || '', descripcion: p.descripcion || '', inicial: '0', codigo: p.id_producto,
        codigoManual: true, editarCodigo: false, activo: p.activo !== false, dupOk: false, enviando: false }
    : { modo: 'nuevo', id: null, categoria: 'Tornillo', unidad: 'Unidad', calibre: '', material: '', minimo: '', ubicacion: '', descripcion: '',
        inicial: '', codigo: '', codigoManual: false, editarCodigo: false, activo: true, dupOk: false, enviando: false };
  pintarFormProducto();
}

function pintarFormProducto() {
  const F = S.prod, nuevo = F.modo === 'nuevo', u = UNI[F.unidad];
  const materiales = [...new Set(S.productos.map((p) => p.material_acabado))].sort((a, b) => a.localeCompare(b, 'es'));
  const seg = (accion, valores, actual, etiquetas) => `<div class="segmentos" style="margin:0">${valores.map((v, i) =>
    `<button class="seg${actual === v ? ' activo' : ''}" type="button" data-accion="${accion}" data-v="${esc(v)}" ${nuevo ? '' : 'disabled'}>${esc(etiquetas[i])}</button>`).join('')}</div>`;
  abrirHoja('prod', `${navHoja(nuevo ? 'Nuevo producto' : 'Editar producto')}
    <div class="hoja-cuerpo">
      <p class="etiqueta-seg" style="margin-top:4px">Tipo</p>
      ${seg('pf-cat', ['Tornillo', 'Resorte', 'Puntilla'], F.categoria, ['Tornillo', 'Resorte', 'Puntilla'])}
      <p class="etiqueta-seg">Descripción</p>
      <div class="grupo">
        <label class="campo"><span>Medida o calibre</span><input data-pf="calibre" value="${esc(F.calibre)}" placeholder="${esc(CAT[F.categoria].ejemplo)}" autocomplete="off"></label>
        <label class="campo"><span>Material</span><input data-pf="material" list="dl-mat" value="${esc(F.material)}" placeholder="Ej. Acero inoxidable, Galvanizado" autocomplete="off"></label>
        <label class="campo"><span>Detalle (opcional)</span><input data-pf="descripcion" value="${esc(F.descripcion)}" placeholder="Ej. Cabeza hexagonal" autocomplete="off"></label>
      </div>
      <datalist id="dl-mat">${materiales.map((m) => `<option value="${esc(m)}">`).join('')}</datalist>
      <p class="etiqueta-seg">Se cuenta por</p>
      ${seg('pf-uni', ['Unidad', 'Caja x 100', 'Kilogramo'], F.unidad, ['Unidades', 'Cajas de 100', 'Kilos'])}
      <p class="etiqueta-seg">Cantidades</p>
      <div class="grupo">
        ${nuevo ? `<label class="campo"><span>¿Cuántos hay ahora? (en ${esc(u.p)})</span><input data-pf="inicial" inputmode="decimal" value="${esc(F.inicial)}" placeholder="0" autocomplete="off"></label>` : ''}
        <label class="campo"><span>Avisarme cuando queden (en ${esc(u.p)})</span><input data-pf="minimo" inputmode="decimal" value="${esc(F.minimo)}" placeholder="0" autocomplete="off"></label>
        <label class="campo"><span>¿Dónde se guarda?</span><input data-pf="ubicacion" value="${esc(F.ubicacion)}" placeholder="Ej. Estante 1, gaveta 3" autocomplete="off"></label>
        ${nuevo ? '' : `<div class="campo-switch"><span>Producto activo</span><input class="switch" type="checkbox" data-pf-check="activo" ${F.activo ? 'checked' : ''} aria-label="Producto activo"></div>`}
      </div>
      <div class="grupo" style="margin-top:18px">
        ${F.editarCodigo
          ? `<label class="campo"><span>Código</span><input data-pf="codigo" value="${esc(F.codigo)}" maxlength="40" autocapitalize="characters" autocomplete="off"></label>`
          : `<div class="codigo-fila"><span>Código</span><b id="pf-cod-txt">${esc(F.codigo || '—')}</b>${nuevo ? '<button class="enlace" type="button" data-accion="pf-codigo">Cambiar</button>' : ''}</div>`}
      </div>
      <p class="ayuda">${nuevo ? 'El código se crea solo a partir de la medida y el material. No se puede cambiar después.' : 'El tipo, la unidad y el código no se pueden cambiar para no alterar el historial.'}</p>
      <p class="error-txt" id="pf-err" role="alert"></p>
    </div>
    <div class="hoja-pie"><button class="btn btn-primario btn-ancho" type="button" data-accion="pf-guardar" ${F.enviando ? 'disabled' : ''}>${nuevo ? 'Agregar producto' : 'Guardar cambios'}</button></div>`);
  sugerirCodigo();
}

async function guardarProducto() {
  const F = S.prod, err = $('#pf-err');
  if (F.enviando) return;
  err.textContent = '';
  const d = {
    id_producto: String(F.codigo || '').trim().toUpperCase(), categoria: F.categoria, unidad_medida: F.unidad,
    calibre_medida: F.calibre.trim(), material_acabado: F.material.trim(), descripcion: F.descripcion.trim(),
    ubicacion_almacen: F.ubicacion.trim(), stock_minimo: F.minimo === '' ? 0 : num(F.minimo),
    stock_inicial: F.inicial === '' ? 0 : num(F.inicial), activo: F.activo,
  };
  if (!d.calibre_medida) { err.textContent = 'Escribe la medida o el calibre.'; return; }
  if (!d.material_acabado) { err.textContent = 'Escribe el material.'; return; }
  if (!Number.isFinite(d.stock_minimo) || d.stock_minimo < 0 || !Number.isFinite(d.stock_inicial) || d.stock_inicial < 0) { err.textContent = 'Las cantidades deben ser números de 0 en adelante.'; return; }
  if (d.unidad_medida !== 'Kilogramo' && !Number.isInteger(d.stock_inicial)) { err.textContent = `La cantidad inicial debe ser un número entero de ${uni(d.unidad_medida, 2)}.`; return; }
  if (F.modo === 'nuevo') {
    if (!/^[A-Z0-9][A-Z0-9._-]{2,39}$/.test(d.id_producto)) { err.textContent = 'El código debe tener de 3 a 40 letras, números o guiones.'; return; }
    const dup = S.productos.find((p) => p.categoria === d.categoria && norm(p.calibre_medida) === norm(d.calibre_medida) && norm(p.material_acabado) === norm(d.material_acabado));
    if (dup && !F.dupOk) { F.dupOk = true; err.textContent = `Ya existe "${nombreProd(dup)}" en ${dup.material_acabado}. Si de verdad es otro producto, toca de nuevo el botón.`; return; }
  }
  F.enviando = true;
  const btn = $('[data-accion="pf-guardar"]'); if (btn) btn.disabled = true;
  try {
    if (F.modo === 'nuevo') await api.crearProducto(S.sesion.token, d);
    else await api.actualizarProducto(S.sesion.token, { ...d, id_producto: F.id });
    await cargarDatos();
    cerrarHoja();
    aviso(F.modo === 'nuevo' ? 'Producto agregado' : 'Cambios guardados', 'ok');
  } catch (e) {
    F.enviando = false; if (btn) btn.disabled = false;
    manejarError(e, err);
  }
}

/* ---------------------------------------------------------------------
   11) HISTORIAL
   --------------------------------------------------------------------- */
function rangoFechas() {
  const { desde, hasta } = S.hf;
  const r = { desde: null, hasta: null };
  if (desde) r.desde = new Date(`${desde}T00:00:00`).toISOString();
  if (hasta) { const x = new Date(`${hasta}T00:00:00`); x.setDate(x.getDate() + 1); r.hasta = x.toISOString(); }
  return r;
}
async function cargarHistorial() {
  $('#h-lista').innerHTML = S.hist.length ? $('#h-lista').innerHTML : '<div class="lista"><div class="cargando">Cargando…</div></div>';
  try {
    S.hist = await api.listarMovimientos({ id_producto: S.hf.id || null, tipo: S.hf.tipo || null, ...rangoFechas() });
    pintarHistorial();
  } catch (e) {
    $('#h-lista').innerHTML = `<div class="lista"><div class="fila-vacia">${esc(e.message)}</div></div>`;
  }
}
function histFiltrado() {
  const q = S.hf.q;
  return q ? S.hist.filter((m) => coincide([m.orden_trabajo, m.referencia_destino, m.nombre_operario, m.observaciones, m.id_producto,
    m.productos?.calibre_medida, m.productos?.categoria].join(' '), q)) : S.hist;
}
function pintarHistorial() {
  $$('#h-tipo .seg').forEach((b) => b.classList.toggle('activo', b.dataset.tipo === S.hf.tipo));
  const sel = $('#h-prod');
  sel.innerHTML = '<option value="">Todos los productos</option>' + filtrarProductos({ incluirInactivos: true })
    .map((p) => `<option value="${esc(p.id_producto)}"${p.id_producto === S.hf.id ? ' selected' : ''}>${esc(nombreProd(p))} · ${esc(p.material_acabado)}</option>`).join('');
  const p = S.hf.id && prodPorId(S.hf.id);
  $('#h-chip').innerHTML = p ? `<button class="filtro-activo" type="button" data-accion="h-quitar-prod" aria-label="Quitar filtro de producto">${esc(nombreProd(p))} ${ICO.equis}</button>` : '';

  const lista = histFiltrado();
  const grupos = [];
  for (const m of lista) {
    const d = etiquetaDia(m.fecha_hora);
    if (!grupos.length || grupos[grupos.length - 1][0] !== d) grupos.push([d, []]);
    grupos[grupos.length - 1][1].push(m);
  }
  $('#h-lista').innerHTML = lista.length
    ? grupos.map(([d, ms]) => `<h3 class="dia">${esc(d)}</h3><div class="lista">${ms.map((m) => filaMovimiento(m, true)).join('')}</div>`).join('')
    : '<div class="lista"><div class="fila-vacia">No hay movimientos con estos filtros.</div></div>';
  const lleno = S.hist.length >= CONFIG.LIMITE_KARDEX;
  $('#h-conteo').textContent = lista.length ? `${lista.length} movimientos${lleno ? ' · se muestran los más recientes; usa las fechas para ver más' : ''}` : '';
}

function exportarCSV() {
  const lista = histFiltrado();
  if (!lista.length) { aviso('No hay movimientos para descargar.'); return; }
  const cols = [['fecha', 'Fecha'], ['tipo', 'Movimiento'], ['producto', 'Producto'], ['material', 'Material'], ['codigo', 'Código'],
    ['cantidad', 'Cantidad'], ['unidad', 'Unidad'], ['saldo', 'Quedaron'], ['persona', 'Registró'], ['ot', 'Orden de trabajo'],
    ['ref', 'Destino / origen'], ['nota', 'Nota']];
  const celda = (v) => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const filas = lista.map((m) => {
    const pr = m.productos || {};
    const r = {
      fecha: new Date(m.fecha_hora).toLocaleString('es-CO'), tipo: m.tipo_movimiento === 'ENTRADA' ? 'Entró' : 'Salió',
      producto: `${pr.categoria || ''} ${pr.calibre_medida || ''}`.trim(), material: pr.material_acabado, codigo: m.id_producto,
      cantidad: String(m.cantidad).replace('.', ','), unidad: pr.unidad_medida, saldo: String(m.saldo_resultante).replace('.', ','),
      persona: m.nombre_operario, ot: m.orden_trabajo, ref: m.referencia_destino, nota: m.observaciones,
    };
    return cols.map(([k]) => celda(r[k])).join(';');
  });
  const blob = new Blob(['﻿' + [cols.map(([, t]) => t).join(';'), ...filas].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `historial_almacen_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------------------------------------------------------------------
   11b) SOLICITUDES DE MATERIAL
   --------------------------------------------------------------------- */
function filaSolicitud(x) {
  const pr = x.productos || prodPorId(x.id_producto) || {};
  const e = ESTADO_SOL[x.estado] || { txt: x.estado, clase: '' };
  const quien = x.id_solicitante && x.id_solicitante === S.sesion?.id_operario ? 'Tú' : x.nombre_solicitante;
  return `<button class="fila" type="button" data-accion="ver-sol" data-id="${esc(x.id_solicitud)}">
    <span class="ico-mov sol-${e.clase}">${ICO.solicitudes}</span>
    <span class="fila-txt"><span class="fila-tit">${esc(pr.categoria ? `${pr.categoria} ${pr.calibre_medida}` : x.id_producto)}</span>
      <span class="fila-sub">#${esc(x.id_solicitud)} · ${esc(quien)} · ${esc(x.orden_trabajo)} · ${esc(haceCuanto(x.creada_en))}</span></span>
    <span class="fila-der"><span class="num">${fmtN(x.cantidad)}</span><span class="estado ${e.clase === 'ok' ? 'listo-ok' : e.clase}">${e.txt}</span></span>
    ${ICO.chev.replace('<svg', '<svg class="chev"')}
  </button>`;
}

function pintarBadgeSolicitudes() {
  const s = S.sesion, tab = $('#tab-solicitudes');
  if (!tab) return;
  let n = 0;
  if (puede('atender')) n = S.solicitudes.filter((x) => x.estado === 'PENDIENTE').length;
  else if (s?.rol === 'solicitante') n = S.solicitudes.filter((x) => x.estado === 'PENDIENTE' && x.id_solicitante === s.id_operario).length;
  let b = $('.badge', tab);
  if (!b) { b = document.createElement('span'); b.className = 'badge'; tab.appendChild(b); }
  b.textContent = n > 99 ? '99+' : String(n);
  b.hidden = !n;
}
function pintarSolicitudes() {
  const s = S.sesion;
  $$('#s-estado .seg').forEach((b) => b.classList.toggle('activo', b.dataset.estado === S.sfEstado));
  $('#s-nueva').hidden = !puede('pedir');
  const lista = $('#s-lista');
  if (!s) {
    $('#s-sub').textContent = 'Material que se pide al almacén.';
    lista.innerHTML = `<div class="tarjeta tarjeta-login"><span class="ico-circ">${ICO.candado}</span>
      <p><b>Identifícate para ver las solicitudes</b>Así sabremos cuáles son tuyas.</p>
      <button class="btn btn-chico btn-primario" type="button" data-accion="login">Entrar</button></div>`;
    return;
  }
  const soloMias = s.rol === 'solicitante';
  $('#s-sub').textContent = soloMias ? 'Lo que has pedido al almacén.' : puede('atender') ? 'Lo que la gente pide al almacén. Entrega o rechaza.' : 'Lo que la gente pide al almacén.';
  let items = S.solicitudes;
  if (soloMias) items = items.filter((x) => x.id_solicitante === s.id_operario);
  const pendientes = items.filter((x) => x.estado === 'PENDIENTE').length;
  $('#s-cuenta').textContent = pendientes ? ` (${pendientes})` : '';
  if (S.sfEstado === 'PENDIENTE') items = items.filter((x) => x.estado === 'PENDIENTE');
  else if (S.sfEstado === 'CERRADAS') items = items.filter((x) => x.estado !== 'PENDIENTE');
  lista.innerHTML = items.length
    ? `<div class="lista">${items.map(filaSolicitud).join('')}</div>`
    : `<div class="lista"><div class="fila-vacia">${S.sfEstado === 'PENDIENTE' ? `${ICO.check}No hay solicitudes pendientes.` : 'No hay solicitudes todavía.'}</div></div>`;
  if (puede('pedir') && soloMias) lista.innerHTML += `<div style="margin-top:16px">${botonAccion('SOLICITUD')}</div>`;
}

function abrirSolicitud(id) {
  const x = S.solicitudes.find((v) => String(v.id_solicitud) === String(id));
  if (!x) return;
  if (!S.sol || S.sol.id !== x.id_solicitud) S.sol = { id: x.id_solicitud, rechazar: false, cancelar: false, enviando: false, error: '' };
  const Z = S.sol;
  const p = prodPorId(x.id_producto) || { ...(x.productos || {}), id_producto: x.id_producto };
  const e = ESTADO_SOL[x.estado];
  const pendiente = x.estado === 'PENDIENTE';
  const stock = Number(p.stock_actual ?? 0), alcanza = stock >= Number(x.cantidad);
  const mia = x.id_solicitante && x.id_solicitante === S.sesion?.id_operario;
  const filas = [
    ['Pedida por', mia ? `${x.nombre_solicitante} (tú)` : x.nombre_solicitante],
    ['Cuándo', `${etiquetaDia(x.creada_en)}, ${fmtHora.format(new Date(x.creada_en))}`],
    ['Orden de trabajo', x.orden_trabajo],
    x.destino && ['Va para', x.destino],
    x.nota && ['Nota', x.nota],
    pendiente && ['Hay en almacén', cant(p.unidad_medida, stock)],
    !pendiente && x.nombre_atiende && [x.estado === 'CANCELADA' ? 'Cancelada por' : 'Atendida por', x.nombre_atiende],
    !pendiente && x.atendida_en && ['Fecha', `${etiquetaDia(x.atendida_en)}, ${fmtHora.format(new Date(x.atendida_en))}`],
    x.motivo && ['Motivo', x.motivo],
  ].filter(Boolean);

  let acciones = '';
  if (pendiente && puede('atender')) {
    acciones = Z.rechazar
      ? `<div class="grupo bloque"><label class="campo"><span>¿Por qué se rechaza?</span><input data-sol="motivo" placeholder="Ej. No hay; se pidió a compras" autocomplete="off"></label></div>
         <div class="dos-botones" style="margin-top:12px"><button class="btn" type="button" data-accion="sol-rechazar-no">Volver</button>
         <button class="btn btn-primario" type="button" data-accion="sol-rechazar-si" style="background:var(--rojo-sol)" ${Z.enviando ? 'disabled' : ''}>Rechazar</button></div>`
      : `${alcanza ? '' : `<div class="alerta agotado">${ICO.alerta}<span>No alcanza: hay ${esc(cant(p.unidad_medida, stock))}. Recibe más material o rechaza la solicitud.</span></div>`}
         <div class="dos-botones" style="margin-top:14px">
           <button class="btn btn-primario btn-ancho" type="button" data-accion="sol-entregar" ${alcanza && !Z.enviando ? '' : 'disabled'}>${ICO.check}${Z.enviando ? 'Entregando…' : 'Entregar'}</button>
           <button class="btn btn-ancho" type="button" data-accion="sol-rechazar">Rechazar</button>
         </div>`;
  }
  if (pendiente && (mia || esAdmin()) && !Z.rechazar) {
    acciones += `<div class="lista bloque"><button class="fila sin-ico fila-peligro" type="button" data-accion="sol-cancelar">${Z.cancelar ? 'Toca otra vez para cancelar la solicitud' : 'Cancelar solicitud'}</button></div>`;
  }

  abrirHoja('sol', `${navHoja(`Solicitud #${x.id_solicitud}`, { izq: '', der: 'Listo', derAccion: 'cerrar-hoja' })}
    <div class="hoja-cuerpo">
      <div class="detalle-hero">${icoCat(p.categoria, true)}<h2>${esc(nombreProd(p))}</h2><p>${esc(p.material_acabado || '')}</p></div>
      <div class="detalle-cant"><span class="grande">${fmtN(x.cantidad)}</span><span class="u">${esc(uni(p.unidad_medida, x.cantidad))} en la solicitud</span>
        <span class="msg ${e.clase}"><span class="punto ${e.clase}"></span>${e.txt}</span></div>
      ${acciones}
      <div class="lista bloque">${filas.map(([k, v]) => `<div class="fila fila-dato sin-ico"><span class="fila-tit">${esc(k)}</span><span class="valor">${esc(v)}</span></div>`).join('')}</div>
      <p class="error-txt" id="sol-err" role="alert">${esc(Z.error)}</p>
    </div>`);
  if (Z.rechazar) setTimeout(() => $('[data-sol="motivo"]')?.focus(), 60);
}

async function accionSolicitud(tipo) {
  const Z = S.sol;
  if (!Z || Z.enviando) return;
  const motivo = ($('[data-sol="motivo"]')?.value || '').trim();
  if (tipo === 'RECHAZAR' && !motivo) { $('#sol-err').textContent = 'Escribe el motivo del rechazo.'; return; }
  Z.enviando = true; Z.error = '';
  abrirSolicitud(Z.id);
  try {
    if (tipo === 'CANCELAR') await api.cancelarSolicitud(S.sesion.token, Z.id);
    else await api.atenderSolicitud(S.sesion.token, Z.id, tipo, motivo);
    aviso(tipo === 'ENTREGAR' ? 'Entregada. Se descontó del inventario.' : tipo === 'RECHAZAR' ? 'Solicitud rechazada' : 'Solicitud cancelada', 'ok');
    Object.assign(Z, { enviando: false, rechazar: false, cancelar: false });
    await cargarDatos();
    if (S.hoja === 'sol') abrirSolicitud(Z.id);
  } catch (e) {
    Z.enviando = false;
    if (e.hint === 'SESION_INVALIDA') { manejarError(e); return; }
    Z.error = e.message;
    await cargarDatos();
    if (S.hoja === 'sol') abrirSolicitud(Z.id);
  }
}

/* ---------------------------------------------------------------------
   11c) CONEXIÓN A LA BASE DE DATOS
   --------------------------------------------------------------------- */
const CLAVE_CONEXION = 'inv-tornilleria.conexion';
const hostDe = (url) => { try { return new URL(url).host; } catch { return url; } };

function abrirConexion() {
  S.conexion = { url: MODO_DEMO ? '' : CONFIG.SUPABASE_URL, key: '', probada: null, probando: false, msg: '', ok: false };
  pintarConexion();
}
function pintarConexion() {
  const C = S.conexion;
  const estado = MODO_DEMO
    ? `<span class="punto bajo"></span><span><b>Modo de prueba</b><br>No hay base de datos conectada. Los datos se pierden al recargar.</span>`
    : `<span class="punto ok"></span><span><b>Conectado a ${esc(hostDe(CONFIG.SUPABASE_URL))}</b><br>Configurada en ${CONFIG.ORIGEN_CONEXION === 'este equipo' ? 'este equipo' : 'config.js (todos los equipos)'}.</span>`;
  abrirHoja('conexion', `${navHoja('Conexión', { izq: '', der: 'Cerrar', derAccion: 'cerrar-hoja' })}
    <div class="hoja-cuerpo">
      <div class="detalle-hero"><span class="ico-cat grande" style="background:#30b0c7">${ICO.baseDatos}</span><h2>Base de datos</h2><p>La app guarda todo en Supabase.</p></div>
      <div class="tarjeta estado-conexion">${estado}</div>
      <p class="etiqueta-seg">Datos del proyecto</p>
      <div class="grupo">
        <label class="campo"><span>URL del proyecto</span><input data-cx="url" value="${esc(C.url)}" placeholder="https://abcdefgh.supabase.co" autocomplete="off" spellcheck="false" inputmode="url"></label>
        <label class="campo"><span>Clave pública (anon o publishable)</span><input data-cx="key" value="${esc(C.key)}" placeholder="eyJhbGciOi…  o  sb_publishable_…" autocomplete="off" spellcheck="false"></label>
      </div>
      <p class="ayuda">Están en Supabase → <b>Project Settings → API</b>. Nunca pegues la clave secreta (<i>service_role</i> o <i>sb_secret_</i>).</p>
      <p class="error-txt" id="cx-msg" role="alert" ${C.ok ? 'style="color:var(--verde)"' : ''}>${esc(C.msg)}</p>
      <p class="nota">Esta conexión se guarda <b>solo en este equipo</b>. Para que todos los celulares y computadores queden anclados a la misma base de datos, escribe estos mismos datos en <b>config.js</b> antes de publicar la app.</p>
      ${CONFIG.ORIGEN_CONEXION === 'este equipo' ? '<div class="lista bloque"><button class="fila sin-ico fila-peligro" type="button" data-accion="cx-quitar">Quitar la conexión de este equipo</button></div>' : ''}
    </div>
    <div class="hoja-pie">
      <div class="dos-botones">
        <button class="btn btn-ancho" type="button" data-accion="cx-probar" ${C.probando ? 'disabled' : ''}>${C.probando ? 'Probando…' : 'Probar'}</button>
        <button class="btn btn-primario btn-ancho" type="button" data-accion="cx-guardar" ${C.ok ? '' : 'disabled'}>Guardar y conectar</button>
      </div>
    </div>`);
}
async function probarConexionUI() {
  const C = S.conexion;
  C.probando = true; C.ok = false; C.msg = ''; pintarConexion();
  try {
    const r = await probarConexion(C.url, C.key);
    Object.assign(C, { url: r.url, key: r.key, ok: true, msg: `Conexión correcta: ${r.productos} productos y ${r.personas} personas con acceso.` });
  } catch (e) {
    C.msg = e.message;
  }
  C.probando = false; pintarConexion();
}
function guardarConexion() {
  const C = S.conexion;
  if (!C.ok) return;
  try { localStorage.setItem(CLAVE_CONEXION, JSON.stringify({ url: C.url, key: C.key })); } catch { aviso('Este navegador no permite guardar la conexión.', 'error'); return; }
  try { sessionStorage.removeItem(CLAVE_SESION); } catch { /* */ }
  aviso('Conexión guardada. Reiniciando…', 'ok');
  setTimeout(() => location.reload(), 900);
}
function quitarConexion() {
  try { localStorage.removeItem(CLAVE_CONEXION); sessionStorage.removeItem(CLAVE_SESION); } catch { /* */ }
  aviso('Conexión quitada. Reiniciando…');
  setTimeout(() => location.reload(), 900);
}

/* ---------------------------------------------------------------------
   11d) COPIA DE SEGURIDAD EN UNA CARPETA LOCAL
   --------------------------------------------------------------------- */
const CLAVE_ULTIMA_COPIA = 'inv-tornilleria.ultimaCopia';
const soportaCarpeta = () => 'showDirectoryPicker' in window;
function idb() {
  return new Promise((ok, mal) => {
    const r = indexedDB.open('inv-tornilleria', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}
async function idbLeer(k) { const db = await idb(); return new Promise((ok, mal) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => mal(q.error); }); }
async function idbGuardar(k, v) { const db = await idb(); return new Promise((ok, mal) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => ok(); t.onerror = () => mal(t.error); }); }
function ultimaCopia() { try { return localStorage.getItem(CLAVE_ULTIMA_COPIA); } catch { return null; } }

function avisoCopiaPendiente() {
  if (!esAdmin() || MODO_DEMO) return '';
  const u = ultimaCopia();
  if (u && Date.now() - new Date(u) < CONFIG.DIAS_RECORDAR_COPIA * 864e5) return '';
  return `<div class="tarjeta tarjeta-login"><span class="ico-circ">${ICO.carpeta}</span>
    <p><b>${u ? 'Hace tiempo no guardas una copia' : 'Aún no hay copia de seguridad'}</b>Guárdala en una carpeta de este computador.</p>
    <button class="btn btn-chico" type="button" data-accion="copia">Abrir</button></div>`;
}

async function abrirCopia() {
  if (!esAdmin()) { abrirLogin(() => abrirCopia()); return; }
  S.copia = { carpeta: null, guardando: false, msg: '', ok: false, restaurar: null };
  try { S.copia.carpeta = soportaCarpeta() ? await idbLeer('carpeta') : null; } catch { S.copia.carpeta = null; }
  pintarCopia();
}
function pintarCopia() {
  const K = S.copia, u = ultimaCopia();
  const r = K.restaurar;
  abrirHoja('copia', `${navHoja('Copia de seguridad', { izq: '', der: 'Cerrar', derAccion: 'cerrar-hoja' })}
    <div class="hoja-cuerpo">
      <div class="detalle-hero"><span class="ico-cat grande" style="background:#ff9f0a">${ICO.carpeta}</span><h2>Copia en este computador</h2>
        <p>Guarda productos, historial y solicitudes en una carpeta local.</p></div>
      <div class="lista bloque">
        <div class="fila fila-dato sin-ico"><span class="fila-tit">Carpeta de copias</span><span class="valor">${soportaCarpeta() ? esc(K.carpeta?.name || 'Sin elegir') : 'Descargas'}</span></div>
        ${soportaCarpeta() ? `<button class="fila sin-ico fila-accion" type="button" data-accion="copia-carpeta"><span class="fila-txt">${K.carpeta ? 'Cambiar carpeta' : 'Elegir carpeta'}</span>${ICO.chev.replace('<svg', '<svg class="chev"')}</button>` : ''}
        <div class="fila fila-dato sin-ico"><span class="fila-tit">Última copia</span><span class="valor">${u ? esc(`${etiquetaDia(u)}, ${fmtHora.format(new Date(u))}`) : 'Nunca'}</span></div>
      </div>
      <p class="ayuda">${soportaCarpeta()
        ? 'Elige una carpeta, por ejemplo Documentos\\Inventario_Tornilleria\\copias. Cada copia crea 3 archivos: la copia completa (.json) y dos tablas para Excel (inventario e historial).'
        : 'Este navegador no permite elegir carpeta: los 3 archivos se guardarán en Descargas. Con Chrome o Edge en computador puedes elegir una carpeta fija.'}</p>
      <p class="error-txt" id="copia-msg" role="alert" ${K.ok ? 'style="color:var(--verde)"' : ''}>${esc(K.msg)}</p>

      <p class="etiqueta-seg" style="margin-top:28px">Restaurar</p>
      <div class="lista">
        ${r ? `<div class="fila fila-dato sin-ico"><span class="fila-tit">Archivo</span><span class="valor">${esc(r.nombre)}</span></div>
          <div class="fila fila-dato sin-ico"><span class="fila-tit">Contiene</span><span class="valor">${r.copia.productos?.length || 0} productos · ${r.copia.movimientos?.length || 0} movimientos · ${r.copia.solicitudes?.length || 0} solicitudes</span></div>
          <button class="fila sin-ico fila-peligro" type="button" data-accion="copia-restaurar">${r.confirmar ? 'Toca otra vez para restaurar' : 'Restaurar esta copia'}</button>`
          : '<button class="fila sin-ico fila-accion" type="button" data-accion="copia-elegir-archivo"><span class="fila-txt">Elegir archivo de copia (.json)…</span></button>'}
      </div>
      <p class="ayuda">${MODO_DEMO ? 'En modo de prueba la copia reemplaza los datos en memoria.' : 'Solo funciona en una base de datos vacía, por ejemplo un proyecto nuevo de Supabase después de ejecutar setup.sql. Así nunca se mezcla ni se borra información.'}</p>
      <input type="file" id="copia-archivo" accept=".json,application/json" hidden>
    </div>
    <div class="hoja-pie"><button class="btn btn-primario btn-ancho" type="button" data-accion="copia-guardar" ${K.guardando ? 'disabled' : ''}>${K.guardando ? 'Guardando…' : 'Guardar copia ahora'}</button></div>`);
}

async function elegirCarpeta() {
  try {
    const h = await window.showDirectoryPicker({ id: 'copias-almacen', mode: 'readwrite', startIn: 'documents' });
    await idbGuardar('carpeta', h);
    S.copia.carpeta = h; S.copia.msg = ''; pintarCopia();
  } catch (e) {
    if (e.name !== 'AbortError') { S.copia.msg = 'No se pudo usar esa carpeta. Elige otra.'; pintarCopia(); }
  }
}

function csvTexto(cabeceras, filas) {
  const celda = (v) => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + [cabeceras.join(';'), ...filas.map((f) => f.map(celda).join(';'))].join('\r\n');
}
const decimalCO = (n) => String(n ?? '').replace('.', ',');

async function guardarCopia() {
  const K = S.copia;
  if (K.guardando) return;
  K.guardando = true; K.msg = ''; K.ok = false;
  // Pedir permiso sobre la carpeta mientras el clic sigue "fresco"
  let carpeta = null;
  if (K.carpeta) {
    try {
      const op = { mode: 'readwrite' };
      if ((await K.carpeta.queryPermission(op)) === 'granted' || (await K.carpeta.requestPermission(op)) === 'granted') carpeta = K.carpeta;
    } catch { carpeta = null; }
  }
  pintarCopia();
  try {
    const datos = await api.exportarTodo();
    const ahora = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    const sello = `${ahora.getFullYear()}-${p2(ahora.getMonth() + 1)}-${p2(ahora.getDate())}_${p2(ahora.getHours())}${p2(ahora.getMinutes())}`;
    const copia = { app: 'inventario-tornilleria', version: 2, creada_en: ahora.toISOString(), origen: MODO_DEMO ? 'modo de prueba' : hostDe(CONFIG.SUPABASE_URL), ...datos };
    const porId = new Map(datos.productos.map((p) => [p.id_producto, p]));
    const archivos = [
      [`${CONFIG.NOMBRE_COPIAS}_${sello}.json`, JSON.stringify(copia, null, 1), 'application/json'],
      [`inventario_${sello}.csv`, csvTexto(
        ['Código', 'Tipo', 'Medida', 'Material', 'Hay', 'Unidad', 'Avisar cuando queden', 'Estado', 'Ubicación', 'Detalle'],
        datos.productos.map((p) => [p.id_producto, p.categoria, p.calibre_medida, p.material_acabado, decimalCO(p.stock_actual), p.unidad_medida,
          decimalCO(p.stock_minimo), ESTADO[estadoStock(p)].txt, p.ubicacion_almacen, p.descripcion])), 'text/csv'],
      [`historial_${sello}.csv`, csvTexto(
        ['N.º', 'Fecha', 'Movimiento', 'Código', 'Producto', 'Cantidad', 'Unidad', 'Quedaron', 'Registró', 'Orden de trabajo', 'Destino / origen', 'Nota'],
        datos.movimientos.map((m) => { const p = porId.get(m.id_producto) || {}; return [m.id_movimiento, new Date(m.fecha_hora).toLocaleString('es-CO'),
          m.tipo_movimiento === 'ENTRADA' ? 'Entró' : 'Salió', m.id_producto, `${p.categoria || ''} ${p.calibre_medida || ''}`.trim(), decimalCO(m.cantidad),
          p.unidad_medida, decimalCO(m.saldo_resultante), m.nombre_operario, m.orden_trabajo, m.referencia_destino, m.observaciones]; })), 'text/csv'],
    ];
    if (carpeta) {
      for (const [nombre, contenido] of archivos) {
        const fh = await carpeta.getFileHandle(nombre, { create: true });
        const w = await fh.createWritable();
        await w.write(contenido); await w.close();
      }
      K.msg = `Listo: 3 archivos guardados en la carpeta "${carpeta.name}".`;
    } else {
      for (const [nombre, contenido, tipo] of archivos) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([contenido], { type: `${tipo};charset=utf-8` }));
        a.download = nombre;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        await new Promise((r) => setTimeout(r, 400));
      }
      K.msg = 'Listo: 3 archivos enviados a la carpeta Descargas.';
    }
    try { localStorage.setItem(CLAVE_ULTIMA_COPIA, ahora.toISOString()); } catch { /* */ }
    K.ok = true;
  } catch (e) {
    K.msg = `No se pudo guardar la copia: ${e.message}`;
  }
  K.guardando = false;
  if (S.hoja === 'copia') pintarCopia();
  if (S.vista === 'inicio') pintarInicio();
}

async function leerArchivoCopia(archivo) {
  const K = S.copia;
  try {
    const copia = JSON.parse(await archivo.text());
    if (copia?.app !== 'inventario-tornilleria') throw new Error('Ese archivo no es una copia de esta app.');
    K.restaurar = { nombre: archivo.name, copia, confirmar: false }; K.msg = ''; K.ok = false;
  } catch (e) {
    K.restaurar = null; K.ok = false; K.msg = e instanceof SyntaxError ? 'El archivo está dañado o no es una copia (.json).' : e.message;
  }
  pintarCopia();
}
async function restaurarCopia() {
  const K = S.copia, r = K.restaurar;
  if (!r) return;
  if (!r.confirmar) { r.confirmar = true; pintarCopia(); return; }
  try {
    const n = await api.restaurarCopia(S.sesion.token, r.copia);
    K.restaurar = null; K.ok = true;
    K.msg = `Copia restaurada: ${n.productos} productos, ${n.movimientos} movimientos y ${n.solicitudes} solicitudes.`;
    await cargarDatos();
  } catch (e) {
    r.confirmar = false; K.ok = false; K.msg = e.message;
  }
  if (S.hoja === 'copia') pintarCopia();
}

/* ---------------------------------------------------------------------
   12) AJUSTES Y PERSONAS CON ACCESO
   --------------------------------------------------------------------- */
const AYUDA = [
  ['¿Cómo saco material del almacén?', 'En Inicio toca "Sacar material". Elige el producto, escribe cuánto vas a sacar y el número de la orden de trabajo. Revisa el resumen y toca "Confirmar". La app descuenta la cantidad sola.'],
  ['¿Cómo registro material que llegó?', 'En Inicio toca "Recibir material". Elige el producto, escribe cuánto llegó y, si quieres, de dónde viene (proveedor o factura). Al confirmar, la cantidad se suma.'],
  ['¿Qué significa "Quedan pocos"?', 'Cada producto tiene un número de aviso. Cuando la cantidad llega a ese número o baja de él, el producto aparece en "Hay que pedir" para que alguien haga la compra a tiempo.'],
  ['Me equivoqué en un registro, ¿qué hago?', 'Los registros no se borran, así siempre queda la historia completa. Para corregir, registra el movimiento contrario. Por ejemplo, si sacaste 5 de más, registra que recibiste 5 y escribe en la nota "Corrección".'],
  ['¿Cómo pido material si no soy del almacén?', 'Entra con tu PIN y toca "Pedir material". Elige el producto, la cantidad y la orden de trabajo. El almacén verá tu solicitud, la entregará y la verás como "Entregada" en la pestaña Solicitudes.'],
  ['¿Qué puede hacer cada perfil?', 'Almacén: saca y recibe material y entrega solicitudes. Compras: recibe material y ve lo que hay que pedir. Solicitudes: pide material al almacén. Administrador: todo, incluidas las personas, la conexión y las copias de seguridad.'],
  ['¿Por qué me pide un PIN?', 'El PIN deja tu nombre en cada movimiento y evita que otra persona registre a tu nombre. Si lo olvidas, pídele al administrador que te asigne uno nuevo.'],
];

function pintarAjustes() {
  const s = S.sesion, admin = esAdmin();
  $('#v-ajustes').innerHTML = `
    <div class="titulo"><h1>Ajustes</h1></div>
    <div class="lista">
      ${s ? `<div class="perfil">${avatar(s.nombre, 'yo')}<div><b>${esc(s.nombre)}</b><span>${esc(ROL[s.rol] || s.rol)} · ${esc(ROL_DESC[s.rol] || '')}</span></div></div>`
        : `<div class="perfil"><span class="avatar">${ICO.persona.replace('<svg', '<svg style="width:22px;height:22px"')}</span><div><b>No te has identificado</b><span>Puedes mirar, pero no registrar.</span></div></div>
           <button class="fila sin-ico fila-accion" type="button" data-accion="login"><span class="fila-txt">Identificarme</span>${ICO.chev.replace('<svg', '<svg class="chev"')}</button>`}
    </div>
    ${admin ? `<h3 class="lista-cab">Administración</h3>
    <div class="lista">
      <button class="fila" type="button" data-accion="nuevo-prod"><span class="ico-cat" style="background:var(--azul)">${ICO.mas}</span><span class="fila-txt"><span class="fila-tit">Agregar producto</span><span class="fila-sub">Una nueva medida o material</span></span>${ICO.chev.replace('<svg', '<svg class="chev"')}</button>
      <button class="fila" type="button" data-accion="operarios"><span class="ico-cat" style="background:#8e8e93">${ICO.personas}</span><span class="fila-txt"><span class="fila-tit">Personas con acceso</span><span class="fila-sub">Almacén, compras y solicitudes con su PIN</span></span>${ICO.chev.replace('<svg', '<svg class="chev"')}</button>
    </div>` : ''}
    ${admin || MODO_DEMO ? `<h3 class="lista-cab">Datos</h3>
    <div class="lista">
      <button class="fila" type="button" data-accion="conexion"><span class="ico-cat" style="background:#30b0c7">${ICO.baseDatos}</span><span class="fila-txt"><span class="fila-tit">Conexión a la base de datos</span>
        <span class="fila-sub">${MODO_DEMO ? 'Modo de prueba · sin conectar' : `Conectado · ${esc(hostDe(CONFIG.SUPABASE_URL))}`}</span></span>${ICO.chev.replace('<svg', '<svg class="chev"')}</button>
      ${admin ? `<button class="fila" type="button" data-accion="copia"><span class="ico-cat" style="background:#ff9f0a">${ICO.carpeta}</span><span class="fila-txt"><span class="fila-tit">Copia de seguridad</span>
        <span class="fila-sub">${ultimaCopia() ? `Última: ${esc(haceCuanto(ultimaCopia()))}` : 'Nunca se ha guardado'}</span></span>${ICO.chev.replace('<svg', '<svg class="chev"')}</button>` : ''}
    </div>` : ''}
    <h3 class="lista-cab">Ayuda</h3>
    <div class="lista">${AYUDA.map(([q, r]) => `<details class="fila"><summary>${esc(q)}${ICO.chev.replace('<svg', '<svg class="chev"')}</summary><p>${esc(r)}</p></details>`).join('')}</div>
    ${MODO_DEMO ? `<p class="nota demo" style="margin-top:20px"><b>Modo de prueba.</b> Los datos se borran al recargar la página. ${NOTA_PIN_DEMO}</p>` : ''}
    ${s ? '<div class="lista" style="margin-top:28px"><button class="fila fila-peligro sin-ico" type="button" data-accion="salir">Cerrar sesión</button></div>' : ''}
    <p class="pie-app">Almacén · Tornillería${MODO_DEMO ? ' · modo de prueba' : ''}</p>`;
}

async function abrirOperarios() {
  if (!esAdmin()) return;
  S.op = { vista: 'lista', lista: S.op?.lista || [], id: null, cambioPin: false, cambioNombre: false, confirmar: false, nuevo: { nombre: '', pin: '', rol: 'operario' }, error: '' };
  pintarOperarios();
  await cargarOperarios();
}
async function cargarOperarios() {
  try { S.op.lista = await api.adminListarOperarios(S.sesion.token); if (S.hoja === 'op') pintarOperarios(); } catch (e) { manejarError(e); }
}
function pintarOperarios() {
  const O = S.op;
  const chev = ICO.chev.replace('<svg', '<svg class="chev"');
  if (O.vista === 'lista') {
    abrirHoja('op', `${navHoja('Personas con acceso', { izq: '', der: 'Listo', derAccion: 'cerrar-hoja' })}
      <div class="hoja-cuerpo">
        <div class="lista"><button class="fila fila-accion" type="button" data-accion="op-nueva"><span class="ico-cat" style="background:var(--azul)">${ICO.mas}</span><span class="fila-txt"><span class="fila-tit">Agregar persona</span></span></button></div>
        <h3 class="lista-cab">Personas</h3>
        <div class="lista">${O.lista.length ? O.lista.map((o) => `<button class="fila" type="button" data-accion="op-ver" data-id="${esc(o.id_operario)}">
            ${avatar(o.nombre, o.id_operario === S.sesion.id_operario ? 'yo' : '')}
            <span class="fila-txt"><span class="fila-tit">${esc(o.nombre)}</span><span class="fila-sub">${esc(ROL[o.rol] || o.rol)}</span></span>
            ${!o.activo ? '<span class="chip inactivo">Sin acceso</span>' : o.bloqueado_hasta ? '<span class="chip bloqueado">Bloqueado</span>' : ''}${chev}</button>`).join('')
          : '<div class="cargando">Cargando…</div>'}</div>
        <p class="ayuda">Cada persona entra con su nombre y un PIN de 4 a 8 números. Los movimientos quedan registrados a su nombre.</p>
      </div>`);
  } else if (O.vista === 'nueva') {
    abrirHoja('op', `${navHoja('Nueva persona', { izq: 'Atrás', izqAccion: 'op-lista' })}
      <div class="hoja-cuerpo">
        <div class="grupo">
          <label class="campo"><span>Nombre completo</span><input data-op="nombre" value="${esc(O.nuevo.nombre)}" placeholder="Ej. María Gómez" autocomplete="off"></label>
          <label class="campo"><span>PIN (de 4 a 8 números)</span><input data-op="pin" type="password" inputmode="numeric" maxlength="8" value="${esc(O.nuevo.pin)}" autocomplete="new-password"></label>
        </div>
        <p class="etiqueta-seg">Perfil</p>
        ${segmentoRoles(O.nuevo.rol, 'op-nuevo-rol')}
        <p class="ayuda">${esc(ROL_DESC[O.nuevo.rol])}.</p>
        <p class="ayuda">Usa un PIN que no sea fácil de adivinar (evita 1234 o 1111). Se guarda cifrado; nadie podrá volver a verlo.</p>
        <p class="error-txt" id="op-err" role="alert">${esc(O.error)}</p>
      </div>
      <div class="hoja-pie"><button class="btn btn-primario btn-ancho" type="button" data-accion="op-crear">Agregar persona</button></div>`);
  } else if (O.vista === 'persona') {
    const o = O.lista.find((x) => x.id_operario === O.id);
    if (!o) { O.vista = 'lista'; pintarOperarios(); return; }
    const yo = o.id_operario === S.sesion.id_operario;
    abrirHoja('op', `${navHoja(o.nombre, { izq: 'Atrás', izqAccion: 'op-lista' })}
      <div class="hoja-cuerpo">
        <div class="detalle-hero">${avatar(o.nombre, `grande${yo ? ' yo' : ''}`)}<h2 style="margin-top:12px">${esc(o.nombre)}</h2>
          <p>${esc(ROL[o.rol] || o.rol)}${!o.activo ? ' · sin acceso' : ''}${o.bloqueado_hasta ? ` · bloqueado hasta las ${esc(fmtHora.format(new Date(o.bloqueado_hasta)))}` : ''}</p></div>
        ${yo ? '' : `<p class="etiqueta-seg">Perfil</p>${segmentoRoles(o.rol, 'op-rol')}<p class="ayuda">${esc(ROL_DESC[o.rol] || '')}.</p>`}
        ${O.cambioNombre ? `<div class="grupo bloque">
            <label class="campo"><span>Nombre completo</span><input data-op="nombreNuevo" value="${esc(o.nombre)}" autocomplete="off"></label>
          </div>
          <div class="dos-botones" style="margin-top:12px"><button class="btn" type="button" data-accion="op-nombre-cancelar">Cancelar</button><button class="btn btn-primario" type="button" data-accion="op-nombre-guardar">Guardar nombre</button></div>` : ''}
        ${O.cambioPin ? `<div class="grupo bloque">
            <label class="campo"><span>Nuevo PIN (de 4 a 8 números)</span><input data-op="pinNuevo" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password"></label>
          </div>
          <div class="dos-botones" style="margin-top:12px"><button class="btn" type="button" data-accion="op-pin-cancelar">Cancelar</button><button class="btn btn-primario" type="button" data-accion="op-pin-guardar">Guardar PIN</button></div>`
          : `<div class="lista bloque">
            <button class="fila sin-ico fila-accion" type="button" data-accion="op-pin"><span class="fila-txt">Cambiar PIN${o.bloqueado_hasta ? ' y desbloquear' : ''}</span>${ICO.chev.replace('<svg', '<svg class="chev"')}</button>
            ${O.cambioNombre ? '' : `<button class="fila sin-ico fila-accion" type="button" data-accion="op-nombre"><span class="fila-txt">Cambiar nombre</span>${ICO.chev.replace('<svg', '<svg class="chev"')}</button>`}
            ${yo ? '' : `<button class="fila sin-ico ${o.activo ? 'fila-peligro' : 'fila-accion'}" type="button" data-accion="op-activo" style="justify-content:flex-start">${o.activo ? (O.confirmar ? 'Toca otra vez para quitar el acceso' : 'Quitar acceso') : 'Devolver acceso'}</button>`}
          </div>`}
        <p class="ayuda">${yo ? 'No puedes quitarte el acceso ni los permisos a ti mismo.' : 'Quitar el acceso no borra a la persona: sus movimientos siguen en el historial.'}</p>
        <p class="error-txt" id="op-err" role="alert">${esc(O.error)}</p>
      </div>`);
    if (O.cambioPin) setTimeout(() => $('[data-op="pinNuevo"]')?.focus(), 60);
  }
}
function segmentoRoles(actual, accion) {
  return `<div class="segmentos" style="margin:0">${['operario', 'compras', 'solicitante', 'admin'].map((r) =>
    `<button class="seg${actual === r ? ' activo' : ''}" type="button" data-accion="${accion}" data-rol="${r}">${ROL[r]}</button>`).join('')}</div>`;
}
async function actualizarOperario(cambios, msg) {
  const O = S.op;
  try {
    await api.adminActualizarOperario(S.sesion.token, O.id, cambios);
    O.cambioPin = false; O.cambioNombre = false; O.confirmar = false; O.error = '';
    aviso(msg, 'ok');
    await cargarOperarios();
    pintarOperarios();
  } catch (e) {
    O.error = e.message;
    if (e.hint === 'SESION_INVALIDA') manejarError(e); else pintarOperarios();
  }
}

/* ---------------------------------------------------------------------
   13) CARGA DE DATOS Y TIEMPO REAL
   --------------------------------------------------------------------- */
async function cargarDatos() {
  try {
    const [productos, recientes, solicitudes] = await Promise.all([
      api.listarProductos(), api.listarMovimientos({ limite: 6 }), api.listarSolicitudes(),
    ]);
    S.productos = productos; S.recientes = recientes; S.solicitudes = solicitudes;
    pintarBadgeSolicitudes();
    if (S.vista !== 'historial') pintarVista();
    if (S.hoja === 'mov' && S.mov?.paso === 'material') pintarListaMaterial();
  } catch (e) {
    manejarError(e);
  }
}
function estadoConexion(e) {
  $('#pill-demo').hidden = e !== 'demo';
}
const alCambiarDatos = debounce(() => {
  cargarDatos();
  if (S.vista === 'historial') cargarHistorial();
}, 400);

/* ---------------------------------------------------------------------
   14) ACCIONES (clics) Y EVENTOS
   --------------------------------------------------------------------- */
const ACCIONES = {
  'ir': (d) => mostrarVista(d.vista),
  'login': () => abrirLogin(),
  'salir': () => cerrarSesion('Cerraste sesión.'),
  'cerrar-hoja': () => cerrarHoja(),
  'ver-prod': (d) => abrirProducto(d.id),
  'ver-reponer': () => { S.pf = { q: '', cat: 'Todos', reponer: true }; $('#p-q').value = ''; mostrarVista('productos'); },
  'hist-prod': (d) => { cerrarHoja(); S.hf.id = d.id; mostrarVista('historial'); },
  'flujo': (d) => iniciarFlujo(d.tipo, d.id),
  'nuevo-prod': () => abrirFormProducto(),
  'editar-prod': (d) => abrirFormProducto(d.id),
  'operarios': () => abrirOperarios(),

  // Identificarse
  'login-elegir': (d) => { Object.assign(S.login, { paso: 'pin', id: d.id, nombre: d.nombre, pin: '', error: '' }); pintarPin(); },
  'login-volver': () => abrirLogin(),
  'pin-tecla': (d) => teclaPin(d.k),
  'pin-entrar': () => entrarPin(),

  // Productos
  'p-cat': (d) => { S.pf.cat = d.cat; pintarProductos(); },

  // Historial
  'h-tipo': (d) => { S.hf.tipo = d.tipo; cargarHistorial(); },
  'h-mas': () => { const f = $('#h-filtros'); f.hidden = !f.hidden; $('#h-mas').textContent = f.hidden ? 'Más filtros' : 'Ocultar filtros'; },
  'h-limpiar': () => { S.hf = { tipo: '', q: '', id: '', desde: '', hasta: '' }; $('#h-q').value = ''; $('#h-desde').value = ''; $('#h-hasta').value = ''; cargarHistorial(); },
  'h-quitar-prod': () => { S.hf.id = ''; cargarHistorial(); },
  'h-csv': () => exportarCSV(),

  // Flujo sacar / recibir
  'm-cat': (d) => { S.mov.cat = d.cat; pintarListaMaterial(); },
  'm-elegir': (d) => { Object.assign(S.mov, { id: d.id, paso: 'cantidad', cantidad: '' }); pintarFlujo(); },
  'm-atras': () => pasoAnterior(),
  'm-continuar': () => pasoSiguiente(),
  'm-mas': () => cambiarCantidad(1),
  'm-menos': () => cambiarCantidad(-1),
  'm-confirmar': () => confirmarMovimiento(),
  'm-otro': () => iniciarFlujo(S.mov.tipo),

  // Producto (admin)
  'pf-cat': (d) => { S.prod.categoria = d.v; S.prod.dupOk = false; pintarFormProducto(); },
  'pf-uni': (d) => { S.prod.unidad = d.v; pintarFormProducto(); },
  'pf-codigo': () => { S.prod.editarCodigo = true; S.prod.codigoManual = true; pintarFormProducto(); setTimeout(() => $('[data-pf="codigo"]')?.focus(), 60); },
  'pf-guardar': () => guardarProducto(),

  // Personas (admin)
  'op-lista': () => { Object.assign(S.op, { vista: 'lista', error: '', cambioPin: false, confirmar: false }); pintarOperarios(); },
  'op-nueva': () => { Object.assign(S.op, { vista: 'nueva', error: '', nuevo: { nombre: '', pin: '', admin: false } }); pintarOperarios(); },
  'op-ver': (d) => { Object.assign(S.op, { vista: 'persona', id: d.id, error: '', cambioPin: false, confirmar: false }); pintarOperarios(); },
  'op-pin': () => { S.op.cambioPin = true; S.op.error = ''; pintarOperarios(); },
  'op-pin-cancelar': () => { S.op.cambioPin = false; S.op.error = ''; pintarOperarios(); },
  'op-pin-guardar': () => {
    const pin = ($('[data-op="pinNuevo"]')?.value || '').trim();
    if (!/^\d{4,8}$/.test(pin)) { $('#op-err').textContent = 'El PIN debe tener de 4 a 8 números.'; return; }
    actualizarOperario({ pin }, 'PIN actualizado');
  },
  'op-rol': (d) => {
    const o = S.op.lista.find((x) => x.id_operario === S.op.id);
    if (o && o.rol !== d.rol) actualizarOperario({ rol: d.rol }, `Ahora es ${ROL[d.rol]}`);
  },
  'op-nuevo-rol': (d) => { S.op.nuevo.rol = d.rol; pintarOperarios(); },
  'op-nombre': () => { S.op.cambioNombre = true; S.op.error = ''; pintarOperarios(); setTimeout(() => $('[data-op="nombreNuevo"]')?.select(), 60); },
  'op-nombre-cancelar': () => { S.op.cambioNombre = false; S.op.error = ''; pintarOperarios(); },
  'op-nombre-guardar': () => {
    const nombre = ($('[data-op="nombreNuevo"]')?.value || '').trim();
    if (nombre.length < 3) { $('#op-err').textContent = 'Escribe el nombre completo.'; return; }
    actualizarOperario({ nombre }, 'Nombre actualizado');
  },

  // Solicitudes
  's-estado': (d) => { S.sfEstado = d.estado; pintarSolicitudes(); },
  'ver-sol': (d) => { S.sol = null; abrirSolicitud(d.id); },
  'sol-entregar': () => accionSolicitud('ENTREGAR'),
  'sol-rechazar': () => { S.sol.rechazar = true; S.sol.error = ''; abrirSolicitud(S.sol.id); },
  'sol-rechazar-no': () => { S.sol.rechazar = false; S.sol.error = ''; abrirSolicitud(S.sol.id); },
  'sol-rechazar-si': () => accionSolicitud('RECHAZAR'),
  'sol-cancelar': () => {
    if (!S.sol.cancelar) { S.sol.cancelar = true; abrirSolicitud(S.sol.id); return; }
    accionSolicitud('CANCELAR');
  },

  // Conexión y copia de seguridad
  'conexion': () => { if (esAdmin() || MODO_DEMO) abrirConexion(); },
  'cx-probar': () => probarConexionUI(),
  'cx-guardar': () => guardarConexion(),
  'cx-quitar': () => quitarConexion(),
  'copia': () => abrirCopia(),
  'copia-carpeta': () => elegirCarpeta(),
  'copia-guardar': () => guardarCopia(),
  'copia-elegir-archivo': () => $('#copia-archivo')?.click(),
  'copia-restaurar': () => restaurarCopia(),
  'op-activo': () => {
    const o = S.op.lista.find((x) => x.id_operario === S.op.id);
    if (o.activo && !S.op.confirmar) { S.op.confirmar = true; pintarOperarios(); return; }
    actualizarOperario({ activo: !o.activo }, o.activo ? 'Acceso quitado' : 'Acceso devuelto');
  },
  'op-crear': async () => {
    const N = S.op.nuevo, err = $('#op-err');
    N.nombre = N.nombre.trim();
    if (N.nombre.length < 3) { err.textContent = 'Escribe el nombre completo.'; return; }
    if (!/^\d{4,8}$/.test(N.pin)) { err.textContent = 'El PIN debe tener de 4 a 8 números.'; return; }
    try {
      await api.adminCrearOperario(S.sesion.token, { nombre: N.nombre, pin: N.pin, rol: N.rol });
      aviso(`${primerNombre(N.nombre)} ya puede entrar`, 'ok');
      S.op.vista = 'lista';
      await cargarOperarios();
      pintarOperarios();
    } catch (e) { manejarError(e, err); }
  },
};

function cambiarCantidad(dir) {
  const M = S.mov, p = prodPorId(M.id);
  const paso = p.unidad_medida === 'Kilogramo' ? 0.5 : 1;
  let v = num(M.cantidad); if (!Number.isFinite(v)) v = 0;
  v = Math.max(0, redondear3(v + dir * paso));
  if (M.tipo === 'SALIDA') v = Math.min(v, Number(p.stock_actual));
  M.cantidad = v ? fmtN(v).replace(/\./g, '') : '';
  const inp = $('#m-cant'); if (inp) inp.value = M.cantidad;
  actualizarCantidad();
}

function enlazarEventos() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-accion]');
    if (!el || !el.dataset.accion) return;
    const fn = ACCIONES[el.dataset.accion];
    if (fn) { e.preventDefault(); fn(el.dataset, el); }
  });

  // Entradas de texto dentro de los paneles
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'm-q') { S.mov.q = t.value; pintarListaMaterial(); }
    else if (t.id === 'm-cant') { t.value = t.value.replace(/[^\d.,]/g, ''); S.mov.cantidad = t.value; actualizarCantidad(); }
    else if (t.dataset.m && S.mov) { S.mov[t.dataset.m] = t.value; if (t.dataset.m === 'ot') { const er = $('#m-err'); if (er) er.textContent = ''; } }
    else if (t.dataset.pf && S.prod) {
      if (t.dataset.pf === 'codigo') t.value = t.value.toUpperCase().replace(/\s+/g, '-');
      S.prod[t.dataset.pf] = t.value; S.prod.dupOk = false;
      if (t.dataset.pf === 'calibre' || t.dataset.pf === 'material') sugerirCodigo();
    }
    else if (t.dataset.cx && S.conexion) { S.conexion[t.dataset.cx] = t.value.trim(); S.conexion.ok = false; const b = $('[data-accion="cx-guardar"]'); if (b) b.disabled = true; }
    else if (t.dataset.op && S.op) {
      if (t.dataset.op === 'pin' || t.dataset.op === 'pinNuevo') t.value = t.value.replace(/\D/g, '').slice(0, 8);
      if (t.dataset.op in S.op.nuevo) S.op.nuevo[t.dataset.op] = t.value;
    }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.pfCheck && S.prod) S.prod[t.dataset.pfCheck] = t.checked;
    if (t.id === 'copia-archivo' && t.files?.[0] && S.copia) leerArchivoCopia(t.files[0]);
  });
  document.addEventListener('keydown', (e) => {
    if (!hojaEl().open) return;
    if (S.hoja === 'login' && S.login?.paso === 'pin') {
      if (/^\d$/.test(e.key)) { e.preventDefault(); teclaPin(e.key); }
      else if (e.key === 'Backspace') { e.preventDefault(); teclaPin('borrar'); }
      else if (e.key === 'Enter') { e.preventDefault(); entrarPin(); }
    } else if (e.key === 'Enter' && S.hoja === 'mov' && e.target.tagName === 'INPUT' && e.target.id !== 'm-q') {
      e.preventDefault(); pasoSiguiente();
    }
  });

  // Cerrar el panel tocando fuera; limpiar estado al cerrarlo
  hojaEl().addEventListener('click', (e) => { if (e.target === hojaEl()) cerrarHoja(); });
  hojaEl().addEventListener('close', () => {
    if (hojaEl().open) return; // se reabrió con otro contenido
    if (S.hoja === 'login' && !S.login?.ok) S.pendiente = null;
    S.hoja = null; S.login = null; S.mov = null; S.prod = null; S.sol = null; S.copia = null; S.conexion = null;
  });

  // Productos
  $('#p-q').addEventListener('input', debounce((e) => { S.pf.q = e.target.value; pintarProductos(); }, 120));
  $('#p-reponer').addEventListener('change', (e) => { S.pf.reponer = e.target.checked; pintarProductos(); });

  // Historial
  $('#h-q').addEventListener('input', debounce((e) => { S.hf.q = e.target.value; pintarHistorial(); }, 150));
  $('#h-prod').addEventListener('change', (e) => { S.hf.id = e.target.value; cargarHistorial(); });
  $('#h-desde').addEventListener('change', (e) => { S.hf.desde = e.target.value; cargarHistorial(); });
  $('#h-hasta').addEventListener('change', (e) => { S.hf.hasta = e.target.value; cargarHistorial(); });

  window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (v !== S.vista) mostrarVista(v); });

  // Perfil
  $('#btn-perfil').addEventListener('click', () => { if (S.sesion) mostrarVista('ajustes'); else abrirLogin(); });
}

function pintarIconosFijos() {
  const tabs = { inicio: ['inicio', 'Inicio'], productos: ['productos', 'Productos'], solicitudes: ['solicitudes', 'Solicitudes'], historial: ['historial', 'Historial'], ajustes: ['ajustes', 'Ajustes'] };
  for (const [v, [ico, txt]] of Object.entries(tabs)) $(`#tab-${v}`).innerHTML = `${ICO[ico]}<span>${txt}</span>`;
  $('#ico-buscar-p').outerHTML = ICO.buscar;
  $('#ico-buscar-h').outerHTML = ICO.buscar;
  $('#p-nuevo').innerHTML = ICO.mas;
  $('#s-nueva').innerHTML = ICO.mas;
}

/* ---------------------------------------------------------------------
   15) INICIO DE LA APLICACIÓN
   --------------------------------------------------------------------- */
async function iniciar() {
  pintarIconosFijos();
  if (MODO_DEMO) {
    api = crearApiDemo();
  } else if (!window.supabase?.createClient) {
    $('#main').innerHTML = '<div class="error-pantalla"><h1>Sin conexión</h1><p>No se pudo cargar la app. Revisa el internet y vuelve a abrir la página.</p></div>';
    return;
  } else {
    api = crearApiSupabase();
  }

  enlazarEventos();
  vigilarInactividad();

  const guardada = leerSesionGuardada();
  let sesion = null;
  if (guardada?.token) {
    try { const s = await api.sesionActual(guardada.token); sesion = s ? { ...s, token: guardada.token } : null; } catch { sesion = null; }
  }
  establecerSesion(sesion);

  await cargarDatos();
  api.suscribir(alCambiarDatos, estadoConexion);
  mostrarVista((location.hash || '#inicio').slice(1));
}

document.addEventListener('DOMContentLoaded', iniciar);
