# Clinipet — Backend (API REST)

API REST de una plataforma SaaS **multi-clínica veterinaria**: cada clínica es un inquilino (*tenant*) con su propio personal, catálogo de servicios y citas, y los clientes (dueños de mascotas) son globales y pueden reservar en cualquier clínica. Incluye autenticación con JWT, control de acceso por rol, **mascotas** de los clientes, **clínicas** (marca blanca con **logo subido** y **3 plantillas de ficha**, **especialidades**, alta y suspensión por el superadministrador, búsqueda pública de clínicas **cercanas** y **por necesidad**), **equipo de veterinarios** gestionado por el administrador de cada clínica, **cambio de contraseña**, catálogo público de servicios y de veterinarios, reserva y gestión de citas (presenciales y virtuales con enlace de videollamada) con **solicitudes de reserva** (bandeja del veterinario) y **citas programadas por el personal** para sus **pacientes**, **historia clínica** de cada cita y historial de cada mascota, **asistente virtual (chatbot) de preguntas frecuentes** por REST y en tiempo real con Socket.io, endurecimiento de seguridad (`helmet`, límite de intentos fallidos, registros `pino`) horario de atención por veterinario (semana tipo y fechas especiales, con aviso de fuera de horario para el personal), **recomendaciones por especie** y documentación interactiva con Swagger UI (**123 operaciones**).

> Este README describe **lo que está implementado hoy**. Lo que falta está en [Alcance y límites actuales](#alcance-y-límites-actuales).

## Contenido

1. [Tecnologías](#tecnologías)
2. [Requisitos](#requisitos)
3. [Instalación y ejecución](#instalación-y-ejecución)
4. [Variables de entorno](#variables-de-entorno)
5. [Usuarios de prueba (seed)](#usuarios-de-prueba-seed)
6. [Documentación de la API (Swagger UI)](#documentación-de-la-api-swagger-ui)
7. [Probar con Postman](#probar-con-postman)
8. [Endpoints implementados](#endpoints-implementados)
9. [Reglas de negocio](#reglas-de-negocio)
10. [Logos y almacenamiento](#logos-y-almacenamiento)
11. [Seguridad y registros](#seguridad-y-registros)
12. [Chat en tiempo real (Socket.io)](#chat-en-tiempo-real-socketio)
13. [Pruebas](#pruebas)
14. [Estructura de carpetas](#estructura-de-carpetas)
15. [Alcance y límites actuales](#alcance-y-límites-actuales)

## Tecnologías

| Pieza | Uso |
|---|---|
| **Node.js** (>= 18) y **Express 4** | Servidor HTTP y rutas |
| **Prisma 6** y **PostgreSQL** | ORM y base de datos (IDs UUID, fechas `timestamptz` en UTC) |
| **Zod** | Validación de variables de entorno y de cuerpos, parámetros y query de cada petición |
| **jsonwebtoken** y **bcryptjs** | Sesión con JWT (HS256) y contraseñas cifradas |
| **cors** | Orígenes permitidos configurables |
| **helmet** | Cabeceras de seguridad (CSP estricta `default-src 'none'`, `nosniff`, HSTS...); la CSP se relaja solo bajo `/api/docs` |
| **pino** y **pino-http** | Registros (JSON en producción, una línea legible en desarrollo) con censura de datos sensibles (contraseñas, tokens, `Authorization`) y `X-Request-Id` por petición |
| **multer 2** | Subida del logo (`multipart/form-data`) en memoria, con límites de tamaño y de partes; el tipo se valida por los primeros bytes |
| **Socket.io 4** | Chat en tiempo real del asistente virtual (namespace `/chat`, sobre el mismo servidor HTTP) |
| **swagger-ui-express** | Documentación interactiva (`/api/docs`) sobre un spec **OpenAPI 3.0.3** escrito a mano en `src/docs/openapi` |
| **Jest**, **Supertest** y **socket.io-client** | Pruebas (con un Prisma falso en memoria: no necesitan base de datos; el chat se prueba contra un servidor efímero real) |
| **Ajv** y **swagger-parser** | Solo en pruebas: validan el spec y comprueban que las respuestas reales lo cumplen |
| **ESLint 9** | `npm run lint` con `--max-warnings 0` |

## Requisitos

- **Node.js 18 o superior** y npm.
- **PostgreSQL 11 o superior**, con una base de datos vacía (por ejemplo `vetsaas`). La reserva de citas usa un candado de PostgreSQL (`pg_advisory_xact_lock` con `hashtextextended`) para evitar dobles reservas.
- Para las pruebas de `npm test` **no** hace falta PostgreSQL (solo para la suite opcional `tests/db`, con una base desechable).

## Instalación y ejecución

Todos los comandos se ejecutan desde la carpeta `backend/`.

```bash
# 1) Dependencias
npm install

# 2) Variables de entorno: copia la plantilla y edita DATABASE_URL y JWT_SECRET
cp .env.example .env              # PowerShell: Copy-Item .env.example .env

# 3) Crear/actualizar las tablas: aplica las migraciones de prisma/migrations (hay 5). Repítelo tras actualizar el código
npx prisma migrate deploy                   # equivale a: npm run prisma:deploy

# 4) Datos de desarrollo: 2 clínicas, personal, servicios, un cliente y su mascota
npm run prisma:seed

# 5) Arrancar con recarga automática
npm run dev
```

Si modificas `prisma/schema.prisma`, genera la migración con `npm run prisma:migrate` (`prisma migrate dev`, pide un nombre). La base local de `npm run dev` necesita `npx prisma migrate deploy` después de cada cambio de esquema que traiga el código (p. ej. la migración `solicitudes_busqueda_logo`).

La API queda en `http://localhost:3000` (puerto por defecto; cámbialo con `PORT`). Al arrancar, la consola imprime la URL del chat (`Chat en tiempo real: ws://localhost:3000/chat`) y, con la documentación activa, `Swagger UI: http://localhost:3000/api/docs`. Comprobación rápida:

```bash
curl http://localhost:3000/api/health      # en PowerShell usa curl.exe, o abre la URL en el navegador
```

| Script | Qué hace |
|---|---|
| `npm run dev` | Arranca con `node --watch` (se reinicia al guardar) |
| `npm start` | Arranca sin recarga (producción) |
| `npm run start:prod` | `prisma migrate deploy` y luego arranca la API (lo usa Render) |
| `npm run prisma:generate` | Genera el cliente de Prisma (`migrate dev` ya lo hace) |
| `npm run prisma:migrate` | `prisma migrate dev`: crea/aplica migraciones en desarrollo |
| `npm run prisma:deploy` | `prisma migrate deploy`: aplica las migraciones pendientes (sin crear ninguna) |
| `npm run prisma:seed` | Carga los datos de desarrollo (se puede repetir: es idempotente) |
| `npm run prisma:superadmin` | Crea el primer `SUPER_ADMIN` real con `SUPERADMIN_EMAIL` y `SUPERADMIN_PASSWORD` |
| `npm run prisma:migrar-logos` | Mueve a la tabla `archivos` los logos guardados en disco, para pasar de `STORAGE_DRIVER=local` a `bd` (conserva las claves; se puede repetir; no borra los archivos de disco) |
| `npm run lint` | ESLint con `--max-warnings 0` |
| `npm test` · `npm run test:cov` · `npm run test:watch` | Pruebas (ver [Pruebas](#pruebas)) |
| `npm run test:integration` | Suite opcional contra PostgreSQL real (**vacía** la base de `DATABASE_URL_TEST`) |
| `npm run postman:run` · `postman:test` · `postman:build` · `postman:fake` | Colección Postman: ejecutarla con Newman contra tu API, validarla sin base de datos, regenerarla y arrancar su servidor de prueba (ver [Probar con Postman](#probar-con-postman)) |
| `npm run chat:test` | Prueba de humo del chat en tiempo real (Socket.io) contra el servidor de prueba sin base de datos (ver [Chat en tiempo real](#chat-en-tiempo-real-socketio)) |

Para ver y editar los datos: `npx prisma studio` (abre un explorador de la base de datos en el navegador).

### Verificación rápida

Con `npm run dev` en marcha (los comandos están pensados para `bash`; en PowerShell usa `curl.exe`, o abre la URL en el navegador):

| Qué se comprueba | Cómo | Resultado esperado |
|---|---|---|
| El servidor inicia y responde | `curl http://localhost:3000/` | `200` con `{"success":true,"message":"API de Clinipet funcionando",...}` |
| Salud de la API (JSON, sin base de datos) | `curl http://localhost:3000/api/health` | `200` con `"status":"ok"` |
| Una ruta de un módulo (pública) | `curl http://localhost:3000/api/public/etiquetas` | `200` con el catálogo de etiquetas de búsqueda |
| Una ruta protegida exige sesión | `curl -i http://localhost:3000/api/productos` | `401 TOKEN_INVALIDO` (el personal la usa con el token de `POST /api/auth/login`) |
| Una ruta inexistente responde JSON | `curl -i http://localhost:3000/api/nope` | `404 RUTA_NO_ENCONTRADA` |
| Los cambios se recargan solos | Edita y guarda cualquier archivo de `src/` | La consola reinicia el servidor (`node --watch`) |
| CORS habilitado | `curl -i -H "Origin: http://localhost:5173" http://localhost:3000/api/health` | Cabecera `Access-Control-Allow-Origin: http://localhost:5173` |
| Estructura modular | Mira `src/modules/` | Un módulo por funcionalidad: `routes → controller → service → rules` y `schema` (Zod) |

**Diferencias con la guía de la sesión 3 (Node, Express y estructura modular):** el proyecto sigue esa estructura y la amplía.

- Los módulos se llaman en español (`productos`, no `products`) y las rutas de negocio cuelgan de `/api` (`/api/productos`). La conexión a la base está en `src/config/prisma.js` (en la guía, `database.js`) y el manejo de errores en `src/middlewares/errorHandler.js` (`error.middleware.js`).
- Se usa CommonJS (`require`) en lugar de módulos ES (`"type": "module"`): Prisma, Jest y las más de 8000 pruebas están hechos para CommonJS, y cambiarlo no aporta funcionalidad.
- `npm run dev` usa `node --watch` (incluido en Node 22) en lugar de Nodemon: hace lo mismo, reiniciar al guardar, sin una dependencia más.
- Ya hay conexión a la base de datos (Prisma y PostgreSQL), autenticación con JWT y CRUD completos, que la sesión daba por pendientes.

## Variables de entorno

Se definen en `backend/.env` (copia de `.env.example`) y se validan al arrancar con Zod (`src/config/env.js`): si falta una obligatoria o tiene un valor inválido, el proceso termina con un mensaje que indica cuál.

| Variable | Obligatoria | Por defecto | Descripción |
|---|---|---|---|
| `DATABASE_URL` | Sí | — | Cadena de conexión a PostgreSQL, p. ej. `postgresql://postgres:postgres@localhost:5432/vetsaas?schema=public` |
| `JWT_SECRET` | Sí | — | Secreto para firmar los JWT (HS256). Mínimo **16 caracteres**; usa un valor largo y aleatorio |
| `JWT_EXPIRES_IN` | No | `8h` | Vigencia del token (formato de `jsonwebtoken`: `8h`, `30m`, `1d`...). No hay refresh token |
| `CORS_ORIGIN` | No | `http://localhost:5173` | Origen(es) permitidos por CORS, separados por coma (`*` permite cualquiera). El de Vite es el frontend |
| `PORT` | No | `3000` | Puerto HTTP (1-65535) |
| `TELEMED_BASE_URL` | No | `https://meet.jit.si` | Base de los enlaces de videollamada de las citas virtuales (Jitsi público por defecto) |
| `DOCS_ENABLED` | No | `true` salvo en `production` | `true` o `false`. Activa `/api/docs` (Swagger UI) y `/api/docs.json`. Si no se define, la documentación está activa en `development` y `test` y apagada en `production`. Apagada, ambas rutas responden 404 |
| `DOCS_SERVER_URL` | No | `/api` | URL del servidor que anuncia el spec OpenAPI (`servers[0].url`): ruta relativa (`/api`) o absoluta (`http://localhost:3000/api`). Debe empezar por `/`, `http://` o `https://` |
| `NODE_ENV` | No | `development` | `development`, `production` o `test` |
| `CHAT_MAX_MENSAJES` | No | `20` | Mensajes al asistente permitidos por usuario en cada ventana (1-1000). Se comparte entre el socket y `POST /chatbot/mensajes` |
| `CHAT_VENTANA_MS` | No | `60000` | Duración de esa ventana en milisegundos (mínimo 1000) |
| `CHAT_MAX_SOCKETS_POR_USUARIO` | No | `5` | Conexiones de chat simultáneas por usuario, p. ej. pestañas abiertas (1-50) |
| `CHAT_ZONA_HORARIA` | No | `America/Lima` | Zona horaria IANA con la que el asistente escribe las fechas de las citas (una inválida detiene el arranque) |
| `STORAGE_DRIVER` | No | `local` | Dónde se guardan los logos subidos: `local` (carpeta `UPLOADS_DIR`), `bd` (tabla `archivos` de PostgreSQL; lo que usan Docker y Render) o `memoria` (solo pruebas). Para pasar de `local` a `bd` sin perder logos: `npm run prisma:migrar-logos` |
| `UPLOADS_DIR` | No | `backend/uploads` | Carpeta del driver `local` (ruta absoluta o relativa al directorio de trabajo; está en `.gitignore`) |
| `LOGIN_MAX_INTENTOS` | No | `5` | Intentos **fallidos** permitidos por clave (IP del cliente + correo) en cada ventana (1-100000). El registro admite el triple; el cambio de contraseña usa IP + id de usuario. Superado: 429 `DEMASIADOS_INTENTOS` con `Retry-After`. Los intentos correctos no cuentan |
| `LOGIN_VENTANA_MS` | No | `900000` | Duración de esa ventana en milisegundos (mínimo 1000; por defecto 15 minutos) |
| `TRUST_PROXY` | No | `false` | Valor de `app.set('trust proxy')`: de dónde sale la IP del cliente (`req.ip`). `false` (sin proxy: se ignora `X-Forwarded-For`), un número de saltos (`1` detrás del nginx de Docker o de Render), `true` (**no recomendable**: confía en la cabecera del cliente y permite falsear la IP) o una lista separada por comas de IP, CIDR o alias (`loopback`, `linklocal`, `uniquelocal`). Un valor inválido detiene el arranque |
| `LOG_LEVEL` | No | `info` | Nivel de los registros (pino): `fatal`, `error`, `warn`, `info`, `debug`, `trace` o `silent` |

Si ejecutas la colección Postman contra tu API real (`npm run postman:run`), sube `LOGIN_MAX_INTENTOS` (p. ej. `1000`) en `backend/.env`: la colección hace muchos logins fallidos a propósito desde la misma IP y chocaría con el límite.

Solo para la suite opcional con PostgreSQL real existe `DATABASE_URL_TEST` (se exporta en el shell, no se lee de `.env`; la base debe contener `test` en el nombre y **la suite la vacía**): ver [`tests/README.md`](tests/README.md).

> Los ejemplos de la documentación incluyen las credenciales del seed de **desarrollo**. No actives `DOCS_ENABLED=true` en un despliegue público sin revisarlos o cambiar las contraseñas.

## Usuarios de prueba (seed)

`npm run prisma:seed` crea (o actualiza) estas cuentas. **Todas usan la contraseña `Demo1234`.**

| Rol | Correo | Clínica |
|---|---|---|
| `SUPER_ADMIN` | `superadmin@vetsaas.test` | (global) |
| `EDITOR_CONTENIDO` | `editor@vetsaas.test` | (global) |
| `ADMIN_CLINICA` | `admin.patitas@vetsaas.test` | Veterinaria Patitas Felices (Lima) |
| `VETERINARIO` | `vet1.patitas@vetsaas.test` | Patitas Felices |
| `VETERINARIO` | `vet2.patitas@vetsaas.test` | Patitas Felices |
| `ADMIN_CLINICA` | `admin.wasi@vetsaas.test` | Clínica Veterinaria Wasi Mascotas (Cusco) |
| `VETERINARIO` | `vet1.wasi@vetsaas.test` | Wasi Mascotas |
| `VETERINARIO` | `vet2.wasi@vetsaas.test` | Wasi Mascotas |
| `CLIENTE` | `cliente@vetsaas.test` | (global) · dueña de la mascota Firulais |

Cada clínica tiene además su propio catálogo de servicios (6 y 7 servicios, con distintos iconos, duraciones, precios y etiquetas de especialidad), sus especialidades (Patitas: `DERMATOLOGIA`, `CIRUGIA`; Wasi: `ODONTOLOGIA`, `EMERGENCIAS`, `EXOTICOS`) y su plantilla de ficha (Patitas `CLASICA`, Wasi `EDITORIAL`).

> **Solo desarrollo.** Son datos y credenciales de prueba públicas en este repositorio: no ejecutes el seed ni uses estas cuentas en un entorno real.

## Documentación de la API (Swagger UI)

Con el servidor en marcha, abre **<http://localhost:3000/api/docs>**. Ahí están las 123 operaciones (92 rutas) agrupadas en 21 temas (Sistema, Autenticación, Clínicas, Veterinarios, Servicios, Catálogo público, Mascotas, Citas, Pacientes, Productos, Pedidos, Adopciones, Solicitudes de adopción, Favoritos, Disponibilidad, Recomendaciones, Historia clínica, Chatbot, Inicio, Reseñas, Plataforma), con el rol que exige cada una, ejemplos de petición y **un ejemplo de respuesta por cada código de error** posible. El documento crudo (OpenAPI 3.0.3, sin el envoltorio `{ success, data }`) está en <http://localhost:3000/api/docs.json>.

### Probar un endpoint protegido paso a paso

1. Despliega `POST /auth/login`, pulsa **Try it out**, elige uno de los ejemplos (hay uno por rol) y pulsa **Execute**.
2. Copia el valor de **`data.token`** de la respuesta.
3. Pulsa **Authorize** (arriba a la derecha), pega el token **SIN el prefijo `Bearer`** y confirma. Swagger UI lo envía en todos los endpoints con candado y lo recuerda al recargar la página.
4. Despliega cualquier endpoint, **Try it out**, rellena los datos y **Execute**.

El token dura 8 horas por defecto (`JWT_EXPIRES_IN`); al expirar hay que repetir el login. Usa el usuario adecuado para cada prueba: por ejemplo `admin.patitas@vetsaas.test` para crear servicios y `cliente@vetsaas.test` para reservar una cita.

### De dónde sacar los identificadores

| Dato | Cómo conseguirlo |
|---|---|
| Tu `id` y tu `clinicaId` | `GET /auth/me` (el `clinicaId` también está en `data.clinica.id`) |
| `servicioId` | `GET /servicios` (personal de la clínica) o `GET /public/clinicas/{clinicaId}/servicios` (público) |
| `clinicaId` que un CLIENTE indica al reservar | `GET /public/clinicas/{slug}` (por ejemplo `patitas-felices`) o `GET /public/clinicas/cercanas?lat=-12.1219&lng=-77.0297`; el personal también lo ve en `GET /auth/me` o `GET /clinicas/mia` |
| `veterinarioId` | `GET /public/clinicas/{clinicaId}/veterinarios` (público: id y nombre de los veterinarios activos) o, como `ADMIN_CLINICA`, `GET /veterinarios` (el equipo completo, activos e inactivos) |
| `mascotaId` | `GET /mascotas` como `CLIENTE` (por ejemplo `cliente@vetsaas.test`, que tiene a Firulais). El personal que programa una cita la obtiene con `GET /pacientes` o `GET /pacientes/buscar?email=...` |
| `citaId` de una solicitud | `GET /citas/solicitudes` (bandeja del veterinario o del administrador) |
| Claves de etiqueta (`etiquetas`, `etiqueta` de un servicio, especialidades) | `GET /public/etiquetas` (catálogo cerrado de 18) |
| `citaId` (también para la historia clínica) | `GET /citas` (rango de fechas; cada rol ve las suyas) |

No hace falta Prisma Studio para ningún identificador. Los UUID de los ejemplos del spec son **ilustrativos**: el seed genera UUID distintos en cada base de datos, así que hay que sustituirlos. Las fechas de los ejemplos pueden haber quedado en el pasado: una cita debe empezar dentro de más de 15 minutos y como máximo en 90 días.

## Probar con Postman

El repositorio incluye una **colección de Postman con tests automáticos** (713 requests en 25 carpetas) que recorre la API completa (las 123 operaciones) con los usuarios del seed. Está en `backend/postman/` y se genera con un script (no se edita a mano):

| Archivo | Para qué sirve |
|---|---|
| `postman/Clinipet.postman_collection.json` | La colección (esquema v2.1.0): 25 carpetas con sus requests, tests y guardias |
| `postman/Clinipet-Local.postman_environment.json` | El entorno **Clinipet - Local** (`baseUrl`, correos del seed y contraseña; no hay ningún id que rellenar) |
| `postman/generar-coleccion.js` | Genera los dos JSON anteriores (`npm run postman:build`) |
| `postman/servidor-prueba.js` y `postman/probar-con-fake.js` | Ejecutan la colección **sin PostgreSQL**, contra la API real sobre un Prisma falso, con el chat de Socket.io montado en el mismo servidor (`npm run postman:test`) |
| `postman/probar-chat.js` | Prueba del chat en tiempo real (Postman no automatiza Socket.io): `npm run chat:test`; `postman:test` la ejecuta antes de Newman |

### Requisitos

- La API en marcha (`npm run dev`, puerto 3000) y el seed cargado (`npm run prisma:seed`): ver [Instalación y ejecución](#instalación-y-ejecución).
- `DOCS_ENABLED` activo (por defecto lo está fuera de producción): el request `00.2` lee `/api/docs.json`.
- **`LOGIN_MAX_INTENTOS` alto** (p. ej. `1000`) en `backend/.env`: la colección hace muchos logins fallidos a propósito desde la misma IP y, con el valor por defecto (5 por IP y correo cada 15 minutos), recibiría 429 `DEMASIADOS_INTENTOS`. Reinicia la API tras cambiarlo.
- El seed cargado, las **migraciones aplicadas** (`npx prisma migrate deploy`, que añade las solicitudes, la búsqueda y el logo) y la **API en su versión actual**: si la tenías arrancada con una versión anterior reiníciala (`npm run dev` lo hace solo al guardar).
- La carpeta `17` sube archivos de `postman/fixtures/` (`logo.png`, `logo-2.jpg`, `logo.svg`, `no-es-imagen.png` y `logo-grande.png`, de 1 MiB + 1 byte, que está en `.gitignore`). Los genera `postman/lib/fixtures.js` (los crean `npm run postman:build` y `npm run postman:test`) y la colección los referencia con rutas relativas al *working directory*: ejecuta Newman desde `backend/` y, en el Runner de Postman, apunta el *working directory* de Postman a `backend/`.

### Pasos en Postman

1. **Importar:** `Import` y arrastra los dos archivos de `backend/postman/` (la colección **Clinipet API** y el entorno **Clinipet - Local**). Si ya tenías el entorno de una versión anterior, impórtalo de nuevo (ya no lleva `mascotaId`).
2. **Seleccionar el entorno** *Clinipet - Local* (menú de entornos, arriba a la derecha). Si cambiaste `PORT`, edita `baseUrl` (por defecto `http://localhost:3000/api`).
3. **Ejecutar:** clic derecho sobre la colección y **Run collection** (Runner). Deja **todos** los requests marcados, **en el orden de la colección** y con **1 iteración**, y pulsa *Run*. El primer request (`00.1`) inicializa la pasada: borra el estado anterior y calcula nombres únicos y fechas.

No hay que copiar ningún identificador: el **`mascotaId`** (la mascota *Firulais* del cliente del seed) lo obtiene sola la colección en `01.16` (`GET /mascotas` como cliente) y lo guarda como variable de la colección. Ya no hace falta abrir Prisma Studio ni editar el entorno.

### Qué esperar

- **Todo en verde.** Cada request comprueba el estado HTTP, el `error.code` (la API decide por código, no por el texto) y el formato estándar de la respuesta; además, todos comprueban que responden en menos de 3 s y sin errores 5xx.
- **Cada request declara su autenticación** (el token del rol que corresponde, o ninguna). La carpeta `01` guarda sola los tokens y los ids en variables de la colección; cada ejecución hace login de nuevo (el token dura 8 h).
- Un request se salta, con un aviso `SALTADO ...` en la consola de Postman, si lo ejecutas suelto sin sus datos previos (token, ids, `mascotaId`...): ejecuta siempre la colección completa desde `00.1`. Si `01.16` falla porque el cliente no tiene mascotas (¿seed sin cargar?), las carpetas que dependen de `mascotaId` aparecen *skipped*.
- **Se puede ejecutar varias veces seguidas** (idempotente): los nombres, el slug y el correo de la clínica creada llevan un identificador de pasada y las citas de cada minuto usan un bloque horario distinto. Si una pasada se aborta a mitad de `06b`, `12` o `13`, espera un minuto antes de repetirla.
- **Lo que deja en la base de datos de desarrollo:** un cliente `postman.<id>@vetsaas.test` por pasada; un servicio *Postman <id>* (inactivo, con citas); las citas de prueba en estado `COMPLETADA` o `CANCELADA` (ninguna bloquea el horario de nadie); un **veterinario `vet.<id>@postman.test` por pasada, INACTIVO** (creado por la carpeta `12`, que antes cancela su cita y al final lo desactiva: no aparece en el catálogo público ni puede iniciar sesión); **una historia clínica por pasada** en la cita `COMPLETADA` de la carpeta `13` (no hay `DELETE` de historias, así que el historial de Firulais crece con cada pasada: los asserts solo comprueban que la historia de la pasada está, nunca cuántas hay); y una **clínica de Arequipa por pasada, en estado `SUSPENDIDA`** con su administrador `admin.<id>@postman.test` (suspendida a propósito para que no aparezca en las búsquedas de clínicas cercanas ni en el catálogo público). La mascota que crea la carpeta `08` se elimina sola y la carpeta `10` restaura los colores originales de la marca de Patitas Felices. Las carpetas nuevas dejan lo siguiente: la `15` deja citas `CANCELADA` y `RECHAZADA` (ninguna bloquea el horario) y la mascota del cliente nuevo; la `16` restaura las especialidades originales de las dos clínicas y elimina el servicio con etiqueta que crea; la `17` borra el logo subido y restaura la plantilla original de Patitas Felices (si se aborta a mitad, la clínica puede quedar con un logo subido o con la plantilla `MOSAICO`: borra el logo con `DELETE /clinicas/mia/logo` y restaura la plantilla con `PUT /clinicas/mia/marca`). Si una pasada se aborta entre `10.6` y `10.14`, los colores de esa clínica quedan en `#112233` y `#AABBCC`: restáuralos con `PUT /clinicas/mia/marca` (o vuelve a ejecutar el seed). Si se aborta entre `12.6` y `12.38`, el veterinario de esa pasada puede quedar **activo** (y con una cita `PENDIENTE` si falló entre `12.32` y `12.34`): aparecería en el catálogo público; desactívalo con `PATCH /veterinarios/{id}/estado` como administrador de Patitas Felices (la cita se cancela con `PATCH /citas/{id}/estado`).

### Qué cubre cada carpeta

| Carpeta | Requests | Contenido |
|---|---|---|
| `00 Sistema` | 2 | `/health` (inicializa la pasada) y `/docs.json` (92 rutas, 123 operaciones) |
| `01 Autenticación` | 16 | Registro (éxito, duplicado, inválido, rol no permitido), login de los 7 usuarios que usa la colección, credenciales erróneas (mismo mensaje exista o no el correo), `/auth/me` y, al final, `GET /mascotas` del cliente (`01.16`), que guarda `mascotaId` |
| `02 Servicios (CRUD)` | 22 | Ciclo completo como administrador: crear, validaciones, filtros, `PUT`, activar/desactivar, `DELETE` y reserva con servicio inactivo |
| `03 Aislamiento entre clínicas` | 6 | El administrador de otra clínica recibe 404 al leer, modificar, desactivar o borrar |
| `04 Autorización por rol` | 10 | Token ausente, mal formado o alterado (401) y roles sin permiso (403) |
| `05 Catálogo público` | 4 | Servicios públicos de cada clínica, clínica inexistente y UUID inválido |
| `06a Citas: validaciones` | 16 | Reglas que fallan antes de llegar a la mascota (bastan identificadores ficticios) |
| `06b Citas: flujo completo` | 33 | Reservas reales con Firulais (el cliente envía solicitudes `PENDIENTE`; la veterinaria las confirma), solapes, máquina de estados, videollamada y listados por rol |
| `07 Errores globales` | 2 | Ruta inexistente y JSON roto |
| `08 Mascotas` | 22 | CRUD del cliente (crear, listar, obtener, `PUT`, `DELETE`), validaciones (fecha futura, `usuarioId` en el cuerpo), **aislamiento entre dueños** (404), lectura por el personal solo si la mascota tiene citas en su clínica (200 en Patitas, 404 en Wasi, 403 el superadministrador) y `DELETE` de Firulais bloqueado por sus citas (409) |
| `09 Clínicas públicas` | 14 | Sin autenticación: clínica por slug, búsqueda de cercanas (Lima, Cusco, radio por defecto, filtro por icono, parámetros inválidos) y veterinarios de una clínica |
| `10 Mi clínica y marca` | 15 | `GET /clinicas/mia` por rol, cambio parcial de la marca, validaciones (color, logo, cuerpo vacío, `clinicaId` ajeno) y **restauración de los colores originales** |
| `11 Super admin` | 23 | Listar, crear una clínica con su administrador (201, `SLUG_DUPLICADO`, `SLUG_RESERVADO`, `EMAIL_DUPLICADO`), login del administrador nuevo, **suspender** la clínica y comprobar sus efectos (catálogo público 404, fuera de las cercanas, login y token 403) |
| `12 Veterinarios (equipo)` | 43 | El administrador de Patitas Felices lista, **da de alta** (201, correo repetido 409, cuerpo con `rol` o `clinicaId` 400), consulta, edita (`PUT`) y **desactiva** a un veterinario; **aislamiento** (el administrador de Wasi recibe 404; también un id de administrador o de cliente); veterinaria, cliente y sin token no entran. El veterinario nuevo inicia sesión y **cambia su contraseña** (`PATCH /auth/password`: actual incorrecta, igual o corta 400; luego la antigua 401 y la nueva 200). El cliente le reserva una cita, desactivarlo con ella pendiente da 409 `VETERINARIO_CON_CITAS_PENDIENTES`, se cancela la cita y la baja funciona; se comprueban sus efectos (login 403, token 401, fuera del catálogo público, no se puede reservar con él) y **queda inactivo** |
| `13 Historia clínica` | 38 | El cliente reserva una cita **presencial** con la veterinaria 1; con la cita `PENDIENTE` o `CONFIRMADA` la historia da 422 `HISTORIA_NO_PERMITIDA`; la veterinaria la pasa a `EN_CURSO` y registra la historia (201; repetirla 409; otra veterinaria, administrador, cliente y superadministrador 403; cuerpo inválido 400); el cliente aún no la ve (404 `HISTORIA_NO_ENCONTRADA`); `PUT` (reemplazo); se **completa** la cita y el cliente, el administrador y la veterinaria la ven (otra veterinaria y otra clínica 404, superadministrador 403); **historial de Firulais** por rol; y una cita `CANCELADA` no admite historia |
| `14 Chatbot` | 6 | El cliente de la pasada pide la bienvenida (200, intención `bienvenida`), pregunta por los servicios (200, intención `servicios_clinica`, incluye «Consulta general»), hace una consulta médica (200, intención `consejo_medico` con descargo), envía un mensaje vacío (400 `VALIDATION_ERROR`), escribe en una clínica inexistente (404 `CLINICA_NO_ENCONTRADA`) y pide la bienvenida sin token (401 `TOKEN_INVALIDO`). Usa **a ese cliente y no al del seed**: tiene su propio cupo de mensajes (20 por minuto por usuario, compartido con el socket) y consume 3 por pasada, así que ni `--repetir` ni `chat:test` lo agotan |
| `15 Solicitudes y pacientes` | 41 | Solicitudes de reserva de dos clientes sobre huecos solapados (la repetida de la misma mascota: 409 `SOLICITUD_DUPLICADA`); bandeja y resumen por rol (la veterinaria solo ve las suyas, el administrador las de su clínica, otra clínica no ve ninguna, cliente y superadministrador 403); marcar como leída (solo la veterinaria asignada, idempotente); rechazar sin motivo (400); **aceptar revalida el horario** (la segunda solapada: 409 `HORARIO_NO_DISPONIBLE`) y rechazar con motivo, que el cliente ve; pacientes (listar, filtrar, buscar por correo exacto, 404/400/403); y **citas programadas por el personal** (201 `CONFIRMADA`, 403 al asignarla a otro veterinario, 409 sobre un hueco ocupado) que el cliente ve |
| `16 Búsqueda por necesidad y especialidades` | 37 | Catálogo de etiquetas; leer y definir las especialidades de cada clínica (veterinaria y cliente 403, sin token 401, más de 5, repetidas o inexistentes 400, aislamiento entre clínicas); búsqueda por texto natural, por chip, con ubicación y con chip más texto; parámetros inválidos (400); texto sin necesidad reconocible (200 vacío con `sinInterpretacion`); servicios con etiqueta; y **restauración de las especialidades originales** |
| `17 Logo y plantilla` | 37 | Subir un PNG y reemplazarlo por un JPEG; descargar el binario sin token con sus cabeceras de seguridad; rechazos (más de 1 MiB: 413; SVG y texto renombrado: 415; sin archivo o campo distinto: 400); roles (veterinaria, cliente y sin token); aislamiento entre clínicas; borrado idempotente; `logoUrl` y logo subido excluyentes; y elegir la plantilla de la ficha (`MOSAICO`, valor inexistente 400) con su restauración |
| `18 Tienda: productos y pedidos` | 77 | Inventario del administrador (crear, filtros, parcial, imagen, eliminar), tienda pública, pedido del cliente (total del servidor, tope, multiclínica), bandeja del personal, confirmar con descuento de stock, rechazar, cancelar con devolución y aislamiento entre clínicas |
| `19 Adopción: mascotas, fotos y solicitudes` | 84 | Publicar y editar mascotas, subir, ordenar y borrar fotos (tope 4), catálogo público con filtros y paginación, solicitud del cliente (duplicada y tope), bandeja, aprobar (crea la mascota del adoptante) y rechazar con motivo |
| `21 Horarios de veterinarios` | 28 | Sin horario la disponibilidad pública no restringe; guardar semana tipo y fechas especiales (año 2099), leerlas como administrador y como la propia veterinaria, la disponibilidad pública de un domingo, de un día libre y de una fecha con bloques propios; solapes, más de dos bloques, fecha pasada, campo `clinicaId` y fecha inexistente (400); una compañera (403 `HORARIO_AJENO`), otra clínica (404) y el cliente (403); y el cliente que pide una cita fuera de horario (422 `FUERA_DE_HORARIO`). Empieza y termina sin horario |
| `22 Recomendaciones por especie` | 30 | Dos veterinarias escriben una cada una; HTML, `autorId` y especie desconocida (400); listado del personal con `esMia` / `puedeModificar` y filtros; vista pública sin token (solo activas, sin autor, filtro por especie, límite 51 → 400); ocultar, editar como administrador, 403 `RECOMENDACION_AJENA` entre compañeras, 404 de otra clínica, cliente 403; y borra lo que crea |
| `20 Favoritos y vencidos` | 22 | Listar, marcar y quitar favoritas (idempotente, solo cliente), contadores `vencidos` y `vencidas` del resumen y cierre sin respuesta |

Los nombres siguen el patrón `NN.MM Descripción (rol) → STATUS` (por ejemplo `06b.12 Reservar solapando con la cita A ya confirmada (adminPatitas) → 409`), de modo que el Runner muestra a simple vista qué rol ejecuta cada caso y qué respuesta se espera.

### Trazabilidad con los requisitos de pruebas

| Categoría | Requests de la colección |
|---|---|
| **Éxito** (flujos correctos) | `01.7` a `01.13` (login de cada rol), `01.16` (mascotas del cliente), `02.3` (crear servicio), `06b.3` (reservar cita), `08.1` (crear mascota), `09.5` (clínicas cercanas), `10.6` (cambiar la marca), `11.7` (crear clínica con su administrador), `12.6` (alta de un veterinario), `12.20` (editarlo), `12.28` (cambiar la contraseña), `12.35` (desactivarlo), `13.12` (registrar la historia), `13.22` (el cliente ve el diagnóstico), `13.30` (historial de Firulais), `14.1` a `14.3` (el asistente responde), `15.1` (solicitud), `15.21` (aceptar), `15.24` (rechazar con motivo), `15.35` (cita del personal), `16.4` (especialidades), `16.9` (búsqueda por texto), `17.4` (subir el logo) y `17.32` (cambiar la plantilla) |
| **Validación** (datos inválidos, 400) | `01.3`, `02.6` a `02.8`, `06a.3` a `06a.5`, `08.2` a `08.4`, `09.4`, `09.9` a `09.11`, `10.9` a `10.12`, `11.11`, `12.9`, `12.10`, `12.16`, `12.22`, `12.24` a `12.26` (veterinarios y contraseña), `13.10` y `13.11` (historia), `14.4` (mensaje vacío), `15.12`, `15.18` y `15.29` (solicitudes y pacientes), `16.14` a `16.18` y `16.22` a `16.26` (búsqueda y especialidades), `17.13`, `17.14`, `17.31` y `17.36` (logo y plantilla) |
| **No autorizado** (401, 403 y aislamiento entre clínicas y entre dueños) | carpetas `04` (token y rol) y `03` (otra clínica); `08.5`, `08.11` a `08.13`, `08.18` y `08.19` (mascotas); `10.3`, `10.4` y `10.13` (`/clinicas/mia`); `11.4` a `11.6` (solo el superadministrador); `12.2` a `12.5`, `12.7`, `12.13` a `12.19` y `12.27` (equipo: otra clínica, otro rol, sin token); `13.6` a `13.9`, `13.25` a `13.29` y `13.34` a `13.36` (historia: solo el veterinario asignado escribe; otra clínica, otro dueño y el superadministrador no leen); `14.6` (el chatbot exige token); `15.10`, `15.11`, `15.13` a `15.15`, `15.19`, `15.20`, `15.30`, `15.33` y `15.34` (bandeja, leída, aceptar y pacientes: rol y otra clínica); `16.19` a `16.21` (especialidades); `17.15` a `17.17`, `17.21` y `17.22` (logo) |
| **Reglas de negocio** | `02.17` (servicio inactivo), `06b.4` (la misma mascota ya tiene una solicitud en ese hueco: 409 `SOLICITUD_DUPLICADA`), `06b.12` (solape con una cita confirmada: 409), `06b.18` (una cita cancelada libera el horario), `06b.11` a `06b.24` (aceptar la solicitud, transiciones de estado y videollamada), `06b.31` (servicio con citas), `08.20` (mascota con citas: 409), `09.7` y `09.8` (filtro por icono), `11.8` a `11.10` (slug y correo únicos, slug reservado), `11.16` a `11.21` (efectos de suspender una clínica), `12.8` y `12.21` (correo único), `12.33` (no se desactiva con citas pendientes: 409), `12.36` (repetir el estado), `12.39` a `12.42` (efectos de la baja), `13.2` y `13.4` (la historia solo con la cita `EN_CURSO` o `COMPLETADA`), `13.13` (una historia por cita), `13.14` y `13.15` (el cliente solo ve la historia con la cita `COMPLETADA`), `13.38` (una cita cancelada no admite historia), `14.3` (una consulta médica solo recibe el descargo, nunca un diagnóstico), `14.5` (clínica inexistente), `15.4` (solicitud duplicada), `15.22` y `15.37` (solicitud o cita sobre un hueco confirmado: 409), `15.23` (aceptar revalida el horario), `15.26` (rechazar dos veces: 422), `17.10` a `17.12` (límite y tipo del archivo) y `17.23` (`logoUrl` y logo subido son excluyentes) |

### Newman (línea de comandos)

```bash
# Contra tu API real (puerto 3000, con el seed cargado); no hay que pasar ningún id
npm run postman:run

# Otra URL (por ejemplo, otro puerto)
npm run postman:run -- --env-var baseUrl=http://localhost:3001/api

# Informe HTML con un reporter externo (opcional; no es dependencia del proyecto)
npx -p newman -p newman-reporter-htmlextra newman run postman/Clinipet.postman_collection.json -e postman/Clinipet-Local.postman_environment.json -r htmlextra
```

### Validación sin base de datos (`npm run postman:test`)

Ejecuta la colección con Newman contra un servidor que usa **la API real sobre el Prisma falso en memoria** de las pruebas. Escucha en el puerto **3100** (nunca en el 3000), así que no interfiere con tu API de desarrollo ni toca tu base de datos. Hace **una pasada completa** que debe terminar con 0 fallos, con los 713 requests ejecutados y ninguno saltado. Ese servidor reutiliza el entorno de `tests/setup/env.js`: límite de intentos fallidos muy alto (`LOGIN_MAX_INTENTOS=100000`) y logos en memoria (`STORAGE_DRIVER=memoria`). Antes de Newman ejecuta `postman/probar-chat.js` (el chat por Socket.io, 5 mensajes del cupo del cliente del seed) sobre el mismo servidor; si el chat falla, el resultado global también es de fallo.

Opciones: `npm run postman:test -- --repetir=3` repite la pasada sobre el mismo servidor (comprueba la idempotencia: la segunda pasada convive con las mascotas, las clínicas suspendidas y las citas que dejó la primera), `--pausa=65` espera entre pasadas `--puerto=3200` cambia el puerto. La repetición también prueba las carpetas `12` y `13`: cada pasada da de alta **otro** veterinario (correo con el identificador de la pasada), así que el de la pasada anterior —inactivo— no estorba, y la cita de la historia queda `COMPLETADA`, con lo que no bloquea el horario de la veterinaria 1. `npm run postman:fake` arranca solo el servidor de prueba (imprime su URL): sirve para probar la colección desde la interfaz de Postman sin PostgreSQL (en el entorno, `baseUrl = http://localhost:3100/api`; no hay que rellenar nada más).

Para cambiar la colección se edita `postman/generar-coleccion.js` (nunca el JSON) y se regeneran los archivos con `npm run postman:build`. La prueba `tests/unit/postman.coleccion.test.js` (parte de `npm test`) falla si el JSON versionado no coincide con el generador, si alguna de las 123 operaciones de la API se queda sin request o si los usuarios del entorno dejan de coincidir con el seed.

### Límites

- **`iniciar-virtual` solo se prueba en sus errores** (422 `FUERA_DE_VENTANA` y `NO_ES_VIRTUAL`, 403 `NO_ES_VETERINARIO_ASIGNADO` y `ROL_NO_PERMITIDO`). El caso de éxito exige que la cita empiece en menos de 15 minutos y la API solo deja reservar con más de 15 minutos de antelación, así que no es reproducible sin esperar; lo cubre la suite de Jest con el reloj congelado.
- **Socket.io no está en la colección**: Postman no automatiza ese protocolo, así que el canal en tiempo real se prueba con `npm run chat:test` (la carpeta `14` cubre solo el respaldo REST del asistente). El cupo de 20 mensajes por minuto lo comparten REST y socket, por eso cada uno usa un usuario distinto.
- La colección es **secuencial**: no prueba concurrencia (el candado de PostgreSQL contra dobles reservas y contra dos aceptaciones simultáneas de solicitudes solapadas se verifica en `npm run test:integration`).
- La carpeta `15` no prueba la **solicitud vencida** (422 `SOLICITUD_VENCIDA`): exigiría que la hora de la cita pasara; la cubre Jest con el reloj congelado. Las carpetas `15` a `17` dependen de `06b` (la mascota y el servicio de la pasada) y de `01` (los tokens).
- Los asserts son tolerantes a que la base de datos acumule datos de otras ejecuciones: comprueban que un id **está o no está** en un listado, nunca el orden alfabético ni el número exacto de elementos (salvo `meta.total` frente a `data.length`).
- `08.16` a `08.18` y `08.20` dependen de que `06b` haya creado citas de Firulais en Patitas Felices (por eso la carpeta `08` va después). Las carpetas `12` y `13` también dependen de `06b` (`mascotaId`, `citaAId` y `citaBId`) y reservan con "Consulta general", porque el servicio de la pasada ya quedó inactivo.
- **La historia clínica se escribe con una cita presencial**: `iniciar-virtual` solo funciona desde 15 minutos antes de la cita y no es reproducible aquí, mientras que `PATCH estado` de `CONFIRMADA` a `EN_CURSO` (solo el veterinario asignado) no exige ventana. Tampoco se prueba la **ventana de edición de 72 horas** (`422 HISTORIA_NO_EDITABLE`): exigiría esperar tres días; la cubre la suite de Jest con el reloj congelado.
- Los veterinarios de la carpeta `12` **no se pueden borrar** (no hay `DELETE /veterinarios`: la baja es lógica): se dejan inactivos, igual que las clínicas de la carpeta `11` se dejan suspendidas.
- Las clínicas que crea la carpeta `11` **no se pueden borrar** (no hay `DELETE /clinicas`): se dejan suspendidas.
- La colección usa las **cuentas y la contraseña públicas del seed de desarrollo**: no la apuntes a un entorno real.

### Capturas sugeridas para la sustentación

1. El **Runner** con el resumen final en verde.
2. El detalle de **`06b.12`** (409 por solape con una cita ya confirmada) con la pestaña *Test Results*.
3. **`03.1`** (el administrador de otra clínica recibe 404: aislamiento entre clínicas) y **`08.11`** (otro dueño recibe 404 sobre una mascota ajena).
4. **`04.5`** (cliente sin permiso: 403).
5. **`09.5`** (clínicas cercanas con su distancia) y **`11.17`**/**`11.18`** (la clínica suspendida desaparece del catálogo y de las cercanas).
6. **`12.33`** (409: un veterinario con una cita pendiente no se puede desactivar), **`12.28`** (cambio de contraseña) y **`13.14`** (el cliente no ve la historia mientras la cita está en curso; sí con la cita completada en **`13.22`**).
7. La pestaña **Variables** de la colección con los tokens e ids guardados (incluido `mascotaId`).
8. La salida de `npm run postman:test` en la terminal.

### Alternativa: importar el spec OpenAPI

Si prefieres una colección mínima, sin escenarios, Postman puede generarla desde el spec: `Import`, pestaña **Link**, pega `http://localhost:3000/api/docs.json`, `Continue` e `Import`; en las opciones de importación organiza las carpetas por **Tags** (una carpeta por tema). Después:

1. **Variable `baseUrl`:** el spec anuncia el servidor como la ruta relativa `/api`, que Postman no puede usar. En la colección → **Variables**, define `baseUrl = http://localhost:3000/api` (las peticiones usan `{{baseUrl}}`). Alternativa: arranca la API con `DOCS_SERVER_URL=http://localhost:3000/api` antes de importar y el spec ya traerá la URL absoluta.
2. **Autenticación:** en la colección → pestaña **Authorization** → tipo **Bearer Token** → valor `{{token}}`. Las peticiones heredan la autenticación de la colección.
3. **Guardar el token automáticamente:** en la petición `POST /auth/login` → pestaña **Scripts** → *Post-response* (en versiones anteriores de Postman, pestaña **Tests**) y pega:

   ```js
   if (pm.response.code === 200) {
     pm.collectionVariables.set('token', pm.response.json().data.token);
   }
   ```

   Ejecuta el login con el usuario que necesites (cuerpo `{"email": "admin.patitas@vetsaas.test", "password": "Demo1234"}`); desde ese momento el resto de peticiones usan ese token. Para cambiar de rol, repite el login con otro usuario.

## Endpoints implementados

Prefijo común: `/api`. Las rutas con `:id` (y `:clinicaId`) esperan un UUID; `:slug` es el identificador legible de una clínica (`patitas-felices`). Todas las respuestas son JSON con el formato `{ "success": true, "data": ..., "message": "...", "meta": ... }` (`meta` solo en algunos listados: citas, solicitudes, clínicas, veterinarios, historial clínico y búsquedas públicas; el borrado devuelve 204 sin cuerpo; el logo se devuelve como imagen) o, si hay error, `{ "success": false, "message": "...", "error": { "code": "...", "details": ... } }`: decide siempre por `error.code`.

La API tiene **123 operaciones en 92 rutas**: **28 públicas**, **95 protegidas** (de ellas **90 restringidas a uno o varios roles** y 5 abiertas a cualquier usuario autenticado). La lista sale del spec OpenAPI (`src/docs/openapi`), que las pruebas de paridad mantienen sincronizado con las rutas reales de Express.

| # | Método y ruta | Quién puede | Qué hace |
|---|---|---|---|
| 1 | `GET /health` | Público | Comprobación de vida (no consulta la base de datos) |
| 2 | `POST /auth/register` | Público | Registra un **CLIENTE** y devuelve token y perfil. Límite de intentos fallidos (el triple que el login) |
| 3 | `POST /auth/login` | Público | Inicia sesión; devuelve token y perfil. Límite de intentos fallidos por IP y correo: 429 `DEMASIADOS_INTENTOS` |
| 4 | `GET /auth/me` | Los 4 roles | Perfil del usuario del token (rol y clínica leídos de la BD) |
| 5 | `PATCH /auth/password` | Los 4 roles | Cambia la contraseña del usuario del token (`passwordActual`, `passwordNueva` de 8 a 72 caracteres). Una actual incorrecta o una nueva igual a la actual dan **400** `VALIDATION_ERROR` con `details` por campo (a propósito no es 401: el frontend cierra la sesión ante un 401). Los JWT ya emitidos siguen siendo válidos hasta que expiran |
| 6 | `GET /clinicas/mia` | `ADMIN_CLINICA`, `VETERINARIO` | La clínica del usuario (la clínica sale del token; no lleva id en la URL), con `plantilla`, `logoArchivoUrl` y `especialidades` |
| 7 | `PUT /clinicas/mia/marca` | `ADMIN_CLINICA` | Cambia la marca blanca (nombre, dirección, teléfono, `logoUrl`, `colorPrimario`, `colorSecundario`, `plantilla`). Es **parcial**: solo cambia lo enviado y `null` borra teléfono y logo; un `logoUrl` no nulo borra el logo subido (son excluyentes); un cuerpo vacío o con `clinicaId` da 400 |
| 8 | `POST /clinicas/mia/logo` | `ADMIN_CLINICA` | Sube o reemplaza el logo (`multipart/form-data`, un solo campo `logo`; PNG, JPEG o WebP de hasta 1 MiB, validado por los primeros bytes). 400 `ARCHIVO_REQUERIDO`, 413 `ARCHIVO_DEMASIADO_GRANDE`, 415 `TIPO_ARCHIVO_NO_PERMITIDO` |
| 9 | `DELETE /clinicas/mia/logo` | `ADMIN_CLINICA` | Quita el logo subido (idempotente) |
| 10 | `PUT /clinicas/mia/especialidades` | `ADMIN_CLINICA` | **Reemplaza** las especialidades de la clínica (`etiquetas`: hasta 5 claves del catálogo, sin repetidas) |
| 11 | `GET /clinicas` | `SUPER_ADMIN` | Todas las clínicas (`?estado=ACTIVA\|SUSPENDIDA`), con `meta.total`. Sin paginación |
| 12 | `POST /clinicas` | `SUPER_ADMIN` | Crea una clínica **y su administrador inicial** en una transacción (slug opcional: se genera del nombre; 409 `SLUG_DUPLICADO` / `EMAIL_DUPLICADO`, 422 `SLUG_RESERVADO`) |
| 13 | `PATCH /clinicas/:id/estado` | `SUPER_ADMIN` | Suspende o reactiva una clínica (su personal recibe 403 `CLINICA_SUSPENDIDA` y deja de verse en el catálogo público) |
| 14 | `GET /veterinarios` | `ADMIN_CLINICA` | El equipo de veterinarios de su clínica (activos e inactivos, por nombre), con `meta.total`. Sin paginación |
| 15 | `POST /veterinarios` | `ADMIN_CLINICA` | Da de alta un veterinario (`nombre`, `email`, `password`, `telefono?`): el rol (`VETERINARIO`) y la clínica salen del token, nunca del cuerpo (un `rol` o `clinicaId` da 400); 409 `EMAIL_DUPLICADO` |
| 16 | `GET /veterinarios/:id` | `ADMIN_CLINICA` | Un veterinario de su clínica (sin `password`). Un id de otra clínica, de un administrador o de un cliente: 404 `VETERINARIO_NO_ENCONTRADO` |
| 17 | `PUT /veterinarios/:id` | `ADMIN_CLINICA` | Reemplaza `nombre`, `email` y `telefono` (omitido: `null`); la `password` es opcional: si viene restablece la contraseña, si se omite no cambia |
| 18 | `PATCH /veterinarios/:id/estado` | `ADMIN_CLINICA` | Desactiva (baja lógica) o reactiva a un veterinario; repetir el mismo estado es un 200. Con citas `PENDIENTE`, `CONFIRMADA` o `EN_CURSO` no se puede desactivar: 409 `VETERINARIO_CON_CITAS_PENDIENTES` (`details.citasPendientes`) |
| 19 | `GET /servicios/iconos` | Los 4 roles | Lista blanca de iconos válidos para un servicio |
| 20 | `GET /servicios` | `ADMIN_CLINICA`, `VETERINARIO` | Servicios de la clínica del usuario (`?activo=true\|false`) |
| 21 | `POST /servicios` | `ADMIN_CLINICA` | Crea un servicio (la clínica sale del token, nunca del cuerpo); admite una `etiqueta` opcional del catálogo |
| 22 | `GET /servicios/:id` | `ADMIN_CLINICA`, `VETERINARIO` | Un servicio de la clínica (404 si es de otra) |
| 23 | `PUT /servicios/:id` | `ADMIN_CLINICA` | **Reemplaza** un servicio: los opcionales omitidos quedan en `null` (envía siempre la `etiqueta` si quieres conservarla) |
| 24 | `DELETE /servicios/:id` | `ADMIN_CLINICA` | Elimina un servicio sin citas (204); con citas: 409 `SERVICIO_CON_CITAS` |
| 25 | `PATCH /servicios/:id/estado` | `ADMIN_CLINICA` | Activa o desactiva un servicio (desactivar no cancela citas: solo impide reservas nuevas) |
| 26 | `GET /public/clinicas/cercanas` | Público | Clínicas **activas** dentro de un radio, de la más cercana a la más lejana, con `distanciaKm`. Query: `lat` y `lng` (obligatorios), `radioKm` (1 a 50, por defecto 10) e `icono` (opcional). Máximo 50 resultados; `meta`: `total`, `radioKm`, `limite` |
| 27 | `GET /public/clinicas/buscar` | Público | **Búsqueda por necesidad**: texto libre `q` y/o `etiquetas` (chips, máx. 5), con `lat`/`lng`/`radioKm` opcionales. Determinista (diccionario de sinónimos, sin IA): cada resultado trae `coincidencias` y `relevancia`. Sin necesidad reconocible: 200 con `data: []` y `meta.sinInterpretacion: true`. Máximo 50 clínicas |
| 28 | `GET /public/etiquetas` | Público | Catálogo cerrado de 18 etiquetas (`clave`, `nombre`, `icono`): chips del buscador, especialidades y etiqueta de un servicio |
| 29 | `GET /public/clinicas/:slug` | Público | Datos públicos de una clínica activa (id, nombre, slug, dirección, teléfono, logo, colores, `plantilla` y `especialidades`); suspendida o inexistente: 404 |
| 30 | `GET /public/clinicas/:clinicaId/servicios` | Público | Servicios activos de una clínica activa (para reservar), con su `etiqueta` |
| 31 | `GET /public/clinicas/:clinicaId/logo` | Público | **Imagen** (PNG, JPEG o WebP) del logo subido, con cabeceras de seguridad y caché de un año (`?v=` solo invalida la caché). Sin logo subido o clínica no activa: 404 `LOGO_NO_ENCONTRADO` |
| 32 | `GET /public/clinicas/:clinicaId/veterinarios` | Público | Veterinarios activos de una clínica activa (`id` y `nombre`), para elegir con quién reservar |
| 33 | `GET /mascotas` | `CLIENTE` | Las mascotas del cliente del token (por nombre) |
| 34 | `POST /mascotas` | `CLIENTE` | Crea una mascota (`nombre`, `especie`, `raza?`, `fechaNacimiento?` como `YYYY-MM-DD` no futura); el dueño sale del token |
| 35 | `GET /mascotas/:id` | `CLIENTE`, `ADMIN_CLINICA`, `VETERINARIO` | El cliente ve **las suyas**; el personal, solo una mascota que tenga **alguna cita en su clínica**. En cualquier otro caso: 404 (no se revela que existe) |
| 36 | `PUT /mascotas/:id` | `CLIENTE` | Reemplaza una mascota propia (los opcionales omitidos quedan en `null`) |
| 37 | `DELETE /mascotas/:id` | `CLIENTE` | Elimina una mascota propia sin citas (204); con citas: 409 `MASCOTA_CON_CITAS` |
| 38 | `POST /citas` | `CLIENTE`, `ADMIN_CLINICA`, `VETERINARIO` | El **cliente** envía una **solicitud** (`PENDIENTE`, origen `CLIENTE`, no ocupa el horario). El **personal** programa una cita para un paciente (`CONFIRMADA`, origen `CLINICA`, sí ocupa el horario; el veterinario solo para sí mismo). Valida clínica, servicio, veterinario, mascota, fecha (más de 15 min y máx. 90 días) y solapes |
| 39 | `GET /citas` | Los 4 roles (cada uno ve las suyas) | Lista citas de un rango de fechas con `meta` (`?desde&hasta&estado&veterinarioId&clinicaId`); incluye `origen`, `leidaEn`, `respondidaEn` y `motivoRechazo` |
| 40 | `GET /citas/solicitudes` | `ADMIN_CLINICA`, `VETERINARIO` | Bandeja de solicitudes `PENDIENTE` (el veterinario ve las suyas; el administrador, las de la clínica, con `?veterinarioId`), por fecha ascendente, máx. 200. Cada una trae `leida`, `enConflicto`, `vencida` (omitidas salvo `?incluirVencidas=true`) y el cliente con el correo **enmascarado** |
| 41 | `GET /citas/solicitudes/resumen` | `ADMIN_CLINICA`, `VETERINARIO` | Contadores de la insignia de «Solicitudes»: `pendientes` y `noLeidas` |
| 42 | `GET /citas/:id` | Los 4 roles (con alcance) | Una cita con servicio, veterinario, mascota y clínica |
| 43 | `PATCH /citas/:id/estado` | `CLIENTE`, `ADMIN_CLINICA`, `VETERINARIO` | Cambia el estado según el mapa de transiciones: aceptar (`CONFIRMADA`, revalida el horario), rechazar (`RECHAZADA`, con `motivoRechazo` de 5 a 500 caracteres), cancelar, iniciar, completar, no asistió (ver [Reglas de negocio](#reglas-de-negocio)) |
| 44 | `PATCH /citas/:id/leida` | `VETERINARIO` | El veterinario asignado marca una solicitud como leída (idempotente) |
| 45 | `POST /citas/:id/iniciar-virtual` | `VETERINARIO` | Inicia la videollamada de una cita VIRTUAL: pasa a `EN_CURSO` y devuelve `linkReunion` |
| 46 | `GET /pacientes` | `ADMIN_CLINICA`, `VETERINARIO` | Clientes con al menos una cita en la clínica (de toda la clínica), por nombre, máx. 100; `?q` filtra por nombre. Solo nombre, correo **enmascarado** y mascotas: nunca teléfono |
| 47 | `GET /pacientes/buscar` | `ADMIN_CLINICA`, `VETERINARIO` | Busca un cliente activo por su **correo exacto** (`?email`); devuelve nombre y mascotas o 404 `PACIENTE_NO_ENCONTRADO` |
| 48 | `GET /productos` | `ADMIN_CLINICA`, `VETERINARIO` | Listar los productos de mi clínica. |
| 49 | `POST /productos` | `ADMIN_CLINICA` | Crear un producto. |
| 50 | `GET /productos/:id` | `ADMIN_CLINICA`, `VETERINARIO` | Obtener un producto de la clínica. |
| 51 | `PUT /productos/:id` | `ADMIN_CLINICA` | Reemplazar un producto. |
| 52 | `PATCH /productos/:id` | `ADMIN_CLINICA` | Modificar un producto (cambio parcial). |
| 53 | `DELETE /productos/:id` | `ADMIN_CLINICA` | Eliminar un producto. |
| 54 | `POST /productos/:id/imagen` | `ADMIN_CLINICA` | Subir la imagen de un producto. |
| 55 | `DELETE /productos/:id/imagen` | `ADMIN_CLINICA` | Quitar la imagen de un producto. |
| 56 | `GET /public/clinicas/:clinicaId/productos` | Público | Listar la tienda de una clínica. |
| 57 | `GET /public/clinicas/:clinicaId/productos/:id/imagen` | Público | Descargar la imagen de un producto. |
| 58 | `POST /pedidos` | `CLIENTE` | Hacer un pedido en la tienda. |
| 59 | `GET /pedidos` | `CLIENTE`, `ADMIN_CLINICA`, `VETERINARIO` | Listar pedidos. |
| 60 | `GET /pedidos/resumen` | `ADMIN_CLINICA` | Contadores de pedidos pendientes. |
| 61 | `GET /pedidos/:id` | `CLIENTE`, `ADMIN_CLINICA`, `VETERINARIO` | Obtener un pedido. |
| 62 | `PATCH /pedidos/:id/leido` | `ADMIN_CLINICA` | Marcar un pedido como leído. |
| 63 | `PATCH /pedidos/:id/estado` | `CLIENTE`, `ADMIN_CLINICA` | Cambiar el estado de un pedido. |
| 64 | `GET /adopciones` | `ADMIN_CLINICA`, `VETERINARIO` | Listar las mascotas en adopción de mi clínica. |
| 65 | `POST /adopciones` | `ADMIN_CLINICA`, `VETERINARIO` | Publicar una mascota en adopción. |
| 66 | `GET /adopciones/:id` | `ADMIN_CLINICA`, `VETERINARIO` | Obtener una mascota en adopción de mi clínica. |
| 67 | `PATCH /adopciones/:id` | `ADMIN_CLINICA`, `VETERINARIO` | Modificar una mascota en adopción (cambio parcial). |
| 68 | `DELETE /adopciones/:id` | `ADMIN_CLINICA`, `VETERINARIO` | Eliminar una mascota en adopción. |
| 69 | `POST /adopciones/:id/fotos` | `ADMIN_CLINICA`, `VETERINARIO` | Subir una foto de la mascota. |
| 70 | `PUT /adopciones/:id/fotos/orden` | `ADMIN_CLINICA`, `VETERINARIO` | Reordenar las fotos de la mascota (y elegir la portada). |
| 71 | `DELETE /adopciones/:id/fotos/:fotoId` | `ADMIN_CLINICA`, `VETERINARIO` | Eliminar una foto de la mascota. |
| 72 | `GET /public/adopciones` | Público | Listar las mascotas en adopción. |
| 73 | `GET /public/adopciones/:id` | Público | Ver una mascota en adopción. |
| 74 | `GET /public/adopciones/:id/fotos/:fotoId` | Público | Descargar una foto de una mascota. |
| 75 | `POST /adopciones/:id/solicitudes` | `CLIENTE` | Solicitar la adopción de una mascota. |
| 76 | `GET /solicitudes-adopcion` | `CLIENTE`, `ADMIN_CLINICA`, `VETERINARIO` | Listar solicitudes de adopción. |
| 77 | `GET /solicitudes-adopcion/resumen` | `ADMIN_CLINICA`, `VETERINARIO` | Contadores de solicitudes de adopción pendientes. |
| 78 | `PATCH /solicitudes-adopcion/:id/leida` | `ADMIN_CLINICA`, `VETERINARIO` | Marcar una solicitud de adopción como leída. |
| 79 | `PATCH /solicitudes-adopcion/:id/estado` | `CLIENTE`, `ADMIN_CLINICA`, `VETERINARIO` | Aprobar, rechazar o cancelar una solicitud de adopción. |
| 80 | `GET /favoritos` | `CLIENTE` | Listar mis clínicas favoritas. |
| 81 | `POST /favoritos/:clinicaId` | `CLIENTE` | Marcar una clínica como favorita. |
| 82 | `DELETE /favoritos/:clinicaId` | `CLIENTE` | Quitar una clínica de mis favoritas. |
| 83 | `GET /disponibilidad/veterinarios/:id` | `ADMIN_CLINICA`, `VETERINARIO` | Horario guardado de un veterinario: semana tipo y fechas especiales desde hoy (el veterinario solo el suyo: 403 `HORARIO_AJENO`). |
| 84 | `PUT /disponibilidad/veterinarios/:id` | `ADMIN_CLINICA`, `VETERINARIO` | **Reemplaza** el horario completo bajo candado: hasta 2 bloques por día sin solapes, horas múltiplos de 15 min, hasta 60 fechas especiales no pasadas (400 `VALIDATION_ERROR`). Las citas existentes no se tocan. |
| 85 | `GET /public/clinicas/:clinicaId/veterinarios/:id/disponibilidad` | Público | Bloques de atención y tramos ocupados (citas `CONFIRMADA` y `EN_CURSO`) de un veterinario en `?fecha=YYYY-MM-DD`; `restringido: false` si no definió horario. |
| 86 | `GET /recomendaciones` | `ADMIN_CLINICA`, `VETERINARIO` | Recomendaciones de la clínica (activas y ocultas) con `autor`, `esMia` y `puedeModificar`; filtros `especie`, `categoria`, `activa`, `mias` y paginación. |
| 87 | `POST /recomendaciones` | `ADMIN_CLINICA`, `VETERINARIO` | Crea una recomendación (201); el autor es quien la crea; texto plano (se rechaza el HTML). |
| 88 | `PATCH /recomendaciones/:id` | `ADMIN_CLINICA`, `VETERINARIO` | Cambio parcial: el veterinario solo las suyas (403 `RECOMENDACION_AJENA`), el administrador todas. |
| 89 | `DELETE /recomendaciones/:id` | `ADMIN_CLINICA`, `VETERINARIO` | Elimina una recomendación (204); mismos permisos que el `PATCH`. |
| 90 | `GET /public/clinicas/:clinicaId/recomendaciones` | Público | Recomendaciones **activas** de una clínica activa, sin autor, con `?especie`, `?categoria` y paginación. |
| 91 | `GET /citas/:id/historia` | `ADMIN_CLINICA`, `VETERINARIO`, `CLIENTE` | La historia clínica de una cita (`diagnostico`, `receta`, `observaciones`, `editableHasta`). Cada rol la ve con el alcance de sus citas; el **cliente solo con la cita `COMPLETADA`** (antes: 404 `HISTORIA_NO_ENCONTRADA`). Sin historia: 404 `HISTORIA_NO_ENCONTRADA` |
| 92 | `POST /citas/:id/historia` | `VETERINARIO` | Registra la historia de la cita (201). Solo el **veterinario asignado**, con la cita `EN_CURSO` o `COMPLETADA` (422 `HISTORIA_NO_PERMITIDA`); una cita admite una sola (409 `HISTORIA_YA_EXISTE`) |
| 93 | `PUT /citas/:id/historia` | `VETERINARIO` | Reemplaza la historia (lo omitido o vacío queda en `null`). Mismo veterinario y estados; solo durante **72 horas** desde que se registró (422 `HISTORIA_NO_EDITABLE`) |
| 94 | `GET /mascotas/:id/historial` | `ADMIN_CLINICA`, `VETERINARIO`, `CLIENTE` | Las historias de una mascota con un resumen de su cita, de la más reciente a la más antigua, con `meta.total`. El cliente: solo su mascota y las citas `COMPLETADA`; el personal: las de **su clínica** y solo si la mascota tiene alguna cita en ella |
| 95 | `GET /chatbot/bienvenida` | Los 4 roles | Respuesta de bienvenida del asistente con las sugerencias iniciales del rol (`?clinicaSlug` opcional: clínica **activa**; inexistente o suspendida: 404 `CLINICA_NO_ENCONTRADA`; el personal usa siempre su clínica). **No consume** cupo de mensajes |
| 96 | `POST /chatbot/mensajes` | Los 4 roles | Envía un mensaje (`texto` de 1 a 500 caracteres, `clinicaSlug?`) y devuelve la respuesta del asistente con **200**. Máximo **20 mensajes por usuario y minuto** (429 `DEMASIADOS_MENSAJES`), compartidos con el chat en tiempo real. Es el respaldo REST del socket |

Reglas transversales: `Authorization: Bearer <token>`; el **tenant** (clínica) sale siempre del usuario autenticado, nunca del cuerpo ni de la URL; un recurso de otra clínica responde 404 (no se revela que existe); lo mismo ocurre con una mascota de otro dueño; el `linkReunion` lo ve siempre el personal, pero el CLIENTE solo cuando la cita está `EN_CURSO`. El `SUPER_ADMIN` opera de forma global sobre las clínicas (listar, crear, suspender) y no puede gestionar servicios, veterinarios ni mascotas, ni usar `/clinicas/mia`, ni leer historias clínicas (son datos sensibles: 403). Lo que un usuario no puede ver responde 404 y no 403 (un veterinario de otra clínica, una historia ajena). El detalle completo (campos, límites, códigos de error por operación) está en Swagger UI.

### Ficha informativa, inicio, reseñas y plataforma

| Método y ruta | Quién puede | Qué hace |
|---|---|---|
| `GET /public/clinicas/:clinicaId/ficha-informativa` | Público | Descripción, horario general, web y redes de una clínica activa |
| `GET` y `PUT /clinicas/:id/ficha-informativa` | `SUPER_ADMIN` | Leer y reemplazar esa ficha (texto plano y enlaces http/https) |
| `GET /public/banners` | Público | Banners activos (máximo 10) |
| `GET /public/clinicas/destacadas` | Público | Las destacadas a mano que sigan activas o, sin ninguna, las primeras por nombre |
| `GET` y `POST /banners`, `PATCH` y `DELETE /banners/:id` | `SUPER_ADMIN`, `EDITOR_CONTENIDO` | Gestión de banners |
| `GET` y `PUT /destacados/clinicas` | `SUPER_ADMIN`, `EDITOR_CONTENIDO` | Lista ordenada de destacadas (máximo 8) |
| `POST /resenas`, `GET /resenas/mias`, `PATCH` y `DELETE /resenas/:id` | `CLIENTE` | Una reseña (1 a 5) por cita propia `COMPLETADA` |
| `GET /public/clinicas/:clinicaId/resenas`, `GET /public/clinicas/populares` | Público | Reseñas con autor abreviado y ranking por promedio |
| `GET /plataforma/usuarios`, `PATCH /plataforma/usuarios/:id/estado` | `SUPER_ADMIN` | Cuentas de la plataforma; activar y desactivar (no la propia) |
| `POST /plataforma/invitaciones`, `DELETE /plataforma/invitaciones/:id` | `SUPER_ADMIN` | Invitar (el token se devuelve una sola vez, vale 7 días) y revocar |
| `GET /public/invitaciones/:token`, `POST /public/invitaciones/:token/aceptar` | Público | Consultar la invitación y crear la cuenta con contraseña |

### Alta de un veterinario y cambio de contraseña

La clínica gestiona su propio equipo; no hay registro público de veterinarios (`POST /auth/register` solo crea clientes).

1. El administrador de la clínica inicia sesión y da de alta al veterinario con `POST /veterinarios` (`nombre`, `email`, `password` de 8 a 72 caracteres y `telefono` opcional). La contraseña inicial la **elige el administrador** y se la comunica al veterinario; la API no obliga a cambiarla.
2. El veterinario inicia sesión con `POST /auth/login` y, cuando quiera, la cambia con `PATCH /auth/password` (`passwordActual` y `passwordNueva`). Si la actual no es correcta o la nueva es igual a la actual, responde **400** con `details` por campo (y no 401: el frontend cierra la sesión ante cualquier 401). Los tokens ya emitidos siguen valiendo hasta que expiran.
3. Si el veterinario olvida su contraseña, el administrador la restablece con `PUT /veterinarios/:id` enviando `password` (si se omite, no cambia). No hay recuperación por correo.
4. La baja es **lógica**: `PATCH /veterinarios/:id/estado` con `{ "activo": false }`. No existe `DELETE` de veterinarios. Si tiene citas `PENDIENTE`, `CONFIRMADA` o `EN_CURSO` (de cualquier fecha) responde 409 `VETERINARIO_CON_CITAS_PENDIENTES`: hay que cancelarlas o completarlas antes. Un veterinario inactivo recibe 401 `USUARIO_INACTIVO` con su token en el acto, 403 en el login, desaparece del catálogo público y no se puede reservar con él; sigue apareciendo en sus citas históricas y en el listado del equipo, desde donde se puede reactivar.

### Historia clínica

Cada cita puede tener **una** historia clínica (`diagnostico`, `receta`, `observaciones`, de hasta 5000 caracteres; solo el diagnóstico es obligatorio).

- **Quién escribe:** solo el **veterinario asignado** a la cita (`POST` y `PUT /citas/:id/historia`). Otro veterinario de la clínica recibe 403 `NO_ES_VETERINARIO_ASIGNADO`; el administrador y el cliente, 403 `ROL_NO_PERMITIDO`; una cita de otra clínica, 404.
- **Cuándo:** con la cita `EN_CURSO` o `COMPLETADA` (en otro estado: 422 `HISTORIA_NO_PERMITIDA`). Una cita `COMPLETADA` admite registrar su historia sin plazo. Completar la cita no exige haber escrito la historia. Una cita presencial pasa a `EN_CURSO` cuando el veterinario la inicia con `PATCH /citas/:id/estado`; una virtual, con `POST /citas/:id/iniciar-virtual` (solo desde 15 minutos antes de la hora).
- **Edición:** `PUT` reemplaza el contenido (lo omitido queda en `null`) y solo se acepta durante **72 horas** desde que se registró la historia (`editableHasta` lo indica); después, 422 `HISTORIA_NO_EDITABLE`.
- **Quién lee:** el administrador de la clínica y el veterinario de la cita; el **cliente solo ve la historia de las citas `COMPLETADA`** (mientras la cita está en curso es un borrador del veterinario y recibe 404 `HISTORIA_NO_ENCONTRADA`); el superadministrador, nunca. `GET /mascotas/:id/historial` junta las historias de una mascota (la más reciente primero); el personal ve las de su clínica, incluidas las de sus compañeros.
- La respuesta de una cita **no** indica si tiene historia: para saberlo se pide `GET /citas/:id/historia` y un 404 `HISTORIA_NO_ENCONTRADA` significa «sin historia».

## Reglas de negocio

Resumen de las reglas que añadieron las mejoras v2 (el detalle por operación está en Swagger UI y las reglas puras en `src/modules/*/*.rules.js`).

### Solicitudes de reserva y estados de la cita

- **Una cita `PENDIENTE` NO ocupa el horario.** Solo `CONFIRMADA` y `EN_CURSO` lo ocupan (`ESTADOS_BLOQUEANTES`); `PENDIENTE`, `CONFIRMADA` y `EN_CURSO` son los estados vigentes (`ESTADOS_VIGENTES`: impiden desactivar a un veterinario y cuentan como «próxima cita» del chatbot). Varios clientes pueden pedir el mismo hueco: la clínica acepta una.
- El **cliente** que reserva crea una solicitud (`PENDIENTE`, origen `CLIENTE`); el **personal** que programa una cita para un paciente la crea `CONFIRMADA` (origen `CLINICA`) y entonces sí se comprueba el solape. El `VETERINARIO` solo puede programar citas para sí mismo (otro veterinario: 403 `NO_ES_VETERINARIO_ASIGNADO`).
- **Mapa de transiciones** (`PATCH /citas/:id/estado`; otra transición: 422 `TRANSICION_INVALIDA`):

| Estado actual | Nuevo estado | Roles | Condición |
|---|---|---|---|
| `PENDIENTE` | `CONFIRMADA` (aceptar) | `ADMIN_CLINICA`, `VETERINARIO` asignado | la hora no pasó (422 `SOLICITUD_VENCIDA`); se revalida el horario |
| `PENDIENTE` | `RECHAZADA` | `ADMIN_CLINICA`, `VETERINARIO` asignado | `motivoRechazo` obligatorio (5 a 500 caracteres) |
| `PENDIENTE` | `CANCELADA` | `CLIENTE` | antes de la hora; el personal ya no cancela una solicitud: la rechaza |
| `CONFIRMADA` | `CANCELADA` | `CLIENTE`, `ADMIN_CLINICA`, `VETERINARIO` | antes de la hora |
| `CONFIRMADA` | `EN_CURSO` | `VETERINARIO` asignado | solo citas presenciales (las virtuales usan `iniciar-virtual`) |
| `CONFIRMADA` | `NO_ASISTIO` | `ADMIN_CLINICA`, `VETERINARIO` | desde la hora de la cita |
| `EN_CURSO` | `COMPLETADA` | `VETERINARIO` asignado | — |

  Estados finales: `COMPLETADA`, `CANCELADA`, `NO_ASISTIO` y `RECHAZADA`.
- **Aceptar revalida el horario bajo candado.** Dentro de una transacción se toma `pg_advisory_xact_lock(hashtextextended(veterinarioId, 0))` (el mismo candado que usa la creación de citas), se comprueba que el veterinario siga activo (422 `VETERINARIO_INVALIDO`) y que ninguna otra cita `CONFIRMADA` o `EN_CURSO` suya se solape (409 `HORARIO_NO_DISPONIBLE`), y se cambia el estado con una actualización condicionada a que siga `PENDIENTE` (si otra petición ya la cambió: 409 `CONFLICTO_ESTADO`). Dos aceptaciones simultáneas de solicitudes solapadas se serializan: una gana (200) y la otra recibe 409.
- Al aceptar o rechazar se registran `respondidaEn` y, si faltaba, `leidaEn`. **Aceptar una solicitud no rechaza las demás** que se solapen: la bandeja las marca `enConflicto` y la clínica decide.
- **Solicitud duplicada:** la misma mascota no puede tener otra cita vigente que se solape en la clínica (409 `SOLICITUD_DUPLICADA`).
- **Bandeja y notificaciones:** `GET /citas/solicitudes` (hasta 200, por fecha ascendente; las vencidas se omiten salvo `incluirVencidas=true`) y `GET /citas/solicitudes/resumen` (`pendientes` y `noLeidas`). No hay correo ni push: el frontend consulta el resumen cada 60 s. Un veterinario solo marca como leídas (`PATCH /citas/:id/leida`) las solicitudes que tiene asignadas.

### Pacientes

Un «paciente» es un cliente con al menos una cita en la clínica del usuario (de **toda la clínica**, no solo del veterinario que consulta). Para proteger la privacidad `GET /pacientes` devuelve el correo **enmascarado** y nunca el teléfono; `GET /pacientes/buscar?email=` exige el correo **exacto** (sin búsqueda parcial) y devuelve solo nombre y mascotas. El personal necesita esos `mascotaId` para programar una cita.

### Búsqueda por necesidad y especialidades

- El catálogo de **18 etiquetas** (`src/constants/etiquetas.js`: `VACUNACION`, `DERMATOLOGIA`, `ODONTOLOGIA`, `TRAUMATOLOGIA`, `IMAGENES`, `EMERGENCIAS`, `EXOTICOS`, `CONSULTA_GENERAL`, `DESPARASITACION`, `CIRUGIA`, `CARDIOLOGIA`, `OFTALMOLOGIA`, `LABORATORIO`, `PELUQUERIA`, `TELEMEDICINA`, `FELINOS`, `NUTRICION`, `REHABILITACION`) se expone en `GET /public/etiquetas`. Cada una lleva raíces y frases de un **diccionario de sinónimos** sin tildes ni mayúsculas: no usa ningún modelo de lenguaje ni servicio externo.
- `GET /public/clinicas/buscar` deduce hasta 3 etiquetas del texto `q` (más las elegidas como chips, máx. 5, con prioridad) y devuelve las clínicas **activas** que declaran esa especialidad o tienen un servicio activo que encaja. Relevancia = 3 por especialidad + 2 por servicio; desempate por distancia y nombre; máximo 50. El texto del usuario nunca se devuelve. Es una **sugerencia de especialidad, no un diagnóstico**.
- Cada clínica declara hasta **5 especialidades** (`PUT /clinicas/mia/especialidades`, que reemplaza el conjunto) y cada servicio puede llevar una `etiqueta` (`PUT /servicios/:id` reemplaza el registro: envía siempre la `etiqueta`).
- `buscar` y `etiquetas` son **slugs reservados**: una clínica no puede llamarse así (422 `SLUG_RESERVADO`), porque las rutas `/public/clinicas/buscar` y `/public/etiquetas` tienen prioridad sobre `/public/clinicas/:slug`.

### Códigos de error añadidos por las mejoras v2

El catálogo completo (53 códigos, con su status y cuándo ocurren) está en `src/docs/openapi/errores.js`; una prueba lo compara con los `AppError` del código fuente.

| Código | Status | Cuándo |
|---|---|---|
| `SOLICITUD_DUPLICADA` | 409 | La misma mascota ya tiene una cita vigente que se solapa en esa clínica |
| `SOLICITUD_VENCIDA` | 422 | Se intenta aceptar una solicitud cuya hora de inicio ya pasó (solo se puede rechazar) |
| `PACIENTE_NO_ENCONTRADO` | 404 | No hay ningún cliente activo con ese correo exacto |
| `ARCHIVO_REQUERIDO` | 400 | La petición multipart no trae ningún archivo en el campo `logo` |
| `ARCHIVO_DEMASIADO_GRANDE` | 413 | El archivo pesa más de 1 MiB |
| `TIPO_ARCHIVO_NO_PERMITIDO` | 415 | Los primeros bytes no son de un PNG, JPEG o WebP (SVG, GIF o texto renombrado se rechazan) |
| `LOGO_NO_ENCONTRADO` | 404 | La clínica no existe, no está activa o no tiene un logo subido |
| `DEMASIADOS_INTENTOS` | 429 | Se superó el límite de intentos fallidos de login, registro o cambio de contraseña (`Retry-After` indica la espera) |

`HORARIO_NO_DISPONIBLE` (409) ahora solo se produce frente a citas `CONFIRMADA` o `EN_CURSO` (las solicitudes `PENDIENTE` no cuentan), `PAYLOAD_DEMASIADO_GRANDE` (413) queda para el cuerpo JSON de más de 100 kb (la subida de archivos tiene sus propios códigos) y `NO_ES_VETERINARIO_ASIGNADO` (403) también cubre a un veterinario que intenta programar una cita para otro.

### Tienda, adopción y favoritos

- **Sin pasarela de pagos:** el cliente hace un pedido (`POST /pedidos`, de una sola clínica, hasta 20 líneas de hasta 20 unidades y 5 pedidos pendientes a la vez) y lo paga y recoge en la clínica. El servidor calcula el total y copia nombre y precio en cada línea; el cliente no envía importes.
- **Stock:** no se descuenta al pedir sino **al confirmar** (`PATCH /pedidos/:id/estado` con `CONFIRMADO`), dentro de una transacción con candado `pg_advisory_xact_lock` por clínica; si ya no alcanza, 409 `STOCK_INSUFICIENTE`. Cancelar un pedido confirmado o listo devuelve el stock. Un `CHECK` de la base impide el stock negativo. Estados: `PENDIENTE`, `CONFIRMADO`, `LISTO`, `ENTREGADO`, `CANCELADO` y `RECHAZADO`; rechazar y cancelar piden motivo, y el cliente solo cancela uno pendiente.
- **Productos:** nombre único por clínica, imagen opcional (`POST /productos/:id/imagen`, campo `imagen`), baja con `activo`; uno que ya tuvo pedidos no se elimina (409 `PRODUCTO_CON_PEDIDOS`). El veterinario solo consulta el inventario.
- **Adopción:** el personal (administrador y veterinario) publica mascotas con hasta **4 fotos** (campo `foto`; el orden 0 es la portada). Su estado alterna `DISPONIBLE` y `EN_PROCESO`; `ADOPTADA` solo se alcanza al aprobar. El catálogo público (`/public/adopciones`) muestra las **DISPONIBLES y EN_PROCESO** de clínicas activas, con filtros y paginación.
- **Solicitudes de adopción:** una por mascota y cliente y hasta 5 pendientes. Aprobar es excluyente (candado por mascota): la otra recibe 409 `MASCOTA_NO_DISPONIBLE` y queda «en conflicto». Al aprobar se crea la `Mascota` del adoptante (nombre, especie, raza y fecha de nacimiento aproximada), sin duplicarla. Rechazar exige motivo.
- **Vencidos (dato calculado, sin tarea programada):** un pedido pendiente de más de 7 días y una solicitud de adopción de más de 30 aparecen como `vencido` / `vencida` solo para el personal, que puede cerrarlos con el motivo «Sin respuesta de la clínica» (equivale a rechazar). Los resúmenes incluyen los contadores `vencidos` y `vencidas`.
- **Favoritos:** solo el cliente; marcar y quitar son idempotentes y el tope es de 100. Los listados nuevos se paginan con `?pagina` y `?limite` (máximo 50, 12 por defecto) y `meta` trae `total`, `pagina`, `limite` y `paginas`.
- **Privacidad:** el contacto del cliente en pedidos y solicitudes de adopción solo lo ve el personal de esa clínica; ningún endpoint público lo expone.
- **Códigos de error añadidos (17):** 404 `PRODUCTO_NO_ENCONTRADO`, `IMAGEN_NO_ENCONTRADA`, `PEDIDO_NO_ENCONTRADO`, `MASCOTA_ADOPCION_NO_ENCONTRADA`, `SOLICITUD_ADOPCION_NO_ENCONTRADA`, `FOTO_NO_ENCONTRADA`; 409 `PRODUCTO_DUPLICADO`, `PRODUCTO_CON_PEDIDOS`, `STOCK_INSUFICIENTE`, `LIMITE_PEDIDOS_PENDIENTES`, `MASCOTA_NO_DISPONIBLE`, `SOLICITUD_ADOPCION_DUPLICADA`, `LIMITE_SOLICITUDES_PENDIENTES`, `LIMITE_FOTOS`, `MASCOTA_CON_SOLICITUDES`; 422 `PRODUCTO_NO_DISPONIBLE` y `PEDIDO_MULTICLINICA`.

## Logos y almacenamiento

El mismo almacenamiento (y las mismas defensas: tipo por magic bytes, 1 MiB, nombre generado, `nosniff` y CSP `sandbox`) guarda también las imágenes de los productos (`imagen`) y las fotos de adopción (`foto`); lo que sigue se describe con el logo.

- **Subida:** `POST /clinicas/mia/logo` recibe `multipart/form-data` con un único campo `logo`. `multer` (en memoria) limita el cuerpo a 1 archivo de hasta **1 MiB**, ningún campo de texto y ninguna parte más; solo se monta **después** de autenticar, autorizar y resolver la clínica, así que el archivo de quien no tiene permiso nunca se procesa. El tipo se decide por los **primeros bytes** (PNG, JPEG o WebP); el nombre del archivo y el `Content-Type` declarado se ignoran. La clínica solo guarda la **clave** (`logos/<uuid>.<ext>`).
- **Descarga:** `GET /public/clinicas/:clinicaId/logo` es público (solo clínicas activas) y responde la imagen con `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cross-Origin-Resource-Policy: cross-origin` y caché de un año; las respuestas de clínica traen `logoArchivoUrl` con un `?v=` que cambia en cada subida. El logo subido y `logoUrl` (URL externa) son excluyentes.
- **Drivers** (`src/storage/`, elegido con `STORAGE_DRIVER`): `local` (archivos en `UPLOADS_DIR`, por defecto `backend/uploads`, con escritura a un temporal y comprobación de que la ruta queda dentro de la carpeta), `bd` (tabla `archivos` de PostgreSQL: `id`, `clave` única, `mime`, `tamano`, `contenido` como `bytea`) y `memoria` (solo pruebas). Los tres cumplen el mismo contrato (`guardar`, `leer`, `eliminar`), así que cambiar de driver no toca controladores ni servicios.
- **Cuál usar:** `local` en desarrollo (por defecto). `bd` en Docker y Render: el disco de un contenedor o de un servicio gratuito es efímero, y con `bd` el logo sobrevive a reinicios y despliegues sin volúmenes. Para pasar de `local` a `bd` sin perder logos:

```bash
npm run prisma:migrar-logos    # lee cada logo de UPLOADS_DIR y lo escribe en `archivos` con la MISMA clave; se puede repetir; no borra los archivos de disco
```

  En Docker: `docker compose exec api npm run prisma:migrar-logos` (el volumen `uploads` sigue montado en `/app/uploads`).

## Seguridad y registros

- **`helmet`**: la API solo devuelve JSON (y el logo, que fija sus propias cabeceras), así que la CSP global es la más estricta posible (`default-src 'none'`). Swagger UI relaja la CSP **solo** bajo `/api/docs`.
- **Límite de intentos fallidos** (`src/middlewares/limiteIntentos.js`, reglas en `src/modules/auth/auth.limites.js`): cuenta solo los intentos **fallidos**, en memoria. Claves: `login` = IP + correo; `registro` = IP + correo con el triple de margen; cambio de contraseña = IP + id del usuario. Superado `LOGIN_MAX_INTENTOS` dentro de `LOGIN_VENTANA_MS` responde 429 `DEMASIADOS_INTENTOS` con `Retry-After`. Con varias instancias, el límite es por proceso.
- **`TRUST_PROXY`**: la IP de la clave sale de `req.ip`. Sin proxy (`false`) se ignora `X-Forwarded-For`; detrás del nginx de Docker o del balanceador de Render hay **1 salto** (`TRUST_PROXY=1`). Con un valor equivocado, todos los clientes compartirían contador (si es `false` detrás de un proxy) o un atacante podría falsear su IP (si es `true`).
- **Registros** (`pino`, `src/config/logger.js` y `src/middlewares/requestLogger.js`): una línea por petición con método, ruta (sin query), estado, duración y un `X-Request-Id` (se acepta el entrante si es seguro; si no, un UUID) que también se devuelve en la respuesta. Nivel según el estado (5xx `error`, 4xx `warn`, resto `info`) y filtro `LOG_LEVEL`. **Nunca se escriben contraseñas, tokens, `Authorization` ni cookies**: los serializadores no incluyen cabeceras ni cuerpo y cada línea se censura (`[REDACTADO]`) antes de escribirla.
- **Tamaños:** JSON de hasta 100 kb (`express.json`), logo de hasta 1 MiB. En Docker, nginx deja pasar hasta 2 MB en `/api/` para que un archivo de justo 1 MiB con su sobre multipart no se corte con 413 antes de llegar a la API.

## Chat en tiempo real (Socket.io)

Además de las dos rutas REST del grupo **Chatbot**, el asistente virtual funciona en tiempo real con **Socket.io**. Es un asistente de preguntas frecuentes con un **motor de reglas por palabras clave** (sin IA generativa) que responde según el rol del usuario con datos reales de su cuenta y de la clínica: servicios y precios, ubicación y teléfono, veterinarios, sus mascotas, su próxima cita y cómo reservar, cancelar, usar la teleconsulta, ver la historia clínica o cambiar la contraseña. **No da consejos médicos ni indica medicamentos**: ante una consulta de ese tipo responde con un descargo fijo y sugiere reservar una cita (y, si hay palabras de urgencia y la clínica tiene teléfono, llamar). El servidor **no guarda la conversación**: el historial vive solo en el navegador. Socket.io **no aparece en Swagger UI** (OpenAPI no describe WebSockets); la misma información está en la descripción general del spec (`/api/docs`).

| Dato | Valor |
|---|---|
| **URL** | Namespace `/chat` del **mismo servidor** y puerto de la API, p. ej. `http://localhost:3000/chat` (`ws://localhost:3000/chat`). **No** cuelga de `/api`; el *handshake* HTTP de Socket.io usa la ruta `/socket.io` |
| **Autenticación** | El mismo JWT del login en `auth.token` del *handshake* (nunca en la URL): `io(url, { auth: { token, clinicaSlug } })` |
| **Clínica** | `auth.clinicaSlug` (opcional) y `clinicaSlug` de cada mensaje (opcional) eligen la clínica de la conversación para `CLIENTE` y `SUPER_ADMIN`; el personal (`ADMIN_CLINICA`, `VETERINARIO`) siempre conversa en **su** clínica y el slug se ignora. Un slug inválido o inexistente en el *handshake* da una bienvenida sin clínica (sin error); en un mensaje es 404 `CLINICA_NO_ENCONTRADA` |
| **Sesión** | Se **revalida en cada mensaje** (el token sigue vivo en el navegador): si el usuario se desactiva o su clínica se suspende, el servidor envía `chat:error` y cierra la conexión |
| **Límites** | **500 caracteres** por mensaje; **20 mensajes por usuario y minuto**, compartidos con `POST /chatbot/mensajes` (`CHAT_MAX_MENSAJES` y `CHAT_VENTANA_MS`); **5 conexiones simultáneas por usuario** (`CHAT_MAX_SOCKETS_POR_USUARIO`); paquetes de hasta 4 KB |
| **CORS** | Los orígenes de `CORS_ORIGIN` |

### Eventos

| Evento | Dirección | Payload | Descripción |
|---|---|---|---|
| `chat:bienvenida` | servidor → cliente | `RespuestaChatbot` (intención `bienvenida`) | Una vez, al conectar, con las sugerencias iniciales del rol. No consume cupo de mensajes |
| `chat:mensaje` | cliente → servidor | `{ id, texto, clinicaSlug? }` con **función de confirmación (ack) obligatoria** | `id`: identificador de correlación elegido por el cliente (1 a 64 caracteres: letras, números, `_` y `-`); `texto`: 1 a 500 caracteres. Sin ack el mensaje se ignora. La respuesta viaja **solo en el ack** (no hay `chat:respuesta`) |
| `chat:escribiendo` | servidor → cliente | `{ activo: boolean }` | `true` mientras el asistente procesa el mensaje y `false` al terminar (siempre, también si falla) |
| `chat:error` | servidor → cliente | `{ code, message }` | La sesión dejó de ser válida (`TOKEN_INVALIDO`, `USUARIO_INACTIVO` o `CLINICA_SUSPENDIDA`); después el servidor cierra la conexión |

`RespuestaChatbot` (igual que `data` del REST): `{ intencion, texto, sugerencias: string[] (máx. 4), acciones: [{ etiqueta, ruta }] (máx. 3, rutas internas del frontend como `/c/patitas-felices/reservar`), clinica: { slug, nombre } | null }`. El texto es siempre texto plano y el bot nunca repite lo que escribió el usuario.

**Ack de `chat:mensaje`:** mismo sobre que el REST. Éxito: `{ "success": true, "message": "Respuesta del asistente", "data": { ...RespuestaChatbot, "enRespuestaA": "<id>" } }`. Error: `{ "success": false, "message": "...", "error": { "code": "...", "details": ... } }` con `VALIDATION_ERROR` (`details`: `[{ campo, mensaje }]`), `CLINICA_NO_ENCONTRADA`, `DEMASIADOS_MENSAJES` (`details`: `{ reintentarEnSeg }`) o `ERROR_INTERNO`. Si la sesión ya no es válida, el ack lleva el código de `chat:error` y la conexión se cierra.

### Errores de conexión (`connect_error`)

El código estable está en `err.data.code`:

| `err.data.code` | Cuándo |
|---|---|
| `TOKEN_INVALIDO` | Falta el token, está mal formado o firmado, o expiró |
| `USUARIO_INACTIVO` | El usuario del token ya no existe o fue desactivado |
| `CLINICA_SUSPENDIDA` | El personal pertenece a una clínica suspendida |
| `DEMASIADAS_CONEXIONES` | El usuario ya tiene el máximo de conexiones abiertas (5 por defecto): cierra alguna pestaña |
| `ERROR_INTERNO` | Error inesperado del servidor al autenticar |

### Ejemplo de cliente

```js
const { io } = require('socket.io-client');          // devDependency del backend (en el frontend: socket.io-client)

// `token` = data.token de POST /api/auth/login
const socket = io('http://localhost:3000/chat', {
  auth: { token, clinicaSlug: 'patitas-felices' },
  transports: ['websocket'],
});
socket.on('chat:bienvenida', (r) => console.log(r.texto));
socket.on('connect_error', (err) => console.error(err.data?.code ?? err.message));
socket.emit('chat:mensaje', { id: 'm1', texto: '¿Qué servicios ofrecen?' }, (ack) => {
  console.log(ack.success ? ack.data.texto : ack.error.code);
});
```

### Respaldo REST

Si el socket no está disponible (proxy sin WebSocket, límite de conexiones...), `GET /chatbot/bienvenida` y `POST /chatbot/mensajes` dan la misma respuesta con petición y respuesta HTTP normales y **comparten el mismo cupo de 20 mensajes por minuto** (429 `DEMASIADOS_MENSAJES`). La bienvenida REST no consume cupo y, a diferencia del socket, responde 404 ante una clínica inexistente.

### Cómo probarlo

```bash
npm run chat:test                     # arranca el servidor de prueba (API real sobre el Prisma falso, puerto 3100), ejecuta la prueba y lo cierra
npm run chat:test -- --puerto=3200    # otro puerto
```

`postman/probar-chat.js` hace de «carpeta de WebSocket» de la colección Postman (Postman no automatiza Socket.io): inicia sesión como `cliente@vetsaas.test`, conecta a `/chat` con `clinicaSlug: patitas-felices`, comprueba la bienvenida y cinco mensajes («hola» → `saludo`; «¿Qué servicios ofrecen?» → «Consulta general»; «mis mascotas» → «Firulais»; «mi perro vomita» → `consejo_medico`; «xyzzy» → `no_entendido`), comprueba el **límite de mensajes** (un cliente recién registrado recibe `DEMASIADOS_MENSAJES` en el mensaje 21), que la **sesión se revalida en cada mensaje** (un veterinario desactivado a mitad de conversación recibe `USUARIO_INACTIVO` y es desconectado) y que una conexión sin token da `TOKEN_INVALIDO`, imprime ✓/✗ por comprobación y termina con código 1 si algo falla. `npm run postman:test` lo ejecuta antes de las pasadas de Newman. Las pruebas de Jest del chat están descritas en [`tests/README.md`](tests/README.md).

### Despliegue

- El proxy inverso debe reenviar la cabecera **`Upgrade`** (y `Connection: upgrade`) en la ruta **`/socket.io`**, por ejemplo en nginx `proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade";`. Si no puede, el cliente cae al respaldo REST.
- `CORS_ORIGIN` debe incluir el origen del frontend (el mismo valor protege la API REST y el socket).
- Con **varias instancias** del backend el límite de mensajes y el conteo de conexiones son **por proceso** (no hay adaptador de Redis): usa sesiones fijas (*sticky sessions*) en el balanceador o acepta que el límite efectivo se multiplica por instancia.
- El límite por IP antes de autenticar no está implementado (queda para el proxy).


## Pruebas

```bash
npm test               # suite principal (unitarias + HTTP con Supertest sobre un Prisma falso)
npm run test:cov       # igual, con cobertura (falla si no se cumplen los umbrales)
npm run lint           # ESLint con --max-warnings 0
npm run test:integration   # opcional: contra PostgreSQL real (necesita DATABASE_URL_TEST; VACÍA esa base)
```

Estado verificado el 2026-11-28:

| Qué | Resultado |
|---|---|
| Jest (`npm test`) | 74 suites, 9364 tests |
| Cobertura (`npm run test:cov`) | 100 % de líneas y funciones, 99,97 % de sentencias y 99,4 % de ramas |
| `npm run lint` | 0 avisos |
| Newman (`npm run postman:test`) | 713 requests, 0 fallos (contra la API simulada; el 2026-12-04, con 628, también contra el compose con PostgreSQL real) |
| `npm run chat:test` | 10 de 10 comprobaciones |
| `tests/db` (PostgreSQL 16 real, base desechable) | 9 suites, 80 tests, en verde (7 suites el 2026-11-26; `horarios.restricciones.db.test.js` y `recomendaciones.restricciones.db.test.js`, el 2026-11-27) |

`npm test` no necesita base de datos ni red. Además de la lógica de negocio (incluidos las solicitudes, los pacientes, la búsqueda, el logo, los veterinarios, el cambio de contraseña, la historia clínica y el chatbot, con su capa Socket.io contra un servidor efímero real en `127.0.0.1`), comprueba que **la documentación Swagger no se desincroniza del código**: el spec es válido, cada ruta de Express está documentada (y al revés, 123 operaciones en 92 rutas), los límites del spec coinciden con los esquemas Zod, el catálogo de errores coincide con el código fuente y las respuestas reales cumplen el contrato documentado (incluidas las imágenes y el multipart del logo).

La colección Postman (`backend/postman/`) tiene su propia validación sin base de datos (`npm run postman:test`, que incluye la prueba del chat) y el chat en tiempo real una prueba de humo propia (`npm run chat:test`) y una prueba en `npm test` que la mantiene al día respecto al código y al seed. La suite opcional `tests/db` ejecuta la concurrencia de reservas y de aceptación de solicitudes, las restricciones y el driver `bd` contra una PostgreSQL real: **borra todos los datos de la base que use** (solo acepta bases con `test` en el nombre y Prisma exige consentimiento explícito si la lanza un agente de IA). Cómo leer los resultados, qué garantiza cada archivo, la cobertura, `tests/db` y las mutaciones manuales de verificación están en **[`tests/README.md`](tests/README.md)**.

## Estructura de carpetas

```
backend/
  .env.example            plantilla de variables de entorno
  package.json            scripts y dependencias
  eslint.config.js        reglas de ESLint (npm run lint)
  jest.config.js          suite principal (+ cobertura y umbrales)
  jest.db.config.js       suite opcional con PostgreSQL real
  prisma/
    schema.prisma         modelo de datos: 17 entidades (clínicas, especialidades, usuarios, servicios, mascotas, citas,
                          historias clínicas, archivos, productos, pedidos, ítems de pedido, mascotas en adopción, fotos, solicitudes de adopción,
                          favoritos, horarios de veterinario y recomendaciones) y 14 enums
    migrations/           9 migraciones (init, solicitudes_busqueda_logo, tienda_adopcion, horarios_veterinario, recomendaciones, ficha_informativa, inicio_contenido, resenas e invitaciones; con 5, 3 y 1 CHECK a mano;
                          las dos últimas NO se aplicaron en PostgreSQL real)
    seed.js               datos de desarrollo (idempotente)
    crear-superadmin.js   crea el primer SUPER_ADMIN real (npm run prisma:superadmin)
    migrar-logos-a-bd.js  mueve los logos de disco a la tabla `archivos` (npm run prisma:migrar-logos)
  src/
    server.js             arranque (listen), enlace del chat Socket.io (/chat) y cierre ordenado
    app.js                Express: trust proxy, registro de peticiones, helmet, CORS, JSON (límite 100 kb), GET / (bienvenida), /api/health, documentación, rutas, 404 y errores
    config/               env.js (validación de variables con Zod), prisma.js (cliente), logger.js (pino con censura de datos sensibles)
    constants/            roles, estados (cita, clínica, modalidad; bloqueantes y vigentes), iconos y etiquetas (catálogo de 18)
    middlewares/          authenticate, authorize, tenantScope, validate, notFound, errorHandler, requestLogger,
                          limiteIntentos (límite de intentos fallidos) y subirArchivo (multer: 1 archivo de hasta 1 MiB; campos `logo`, `imagen` y `foto`)
    modules/
      auth/               routes, controller, service y schema (Zod) de register / login / me / password, más
                          auth.limites.js (límites de intentos de login, registro y cambio de contraseña)
      clinicas/           ídem para las clínicas (/clinicas y /public/clinicas, con clinica.public.routes.js), marca, logo y
                          especialidades, más clinica.rules.js (slug, Haversine, caja de búsqueda y tipo de imagen por magic
                          bytes) y busqueda.rules.js (interpretación de la necesidad y relevancia; reglas puras)
      servicios/          ídem para el catálogo de servicios (+ ruta pública), con la etiqueta de especialidad
      mascotas/           ídem para las mascotas del cliente
      veterinarios/       ídem para el equipo de veterinarios de la clínica (alta, edición y baja lógica)
      pacientes/          ídem para los pacientes de la clínica (listar y buscar por correo exacto), con paciente.rules.js
                          (límite y búsqueda por nombre; el correo se enmascara con cita.rules.js)
      citas/              ídem para las citas y las solicitudes (bandeja, resumen y leída), más cita.rules.js (reglas de
                          negocio puras: transiciones, bloqueo de horario, conflictos y estado inicial por rol)
      historias/          ídem para la historia clínica (/citas/:id/historia y /mascotas/:id/historial), más
                          historia.rules.js (reglas puras: quién escribe y lee, estados y ventana de 72 h)
      productos/          tienda: inventario del personal, imagen del producto y tienda pública, con producto.rules.js
      pedidos/            pedidos de recojo y pago en la clínica: crear, listar, resumen, leído y estado (stock al confirmar),
                          con pedido.rules.js (transiciones, total y vencidos)
      adopciones/         mascotas en adopción y sus fotos (hasta 4), más catálogo público; adopcion.rules.js
      solicitudesAdopcion/ solicitudes de adopción: crear, bandeja, resumen, leída y estado (aprobar crea la `Mascota`)
      favoritos/          clínicas favoritas del cliente (listar, marcar, quitar)
      disponibilidad/     horario de cada veterinario (semana tipo y fechas especiales, PUT que reemplaza todo bajo candado) y
                          disponibilidad pública por fecha; disponibilidad.rules.js (reglas puras) y utils/zonaHoraria.js
      recomendaciones/    consejos por especie y categoría: panel del personal (autor o administrador modifican) y listado público sin autor;
                          recomendacion.rules.js (permisos, serialización y detección de HTML)
      chatbot/            asistente virtual: normalizar.js, intenciones.js y motor.js (motor de reglas puro, sin Socket ni BD),
                          limitador.js (ventana de mensajes por clave, en memoria; lo reutiliza limiteIntentos), chatbot.schema.js,
                          chatbot.service.js (contexto de clínica, datos reales y cupo), chatbot.routes.js y chatbot.controller.js
                          (REST) y chat.socket.js (Socket.io, namespace /chat)
    storage/              almacenamiento de archivos (logos, imágenes de productos y fotos de adopción): index.js (elige el driver con STORAGE_DRIVER), local.js, bd.js,
                          memoria.js y claves.js (formato y validación de las claves)
    routes/index.js       monta /auth, /clinicas, /veterinarios, /servicios, /mascotas (con /mascotas/:id/historial),
                          /citas (con /citas/solicitudes, /citas/:id/historia y /citas/:id/leida), /pacientes, /productos, /pedidos,
                          /adopciones (con /adopciones/:id/solicitudes), /solicitudes-adopcion, /favoritos, /disponibilidad, /recomendaciones, /chatbot y
                          /public (clinicas/cercanas, clinicas/buscar, etiquetas, clinicas/:slug, clinicas/:clinicaId/servicios,
                          /veterinarios, /veterinarios/:id/disponibilidad, /recomendaciones y /logo)
    utils/                AppError, asyncHandler, response, sesion (resolverSesion: JWT + usuario de la BD, lo usan REST y socket), tenant, time
    docs/
      docs.routes.js      sirve /api/docs (Swagger UI) y /api/docs.json
      openapi/            el spec OpenAPI: index, info, componentes, errores, ejemplos, utils y rutas/*
  postman/                colección Postman con tests (JSON generados), su entorno, fixtures de los logos, el servidor de prueba sin BD y probar-chat.js (prueba del chat)
  tests/
    README.md             guía de las pruebas
    setup/                variables de entorno de prueba (env.js; env.db.js para la suite real)
    helpers/              fakePrisma, factories, escenario, auth, http, reloj, rutasExpress, contrato, socket (servidor y cliente
                          Socket.io de prueba), appAislada (copia aislada de la app con variables a medida), logs (espía los
                          errores registrados) e imagenes (PNG, JPEG, WebP, SVG y otros binarios de prueba)
    unit/                 reglas puras (citas, clínicas, búsqueda, historia), etiquetas, motor y limitador del chatbot, sesion, storage,
                          subirArchivo, logger, requestLogger, limiteIntentos, middlewares, errorHandler, env, seed, migrarLogos,
                          crearSuperadmin, spec OpenAPI y colección Postman
    integration/          app, auth (y auth.password, auth.limite), servicios, mascotas, veterinarios, pacientes, historias,
                          clinicas.* (publico, admin, busqueda, especialidades, logo), citas.* (crear, consulta, estado,
                          solicitudes, staff), chatbot.* (service, rest) y chat.socket, seguridad.cabeceras, logs.http y
                          documentación (docs, docs.contrato)
    db/                   suite opcional con PostgreSQL real (9 archivos *.db.test.js; los 9 ejecutados y en verde)
```

Cada módulo sigue el mismo patrón: `routes` (middlewares y validación) → `controller` (delgado, sin Prisma) → `service` (reglas de negocio y acceso a datos, sin `req`/`res`) y `schema` (Zod `.strict()`), con `rules` cuando hay reglas puras.

## Alcance y límites actuales

Esta entrega cubre autenticación (con cambio de contraseña y límite de intentos fallidos), mascotas, clínicas (marca con logo subido y plantilla, especialidades, alta y suspensión, búsqueda de cercanas y por necesidad), gestión del equipo de veterinarios, servicios, catálogo público, citas (solicitudes con bandeja, citas programadas por el personal y videollamada de las citas virtuales), pacientes, historia clínica, la tienda con pedidos, la adopción con fotos y solicitudes, los favoritos, el horario por veterinario, las recomendaciones por especie y el asistente virtual (REST y Socket.io) y la ficha informativa de cada clínica, contenido del inicio (banners y destacadas), reseñas de clientes e invitaciones a la plataforma con el rol Editor de contenido: 123 operaciones REST. **Todavía no están implementados:**

- **Del chatbot:** no guarda las conversaciones (el historial vive solo en el navegador); es un **motor de reglas por palabras clave**, sin IA generativa ni consejo médico; solo en **español**; **sin chat con una persona** (no hay soporte humano) y sin horario general de la clínica (la base de datos no lo guarda; sí el de cada veterinario, y el asistente indica que las horas libres se ven al reservar). Con **varias instancias** del backend el límite de mensajes y el conteo de conexiones son por proceso (sin adaptador de Redis); el límite por IP antes de autenticar queda para el proxy, que además debe reenviar `Upgrade` en `/socket.io` (ver [Despliegue](#despliegue)).
- **De la búsqueda por necesidad:** es un diccionario fijo de 18 etiquetas (sin modelo de lenguaje, sin corrección ortográfica ni búsqueda difusa) y una sugerencia de especialidad, no un diagnóstico.
- **De las solicitudes:** sin correo ni notificaciones push (la bandeja se consulta por sondeo), sin expiración automática de solicitudes vencidas ni tope de solicitudes por cliente, y una `PENDIENTE` no reserva el hueco (dos clientes pueden pedir el mismo).
- **De la tienda y la adopción:** sin pasarela de pagos (el pedido se paga y recoge en la clínica), sin envíos ni facturación, una sola imagen por producto, sin correo ni avisos push, y los pedidos y solicitudes vencidos solo se marcan: el personal los cierra a mano.
- **De los logos y las imágenes:** solo PNG, JPEG o WebP de hasta 1 MiB, sin recorte ni redimensionado; los archivos no se re-codifican (se mitiga con cabeceras `nosniff`, CSP `sandbox` y validación por contenido). **Adjuntos e imágenes en la historia clínica** (ni subida de archivos en general), **versionado o auditoría** de sus cambios y firma digital. La historia no va cifrada en reposo.
- **Recuperación de contraseña por correo** (no hay envío de emails ni notificaciones): el administrador restablece la de un veterinario con `PUT /veterinarios/:id`; el `SUPER_ADMIN` no tiene cambio de contraseña en la interfaz. Los JWT ya emitidos siguen siendo válidos tras cambiar la contraseña hasta que expiran (desactivar a un veterinario sí corta su acceso al instante).
- **Borrado de veterinarios** (la baja es lógica), de usuarios y de clínicas; tampoco hay endpoint para editar las coordenadas de una clínica.
- **Paginación**: `GET /clinicas`, `GET /veterinarios` y el historial de una mascota devuelven todo (con `meta.total`); la bandeja de solicitudes, los pacientes y las búsquedas públicas tienen un tope fijo (200, 100 y 50). `GET /clinicas` se filtra con `?estado`.
- La búsqueda de clínicas cercanas devuelve como máximo **50** resultados y su radio no pasa de **50 km**.
- Exigir la historia para completar una cita, y un indicador `tieneHistoria` en los listados de citas (se consulta `GET /citas/:id/historia`).
- Sin refresh token (al expirar el JWT hay que iniciar sesión de nuevo), con el horario de los veterinarios sin descansos recurrentes ni festivos automáticos y en una zona horaria fija (`America/Lima`, sin zona por clínica): la reserva ofrece horas cada 30 min de 07:00 a 20:30 y el cliente solo ve las que caben en el horario del veterinario (sin horario definido no hay restricción); las recomendaciones no tienen tope por clínica.
- Las videollamadas son **enlaces** de una sala de Jitsi (`TELEMED_BASE_URL`): la API no integra ningún servicio de vídeo.
- **Una sola instancia:** el límite de intentos fallidos, el del chat y el conteo de conexiones viven en la memoria del proceso (sin Redis).

Seguridad y despliegue:

- El **seed y las credenciales de ejemplo son solo para desarrollo** (contraseña pública `Demo1234`). La documentación Swagger viene apagada por defecto en `production` precisamente porque incluye esos ejemplos.
- Define siempre un `JWT_SECRET` propio, largo y aleatorio, y ajusta `CORS_ORIGIN` al dominio real del frontend. Detrás de un proxy fija `TRUST_PROXY` con el número de saltos correcto (1 con el nginx de Docker o con Render).
- Los ejemplos de la documentación usan UUID ilustrativos; hay que sustituirlos por los de tu base de datos.
- Las pruebas automáticas usan un Prisma falso en memoria; lo que solo puede comprobarse con PostgreSQL real (concurrencia, SQL, restricciones y el driver `bd`) está en la suite opcional `npm run test:integration` (9 suites, 80 tests, ejecutados en verde contra PostgreSQL 16 y en el CI de GitHub), descrita en `tests/README.md`.
- **No probado:** la subida de un **logo** desde un navegador real (solo `curl`, Newman y Jest; las imágenes de productos y mascotas sí se subieron desde el navegador), las mutaciones manuales sobre los candados de concurrencia de los módulos nuevos y `TRUST_PROXY=1` en Render. El despliegue en Render y Neon se hizo el 2026-12-13; Docker Compose se construyó y probó en local (ver [`docs/DESPLIEGUE.md`](../docs/DESPLIEGUE.md)).
