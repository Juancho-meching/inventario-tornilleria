# Inventario de Tornillería · GitHub Pages + Supabase

Aplicación web estática (HTML + CSS + JavaScript) para controlar **entradas, salidas y saldo en tiempo real** de tornillos, resortes y puntillas. La base de datos es **Supabase (PostgreSQL)**, sin Excel y sin servidor propio.

| Archivo | Qué contiene |
|---|---|
| `index.html` | Interfaz: Inventario · Entrada/Salida · Nueva referencia · Kardex · Operarios |
| `styles.css` | Diseño *mobile-first* (tarjetas en celular, tabla en computador, modo oscuro automático) |
| `app.js` | Lógica, conexión a Supabase, tiempo real y **modo demostración** si no hay credenciales |
| `setup.sql` | Tablas, restricciones, RLS, funciones con PIN y datos de prueba |

---

## Guía de despliegue en 5 minutos

### 1. Crear la base de datos (Supabase)
1. Entre a <https://supabase.com>, cree una cuenta gratuita y luego **New project** (anote la contraseña de la base de datos).
2. Abra **SQL Editor → New query**, pegue el contenido completo de `setup.sql` y pulse **Run**. Debe terminar con *Success*.
3. En una consulta nueva, cree **su** administrador con **su propio PIN** (6 dígitos recomendado). Esta línea no debe subirse a GitHub:
   ```sql
   select privado.crear_admin_inicial('Jefe de Almacén', '739154');
   ```

### 2. Copiar las credenciales públicas
En **Project Settings → API** (o **Connect**) copie:
- **Project URL**: `https://xxxx.supabase.co`
- **anon public key** (o **publishable key** `sb_publishable_…`)

Péguelas al inicio de `app.js`:
```js
const CONFIG = {
  SUPABASE_URL: 'https://xxxx.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOi...',
  ...
};
```
> ⚠️ **Nunca** use la clave `service_role` / `secret` en el frontend: esa clave se salta toda la seguridad.

### 3. Subir a GitHub
1. En GitHub: **New repository** (por ejemplo `inventario-tornilleria`), público o privado.
2. **Add file → Upload files**, arrastre `index.html`, `styles.css`, `app.js` y `README.md`. Pulse **Commit changes**.
   - `setup.sql` puede subirse: no contiene secretos. El PIN del administrador **no** está en él.

### 4. Activar GitHub Pages
1. En el repositorio: **Settings → Pages**.
2. **Source:** *Deploy from a branch* → Branch **main**, carpeta **/ (root)** → **Save**.
3. En 1–2 minutos aparece el enlace: `https://SU-USUARIO.github.io/inventario-tornilleria/`.
   > En cuentas gratuitas, GitHub Pages requiere que el repositorio sea **público**. Con GitHub Pro/Team puede publicarse desde un repositorio privado.

### 5. Primer uso
1. Abra el enlace, pulse **Ingresar con PIN**, elija su nombre y escriba su PIN.
2. En la pestaña **Operarios**, cree a los almacenistas con su PIN.
3. Agréguela a la pantalla de inicio del celular (Compartir → *Añadir a pantalla de inicio*).

> **Probar sin base de datos:** si `SUPABASE_URL` está vacío, la app abre en *modo demostración* con datos en memoria. PIN de prueba: `Jefe de Almacén (demo)` → `2580`, `Carlos Ruiz (demo)` → `1470`.

---

## Cómo funciona la seguridad (por qué la *anon key* pública no es un riesgo)

La clave `anon` está diseñada para ir en el código público. Lo que protege los datos es la configuración de la base de datos, que `setup.sql` deja así:

| Recurso | Qué puede hacer alguien con la anon key |
|---|---|
| `productos`, `movimientos` | **Solo leer** (política RLS `SELECT`). Sin políticas de `INSERT/UPDATE/DELETE` y con `REVOKE` explícito: no puede crear, modificar ni borrar nada directamente. |
| Esquema `privado` (operarios, PIN, sesiones) | **Nada.** No está expuesto por la API y no tiene permisos para `anon`. |
| Funciones RPC | Solo las 10 funciones públicas. Todas, salvo `listar_operarios` e `iniciar_sesion`, exigen un **token de sesión** válido. |

**Flujo con PIN:**
1. `iniciar_sesion(operario, PIN)` compara el PIN con su hash **bcrypt** y entrega un token aleatorio válido por 10 horas (un turno).
2. **5 PIN errados → bloqueo de 15 minutos** para ese operario.
3. `registrar_movimiento(token, …)` valida el token, **bloquea la fila del producto** (`SELECT … FOR UPDATE`), comprueba stock y actualiza saldo + kardex **en una sola transacción**. Si dos celulares despachan a la vez, el segundo espera y se valida con el saldo real.
4. Crear o editar referencias y gestionar operarios exige rol **admin**.
5. La app cierra la sesión tras **15 minutos sin uso** (configurable en `CONFIG.MINUTOS_INACTIVIDAD`).

**Reglas de negocio aplicadas en la base de datos (no solo en la pantalla):**
- `CHECK (stock_actual >= 0)` y `CHECK (saldo_resultante >= 0)`: es imposible guardar stock negativo.
- Una `SALIDA` sin **orden de trabajo** es rechazada (`CHECK salida_requiere_orden_trabajo`).
- Unidades `Unidad` y `Caja x 100` solo admiten enteros; `Kilogramo` admite decimales.
- El **kardex es inmutable**: un *trigger* impide editar o borrar movimientos. Los errores se corrigen con un movimiento de ajuste (ej. ENTRADA con observación *"Anula salida #123"*).
- El nombre del operario lo pone el servidor a partir del PIN: nadie puede registrar a nombre de otro.

**Consideraciones:**
- El inventario y el kardex son **de lectura pública** para quien tenga el enlace. Si necesita ocultarlos, cambie las políticas `productos_lectura` y `movimientos_lectura` y lea los datos mediante funciones RPC que exijan token.
- Un PIN de 4 dígitos es cómodo pero débil; use 6 dígitos para administradores.

---

## Mantenimiento útil (SQL Editor)

**Verificar que el stock cuadra con el kardex:**
```sql
select p.id_producto, p.stock_actual,
       coalesce(sum(case when m.tipo_movimiento = 'ENTRADA' then m.cantidad else -m.cantidad end), 0) as saldo_kardex
from productos p left join movimientos m using (id_producto)
group by p.id_producto, p.stock_actual
having p.stock_actual <> coalesce(sum(case when m.tipo_movimiento = 'ENTRADA' then m.cantidad else -m.cantidad end), 0);
-- Sin filas = todo cuadra.
```

**Consumo por orden de trabajo (último mes):**
```sql
select orden_trabajo, id_producto, sum(cantidad) as total
from movimientos
where tipo_movimiento = 'SALIDA' and fecha_hora > now() - interval '30 days'
group by 1, 2 order by 1, 2;
```

**Desbloquear o reiniciar un PIN olvidado** (si no hay otro admin disponible):
```sql
update privado.operarios
set pin_hash = extensions.crypt('NUEVO_PIN', extensions.gen_salt('bf', 8)),
    intentos_fallidos = 0, bloqueado_hasta = null
where nombre = 'Jefe de Almacén';
```

**Borrar los datos de ejemplo antes de arrancar en real** (el trigger no aplica a `TRUNCATE`):
```sql
truncate table movimientos, productos restart identity;
```

---

## Estructura de datos

**`productos`** · `id_producto` (SKU, ej. `TOR-M6X20-INOX`) · `categoria` (Tornillo / Resorte / Puntilla) · `calibre_medida` · `material_acabado` · `unidad_medida` (Unidad / Caja x 100 / Kilogramo) · `stock_actual` · `stock_minimo` · `ubicacion_almacen` · `descripcion` · `activo`

**`movimientos`** · `id_movimiento` · `id_producto` (FK) · `tipo_movimiento` (ENTRADA / SALIDA) · `cantidad` · `saldo_resultante` · `fecha_hora` (automática, con zona horaria) · `nombre_operario` (del PIN) · `orden_trabajo` (obligatoria en salidas) · `referencia_destino` · `observaciones`

**`privado.operarios`** · nombre · hash del PIN · rol (operario / admin) · activo · control de intentos
