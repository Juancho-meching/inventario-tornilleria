/* =====================================================================
   Inventario de Tornillería — api.js
   Utilidades y capa de datos (Supabase o modo de prueba en memoria).
   Normalmente no necesita modificar este archivo: la configuración está en config.js
   ===================================================================== */
'use strict';

const MODO_DEMO = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY;
const UNIDAD_CORTA = { 'Unidad': 'und', 'Caja x 100': 'cj', 'Kilogramo': 'kg' };
const PREFIJO_CAT = { Tornillo: 'TOR', Resorte: 'RES', Puntilla: 'PUN' };
const CLAVE_SESION = 'inv-tornilleria.sesion';

/* ---------------------------------------------------------------------
   2) UTILIDADES
   --------------------------------------------------------------------- */
class ApiError extends Error {
  constructor(mensaje, hint) { super(mensaje); this.hint = hint || ''; }
}
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 3 });
const fmtN = (n) => nf.format(Number(n) || 0);
const df = new Intl.DateTimeFormat('es-CO', { dateStyle: 'short', timeStyle: 'short' });
const fmtFecha = (iso) => df.format(new Date(iso));
const quitarTildes = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = (s) => quitarTildes(s).toLowerCase().replace(/[\s"'”″]+/g, '');
const tokens = (q) => quitarTildes(q).toLowerCase().split(/\s+/).map((t) => t.replace(/["'”″]/g, '')).filter(Boolean);
const coincide = (texto, q) => { const h = norm(texto); return tokens(q).every((t) => h.includes(t)); };
const unidadCorta = (u) => UNIDAD_CORTA[u] || u;
const redondear3 = (n) => Math.round(Number(n) * 1000) / 1000;

function estadoStock(p) {
  if (p.activo === false) return 'inactivo';
  const s = Number(p.stock_actual), m = Number(p.stock_minimo);
  if (s <= 0) return 'agotado';
  if (s <= m) return 'bajo';
  return 'ok';
}
const ETIQUETA_ESTADO = { ok: 'OK', bajo: 'Reponer', agotado: 'Agotado', inactivo: 'Inactiva' };

function debounce(fn, ms) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
function leerSesionGuardada() {
  try { return JSON.parse(sessionStorage.getItem(CLAVE_SESION) || 'null'); } catch { return null; }
}
function guardarSesion(s) {
  try { s ? sessionStorage.setItem(CLAVE_SESION, JSON.stringify(s)) : sessionStorage.removeItem(CLAVE_SESION); } catch { /* sin almacenamiento */ }
}

/* ---------------------------------------------------------------------
   3) CAPA DE DATOS — Supabase
   --------------------------------------------------------------------- */
function crearApiSupabase() {
  const sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const chk = ({ data, error }) => {
    if (error) {
      const msg = /Failed to fetch|NetworkError/i.test(error.message)
        ? 'Sin conexión con la base de datos. Revise internet.'
        : error.message;
      throw new ApiError(msg, error.hint);
    }
    return data;
  };
  const rpc = async (fn, args) => chk(await sb.rpc(fn, args));

  return {
    async listarProductos() {
      return chk(await sb.from('productos').select('*').order('categoria').order('id_producto'));
    },
    async listarMovimientos(f = {}) {
      let q = sb.from('movimientos')
        .select('*, productos(categoria, calibre_medida, material_acabado, unidad_medida)')
        .order('fecha_hora', { ascending: false })
        .order('id_movimiento', { ascending: false })
        .limit(f.limite || CONFIG.LIMITE_KARDEX);
      if (f.id_producto) q = q.eq('id_producto', f.id_producto);
      if (f.tipo) q = q.eq('tipo_movimiento', f.tipo);
      if (f.desde) q = q.gte('fecha_hora', f.desde);
      if (f.hasta) q = q.lt('fecha_hora', f.hasta);
      return chk(await q);
    },
    listarOperarios: () => rpc('listar_operarios'),
    iniciarSesion: (id, pin) => rpc('iniciar_sesion', { p_id_operario: id, p_pin: pin }),
    sesionActual: (token) => rpc('sesion_actual', { p_token: token }),
    cerrarSesion: (token) => rpc('cerrar_sesion', { p_token: token }),
    registrarMovimiento: (token, d) => rpc('registrar_movimiento', {
      p_token: token, p_id_producto: d.id_producto, p_tipo_movimiento: d.tipo, p_cantidad: d.cantidad,
      p_orden_trabajo: d.orden_trabajo || null, p_referencia_destino: d.referencia_destino || null,
      p_observaciones: d.observaciones || null,
    }),
    crearProducto: (token, d) => rpc('crear_producto', {
      p_token: token, p_id_producto: d.id_producto, p_categoria: d.categoria,
      p_calibre_medida: d.calibre_medida, p_material_acabado: d.material_acabado,
      p_unidad_medida: d.unidad_medida, p_stock_minimo: d.stock_minimo,
      p_ubicacion_almacen: d.ubicacion_almacen || null, p_descripcion: d.descripcion || null,
      p_stock_inicial: d.stock_inicial || 0,
    }),
    actualizarProducto: (token, d) => rpc('actualizar_producto', {
      p_token: token, p_id_producto: d.id_producto, p_calibre_medida: d.calibre_medida,
      p_material_acabado: d.material_acabado, p_stock_minimo: d.stock_minimo,
      p_ubicacion_almacen: d.ubicacion_almacen || null, p_descripcion: d.descripcion || null,
      p_activo: d.activo,
    }),
    adminListarOperarios: (token) => rpc('admin_listar_operarios', { p_token: token }),
    adminCrearOperario: (token, d) => rpc('admin_crear_operario', {
      p_token: token, p_nombre: d.nombre, p_pin: d.pin, p_rol: d.rol,
    }),
    adminActualizarOperario: (token, id, cambios) => rpc('admin_actualizar_operario', {
      p_token: token, p_id_operario: id, p_pin_nuevo: cambios.pin ?? null,
      p_rol: cambios.rol ?? null, p_activo: cambios.activo ?? null, p_nombre: cambios.nombre ?? null,
    }),

    // Solicitudes
    async listarSolicitudes() {
      return chk(await sb.from('solicitudes')
        .select('*, productos(categoria, calibre_medida, material_acabado, unidad_medida, stock_actual)')
        .order('creada_en', { ascending: false }).limit(500));
    },
    crearSolicitud: (token, d) => rpc('crear_solicitud', {
      p_token: token, p_id_producto: d.id_producto, p_cantidad: d.cantidad, p_orden_trabajo: d.orden_trabajo,
      p_destino: d.destino || null, p_nota: d.nota || null,
    }),
    atenderSolicitud: (token, id, accion, motivo) => rpc('atender_solicitud', { p_token: token, p_id_solicitud: id, p_accion: accion, p_motivo: motivo || null }),
    cancelarSolicitud: (token, id) => rpc('cancelar_solicitud', { p_token: token, p_id_solicitud: id }),

    // Copia de seguridad: descarga todo, de 1000 en 1000 filas
    async exportarTodo() {
      const todo = async (tabla, orden) => {
        const filas = [];
        for (let desde = 0; ; desde += 1000) {
          const lote = chk(await sb.from(tabla).select('*').order(orden).range(desde, desde + 999));
          filas.push(...lote);
          if (lote.length < 1000) return filas;
        }
      };
      return {
        productos: await todo('productos', 'id_producto'),
        movimientos: await todo('movimientos', 'id_movimiento'),
        solicitudes: await todo('solicitudes', 'id_solicitud'),
      };
    },
    restaurarCopia: (token, copia) => rpc('restaurar_copia', { p_token: token, p_copia: copia }),

    suscribir(alCambiar, alEstado) {
      sb.channel('inventario-en-vivo')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'productos' }, alCambiar)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'movimientos' }, alCambiar)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'solicitudes' }, alCambiar)
        .subscribe((estado) => alEstado(estado === 'SUBSCRIBED' ? 'on' : 'off'));
    },
  };
}

/* Prueba una URL y clave antes de guardarlas en la pantalla de Conexión. */
async function probarConexion(url, key) {
  url = String(url || '').trim().replace(/\/+$/, '');
  key = String(key || '').trim();
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(url)) throw new ApiError('La URL debe verse así: https://abcdefgh.supabase.co');
  if (/^sb_secret_/i.test(key)) throw new ApiError('Esa es la clave SECRETA. Use la clave pública (anon o publishable).');
  try {
    const p = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (p.role === 'service_role') throw new ApiError('Esa es la clave service_role (secreta). Use la clave pública "anon".');
  } catch (e) { if (e instanceof ApiError) throw e; /* no es JWT: puede ser sb_publishable_ */ }
  if (!window.supabase?.createClient) throw new ApiError('No se pudo cargar el conector de Supabase. Revise internet.');
  const sb = window.supabase.createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const r1 = await sb.from('productos').select('id_producto', { count: 'exact', head: true });
  if (r1.error) {
    const m = r1.error.message || '';
    if (/Failed to fetch|NetworkError/i.test(m)) throw new ApiError('No hay conexión con esa URL. Revise la dirección y el internet.');
    if (/Invalid API key|JWT|apikey/i.test(m)) throw new ApiError('La clave no es válida para ese proyecto.');
    if (/relation|does not exist|schema cache/i.test(m)) throw new ApiError('La conexión funciona, pero falta ejecutar setup.sql en ese proyecto.');
    throw new ApiError(m);
  }
  const r2 = await sb.rpc('listar_operarios');
  if (r2.error) throw new ApiError('La conexión funciona, pero falta ejecutar la versión actual de setup.sql.');
  return { url, key, productos: r1.count ?? 0, personas: (r2.data || []).length };
}

/* ---------------------------------------------------------------------
   4) CAPA DE DATOS — MODO DEMOSTRACIÓN (en memoria, mismas reglas)
   --------------------------------------------------------------------- */
const SEMILLA = [
  // [código, categoría, calibre/medida, material/acabado, unidad, stock final, mínimo, ubicación, descripción]
  ['TOR-M6X20-INOX', 'Tornillo', 'M6 x 20 mm', 'Acero inoxidable A2', 'Caja x 100', 14, 5, 'E1-G01', 'Cabeza hexagonal DIN 933'],
  ['TOR-M8X30-G88', 'Tornillo', 'M8 x 30 mm', 'Acero grado 8.8 zincado', 'Caja x 100', 3, 4, 'E1-G02', 'Cabeza hexagonal, rosca completa DIN 933'],
  ['TOR-M10X50-G88', 'Tornillo', 'M10 x 50 mm', 'Acero grado 8.8', 'Caja x 100', 6, 3, 'E1-G03', 'Cabeza hexagonal DIN 931'],
  ['TOR-14X2-GALV', 'Tornillo', '1/4" x 2"', 'Galvanizado', 'Unidad', 420, 200, 'E1-G04', 'Hexagonal UNC grado 5'],
  ['TOR-38X112-AC', 'Tornillo', '3/8" x 1-1/2"', 'Acero al carbono', 'Unidad', 0, 100, 'E1-G05', 'Hexagonal UNC grado 2'],
  ['TOR-DRY6X1-FOS', 'Tornillo', '#6 x 1"', 'Acero fosfatado', 'Caja x 100', 25, 10, 'E2-G01', 'Drywall punta aguda'],
  ['TOR-AUT10X34-ZN', 'Tornillo', '#10 x 3/4"', 'Acero zincado', 'Caja x 100', 8, 10, 'E2-G02', 'Autoperforante punta broca, cabeza hexagonal'],
  ['TOR-EST316X1-ZN', 'Tornillo', '3/16" x 1"', 'Acero zincado', 'Unidad', 950, 300, 'E2-G03', 'Tornillo estufa cabeza redonda con tuerca'],
  ['RES-C2X50-TEMP', 'Resorte', 'Alambre 2 mm x L50 mm x Ø ext 15 mm', 'Acero templado (cuerda de piano)', 'Unidad', 180, 50, 'E3-G01', 'Compresión, extremos cerrados y esmerilados'],
  ['RES-C1X25-INOX', 'Resorte', 'Alambre 1 mm x L25 mm x Ø ext 8 mm', 'Acero inoxidable 302', 'Unidad', 40, 60, 'E3-G02', 'Compresión'],
  ['RES-E15X80-GALV', 'Resorte', 'Alambre 1.5 mm x L80 mm x Ø ext 12 mm', 'Galvanizado', 'Unidad', 95, 30, 'E3-G03', 'Extensión con ganchos'],
  ['RES-T3X90-TEMP', 'Resorte', 'Alambre 3 mm x 90° x 6 espiras', 'Acero templado', 'Unidad', 12, 20, 'E3-G04', 'Torsión, patas rectas'],
  ['PUN-1C16-CAB', 'Puntilla', '1" Calibre 16', 'Acero al carbono brillante', 'Kilogramo', 18.5, 10, 'E4-G01', 'Puntilla con cabeza'],
  ['PUN-2C12-CAB', 'Puntilla', '2" Calibre 12', 'Acero al carbono brillante', 'Kilogramo', 32, 15, 'E4-G02', 'Puntilla con cabeza'],
  ['PUN-3C10-CAB', 'Puntilla', '3" Calibre 10', 'Acero al carbono brillante', 'Kilogramo', 6.2, 15, 'E4-G03', 'Puntilla con cabeza'],
  ['PUN-212C11-ACE', 'Puntilla', '2-1/2" Calibre 11', 'Acero templado (para concreto)', 'Kilogramo', 9, 5, 'E4-G04', 'Puntilla de acero estriada'],
  ['PUN-112C15-SC', 'Puntilla', '1-1/2" Calibre 15', 'Galvanizado', 'Kilogramo', 0, 4, 'E4-G05', 'Puntilla sin cabeza (acabados)'],
];
const SEMILLA_SALIDAS = [
  // [código, cantidad, OT, destino, días atrás]
  ['TOR-M8X30-G88', 2, 'OT-2026-0141', 'Mantenimiento prensa 3', 7],
  ['TOR-38X112-AC', 150, 'OT-2026-0147', 'Estructura bodega B', 5],
  ['RES-C1X25-INOX', 20, 'OT-2026-0150', 'Línea 2 - válvulas', 3],
  ['PUN-3C10-CAB', 8.8, 'OT-2026-0152', 'Formaleta obra Torre Norte', 2],
  ['PUN-112C15-SC', 4, 'OT-2026-0153', 'Carpintería oficinas', 1],
];

function crearApiDemo() {
  const DIA = 864e5;
  const productos = new Map();
  const movimientos = [];
  const sesiones = new Map();
  const oyentes = [];
  let seq = 0;
  const operarios = [
    { id_operario: 'demo-admin', nombre: 'Jefe de Almacén (demo)', pin: '2580', rol: 'admin', activo: true, intentos: 0, bloqueado_hasta: null, creado_en: new Date(Date.now() - 30 * DIA).toISOString() },
    { id_operario: 'demo-op', nombre: 'Carlos Ruiz (demo)', pin: '1470', rol: 'operario', activo: true, intentos: 0, bloqueado_hasta: null, creado_en: new Date(Date.now() - 20 * DIA).toISOString() },
    { id_operario: 'demo-compras', nombre: 'Laura Compras (demo)', pin: '3690', rol: 'compras', activo: true, intentos: 0, bloqueado_hasta: null, creado_en: new Date(Date.now() - 20 * DIA).toISOString() },
    { id_operario: 'demo-sol', nombre: 'Pedro Obra (demo)', pin: '7410', rol: 'solicitante', activo: true, intentos: 0, bloqueado_hasta: null, creado_en: new Date(Date.now() - 20 * DIA).toISOString() },
  ];
  let solicitudes = [];
  const ROLES = ['admin', 'operario', 'compras', 'solicitante'];
  function exigirRol(op, roles, accion) {
    if (!roles.includes(op.rol)) throw new ApiError(`Tu perfil no permite ${accion}.`, 'SIN_PERMISO');
  }
  function conProducto(s) {
    const p = productos.get(s.id_producto);
    return { ...s, productos: p ? { categoria: p.categoria, calibre_medida: p.calibre_medida, material_acabado: p.material_acabado, unidad_medida: p.unidad_medida, stock_actual: p.stock_actual } : null };
  }
  const copia = (o) => JSON.parse(JSON.stringify(o));
  const notificar = () => setTimeout(() => oyentes.forEach((fn) => fn()), 60);
  const esperar = (v) => new Promise((r) => setTimeout(() => r(copia(v)), 120));

  function aplicar(op, idProd, tipo, cantidad, ot, ref, obs, fecha) {
    tipo = String(tipo || '').toUpperCase();
    const cant = redondear3(cantidad);
    if (!['ENTRADA', 'SALIDA'].includes(tipo)) throw new ApiError('Tipo de movimiento inválido.');
    if (!(cant > 0)) throw new ApiError('La cantidad debe ser mayor que cero.');
    const p = productos.get(String(idProd || '').trim().toUpperCase());
    if (!p) throw new ApiError(`La referencia ${idProd} no existe.`);
    if (!p.activo) throw new ApiError(`La referencia ${p.id_producto} está inactiva.`);
    if (p.unidad_medida !== 'Kilogramo' && !Number.isInteger(cant)) throw new ApiError(`La unidad "${p.unidad_medida}" solo admite cantidades enteras.`);
    const otL = String(ot || '').trim().slice(0, 60) || null;
    if (tipo === 'SALIDA') {
      if (!otL) throw new ApiError('Toda salida requiere el número de orden de trabajo.');
      if (cant > p.stock_actual) throw new ApiError(`Stock insuficiente para ${p.id_producto}: disponible ${p.stock_actual}, solicitado ${cant}.`, 'STOCK_INSUFICIENTE');
    }
    p.stock_actual = redondear3(tipo === 'ENTRADA' ? p.stock_actual + cant : p.stock_actual - cant);
    p.actualizado_en = new Date().toISOString();
    const m = {
      id_movimiento: ++seq, id_producto: p.id_producto, tipo_movimiento: tipo, cantidad: cant,
      saldo_resultante: p.stock_actual, fecha_hora: (fecha || new Date()).toISOString(),
      id_operario: op.id_operario, nombre_operario: op.nombre, orden_trabajo: otL,
      referencia_destino: String(ref || '').trim().slice(0, 120) || null,
      observaciones: String(obs || '').trim().slice(0, 500) || null,
    };
    movimientos.push(m);
    return m;
  }
  function operarioDeSesion(token, admin) {
    const s = sesiones.get(token);
    const op = s && new Date(s.expira_en) > new Date() && operarios.find((o) => o.id_operario === s.id_operario && o.activo);
    if (!op) throw new ApiError('Sesión no válida o expirada. Ingrese su PIN nuevamente.', 'SESION_INVALIDA');
    if (admin && op.rol !== 'admin') throw new ApiError('Esta acción requiere un usuario administrador.', 'SIN_PERMISO');
    return op;
  }
  function validarPin(pin) {
    if (!/^[0-9]{4,8}$/.test(pin || '')) throw new ApiError('El PIN debe tener entre 4 y 8 dígitos numéricos.');
    if (/^(\d)\1+$/.test(pin) || ['1234', '12345', '123456', '4321', '654321', '0123', '2580', '1470'].includes(pin)) throw new ApiError('PIN demasiado fácil de adivinar. Elija otro.');
  }

  // Carga inicial coherente con el kardex
  const sistema = { id_operario: null, nombre: 'Sistema (carga inicial)' };
  const ejemplo = { id_operario: null, nombre: 'Sistema (ejemplo)' };
  for (const [id, categoria, calibre_medida, material_acabado, unidad_medida, stock, minimo, ubicacion_almacen, descripcion] of SEMILLA) {
    productos.set(id, { id_producto: id, categoria, calibre_medida, material_acabado, unidad_medida, stock_actual: 0, stock_minimo: minimo, ubicacion_almacen, descripcion, activo: true });
    const salidas = SEMILLA_SALIDAS.filter((s) => s[0] === id).reduce((a, s) => a + s[1], 0);
    aplicar(sistema, id, 'ENTRADA', redondear3(stock + salidas), null, 'INVENTARIO INICIAL', 'Saldo de apertura', new Date(Date.now() - 10 * DIA));
  }
  for (const [id, cant, ot, destino, dias] of SEMILLA_SALIDAS) {
    aplicar(ejemplo, id, 'SALIDA', cant, ot, destino, null, new Date(Date.now() - dias * DIA));
  }
  let seqSol = 0;
  solicitudes.push({
    id_solicitud: ++seqSol, id_producto: 'TOR-M6X20-INOX', cantidad: 2, orden_trabajo: 'OT-2026-0160', destino: 'Montaje línea 3',
    nota: 'Para mañana temprano', estado: 'PENDIENTE', id_solicitante: 'demo-sol', nombre_solicitante: 'Pedro Obra (demo)',
    creada_en: new Date(Date.now() - 2 * 3600e3).toISOString(), id_atiende: null, nombre_atiende: null, atendida_en: null, motivo: null, id_movimiento: null,
  });

  return {
    listarProductos: () => esperar([...productos.values()].sort((a, b) => a.categoria.localeCompare(b.categoria) || a.id_producto.localeCompare(b.id_producto))),
    listarMovimientos(f = {}) {
      let r = movimientos.slice();
      if (f.id_producto) r = r.filter((m) => m.id_producto === f.id_producto);
      if (f.tipo) r = r.filter((m) => m.tipo_movimiento === f.tipo);
      if (f.desde) r = r.filter((m) => m.fecha_hora >= f.desde);
      if (f.hasta) r = r.filter((m) => m.fecha_hora < f.hasta);
      r.sort((a, b) => b.fecha_hora.localeCompare(a.fecha_hora) || b.id_movimiento - a.id_movimiento);
      r = r.slice(0, f.limite || CONFIG.LIMITE_KARDEX).map((m) => {
        const p = productos.get(m.id_producto);
        return { ...m, productos: { categoria: p.categoria, calibre_medida: p.calibre_medida, material_acabado: p.material_acabado, unidad_medida: p.unidad_medida } };
      });
      return esperar(r);
    },
    listarOperarios: () => esperar(operarios.filter((o) => o.activo).map(({ id_operario, nombre, rol }) => ({ id_operario, nombre, rol })).sort((a, b) => a.nombre.localeCompare(b.nombre))),
    async iniciarSesion(id, pin) {
      const op = operarios.find((o) => o.id_operario === id && o.activo);
      if (!op) return esperar({ ok: false, error: 'Operario no encontrado o inactivo.' });
      if (op.bloqueado_hasta && new Date(op.bloqueado_hasta) > new Date()) {
        return esperar({ ok: false, error: `Operario bloqueado por intentos fallidos. Intente de nuevo en ${Math.ceil((new Date(op.bloqueado_hasta) - new Date()) / 60000)} min.` });
      }
      if (pin !== op.pin) {
        op.intentos += 1;
        if (op.intentos >= 5) { op.intentos = 0; op.bloqueado_hasta = new Date(Date.now() + 15 * 60000).toISOString(); return esperar({ ok: false, error: 'PIN incorrecto. Operario bloqueado durante 15 minutos.' }); }
        return esperar({ ok: false, error: `PIN incorrecto. Intentos restantes: ${5 - op.intentos}.` });
      }
      op.intentos = 0; op.bloqueado_hasta = null;
      const token = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2);
      const expira_en = new Date(Date.now() + 10 * 3600e3).toISOString();
      sesiones.set(token, { id_operario: op.id_operario, expira_en });
      return esperar({ ok: true, token, id_operario: op.id_operario, nombre: op.nombre, rol: op.rol, expira_en });
    },
    async sesionActual(token) {
      try { const op = operarioDeSesion(token); return esperar({ token, id_operario: op.id_operario, nombre: op.nombre, rol: op.rol, expira_en: sesiones.get(token).expira_en }); } catch { return esperar(null); }
    },
    async cerrarSesion(token) { sesiones.delete(token); return esperar(null); },
    async registrarMovimiento(token, d) {
      const op = operarioDeSesion(token);
      if (String(d.tipo).toUpperCase() === 'SALIDA') exigirRol(op, ['admin', 'operario'], 'sacar material del almacén');
      else exigirRol(op, ['admin', 'operario', 'compras'], 'recibir material');
      const m = aplicar(op, d.id_producto, d.tipo, d.cantidad, d.orden_trabajo, d.referencia_destino, d.observaciones);
      notificar(); return esperar(m);
    },
    async crearProducto(token, d) {
      const op = operarioDeSesion(token, true);
      const id = String(d.id_producto || '').trim().toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9._-]{2,39}$/.test(id)) throw new ApiError('Código inválido: use de 3 a 40 caracteres (A-Z, 0-9, guion, punto o guion bajo).');
      if (productos.has(id)) throw new ApiError(`Ya existe una referencia con el código ${id}.`);
      if (!d.calibre_medida?.trim() || !d.material_acabado?.trim()) throw new ApiError('Calibre/medida y material/acabado son obligatorios.');
      if (d.stock_minimo < 0 || d.stock_inicial < 0) throw new ApiError('Los valores de stock no pueden ser negativos.');
      productos.set(id, { id_producto: id, categoria: d.categoria, calibre_medida: d.calibre_medida.trim(), material_acabado: d.material_acabado.trim(), unidad_medida: d.unidad_medida, stock_actual: 0, stock_minimo: d.stock_minimo || 0, ubicacion_almacen: d.ubicacion_almacen || null, descripcion: d.descripcion || null, activo: true });
      if (d.stock_inicial > 0) {
        try { aplicar(op, id, 'ENTRADA', d.stock_inicial, null, 'INVENTARIO INICIAL', 'Stock inicial al crear la referencia'); } catch (e) { productos.delete(id); throw e; }
      }
      notificar(); return esperar(productos.get(id));
    },
    async actualizarProducto(token, d) {
      operarioDeSesion(token, true);
      const p = productos.get(d.id_producto);
      if (!p) throw new ApiError(`La referencia ${d.id_producto} no existe.`);
      if (!d.calibre_medida?.trim() || !d.material_acabado?.trim()) throw new ApiError('Calibre/medida y material/acabado son obligatorios.');
      Object.assign(p, { calibre_medida: d.calibre_medida.trim(), material_acabado: d.material_acabado.trim(), stock_minimo: d.stock_minimo || 0, ubicacion_almacen: d.ubicacion_almacen || null, descripcion: d.descripcion || null, activo: d.activo !== false });
      notificar(); return esperar(p);
    },
    async adminListarOperarios(token) {
      operarioDeSesion(token, true);
      return esperar(operarios.map(({ id_operario, nombre, rol, activo, bloqueado_hasta, creado_en }) => ({ id_operario, nombre, rol, activo, bloqueado_hasta: bloqueado_hasta && new Date(bloqueado_hasta) > new Date() ? bloqueado_hasta : null, creado_en }))
        .sort((a, b) => (b.activo - a.activo) || a.nombre.localeCompare(b.nombre)));
    },
    async adminCrearOperario(token, d) {
      operarioDeSesion(token, true);
      const nombre = String(d.nombre || '').trim().slice(0, 60);
      if (nombre.length < 3) throw new ApiError('El nombre debe tener al menos 3 caracteres.');
      if (!ROLES.includes(d.rol)) throw new ApiError(`Perfil inválido: ${d.rol}`);
      validarPin(d.pin);
      if (operarios.some((o) => o.nombre.toLowerCase() === nombre.toLowerCase())) throw new ApiError(`Ya existe una persona llamada ${nombre}.`);
      const op = { id_operario: 'demo-' + (++seq), nombre, pin: d.pin, rol: d.rol, activo: true, intentos: 0, bloqueado_hasta: null, creado_en: new Date().toISOString() };
      operarios.push(op); return esperar({ id_operario: op.id_operario, nombre, rol: op.rol });
    },
    async adminActualizarOperario(token, id, c) {
      const admin = operarioDeSesion(token, true);
      if (id === admin.id_operario && (c.activo === false || (c.rol != null && c.rol !== 'admin'))) throw new ApiError('No puede desactivarse ni quitarse el rol de administrador a sí mismo.');
      const op = operarios.find((o) => o.id_operario === id);
      if (!op) throw new ApiError('Operario no encontrado.');
      if (c.rol != null && !ROLES.includes(c.rol)) throw new ApiError(`Perfil inválido: ${c.rol}`);
      if (c.pin != null) validarPin(c.pin);
      if (c.nombre != null) {
        const n = String(c.nombre).trim().slice(0, 60);
        if (n.length < 3) throw new ApiError('El nombre debe tener al menos 3 caracteres.');
        if (operarios.some((o) => o.id_operario !== id && o.nombre.toLowerCase() === n.toLowerCase())) throw new ApiError(`Ya existe una persona llamada ${n}.`);
        op.nombre = n;
      }
      if (c.pin != null) op.pin = c.pin;
      if (c.rol != null) op.rol = c.rol;
      if (c.activo != null) op.activo = c.activo;
      if (c.pin != null || c.activo) { op.intentos = 0; op.bloqueado_hasta = null; }
      if (c.pin != null || c.activo === false) for (const [t, s] of sesiones) if (s.id_operario === id) sesiones.delete(t);
      return esperar({ ok: true });
    },

    // Solicitudes
    listarSolicitudes: () => esperar(solicitudes.slice().sort((a, b) => b.creada_en.localeCompare(a.creada_en)).map(conProducto)),
    async crearSolicitud(token, d) {
      const op = operarioDeSesion(token);
      exigirRol(op, ['admin', 'operario', 'solicitante'], 'hacer solicitudes');
      const p = productos.get(String(d.id_producto || '').toUpperCase());
      const cant = redondear3(d.cantidad);
      if (!p || !p.activo) throw new ApiError(`La referencia ${d.id_producto} no existe o está inactiva.`);
      if (!(cant > 0)) throw new ApiError('La cantidad debe ser mayor que cero.');
      if (p.unidad_medida !== 'Kilogramo' && !Number.isInteger(cant)) throw new ApiError(`La unidad "${p.unidad_medida}" solo admite cantidades enteras.`);
      if (!String(d.orden_trabajo || '').trim()) throw new ApiError('La solicitud requiere el número de orden de trabajo.');
      const s = {
        id_solicitud: ++seqSol, id_producto: p.id_producto, cantidad: cant, orden_trabajo: d.orden_trabajo.trim(),
        destino: (d.destino || '').trim() || null, nota: (d.nota || '').trim() || null, estado: 'PENDIENTE',
        id_solicitante: op.id_operario, nombre_solicitante: op.nombre, creada_en: new Date().toISOString(),
        id_atiende: null, nombre_atiende: null, atendida_en: null, motivo: null, id_movimiento: null,
      };
      solicitudes.push(s); notificar(); return esperar(s);
    },
    async atenderSolicitud(token, id, accion, motivo) {
      const op = operarioDeSesion(token);
      exigirRol(op, ['admin', 'operario'], 'atender solicitudes');
      const s = solicitudes.find((x) => x.id_solicitud === Number(id));
      if (!s) throw new ApiError(`La solicitud #${id} no existe.`);
      if (s.estado !== 'PENDIENTE') throw new ApiError(`La solicitud #${id} ya no está pendiente (${s.estado.toLowerCase()}).`);
      if (accion === 'ENTREGAR') {
        const m = aplicar(op, s.id_producto, 'SALIDA', s.cantidad, s.orden_trabajo, s.destino, `Solicitud #${s.id_solicitud} de ${s.nombre_solicitante}${s.nota ? ' · ' + s.nota : ''}`);
        Object.assign(s, { estado: 'ENTREGADA', id_movimiento: m.id_movimiento });
      } else if (accion === 'RECHAZAR') {
        if (!String(motivo || '').trim()) throw new ApiError('Escribe el motivo del rechazo.');
        Object.assign(s, { estado: 'RECHAZADA', motivo: motivo.trim() });
      } else throw new ApiError(`Acción inválida: ${accion}`);
      Object.assign(s, { id_atiende: op.id_operario, nombre_atiende: op.nombre, atendida_en: new Date().toISOString() });
      notificar(); return esperar(s);
    },
    async cancelarSolicitud(token, id) {
      const op = operarioDeSesion(token);
      const s = solicitudes.find((x) => x.id_solicitud === Number(id));
      if (!s) throw new ApiError(`La solicitud #${id} no existe.`);
      if (s.id_solicitante !== op.id_operario && op.rol !== 'admin') throw new ApiError('Solo quien hizo la solicitud puede cancelarla.', 'SIN_PERMISO');
      if (s.estado !== 'PENDIENTE') throw new ApiError(`La solicitud #${id} ya no está pendiente.`);
      Object.assign(s, { estado: 'CANCELADA', id_atiende: op.id_operario, nombre_atiende: op.nombre, atendida_en: new Date().toISOString() });
      notificar(); return esperar(s);
    },

    // Copia de seguridad
    exportarTodo: () => esperar({
      productos: [...productos.values()],
      movimientos: movimientos.slice().sort((a, b) => a.id_movimiento - b.id_movimiento),
      solicitudes: solicitudes.slice().sort((a, b) => a.id_solicitud - b.id_solicitud),
    }),
    async restaurarCopia(token, copia) {
      operarioDeSesion(token, true);
      if (copia?.app !== 'inventario-tornilleria') throw new ApiError('El archivo no es una copia de seguridad de esta app.');
      // En modo de prueba la copia reemplaza los datos en memoria.
      productos.clear(); movimientos.length = 0; solicitudes = [];
      (copia.productos || []).forEach((p) => productos.set(p.id_producto, { ...p }));
      (copia.movimientos || []).forEach((m) => movimientos.push({ ...m }));
      (copia.solicitudes || []).forEach((s) => solicitudes.push({ ...s }));
      seq = Math.max(0, ...movimientos.map((m) => m.id_movimiento));
      seqSol = Math.max(0, ...solicitudes.map((s) => s.id_solicitud));
      notificar();
      return esperar({ productos: productos.size, movimientos: movimientos.length, solicitudes: solicitudes.length });
    },

    suscribir(alCambiar, alEstado) { oyentes.push(alCambiar); alEstado('demo'); },
  };
}
