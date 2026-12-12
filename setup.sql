-- =====================================================================
--  INVENTARIO DE TORNILLERÍA (tornillos · resortes · puntillas)
--  setup.sql — pegar completo en Supabase > SQL Editor > Run
--
--  Modelo Kardex: el stock SOLO cambia a través de funciones RPC que
--  validan el PIN del operario, bloquean la fila del producto (FOR UPDATE)
--  y registran el movimiento en la misma transacción.
--
--  El script es re-ejecutable: no borra datos y solo carga los datos de
--  ejemplo si las tablas están vacías.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- Esquema privado: NO expuesto por la API de Supabase (Data API).
-- Aquí viven los operarios, sus PIN (hash bcrypt) y las sesiones.
create schema if not exists privado;
revoke all on schema privado from public;
do $$ begin
  execute 'revoke all on schema privado from anon, authenticated';
exception when undefined_object then null; end $$;

-- ---------------------------------------------------------------------
-- 1. TABLAS
-- ---------------------------------------------------------------------

create table if not exists privado.operarios (
  id_operario       uuid primary key default gen_random_uuid(),
  nombre            text not null unique check (length(trim(nombre)) between 3 and 60),
  pin_hash          text not null,
  rol               text not null default 'operario',
  activo            boolean not null default true,
  intentos_fallidos int not null default 0,
  bloqueado_hasta   timestamptz,
  creado_en         timestamptz not null default now()
);

-- Perfiles: admin (todo) · operario (almacén) · compras · solicitante (solicitudes)
alter table privado.operarios drop constraint if exists operarios_rol_check;
alter table privado.operarios add constraint operarios_rol_check
  check (rol in ('admin', 'operario', 'compras', 'solicitante'));

create table if not exists privado.sesiones (
  token       uuid primary key default gen_random_uuid(),
  id_operario uuid not null references privado.operarios (id_operario) on delete cascade,
  creada_en   timestamptz not null default now(),
  expira_en   timestamptz not null
);
create index if not exists idx_sesiones_operario on privado.sesiones (id_operario);

-- Catálogo maestro
create table if not exists public.productos (
  id_producto       text primary key
                    check (id_producto ~ '^[A-Z0-9][A-Z0-9._-]{2,39}$'),
  categoria         text not null check (categoria in ('Tornillo', 'Resorte', 'Puntilla')),
  calibre_medida    text not null check (length(trim(calibre_medida)) > 0),
  material_acabado  text not null check (length(trim(material_acabado)) > 0),
  unidad_medida     text not null check (unidad_medida in ('Unidad', 'Caja x 100', 'Kilogramo')),
  stock_actual      numeric(12,3) not null default 0 check (stock_actual >= 0),   -- bloqueo de stock negativo
  stock_minimo      numeric(12,3) not null default 0 check (stock_minimo >= 0),   -- punto de reorden
  ubicacion_almacen text,
  descripcion       text,
  activo            boolean not null default true,
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now()
);

-- Historial Kardex (inmutable)
create table if not exists public.movimientos (
  id_movimiento      bigint generated always as identity primary key,
  id_producto        text not null references public.productos (id_producto) on delete restrict,
  tipo_movimiento    text not null check (tipo_movimiento in ('ENTRADA', 'SALIDA')),
  cantidad           numeric(12,3) not null check (cantidad > 0),
  saldo_resultante   numeric(12,3) not null check (saldo_resultante >= 0),
  fecha_hora         timestamptz not null default now(),
  id_operario        uuid references privado.operarios (id_operario),
  nombre_operario    text not null,
  orden_trabajo      text,
  referencia_destino text,
  observaciones      text,
  constraint salida_requiere_orden_trabajo
    check (tipo_movimiento <> 'SALIDA' or nullif(trim(orden_trabajo), '') is not null)
);
create index if not exists idx_mov_fecha            on public.movimientos (fecha_hora desc);
create index if not exists idx_mov_producto_fecha   on public.movimientos (id_producto, fecha_hora desc);

-- Solicitudes de material: alguien pide, el almacén entrega (genera una SALIDA) o rechaza.
create table if not exists public.solicitudes (
  id_solicitud       bigint generated always as identity primary key,
  id_producto        text not null references public.productos (id_producto) on delete restrict,
  cantidad           numeric(12,3) not null check (cantidad > 0),
  orden_trabajo      text not null check (length(trim(orden_trabajo)) > 0),
  destino            text,
  nota               text,
  estado             text not null default 'PENDIENTE'
                     check (estado in ('PENDIENTE', 'ENTREGADA', 'RECHAZADA', 'CANCELADA')),
  id_solicitante     uuid references privado.operarios (id_operario),
  nombre_solicitante text not null,
  creada_en          timestamptz not null default now(),
  id_atiende         uuid references privado.operarios (id_operario),
  nombre_atiende     text,
  atendida_en        timestamptz,
  motivo             text,
  id_movimiento      bigint references public.movimientos (id_movimiento)
);
create index if not exists idx_sol_estado on public.solicitudes (estado, creada_en desc);

-- El kardex no se edita ni se borra: los errores se corrigen con un movimiento de ajuste.
create or replace function privado.kardex_inmutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'El kardex es inmutable. Para corregir, registre un movimiento de ajuste (ENTRADA o SALIDA).';
end $$;

drop trigger if exists trg_kardex_inmutable on public.movimientos;
create trigger trg_kardex_inmutable
  before update or delete on public.movimientos
  for each row execute function privado.kardex_inmutable();

-- ---------------------------------------------------------------------
-- 2. ROW LEVEL SECURITY
--    · productos / movimientos: lectura pública (anon), CERO escritura directa.
--    · privado.*: sin políticas y en esquema no expuesto => inaccesible con la anon key.
--    Todas las escrituras pasan por las funciones SECURITY DEFINER de abajo.
-- ---------------------------------------------------------------------

alter table public.productos   enable row level security;
alter table public.movimientos enable row level security;
alter table public.solicitudes enable row level security;
alter table privado.operarios  enable row level security;
alter table privado.sesiones   enable row level security;

drop policy if exists "productos_lectura"   on public.productos;
drop policy if exists "movimientos_lectura" on public.movimientos;
drop policy if exists "solicitudes_lectura" on public.solicitudes;
create policy "productos_lectura"   on public.productos   for select to anon, authenticated using (true);
create policy "movimientos_lectura" on public.movimientos for select to anon, authenticated using (true);
create policy "solicitudes_lectura" on public.solicitudes for select to anon, authenticated using (true);

-- Supabase concede ALL por defecto a anon/authenticated en tablas nuevas: lo retiramos.
revoke all on public.productos, public.movimientos, public.solicitudes from anon, authenticated;
grant select on public.productos, public.movimientos, public.solicitudes to anon, authenticated;
revoke all on all tables in schema privado from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. FUNCIONES INTERNAS (esquema privado, no invocables desde la web)
-- ---------------------------------------------------------------------

-- Valida el token de sesión y devuelve el operario.
create or replace function privado.operario_de_sesion(p_token uuid, p_requiere_admin boolean default false)
returns privado.operarios
language plpgsql security definer set search_path = '' as $$
declare
  v_op privado.operarios;
begin
  select o.* into v_op
    from privado.sesiones s
    join privado.operarios o on o.id_operario = s.id_operario
   where s.token = p_token and s.expira_en > now() and o.activo;
  if not found then
    raise exception 'Sesión no válida o expirada. Ingrese su PIN nuevamente.' using hint = 'SESION_INVALIDA';
  end if;
  if p_requiere_admin and v_op.rol <> 'admin' then
    raise exception 'Esta acción requiere un usuario administrador.' using hint = 'SIN_PERMISO';
  end if;
  return v_op;
end $$;

-- Reglas mínimas de PIN.
create or replace function privado.validar_pin(p_pin text)
returns void language plpgsql set search_path = '' as $$
begin
  if p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    raise exception 'El PIN debe tener entre 4 y 8 dígitos numéricos.';
  end if;
  if p_pin ~ '^([0-9])\1+$'
     or p_pin in ('1234','12345','123456','1234567','12345678','4321','54321','654321',
                  '0123','01234','012345','2580','1470','1212','6969') then
    raise exception 'PIN demasiado fácil de adivinar. Elija otro.';
  end if;
end $$;

-- Núcleo del Kardex: bloquea la fila, valida stock, actualiza saldo e inserta el movimiento.
create or replace function privado.aplicar_movimiento(
  p_id_operario     uuid,
  p_nombre_operario text,
  p_id_producto     text,
  p_tipo            text,
  p_cantidad        numeric,
  p_orden_trabajo   text,
  p_referencia      text,
  p_observaciones   text,
  p_fecha           timestamptz default now()
)
returns public.movimientos
language plpgsql security definer set search_path = '' as $$
declare
  v_prod  public.productos;
  v_tipo  text    := upper(trim(coalesce(p_tipo, '')));
  v_cant  numeric := round(p_cantidad, 3);
  v_ot    text    := nullif(left(trim(coalesce(p_orden_trabajo, '')), 60), '');
  v_nuevo numeric;
  v_mov   public.movimientos;
begin
  if v_tipo not in ('ENTRADA', 'SALIDA') then
    raise exception 'Tipo de movimiento inválido: %', p_tipo;
  end if;
  if v_cant is null or v_cant <= 0 then
    raise exception 'La cantidad debe ser mayor que cero.';
  end if;

  select * into v_prod
    from public.productos
   where id_producto = upper(trim(p_id_producto))
     for update;                                   -- bloqueo de fila: evita carreras entre dos celulares
  if not found then
    raise exception 'La referencia % no existe.', p_id_producto;
  end if;
  if not v_prod.activo then
    raise exception 'La referencia % está inactiva.', v_prod.id_producto;
  end if;
  if v_prod.unidad_medida <> 'Kilogramo' and v_cant <> trunc(v_cant) then
    raise exception 'La unidad "%" solo admite cantidades enteras.', v_prod.unidad_medida;
  end if;

  if v_tipo = 'SALIDA' then
    if v_ot is null then
      raise exception 'Toda salida requiere el número de orden de trabajo.';
    end if;
    if v_cant > v_prod.stock_actual then
      raise exception 'Stock insuficiente para %: disponible %, solicitado %.',
        v_prod.id_producto, trim_scale(v_prod.stock_actual), trim_scale(v_cant)
        using hint = 'STOCK_INSUFICIENTE';
    end if;
    v_nuevo := v_prod.stock_actual - v_cant;
  else
    v_nuevo := v_prod.stock_actual + v_cant;
  end if;

  update public.productos
     set stock_actual = v_nuevo, actualizado_en = now()
   where id_producto = v_prod.id_producto;

  insert into public.movimientos (
    id_producto, tipo_movimiento, cantidad, saldo_resultante, fecha_hora,
    id_operario, nombre_operario, orden_trabajo, referencia_destino, observaciones)
  values (
    v_prod.id_producto, v_tipo, v_cant, v_nuevo, coalesce(p_fecha, now()),
    p_id_operario, p_nombre_operario, v_ot,
    nullif(left(trim(coalesce(p_referencia, '')), 120), ''),
    nullif(left(trim(coalesce(p_observaciones, '')), 500), ''))
  returning * into v_mov;

  return v_mov;
end $$;

-- Crear el primer administrador (ejecutar SOLO desde el SQL Editor; ver README).
create or replace function privado.crear_admin_inicial(p_nombre text, p_pin text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform privado.validar_pin(p_pin);
  insert into privado.operarios (nombre, pin_hash, rol)
  values (trim(p_nombre), extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), 'admin')
  returning id_operario into v_id;
  return v_id;
end $$;

-- Crear usuarios iniciales de cualquier perfil (SOLO desde el SQL Editor).
-- Si el nombre ya existe no hace nada y devuelve NULL.
create or replace function privado.crear_usuario_inicial(p_nombre text, p_pin text, p_rol text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_rol not in ('admin', 'operario', 'compras', 'solicitante') then
    raise exception 'Perfil inválido: %', p_rol;
  end if;
  perform privado.validar_pin(p_pin);
  insert into privado.operarios (nombre, pin_hash, rol)
  values (trim(p_nombre), extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), p_rol)
  on conflict (nombre) do nothing
  returning id_operario into v_id;
  return v_id;
end $$;

-- Exige que el usuario tenga uno de los perfiles indicados.
create or replace function privado.exigir_rol(p_op privado.operarios, p_roles text[], p_accion text)
returns void language plpgsql set search_path = '' as $$
begin
  if not (p_op.rol = any (p_roles)) then
    raise exception 'Tu perfil no permite %.', p_accion using hint = 'SIN_PERMISO';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 4. API PÚBLICA (RPC) — lo único que la web puede ejecutar
-- ---------------------------------------------------------------------

-- Lista de operarios activos para el selector de ingreso (sin PIN).
drop function if exists public.listar_operarios();
create or replace function public.listar_operarios()
returns table (id_operario uuid, nombre text, rol text)
language sql stable security definer set search_path = '' as $$
  select o.id_operario, o.nombre, o.rol from privado.operarios o where o.activo order by o.nombre;
$$;

-- Ingreso con PIN. Devuelve JSON {ok, ...}. No usa RAISE en los fallos
-- para que el contador de intentos se guarde (5 fallos => bloqueo 15 min).
create or replace function public.iniciar_sesion(p_id_operario uuid, p_pin text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_op    privado.operarios;
  v_token uuid;
  v_exp   timestamptz := now() + interval '10 hours';
begin
  select * into v_op from privado.operarios
   where id_operario = p_id_operario and activo
     for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Operario no encontrado o inactivo.');
  end if;

  if v_op.bloqueado_hasta is not null and v_op.bloqueado_hasta > now() then
    return jsonb_build_object('ok', false, 'error',
      format('Operario bloqueado por intentos fallidos. Intente de nuevo en %s min.',
             ceil(extract(epoch from v_op.bloqueado_hasta - now()) / 60)::int));
  end if;

  if p_pin is null or extensions.crypt(p_pin, v_op.pin_hash) <> v_op.pin_hash then
    update privado.operarios
       set intentos_fallidos = case when intentos_fallidos + 1 >= 5 then 0 else intentos_fallidos + 1 end,
           bloqueado_hasta   = case when intentos_fallidos + 1 >= 5 then now() + interval '15 minutes' else null end
     where id_operario = v_op.id_operario;
    return jsonb_build_object('ok', false, 'error',
      case when v_op.intentos_fallidos + 1 >= 5
           then 'PIN incorrecto. Operario bloqueado durante 15 minutos.'
           else format('PIN incorrecto. Intentos restantes: %s.', 5 - (v_op.intentos_fallidos + 1)) end);
  end if;

  update privado.operarios set intentos_fallidos = 0, bloqueado_hasta = null
   where id_operario = v_op.id_operario;
  delete from privado.sesiones where expira_en < now();
  insert into privado.sesiones (id_operario, expira_en) values (v_op.id_operario, v_exp)
  returning token into v_token;

  return jsonb_build_object('ok', true, 'token', v_token, 'id_operario', v_op.id_operario,
                            'nombre', v_op.nombre, 'rol', v_op.rol, 'expira_en', v_exp);
end $$;

create or replace function public.sesion_actual(p_token uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('token', s.token, 'id_operario', o.id_operario, 'nombre', o.nombre,
                            'rol', o.rol, 'expira_en', s.expira_en)
    from privado.sesiones s
    join privado.operarios o on o.id_operario = s.id_operario
   where s.token = p_token and s.expira_en > now() and o.activo;
$$;

create or replace function public.cerrar_sesion(p_token uuid)
returns void
language sql security definer set search_path = '' as $$
  delete from privado.sesiones where token = p_token;
$$;

-- ENTRADA / SALIDA (cualquier operario con sesión válida).
create or replace function public.registrar_movimiento(
  p_token              uuid,
  p_id_producto        text,
  p_tipo_movimiento    text,
  p_cantidad           numeric,
  p_orden_trabajo      text default null,
  p_referencia_destino text default null,
  p_observaciones      text default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_op  privado.operarios;
  v_mov public.movimientos;
begin
  v_op  := privado.operario_de_sesion(p_token);
  if upper(trim(coalesce(p_tipo_movimiento, ''))) = 'SALIDA' then
    perform privado.exigir_rol(v_op, array['admin', 'operario'], 'sacar material del almacén');
  else
    perform privado.exigir_rol(v_op, array['admin', 'operario', 'compras'], 'recibir material');
  end if;
  v_mov := privado.aplicar_movimiento(v_op.id_operario, v_op.nombre, p_id_producto, p_tipo_movimiento,
                                      p_cantidad, p_orden_trabajo, p_referencia_destino, p_observaciones);
  return to_jsonb(v_mov);
end $$;

-- Nueva referencia / calibre (solo administrador). El stock inicial entra como movimiento.
create or replace function public.crear_producto(
  p_token             uuid,
  p_id_producto       text,
  p_categoria         text,
  p_calibre_medida    text,
  p_material_acabado  text,
  p_unidad_medida     text,
  p_stock_minimo      numeric,
  p_ubicacion_almacen text    default null,
  p_descripcion       text    default null,
  p_stock_inicial     numeric default 0
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_op   privado.operarios;
  v_id   text := upper(trim(coalesce(p_id_producto, '')));
  v_prod public.productos;
begin
  v_op := privado.operario_de_sesion(p_token, true);

  if v_id !~ '^[A-Z0-9][A-Z0-9._-]{2,39}$' then
    raise exception 'Código inválido: use de 3 a 40 caracteres (A-Z, 0-9, guion, punto o guion bajo).';
  end if;
  if exists (select 1 from public.productos where id_producto = v_id) then
    raise exception 'Ya existe una referencia con el código %.', v_id;
  end if;
  if p_categoria not in ('Tornillo', 'Resorte', 'Puntilla') then
    raise exception 'Categoría inválida: %', p_categoria;
  end if;
  if p_unidad_medida not in ('Unidad', 'Caja x 100', 'Kilogramo') then
    raise exception 'Unidad de medida inválida: %', p_unidad_medida;
  end if;
  if coalesce(trim(p_calibre_medida), '') = '' or coalesce(trim(p_material_acabado), '') = '' then
    raise exception 'Calibre/medida y material/acabado son obligatorios.';
  end if;
  if coalesce(p_stock_minimo, 0) < 0 or coalesce(p_stock_inicial, 0) < 0 then
    raise exception 'Los valores de stock no pueden ser negativos.';
  end if;

  insert into public.productos (id_producto, categoria, calibre_medida, material_acabado, unidad_medida,
                                stock_actual, stock_minimo, ubicacion_almacen, descripcion)
  values (v_id, p_categoria, left(trim(p_calibre_medida), 80), left(trim(p_material_acabado), 80),
          p_unidad_medida, 0, coalesce(p_stock_minimo, 0),
          nullif(left(trim(coalesce(p_ubicacion_almacen, '')), 40), ''),
          nullif(left(trim(coalesce(p_descripcion, '')), 200), ''));

  if coalesce(p_stock_inicial, 0) > 0 then
    perform privado.aplicar_movimiento(v_op.id_operario, v_op.nombre, v_id, 'ENTRADA', p_stock_inicial,
                                       null, 'INVENTARIO INICIAL', 'Stock inicial al crear la referencia');
  end if;

  select * into v_prod from public.productos where id_producto = v_id;
  return to_jsonb(v_prod);
end $$;

-- Editar datos descriptivos (no el stock, ni la unidad, ni la categoría). Solo administrador.
create or replace function public.actualizar_producto(
  p_token             uuid,
  p_id_producto       text,
  p_calibre_medida    text,
  p_material_acabado  text,
  p_stock_minimo      numeric,
  p_ubicacion_almacen text,
  p_descripcion       text,
  p_activo            boolean default true
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_prod public.productos;
begin
  perform privado.operario_de_sesion(p_token, true);
  if coalesce(trim(p_calibre_medida), '') = '' or coalesce(trim(p_material_acabado), '') = '' then
    raise exception 'Calibre/medida y material/acabado son obligatorios.';
  end if;
  if coalesce(p_stock_minimo, 0) < 0 then
    raise exception 'El stock mínimo no puede ser negativo.';
  end if;

  update public.productos
     set calibre_medida    = left(trim(p_calibre_medida), 80),
         material_acabado  = left(trim(p_material_acabado), 80),
         stock_minimo      = coalesce(p_stock_minimo, 0),
         ubicacion_almacen = nullif(left(trim(coalesce(p_ubicacion_almacen, '')), 40), ''),
         descripcion       = nullif(left(trim(coalesce(p_descripcion, '')), 200), ''),
         activo            = coalesce(p_activo, true),
         actualizado_en    = now()
   where id_producto = upper(trim(p_id_producto))
  returning * into v_prod;
  if not found then
    raise exception 'La referencia % no existe.', p_id_producto;
  end if;
  return to_jsonb(v_prod);
end $$;

-- Gestión de operarios (solo administrador).
create or replace function public.admin_listar_operarios(p_token uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.operario_de_sesion(p_token, true);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id_operario', o.id_operario, 'nombre', o.nombre, 'rol', o.rol, 'activo', o.activo,
             'bloqueado_hasta', case when o.bloqueado_hasta > now() then o.bloqueado_hasta end,
             'creado_en', o.creado_en)
           order by o.activo desc, o.nombre)
      from privado.operarios o), '[]'::jsonb);
end $$;

create or replace function public.admin_crear_operario(
  p_token uuid, p_nombre text, p_pin text, p_rol text default 'operario')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_nombre text := left(trim(coalesce(p_nombre, '')), 60);
  v_id     uuid;
begin
  perform privado.operario_de_sesion(p_token, true);
  if length(v_nombre) < 3 then
    raise exception 'El nombre debe tener al menos 3 caracteres.';
  end if;
  if coalesce(p_rol, '') not in ('admin', 'operario', 'compras', 'solicitante') then
    raise exception 'Perfil inválido: %', p_rol;
  end if;
  perform privado.validar_pin(p_pin);
  if exists (select 1 from privado.operarios where lower(nombre) = lower(v_nombre)) then
    raise exception 'Ya existe un operario llamado %.', v_nombre;
  end if;

  insert into privado.operarios (nombre, pin_hash, rol)
  values (v_nombre, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), p_rol)
  returning id_operario into v_id;
  return jsonb_build_object('id_operario', v_id, 'nombre', v_nombre, 'rol', p_rol);
end $$;

drop function if exists public.admin_actualizar_operario(uuid, uuid, text, text, boolean);
create or replace function public.admin_actualizar_operario(
  p_token       uuid,
  p_id_operario uuid,
  p_pin_nuevo   text    default null,
  p_rol         text    default null,
  p_activo      boolean default null,
  p_nombre      text    default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_admin  privado.operarios;
  v_nombre text := nullif(left(trim(coalesce(p_nombre, '')), 60), '');
begin
  v_admin := privado.operario_de_sesion(p_token, true);
  if p_id_operario = v_admin.id_operario and (p_activo is false or (p_rol is not null and p_rol <> 'admin')) then
    raise exception 'No puede desactivarse ni quitarse el rol de administrador a sí mismo.';
  end if;
  if p_pin_nuevo is not null then
    perform privado.validar_pin(p_pin_nuevo);
  end if;
  if p_rol is not null and p_rol not in ('admin', 'operario', 'compras', 'solicitante') then
    raise exception 'Perfil inválido: %', p_rol;
  end if;
  if v_nombre is not null then
    if length(v_nombre) < 3 then
      raise exception 'El nombre debe tener al menos 3 caracteres.';
    end if;
    if exists (select 1 from privado.operarios where lower(nombre) = lower(v_nombre) and id_operario <> p_id_operario) then
      raise exception 'Ya existe una persona llamada %.', v_nombre;
    end if;
  end if;

  update privado.operarios
     set pin_hash          = case when p_pin_nuevo is not null
                                  then extensions.crypt(p_pin_nuevo, extensions.gen_salt('bf', 8))
                                  else pin_hash end,
         nombre            = coalesce(v_nombre, nombre),
         rol               = coalesce(p_rol, rol),
         activo            = coalesce(p_activo, activo),
         intentos_fallidos = case when p_pin_nuevo is not null or p_activo then 0 else intentos_fallidos end,
         bloqueado_hasta   = case when p_pin_nuevo is not null or p_activo then null else bloqueado_hasta end
   where id_operario = p_id_operario;
  if not found then
    raise exception 'Operario no encontrado.';
  end if;

  -- Cambiar PIN o desactivar cierra todas las sesiones abiertas de ese operario.
  if p_pin_nuevo is not null or p_activo is false then
    delete from privado.sesiones where id_operario = p_id_operario;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
-- 4b. SOLICITUDES DE MATERIAL
-- ---------------------------------------------------------------------

-- Pedir material (perfiles: solicitante, operario, admin).
create or replace function public.crear_solicitud(
  p_token         uuid,
  p_id_producto   text,
  p_cantidad      numeric,
  p_orden_trabajo text,
  p_destino       text default null,
  p_nota          text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_op   privado.operarios;
  v_prod public.productos;
  v_cant numeric := round(p_cantidad, 3);
  v_sol  public.solicitudes;
begin
  v_op := privado.operario_de_sesion(p_token);
  perform privado.exigir_rol(v_op, array['admin', 'operario', 'solicitante'], 'hacer solicitudes');
  select * into v_prod from public.productos where id_producto = upper(trim(p_id_producto));
  if not found or not v_prod.activo then
    raise exception 'La referencia % no existe o está inactiva.', p_id_producto;
  end if;
  if v_cant is null or v_cant <= 0 then
    raise exception 'La cantidad debe ser mayor que cero.';
  end if;
  if v_prod.unidad_medida <> 'Kilogramo' and v_cant <> trunc(v_cant) then
    raise exception 'La unidad "%" solo admite cantidades enteras.', v_prod.unidad_medida;
  end if;
  if coalesce(trim(p_orden_trabajo), '') = '' then
    raise exception 'La solicitud requiere el número de orden de trabajo.';
  end if;

  insert into public.solicitudes (id_producto, cantidad, orden_trabajo, destino, nota, id_solicitante, nombre_solicitante)
  values (v_prod.id_producto, v_cant, left(trim(p_orden_trabajo), 60),
          nullif(left(trim(coalesce(p_destino, '')), 120), ''),
          nullif(left(trim(coalesce(p_nota, '')), 500), ''),
          v_op.id_operario, v_op.nombre)
  returning * into v_sol;
  return to_jsonb(v_sol);
end $$;

-- Entregar (genera la SALIDA en el kardex) o rechazar (perfiles: operario, admin).
create or replace function public.atender_solicitud(
  p_token        uuid,
  p_id_solicitud bigint,
  p_accion       text,
  p_motivo       text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_op  privado.operarios;
  v_sol public.solicitudes;
  v_mov public.movimientos;
begin
  v_op := privado.operario_de_sesion(p_token);
  perform privado.exigir_rol(v_op, array['admin', 'operario'], 'atender solicitudes');
  select * into v_sol from public.solicitudes where id_solicitud = p_id_solicitud for update;
  if not found then
    raise exception 'La solicitud #% no existe.', p_id_solicitud;
  end if;
  if v_sol.estado <> 'PENDIENTE' then
    raise exception 'La solicitud #% ya no está pendiente (%).', p_id_solicitud, lower(v_sol.estado);
  end if;

  if upper(coalesce(p_accion, '')) = 'ENTREGAR' then
    v_mov := privado.aplicar_movimiento(
      v_op.id_operario, v_op.nombre, v_sol.id_producto, 'SALIDA', v_sol.cantidad,
      v_sol.orden_trabajo, v_sol.destino,
      left(format('Solicitud #%s de %s', v_sol.id_solicitud, v_sol.nombre_solicitante)
           || coalesce(' · ' || v_sol.nota, ''), 500));
    update public.solicitudes
       set estado = 'ENTREGADA', id_atiende = v_op.id_operario, nombre_atiende = v_op.nombre,
           atendida_en = now(), id_movimiento = v_mov.id_movimiento
     where id_solicitud = v_sol.id_solicitud
    returning * into v_sol;
  elsif upper(coalesce(p_accion, '')) = 'RECHAZAR' then
    if coalesce(trim(p_motivo), '') = '' then
      raise exception 'Escribe el motivo del rechazo.';
    end if;
    update public.solicitudes
       set estado = 'RECHAZADA', id_atiende = v_op.id_operario, nombre_atiende = v_op.nombre,
           atendida_en = now(), motivo = left(trim(p_motivo), 300)
     where id_solicitud = v_sol.id_solicitud
    returning * into v_sol;
  else
    raise exception 'Acción inválida: %', p_accion;
  end if;
  return to_jsonb(v_sol);
end $$;

-- Cancelar una solicitud pendiente (quien la hizo, o un administrador).
create or replace function public.cancelar_solicitud(p_token uuid, p_id_solicitud bigint)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_op  privado.operarios;
  v_sol public.solicitudes;
begin
  v_op := privado.operario_de_sesion(p_token);
  select * into v_sol from public.solicitudes where id_solicitud = p_id_solicitud for update;
  if not found then
    raise exception 'La solicitud #% no existe.', p_id_solicitud;
  end if;
  if v_sol.id_solicitante is distinct from v_op.id_operario and v_op.rol <> 'admin' then
    raise exception 'Solo quien hizo la solicitud puede cancelarla.' using hint = 'SIN_PERMISO';
  end if;
  if v_sol.estado <> 'PENDIENTE' then
    raise exception 'La solicitud #% ya no está pendiente.', p_id_solicitud;
  end if;
  update public.solicitudes
     set estado = 'CANCELADA', id_atiende = v_op.id_operario, nombre_atiende = v_op.nombre, atendida_en = now()
   where id_solicitud = v_sol.id_solicitud
  returning * into v_sol;
  return to_jsonb(v_sol);
end $$;

-- ---------------------------------------------------------------------
-- 4c. RESTAURAR COPIA DE SEGURIDAD (solo administrador y solo con la base vacía)
--     Pensado para recuperar el inventario en un proyecto nuevo de Supabase.
-- ---------------------------------------------------------------------
create or replace function public.restaurar_copia(p_token uuid, p_copia jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n_prod int; n_mov int; n_sol int;
begin
  perform privado.operario_de_sesion(p_token, true);
  if coalesce(p_copia ->> 'app', '') <> 'inventario-tornilleria' then
    raise exception 'El archivo no es una copia de seguridad de esta app.';
  end if;
  if exists (select 1 from public.productos) or exists (select 1 from public.movimientos) then
    raise exception 'Solo se puede restaurar en una base de datos vacía (sin productos ni movimientos).';
  end if;

  insert into public.productos (id_producto, categoria, calibre_medida, material_acabado, unidad_medida,
                                stock_actual, stock_minimo, ubicacion_almacen, descripcion, activo, creado_en, actualizado_en)
  select x.id_producto, x.categoria, x.calibre_medida, x.material_acabado, x.unidad_medida,
         x.stock_actual, coalesce(x.stock_minimo, 0), x.ubicacion_almacen, x.descripcion, coalesce(x.activo, true),
         coalesce(x.creado_en, now()), coalesce(x.actualizado_en, now())
    from jsonb_to_recordset(coalesce(p_copia -> 'productos', '[]'::jsonb)) as x(
         id_producto text, categoria text, calibre_medida text, material_acabado text, unidad_medida text,
         stock_actual numeric, stock_minimo numeric, ubicacion_almacen text, descripcion text, activo boolean,
         creado_en timestamptz, actualizado_en timestamptz);
  get diagnostics n_prod = row_count;

  insert into public.movimientos (id_producto, tipo_movimiento, cantidad, saldo_resultante, fecha_hora,
                                  nombre_operario, orden_trabajo, referencia_destino, observaciones)
  select x.id_producto, x.tipo_movimiento, x.cantidad, x.saldo_resultante, x.fecha_hora,
         x.nombre_operario, x.orden_trabajo, x.referencia_destino, x.observaciones
    from jsonb_to_recordset(coalesce(p_copia -> 'movimientos', '[]'::jsonb)) as x(
         id_movimiento bigint, id_producto text, tipo_movimiento text, cantidad numeric, saldo_resultante numeric,
         fecha_hora timestamptz, nombre_operario text, orden_trabajo text, referencia_destino text, observaciones text)
   order by x.id_movimiento;
  get diagnostics n_mov = row_count;

  insert into public.solicitudes (id_producto, cantidad, orden_trabajo, destino, nota, estado, nombre_solicitante,
                                  creada_en, nombre_atiende, atendida_en, motivo)
  select x.id_producto, x.cantidad, x.orden_trabajo, x.destino, x.nota, x.estado, x.nombre_solicitante,
         x.creada_en, x.nombre_atiende, x.atendida_en, x.motivo
    from jsonb_to_recordset(coalesce(p_copia -> 'solicitudes', '[]'::jsonb)) as x(
         id_solicitud bigint, id_producto text, cantidad numeric, orden_trabajo text, destino text, nota text,
         estado text, nombre_solicitante text, creada_en timestamptz, nombre_atiende text, atendida_en timestamptz, motivo text)
   order by x.id_solicitud;
  get diagnostics n_sol = row_count;

  return jsonb_build_object('productos', n_prod, 'movimientos', n_mov, 'solicitudes', n_sol);
end $$;

-- ---------------------------------------------------------------------
-- 5. PERMISOS DE EJECUCIÓN
--    Postgres concede EXECUTE a PUBLIC por defecto: lo retiramos y damos
--    acceso explícito solo a la API pública.
-- ---------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname = any (array[
         'listar_operarios', 'iniciar_sesion', 'sesion_actual', 'cerrar_sesion',
         'registrar_movimiento', 'crear_producto', 'actualizar_producto',
         'admin_listar_operarios', 'admin_crear_operario', 'admin_actualizar_operario',
         'crear_solicitud', 'atender_solicitud', 'cancelar_solicitud', 'restaurar_copia'])
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;

  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'privado'::regnamespace
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 6. TIEMPO REAL (Supabase Realtime): saldo actualizado en todas las pantallas
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.productos;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.movimientos;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.solicitudes;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 7. DATOS DE EJEMPLO (solo si las tablas están vacías)
--    El stock se carga como ENTRADA "INVENTARIO INICIAL" para que el
--    Kardex cuadre desde el primer día.
-- ---------------------------------------------------------------------
do $$
declare
  r record;
begin
  if exists (select 1 from public.productos) or exists (select 1 from public.movimientos) then
    return;
  end if;

  insert into public.productos
    (id_producto, categoria, calibre_medida, material_acabado, unidad_medida, stock_minimo, ubicacion_almacen, descripcion)
  values
    ('TOR-M6X20-INOX',   'Tornillo', 'M6 x 20 mm',     'Acero inoxidable A2',                'Caja x 100', 5,   'E1-G01', 'Cabeza hexagonal DIN 933'),
    ('TOR-M8X30-G88',    'Tornillo', 'M8 x 30 mm',     'Acero grado 8.8 zincado',            'Caja x 100', 4,   'E1-G02', 'Cabeza hexagonal, rosca completa DIN 933'),
    ('TOR-M10X50-G88',   'Tornillo', 'M10 x 50 mm',    'Acero grado 8.8',                    'Caja x 100', 3,   'E1-G03', 'Cabeza hexagonal DIN 931'),
    ('TOR-14X2-GALV',    'Tornillo', '1/4" x 2"',      'Galvanizado',                        'Unidad',     200, 'E1-G04', 'Hexagonal UNC grado 5'),
    ('TOR-38X112-AC',    'Tornillo', '3/8" x 1-1/2"',  'Acero al carbono',                   'Unidad',     100, 'E1-G05', 'Hexagonal UNC grado 2'),
    ('TOR-DRY6X1-FOS',   'Tornillo', '#6 x 1"',        'Acero fosfatado',                    'Caja x 100', 10,  'E2-G01', 'Drywall punta aguda'),
    ('TOR-AUT10X34-ZN',  'Tornillo', '#10 x 3/4"',     'Acero zincado',                      'Caja x 100', 10,  'E2-G02', 'Autoperforante punta broca, cabeza hexagonal'),
    ('TOR-EST316X1-ZN',  'Tornillo', '3/16" x 1"',     'Acero zincado',                      'Unidad',     300, 'E2-G03', 'Tornillo estufa cabeza redonda con tuerca'),
    ('RES-C2X50-TEMP',   'Resorte',  'Alambre 2 mm x L50 mm x Ø ext 15 mm',   'Acero templado (cuerda de piano)', 'Unidad', 50, 'E3-G01', 'Compresión, extremos cerrados y esmerilados'),
    ('RES-C1X25-INOX',   'Resorte',  'Alambre 1 mm x L25 mm x Ø ext 8 mm',    'Acero inoxidable 302',             'Unidad', 60, 'E3-G02', 'Compresión'),
    ('RES-E15X80-GALV',  'Resorte',  'Alambre 1.5 mm x L80 mm x Ø ext 12 mm', 'Galvanizado',                      'Unidad', 30, 'E3-G03', 'Extensión con ganchos'),
    ('RES-T3X90-TEMP',   'Resorte',  'Alambre 3 mm x 90° x 6 espiras',        'Acero templado',                   'Unidad', 20, 'E3-G04', 'Torsión, patas rectas'),
    ('PUN-1C16-CAB',     'Puntilla', '1" Calibre 16',     'Acero al carbono brillante',      'Kilogramo', 10, 'E4-G01', 'Puntilla con cabeza'),
    ('PUN-2C12-CAB',     'Puntilla', '2" Calibre 12',     'Acero al carbono brillante',      'Kilogramo', 15, 'E4-G02', 'Puntilla con cabeza'),
    ('PUN-3C10-CAB',     'Puntilla', '3" Calibre 10',     'Acero al carbono brillante',      'Kilogramo', 15, 'E4-G03', 'Puntilla con cabeza'),
    ('PUN-212C11-ACE',   'Puntilla', '2-1/2" Calibre 11', 'Acero templado (para concreto)',  'Kilogramo', 5,  'E4-G04', 'Puntilla de acero estriada'),
    ('PUN-112C15-SC',    'Puntilla', '1-1/2" Calibre 15', 'Galvanizado',                     'Kilogramo', 4,  'E4-G05', 'Puntilla sin cabeza (acabados)');

  -- Saldos de apertura
  for r in
    select * from (values
      ('TOR-M6X20-INOX', 14), ('TOR-M8X30-G88', 5), ('TOR-M10X50-G88', 6), ('TOR-14X2-GALV', 420),
      ('TOR-38X112-AC', 150), ('TOR-DRY6X1-FOS', 25), ('TOR-AUT10X34-ZN', 8), ('TOR-EST316X1-ZN', 950),
      ('RES-C2X50-TEMP', 180), ('RES-C1X25-INOX', 60), ('RES-E15X80-GALV', 95), ('RES-T3X90-TEMP', 12),
      ('PUN-1C16-CAB', 18.5), ('PUN-2C12-CAB', 32), ('PUN-3C10-CAB', 15), ('PUN-212C11-ACE', 9),
      ('PUN-112C15-SC', 4)
    ) as t(id, cant)
  loop
    perform privado.aplicar_movimiento(null, 'Sistema (carga inicial)', r.id, 'ENTRADA', r.cant,
                                       null, 'INVENTARIO INICIAL', 'Saldo de apertura',
                                       now() - interval '10 days');
  end loop;

  -- Salidas de ejemplo (dejan algunos ítems en alerta)
  perform privado.aplicar_movimiento(null, 'Sistema (ejemplo)', 'TOR-M8X30-G88',  'SALIDA', 2,   'OT-2026-0141', 'Mantenimiento prensa 3',        null, now() - interval '7 days');
  perform privado.aplicar_movimiento(null, 'Sistema (ejemplo)', 'TOR-38X112-AC',  'SALIDA', 150, 'OT-2026-0147', 'Estructura bodega B',           null, now() - interval '5 days');
  perform privado.aplicar_movimiento(null, 'Sistema (ejemplo)', 'RES-C1X25-INOX', 'SALIDA', 20,  'OT-2026-0150', 'Línea 2 - válvulas',            null, now() - interval '3 days');
  perform privado.aplicar_movimiento(null, 'Sistema (ejemplo)', 'PUN-3C10-CAB',   'SALIDA', 8.8, 'OT-2026-0152', 'Formaleta obra Torre Norte',    null, now() - interval '2 days');
  perform privado.aplicar_movimiento(null, 'Sistema (ejemplo)', 'PUN-112C15-SC',  'SALIDA', 4,   'OT-2026-0153', 'Carpintería oficinas',          null, now() - interval '1 day');

  -- Una solicitud pendiente de ejemplo
  insert into public.solicitudes (id_producto, cantidad, orden_trabajo, destino, nota, nombre_solicitante, creada_en)
  values ('TOR-M6X20-INOX', 2, 'OT-2026-0160', 'Montaje línea 3', 'Para mañana temprano', 'Sistema (ejemplo)', now() - interval '2 hours');
end $$;

-- Recargar el esquema de la API para que las funciones nuevas aparezcan de inmediato.
notify pgrst, 'reload schema';

-- =====================================================================
--  SIGUIENTE PASO: cree los usuarios iniciales ejecutando en el SQL Editor
--  el archivo privado NO_SUBIR_A_GITHUB/usuarios_iniciales.sql
--  (administrador, almacén, compras y solicitudes, cada uno con su PIN).
--
--  O cree un usuario a mano (perfiles: admin, operario, compras, solicitante):
--    select privado.crear_usuario_inicial('Jefe de Almacén', '739154', 'admin');
--
--  Después, las demás personas se crean desde Ajustes > Personas con acceso.
-- =====================================================================
