/* =====================================================================
   CONFIGURACIÓN — el único archivo que necesita editar.

   Pegue aquí los datos de su proyecto Supabase (Project Settings > API).
   La clave "anon" / "publishable" es PÚBLICA por diseño: la seguridad la
   dan las reglas RLS y las funciones con PIN de setup.sql.
   NUNCA pegue aquí la clave "service_role" / "secret".

   Si los deja vacíos, la app abre en MODO DE PRUEBA (datos en memoria).
   ===================================================================== */
const CONFIG = {
  // ---- Base de datos a la que queda anclada la app (para TODOS los equipos) ----
  SUPABASE_URL: '',        // ej. 'https://abcdefghijklmno.supabase.co'
  SUPABASE_ANON_KEY: '',   // ej. 'eyJhbGciOi...' o 'sb_publishable_...'

  // ---- Copias de seguridad locales ----
  NOMBRE_COPIAS: 'copia_almacen', // prefijo de los archivos que se guardan en la carpeta elegida
  DIAS_RECORDAR_COPIA: 7,         // avisa al administrador si la última copia es más vieja

  MINUTOS_INACTIVIDAD: 15, // cierre automático de sesión por inactividad
  LIMITE_KARDEX: 1000,     // máximo de movimientos por consulta del historial
  ORIGEN_CONEXION: 'config.js',
};

/* Conexión guardada en ESTE equipo desde Ajustes > Conexión (tiene prioridad).
   Útil para configurar sin editar archivos; para que todos los equipos usen la
   misma base de datos, lo recomendable es escribirla arriba en config.js. */
try {
  const local = JSON.parse(localStorage.getItem('inv-tornilleria.conexion') || 'null');
  if (local && local.url && local.key) {
    CONFIG.SUPABASE_URL = local.url;
    CONFIG.SUPABASE_ANON_KEY = local.key;
    CONFIG.ORIGEN_CONEXION = 'este equipo';
  }
} catch (e) { /* almacenamiento no disponible */ }
if (!CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY) CONFIG.ORIGEN_CONEXION = 'ninguna';
