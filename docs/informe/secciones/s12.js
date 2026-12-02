'use strict';

// Sección 12 — Despliegue: Docker Compose, variables de entorno, CI, Render + Neon y estado real.

const { h1, h2, parrafo, lista, tabla, figura, caja, codigo, capturaRecuadro, refTabla, refFigura } = require('../util');
const { generarDespliegue } = require('../figuras3');
const d2 = require('../datos2');

const r = d2.reglas;
const e = (s) => `\`${s}\``;

// Figura 3 (versión con las mejoras v2): se genera aquí, independiente de figuras.js.
const PNG_DESPLIEGUE = generarDespliegue();

module.exports = [
  h1('Despliegue'),

  ...caja(
    'Estado del despliegue',
    [
      '**Docker Compose: construido y probado en local.** Se construyeron las imágenes, `docker compose up` levantó los tres servicios, la migración se aplicó sobre una base con datos y el logo subido siguió disponible tras reiniciar la API.',
      '**Render y Neon: configuración escrita y revisada, NO probada.** El flujo de integración continua sí se ejecutó en GitHub Actions (1-12-2026, dos ejecuciones en verde), pero del despliegue de punta a punta aún no hay evidencia.',
      'Enlace del despliegue: [[COMPLETAR: enlace de la aplicación desplegada (frontend) y de la API, o «no desplegado»]]',
    ],
    'aviso'
  ),

  h2('Arquitectura de despliegue con Docker'),
  ...figura({
    clave: 'despliegue',
    archivo: PNG_DESPLIEGUE,
    titulo: 'Arquitectura de despliegue: Docker Compose (opción A, probada en local) y Render con Neon (opción B, no probada).',
    anchoCm: 15,
    alt: 'Diagrama de despliegue: navegador, contenedor web con nginx, contenedor api con Node y Prisma, contenedor db con PostgreSQL y volumen pgdata; opción Render y Neon; flujo de GitHub Actions',
    origen: 'elaboración propia a partir de docker-compose.yml, render.yaml y .github/workflows/ci.yml.',
  }),
  parrafo(
    `La ${refFigura('despliegue')} muestra el despliegue con Docker Compose (\`docker-compose.yml\` en la raíz): tres servicios y dos volúmenes. \`db\` es PostgreSQL 16 sin puertos publicados; \`api\` es la API (Node 22 sobre Debian y Prisma) ` +
      'con usuario sin privilegios y un `HEALTHCHECK` sobre `/api/health`; `web` es nginx con la aplicación compilada. **Solo `web` publica un puerto** (8080): el navegador habla con nginx en el mismo origen, que reenvía `/api/` ' +
      'y `/socket.io/` a la API (sin problemas de CORS). Un cuarto servicio opcional, `seed`, carga los datos de demostración. ' +
      'Los logos y las imágenes de productos y mascotas se guardan **en la base de datos** (`STORAGE_DRIVER=bd`), así que sobreviven a recrear la API sin volumen; el volumen `uploads` solo se usa con el driver `local`.'
  ),
  ...lista([
    '`backend/Dockerfile` (dos etapas, `node:22-bookworm-slim`): solo dependencias de producción, cliente de Prisma generado y `prisma migrate deploy` antes de iniciar la API con `exec`, para que Node reciba las señales de parada.',
    '`frontend/Dockerfile` (dos etapas): compila con Vite sobre Debian (`VITE_API_URL=/api`; con Alpine fallaba Rollup) y sirve con nginx (proxy de `/api/` y `/socket.io/`, `client_max_body_size 2m`, caché de `/assets` y tres cabeceras de seguridad, sin CSP). Los datos persisten en el volumen `pgdata`.',
  ]),
  ...capturaRecuadro(11, 'Salida de docker compose ps con los servicios db, api y web en estado healthy (la configuración se probó en local; falta capturar la evidencia)', { altoCm: 1.2 }),

  h2('Variables de entorno'),
  parrafo(
    `La ${refTabla('variables-entorno')} recoge las variables de la API (validadas con Zod en \`backend/src/config/env.js\`, con sus valores por defecto reales), Docker Compose, Render y el script del superadministrador. ` +
      'Las plantillas `.env.example` y `.env.docker.example` no contienen secretos y los `.env` reales no se versionan.',
    { keepNext: true }
  ),
  ...tabla({
    clave: 'variables-entorno',
    titulo: 'Variables de entorno del sistema.',
    fuente: 8,
    columnas: [
      { t: 'Variable', w: 26 },
      { t: 'Dónde y valor por defecto', w: 31 },
      { t: 'Función', w: 43 },
    ],
    filas: [
      [e('DATABASE_URL'), 'API (obligatoria); sin valor por defecto', 'Cadena de conexión a PostgreSQL (Compose y Render la componen).'],
      [e('JWT_SECRET'), 'API (obligatoria); sin valor por defecto; Render lo genera; mínimo 16 caracteres', 'Secreto de firma de los JWT (HS256); nunca en el repositorio.'],
      [e('JWT_EXPIRES_IN'), `API; ${e(r.jwtExpiraPorDefecto)}`, 'Vigencia del token.'],
      [e('CORS_ORIGIN'), 'API; `http://localhost:5173` (Compose: `http://localhost:8080`)', 'Orígenes permitidos, separados por coma (protege también el socket). En Render, la URL exacta del sitio, sin barra final.'],
      [`${e('PORT')}, ${e('NODE_ENV')}`, 'API; `3000`; `development` (`production` en Compose y Render)', 'Puerto HTTP y modo de ejecución (en producción Swagger se apaga por defecto).'],
      [`${e('DOCS_ENABLED')}, ${e('DOCS_SERVER_URL')}`, 'API; activo salvo en producción; `/api`', 'Activa Swagger UI y fija la URL del servidor del spec (`false` en Compose y Render).'],
      [`${e('CHAT_MAX_MENSAJES')}, ${e('CHAT_VENTANA_MS')}, ${e('CHAT_MAX_SOCKETS_POR_USUARIO')}, ${e('CHAT_ZONA_HORARIA')}`, `API; ${r.chatMaxMensajes}; ${r.chatVentanaMs}; ${r.chatMaxSockets}; \`America/Lima\``, 'Mensajes por usuario y ventana (ms), conexiones simultáneas por usuario y zona horaria de las fechas del asistente.'],
      [`${e('LOGIN_MAX_INTENTOS')}, ${e('LOGIN_VENTANA_MS')}`, `API; ${r.loginMaxIntentos}; 900000 (${r.loginVentanaMin} min)`, 'Intentos fallidos de login por IP y correo y ventana; el registro admite el triple (429 `DEMASIADOS_INTENTOS`).'],
      [e('TRUST_PROXY'), 'API; `false` (`1` en Compose y Render)', 'Saltos de proxy delante de la API para obtener la IP real (nginx o balanceador); admite también IP, CIDR o alias de Express.'],
      [`${e('TELEMED_BASE_URL')}, ${e('LOG_LEVEL')}`, 'API; `https://meet.jit.si`; `info`', 'Base de los enlaces de videollamada; nivel de los registros JSON (`fatal` … `trace` o `silent`).'],
      [`${e('STORAGE_DRIVER')}, ${e('UPLOADS_DIR')}`, 'API; `local` (`bd` en Compose y Render); `backend/uploads`', 'Dónde se guardan los logos y las imágenes: `local` (carpeta `UPLOADS_DIR`), `bd` (tabla `archivos`) o `memoria` (pruebas).'],
      [`${e('POSTGRES_USER')}, ${e('POSTGRES_DB')}, ${e('POSTGRES_PASSWORD')}, ${e('WEB_PORT')}`, 'Compose; `vetsaas`; la clave es solo un marcador en la plantilla; puerto web 8080', 'Usuario, base y clave (secreto) del contenedor `db` y puerto de la aplicación.'],
      [e('VITE_API_URL'), 'Frontend (compilación); `/api` en Docker, URL de la API con `/api` en Render', 'URL base de la API; se incrusta al compilar, así que cambiarla exige recompilar.'],
      [`${e('SUPERADMIN_EMAIL')}, ${e('SUPERADMIN_PASSWORD')}`, 'Script; sin valores, se pasan al ejecutar', 'Credenciales del primer super administrador (contraseña de 8 a 72 caracteres); secreto. Opcional: `SUPERADMIN_NOMBRE`.'],
    ],
    origen: 'docker-compose.yml, .env.docker.example, render.yaml y backend/src/config/env.js.',
  }),

  h2('Integración continua'),
  parrafo(
    'El flujo `.github/workflows/ci.yml` se dispara en cada `push` y `pull_request`, cancela la ejecución anterior de la misma rama, no usa secretos reales y tiene cinco trabajos en paralelo: **backend** (ESLint, Jest con cobertura y umbrales, `prisma validate`), ' +
      '**backend-db** (`tests/db` contra un PostgreSQL 16 desechable), **backend-newman** (Postman y prueba del chat), **frontend** (ESLint, Vitest y compilación) y **docker-build** (compila las imágenes sin publicarlas). ' +
      '**Se ejecutó en GitHub el 1-12-2026**: dos ejecuciones, una por cada commit publicado, y los cinco trabajos terminaron en verde en ambas (Node 22, la misma versión que usa la imagen de Docker).'
  ),

  h2('Despliegue en Render y Neon'),
  parrafo(
    'Sin Docker, `render.yaml` (Blueprint) describe la base `vetsaas-db` (PostgreSQL 16), el servicio web `vetsaas-api` (Node 22; `npm run start:prod` aplica las migraciones e inicia la API; salud en `/api/health`) ' +
      'y el sitio estático `vetsaas-web` (`npm run build`, con reescritura de rutas a `index.html`). Render genera `JWT_SECRET`, `DATABASE_URL` sale de la base y el Blueprint fija `STORAGE_DRIVER=bd` (disco efímero), `TRUST_PROXY=1`, `LOGIN_MAX_INTENTOS`, `LOGIN_VENTANA_MS` y `LOG_LEVEL`. ' +
      'Como navegador y API están en **dominios distintos**, el orden importa: primero la API; luego `VITE_API_URL` en el sitio estático (y redesplegarlo, porque se incrusta al compilar); y por último `CORS_ORIGIN` con la URL exacta del sitio. ' +
      'Neon es una alternativa para la base (cadena **directa**, sin `-pooler`, con `sslmode=require`). El paso a paso está en `docs/DESPLIEGUE.md`. **Nada de esto se ha ejecutado todavía.**'
  ),

  h2('Primer super administrador y datos de demostración'),
  parrafo(
    'El ~seed~ (`npm run prisma:seed`) carga datos de demostración con la contraseña pública del Anexo D y **la restablece cada vez que se ejecuta**: solo es para una demo. Para un entorno real, `backend/prisma/crear-superadmin.js` ' +
      '(`npm run prisma:superadmin`) crea el primer `SUPER_ADMIN` sin cargar datos de prueba, lee correo y contraseña de variables de entorno, es idempotente, no restablece la contraseña de un super administrador existente y nunca la imprime:',
    { keepNext: true }
  ),
  ...codigo([
    '# Docker (los valores se pasan al ejecutar; nunca se escriben en el repositorio)',
    "docker compose exec -e SUPERADMIN_EMAIL=<correo> -e SUPERADMIN_PASSWORD=<clave> api node prisma/crear-superadmin.js",
    '# Local o contra una base remota (desde backend/)',
    'npm run prisma:superadmin',
  ]),
  ...capturaRecuadro(12, 'URL pública de la aplicación desplegada funcionando (pendiente: solo si el equipo realiza el despliegue; en caso contrario, indicarlo en el informe)', { altoCm: 1.2 }),
];
