/* =====================================================================
   Inventario de Tornillería — app.js (Vanilla JS + Supabase)
   ===================================================================== */
'use strict';

/* ---------------------------------------------------------------------
   1) CONFIGURACIÓN — pegue aquí los datos de su proyecto Supabase
      (Project Settings > API). La clave "anon"/"publishable" es PÚBLICA
      por diseño: la seguridad la dan RLS y las funciones con PIN.
      NUNCA pegue aquí la clave "service_role" / "secret".
      Si se dejan vacíos, la app arranca en MODO DEMOSTRACIÓN (en memoria).
   --------------------------------------------------------------------- */
const CONFIG = {
  SUPABASE_URL: '',        // ej. 'https://abcdefghijklmno.supabase.co'
  SUPABASE_ANON_KEY: '',   // ej. 'eyJhbGciOi...' o 'sb_publishable_...'
  MINUTOS_INACTIVIDAD: 15, // cierre automático de sesión del operario
  LIMITE_KARDEX: 1000,     // máximo de movimientos por consulta
};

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
      p_rol: cambios.rol ?? null, p_activo: cambios.activo ?? null,
    }),
    suscribir(alCambiar, alEstado) {
      sb.channel('inventario-en-vivo')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'productos' }, alCambiar)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'movimientos' }, alCambiar)
        .subscribe((estado) => alEstado(estado === 'SUBSCRIBED' ? 'on' : 'off'));
    },
  };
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
  ];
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
    listarOperarios: () => esperar(operarios.filter((o) => o.activo).map(({ id_operario, nombre }) => ({ id_operario, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre))),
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
      validarPin(d.pin);
      if (operarios.some((o) => o.nombre.toLowerCase() === nombre.toLowerCase())) throw new ApiError(`Ya existe un operario llamado ${nombre}.`);
      const op = { id_operario: 'demo-' + (++seq), nombre, pin: d.pin, rol: d.rol, activo: true, intentos: 0, bloqueado_hasta: null, creado_en: new Date().toISOString() };
      operarios.push(op); return esperar({ id_operario: op.id_operario, nombre, rol: op.rol });
    },
    async adminActualizarOperario(token, id, c) {
      const admin = operarioDeSesion(token, true);
      if (id === admin.id_operario && (c.activo === false || c.rol === 'operario')) throw new ApiError('No puede desactivarse ni quitarse el rol de administrador a sí mismo.');
      const op = operarios.find((o) => o.id_operario === id);
      if (!op) throw new ApiError('Operario no encontrado.');
      if (c.pin != null) validarPin(c.pin);
      if (c.pin != null) op.pin = c.pin;
      if (c.rol != null) op.rol = c.rol;
      if (c.activo != null) op.activo = c.activo;
      if (c.pin != null || c.activo) { op.intentos = 0; op.bloqueado_hasta = null; }
      if (c.pin != null || c.activo === false) for (const [t, s] of sesiones) if (s.id_operario === id) sesiones.delete(t);
      return esperar({ ok: true });
    },
    suscribir(alCambiar, alEstado) { oyentes.push(alCambiar); alEstado('demo'); },
  };
}

/* ---------------------------------------------------------------------
   5) ESTADO DE LA APLICACIÓN
   --------------------------------------------------------------------- */
const state = {
  productos: [],
  sesion: null,              // { token, id_operario, nombre, rol, expira_en }
  vista: 'inventario',
  filtros: { texto: '', categoria: 'Todos', material: '', soloBajo: false },
  tipoMov: 'SALIDA',
  kardex: [],
  editando: null,            // id_producto en edición
  skuManual: false,
  ultimaActividad: Date.now(),
};
let api;

/* ---------------------------------------------------------------------
   6) NOTIFICACIONES
   --------------------------------------------------------------------- */
let toastTimer;
function toast(msg, tipo = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast visible ${tipo}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, tipo === 'error' ? 5000 : 3200);
}
function manejarError(e, destino) {
  console.error(e);
  if (e.hint === 'SESION_INVALIDA') {
    establecerSesion(null);
    toast('Su sesión expiró. Ingrese su PIN de nuevo.', 'error');
    abrirPin();
    return;
  }
  if (destino) destino.textContent = e.message;
  else toast(e.message || 'Error inesperado', 'error');
}

/* ---------------------------------------------------------------------
   7) SESIÓN CON PIN
   --------------------------------------------------------------------- */
function establecerSesion(s) {
  state.sesion = s;
  guardarSesion(s);
  const btn = $('#btn-sesion');
  if (s) {
    btn.classList.add('con-sesion');
    btn.innerHTML = `<svg><use href="#i-user"/></svg><span>${esc(s.nombre)}${s.rol === 'admin' ? ' · admin' : ''}</span>`;
    btn.title = 'Cerrar sesión';
  } else {
    btn.classList.remove('con-sesion');
    btn.innerHTML = '<svg><use href="#i-lock"/></svg><span>Ingresar con PIN</span>';
    btn.title = '';
  }
  aplicarPermisos();
}

function aplicarPermisos() {
  const s = state.sesion, admin = s?.rol === 'admin';
  $$('[data-requiere="sesion"]').forEach((el) => { el.hidden = !!s; });
  $$('[data-solo="sesion"]').forEach((el) => { el.hidden = !s; });
  $$('[data-requiere="admin"]').forEach((el) => {
    el.hidden = admin;
    const p = $('p', el);
    if (!p) return;
    p.dataset.original ??= p.textContent;
    p.textContent = s && !admin
      ? `${s.nombre} no tiene rol de administrador. Pida a un administrador que ingrese con su PIN.`
      : p.dataset.original;
  });
  $$('[data-solo="admin"]').forEach((el) => { el.hidden = !admin; });
  $('.tab[data-vista="operarios"]').hidden = !admin;
  if (!admin && state.vista === 'operarios') mostrarVista('inventario');
  $('#mov-operario').textContent = s ? s.nombre : '—';
  renderInventario();
  if (admin && state.vista === 'operarios') cargarOperariosAdmin();
}

async function abrirPin() {
  const dlg = $('#dlg-pin');
  $('#pin-error').textContent = '';
  $('#pin-valor').value = '';
  const sel = $('#pin-operario');
  sel.innerHTML = '<option value="">Cargando…</option>';
  if (!dlg.open) dlg.showModal();
  try {
    const ops = await api.listarOperarios();
    if (!ops.length) {
      sel.innerHTML = '<option value="">No hay operarios creados</option>';
      $('#pin-error').textContent = 'Cree el primer administrador desde el SQL Editor de Supabase (ver README).';
      return;
    }
    let ultimo = '';
    try { ultimo = localStorage.getItem('inv-tornilleria.ultimoOperario') || ''; } catch { /* */ }
    sel.innerHTML = '<option value="">Seleccione su nombre…</option>' +
      ops.map((o) => `<option value="${esc(o.id_operario)}"${o.id_operario === ultimo ? ' selected' : ''}>${esc(o.nombre)}</option>`).join('');
    (sel.value ? $('#pin-valor') : sel).focus();
  } catch (e) {
    sel.innerHTML = '<option value="">Error</option>';
    $('#pin-error').textContent = e.message;
  }
}

async function enviarPin(ev) {
  ev.preventDefault();
  const id = $('#pin-operario').value, pin = $('#pin-valor').value.trim();
  const err = $('#pin-error');
  err.textContent = '';
  if (!id) { err.textContent = 'Seleccione su nombre.'; return; }
  if (!/^\d{4,8}$/.test(pin)) { err.textContent = 'El PIN tiene entre 4 y 8 dígitos.'; return; }
  const btn = $('#pin-ok');
  btn.disabled = true;
  try {
    const r = await api.iniciarSesion(id, pin);
    if (!r?.ok) { err.textContent = r?.error || 'No fue posible ingresar.'; $('#pin-valor').value = ''; return; }
    try { localStorage.setItem('inv-tornilleria.ultimoOperario', id); } catch { /* */ }
    establecerSesion({ token: r.token, id_operario: r.id_operario, nombre: r.nombre, rol: r.rol, expira_en: r.expira_en });
    state.ultimaActividad = Date.now();
    $('#dlg-pin').close();
    toast(`Bienvenido, ${r.nombre}`, 'ok');
  } catch (e) {
    err.textContent = e.message;
  } finally {
    btn.disabled = false;
  }
}

async function cerrarSesion(motivo) {
  const s = state.sesion;
  establecerSesion(null);
  if (s) { try { await api.cerrarSesion(s.token); } catch { /* sin red: el token expira solo */ } }
  if (motivo) toast(motivo);
}

function vigilarInactividad() {
  const marcar = () => { state.ultimaActividad = Date.now(); };
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, marcar, { passive: true }));
  setInterval(() => {
    const s = state.sesion;
    if (!s) return;
    if (Date.now() - state.ultimaActividad > CONFIG.MINUTOS_INACTIVIDAD * 60000) cerrarSesion('Sesión cerrada por inactividad.');
    else if (s.expira_en && new Date(s.expira_en) < new Date()) cerrarSesion('Su sesión de turno expiró.');
  }, 30000);
}

/* ---------------------------------------------------------------------
   8) NAVEGACIÓN
   --------------------------------------------------------------------- */
function mostrarVista(nombre) {
  if (!$(`#vista-${nombre}`)) nombre = 'inventario';
  state.vista = nombre;
  $$('.vista').forEach((v) => v.classList.toggle('activa', v.id === `vista-${nombre}`));
  $$('.tab').forEach((t) => t.classList.toggle('activo', t.dataset.vista === nombre));
  if (location.hash !== `#${nombre}`) history.replaceState(null, '', `#${nombre}`);
  window.scrollTo({ top: 0 });
  if (nombre === 'kardex') cargarKardex();
  if (nombre === 'movimiento') cargarRecientes();
  if (nombre === 'operarios' && state.sesion?.rol === 'admin') cargarOperariosAdmin();
}

/* ---------------------------------------------------------------------
   9) INVENTARIO
   --------------------------------------------------------------------- */
async function cargarProductos() {
  try {
    state.productos = await api.listarProductos();
    renderInventario();
    renderOpcionesProducto();
    renderFiltroMaterial();
    renderDatalists();
    renderSelectKardex();
    actualizarInfoMovimiento();
  } catch (e) {
    manejarError(e);
  }
}

function renderInventario() {
  const f = state.filtros, admin = state.sesion?.rol === 'admin';
  const activos = state.productos.filter((p) => p.activo !== false);
  $('#kpi-refs').textContent = activos.length;
  $('#kpi-bajo').textContent = activos.filter((p) => estadoStock(p) === 'bajo').length;
  $('#kpi-agotado').textContent = activos.filter((p) => estadoStock(p) === 'agotado').length;

  const orden = { agotado: 0, bajo: 1, ok: 2, inactivo: 3 };
  const lista = state.productos
    .filter((p) => admin || p.activo !== false)
    .filter((p) => f.categoria === 'Todos' || p.categoria === f.categoria)
    .filter((p) => !f.material || p.material_acabado === f.material)
    .filter((p) => !f.soloBajo || ['bajo', 'agotado'].includes(estadoStock(p)))
    .filter((p) => !f.texto || coincide([p.id_producto, p.categoria, p.calibre_medida, p.material_acabado, p.ubicacion_almacen, p.descripcion].join(' '), f.texto))
    .sort((a, b) => orden[estadoStock(a)] - orden[estadoStock(b)] || a.categoria.localeCompare(b.categoria) || a.id_producto.localeCompare(b.id_producto));

  $('#inv-vacio').hidden = lista.length > 0;
  $('#inv-body').innerHTML = lista.map((p) => {
    const est = estadoStock(p), u = unidadCorta(p.unidad_medida), id = esc(p.id_producto);
    return `<tr class="fila-${est}">
      <td class="c-codigo"><code>${id}</code><br><span class="cat">${esc(p.categoria)}</span></td>
      <td class="c-calibre"><strong>${esc(p.calibre_medida)}</strong>${p.descripcion ? `<small>${esc(p.descripcion)}</small>` : ''}</td>
      <td class="c-meta">${esc(p.material_acabado)}<small>📍 ${esc(p.ubicacion_almacen || 'Sin ubicación')}</small></td>
      <td class="c-stock num${est === 'bajo' ? ' stock-bajo' : est === 'agotado' ? ' stock-agotado' : ''}">${fmtN(p.stock_actual)} <small style="display:inline">${esc(u)}</small></td>
      <td class="c-minimo num">${fmtN(p.stock_minimo)}</td>
      <td class="c-estado"><span class="badge ${est}">${ETIQUETA_ESTADO[est]}</span></td>
      <td class="c-acc"><div class="acciones">
        ${p.activo !== false ? `<button class="btn-mini entrada" type="button" data-acc="ENTRADA" data-id="${id}">+ Entrada</button>
        <button class="btn-mini salida" type="button" data-acc="SALIDA" data-id="${id}" ${Number(p.stock_actual) <= 0 ? 'disabled' : ''}>− Salida</button>` : ''}
        <button class="btn-mini" type="button" data-acc="kardex" data-id="${id}">Kardex</button>
        ${admin ? `<button class="btn-mini" type="button" data-acc="editar" data-id="${id}">Editar</button>` : ''}
      </div></td>
    </tr>`;
  }).join('');
}

function renderFiltroMaterial() {
  const sel = $('#f-material'), actual = sel.value;
  const mats = [...new Set(state.productos.map((p) => p.material_acabado))].sort((a, b) => a.localeCompare(b, 'es'));
  sel.innerHTML = '<option value="">Todos los materiales</option>' + mats.map((m) => `<option${m === actual ? ' selected' : ''}>${esc(m)}</option>`).join('');
}
function renderDatalists() {
  const cat = $('#prod-categoria').value;
  const cal = [...new Set(state.productos.filter((p) => p.categoria === cat).map((p) => p.calibre_medida))];
  const mat = [...new Set(state.productos.map((p) => p.material_acabado))];
  $('#dl-calibres').innerHTML = cal.map((c) => `<option value="${esc(c)}">`).join('');
  $('#dl-materiales').innerHTML = mat.map((c) => `<option value="${esc(c)}">`).join('');
}

/* ---------------------------------------------------------------------
   10) ENTRADA / SALIDA
   --------------------------------------------------------------------- */
function productoPorId(id) { return state.productos.find((p) => p.id_producto === id); }

function renderOpcionesProducto() {
  const sel = $('#mov-producto'), actual = sel.value, q = $('#mov-buscar').value;
  const lista = state.productos.filter((p) => p.activo !== false &&
    (!q || coincide([p.id_producto, p.categoria, p.calibre_medida, p.material_acabado, p.descripcion].join(' '), q)));
  const grupos = ['Tornillo', 'Resorte', 'Puntilla'].map((cat) => {
    const items = lista.filter((p) => p.categoria === cat);
    if (!items.length) return '';
    return `<optgroup label="${cat}s">${items.map((p) =>
      `<option value="${esc(p.id_producto)}">${esc(p.calibre_medida)} · ${esc(p.material_acabado)} — ${fmtN(p.stock_actual)} ${esc(unidadCorta(p.unidad_medida))} (${esc(p.id_producto)})</option>`).join('')}</optgroup>`;
  }).join('');
  sel.innerHTML = `<option value="">${lista.length ? 'Seleccione la referencia…' : 'Sin coincidencias'}</option>` + grupos;
  if (lista.some((p) => p.id_producto === actual)) sel.value = actual;
  else if (q && lista.length === 1) sel.value = lista[0].id_producto;
  actualizarInfoMovimiento();
}

function establecerTipo(tipo) {
  state.tipoMov = tipo;
  $$('.seg').forEach((b) => { const on = b.dataset.tipo === tipo; b.classList.toggle('activo', on); b.setAttribute('aria-checked', on); });
  const salida = tipo === 'SALIDA';
  $('#lbl-ot').hidden = !salida;
  $('#lbl-ref').textContent = salida ? 'Destino: proyecto / área / vehículo' : 'Orden de compra / proveedor / factura';
  const btn = $('#mov-enviar');
  btn.textContent = salida ? 'Registrar salida' : 'Registrar entrada';
  btn.classList.toggle('btn-salida', salida);
  btn.classList.toggle('btn-entrada', !salida);
  actualizarInfoMovimiento();
}

function actualizarInfoMovimiento() {
  const p = productoPorId($('#mov-producto').value);
  const info = $('#mov-info'), cant = $('#mov-cantidad'), err = $('#mov-error'), btn = $('#mov-enviar');
  if (!p) {
    info.hidden = true; $('#mov-unidad').textContent = ''; btn.disabled = false; return;
  }
  const est = estadoStock(p), u = unidadCorta(p.unidad_medida);
  const kg = p.unidad_medida === 'Kilogramo';
  cant.step = kg ? '0.001' : '1';
  cant.inputMode = kg ? 'decimal' : 'numeric';
  $('#mov-unidad').textContent = `(${p.unidad_medida})`;
  info.hidden = false;
  info.innerHTML = `
    <div><strong>${esc(p.calibre_medida)}</strong> · ${esc(p.material_acabado)}</div>
    <div class="stock-grande ${est === 'bajo' ? 'stock-bajo' : est === 'agotado' ? 'stock-agotado' : ''}">${fmtN(p.stock_actual)}<small>${esc(u)} disponibles</small></div>
    <div class="muted small"><code>${esc(p.id_producto)}</code> · 📍 ${esc(p.ubicacion_almacen || 'Sin ubicación')} · mín. ${fmtN(p.stock_minimo)}</div>`;

  // Validación en vivo
  const v = Number(cant.value);
  let msg = '';
  if (cant.value !== '' && v > 0) {
    if (!kg && !Number.isInteger(v)) msg = `"${p.unidad_medida}" solo admite cantidades enteras.`;
    else if (state.tipoMov === 'SALIDA' && v > Number(p.stock_actual)) msg = `Stock insuficiente: solo hay ${fmtN(p.stock_actual)} ${u}.`;
  }
  err.textContent = msg;
  btn.disabled = !!msg;
}

async function enviarMovimiento(ev) {
  ev.preventDefault();
  const err = $('#mov-error');
  err.textContent = '';
  if (!state.sesion) { abrirPin(); return; }
  const p = productoPorId($('#mov-producto').value);
  const cantidad = Number($('#mov-cantidad').value);
  const ot = $('#mov-ot').value.trim();
  const tipo = state.tipoMov;
  if (!p) { err.textContent = 'Seleccione una referencia.'; return; }
  if (!(cantidad > 0)) { err.textContent = 'Ingrese una cantidad mayor que cero.'; $('#mov-cantidad').focus(); return; }
  if (p.unidad_medida !== 'Kilogramo' && !Number.isInteger(cantidad)) { err.textContent = 'Esta unidad solo admite cantidades enteras.'; return; }
  if (tipo === 'SALIDA' && cantidad > Number(p.stock_actual)) { err.textContent = `Stock insuficiente: solo hay ${fmtN(p.stock_actual)} ${unidadCorta(p.unidad_medida)}.`; return; }
  if (tipo === 'SALIDA' && !ot) { err.textContent = 'Toda salida requiere el número de orden de trabajo.'; $('#mov-ot').focus(); return; }

  const btn = $('#mov-enviar');
  btn.disabled = true;
  try {
    const m = await api.registrarMovimiento(state.sesion.token, {
      id_producto: p.id_producto, tipo, cantidad,
      orden_trabajo: tipo === 'SALIDA' ? ot : null,
      referencia_destino: $('#mov-ref').value.trim(),
      observaciones: $('#mov-obs').value.trim(),
    });
    toast(`${tipo === 'SALIDA' ? 'Salida' : 'Entrada'} registrada: ${fmtN(m.cantidad)} ${unidadCorta(p.unidad_medida)} de ${p.id_producto}. Saldo: ${fmtN(m.saldo_resultante)}`, 'ok');
    // Se conservan OT y destino: es común despachar varias referencias para la misma orden.
    $('#mov-cantidad').value = '';
    $('#mov-obs').value = '';
    await cargarProductos();
    cargarRecientes();
  } catch (e) {
    manejarError(e, err);
  } finally {
    btn.disabled = false;
    actualizarInfoMovimiento();
  }
}

async function cargarRecientes() {
  const ul = $('#mov-recientes');
  try {
    const ms = await api.listarMovimientos({ limite: 8 });
    ul.innerHTML = ms.length ? ms.map((m) => `
      <li>
        <span class="badge ${m.tipo_movimiento}">${m.tipo_movimiento === 'ENTRADA' ? '+' : '−'}</span>
        <div><code>${esc(m.id_producto)}</code><small>${esc(fmtFecha(m.fecha_hora))} · ${esc(m.nombre_operario)}${m.orden_trabajo ? ' · ' + esc(m.orden_trabajo) : ''}</small></div>
        <b class="cant-${m.tipo_movimiento}">${m.tipo_movimiento === 'ENTRADA' ? '+' : '−'}${fmtN(m.cantidad)}</b>
      </li>`).join('') : '<li class="muted">Sin movimientos todavía.</li>';
  } catch (e) {
    ul.innerHTML = `<li class="error">${esc(e.message)}</li>`;
  }
}

function irAMovimiento(id, tipo) {
  $('#mov-buscar').value = '';
  renderOpcionesProducto();
  $('#mov-producto').value = id;
  establecerTipo(tipo);
  mostrarVista('movimiento');
  if (state.sesion) setTimeout(() => $('#mov-cantidad').focus(), 50);
}

/* ---------------------------------------------------------------------
   11) NUEVA REFERENCIA / EDICIÓN
   --------------------------------------------------------------------- */
function codigoMaterial(m) {
  const t = norm(m);
  const mapa = [['inox', 'INOX'], ['galv', 'GALV'], ['8.8', 'G88'], ['grado8', 'G8'], ['templ', 'TEMP'], ['piano', 'TEMP'],
    ['zinc', 'ZN'], ['fosfat', 'FOS'], ['bronce', 'BRZ'], ['laton', 'LAT'], ['carbono', 'AC'], ['brillante', 'BR'], ['acero', 'AC']];
  const hit = mapa.find(([k]) => t.includes(k));
  return hit ? hit[1] : quitarTildes(m).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}
function sugerirSku() {
  if (state.editando || state.skuManual) return;
  const cat = $('#prod-categoria').value;
  const cal = quitarTildes($('#prod-calibre').value).toUpperCase()
    .replace(/CALIBRE/g, 'C').replace(/ALAMBRE/g, '').replace(/\bMM\b/g, '')
    .replace(/[^A-Z0-9]/g, '').slice(0, 16);
  const mat = codigoMaterial($('#prod-material').value);
  $('#prod-id').value = [PREFIJO_CAT[cat], cal, mat].filter(Boolean).join('-');
}

function limpiarFormProducto() {
  state.editando = null; state.skuManual = false;
  $('#form-prod').reset();
  $('#prod-titulo').textContent = 'Nueva referencia / calibre';
  $('#prod-enviar').textContent = 'Crear referencia';
  $('#prod-cancelar').hidden = true;
  $('#lbl-stock-inicial').hidden = false;
  $('#lbl-activo').hidden = true;
  ['#prod-id', '#prod-categoria', '#prod-unidad'].forEach((s) => { $(s).disabled = false; });
  $('#prod-error').textContent = '';
  renderDatalists();
}

function editarProducto(id) {
  const p = productoPorId(id);
  if (!p) return;
  limpiarFormProducto();
  state.editando = id;
  $('#prod-titulo').textContent = `Editar ${id}`;
  $('#prod-enviar').textContent = 'Guardar cambios';
  $('#prod-cancelar').hidden = false;
  $('#lbl-stock-inicial').hidden = true;
  $('#lbl-activo').hidden = false;
  $('#prod-id').value = p.id_producto;
  $('#prod-categoria').value = p.categoria;
  $('#prod-unidad').value = p.unidad_medida;
  ['#prod-id', '#prod-categoria', '#prod-unidad'].forEach((s) => { $(s).disabled = true; });
  $('#prod-calibre').value = p.calibre_medida;
  $('#prod-material').value = p.material_acabado;
  $('#prod-minimo').value = p.stock_minimo;
  $('#prod-ubicacion').value = p.ubicacion_almacen || '';
  $('#prod-descripcion').value = p.descripcion || '';
  $('#prod-activo').checked = p.activo !== false;
  mostrarVista('producto');
}

async function enviarProducto(ev) {
  ev.preventDefault();
  const err = $('#prod-error');
  err.textContent = '';
  if (state.sesion?.rol !== 'admin') { abrirPin(); return; }
  const d = {
    id_producto: $('#prod-id').value.trim().toUpperCase(),
    categoria: $('#prod-categoria').value,
    unidad_medida: $('#prod-unidad').value,
    calibre_medida: $('#prod-calibre').value.trim(),
    material_acabado: $('#prod-material').value.trim(),
    stock_minimo: Number($('#prod-minimo').value || 0),
    ubicacion_almacen: $('#prod-ubicacion').value.trim(),
    descripcion: $('#prod-descripcion').value.trim(),
    stock_inicial: Number($('#prod-stock-inicial').value || 0),
    activo: $('#prod-activo').checked,
  };
  if (!d.calibre_medida || !d.material_acabado) { err.textContent = 'Calibre/medida y material son obligatorios.'; return; }
  if (!/^[A-Z0-9][A-Z0-9._-]{2,39}$/.test(d.id_producto)) { err.textContent = 'Código inválido: 3 a 40 caracteres, solo A-Z, 0-9, guion, punto o guion bajo.'; return; }
  if (d.stock_minimo < 0 || d.stock_inicial < 0) { err.textContent = 'Los valores de stock no pueden ser negativos.'; return; }
  if (d.unidad_medida !== 'Kilogramo' && !Number.isInteger(d.stock_inicial)) { err.textContent = 'El stock inicial debe ser entero para esta unidad.'; return; }
  if (!state.editando) {
    const dup = state.productos.find((p) => p.categoria === d.categoria && norm(p.calibre_medida) === norm(d.calibre_medida) && norm(p.material_acabado) === norm(d.material_acabado));
    if (dup && !confirm(`Ya existe ${dup.id_producto} con el mismo calibre y material. ¿Crear de todas formas?`)) return;
  }
  const btn = $('#prod-enviar');
  btn.disabled = true;
  try {
    if (state.editando) {
      await api.actualizarProducto(state.sesion.token, { ...d, id_producto: state.editando });
      toast(`Referencia ${state.editando} actualizada`, 'ok');
    } else {
      await api.crearProducto(state.sesion.token, d);
      toast(`Referencia ${d.id_producto} creada`, 'ok');
    }
    limpiarFormProducto();
    await cargarProductos();
    mostrarVista('inventario');
  } catch (e) {
    manejarError(e, err);
  } finally {
    btn.disabled = false;
  }
}

/* ---------------------------------------------------------------------
   12) KARDEX
   --------------------------------------------------------------------- */
function renderSelectKardex() {
  const sel = $('#k-producto'), actual = sel.value;
  sel.innerHTML = '<option value="">Todas las referencias</option>' + state.productos.map((p) =>
    `<option value="${esc(p.id_producto)}"${p.id_producto === actual ? ' selected' : ''}>${esc(p.id_producto)} · ${esc(p.calibre_medida)}</option>`).join('');
}

function rangoFechas() {
  const d = $('#k-desde').value, h = $('#k-hasta').value;
  const desde = d ? new Date(`${d}T00:00:00`).toISOString() : null;
  let hasta = null;
  if (h) { const x = new Date(`${h}T00:00:00`); x.setDate(x.getDate() + 1); hasta = x.toISOString(); }
  return { desde, hasta };
}

async function cargarKardex() {
  const body = $('#k-body');
  $('#k-conteo').textContent = 'Cargando…';
  try {
    state.kardex = await api.listarMovimientos({
      id_producto: $('#k-producto').value || null,
      tipo: $('#k-tipo').value || null,
      ...rangoFechas(),
    });
    renderKardex();
  } catch (e) {
    body.innerHTML = '';
    $('#k-conteo').textContent = '';
    manejarError(e);
  }
}

function kardexFiltrado() {
  const q = $('#k-texto').value;
  return q ? state.kardex.filter((m) => coincide([m.orden_trabajo, m.referencia_destino, m.nombre_operario, m.observaciones, m.id_producto].join(' '), q)) : state.kardex;
}

function renderKardex() {
  const lista = kardexFiltrado();
  const lleno = state.kardex.length >= CONFIG.LIMITE_KARDEX;
  $('#k-conteo').textContent = `${lista.length} movimiento(s)${lleno ? ` · se muestran los ${CONFIG.LIMITE_KARDEX} más recientes; acote por fecha` : ''}`;
  $('#k-vacio').hidden = lista.length > 0;

  const idSel = $('#k-producto').value, res = $('#k-resumen');
  if (idSel && productoPorId(idSel)) {
    const p = productoPorId(idSel), u = unidadCorta(p.unidad_medida);
    const ent = lista.filter((m) => m.tipo_movimiento === 'ENTRADA').reduce((a, m) => a + Number(m.cantidad), 0);
    const sal = lista.filter((m) => m.tipo_movimiento === 'SALIDA').reduce((a, m) => a + Number(m.cantidad), 0);
    res.hidden = false;
    res.innerHTML = `<span><code>${esc(p.id_producto)}</code> ${esc(p.calibre_medida)} · ${esc(p.material_acabado)}</span>
      <span>Entradas: <b class="cant-ENTRADA">+${fmtN(ent)}</b></span>
      <span>Salidas: <b class="cant-SALIDA">−${fmtN(sal)}</b></span>
      <span>Saldo actual: <b>${fmtN(p.stock_actual)} ${esc(u)}</b></span>`;
  } else {
    res.hidden = true;
  }

  $('#k-body').innerHTML = lista.map((m) => {
    const pr = m.productos || {}, u = unidadCorta(pr.unidad_medida || ''), signo = m.tipo_movimiento === 'ENTRADA' ? '+' : '−';
    const det = [m.orden_trabajo && `<b>${esc(m.orden_trabajo)}</b>`, m.referencia_destino && esc(m.referencia_destino), m.observaciones && `<small>${esc(m.observaciones)}</small>`].filter(Boolean).join(' · ');
    return `<tr>
      <td class="k-fecha">${esc(fmtFecha(m.fecha_hora))}</td>
      <td class="k-ref"><code>${esc(m.id_producto)}</code><small>${esc(pr.calibre_medida || '')}</small></td>
      <td class="k-tipo"><span class="badge ${m.tipo_movimiento}">${m.tipo_movimiento}</span></td>
      <td class="k-cant num cant-${m.tipo_movimiento}">${signo}${fmtN(m.cantidad)} ${esc(u)}</td>
      <td class="k-saldo num">${fmtN(m.saldo_resultante)}</td>
      <td class="k-det">${det || '<span class="muted">—</span>'}</td>
      <td class="k-oper">👷 ${esc(m.nombre_operario)}</td>
    </tr>`;
  }).join('');
}

function exportarKardex() {
  const lista = kardexFiltrado();
  if (!lista.length) { toast('No hay movimientos para exportar.'); return; }
  const cols = ['id_movimiento', 'fecha_hora', 'id_producto', 'categoria', 'calibre_medida', 'material_acabado', 'unidad_medida',
    'tipo_movimiento', 'cantidad', 'saldo_resultante', 'nombre_operario', 'orden_trabajo', 'referencia_destino', 'observaciones'];
  const celda = (v) => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const filas = lista.map((m) => {
    const r = { ...m, ...(m.productos || {}), fecha_hora: new Date(m.fecha_hora).toLocaleString('es-CO') };
    return cols.map((c) => celda(r[c])).join(';');
  });
  const blob = new Blob(['﻿' + [cols.join(';'), ...filas].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `kardex_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------------------------------------------------------------------
   13) OPERARIOS (administrador)
   --------------------------------------------------------------------- */
async function cargarOperariosAdmin() {
  const body = $('#oper-body');
  try {
    const ops = await api.adminListarOperarios(state.sesion.token);
    body.innerHTML = ops.map((o) => {
      const yo = o.id_operario === state.sesion.id_operario;
      const estado = !o.activo ? '<span class="badge inactivo">Inactivo</span>'
        : o.bloqueado_hasta ? '<span class="badge agotado">Bloqueado</span>'
        : '<span class="badge ok">Activo</span>';
      return `<tr class="${o.activo ? '' : 'fila-inactivo'}">
        <td class="o-nombre"><strong>${esc(o.nombre)}</strong>${yo ? ' <small style="display:inline">(usted)</small>' : ''}<br><span class="badge ${o.rol === 'admin' ? 'admin' : 'inactivo'}">${o.rol === 'admin' ? 'Administrador' : 'Operario'}</span></td>
        <td class="o-estado">${estado}</td>
        <td class="o-acc"><div class="acciones">
          <button class="btn-mini" type="button" data-oper="pin" data-id="${esc(o.id_operario)}" data-nombre="${esc(o.nombre)}">Cambiar PIN</button>
          ${yo ? '' : `<button class="btn-mini" type="button" data-oper="rol" data-id="${esc(o.id_operario)}" data-rol="${o.rol === 'admin' ? 'operario' : 'admin'}">${o.rol === 'admin' ? 'Quitar admin' : 'Hacer admin'}</button>
          <button class="btn-mini" type="button" data-oper="activo" data-id="${esc(o.id_operario)}" data-activo="${!o.activo}">${o.activo ? 'Desactivar' : 'Activar'}</button>`}
        </div></td>
      </tr>`;
    }).join('');
  } catch (e) {
    manejarError(e);
  }
}

async function accionOperario(btn) {
  const id = btn.dataset.id, acc = btn.dataset.oper;
  const cambios = {};
  if (acc === 'pin') {
    const pin = prompt(`Nuevo PIN para ${btn.dataset.nombre} (4 a 8 dígitos):`);
    if (pin == null) return;
    cambios.pin = pin.trim();
  } else if (acc === 'rol') {
    cambios.rol = btn.dataset.rol;
  } else if (acc === 'activo') {
    cambios.activo = btn.dataset.activo === 'true';
    if (!cambios.activo && !confirm('¿Desactivar este operario? No podrá ingresar, pero su historial se conserva.')) return;
  }
  try {
    await api.adminActualizarOperario(state.sesion.token, id, cambios);
    toast(acc === 'pin' ? 'PIN actualizado. Se cerraron sus sesiones abiertas.' : 'Operario actualizado.', 'ok');
    cargarOperariosAdmin();
  } catch (e) {
    manejarError(e);
  }
}

async function enviarOperario(ev) {
  ev.preventDefault();
  const err = $('#oper-error');
  err.textContent = '';
  const d = { nombre: $('#oper-nombre').value.trim(), pin: $('#oper-pin').value.trim(), rol: $('#oper-rol').value };
  if (d.nombre.length < 3) { err.textContent = 'Escriba el nombre completo.'; return; }
  if (!/^\d{4,8}$/.test(d.pin)) { err.textContent = 'El PIN debe tener entre 4 y 8 dígitos.'; return; }
  try {
    await api.adminCrearOperario(state.sesion.token, d);
    toast(`Operario ${d.nombre} creado`, 'ok');
    $('#form-oper').reset();
    cargarOperariosAdmin();
  } catch (e) {
    manejarError(e, err);
  }
}

/* ---------------------------------------------------------------------
   14) TIEMPO REAL
   --------------------------------------------------------------------- */
function estadoConexion(e) {
  const el = $('#estado-conexion');
  el.className = `live ${e === 'on' ? 'on' : e === 'demo' ? 'demo' : ''}`;
  el.textContent = e === 'on' ? 'En vivo' : e === 'demo' ? 'Modo demostración' : 'Sin tiempo real (recargue)';
}
const alCambiarDatos = debounce(() => {
  cargarProductos();
  if (state.vista === 'kardex') cargarKardex();
  if (state.vista === 'movimiento') cargarRecientes();
}, 400);

/* ---------------------------------------------------------------------
   15) EVENTOS E INICIO
   --------------------------------------------------------------------- */
function enlazarEventos() {
  $$('.tab').forEach((t) => t.addEventListener('click', () => mostrarVista(t.dataset.vista)));
  $$('[data-ir]').forEach((b) => b.addEventListener('click', () => mostrarVista(b.dataset.ir)));
  $$('[data-abrir-pin]').forEach((b) => b.addEventListener('click', abrirPin));

  $('#btn-sesion').addEventListener('click', () => {
    if (!state.sesion) abrirPin();
    else if (confirm(`¿Cerrar la sesión de ${state.sesion.nombre}?`)) cerrarSesion('Sesión cerrada.');
  });

  // PIN
  $('#form-pin').addEventListener('submit', enviarPin);
  $('#pin-cancelar').addEventListener('click', () => $('#dlg-pin').close());
  $('.teclado').addEventListener('click', (e) => {
    const k = e.target.closest('button')?.dataset.k;
    if (!k) return;
    const inp = $('#pin-valor');
    if (k === 'borrar') inp.value = inp.value.slice(0, -1);
    else if (k === 'limpiar') inp.value = '';
    else if (inp.value.length < 8) inp.value += k;
  });
  $('#pin-valor').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 8); });

  // Inventario
  $('#f-texto').addEventListener('input', debounce((e) => { state.filtros.texto = e.target.value; renderInventario(); }, 120));
  $('#f-categoria').addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    state.filtros.categoria = b.dataset.cat;
    $$('.chip', $('#f-categoria')).forEach((c) => c.classList.toggle('activo', c === b));
    renderInventario();
  });
  $('#f-material').addEventListener('change', (e) => { state.filtros.material = e.target.value; renderInventario(); });
  $('#f-bajo').addEventListener('change', (e) => { state.filtros.soloBajo = e.target.checked; renderInventario(); });
  $$('.kpi').forEach((k) => k.addEventListener('click', () => {
    const bajo = k.dataset.kpi === 'bajo';
    state.filtros.soloBajo = bajo; $('#f-bajo').checked = bajo;
    renderInventario();
  }));
  $('#inv-body').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-acc]'); if (!b) return;
    const id = b.dataset.id, acc = b.dataset.acc;
    if (acc === 'ENTRADA' || acc === 'SALIDA') irAMovimiento(id, acc);
    else if (acc === 'kardex') { $('#k-producto').value = id; mostrarVista('kardex'); }
    else if (acc === 'editar') editarProducto(id);
  });

  // Movimientos
  $$('.seg').forEach((b) => b.addEventListener('click', () => establecerTipo(b.dataset.tipo)));
  $('#mov-buscar').addEventListener('input', debounce(renderOpcionesProducto, 120));
  $('#mov-producto').addEventListener('change', actualizarInfoMovimiento);
  $('#mov-cantidad').addEventListener('input', actualizarInfoMovimiento);
  $('#form-mov').addEventListener('submit', enviarMovimiento);

  // Productos
  ['#prod-categoria', '#prod-calibre', '#prod-material'].forEach((s) => $(s).addEventListener('input', sugerirSku));
  $('#prod-categoria').addEventListener('change', () => { renderDatalists(); sugerirSku(); });
  $('#prod-id').addEventListener('input', (e) => {
    state.skuManual = e.target.value.trim() !== '';
    e.target.value = e.target.value.toUpperCase().replace(/\s+/g, '-');
  });
  $('#prod-cancelar').addEventListener('click', () => { limpiarFormProducto(); mostrarVista('inventario'); });
  $('#form-prod').addEventListener('submit', enviarProducto);

  // Kardex
  ['#k-producto', '#k-tipo', '#k-desde', '#k-hasta'].forEach((s) => $(s).addEventListener('change', cargarKardex));
  $('#k-texto').addEventListener('input', debounce(renderKardex, 150));
  $('#k-exportar').addEventListener('click', exportarKardex);

  // Operarios
  $('#form-oper').addEventListener('submit', enviarOperario);
  $('#oper-pin').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 8); });
  $('#oper-body').addEventListener('click', (e) => { const b = e.target.closest('button[data-oper]'); if (b) accionOperario(b); });
}

async function iniciar() {
  const banner = $('#banner');
  if (MODO_DEMO) {
    api = crearApiDemo();
    banner.className = 'banner demo';
    banner.innerHTML = '<b>Modo demostración:</b> los datos viven solo en esta pestaña y se pierden al recargar. ' +
      'PIN de prueba: <code>Jefe de Almacén (demo)</code> → 2580 · <code>Carlos Ruiz (demo)</code> → 1470. ' +
      'Para usar la base de datos real, configure <code>SUPABASE_URL</code> y <code>SUPABASE_ANON_KEY</code> en <code>app.js</code>.';
    banner.hidden = false;
  } else if (!window.supabase?.createClient) {
    banner.className = 'banner error';
    banner.textContent = 'No se pudo cargar el SDK de Supabase. Revise la conexión a internet y recargue la página.';
    banner.hidden = false;
    estadoConexion('off');
    return;
  } else {
    api = crearApiSupabase();
  }

  enlazarEventos();
  establecerTipo('SALIDA');
  vigilarInactividad();

  // Restaurar sesión de la pestaña (si sigue vigente en el servidor)
  const guardada = leerSesionGuardada();
  if (guardada?.token) {
    try {
      const s = await api.sesionActual(guardada.token);
      establecerSesion(s ? { ...s, token: guardada.token } : null);
    } catch { establecerSesion(null); }
  } else {
    establecerSesion(null);
  }

  await cargarProductos();
  api.suscribir(alCambiarDatos, estadoConexion);
  mostrarVista((location.hash || '#inventario').slice(1));
}

document.addEventListener('DOMContentLoaded', iniciar);
