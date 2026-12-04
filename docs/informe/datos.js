'use strict';

/**
 * datos.js — ÚNICA fuente de verdad de las cifras del informe.
 *
 * Todas las secciones importan de aquí; ninguna escribe una cifra a mano. Los valores marcados
 * "EDITABLE" se recalculan al final del proyecto (p. ej. el agente de despliegue añade una suite
 * Jest, así que `backend.suites` y `backend.tests` cambian) y basta con editarlos en este archivo.
 *
 * Las versiones de las tecnologías NO se escriben aquí: se leen en tiempo de generación de los
 * package.json (versión declarada) y de node_modules (versión instalada, si existe).
 */

const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..', '..');

// --- Fecha de las mediciones (EDITABLE) -----------------------------------------------------------

const FECHA_MEDICION = '04-12-2026';

// --- Pruebas y calidad (todas medidas el FECHA_MEDICION) ------------------------------------------

const backend = {
  suites: 68, // EDITABLE: medido el 28-11-2026 (tras los horarios por veterinario y las recomendaciones por especie)
  tests: 8469, // EDITABLE: medido el 04-12-2026 (tras GET y PUT /productos/:id)
  cobertura: { lineas: '100', funciones: '100', sentencias: '100', ramas: '99,4' }, // porcentajes
  umbralGlobal: { sentencias: 85, ramas: 75, funciones: 85, lineas: 85 }, // jest.config.js
  lintAvisos: 0, // npm run lint del backend (ESLint, --max-warnings 0)
  // Suite contra PostgreSQL 16 real (npm run test:integration con DATABASE_URL_TEST): EJECUTADA y en verde.
  // (26-11-2026). Los archivos `horarios.restricciones.db.test.js` y `recomendaciones.restricciones.db.test.js` (28-11) están escritos y NO se ejecutaron.
  testsDb: { suites: 9, tests: 80, motor: 'PostgreSQL 16', resultado: 'todas en verde', escritasSinEjecutar: 0 },
  // Mutaciones manuales aplicadas en copias, por fase: cuántas se introdujeron y cuántas sobrevivieron.
  mutaciones: { f2a: 25, f2b: 24, f2c: 18, endurecimiento: 19, total: 86, sobrevivientes: 0 },
  // Aparte (4-12-2026): mutaciones en el backend de la tienda, la adopción, los favoritos, los horarios y las recomendaciones.
  mutacionesModulosNuevos: 25, // todas detectadas con las pruebas de cada módulo; sin mutar el frontend ni los candados
};

const frontend = {
  archivosTest: 142,
  tests: 2288,
  lintAvisos: 0,
  buildAvisos: 0,
  chunkInicialKbGzip: 105, // ≈ index 21,66 + vendor 75,42 + css 8,21 (105,29)
  desglose: { index: '21,66', vendor: '75,42', css: '8,21' },
  chatKbGzip: '18,4', // widget de chat, chunk aparte (medido: 18,41)
  fullcalendarKbGzip: 76, // FullCalendar, chunk aparte (solo la agenda; medido: 76,21)
  // Chunks aparte de las pantallas nuevas (gzip, kB).
  chunksNuevos: {
    fichaClasica: '1,72',
    fichaEditorial: '1,88',
    fichaMosaico: '2,60',
    solicitudes: '3,72',
    buscador: '5,70',
    marca: '8,63',
    agenda: '9,16',
  },
  // Pantallas de la tienda y la adopción (chunks aparte, gzip, kB).
  chunksTienda: { productos: '6,33', pedidos: '2,61', adopciones: '7,67', detalleAdopcion: '4,59', solicitudesAdopcion: '2,53' },
  // Pantallas de los horarios y las recomendaciones (chunks aparte, gzip, kB; la pestaña «Consejos» va dentro del chunk de la ficha).
  chunksHorarios: { horario: '3,83', recomendaciones: '4,48' },
};

const newman = {
  requests: 628,
  requestsContraCompose: 628, // las que pasaron contra el compose con PostgreSQL real el 4-12-2026 (la colección completa)
  carpetas: 23, // 00 a 22 (la 06 se divide en 06a y 06b), contadas en postman/generar-coleccion.js
  fallos: 0,
  pasadas: 1, // contra la API simulada y, el 4-12-2026, contra el compose con PostgreSQL real (3349 comprobaciones, 0 fallos)
  chatComprobaciones: '10/10', // npm run chat:test
};

const openapi = {
  version: '3.0.3',
  operaciones: 96,
  paths: 70,
  publicas: 17,
  restringidasPorRol: 72,
  cualquierAutenticado: 7, // 96 − 17 − 72 (me, password, iconos, GET citas, GET cita, bienvenida, mensajes)
  protegidas: 79, // 96 − 17 (exigen JWT)
  tags: 18,
};

// Operaciones por módulo (tags del spec OpenAPI real; suman 96)
const operacionesPorTag = {
  Sistema: 1,
  Autenticación: 4,
  Clínicas: 8,
  Veterinarios: 5,
  Servicios: 7,
  'Catálogo público': 12,
  Mascotas: 5,
  Citas: 8,
  Pacientes: 2,
  Productos: 8,
  Pedidos: 6,
  Adopciones: 8,
  'Solicitudes de adopción': 5,
  Favoritos: 3,
  Disponibilidad: 3,
  Recomendaciones: 5,
  'Historia clínica': 4,
  Chatbot: 2,
};

// --- Base de datos (backend/prisma/schema.prisma) -------------------------------------------------

const bd = {
  modelos: 17, // las 8 del núcleo + Producto, Pedido, PedidoItem, MascotaAdopcion, FotoAdopcion, SolicitudAdopcion y FavoritoClinica + HorarioVeterinario y Recomendacion
  enums: 14, // las 6 del núcleo + CategoriaProducto, EstadoPedido, MetodoPagoPedido, EstadoAdopcion, SexoAdopcion, TamanoAdopcion, EstadoSolicitudAdopcion + CategoriaRecomendacion
  migraciones: 5, // init, solicitudes_busqueda_logo, tienda_adopcion, horarios_veterinario y recomendaciones
  nombreMigracion: '20261118041316_init', // la migración inicial (clave conservada)
  nombresMigraciones: [
    '20261118041316_init',
    '20261120150000_solicitudes_busqueda_logo',
    '20261124120000_tienda_adopcion',
    '20261127120000_horarios_veterinario',
    '20261128120000_recomendaciones',
  ],
  nombreMigracionV4: '20261127120000_horarios_veterinario',
  nombreMigracionV5: '20261128120000_recomendaciones',
  nombreMigracionV2: '20261120150000_solicitudes_busqueda_logo',
  nombreMigracionV3: '20261124120000_tienda_adopcion',
  indices: 27, // @@index (no únicos): 9 de la migración inicial + 2 de la v2 + 11 de la tienda y la adopción + 3 de los horarios + 2 de las recomendaciones, verificado en las migraciones
  indicesUnicos: 8, // slug, email, (clinicaId, nombre), citaId, (clinicaId, etiqueta), archivos.clave, (clinicaId, nombre) de producto y (clienteId, clinicaId) de favorito
  checks: 5, // CHECK manuales de la migración tienda_adopcion (stock, precios, cantidad y edad)
  checksHorarios: 3, // día XOR fecha, día 0–6 y «libre» sin horas / bloque 0 ≤ inicio < fin ≤ 1440
  checksRecomendaciones: 1, // título y contenido no vacíos
  checksTotal: 9,
  motor: 'PostgreSQL',
};

// --- Mejoras v2 (docs/PLAN_MEJORAS.md) y endurecimiento ------------------------------------------

const v2 = {
  requisitosNuevosRF: 'RF-45 a RF-63',
  requisitosNuevosRNF: 'RNF-14 a RNF-20',
  etiquetas: 18, // catálogo cerrado de backend/src/constants/etiquetas.js (diccionario determinista, sin LLM)
  maxEspecialidades: 5,
  plantillas: 3, // CLASICA «Consultorio», EDITORIAL «Cercana», MOSAICO «Panel»
  logoMaxKiB: 1024, // 1 MiB
  logoTipos: 'PNG, JPG y WebP (por magic bytes; SVG y GIF se rechazan)',
  drivers: 'local, bd y memoria',
  motivoRechazoMin: 5,
  motivoRechazoMax: 500,
  sondeoSegundos: 60, // bandeja y contador de solicitudes (sin Socket.io)
  limiteSolicitudes: 200,
  limitePacientes: 100,
  estadosCita: 7,
  codigosErrorNuevos: [
    'SOLICITUD_VENCIDA',
    'SOLICITUD_DUPLICADA',
    'PACIENTE_NO_ENCONTRADO',
    'ARCHIVO_REQUERIDO',
    'ARCHIVO_DEMASIADO_GRANDE',
    'TIPO_ARCHIVO_NO_PERMITIDO',
    'LOGO_NO_ENCONTRADO',
    'DEMASIADOS_INTENTOS',
  ],
};

const seguridad = {
  helmet: true, // CSP estricta (laxa solo en /api/docs)
  intentosMax: 5, // fallos por IP+correo en login y por IP+usuario en cambio de contraseña (el registro admite el triple)
  ventanaMin: 15,
  codigoLimite: 429, // DEMASIADOS_INTENTOS con Retry-After
  logger: 'pino', // con redacción de secretos
  eslintBackend: true,
  ciWorkflow: '.github/workflows/ci.yml', // NO ejecutado en GitHub
};

// --- Tienda, adopción y favoritos (docs/PLAN_TIENDA_ADOPCION.md; constantes reales de backend/src/constants/tienda.js) ---

const ext = {
  maxPedidosPendientes: 5, // por cliente (candado por cliente)
  maxSolicitudesAdopcionPendientes: 5, // por cliente
  maxItemsPedido: 20,
  maxCantidadItem: 20,
  maxFotosAdopcion: 4,
  maxImagenesProducto: 1,
  imagenMaxMiB: 1,
  diasPedidoVencido: 7, // C2: dato calculado, sin tarea programada
  diasSolicitudAdopcionVencida: 30,
  motivoCierre: 'Sin respuesta de la clínica',
  limiteFavoritos: 100,
  sondeoSegundos: 60,
  paginaPorDefecto: 12,
  codigosErrorNuevos: 17, // 9 de la tienda y 8 de la adopción (los favoritos reutilizan CLINICA_NO_ENCONTRADA)
  operacionesNuevas: 35, // 8 productos + 2 catálogo público de tienda + 6 pedidos + 8 adopciones + 3 catálogo público de adopción + 5 solicitudes + 3 favoritos
  rf: 'RF-64 a RF-85',
  rnf: 'RNF-21 a RNF-24',
};

// --- Horarios por veterinario y recomendaciones por especie (docs/PLAN_HORARIOS_RECOMENDACIONES.md; backend/src/constants/{horario,recomendaciones}.js) ---

const ext2 = {
  zonaHoraria: 'America/Lima', // fija: la clínica no guarda zona propia
  maxBloquesPorDia: 2,
  maxExcepciones: 60,
  pasoMin: 15,
  tituloMin: 3,
  tituloMax: 100,
  contenidoMin: 10,
  contenidoMax: 2000,
  categoriasRecomendacion: ['Limpieza', 'Cuidado', 'Alimentación', 'Comportamiento'],
  especies: ['Perro', 'Gato', 'Conejo', 'Ave', 'Otro'],
  operacionesNuevas: 8, // 3 de disponibilidad + 5 de recomendaciones
  codigosErrorNuevos: 4, // FUERA_DE_HORARIO, HORARIO_AJENO, RECOMENDACION_NO_ENCONTRADA y RECOMENDACION_AJENA
  seedRecomendaciones: 14,
  rf: 'RF-86 a RF-97',
  rnf: 'RNF-25 a RNF-27',
};

// --- Reglas de negocio (constantes reales de cita.rules.js / historia.rules.js / env.js) ----------

const reglas = {
  antelacionMinMin: 15,
  maxDiasAdelante: 90,
  ventanaInicioVirtualMin: 15,
  ventanaEdicionHistoriaHoras: 72,
  maxTextoHistoria: 5000,
  maxRangoListadoDias: 366,
  jwtExpiraPorDefecto: '8h',
  bcryptCoste: 10,
  jsonLimite: '100 kb',
  chatMaxMensajes: 20,
  chatVentanaMs: 60000,
  chatMaxCaracteres: 500,
  chatMaxSockets: 5,
  radioKmMax: 50,
  cercanasLimite: 50,
};

// --- Estado de verificación (lo que sí y lo que no se ha ejecutado) -------------------------------

const verificacion = {
  postgresLocalRealEjecutada: true, // API con PostgreSQL local: login y listado de servicios con aislamiento (Swagger)
  suiteDbEjecutada: true, // tests/db: 9 suites / 80 tests EJECUTADOS contra PostgreSQL 16 real, todos en verde (7 suites / 59 tests el 26-11-2026; las 2 de horarios y recomendaciones, con sus migraciones, el 27-11-2026)
  newmanContraDocker: true, // las 628 requests pasaron contra el compose con PostgreSQL real (4-12-2026)
  migracionSobreDatosReal: true, // la migración tienda_adopcion se aplicó con migrate deploy sobre una base con datos del compose (las de horarios y recomendaciones también se aplicaron con migrate deploy en la base local, 27-11-2026)
  migracionesNuevasEnPostgres: true, // horarios_veterinario y recomendaciones: SQL escrito a mano, aplicado con migrate deploy en PostgreSQL local y validado por tests/db (27-11-2026)
  e2eNavegadorContraApiSimulada: true, // 4 roles y chat
  mutacionesAMano: true, // todas detectadas (86 en cuatro fases y 25 en el backend de los módulos nuevos, ninguna sobrevivió)
  dockerProbadoLocal: true, // imágenes y compose construidos y probados en local (migración sobre datos, logo persiste, 429 vía nginx)
  navegadorSobreDocker: true, // buscador, bandeja, tres plantillas, y (26-11) subida de imágenes de producto y de mascota, pedidos vencidos y rechazo con motivo
  imagenesDesdeNavegadorReal: true, // productos y fotos de mascotas: subidas desde el navegador contra la API real (26-11-2026)
  despliegueEjecutado: false, // Render/Neon: configuración preparada, NO ejecutada
  actionsEjecutado: true, // el workflow .github/workflows/ci.yml se ejecutó en GitHub el 2026-12-01: 2 ejecuciones, 5 trabajos en verde cada una
  logoDesdeNavegadorReal: false, // la subida del LOGO desde el navegador real no se probó (sí la de productos y mascotas)
  movil375TodasLasPantallas: false, // se revisaron la tienda, la adopción, los pedidos, las favoritas y el menú, no todas las pantallas
  reservaClienteEnNavegador: true, // probado a mano por el usuario en su entorno local (npm run dev, 27-11-2026), con resultado correcto
  noProbado: [
    'Despliegue en Render/Neon',
    'Subida del logo desde el navegador real (las imágenes de productos y mascotas sí se probaron)',
    'Maquetación a 375 px de todas las pantallas (se revisaron las de tienda, adopción, favoritas y el menú)',
    'Mutaciones manuales sobre el frontend de los módulos nuevos y sobre los candados de concurrencia',
  ],
};

// --- Versiones reales de package.json / node_modules ----------------------------------------------

function leerJson(ruta) {
  try {
    return JSON.parse(fs.readFileSync(ruta, 'utf8'));
  } catch {
    return null;
  }
}

function instalada(carpeta, paquete) {
  const pkg = leerJson(path.join(RAIZ, carpeta, 'node_modules', ...paquete.split('/'), 'package.json'));
  return pkg && pkg.version ? pkg.version : '—';
}

const pkgBackend = leerJson(path.join(RAIZ, 'backend', 'package.json')) || {};
const pkgFrontend = leerJson(path.join(RAIZ, 'frontend', 'package.json')) || {};

/** Devuelve { declarada, instalada } de un paquete de `backend` o `frontend`. */
function version(carpeta, paquete) {
  const pkg = carpeta === 'backend' ? pkgBackend : pkgFrontend;
  const declarada =
    (pkg.dependencies && pkg.dependencies[paquete]) || (pkg.devDependencies && pkg.devDependencies[paquete]) || '—';
  return { declarada, instalada: instalada(carpeta, paquete) };
}

const motoresNode = (pkgBackend.engines && pkgBackend.engines.node) || '>=18';

// --- Helpers de formato ---------------------------------------------------------------------------

/** "100" → "100 %"; "99,63" → "99,63 %" */
const pct = (v) => `${v} %`;

module.exports = {
  FECHA_MEDICION,
  RAIZ,
  backend,
  frontend,
  newman,
  openapi,
  operacionesPorTag,
  bd,
  v2,
  ext,
  ext2,
  seguridad,
  reglas,
  verificacion,
  version,
  motoresNode,
  pkgBackend,
  pkgFrontend,
  pct,
};
