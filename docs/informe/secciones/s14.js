'use strict';

// Sección 14 — Referencias y anexos (A: trazabilidad con el enunciado, B: comandos, C: capturas, D: usuarios de prueba).

const { h1, h1sn, h2, parrafo, tabla, codigo, nota, refTabla } = require('../util');
const d2 = require('../datos2');

const e = (s) => `\`${s}\``;

// Referencias en formato APA 7, ordenadas alfabéticamente. Solo documentación oficial con URL estable;
// las páginas sin fecha de publicación llevan «s. f.» (con -a, -b cuando un mismo autor tiene varias).
const REFERENCIAS = [
  'Axios. (s. f.). ~Axios documentation~. https://axios-http.com/docs/intro',
  'Docker, Inc. (s. f.). ~Docker Docs~. https://docs.docker.com/',
  'Express. (s. f.-a). ~Express: Fast, unopinionated, minimalist web framework for Node.js~. https://expressjs.com/',
  'Express. (s. f.-b). ~Multer: Node.js middleware for handling multipart/form-data~. https://expressjs.com/en/resources/middleware/multer.html',
  'FullCalendar. (s. f.). ~FullCalendar documentation~. https://fullcalendar.io/docs',
  'GitHub, Inc. (s. f.). ~GitHub Actions documentation~. https://docs.github.com/en/actions',
  'Helmet.js. (s. f.). ~Helmet.js: Help secure Express apps with various HTTP headers~. https://helmetjs.github.io/',
  'Jest. (s. f.). ~Jest documentation~. https://jestjs.io/docs/getting-started',
  'Jones, M., Bradley, J., & Sakimura, N. (2015). ~JSON Web Token (JWT)~ (RFC 7519). Internet Engineering Task Force. https://www.rfc-editor.org/rfc/rfc7519',
  'nginx. (s. f.). ~nginx documentation~. https://nginx.org/en/docs/',
  'OpenAPI Initiative. (s. f.). ~OpenAPI Specification v3.0.3~. https://spec.openapis.org/oas/v3.0.3',
  'OWASP Foundation. (s. f.-a). ~OWASP Cheat Sheet Series~. https://cheatsheetseries.owasp.org/',
  'OWASP Foundation. (s. f.-b). ~OWASP Top Ten~. https://owasp.org/www-project-top-ten/',
  'Pino. (s. f.). ~Pino: Super fast, all natural JSON logger for Node.js~. https://getpino.io/',
  'PostgreSQL Global Development Group. (s. f.-a). ~Explicit locking: Advisory locks~ (PostgreSQL 16 documentation). https://www.postgresql.org/docs/16/explicit-locking.html',
  'PostgreSQL Global Development Group. (s. f.-b). ~PostgreSQL documentation~. https://www.postgresql.org/docs/',
  'Postman. (s. f.). ~Postman Docs~. https://learning.postman.com/docs/',
  'Prisma. (s. f.). ~Prisma ORM documentation~. https://www.prisma.io/docs',
  'React. (s. f.). ~React~. https://react.dev/',
  'Render. (s. f.). ~Render documentation~. https://render.com/docs',
  'Socket.IO. (s. f.). ~Socket.IO documentation (v4)~. https://socket.io/docs/v4/',
  'Vite. (s. f.). ~Vite: Next generation frontend tooling~. https://vite.dev/',
  'Vitest. (s. f.). ~Vitest: Next generation testing framework~. https://vitest.dev/',
  'Zod. (s. f.). ~Zod documentation~. https://zod.dev/',
];

const FILAS_TRAZA = [
  // [requisito del enunciado, evidencia y archivo, sección]
  ['**Propuesta del proyecto** (§9): problema, justificación, usuarios, objetivos, módulos y alcance', 'Este informe; `docs/PLAN_DISENO.md`; `docs/PLAN_MEJORAS.md` (segunda versión)', '3 y 4'],
  ['**Documento de diseño** (§9): requerimientos, arquitectura y modelo de datos', 'Este informe; `docs/PLAN_DISENO.md`; `backend/prisma/schema.prisma`', '5, 6 y 7'],
  ['**Repositorio GitHub** con código, historial y README (§9)', '`README.md` (raíz, backend y frontend); `.github/workflows/ci.yml`; [[COMPLETAR: URL del repositorio de GitHub]] (con su historial)', '1, 6 y 12'],
  ['**API REST funcional** con PostgreSQL y Prisma (§9, §6.1, §6.2)', '`backend/src/` (módulos, rutas, controladores, servicios); `backend/prisma/` (esquema y migraciones `20261118041316_init` y `20261120150000_solicitudes_busqueda_logo`)', '6, 7 y 8'],
  ['**Modelo relacional** con al menos cuatro entidades, PK, FK y migraciones (§6.2)', `\`backend/prisma/schema.prisma\` (${d2.bd.modelos} modelos, ${d2.bd.enums} enumeraciones); \`backend/prisma/migrations/\``, '7'],
  ['**Validaciones, errores y reglas de negocio** (§6.3, §5)', '`backend/src/middlewares/validate.js` y `errorHandler.js`; `utils/AppError.js`; `modules/*/*.rules.js`', '8'],
  ['**Autenticación JWT, bcryptjs y roles** (§6.4, §9)', '`backend/src/modules/auth/`; `middlewares/authenticate.js`, `authorize.js`, `tenantScope.js`; `backend/.env.example` (sin secretos)', '9'],
  ['**Seguridad adicional** (§6.4): cabeceras, límite de intentos, registros y subida de archivos', '`backend/src/app.js` (helmet); `middlewares/limiteIntentos.js`, `requestLogger.js`, `subirArchivo.js`; `src/storage/`', '9'],
  ['**Documentación Swagger/OpenAPI** (§6.5, §9)', '`backend/src/docs/openapi/`; Swagger UI en `/api/docs` (con `DOCS_ENABLED`)', '10'],
  ['**Pruebas con Postman, Jest y Supertest**, cobertura recomendada de 70 % (§6.5, §9)', '`backend/postman/`; `backend/tests/` (unit, integration y db); `jest.config.js`; `npm run postman:test`, `test:cov` y `test:integration`', '10'],
  ['**Cliente HTTP, capa de servicios, JWT, errores y CORS** en React (§6.6)', '`frontend/src/services/api.js` y `services/*.js`; `backend/src/app.js` (CORS)', '9 y 11'],
  ['**Aplicación React integrada**: formularios, altas, cambios y bajas, estados de interfaz (§6.6, §9)', '`frontend/src/pages/`, `components/`, `hooks/`, `context/` y `router/AppRouter.jsx`', '11'],
  ['**Ampliación**: tienda con pedidos, adopción con fotos, favoritos y vencidos', '`backend/src/modules/` (`productos`, `pedidos`, `adopciones`, `solicitudesAdopcion`, `favoritos`); migración `20261124120000_tienda_adopcion`; `frontend/src/` (`components/tienda`, `adopcion`, `favoritos`, `context/CarritoProvider.jsx`); `docs/PLAN_TIENDA_ADOPCION.md`', '4, 5, 7, 8 y 11'],
  ['**Horarios y recomendaciones**: horario por veterinario con aviso de fuera de horario, recomendaciones por especie, pestaña «Consejos» y calendario compacto', '`backend/src/modules/` (`disponibilidad`, `recomendaciones`); migraciones `20261127120000_horarios_veterinario` y `20261128120000_recomendaciones`; `frontend/src/` (`pages/staff/Horario.jsx` y `Recomendaciones.jsx`, `components/horario`, `recomendaciones`, `consejos`, `ficha/FichaConsejos.jsx`, `reserva/PasoFechaHora.jsx`); `docs/PLAN_HORARIOS_RECOMENDACIONES.md`', '4, 5, 7, 8 y 11'],
  ['**Funciones de la segunda versión**: solicitudes, citas del personal, pacientes, búsqueda, logo y plantillas', '`backend/src/modules/` (`citas`, `pacientes`, `clinicas/busqueda.rules.js`); `constants/etiquetas.js`; `frontend/src/` (`staff/Solicitudes.jsx`, `components/citas`, `buscador`, `ficha`, `marca`)', '4, 8 y 11'],
  ['**Enlaces o evidencias del despliegue** (§9)', '`docker-compose.yml`, `render.yaml`, los `Dockerfile`, `frontend/nginx.conf`, `docs/DESPLIEGUE.md`; [[COMPLETAR: enlace del despliegue, si se realiza]]', '12'],
  ['**Informe técnico final** y presentación de sustentación (§9)', '`docs/informe/Informe_Tecnico_Clinipet.docx` (generado con `generar-informe.js`); [[COMPLETAR: archivo de la presentación de sustentación]]', 'Todas'],
];

const CAPTURAS = [
  [1, 'Swagger UI con `POST /auth/login` ejecutado (200) y el candado Authorize con el token', '10'],
  [2, `Postman Runner o Newman: ${d2.newman.requests} requests y ${d2.newman.fallos} fallos`, '10'],
  [3, 'Salida de `npm run test:cov` del backend (cobertura)', '10'],
  [4, 'Salida de `npm run test:run` del frontend (Vitest)', '10'],
  [5, 'Buscador por necesidad en un móvil (375 px): campo, chips, «Entendimos» y resultados', '11'],
  [6, 'Dos fichas de clínicas con marcas y plantillas distintas', '11'],
  [7, 'Asistente de reserva y el aviso del error 409 de horario ocupado', '11'],
  [8, 'Agenda del veterinario con el calendario', '11'],
  [9, 'Panel del super administrador (clínicas)', '11'],
  [10, 'Widget de chat respondiendo', '11'],
  [11, '`docker compose ps` con los servicios en estado healthy', '12'],
  [12, 'URL pública de la aplicación desplegada', '12'],
  [13, 'Tablas de la base de datos en pgAdmin o con `\\dt` en `psql`', '7'],
];

// Cuentas que crea backend/prisma/seed.js (todas con la contraseña de demostración).
const USUARIOS = [
  ['`superadmin@vetsaas.test`', 'SUPER_ADMIN', '(global)'],
  ['`admin.patitas@vetsaas.test`', 'ADMIN_CLINICA', 'Patitas Felices (Lima; plantilla Consultorio)'],
  ['`vet1.patitas@vetsaas.test`', 'VETERINARIO', 'Patitas Felices'],
  ['`vet2.patitas@vetsaas.test`', 'VETERINARIO', 'Patitas Felices'],
  ['`admin.wasi@vetsaas.test`', 'ADMIN_CLINICA', 'Wasi Mascotas (Cusco; plantilla Cercana)'],
  ['`vet1.wasi@vetsaas.test`', 'VETERINARIO', 'Wasi Mascotas'],
  ['`vet2.wasi@vetsaas.test`', 'VETERINARIO', 'Wasi Mascotas'],
  ['`cliente@vetsaas.test`', 'CLIENTE', '(global); dueña de la mascota Firulais'],
];

module.exports = [
  h1('Referencias y anexos'),

  h2('Referencias'),
  parrafo('Fuentes: documentación oficial de las tecnologías empleadas, en formato APA 7 (sin fecha de publicación: «s. f.»):', { keepNext: true }),
  ...REFERENCIAS.map((ref) => parrafo(ref, { alineacion: 'izquierda', despues: 10, sangria: 0, size: 18 })),

  h1sn('Anexo A. Trazabilidad con el enunciado del proyecto'),
  parrafo(
    `La ${refTabla('traza-enunciado')} relaciona cada entregable y requisito técnico del enunciado (§3 a §9 de «Proyecto integrador — Unidad III») con su evidencia. ` +
      `Las condiciones mínimas de alcance (§3.2) y los requerimientos funcionales mínimos (§5) se trazan en las ${refTabla('minimos')} y ${refTabla('trazabilidad-min')}.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'traza-enunciado',
    titulo: 'Trazabilidad entre el enunciado, las evidencias del proyecto y las secciones de este informe.',
    fuente: 8,
    columnas: [
      { t: 'Requisito del enunciado', w: 33 },
      { t: 'Evidencia y ruta del archivo', w: 58 },
      { t: 'Sección', w: 9, a: 'centro' },
    ],
    filas: FILAS_TRAZA,
    origen: 'enunciado «Proyecto integrador — Unidad III» (apartados 3 a 9) y archivos del repositorio. Las rutas son relativas a la raíz del proyecto.',
  }),

  h1sn('Anexo B. Comandos de verificación'),
  parrafo('Scripts reales de los `package.json`; los de Docker se probaron en local y los de Render no se ejecutaron (sección 12).', { keepNext: true }),
  ...codigo([
    '# Backend (desde backend/; migrate, seed y dev requieren PostgreSQL y .env)',
    'npm run prisma:migrate    npm run prisma:seed    npm run dev    npm run lint',
    'npm test    npm run test:cov    npm run postman:test    npm run chat:test',
    'npm run test:integration   # VACÍA DATABASE_URL_TEST (base dedicada con «test»)',
    '# Frontend (desde frontend/)',
    'npm run dev:fake    npm run test:run    npm run lint    npm run build',
    '# Contenedores (desde la raíz, con .env creado desde .env.docker.example)',
    'docker compose config    docker compose up --build -d    docker compose ps',
    'docker compose --profile seed run --rm seed    docker compose down',
    'npm run informe   # desde docs/informe/',
  ]),

  h1sn('Anexo C. Lista de capturas de pantalla'),
  ...tabla({
    clave: 'lista-capturas',
    titulo: 'Las 13 capturas de pantalla pendientes, que sustituirán a los recuadros amarillos del informe.',
    fuente: 7.5,
    columnas: [
      { t: 'N.º', w: 7, a: 'centro' },
      { t: 'Qué mostrar', w: 77 },
      { t: 'Sección', w: 16, a: 'centro' },
    ],
    filas: CAPTURAS.map(([n, texto, seccion]) => [String(n), texto, seccion]),
  }),

  h1sn('Anexo D. Usuarios de prueba'),
  parrafo(
    `${e('npm run prisma:seed')} crea las ocho cuentas de la ${refTabla('usuarios-prueba')}, todas con la contraseña pública ${e('Demo1234')} (solo para demostración; en un entorno real, \`crear-superadmin\`, sección 12).`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'usuarios-prueba',
    titulo: 'Usuarios de prueba creados por el seed de desarrollo.',
    fuente: 8,
    columnas: [
      { t: 'Correo', w: 36 },
      { t: 'Rol', w: 20 },
      { t: 'Clínica', w: 44 },
    ],
    filas: USUARIOS,
  }),
];
