# Clinipet

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

**Plataforma SaaS multi-clínica para reservar citas veterinarias, presenciales o por videollamada.** Cada clínica es un inquilino (*tenant*) con su propio personal, catálogo de servicios, citas y **marca blanca** (nombre, logo subido, colores y plantilla de ficha); los clientes (dueños de mascotas) son globales y pueden reservar en cualquier clínica.

Capacidades principales:

- Autenticación con JWT y control de acceso por 5 roles (`SUPER_ADMIN`, `ADMIN_CLINICA`, `VETERINARIO`, `CLIENTE` y `EDITOR_CONTENIDO`), con aislamiento estricto entre clínicas (un recurso de otra clínica responde 404).
- **Buscador público de clínicas**: por cercanía y **por necesidad** («mi perro se rasca mucho»), con un diccionario determinista de 18 etiquetas (sin IA generativa) y las **especialidades** de cada clínica (máx. 5).
- **Solicitudes de reserva**: el cliente envía una solicitud (`PENDIENTE`, que **no ocupa el horario**); el veterinario o el administrador la acepta (se revalida el horario con un candado de PostgreSQL) o la rechaza con motivo desde la bandeja `/panel/solicitudes`, con contador de no leídas.
- **Citas creadas por el personal** para sus pacientes (nacen `CONFIRMADA`, origen `CLINICA`), con el módulo de **pacientes** (listado de la clínica y búsqueda por correo exacto).
- Citas con control de solapes por veterinario, citas virtuales con enlace de videollamada, mascotas de los clientes e **historia clínica** por cita.
- **Marca blanca**: logo subido como archivo (PNG, JPG o WebP de hasta 1 MiB), colores y **3 plantillas de ficha pública** (`CLASICA`, `EDITORIAL`, `MOSAICO`).
- Ficha informativa de cada clínica, banners y clínicas destacadas del inicio, reseñas de clientes e invitaciones a la plataforma.
- Alta y suspensión de clínicas por el superadministrador; equipo de veterinarios gestionado por el administrador de cada clínica; cambio de contraseña; confirmación previa en las acciones con datos personales.
- **Asistente virtual de preguntas frecuentes** (motor de reglas, sin IA generativa) por REST y en tiempo real con Socket.io.
- **Tienda por clínica** (productos con imagen, carrito y pedidos que se recogen y pagan en la clínica; el stock se descuenta al confirmar), **adopción de mascotas** (hasta 4 fotos y solicitudes; al aprobar se crea la mascota del adoptante), **clínicas favoritas** y **pedidos y solicitudes vencidos** (plan: `docs/PLAN_TIENDA_ADOPCION.md`).
- **Horario por veterinario** (semana tipo y fechas especiales; el cliente solo reserva dentro de él y el personal puede programar fuera de horario tras una ventana de aviso), **recomendaciones por especie** (consejos de limpieza, cuidado, alimentación y comportamiento que escriben los veterinarios y muestra la pestaña «Consejos» de la ficha pública) y un **calendario compacto** (plan: `docs/PLAN_HORARIOS_RECOMENDACIONES.md`).
- Seguridad de la API: `helmet`, límite de intentos fallidos de login/registro (429 `DEMASIADOS_INTENTOS`), registros estructurados (`pino`) sin datos sensibles.
- API REST de **123 operaciones** documentada con **Swagger UI (OpenAPI 3.0.3)**, colección **Postman** con tests automáticos y suites de pruebas de backend y frontend.

> Este repositorio describe **lo que está implementado y verificado**. Lo que **no** se ha probado (despliegue en Render/Neon, subida de logo desde un navegador real, etc.) se declara de forma explícita en [Limitaciones](#limitaciones) y en [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md).

## Contenido

1. [Tecnologías](#tecnologías)
2. [Arquitectura](#arquitectura)
3. [Estructura del repositorio](#estructura-del-repositorio)
4. [Requisitos](#requisitos)
5. [Ejecución local A: sin Docker (PostgreSQL local)](#ejecución-local-a-sin-docker-postgresql-local)
6. [Ejecución local B: con Docker Compose](#ejecución-local-b-con-docker-compose)
7. [Variables de entorno](#variables-de-entorno)
8. [Usuarios de prueba](#usuarios-de-prueba)
9. [Swagger, Postman, Newman y chat](#swagger-postman-newman-y-chat)
10. [Pruebas](#pruebas)
11. [Despliegue](#despliegue)
12. [Cómo subir el proyecto a GitHub](#cómo-subir-el-proyecto-a-github)
13. [Limitaciones](#limitaciones)
14. [Documentación adicional](#documentación-adicional)
15. [Créditos](#créditos)

## Tecnologías

| Capa | Tecnología | Uso |
|---|---|---|
| Backend | **Node.js** (>= 18; imágenes Docker y CI con Node 22) y **Express 4** | Servidor HTTP y rutas REST |
| Backend | **Prisma 6** y **PostgreSQL** | ORM y base de datos (IDs UUID, fechas `timestamptz` en UTC) |
| Backend | **Zod** | Validación de variables de entorno y de cuerpos, parámetros y query |
| Backend | **jsonwebtoken** y **bcryptjs** | Sesión con JWT (HS256) y contraseñas cifradas |
| Backend | **helmet**, **pino** y **multer 2** | Cabeceras de seguridad, registros JSON sin datos sensibles y subida de archivos (logo) en memoria |
| Backend | **Socket.io 4** | Chat en tiempo real (namespace `/chat`, sobre el mismo servidor HTTP) |
| Backend | **swagger-ui-express** | Documentación interactiva sobre un spec OpenAPI 3.0.3 escrito a mano |
| Backend | **Jest**, **Supertest**, **Ajv**, **swagger-parser**, **ESLint 9** | Pruebas con un Prisma falso en memoria (sin base de datos), contrato con el spec y lint |
| Backend | **Newman** (Postman) | Colección con tests automáticos |
| Frontend | **React 18** y **Vite 5** | SPA con carga perezosa por página |
| Frontend | **React Router 6** | Rutas, layouts anidados y guards por rol |
| Frontend | **Tailwind CSS 3** | Estilos *mobile-first* y marca blanca con variables CSS |
| Frontend | **Axios**, **FullCalendar 6**, **lucide-react**, **socket.io-client** | Cliente HTTP, agenda, iconos y chat |
| Frontend | **Vitest**, **Testing Library**, **ESLint 9** | Pruebas y calidad de código |
| Despliegue | **Docker**, **Docker Compose**, **nginx**, **Render**, **GitHub Actions** | Docker Compose construido y probado en local; CI de GitHub Actions en verde (2026-12-01); Render sin ejecutar (ver [Limitaciones](#limitaciones)) |

## Arquitectura

Con Docker Compose, solo el servicio `web` publica un puerto. nginx sirve la SPA y reenvía `/api/` y `/socket.io/` a la API: el navegador ve **un único origen** (sin CORS).

```
                          +----------------------------------+
                          |  Navegador (SPA React, Axios y   |
                          |  socket.io-client)               |
                          +----------------+-----------------+
                                           |  http://localhost:8080
                                           v
   +---------------------------------------------------------------------+
   |  web  (nginx)                                                       |
   |    /            -> archivos estáticos de la SPA (fallback index.html)|
   |    /api/        -> proxy http://api:3000  (cuerpo máx. 2 MB)         |
   |    /socket.io/  -> proxy http://api:3000 (WebSocket, Upgrade)        |
   +----------------------------------+----------------------------------+
                                      |  red interna de Docker
                                      v
   +---------------------------------------------------------------------+
   |  api  (Node + Express + Prisma + Socket.io /chat)  puerto 3000      |
   |    rutas -> controladores -> servicios -> reglas  (+ storage/)      |
   +----------------------------------+----------------------------------+
                                      |  DATABASE_URL
                                      v
   +---------------------------------------------------------------------+
   |  db  (PostgreSQL 16, volumen pgdata; los logos viven en la tabla     |
   |       `archivos` con STORAGE_DRIVER=bd)                              |
   +---------------------------------------------------------------------+
```

En desarrollo (ejecución local A) no hay nginx: Vite sirve el frontend en `http://localhost:5173` y llama a la API en `http://localhost:3000/api` (por eso existe `CORS_ORIGIN`).

En el backend cada módulo sigue el patrón `routes` (middlewares y validación Zod) → `controller` (delgado, sin Prisma) → `service` (reglas de negocio y acceso a datos, sin `req`/`res`) → `rules` (reglas puras, donde las hay). El `clinicaId` sale siempre del token o de la base de datos, nunca del cuerpo.

## Estructura del repositorio

```
vetsaas/
├── README.md                    este archivo
├── CLAUDE.md                    contexto del proyecto y reglas de trabajo (para quien continúe el trabajo)
├── HANDOFF.md                   estado del trabajo, qué falló y siguiente paso
├── .gitignore
├── docker-compose.yml           servicios db, api, web y seed (perfil seed)
├── .env.docker.example          plantilla de variables para Docker Compose (cópiala a .env)
├── render.yaml                  Blueprint de Render (API y sitio estático; base de datos en Neon)
├── .github/workflows/ci.yml     integración continua (backend, backend-db, backend-newman, frontend, docker-build)
├── backend/                     API REST (Express + Prisma + Socket.io)
│   ├── Dockerfile · package.json · jest.config.js · jest.db.config.js · eslint.config.js
│   ├── .env.example             plantilla de variables del backend
│   ├── prisma/                  schema.prisma, migrations/, seed.js, crear-superadmin.js, migrar-logos-a-bd.js
│   ├── src/                     app, server, config, constants, middlewares, modules, storage, routes, utils, docs (OpenAPI)
│   ├── postman/                 colección Postman, entorno, servidor de prueba sin BD y prueba del chat
│   ├── tests/                   unit, integration, db (PostgreSQL real, opcional), helpers
│   └── README.md                documentación detallada de la API
├── frontend/                    SPA React (Vite + Tailwind)
│   ├── Dockerfile · nginx.conf · package.json · vite.config.js
│   ├── .env.example · .env.fake plantillas de variables (API real y API simulada)
│   ├── src/                     router, context, services, hooks, utils, layouts, components, pages, test
│   └── README.md                documentación detallada del frontend
└── docs/
    ├── DESPLIEGUE.md            guía de despliegue (Docker, Render, CI)
    ├── PLAN_DISENO.md · PLAN_FRONTEND.md · PLAN_CHATBOT.md · PLAN_PRUEBAS.md · PLAN_SWAGGER.md
    ├── PLAN_POSTMAN.md · PLAN_MASCOTAS_CLINICAS.md · PLAN_VETERINARIOS_HISTORIA.md · PLAN_MEJORAS.md
    ├── PLAN_HORARIOS_RECOMENDACIONES.md  plan y registro de avance (hecho): calendario compacto, horarios por veterinario y recomendaciones
    ├── PLAN_TIENDA_ADOPCION.md  plan y registro de avance de la tienda, la adopción y los favoritos (fases 1 a 7)
    ├── PLAN_DESPLIEGUE_INFORME.md · PROPUESTA_REACT.md · PENDIENTES_FRONT.md
    ├── capturas-frontend/       capturas de todas las pantallas (escritorio y móvil) y herramientas para repetirlas
    └── informe/                 generadores de los Word (informe técnico y Sesiones 02, 3, 4 y 5) con docx-js
```

`docker-compose.yml`, los `Dockerfile` y `frontend/nginx.conf` se construyeron y probaron en local con Docker Desktop. `render.yaml` se desplegó en Render, con la base en Neon, el 2026-12-13 (ver [Limitaciones](#limitaciones)); `.github/workflows/ci.yml` sí se ejecutó en GitHub Actions el 2026-12-01: dos ejecuciones, con los cinco trabajos en verde (lint y Jest, `tests/db` con PostgreSQL real, Newman y chat, frontend e imágenes Docker).

## Requisitos

- **Node.js 18 o superior** y npm (recomendado **Node 22**, la versión que usan las imágenes Docker y la integración continua).
- Una de estas dos opciones para la base de datos:
  - **PostgreSQL 14 o superior** instalado (el backend exige como mínimo PostgreSQL 11 por `hashtextextended`), o
  - **Docker Desktop** (Docker Engine con Compose v2: el comando es `docker compose`, con espacio).
- Git (para subir el proyecto a GitHub).
- Las pruebas principales (`npm test`, `npm run test:run`, `postman:test`) **no** necesitan PostgreSQL ni Docker. Solo la suite opcional `tests/db` usa una PostgreSQL desechable.

## Ejecución local A: sin Docker (PostgreSQL local)

Primero crea una base de datos vacía llamada `vetsaas` en tu PostgreSQL y ajusta `DATABASE_URL` y `JWT_SECRET` en `backend/.env`.

**Backend** (API en <http://localhost:3000>):

```bash
cd backend
cp .env.example .env              # PowerShell: Copy-Item .env.example .env
```

```bash
npm ci
```

```bash
npx prisma migrate deploy         # aplica las migraciones de prisma/migrations (repítelo tras actualizar el código)
```

```bash
npm run prisma:seed               # datos de desarrollo (2 clínicas, personal, un cliente...)
```

```bash
npm run dev                       # arranca con recarga automática
```

Con `STORAGE_DRIVER=local` (valor por defecto en desarrollo) los logos subidos se guardan en `backend/uploads/` (ignorada por Git). Si cambias a `bd`, mueve los logos existentes con `npm run prisma:migrar-logos`.

**Frontend** (en otra terminal; SPA en <http://localhost:5173>):

```bash
cd frontend
cp .env.example .env              # PowerShell: Copy-Item .env.example .env
```

```bash
npm ci
```

```bash
npm run dev
```

Abre <http://localhost:5173> e inicia sesión con alguno de los [usuarios de prueba](#usuarios-de-prueba). Comprobación rápida de la API:

```bash
curl http://localhost:3000/api/health      # en PowerShell: curl.exe http://localhost:3000/api/health
```

Si no quieres instalar PostgreSQL, hay una alternativa para ver la interfaz: la API simulada con datos en memoria (`cd backend && npm run postman:fake` y, en otra terminal, `cd frontend && npm run dev:fake`). Los datos se pierden al detenerla.

> **Límite de intentos y Postman.** La API limita los intentos **fallidos** de login (por defecto 5 por IP y correo cada 15 minutos). La colección Postman (`npm run postman:run`) hace muchos logins fallidos a propósito contra tu API real: para ese uso sube `LOGIN_MAX_INTENTOS` (p. ej. `1000`) en `backend/.env` y reinicia la API. `npm run postman:test` usa un servidor de prueba propio y no se ve afectado.

## Ejecución local B: con Docker Compose

Requiere Docker Desktop en marcha. Los comandos se ejecutan desde la raíz del repositorio.

```bash
cp .env.docker.example .env       # PowerShell: Copy-Item .env.docker.example .env
```

Edita `.env`: cambia `POSTGRES_PASSWORD` y rellena `JWT_SECRET` con un valor aleatorio. Para generarlo:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Levanta los tres servicios (`db`, `api` y `web`). La API aplica las migraciones al arrancar:

```bash
docker compose up --build -d
```

```bash
docker compose ps                 # db, api y web deben quedar "healthy"
```

Carga los datos de demostración (opcional; **solo para desarrollo o demo**, ver la advertencia en [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md#seed-opcional-solo-demo)):

```bash
docker compose --profile seed run --rm seed
```

Abre <http://localhost:8080> (o el puerto de `WEB_PORT`). Para apagar conservando los datos:

```bash
docker compose down               # SIN -v: con -v se borra el volumen de la base de datos
```

En Docker los logos se guardan en PostgreSQL (`STORAGE_DRIVER=bd`), así que sobreviven a reiniciar o recrear la API.

> La guía completa (logs, backup con `pg_dump`, actualización, primer superadministrador real, CI, solución de problemas) está en [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md).

## Variables de entorno

Las variables del backend se validan al arrancar con Zod (`backend/src/config/env.js`): si falta una obligatoria o es inválida, el proceso termina indicando cuál.

### Backend (`backend/.env`, plantilla `backend/.env.example`)

| Variable | Obligatoria | Por defecto | Descripción |
|---|---|---|---|
| `DATABASE_URL` | Sí | — | Cadena de conexión a PostgreSQL |
| `JWT_SECRET` | Sí | — | Secreto de firma de los JWT (HS256); mínimo 16 caracteres (usa uno largo y aleatorio) |
| `JWT_EXPIRES_IN` | No | `8h` | Vigencia del token (sin refresh token) |
| `CORS_ORIGIN` | No | `http://localhost:5173` | Origen(es) permitidos por CORS (REST y Socket.io), separados por coma |
| `PORT` | No | `3000` | Puerto HTTP |
| `NODE_ENV` | No | `development` | `development`, `production` o `test` |
| `TELEMED_BASE_URL` | No | `https://meet.jit.si` | Base de los enlaces de videollamada |
| `DOCS_ENABLED` | No | `true` salvo en `production` | Activa `/api/docs` y `/api/docs.json`; apagadas responden 404 |
| `DOCS_SERVER_URL` | No | `/api` | URL del servidor que anuncia el spec OpenAPI |
| `STORAGE_DRIVER` | No | `local` | Dónde se guardan los logos subidos: `local` (carpeta `UPLOADS_DIR`), `bd` (tabla `archivos` de PostgreSQL; lo que usan Docker y Render) o `memoria` (solo pruebas) |
| `UPLOADS_DIR` | No | `backend/uploads` | Carpeta del driver `local` (ruta absoluta o relativa al directorio de trabajo) |
| `LOGIN_MAX_INTENTOS` | No | `5` | Intentos **fallidos** de login por IP y correo en cada ventana (1-100000); el registro admite el triple. Superado: 429 `DEMASIADOS_INTENTOS` con `Retry-After` |
| `LOGIN_VENTANA_MS` | No | `900000` (15 min) | Duración de esa ventana en ms (mínimo 1000) |
| `TRUST_PROXY` | No | `false` | Proxies de confianza delante de la API (de ahí sale la IP del cliente): `false`, nº de saltos (`1` detrás de nginx o Render) o lista de IP/CIDR/alias. Evita `true` |
| `LOG_LEVEL` | No | `info` | Nivel de los registros (pino): `fatal`, `error`, `warn`, `info`, `debug`, `trace` o `silent` |
| `CHAT_MAX_MENSAJES` | No | `20` | Mensajes por usuario y ventana (1-1000) |
| `CHAT_VENTANA_MS` | No | `60000` | Duración de esa ventana en ms (mínimo 1000) |
| `CHAT_MAX_SOCKETS_POR_USUARIO` | No | `5` | Conexiones de chat simultáneas por usuario (1-50) |
| `CHAT_ZONA_HORARIA` | No | `America/Lima` | Zona horaria IANA con la que el asistente escribe las fechas |
| `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD`, `SUPERADMIN_NOMBRE` | Solo para `crear-superadmin` | — (nombre: «Super Administrador») | Las lee `backend/prisma/crear-superadmin.js`, no la API |
| `DATABASE_URL_TEST` | Solo para `npm run test:integration` | — | Base **dedicada** cuyo nombre contenga `test` (se exporta en el shell, no se lee de `.env`). **La suite la vacía** |

### Frontend (`frontend/.env`, plantilla `frontend/.env.example`)

| Variable | Obligatoria | Por defecto | Descripción |
|---|---|---|---|
| `VITE_API_URL` | No | `http://localhost:3000/api` | URL base de la API **con el prefijo `/api`**. Vite la **incrusta al compilar**: hay que volver a compilar para cambiarla. Con Docker se compila con `/api` (mismo origen). `frontend/.env.fake` apunta a la API simulada (`http://localhost:3100/api`) |

### Docker Compose (`.env` en la raíz, plantilla `.env.docker.example`)

El `.env` de la raíz es **distinto** de `backend/.env`: lo lee Compose, que construye `DATABASE_URL` y pasa a la API solo las variables de esta tabla.

| Variable | Obligatoria | Por defecto | Descripción |
|---|---|---|---|
| `POSTGRES_USER` | Sí | `vetsaas` (en la plantilla) | Usuario de PostgreSQL |
| `POSTGRES_PASSWORD` | Sí | `cambia-esta-clave` (en la plantilla) | Contraseña de PostgreSQL; **cámbiala** (usa solo letras y números: se inserta tal cual en `DATABASE_URL`) |
| `POSTGRES_DB` | Sí | `vetsaas` (en la plantilla) | Nombre de la base de datos |
| `JWT_SECRET` | Sí | vacío | Secreto de los JWT; Compose se niega a arrancar si está vacío |
| `JWT_EXPIRES_IN` | No | `8h` | Vigencia del token |
| `CORS_ORIGIN` | No | `http://localhost:8080` | Origen permitido; mantenlo igual a `http://localhost:<WEB_PORT>` |
| `WEB_PORT` | No | `8080` | Puerto del host donde se publica la web |
| `DOCS_ENABLED` | No | `false` | Swagger UI; `true` solo en demo local |
| `TELEMED_BASE_URL` | No | `https://meet.jit.si` | Base de las videollamadas |
| `STORAGE_DRIVER` | No | `bd` | Almacenamiento de logos: `bd` (PostgreSQL, sobrevive a reinicios) o `local` (volumen `uploads`) |
| `LOGIN_MAX_INTENTOS`, `LOGIN_VENTANA_MS` | No | `5`, `900000` | Límite de intentos fallidos de login (ver tabla del backend) |
| `TRUST_PROXY` | No | `1` | Un salto de proxy (el nginx del compose): sin él todos los clientes compartirían la IP de nginx. No lo cambies si la API solo es accesible a través de nginx |
| `LOG_LEVEL` | No | `info` | Nivel de los registros de la API |
| `CHAT_MAX_MENSAJES`, `CHAT_VENTANA_MS`, `CHAT_MAX_SOCKETS_POR_USUARIO`, `CHAT_ZONA_HORARIA` | No | `20`, `60000`, `5`, `America/Lima` | Igual que en el backend |
| `SUPERADMIN_*` | No | comentadas | Recordatorio: Compose **no** las lee; se pasan con `-e` al ejecutar `crear-superadmin` |

`DATABASE_URL` no se define en el `.env` de Compose: se construye a partir de `POSTGRES_*` (el servidor de base de datos es el servicio `db`). `UPLOADS_DIR` queda fijado a `/app/uploads` dentro del contenedor.

## Usuarios de prueba

`npm run prisma:seed` (o el servicio `seed` de Compose) crea estas cuentas. **Todas usan la contraseña `Demo1234`.**

| Rol | Correo | Clínica | Al iniciar sesión va a |
|---|---|---|---|
| `SUPER_ADMIN` | `superadmin@vetsaas.test` | (global) | `/superadmin/clinicas` |
| `ADMIN_CLINICA` | `admin.patitas@vetsaas.test` | Veterinaria Patitas Felices (Lima, `patitas-felices`, plantilla `CLASICA`) | `/panel/agenda` |
| `VETERINARIO` | `vet1.patitas@vetsaas.test`, `vet2.patitas@vetsaas.test` | Patitas Felices | `/panel/agenda` |
| `ADMIN_CLINICA` | `admin.wasi@vetsaas.test` | Clínica Veterinaria Wasi Mascotas (Cusco, `wasi-mascotas`, plantilla `EDITORIAL`) | `/panel/agenda` |
| `VETERINARIO` | `vet1.wasi@vetsaas.test`, `vet2.wasi@vetsaas.test` | Wasi Mascotas | `/panel/agenda` |
| `CLIENTE` | `cliente@vetsaas.test` | (global) · dueña de la mascota Firulais | `/cuenta/citas` |
| `EDITOR_CONTENIDO` | `editor@vetsaas.test` | (global) · banners y destacadas | `/superadmin/destacados` |

> **Solo desarrollo y demostración.** Son credenciales públicas en este repositorio. **El seed restablece la contraseña `Demo1234` en cada ejecución** (si cambias la de una de estas cuentas y vuelves a ejecutarlo, se sobrescribe). En un entorno real **no ejecutes el seed**: crea el primer superadministrador con `crear-superadmin` (ver [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md#crear-el-primer-super_admin-real)).

Los clientes nuevos se registran desde `/registro`. Para ver la bandeja de solicitudes: reserva como `cliente@vetsaas.test` en una clínica y abre `/panel/solicitudes` con el veterinario elegido.

## Swagger, Postman, Newman y chat

| Herramienta | Cómo usarla |
|---|---|
| **Swagger UI** | Con la API en marcha y la documentación activa (por defecto, fuera de producción): <http://localhost:3000/api/docs> (spec crudo en `/api/docs.json`). Ejecuta `POST /auth/login`, copia `data.token`, pulsa **Authorize** y pega el token **sin** `Bearer`. Con Docker, la documentación viene apagada: pon `DOCS_ENABLED=true` en `.env` solo para una demo local y accede por <http://localhost:8080/api/docs> |
| **Postman** | Importa `backend/postman/Clinipet.postman_collection.json` y `backend/postman/Clinipet-Local.postman_environment.json`, selecciona el entorno *Clinipet - Local* y ejecuta la colección completa con el Runner (713 requests, 25 carpetas). Requiere la API en el puerto 3000 con el seed cargado y un `LOGIN_MAX_INTENTOS` alto (ver la nota de la ejecución local A) |
| **Newman (con tu API)** | `cd backend && npm run postman:run` (opciones y alternativas en `backend/README.md`) |
| **Newman (sin base de datos)** | `cd backend && npm run postman:test`: ejecuta la colección contra la API real sobre un Prisma falso en memoria (puerto 3100), tras la prueba del chat |
| **API simulada** | `cd backend && npm run postman:fake` (puerto 3100); en el frontend, `npm run dev:fake` |
| **Chat en tiempo real** | Socket.io en el namespace `/chat` (no aparece en Swagger). Prueba de humo: `cd backend && npm run chat:test`. En la interfaz: botón «Asistente» con la sesión iniciada |

Documentación detallada: [`backend/README.md`](backend/README.md) (las 123 operaciones, errores, chat y Postman) y [`frontend/README.md`](frontend/README.md) (rutas por rol, marca blanca y asistente).

## Tienda, adopción y favoritos (guía rápida)

Con el seed cargado (`npm run prisma:seed`, contraseña `Demo1234`):

| Quién | Qué hacer | Dónde |
|---|---|---|
| Público | Ver la tienda y las mascotas en adopción de una clínica | `/c/patitas-felices` o `/c/wasi-mascotas`, pestañas *Tienda* y *Adopción*; catálogo global en `/adopcion` |
| Cliente (`cliente@vetsaas.test`) | Armar el carrito por clínica y hacer un pedido (se **paga y recoge en la clínica**) | pestaña *Tienda* → carrito → confirmar; luego `/cuenta/pedidos` |
| Cliente | Pedir adoptar una mascota (mensaje y teléfono opcional) y seguir la respuesta | detalle en `/adopcion/:id` y `/cuenta/adopciones` |
| Cliente | Guardar clínicas favoritas | corazón en el buscador y en la ficha; `/cuenta/favoritos` |
| Administrador (`admin.wasi@vetsaas.test`, `admin.patitas@vetsaas.test`) | Gestionar productos (con imagen) y atender pedidos: **confirmar descuenta el stock** | `/panel/productos`, `/panel/pedidos` |
| Administrador y veterinario | Publicar mascotas con hasta 4 fotos y aprobar o rechazar solicitudes (**aprobar crea la mascota en «Mis mascotas» del adoptante**) | `/panel/adopciones`, `/panel/solicitudes-adopcion` |

Un pedido pendiente de más de 7 días y una solicitud de adopción de más de 30 se marcan como vencidos y el personal puede cerrarlos con «Sin respuesta de la clínica». Reglas completas en [`backend/README.md`](backend/README.md#tienda-adopción-y-favoritos); el diseño y el registro de avance, en [`docs/PLAN_TIENDA_ADOPCION.md`](docs/PLAN_TIENDA_ADOPCION.md).

## Pruebas

Las pruebas principales no necesitan PostgreSQL ni Docker.

```bash
cd backend
npm test                  # suite principal (Jest + Supertest sobre un Prisma falso)
```

```bash
npm run test:cov          # con cobertura; falla si no se cumplen los umbrales
```

```bash
npm run lint              # ESLint del backend con --max-warnings 0
```

```bash
npm run postman:test      # chat + colección Postman con Newman sin base de datos
```

```bash
npm run chat:test         # prueba de humo del chat (Socket.io)
```

```bash
cd frontend
npm run test:run          # Vitest una sola vez
```

```bash
npm run lint              # ESLint con --max-warnings 0
```

```bash
npm run build             # compilación de producción (dist/)
```

La suite opcional contra **PostgreSQL real** (`tests/db`) **vacía la base** que le indiques: usa solo una base desechable cuyo nombre contenga `test`, nunca una con datos reales. Sin `DATABASE_URL_TEST` se omite y termina con código 0 (pasos en [`backend/tests/README.md`](backend/tests/README.md#5-suite-con-postgresql-real-testsdb)):

```bash
cd backend
npm run test:integration  # con DATABASE_URL_TEST exportada (base "*test*" desechable)
```

| Qué | Resultado (verificado el 2026-12-12) |
|---|---|
| Backend (Jest) | 74 suites, 9364 tests |
| Cobertura del backend | 100 % de líneas y funciones, 99,98 % de sentencias y 99,4 % de ramas |
| Lint del backend | 0 errores y 0 avisos |
| Newman (`postman:test`) | 713 requests en 25 carpetas, 0 fallos contra la API simulada (el 2026-12-04, con 628 requests, también contra el compose con PostgreSQL real) |
| Chat (`chat:test`) | 10 de 10 comprobaciones |
| `tests/db` (PostgreSQL 16 real, base desechable) | 9 suites, 80 tests, en verde (7 suites el 2026-11-26; las 2 de horarios y recomendaciones, el 2026-11-27) |
| Frontend (Vitest) | 160 archivos, 2453 tests |
| Lint y build del frontend | 0 errores y 0 avisos; compilación sin errores |
| API | 123 operaciones, 92 rutas, 28 públicas, 90 restringidas por rol, 83 códigos de error |

La suite `tests/db` se ejecutó contra una PostgreSQL 16 real desechable en la máquina de desarrollo; el job `backend-db` de CI la repite en GitHub y **pasó en verde el 2026-12-01**. Detalle de qué garantiza cada suite y qué no en [`backend/tests/README.md`](backend/tests/README.md).

## Despliegue

Hay dos caminos, descritos paso a paso en **[`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md)**:

1. **Docker Compose** (`docker-compose.yml`): `db` (PostgreSQL 16), `api` (Node 22 + Prisma, aplica las migraciones al arrancar) y `web` (nginx con la SPA y *proxy* a `/api` y `/socket.io`). Solo se publica el puerto de `web`.
2. **Render** (`render.yaml`, un *Blueprint*): servicio web `vetsaas-api` (Node) y sitio estático `vetsaas-web`, con la base de datos PostgreSQL en Neon. Al estar en dominios distintos, `CORS_ORIGIN` debe ser exactamente la URL del sitio estático.

> **Estado:** las imágenes y el Compose se **construyeron y probaron en local** (web en el 8080, nginx con *proxy* de `/api/` y `/socket.io/`, migración aplicada sobre una base con datos, el logo persiste tras reiniciar la API con `STORAGE_DRIVER=bd` y el 429 del login llega a través de nginx). **Render y Neon no se han probado**; el flujo de GitHub Actions (`.github/workflows/ci.yml`) sí se ejecuta en GitHub y ha salido en verde. `docs/DESPLIEGUE.md` incluye el checklist para comprobar el despliegue real.

- URL pública de la API: <https://vetsaas-api.onrender.com> (salud en `/api/health`)
- URL pública de la aplicación: <https://vetsaas-web-yobr.onrender.com>

En el plan gratuito la API se duerme tras unos minutos sin uso: la primera petición puede tardar cerca de un minuto.

## Cómo subir el proyecto a GitHub

El proyecto **ya está publicado** en https://github.com/DiegoCoaguilaArenas/veterinaria (rama `main`, 2026-12-01). Estos son los pasos que se siguieron; sirven para publicarlo en otro repositorio (créalo **vacío**, sin README ni `.gitignore`, y ejecútalos desde la raíz del proyecto):

```bash
git init
```

```bash
git add .
```

```bash
git status
```

**Antes de continuar, revisa la salida de `git status`: no debe aparecer ningún archivo `.env`** (sí pueden aparecer `.env.example`, `.env.fake` y `.env.docker.example`, que son plantillas sin secretos). Si aparece un `.env`, **no hagas el commit**: revisa el `.gitignore`.

```bash
git commit -m "Clinipet: API REST, frontend React, pruebas, Swagger, Postman y despliegue Docker/Render"
```

```bash
git branch -M main
```

```bash
git remote add origin https://github.com/DiegoCoaguilaArenas/veterinaria.git
```

```bash
git push -u origin main
```

> **Nunca subas archivos `.env`**: `backend/.env` y `frontend/.env` contienen tu cadena de conexión y tu `JWT_SECRET`. Si alguna vez se suben por error, considera ese secreto comprometido: cámbialo (y, en una base real, cambia también la contraseña de la base de datos), porque borrar el archivo en un commit posterior no lo elimina del historial. Tras el primer `push`, el flujo de CI (`.github/workflows/ci.yml`) se ejecuta solo en cada `push` y `pull request`.

## Limitaciones

Honestas, para evitar presentar como verificado lo que no lo está.

**No probado** (escrito y revisado, pero sin evidencia de ejecución):

- **Despliegue en Render y en Neon** (`render.yaml`, incluido `TRUST_PROXY=1` detrás del balanceador de Render).
- **Subida del logo desde un navegador real**: solo se ha probado con `curl`, Newman y Jest (las imágenes de productos y de mascotas sí se subieron desde el navegador).
- **Mutaciones manuales** sobre el **frontend** de los módulos de tienda, adopción, favoritos, horarios y recomendaciones, y sobre sus candados de concurrencia (en su backend se hicieron 25 el 2026-12-04, todas detectadas: ver [`backend/tests/README.md`](backend/tests/README.md)).
- **Maquetación a 375 px** de todas las pantallas: se revisaron la bandeja de solicitudes, la tienda, la adopción, los favoritos y el menú.

**Verificado en el navegador (Docker, puerto 8080, y `npm run dev`):** buscador por necesidad, bandeja de solicitudes (aceptar), nueva cita del personal (paso 1), las 3 plantillas de ficha y la bandeja a 375 px; además, la tienda (pedido del cliente y confirmación del administrador), los favoritos, la adopción pública y la subida de imágenes de productos y de mascotas. El 2026-11-27, a mano en local (`npm run dev`): horarios, recomendaciones, reserva del cliente y pestaña «Consejos».

**Límites conocidos del producto:**

- **Sin cabecera CSP en el sitio web (la SPA)**: ni en nginx ni en Render (los colores de marca, el `logoUrl` externo y Jitsi la complican). La API sí envía una CSP estricta (`helmet`) en sus respuestas. nginx (Docker) añade `X-Content-Type-Options`, `X-Frame-Options` y `Referrer-Policy`; el sitio estático de Render solo `X-Content-Type-Options`.
- **Una sola instancia de la API**: el límite de mensajes del chat, el de intentos fallidos de login y el conteo de conexiones son por proceso (sin Redis) y `prisma migrate deploy` en el arranque no está pensado para varias réplicas a la vez.
- **Chat**: motor de reglas por palabras clave (sin IA generativa ni consejo médico), solo en español, sin chat con una persona y **sin persistencia** (el historial vive en el navegador).
- **Búsqueda por necesidad**: diccionario determinista de 18 etiquetas; es una sugerencia de especialidad, **no un diagnóstico**.
- **Solicitudes**: una solicitud `PENDIENTE` no ocupa el horario (dos clientes pueden pedir el mismo hueco; al aceptar se revalida y la segunda aceptación recibe 409); no hay notificaciones por correo ni push (la bandeja se actualiza por sondeo cada 60 s) ni expiración automática de solicitudes vencidas.
- **Tienda y adopción**: sin pasarela de pagos (el pedido se paga y recoge en la clínica), sin envíos ni correos; el stock se descuenta al confirmar; los pedidos (más de 7 días) y las solicitudes de adopción (más de 30) sin respuesta solo se marcan como vencidos y el personal los cierra a mano.
- **Logos e imágenes**: solo PNG, JPG o WebP de hasta 1 MiB (el tipo se valida por los primeros bytes; SVG y GIF se rechazan); no hay recorte ni redimensionado.
- **Plan gratuito de Render**: la API se duerme tras ~15 min y el arranque en frío tarda ~50 s (el timeout de Axios es de 15 s); los WebSocket se cortan al dormirse; la base gratuita caduca a los 30 días.
- **Sin recuperación de contraseña por correo** ni notificaciones; sin refresh token; los JWT emitidos siguen siendo válidos tras cambiar la contraseña hasta que expiran. El `SUPER_ADMIN` no tiene pantalla de cambio de contraseña.
- **Sin adjuntos** en la historia clínica, sin paginación en los listados anteriores a la tienda (los nuevos sí se paginan) y con un horario de veterinario sin descansos recurrentes ni festivos automáticos y en una zona horaria fija (`America/Lima`): la reserva ofrece horas cada 30 min de 07:00 a 20:30 y el cliente solo ve las que caben en el horario de su veterinario (sin horario definido no hay restricción); las recomendaciones no tienen tope por clínica.
- Las videollamadas son enlaces a una sala de Jitsi: la API no integra ningún servicio de vídeo.
- La suite `tests/db` y la colección Postman cubren el SQL y la concurrencia reales solo donde se indica en `backend/tests/README.md`; el resto de consultas se ejercita con un Prisma falso en memoria.

El listado completo de límites de cada parte está en `backend/README.md`, `backend/tests/README.md` y `frontend/README.md`.

## Documentación adicional

| Documento | Contenido |
|---|---|
| [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md) | Despliegue con Docker y en Render, Neon, CI, CORS/WebSocket, solución de problemas y checklist |
| [`backend/README.md`](backend/README.md) | API: instalación, variables, las 123 operaciones, reglas de negocio, errores, Postman, chat y límites |
| [`backend/tests/README.md`](backend/tests/README.md) | Estrategia de pruebas, cobertura, `tests/db`, paridad con el spec y mutaciones manuales |
| [`frontend/README.md`](frontend/README.md) | SPA: rutas por rol, marca blanca, solicitudes, buscador, asistente y pruebas |
| [`docs/PLAN_DISENO.md`](docs/PLAN_DISENO.md) | Decisiones de diseño: tenancy, solapes, estados, esquema y estructura |
| [`docs/PLAN_MEJORAS.md`](docs/PLAN_MEJORAS.md) | Mejoras v2: solicitudes, pacientes, búsqueda por necesidad, logo, plantillas y confirmaciones |
| [`docs/PLAN_CHATBOT.md`](docs/PLAN_CHATBOT.md) | Diseño del asistente virtual y del protocolo Socket.io |
| [`docs/PLAN_DESPLIEGUE_INFORME.md`](docs/PLAN_DESPLIEGUE_INFORME.md) | Plan del despliegue y del informe técnico |
| [`HANDOFF.md`](HANDOFF.md) | Estado del trabajo: objetivo, dónde quedó, archivos de uso, qué cambió, qué falló y siguiente paso |
| [`docs/capturas-frontend/LEEME.md`](docs/capturas-frontend/LEEME.md) | Capturas de todas las pantallas y su relación con las rutas y el código (para rediseñar el frontend) |
| [`docs/informe/Informe_Tecnico_Clinipet.docx`](docs/informe/Informe_Tecnico_Clinipet.docx) | Informe técnico (Word, ≈50 páginas) |
| [`docs/informe/Sesion03_Configuracion_Backend_Clinipet.docx`](docs/informe/Sesion03_Configuracion_Backend_Clinipet.docx) | Documento de la Sesión 3: configuración del backend, con evidencias reales |
| [`docs/informe/Sesion04_Diseno_API_REST_Clinipet.docx`](docs/informe/Sesion04_Diseno_API_REST_Clinipet.docx) | Documento de la Sesión 4: diseño de la API REST, CRUD y pruebas con Postman |
| [`docs/informe/Sesion05_Base_de_Datos_Prisma_Clinipet.docx`](docs/informe/Sesion05_Base_de_Datos_Prisma_Clinipet.docx) | Documento de la Sesión 5: base de datos, Prisma, relaciones y persistencia |

## Créditos

- **Proyecto:** Clinipet — plataforma SaaS multi-clínica veterinaria.
- **Integrantes:** `[[INTEGRANTE 1]]`, `[[INTEGRANTE 2]]`, `[[INTEGRANTE 3]]`
- **Universidad / facultad:** `[[UNIVERSIDAD]]` · `[[FACULTAD]]`
- **Curso:** `[[CURSO]]` · **Docente:** `[[DOCENTE]]`
- **Fecha:** `[[FECHA]]`
- **Licencia:** `[[COMPLETAR: licencia del proyecto, si corresponde]]`
