'use strict';

// Sección 6 — Arquitectura de la solución y tecnologías.

const { h1, h2, parrafo, listaNumerada, tabla, figura, codigo, caja, refTabla, refFigura } = require('../util');
const { rutaPng } = require('../figuras');
const d = require('../datos');

const v = d.version;
const fila = (capa, nombre, carpeta, paquete, uso) => {
  const { declarada, instalada } = v(carpeta, paquete);
  return [capa, nombre, `\`${declarada}\``, `\`${instalada}\``, uso];
};

const tecnologias = [
  ['Runtime', 'Node.js', `\`${d.motoresNode}\``, '—', 'Entorno de ejecución del backend (CommonJS, sin TypeScript).'],
  fila('Backend', 'Express', 'backend', 'express', 'Servidor HTTP, enrutado y middlewares.'),
  fila('Backend', '@prisma/client', 'backend', '@prisma/client', 'Cliente del ORM: consultas y transacciones.'),
  fila('Backend', 'prisma (CLI)', 'backend', 'prisma', 'Esquema, migraciones y generación del cliente.'),
  ['Datos', 'PostgreSQL', '11 o superior', '—', 'Base relacional (`hashtextextended` desde la v. 11); v. 16 en los contenedores.'],
  fila('Backend', 'Zod', 'backend', 'zod', 'Validación de entorno, cuerpos, parámetros y query.'),
  fila('Backend', 'jsonwebtoken', 'backend', 'jsonwebtoken', 'Emisión y verificación de JWT (HS256).'),
  fila('Backend', 'bcryptjs', 'backend', 'bcryptjs', 'Cifrado de contraseñas.'),
  fila('Backend', 'cors', 'backend', 'cors', 'Orígenes permitidos configurables.'),
  fila('Backend', 'helmet', 'backend', 'helmet', 'Cabeceras de seguridad y CSP estricta.'),
  fila('Backend', 'pino', 'backend', 'pino', 'Registros JSON con censura (pino-http: uno por petición).'),
  fila('Backend', 'multer', 'backend', 'multer', 'Recepción en memoria de una imagen (logotipo, producto o foto de adopción; 1 archivo, 1 MiB).'),
  fila('Backend', 'socket.io', 'backend', 'socket.io', 'Chat en tiempo real (espacio `/chat`).'),
  fila('Backend', 'swagger-ui-express', 'backend', 'swagger-ui-express', 'Documentación interactiva del spec OpenAPI 3.0.3.'),
  fila('Frontend', 'React / React DOM', 'frontend', 'react', 'Interfaz de usuario (JavaScript y JSX).'),
  fila('Frontend', 'react-router-dom', 'frontend', 'react-router-dom', 'Enrutado, guardas por rol y carga bajo demanda.'),
  fila('Frontend', 'axios', 'frontend', 'axios', 'Cliente HTTP con interceptores de sesión y errores.'),
  fila('Frontend', 'socket.io-client', 'frontend', 'socket.io-client', 'Cliente del chat en tiempo real.'),
  fila('Frontend', '@fullcalendar/react', 'frontend', '@fullcalendar/react', 'Calendario de la agenda (daygrid, timegrid, interaction).'),
  fila('Frontend', 'Vite', 'frontend', 'vite', 'Servidor de desarrollo y compilación de producción.'),
  fila('Frontend', 'Tailwind CSS', 'frontend', 'tailwindcss', 'Estilos; marca blanca mediante variables CSS.'),
  fila('Pruebas', 'Jest', 'backend', 'jest', 'Pruebas y cobertura del backend.'),
  fila('Pruebas', 'Supertest', 'backend', 'supertest', 'Pruebas HTTP de la API.'),
  fila('Pruebas', 'Newman', 'backend', 'newman', 'Colección Postman desde la terminal.'),
  fila('Pruebas', 'ajv y swagger-parser', 'backend', 'ajv', 'Validación del spec y del contrato de las respuestas.'),
  fila('Pruebas', 'Vitest', 'frontend', 'vitest', 'Ejecutor de pruebas del frontend.'),
  fila('Pruebas', 'Testing Library', 'frontend', '@testing-library/react', 'Pruebas de componentes React.'),
  fila('Calidad', 'ESLint (frontend)', 'frontend', 'eslint', 'Análisis estático del frontend.'),
  fila('Calidad', 'ESLint (backend)', 'backend', 'eslint', 'Análisis estático del backend (`--max-warnings 0`).'),
  ['Calidad', 'GitHub Actions', '—', '—', 'Flujo `ci.yml` (lint, pruebas, PostgreSQL, Newman, imágenes); no ejecutado.'],
];

module.exports = [
  h1('Arquitectura de la solución y tecnologías'),

  h2('Visión general'),
  parrafo(
    'Clinipet sigue la arquitectura **cliente-servidor desacoplada** del enunciado: React se encarga de la presentación, la API REST implementa la lógica de negocio y PostgreSQL almacena la información ' +
      `(${refFigura('arquitectura')}). El navegador usa dos canales: REST con JSON y \`Authorization: Bearer\`, y un WebSocket (Socket.io) al espacio \`/chat\`, con el mismo JWT. ` +
      'Las videollamadas no pasan por la API (solo genera el enlace de una sala de Jitsi Meet) y los avisos de solicitudes se consultan por sondeo cada 60 segundos, sin WebSocket.'
  ),
  ...figura({
    clave: 'arquitectura',
    archivo: rutaPng('arquitectura'),
    titulo: 'Arquitectura de Clinipet: SPA React, API REST con Express, almacenamiento de imágenes, Prisma y PostgreSQL.',
    anchoCm: 15.5,
    alt: 'Diagrama de arquitectura: navegador con React, API Express con middlewares y capas, Prisma y PostgreSQL',
  }),

  h2('Organización del backend en capas'),
  parrafo(
    'Los dieciséis módulos (autenticación, clínicas, veterinarios, servicios, mascotas, citas con las solicitudes, pacientes, historias clínicas, chatbot, productos, pedidos, adopciones, solicitudes de adopción, favoritos, disponibilidad y recomendaciones) siguen el mismo patrón de rutas, controlador, servicio, reglas y esquema (detalle en la ' +
      `${refTabla('capas-modulo')}); \`src/storage/\` aloja los drivers de archivos. La ${refTabla('middlewares')} resume los middlewares transversales.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'middlewares',
    titulo: 'Middlewares transversales del backend.',
    fuente: 8.5,
    columnas: [
      { t: 'Middleware', w: 19 },
      { t: 'Responsabilidad', w: 54 },
      { t: 'Errores que produce', w: 27 },
    ],
    negritaPrimera: true,
    filas: [
      ['`authenticate`', 'Verifica el JWT, recarga rol y clínica del usuario desde la BD y deja `req.user`.', '401 `TOKEN_INVALIDO`, 401 `USUARIO_INACTIVO`, 403 `CLINICA_SUSPENDIDA`'],
      ['`authorize(...roles)`', 'Permite la operación solo a los roles indicados.', '403 `ROL_NO_PERMITIDO`'],
      ['`tenantScope`', 'Exige que el usuario pertenezca a una clínica y fija `req.tenantId`.', '403 `SIN_CLINICA`'],
      ['`validate`', 'Valida body, params y query con Zod (mensajes en español) y deja `req.validated`.', '400 `VALIDATION_ERROR`'],
      ['`requestLogger` y `helmet`', 'Registran cada petición con `pino` (método, ruta sin query, estado, duración e `X-Request-Id`) y fijan una CSP estricta.', '—'],
      ['`limiteIntentos`', 'Cuenta los intentos fallidos de login (por IP y correo), de registro y de cambio de contraseña y bloquea al superar el máximo.', '429 `DEMASIADOS_INTENTOS`'],
      ['`subirLogo`, `subirImagenProducto`, `subirFotoAdopcion`', 'Reciben un único archivo (`logo`, `imagen` o `foto`) en memoria (multer) con límites y traduce sus fallos a `AppError`; va después de autenticar y autorizar.', '400, 413 `ARCHIVO_DEMASIADO_GRANDE`'],
      ['`notFound`', 'Responde a las rutas inexistentes con el formato estándar.', '404 `RUTA_NO_ENCONTRADA`'],
      ['`errorHandler`', 'Centraliza los errores: `AppError`, Zod, errores conocidos de Prisma, JSON roto, cuerpo grande y no controlados.', '400, 404, 409, 413, 415, 429, 500, 503'],
    ],
  }),
  parrafo(
    'Todas las respuestas usan un formato único: `{ success: true, data, message, meta? }` en éxito y `{ success: false, message, error: { code, details? } }` en error; ' +
      'las eliminaciones devuelven 204 sin cuerpo. El cliente decide siempre por `error.code`, no por el mensaje.'
  ),

  h2('Buenas prácticas de arquitectura'),
  parrafo(
    `La separación de responsabilidades es la misma en los 14 módulos y se comprobó con una búsqueda en el código (26-11-2026): ningún archivo de rutas ni controlador usa Prisma ni el almacenamiento, y ningún servicio ni archivo de reglas usa \`req\`, \`res\` ni Express. ` +
      `En el frontend, ninguna página ni componente llama a Axios: todo pasa por \`frontend/src/services/\`. La ${refTabla('capas-modulo')} resume el papel de cada capa.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'capas-modulo',
    titulo: 'Capas de cada módulo del backend y su responsabilidad.',
    fuente: 8.5,
    columnas: [
      { t: 'Capa', w: 14 },
      { t: 'Archivo', w: 18 },
      { t: 'Responsabilidad', w: 45 },
      { t: 'No debe', w: 23 },
    ],
    filas: [
      ['Ruta', '`*.routes.js`', 'Método, ruta y cadena de middlewares (autenticación, rol, tenant y validación).', 'Contener lógica ni tocar Prisma'],
      ['Controlador', '`*.controller.js`', 'Traducir la petición HTTP en una llamada al servicio y la respuesta en el sobre estándar.', 'Contener reglas ni tocar Prisma'],
      ['Servicio', '`*.service.js`', 'Reglas de negocio, transacciones y acceso a datos con Prisma; recibe el `tenantId` como primer parámetro.', 'Usar `req`, `res` ni Express'],
      ['Reglas', '`*.rules.js`', 'Reglas de dominio como funciones puras (se prueban sin base de datos).', 'Usar Prisma, Express ni el entorno'],
      ['Esquema', '`*.schema.js`', 'Contrato de entrada con Zod (`.strict()`), reutilizado por la validación y por las pruebas de paridad con OpenAPI.', 'Contener lógica de negocio'],
    ],
    origen: 'backend/src/modules/* (los 14 módulos siguen el patrón; no todos tienen archivo de reglas).',
  }),
  ...caja(
    'Decisiones conscientes',
    [
      '**No hay capa de repositorio:** los 14 servicios usan Prisma directamente; Prisma ya actúa como capa de acceso a datos tipada y las pruebas sustituyen su cliente por un simulador en memoria (`fakePrisma`).',
      '**No se usa TypeScript:** el enunciado exige JavaScript; los contratos se garantizan con Zod en tiempo de ejecución y con las pruebas.',
      '**No hay inyección de dependencias formal:** los módulos se importan con `require` y las pruebas sustituyen dependencias con `jest.mock`; es suficiente para este tamaño. La excepción deliberada es el almacenamiento, que se elige por configuración.',
    ],
    'info'
  ),

  h2('Almacenamiento intercambiable y regla de la solicitud pendiente'),
  parrafo(
    '`src/storage/` ofrece un contrato único —`guardar`, `leer` y `eliminar`— con tres drivers (`local`, `bd` y `memoria`) elegidos con `STORAGE_DRIVER`; el servicio de clínicas guarda solo la **clave** del archivo, así que cambiar de driver no toca controladores ni servicios (Docker y Render usan `bd`: su disco es efímero). ' +
      'La regla que más condiciona el diseño es que **una solicitud PENDIENTE no ocupa el horario**: solo bloquean las citas confirmadas o en curso (`ESTADOS_BLOQUEANTES`), mientras que las vigentes (`ESTADOS_VIGENTES`, con las pendientes) sirven para desactivar a un veterinario, para el asistente y para detectar duplicados. El choque entre solicitudes se resuelve al aceptar, con el candado de PostgreSQL.'
  ),

  h2('Flujo de una petición: reserva de una cita'),
  ...listaNumerada([
    '`requestLogger`, `helmet`, `cors` y `express.json` registran la petición, fijan las cabeceras y aceptan origen y cuerpo (máximo 100 kb); `authenticate` verifica el JWT y carga al usuario (un usuario inactivo o una clínica suspendida cortan la petición), `authorize` comprueba el rol y `validate` aplica el esquema Zod estricto.',
    'El servicio resuelve el tenant según el rol y valida, en orden: clínica activa, servicio y veterinario activos de esa clínica, mascota del cliente y fecha (antelación y máximo de días).',
    'Una transacción comprueba que el hueco no esté ocupado por una cita confirmada o en curso (409 `HORARIO_NO_DISPONIBLE`) y que la mascota no tenga otra cita vigente solapada (409 `SOLICITUD_DUPLICADA`), y crea la cita. Solo la del personal (nace CONFIRMADA) toma antes el candado por veterinario; la solicitud del cliente nace PENDIENTE y no lo toma.',
    'El controlador responde 201 con la cita serializada (el enlace de videollamada, según rol y estado); los errores pasan por `errorHandler`. Al aceptar una solicitud, `PATCH /citas/:id/estado` repite el candado y la comprobación de solape.',
  ]),

  h2('Decisiones arquitectónicas'),
  parrafo(`La ${refTabla('decisiones')} recoge las decisiones de diseño más relevantes y su motivo.`, { keepNext: true }),
  ...tabla({
    clave: 'decisiones',
    titulo: 'Decisiones arquitectónicas principales.',
    fuente: 8,
    columnas: [
      { t: 'Decisión', w: 34 },
      { t: 'Motivo y alternativa descartada', w: 66 },
    ],
    filas: [
      ['La clínica (tenant) sale del usuario autenticado, nunca del cuerpo ni de la URL', 'Evita acceder a datos de otra clínica manipulando un identificador; los esquemas `.strict()` rechazan un `clinicaId` en el cuerpo.'],
      ['El JWT solo identifica; rol y clínica se recargan de la BD', 'Una baja, un cambio de rol o la suspensión de una clínica surten efecto de inmediato; el coste es una consulta por petición.'],
      ['`tenantId` como primer parámetro obligatorio de los servicios, sin extensión de Prisma', 'Hace explícito el filtro por clínica y evita olvidarlo; una extensión automática se descartó por demasiado implícita.'],
      ['Un recurso ajeno responde 404, no 403', 'No revela que el recurso existe; el 403 queda para «rol no permitido» y «no eres el veterinario asignado».'],
      ['Candado `pg_advisory_xact_lock` por veterinario dentro de una transacción', 'Impide dobles reservas bajo concurrencia al crear una cita del personal y al aceptar una solicitud. Se descartaron el aislamiento Serializable (reintentos) y una restricción de exclusión (requiere `btree_gist` y SQL manual).'],
      ['Una solicitud PENDIENTE no ocupa horario; al aceptar otra, las demás no se rechazan solas', 'La clínica decide: la bandeja marca como «en conflicto» las que coinciden. Se descartó rechazarlas automáticamente.'],
      ['Búsqueda por necesidad y asistente deterministas, sin IA generativa', 'Mismo texto, mismo resultado, sin coste ni envío de datos a terceros y fáciles de probar; se descartó un modelo de lenguaje por no determinista.'],
      ['Logos en la BD (driver `bd`); avisos por sondeo cada 60 s, sin Socket.io', 'El disco de Docker y Render es efímero y en PostgreSQL el logo sobrevive a reinicios; el sondeo no guarda estado en el proceso (varias instancias) y es más simple, a costa de hasta un minuto de retraso.'],
      ['Clínicas cercanas sin PostGIS; tenant de la interfaz por slug (`/c/:slug`), no por subdominio', 'Caja geográfica en JavaScript y distancia de Haversine en SQL, sin extensión espacial; el slug funciona sin configurar DNS y el cliente, que es global, puede visitar varias clínicas.'],
    ],
  }),

  h2('Tecnologías y versiones'),
  parrafo(
    `La ${refTabla('tecnologias')} lista las tecnologías: la versión declarada es la de los \`package.json\` y la instalada, la de \`node_modules\` al generar este informe (${d.FECHA_MEDICION}).`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'tecnologias',
    titulo: 'Tecnologías y versiones.',
    fuente: 8,
    columnas: [
      { t: 'Capa', w: 10 },
      { t: 'Tecnología', w: 20 },
      { t: 'Declarada', w: 13, a: 'centro' },
      { t: 'Instalada', w: 10, a: 'centro' },
      { t: 'Uso en el proyecto', w: 47 },
    ],
    filas: tecnologias,
    origen: 'backend/package.json, frontend/package.json y node_modules.',
  }),

  h2('Estructura de carpetas'),
  ...codigo([
    'backend/',
    '  prisma/      schema.prisma, migrations/, seed.js',
    '  postman/     colección, entorno y API simulada     tests/  unit, integration, db',
    '  src/server.js y app.js   arranque con el chat; Express y sus middlewares',
    '  src/config/ y constants/   env.js (Zod), prisma.js, logger.js; roles y etiquetas',
    '  src/middlewares/   authenticate, authorize, tenantScope, validate, limiteIntentos,',
    '                     requestLogger, subirArchivo, notFound y errorHandler',
    '  src/modules/       auth, clinicas, veterinarios, servicios, mascotas, citas,',
    '                     pacientes, historias, chatbot, productos, pedidos, adopciones,',
    '                     solicitudesAdopcion, favoritos, disponibilidad y recomendaciones',
    '                     (routes, controller, service,',
    '                     schema y, si procede, rules)',
    '  src/storage/, routes/, utils/, docs/   drivers; /api; AppError; openapi/',
    'frontend/src/',
    '  router/, layouts/, pages/   guardas por rol; layouts; pantallas por rol',
    '  components/   ui, buscador, citas, clinicas, equipo, ficha, historia, marca,',
    '                mascotas, perfil, reserva, servicios, solicitudes, tienda, adopcion,',
    '                favoritos, cliente y chat',
    '  services/ context/ hooks/ utils/   api.js (Axios) y un servicio por recurso; estado',
  ]),
  parrafo('Los nombres del dominio (entidades, campos y rutas) y los mensajes de la API están en español; los campos de Prisma usan camelCase con `@map` a snake_case en PostgreSQL.', { despues: 0 }),
];
