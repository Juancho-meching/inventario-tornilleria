# Inventario de Tornillería · GitHub Pages + Supabase

Aplicación web estática (HTML + CSS + JavaScript) para controlar **entradas, salidas y saldo en tiempo real** de tornillos, resortes y puntillas. La base de datos es **Supabase (PostgreSQL)**, sin Excel y sin servidor propio.

| Archivo | Qué contiene |
|---|---|
| `index.html` | Estructura de las 5 pantallas: Inicio · Productos · Solicitudes · Historial · Ajustes |
| `styles.css` | Diseño inspirado en Apple: tipografía grande, listas agrupadas, paneles inferiores y modo oscuro automático |
| `config.js` | **El único archivo que se edita:** base de datos a la que se ancla la app y nombre de las copias |
| `api.js` | Conexión a Supabase, tiempo real y **modo de prueba** si no hay credenciales |
| `app.js` | Interfaz, flujos guiados, solicitudes, conexión y copias de seguridad |
| `setup.sql` | Tablas, perfiles, solicitudes, RLS, funciones con PIN y datos de prueba |
| `NO_SUBIR_A_GITHUB/` | 🔒 **Privado.** `CLAVES_INICIALES.txt` (PIN de cada usuario) y `usuarios_iniciales.sql` |

### Perfiles y claves
| Perfil | Usuarios iniciales | Qué puede hacer |
|---|---|---|
| **Administrador** | Administrador | Todo: productos, personas, conexión y copias de seguridad |
| **Almacén** | Almacén 1, 2 y 3 | Sacar y recibir material, **entregar o rechazar solicitudes** |
| **Compras** | Compras 1 y 2 | Recibir material y ver lo que **hay que pedir** |
| **Solicitudes** | Solicitudes 1, 2 y 3 | **Pedir material** al almacén y ver cómo va cada pedido |

Cada usuario tiene un **PIN aleatorio de 6 dígitos** generado en `NO_SUBIR_A_GITHUB/CLAVES_INICIALES.txt`. Ese archivo y `usuarios_iniciales.sql` **nunca se suben a GitHub** (están en `.gitignore`). Después de crearlos, el administrador cambia "Almacén 1", "Compras 1", etc. por el nombre real de cada persona en *Ajustes → Personas con acceso*.

### Flujo de solicitudes
1. Una persona con perfil **Solicitudes** toca *Pedir material*, elige el producto, la cantidad y la orden de trabajo.
2. El **Almacén** ve la solicitud en *Inicio → Por entregar* y en la pestaña *Solicitudes*, con un contador rojo.
3. Si hay suficiente, toca **Entregar**: la app registra la salida en el historial con la nota *"Solicitud #N de …"*. Si no hay, toca **Rechazar** y escribe el motivo.
4. Quien pidió ve el estado: *Pendiente → Entregada / Rechazada*. Puede cancelarla mientras esté pendiente.

### Copia de seguridad local
En *Ajustes → Copia de seguridad* (solo administrador):
- **Elegir carpeta:** en Chrome o Edge de computador se elige una carpeta fija, por ejemplo `Documentos\Inventario_Tornilleria\copias`. En otros navegadores los archivos van a *Descargas*.
- **Guardar copia ahora:** se crean 3 archivos: `copia_almacen_FECHA.json` (copia completa), `inventario_FECHA.csv` e `historial_FECHA.csv` (se abren en Excel).
- La app **recuerda al administrador** en Inicio si pasaron más de 7 días sin copia. El plazo se cambia en `config.js`.
- **Restaurar:** carga un `.json` de copia, pero solo en una base de datos **vacía**, como un proyecto nuevo de Supabase. Así nunca se mezclan ni se borran datos.

### Conexión a la base de datos
- **Para todos los equipos (recomendado):** escriba URL y clave pública en `config.js` antes de subir a GitHub.
- **Desde la app:** *Ajustes → Conexión a la base de datos*. El administrador pega la URL y la clave, toca **Probar** y luego **Guardar y conectar**. Esa conexión queda guardada **solo en ese equipo**. La app rechaza claves secretas (`service_role` / `sb_secret_`).

### Pensada para personas sin experiencia en inventarios
- **Lenguaje cotidiano:** "Sacar material" / "Recibir material" en vez de *salida/entrada*, "Historial" en vez de *kardex*, "Avisar cuando queden" en vez de *stock mínimo*.
- **Una pregunta por pantalla:** ¿Qué vas a sacar? → ¿Cuántas cajas? → ¿Para qué es? → Revisa y confirma. La app no deja sacar más de lo que hay y pide la orden de trabajo.
- **Inicio como punto de partida:** dos botones grandes, la lista de lo que **hay que pedir** y los últimos movimientos.
- **Ayuda integrada** en *Ajustes*, con preguntas frecuentes.

---

## Guía de despliegue en 5 minutos

### 1. Crear la base de datos (Supabase)
1. Entre a <https://supabase.com>, cree una cuenta gratuita y luego **New project** (anote la contraseña de la base de datos).
2. Abra **SQL Editor → New query**, pegue el contenido completo de `setup.sql` y pulse **Run**. Debe terminar con *Success*.
3. En una consulta nueva, pegue el contenido de **`NO_SUBIR_A_GITHUB/usuarios_iniciales.sql`** y pulse **Run**. Se crean los 9 usuarios iniciales con su PIN.
   - Para crear uno a mano: `select privado.crear_usuario_inicial('Nombre', 'PIN', 'admin');` (perfiles: `admin`, `operario`, `compras`, `solicitante`).

### 2. Copiar las credenciales públicas
En **Project Settings → API** (o **Connect**) copie:
- **Project URL**: `https://xxxx.supabase.co`
- **anon public key** (o **publishable key** `sb_publishable_…`)

Péguelas en `config.js`:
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
2. **Add file → Upload files**, arrastre `index.html`, `styles.css`, `config.js`, `api.js`, `app.js`, `setup.sql`, `.gitignore` y `README.md`. Pulse **Commit changes**.
   - ⛔ **No arrastre la carpeta `NO_SUBIR_A_GITHUB`**: contiene los PIN.

### 4. Activar GitHub Pages
1. En el repositorio: **Settings → Pages**.
2. **Source:** *Deploy from a branch* → Branch **main**, carpeta **/ (root)** → **Save**.
3. En 1–2 minutos aparece el enlace: `https://SU-USUARIO.github.io/inventario-tornilleria/`.
   > En cuentas gratuitas, GitHub Pages requiere que el repositorio sea **público**. Con GitHub Pro/Team puede publicarse desde un repositorio privado.

### 5. Primer uso
1. Abra el enlace, toque **Entrar**, elija **Administrador** y escriba su PIN (está en `CLAVES_INICIALES.txt`).
2. En **Ajustes → Personas con acceso**, cambie los nombres genéricos por los reales y entregue a cada persona **solo su PIN**.
3. En **Ajustes → Copia de seguridad**, elija la carpeta de copias y guarde la primera.
4. Agréguela a la pantalla de inicio del celular (Compartir → *Añadir a pantalla de inicio*).

> **Probar sin base de datos:** si `SUPABASE_URL` está vacío en `config.js`, la app abre en *modo de prueba* con datos en memoria. PIN de prueba: Jefe de Almacén `2580` · Carlos, almacén `1470` · Laura, compras `3690` · Pedro, solicitudes `7410`.

---

## Cómo funciona la seguridad (por qué la *anon key* pública no es un riesgo)

La clave `anon` está diseñada para ir en el código público. Lo que protege los datos es la configuración de la base de datos, que `setup.sql` deja así:

| Recurso | Qué puede hacer alguien con la anon key |
|---|---|
| `productos`, `movimientos` | **Solo leer** (política RLS `SELECT`). Sin políticas de `INSERT/UPDATE/DELETE` y con `REVOKE` explícito: no puede crear, modificar ni borrar nada directamente. |
| Esquema `privado` (operarios, PIN, sesiones) | **Nada.** No está expuesto por la API y no tiene permisos para `anon`. |
| Funciones RPC | Solo las 14 funciones públicas. Todas, salvo `listar_operarios` e `iniciar_sesion`, exigen un **token de sesión** válido. |

**Flujo con PIN:**
1. `iniciar_sesion(operario, PIN)` compara el PIN con su hash **bcrypt** y entrega un token aleatorio válido por 10 horas (un turno).
2. **5 PIN errados → bloqueo de 15 minutos** para ese operario.
3. `registrar_movimiento(token, …)` valida el token, **bloquea la fila del producto** (`SELECT … FOR UPDATE`), comprueba stock y actualiza saldo + kardex **en una sola transacción**. Si dos celulares despachan a la vez, el segundo espera y se valida con el saldo real.
4. Los permisos se validan **en la base de datos**, no solo en la pantalla: sacar material exige perfil Almacén o Administrador; recibir, Almacén, Compras o Administrador; entregar solicitudes, Almacén o Administrador. Crear productos, gestionar personas y restaurar copias exige **Administrador**.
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
