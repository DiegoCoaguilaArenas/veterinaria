# Pruebas del backend (Jest + Supertest)

Documento de referencia de la batería de pruebas de Clinipet. La estrategia completa y el catálogo de
casos están en [`docs/PLAN_PRUEBAS.md`](../../docs/PLAN_PRUEBAS.md); este archivo explica **cómo
ejecutarlas, cómo leer los resultados y qué garantizan (y qué no)**.

Hay dos suites con propósitos distintos:

| Suite | Comando | Base de datos | ¿Obligatoria? | Tamaño (2026-11-21) |
|---|---|---|---|---|
| **Principal** (`tests/unit` + `tests/integration`) | `npm test` | Ninguna: Prisma se sustituye por un **fake en memoria** (`tests/helpers/fakePrisma.js`) | Sí: es la que valida el proyecto | 68 suites, 8469 tests |
| **PostgreSQL real** (`tests/db`) | `npm run test:integration` | PostgreSQL real, base desechable cuyo nombre contenga `test` (**la vacía**) | No: opcional; sin `DATABASE_URL_TEST` se omite (código 0) | 9 suites, 80 tests |

Además hay tres comprobaciones que no son Jest: `npm run lint` (ESLint, 0 avisos), `npm run postman:test` (Newman, 628 requests, 0 fallos) y `npm run chat:test` (chat en tiempo real, 10 de 10 comprobaciones).

## 1. Comandos

Todos se ejecutan desde `backend/`.

| Comando | Qué hace |
|---|---|
| `npm test` | Suite principal completa (unitarias + HTTP con Supertest sobre el fake). No necesita PostgreSQL ni red. Objetivo: < 20 s. |
| `npm run test:cov` | Igual que `npm test` y además calcula cobertura, genera `coverage/` y **falla si no se cumplen los umbrales**. |
| `npm run test:watch` | `jest --watchAll`: relanza al guardar. Se usa `--watchAll` (y no `--watch`) porque `backend/` no es un repositorio git. |
| `npm run lint` | ESLint sobre todo el backend con `--max-warnings 0` (también corre en CI). |
| `npm run test:integration` | Suite con PostgreSQL real (`jest -c jest.db.config.js --runInBand`). Sin `DATABASE_URL_TEST` avisa, omite los tests y termina con código 0. **Con ella, vacía esa base.** Ver [sección 5](#5-suite-con-postgresql-real-testsdb). |
| `npx jest tests/unit/seed.test.js` | Un solo archivo. |
| `npx jest -t "solapes"` | Solo los tests cuyo nombre contiene el texto. |
| `npx jest tests/unit/openapi.test.js tests/integration/docs.test.js tests/integration/docs.contrato.test.js` | Solo las pruebas de la documentación Swagger ([sección 7](#7-pruebas-de-la-documentación-swagger)). |
| `npx jest tests/integration/mascotas.test.js tests/integration/clinicas.publico.test.js tests/integration/clinicas.admin.test.js tests/unit/clinica.rules.test.js` | Solo los módulos de mascotas y clínicas. |
| `npx jest tests/integration/citas.solicitudes.test.js tests/integration/citas.staff.test.js tests/integration/pacientes.test.js tests/unit/cita.rules.test.js` | Solo las solicitudes de reserva, las citas del personal y los pacientes. |
| `npx jest tests/integration/clinicas.busqueda.test.js tests/integration/clinicas.especialidades.test.js tests/unit/busqueda.rules.test.js tests/unit/etiquetas.test.js` | Solo la búsqueda por necesidad y las especialidades. |
| `npx jest tests/integration/clinicas.logo.test.js tests/unit/storage.test.js tests/unit/subirArchivo.test.js tests/unit/migrarLogos.test.js` | Solo el logo y el almacenamiento (drivers `local`, `bd` y `memoria`). |
| `npx jest tests/integration/auth.limite.test.js tests/integration/seguridad.cabeceras.test.js tests/integration/logs.http.test.js tests/unit/limiteIntentos.test.js tests/unit/logger.test.js tests/unit/requestLogger.test.js` | Solo el endurecimiento: límite de intentos fallidos, `helmet`/`TRUST_PROXY` y registros. |
| `npx jest tests/unit/historia.rules.test.js tests/integration/historias.test.js tests/integration/veterinarios.test.js tests/integration/auth.password.test.js` | Solo veterinarios, cambio de contraseña e historia clínica. |
| `npx jest tests/unit/chatbot.motor.test.js tests/unit/chatbot.normalizar.test.js tests/unit/chatbot.limitador.test.js tests/unit/chatbot.schema.test.js tests/unit/sesion.test.js tests/integration/chatbot.service.test.js tests/integration/chatbot.rest.test.js tests/integration/chat.socket.test.js` | Solo el chatbot (motor, límite de mensajes, servicio, REST y Socket.io) y la resolución de sesión que comparten ([sección 7b](#7b-pruebas-del-chatbot-rest-y-socketio)). |
| `npm run postman:test` | No es Jest: primero la prueba del chat (`postman/probar-chat.js`) y luego la colección Postman con Newman, contra la API real sobre el fake de Prisma, en el puerto 3100 ([sección 9](#9-cómo-encaja-con-postman-y-swagger)). |
| `npm run chat:test` | No es Jest: prueba de humo del chat en tiempo real (Socket.io) contra el servidor de prueba sin base de datos, en el puerto 3100 (`-- --puerto=3200` para otro). Código de salida 1 si algo falla. |

## 2. Estructura

```
backend/
  jest.config.js            suite principal (+ cobertura y umbrales)
  jest.db.config.js         suite con PostgreSQL real
  postman/                  colección Postman con tests automáticos (se ejecuta con Newman: npm run postman:test)
                            y probar-chat.js (prueba del chat por Socket.io: npm run chat:test)
  tests/
    setup/env.js            variables de entorno de prueba (corre antes de cargar src)
    setup/env.db.js         apunta DATABASE_URL a DATABASE_URL_TEST (solo suite real)
    helpers/                fakePrisma, factories, escenario, auth (JWT), http (supertest), reloj,
                            rutasExpress (rutas reales de Express), contrato (validador del spec OpenAPI, con
                            soporte de imágenes y multipart), socket (servidor efímero y cliente Socket.io del chat),
                            appAislada (copia aislada de la app con variables de entorno a medida), logs (espía
                            los errores registrados) e imagenes (PNG, JPEG, WebP, SVG, GIF y otros binarios de prueba)
    unit/                   reglas puras (cita.rules: transiciones, bloqueo de horario, conflictos y estado inicial;
                            clinica.rules: slug, Haversine, caja de búsqueda y tipo de imagen por magic bytes;
                            busqueda.rules: interpretación de la necesidad; historia.rules), etiquetas,
                            chatbot.* (normalizar, motor, limitador y schema), sesion (resolverSesion), storage y
                            subirArchivo (logo), migrarLogos, limiteIntentos, logger y requestLogger, middlewares,
                            errorHandler, env, helpers HTTP, fake, tiempo, seed, crearSuperadmin, openapi (el spec de
                            la documentación) y postman.coleccion (la colección Postman de ../postman/ sigue al día
                            respecto al generador, al spec y al seed)
    integration/            app, auth, auth.password, auth.limite (429 DEMASIADOS_INTENTOS), seguridad.cabeceras
                            (helmet), logs.http (registros sin datos sensibles), servicios, mascotas, pacientes,
                            clinicas.publico, clinicas.admin, clinicas.busqueda, clinicas.especialidades,
                            clinicas.logo, veterinarios, citas.crear, citas.consulta, citas.estado, citas.solicitudes,
                            citas.staff (cita programada por el personal), historias, chatbot.service, chatbot.rest y
                            chat.socket (el chat por Socket.io), docs (rutas y Swagger UI) y
                            docs.contrato (respuestas reales frente al spec)
    db/                     globalSetup, limpiarBd, datos + 7 archivos *.db.test.js (PostgreSQL real): tienda y adopción (concurrencia y restricciones), citas.concurrencia,
                            restricciones, solicitudes.aceptar.concurrencia y storage.bd
```

Convenciones: reloj congelado solo en las suites HTTP (lunes 14-ene-2030 12:00 UTC, `helpers/reloj.js`);
bcrypt con coste 4 en los datos de prueba; `beforeEach` reconstruye el estado (`db.$reset()` +
`crearEscenario(db)`); las aserciones comprueban `error.code` y no el texto del mensaje (salvo el login,
donde se compara la igualdad de mensajes para no delatar si el email existe).

## 3. Cobertura y umbrales

```bash
npm run test:cov
```

- **Resumen en consola** (`text` y `text-summary`): por archivo, `% Stmts`, `% Branch`, `% Funcs`, `% Lines`
  y `Uncovered Line #s` (las líneas que ningún test ejecuta).
- **Informe navegable**: abre `coverage/lcov-report/index.html` en el navegador; entra en un archivo para ver
  en rojo las líneas/ramas sin cubrir. `coverage/lcov.info` es el formato para herramientas externas.
- `coverage/` está en `.gitignore`. Se mide `src/**/*.js` excepto `src/server.js` y `src/config/prisma.js`
  (arranque y cliente real: no tienen lógica propia que probar con el fake). `src/docs/` (la documentación
  OpenAPI) **sí se mide** y no se excluye nada de ella.

Umbrales (definidos en `jest.config.js`):

| Ámbito | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| Global | 85 | 75 | 85 | 85 |
| `src/modules/citas/cita.rules.js` (reglas de negocio puras) | 95 | 95 | 100 | 95 |
| `src/modules/clinicas/clinica.rules.js` (slug, distancia y caja de búsqueda, puras) | 95 | 95 | 100 | 95 |
| `src/modules/clinicas/busqueda.rules.js` (búsqueda por necesidad, pura) | 95 | 95 | 100 | 95 |
| `src/modules/historias/historia.rules.js` (historia clínica: quién escribe, quién lee y plazo de edición, puras) | 95 | 95 | 100 | 95 |
| `src/modules/**/*.service.js` | 85 | 75 | — | 85 |
| `src/modules/chatbot/motor.js`, `normalizar.js` y `limitador.js` (motor del chatbot, puro) | 100 | 95 | 100 | 100 |
| `src/storage/*.js` (drivers `local`, `bd` y `memoria`, claves: path traversal y tipos) y `src/middlewares/subirArchivo.js` (límites de la subida) | 100 | 95 | 100 | 100 |
| `src/utils/sesion.js` (resolución de sesión compartida por REST y socket) | 100 | 95 | 100 | 100 |
| `src/config/logger.js`, `src/middlewares/requestLogger.js`, `src/middlewares/limiteIntentos.js` y `src/modules/auth/auth.limites.js` (registros sin datos sensibles y límite de intentos) | 100 | 95 | 100 | 100 |
| `src/modules/chatbot/chat.socket.js` (capa Socket.io) | 100 | 90 | 100 | 100 |

Resultado verificado el 2026-11-28: **100 % de líneas y funciones, 99,97 % de sentencias y 99,4 % de ramas** (global). Si un umbral no se alcanza, Jest imprime `Jest: "global" coverage threshold for statements (85%) not
met` y termina con código 1. **La respuesta es añadir tests, nunca bajar el umbral.** La cobertura solo
mide qué líneas se ejecutan, no si las aserciones detectarían un fallo: por eso existe la
[verificación manual de mutación](#6-verificación-manual-de-mutación).

## 4. Fake en memoria frente a PostgreSQL real

`npm test` no usa base de datos: cada test HTTP inyecta `fakePrisma` con
`jest.mock('../../src/config/prisma', ...)`. Es rápido y determinista, pero **es una simulación**. La suite
`tests/db` cubre una parte de lo que el fake no puede garantizar.

| Aspecto | Fake en memoria (`npm test`) | PostgreSQL real (`tests/db`) |
|---|---|---|
| Rutas, middlewares, validación Zod, códigos y formato de respuesta | Sí (todo el catálogo) | Solo los casos de los 7 archivos |
| Aislamiento por tenant (`clinicaId` en el `where`) | Sí: el fake filtra de verdad, así que quitar el filtro rompe los tests | No se prueba aparte |
| Unicidades (`email`, `slug`, `(clinicaId, nombre)`, `citaId` de la historia clínica, `clave` de `archivos`) | **Réplica manual** del fake (P2002) | Sí, restricción real (`restricciones` caso b y `storage.bd` caso c; la de `citaId` no está en `tests/db`) |
| Unicidad de nombre sin distinguir mayúsculas (`mode: 'insensitive'`) | Réplica manual | Sí, comparación real (caso a) |
| FK `Restrict` (servicio con citas, etc.) | **Réplica manual** (P2003) | Sí, restricción real (caso c) |
| `Decimal(10,2)` de `precio` | `FakeDecimal` que imita `toString/toJSON`: detecta si se quita `Number()` | Sí, columna `numeric(10,2)` real (caso d) |
| Columna `bytea` de `archivos` (driver `bd`) | El fake guarda el `Buffer` tal cual | Sí: ida y vuelta de los 256 valores de byte, incluido `0x00` (`storage.bd`) |
| `pg_advisory_xact_lock` (candado por veterinario) | **Solo se verifica que se invoca** (`$calls.queryRaw`) | Sí: se prueba que funciona |
| Concurrencia real y aislamiento transaccional | No: el fake es secuencial (la transacción es una instantánea con rollback) | Sí: 2 `POST /citas` del personal simultáneos → `[201, 409]`; dos aceptaciones simultáneas de solicitudes solapadas → `[200, 409]` |
| SQL real, collation en `orderBy`, precisión de `timestamptz(3)` | No | Parcial: solo lo que ejercitan esos 80 tests |
| Que `schema.prisma` y la BD coincidan | No | Sí: `prisma db push` crea las tablas desde el schema |
| Que el SQL de las **migraciones** funcione | No | **No** (la suite usa `db push`, no `migrate deploy`): se comprobó aparte con `prisma migrate deploy` sobre una base con datos (Docker) |
| Cliente Prisma generado | No (se sustituye) | Sí (exige `npm run prisma:generate`) |
| Seed (`prisma/seed.js`) | `unit/seed.test.js` lo ejecuta contra un **fake**; no toca PostgreSQL | No se ejecuta; probarlo contra una BD real es manual (`npm run prisma:seed`) |
| Requisitos | Ninguno | PostgreSQL ≥ 11 (`hashtextextended`) y cliente Prisma generado |

## 5. Suite con PostgreSQL real (`tests/db`)

> **ADVERTENCIA: esta suite VACÍA la base de datos que le indiques.** Ejecuta `prisma db push --force-reset` (recrea
> todas las tablas) y `TRUNCATE ... CASCADE` antes de cada test. Úsala **solo** contra una base **desechable** creada
> para esto: nunca contra datos reales ni contra la base de desarrollo. Como protección, el `globalSetup` aborta si el
> nombre de la base no contiene `test`.

### Crear una PostgreSQL desechable

Con Docker (usa el puerto 5433 para no chocar con una instalación local):

```bash
docker run -d --name vetsaas-pg-test -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=vetsaas_test -p 5433:5432 postgres:16
```

O, con PostgreSQL instalado (`psql` / `createdb` en el PATH):

```bash
createdb -U postgres vetsaas_test
```

Al terminar, la base de Docker se tira con `docker rm -f vetsaas-pg-test`.

### Exportar `DATABASE_URL_TEST` y ejecutar

PowerShell (Windows; con el contenedor de Docker anterior, puerto 5433):

```powershell
$env:DATABASE_URL_TEST = "postgresql://postgres:postgres@localhost:5433/vetsaas_test?schema=public"
npm run prisma:generate        # una sola vez: el globalSetup usa --skip-generate
npm run test:integration
Remove-Item Env:DATABASE_URL_TEST   # vuelve a omitir la suite
```

bash (Linux, macOS, Git Bash):

```bash
export DATABASE_URL_TEST="postgresql://postgres:postgres@localhost:5433/vetsaas_test?schema=public"
npm run prisma:generate        # una sola vez
npm run test:integration
unset DATABASE_URL_TEST
```

(Con una instalación local de PostgreSQL, cambia el puerto de la URL a `5432`.) `DATABASE_URL_TEST` debe estar **exportada en el
shell**: no se lee de `.env`.

> **Consentimiento explícito.** Prisma se niega a ejecutar `prisma db push --force-reset` cuando detecta que lo lanza
> un agente de IA (como un asistente de código) y exige el consentimiento expreso del usuario. Si usas un asistente para
> lanzar esta suite, tendrás que dárselo tú de forma explícita, sabiendo que la base indicada se vaciará; en tu propia
> terminal no hace falta.

### Qué ocurre al ejecutarla

1. `tests/db/globalSetup.js` lee `DATABASE_URL_TEST`.
   - **Sin ella**: imprime un aviso, no toca nada y los tests se marcan como omitidos
     (`describe.skip`): termina con código 0. Así `npm run test:integration` nunca rompe una máquina sin PostgreSQL.
   - **Con ella**: exige una URL de PostgreSQL cuyo **nombre de base contenga `test`**; si no, **aborta**
     con un mensaje (código de salida 1) antes de tocar nada. Después ejecuta
     `npx prisma db push --force-reset --skip-generate` (se usa `db push` y no `migrate deploy` porque la base de pruebas se recrea desde cero en cada ejecución; las migraciones reales viven en `prisma/migrations`).
2. `tests/setup/env.db.js` apunta `DATABASE_URL` a `DATABASE_URL_TEST`: la app y Prisma reales usan esa base.
3. Cada test llama a `limpiarBd(prisma)` (`TRUNCATE ... RESTART IDENTITY CASCADE`, con una segunda
   comprobación de `current_database()`; vacía también `clinica_especialidades` y `archivos`), crea sus datos con
   `tests/db/datos.js` (`prisma.<modelo>.create`, bcrypt coste 4) y cierra con `prisma.$disconnect()`.
4. Sin reloj falso: las fechas son `Date.now()` + varios días a una hora UTC fija. Un solo worker (`--runInBand`).

### Las 9 suites (80 tests)

| Archivo | Tests | Qué comprueba |
|---|---|---|
| `citas.concurrencia.db.test.js` | 5 | 2 `POST /api/citas` del personal (administrador y veterinario) lanzados con `Promise.all` para el mismo veterinario y horario → `[201, 409]` y **una sola cita** en la BD; 5 repeticiones con horarios distintos (el candado `pg_advisory_xact_lock` funciona) |
| `restricciones.db.test.js` | 4 | (a) `'consulta GENERAL'` duplicado → 409 `SERVICIO_DUPLICADO` (insensible a mayúsculas); (b) dos `servicio.create` iguales → `P2002`; (c) `servicio.delete` con citas → `P2003` y `DELETE /api/servicios/:id` → 409 `SERVICIO_CON_CITAS`; (d) `precio` 19.99 vuelve como número desde `numeric(10,2)` |
| `solicitudes.aceptar.concurrencia.db.test.js` | 16 | Con 5 repeticiones cada una: aceptar a la vez dos solicitudes solapadas (veterinario y administrador) → `[200, 409]` y una sola `CONFIRMADA`; aceptar a la vez **la misma** solicitud → un solo 200; dos clientes que piden el mismo hueco → `[201, 201]` (una `PENDIENTE` no ocupa el horario). Más 1 test: tras confirmar una de dos solapadas, un cliente que pide ese hueco recibe 409 `HORARIO_NO_DISPONIBLE` |
| `storage.bd.db.test.js` | 6 | Driver `bd`: los bytes guardados son exactamente los leídos (incluidos `0x00` y los 256 valores), la fila guarda `mime`, `tamano` y `contenido`, leer una clave inexistente da `null`, clave única (`P2002`, la primera fila se conserva), eliminar es idempotente y solo borra esa fila, y la migración de logos de disco a la BD conserva la clave y es idempotente |
| `tienda.concurrencia.db.test.js` | 4 | Dos pedidos se disputan la última unidad y se confirman a la vez (5 repeticiones): un 200 y un 409 `STOCK_INSUFICIENTE`, stock en 0 y nunca negativo; 5 pedidos para 2 unidades; doble cancelación del mismo pedido confirmado (el stock se devuelve una sola vez); 7 pedidos simultáneos del mismo cliente (solo 5 se crean) |
| `adopcion.concurrencia.db.test.js` | 4 | Dos solicitudes de la misma mascota aprobadas a la vez (5 repeticiones): un 200 y un 409 `MASCOTA_NO_DISPONIBLE`, la mascota queda ADOPTADA una vez y solo el ganador recibe la `Mascota`; la misma solicitud aprobada por dos usuarios; 3 solicitudes simultáneas del mismo cliente (una sola se crea); 6 fotos simultáneas (exactamente 4, con órdenes 0 a 3) |
| `horarios.restricciones.db.test.js` | 14 | La migración `horarios_veterinario`: sus 3 `CHECK` (día o fecha, día válido, libre o bloque), la FK `Restrict`, la API con tipos reales (columna `DATE`; guardar de nuevo reemplaza todo), 5 guardados simultáneos del mismo veterinario (candado `horario:<id>`: queda exactamente el horario de uno solo) y el 422 `FUERA_DE_HORARIO` para el cliente frente al personal que sí programa |
| `recomendaciones.restricciones.db.test.js` | 7 | La migración `recomendaciones`: su `CHECK` (título y contenido no vacíos), el enumerado de categorías y su orden, la FK `Restrict`, la API con tipos reales (el compañero no toca la recomendación de otro, el administrador sí) y la vista pública sin el autor |
| `tienda.restricciones.db.test.js` | 20 | Los 5 `CHECK` de la migración (stock y precio no negativos, cantidad positiva, precio de línea no negativo, edad entre 0 y 360), los únicos (nombre de producto por clínica, favorito por cliente y clínica) y las claves foráneas `Restrict`. Como la suite usa `db push`, que no crea los `CHECK`, el `beforeAll` aplica los `ALTER TABLE ... CHECK` leídos de la migración |

> **Estado de verificación:** las 9 suites (80 tests) se **ejecutaron contra una PostgreSQL 16 real y desechable y pasaron
> en verde** (las 2 últimas, el 2026-11-27). El job `backend-db` de `.github/workflows/ci.yml` las repite en GitHub contra un servicio `postgres:16`
> (`vetsaas_test`) y **pasó en verde el 2026-12-01**. Lo que la suite **no** cubre: el SQL de las migraciones
> (usa `db push`), el seed, ni el resto de consultas de los módulos, que solo se ejercitan con el fake.

## 6. Verificación manual de mutación

La cobertura no demuestra que las aserciones sirvan (con un 100 % de líneas, un test sin `expect` seguiría
"cubriendo" el código). La **mutación** es la técnica con la que se comprueba que los tests **detectan** un fallo: se
**rompe a propósito** el código de `src`, se ejecuta `npm test` y debe ponerse **en rojo** algún test; después se
**revierte** y vuelve a verde. Una mutación que ningún test detecta («sobrevive») indica un test que falta o una
aserción demasiado débil. `backend/` no es repositorio git, así que se revierte restaurando una copia.

Es una verificación **manual**: no forma parte de `npm test` ni de CI. Para no tocar `src`, la forma más segura es
trabajar sobre una **copia temporal** de `backend/` (con `node_modules` enlazado) y mutar allí.

```powershell
Copy-Item src\modules\servicios\servicio.service.js $env:TEMP\servicio.service.js.bak   # 1) copia
# 2) aplica la mutación de la tabla    3) npm test  -> debe fallar
Copy-Item $env:TEMP\servicio.service.js.bak src\modules\servicios\servicio.service.js    # 4) revierte
npm test                                                                                # 5) vuelve a verde
```

(En bash: `cp src/.../archivo.js /tmp/archivo.bak` y `cp /tmp/archivo.bak src/.../archivo.js`.)

| # | Mutación | Archivo y línea aproximada | Debe fallar |
|---|---|---|---|
| 1 | Quitar `clinicaId: tenantId` del `where` de `obtener` | `src/modules/servicios/servicio.service.js` ~52 (`findFirst({ where: { id, clinicaId: tenantId } })`) | Aislamiento: admin A sobre un servicio de B (`integration/servicios.test.js`) |
| 2 | Cambiar `lt` por `lte` en la consulta de solape | `src/modules/citas/cita.service.js` ~166 (`fechaHora: { lt: fechaFin }`) | Citas contiguas deben dar 201 (`integration/citas.crear.test.js`) |
| 3 | Quitar `serializeCita` en `listar` (devolver `citas` sin `.map`) | `src/modules/citas/cita.service.js` ~234 (`citas.map((c) => serializeCita(c, user))`) | El CLIENTE vería el enlace de reunión (`integration/citas.consulta.test.js`) |
| 4 | Eliminar `.strict()` de `crearServicioSchema` | `src/modules/servicios/servicio.schema.js` ~29 | `clinicaId` en el body debe dar 400 (`integration/servicios.test.js`) |
| 5 | Borrar el `$queryRaw` del candado | `src/modules/citas/cita.service.js` ~156 (`SELECT 1 FROM pg_advisory_xact_lock(...)`) | Aserción sobre `$calls.queryRaw` (`integration/citas.crear.test.js`) |
| 6 | Quitar `Number()` en `serializeServicio` | `src/modules/servicios/servicio.service.js` ~16 | `precio` debe ser numérico (`integration/servicios.test.js` y el contrato `integration/docs.contrato.test.js`; con BD real también `restricciones.db.test.js` caso d) |
| 7 | Añadir una ruta sin documentarla: `router.delete('/:id', authorize(ADMIN_CLINICA), (req, res) => res.sendStatus(204))` | `src/modules/citas/cita.routes.js` (junto a `router.get('/:id', ...)`) | Paridad rutas↔spec (`integration/docs.test.js`: "está documentada" y el guardián del total de operaciones) |
| 8 | Cambiar el status de un error: `new AppError(409, 'SERVICIO_DUPLICADO', ...)` → `400` en `duplicado()` | `src/modules/servicios/servicio.service.js` ~22 | Catálogo de errores frente al código (`unit/openapi.test.js`), el contrato (`integration/docs.contrato.test.js`) y `integration/servicios.test.js` |
| 9 | Cambiar un enum en el spec: en `NombreIcono`, `enum: [...ICONOS]` → `enum: ICONOS.filter((i) => i !== 'Dog')` | `src/docs/openapi/componentes.js` ~218 | Enums del spec = constantes (`unit/openapi.test.js`) y el contrato de `GET /servicios/iconos` (`integration/docs.contrato.test.js`) |
| 10 | Cambiar un límite en el spec: `maxLength: 80` → `100` en `nombre` de `ServicioCrear` | `src/docs/openapi/componentes.js` ~264 | Paridad spec ↔ Zod (`unit/openapi.test.js`) |
| 11 | Ampliar los roles de una ruta: `authorize(ADMIN_CLINICA)` → `authorize(ADMIN_CLINICA, VETERINARIO)` en el `router.post('/', ...)` | `src/modules/servicios/servicio.routes.js` | Roles `x-roles` frente a `authorize` (`integration/docs.test.js`) y `integration/servicios.test.js` |
| 12 | Filtrar el hash: añadir `password: usuario.password` al objeto que devuelve `serializeUsuario` | `src/modules/auth/auth.service.js` ~52 | `Usuario` es un esquema cerrado: el contrato de `POST /auth/login` (`integration/docs.contrato.test.js`) y los tests de que no se filtra el password (`integration/auth.test.js`) |
| 13 | Quitar el dueño del `where` de una mascota: `buscar({ id, usuarioId: user.id })` → `buscar({ id })` en `obtener` (o `usuarioId` de `listar`/`actualizar`/`eliminar`) | `src/modules/mascotas/mascota.service.js` | Aislamiento entre dueños: otro cliente debe recibir 404 (`integration/mascotas.test.js`; en Postman, `08.11`) |
| 14 | Quitar la comprobación de citas del personal: borrar `if (!cita) throw noEncontrada();` | `src/modules/mascotas/mascota.service.js` (`obtener`) | El personal solo ve mascotas con citas en su clínica (`integration/mascotas.test.js`; en Postman, `08.18`) |
| 15 | Quitar `estado: ESTADO_CLINICA.ACTIVA` de la búsqueda de cercanas (o de `obtenerPorSlug`) | `src/modules/clinicas/clinica.service.js` | Una clínica suspendida no aparece en el catálogo público (`integration/clinicas.publico.test.js`; en Postman, `11.17` y `11.18`) |
| 16 | Cambiar `distancia <= radioKm` por `<` en el filtro por radio | `src/modules/clinicas/clinica.service.js` (`buscarCercanas`) | El límite del radio es inclusivo (`integration/clinicas.publico.test.js`) |
| 17 | Declarar `router.get('/:slug', ...)` antes de `router.get('/cercanas', ...)` | `src/modules/clinicas/clinica.public.routes.js` | `cercanas` se interpretaría como un slug (`integration/clinicas.publico.test.js`; en Postman, `09.4` a `09.11`) |
| 18 | Aplicar `slice(0, LIMITE_CERCANAS)` antes del filtro por icono | `src/modules/clinicas/clinica.service.js` | Resultado lejano con el icono pedido que dejan fuera las cercanas sin él (`integration/clinicas.publico.test.js`) |
| 19 | Quitar `select: USUARIO_SELECT` al crear el administrador (el `create` devolvería la fila entera y no el perfil acotado) | `src/modules/clinicas/clinica.service.js` (`crear`) | `integration/clinicas.admin.test.js` (alta correcta: el administrador debe salir sin contraseña y con su clínica) |
| 20 | Quitar el `Number()` de `latitud`/`longitud` en `serializeClinica` | `src/modules/clinicas/clinica.service.js` | Las coordenadas deben ser números (`integration/clinicas.*.test.js`, el contrato `integration/docs.contrato.test.js`; en Postman, `10.1`, `11.1` y `11.7`) |
| 21 | Quitar `clinicaId: tenantId` del `findFirst` de `citaDeLaClinica` (la cita se buscaría sin acotar por clínica al registrar o editar una historia) | `src/modules/historias/historia.service.js` (`citaDeLaClinica`) | Una cita de otra clínica debe dar 404 `CITA_NO_ENCONTRADA` (`integration/historias.test.js`) |
| 22 | Quitar la comprobación del veterinario asignado: `if (cita.veterinarioId !== user.id) {` → `if (false) {` | `src/modules/historias/historia.rules.js` (`puedeRegistrarHistoria`) | Otro veterinario debe recibir 403 `NO_ES_VETERINARIO_ASIGNADO` (`unit/historia.rules.test.js`, `integration/historias.test.js`; en Postman, `13.6` y `13.18`) |
| 23 | Cambiar `>=` por `>` en la ventana de edición (`aMs(ahora) >= aMs(editableHasta(historia))`) | `src/modules/historias/historia.rules.js` (`puedeEditarHistoria`) | A las 72 h exactas ya no se puede editar (`unit/historia.rules.test.js` y `integration/historias.test.js`, con el reloj en el límite). Postman no lo ve: no puede esperar 72 h |
| 24 | Quitar el filtro `COMPLETADA` del cliente: `return cita.estado === ESTADO_CITA.COMPLETADA;` → `return true;` en `puedeVerHistoria` (lectura) y `filtroCita = { mascotaId, estado: ESTADO_CITA.COMPLETADA }` → `{ mascotaId }` en `historialMascota` (historial). Son dos mutaciones: aplícalas por separado | `src/modules/historias/historia.rules.js` y `src/modules/historias/historia.service.js` | El cliente no ve un borrador del veterinario (`unit/historia.rules.test.js`, `integration/historias.test.js`; en Postman, `13.14` la primera y `13.15` la segunda) |
| 25 | Quitar `rol: ROLES.VETERINARIO` de `dondeVeterinario` | `src/modules/veterinarios/veterinario.service.js` | Un id de administrador o de cliente debe dar 404 `VETERINARIO_NO_ENCONTRADO` (`integration/veterinarios.test.js`; en Postman, `12.17`) |
| 26 | Quitar el bloqueo por citas pendientes: `if (citasPendientes > 0) {` → `if (false) {` | `src/modules/veterinarios/veterinario.service.js` (`cambiarEstado`) | Desactivar con citas `PENDIENTE`, `CONFIRMADA` o `EN_CURSO` debe dar 409 (`integration/veterinarios.test.js`; en Postman, `12.33`) |
| 27 | Devolver el usuario sin `select` ni serializador (`return usuario;` en `serializeVeterinario` y sin `select: VETERINARIO_SELECT`) | `src/modules/veterinarios/veterinario.service.js` | La respuesta no puede incluir `password` (`integration/veterinarios.test.js`; en Postman, `12.12`, `12.20` y `12.35`) |

Las líneas son aproximadas y cambian si se edita el archivo (tras las mejoras v2 algunas se desplazaron): busca la expresión indicada. La mutación 5
solo la detecta el fake (verifica que el candado **se invoca**); que **funcione** lo prueba
`citas.concurrencia.db.test.js` con PostgreSQL real.

Las mutaciones 7 a 12 ejercitan las pruebas de la documentación ([sección 7](#7-pruebas-de-la-documentación-swagger)):
la 9 y la 10 se aplican sobre el propio spec (`src/docs/openapi`) y se revierten igual que las demás. Las
mutaciones 13 a 20 son las de los módulos de mascotas y clínicas y las 21 a 27, las de la historia clínica y los veterinarios
(la 24 son dos cambios distintos, así que cada una debe poner un test en rojo por separado).

La colección Postman también detecta algunas de ellas contra la API real: para probarlo **no modifiques `src` del
repositorio**; trabaja sobre una **copia** de `backend/` (con `node_modules` enlazado), aplica la mutación allí y ejecuta
`node postman/probar-con-fake.js` en la copia (comprobado con las mutaciones 13, 14, 15, 17 y 20: fallan `08.11`, `08.18`, `11.18`, `09.4` a `09.11` y `10.1`/`11.1`/`11.7`
respectivamente), y con las 22, 24, 25, 26 y 27 de la tabla (fallan `13.6` y `13.18`; `13.14`; `13.15`; `12.17`; `12.33`; `12.12`, `12.20` y `12.35`), además de una mutación de `PATCH /auth/password` que no guarda la contraseña nueva (fallan `12.29`, `12.30` y `12.39`).

### Mutaciones aplicadas en las mejoras v2 y en el endurecimiento

Las partes añadidas después de la tabla anterior se verificaron con el mismo método, sobre una copia temporal de
`backend/` y con scripts que **no están en el repositorio**. Todas las mutaciones fueron **detectadas** por al menos un
test (ninguna sobrevivió). Qué se rompió y quién lo detecta:

| Área | Mutaciones (se rompe...) | Lo detectan |
|---|---|---|
| Logo y almacenamiento | `detectarTipoImagen` sin magic bytes (un SVG pasa como PNG); fiarse del `mimetype` declarado; sin límite de tamaño; el driver `local` admite `../`; al reemplazar no se borra el logo anterior; se sirve el logo de una clínica suspendida; se quitan `nosniff` o la CSP del logo; `Cache-Control` sin `immutable`; el logo se sube con el tenant equivocado, lo sube un veterinario o el multipart se procesa antes de autenticar; se admiten campos de texto en el multipart; `DELETE` no idempotente; un `logoUrl` no limpia la clave; el archivo nuevo queda huérfano si falla la BD; se expone `logoClave` | `integration/clinicas.logo.test.js`, `unit/clinica.rules.test.js`, `unit/subirArchivo.test.js`, `unit/storage.test.js` |
| Límite de intentos | El límite cuenta también los logins correctos; la clave es solo la IP; sin `Retry-After`; el 429 revela si el correo existe; se ignora la ventana; el cambio de contraseña sin límite; el registro sin su multiplicador; el límite se aplica antes de validar | `integration/auth.limite.test.js`, `unit/limiteIntentos.test.js` |
| `helmet`, `TRUST_PROXY` y cabeceras | Sin `helmet`; `helmet` pisa la CSP o la CORP del logo; la CSP de `/api/docs` deja de ser estricta; sin `trust proxy` o con `true` (se puede falsear la IP); un `X-Request-Id` entrante sin validar | `integration/seguridad.cabeceras.test.js`, `integration/auth.limite.test.js`, `unit/requestLogger.test.js` |
| Registros | El logger serializa cabeceras, imprime todo o no censura contraseñas; el manejador de errores no registra los 5xx | `unit/logger.test.js`, `integration/logs.http.test.js`, `integration/app.test.js` |

### Mutaciones aplicadas en los módulos nuevos (2026-12-04)

25 mutaciones en el backend, sobre una copia temporal de `backend/`, corriendo las pruebas de cada módulo (antes de
mutar estaban en verde). **Las 25 fueron detectadas.** No se mutaron el frontend ni los candados de concurrencia.

| Área | Mutaciones (se rompe...) | Lo detectan |
|---|---|---|
| Pedidos (4) | El personal ve pedidos de otras clínicas; confirmar no descuenta stock; cancelar no lo devuelve; se admite un pendiente más que el tope | `integration/pedidos.test.js` |
| Productos (4) | Se borra un producto con pedidos; el catálogo público muestra inactivos; `GET /productos/:id` da el de otra clínica; `PUT` admite un nombre repetido | `integration/productos.test.js` |
| Adopciones (3) | El catálogo público muestra adoptadas; se admite una foto más que el tope; se borra una mascota con solicitudes | `integration/adopciones.test.js` |
| Solicitudes de adopción (3) | Aprobar no crea la mascota del adoptante; se admiten duplicadas; se aprueba una mascota ya adoptada | `integration/solicitudesAdopcion.test.js` |
| Favoritos (3) | Aparecen clínicas suspendidas; quitar afecta a todos los clientes; el listado no tiene tope | `integration/favoritos.test.js` |
| Horarios (5) | Un veterinario edita el horario de otro; una cita se pasa 15 min del bloque; se guardan fechas pasadas; el cliente reserva fuera de horario; se publica la disponibilidad de un veterinario inactivo | `integration/disponibilidad.test.js` |
| Recomendaciones (3) | Un veterinario edita las ajenas; la vista pública muestra las ocultas; el panel lista las de otras clínicas | `integration/recomendaciones.test.js` |

En Windows, encadenar muchas veces la suite completa agota los puertos (`EADDRINUSE`) y hace que todo parezca
detectado: corre solo las pruebas del módulo mutado y comprueba que los fallos sean de aserciones.

## 7. Pruebas de la documentación Swagger

La API se documenta con un spec OpenAPI 3.0.3 escrito a mano (`src/docs/openapi`) y publicado en `/api/docs`
(Swagger UI) y `/api/docs.json`. Para que **lo documentado no se desincronice de lo que el código hace**, el
spec importa de `src/constants/*` y de `cita.rules.js` todo lo que puede cambiar, y estas pruebas (incluidas
en `npm test`, sin base de datos) comparan el spec con el código por cuatro lados:

| Archivo | Qué garantiza |
|---|---|
| `unit/openapi.test.js` | **Validez del spec y paridad con el código fuente.** El documento es OpenAPI válido (`swagger-parser`) y serializable; cabecera, seguridad `bearerAuth` y tags; cada operación tiene `summary`, `operationId` único y las públicas llevan `security: []`; **todos los ejemplos del spec cumplen sus propios esquemas** (Ajv); el **catálogo de errores frente al código** (cada `AppError` / `denegar` / `fail` del código fuente está en `CATALOGO_ERRORES` con ese status y viceversa); la **paridad con Zod** (campos, requeridos, `strict`, longitudes, enums y rangos de los cuerpos y de la query frente a `*.schema.js`); los enums (`ICONOS`, estados, modalidades) y la tabla de transiciones generada desde `TRANSICIONES`; y los helpers de `src/docs/openapi/utils.js`. No carga Express ni Prisma. |
| `integration/docs.test.js` (con `helpers/rutasExpress.js`) | **Paridad rutas de Express ↔ spec**, en ambos sentidos (`listarRutas(app)` recorre el router real): ninguna ruta sin documentar ni operación documentada que no exista; los **roles** de `x-roles` frente al `authorize` real (un rol no listado recibe 403 `ROL_NO_PERMITIDO`); que las operaciones públicas lo sean de verdad y las demás pidan token; `GET /api/docs.json` (JSON crudo), Swagger UI y sus estáticos; y `DOCS_ENABLED` / `DOCS_SERVER_URL` con copias aisladas de la app. |
| `integration/docs.contrato.test.js` (con `helpers/contrato.js`) | **Contrato con respuestas reales.** Peticiones HTTP a la app (sobre el fake de Prisma) cuyas respuestas se validan contra lo que el spec documenta para esa operación: el **status está documentado**, el cuerpo cumple el **schema** (Ajv) y, en los errores, `error.code` es una de las claves de `examples` de esa respuesta; los 204 no llevan cuerpo. Cubre todas las operaciones del spec (un guardián falla si alguna no tiene test de contrato) con sus casos de éxito y de error. Incluye casos negativos del **propio validador** (campo con tipo incorrecto, campo requerido ausente, campo extra en `Usuario`, status o `error.code` no documentados, 204 con cuerpo) y casos de **deriva simulada** (un spec alterado o un servicio alterado con un spy) para demostrar que el contrato detecta el cambio. |

`helpers/rutasExpress.js` y `helpers/contrato.js` son helpers de estas pruebas. `rutasExpress.js` depende de
internos de Express 4 (`app._router.stack`, `layer.regexp`): si una actualización de Express los cambia, falla con
un mensaje explícito en vez de devolver una lista incompleta. `contrato.js` también valida las respuestas binarias (`image/*`, como el logo) y las peticiones `multipart/form-data`. Expone `crearValidador(spec)`, que
devuelve `validarRespuesta(metodo, rutaSpec, res)` y `validarContraComponente(nombre, cuerpo)`; un fallo lanza
un error que dice método, ruta, status y los errores de Ajv resumidos.

### Qué deriva detecta cada prueba

| Si alguien... | Lo detecta |
|---|---|
| Añade una ruta en Express sin documentarla, o documenta una operación que no existe | `integration/docs.test.js` (paridad de rutas) |
| Cambia los roles de un `authorize` sin actualizar el spec (o al revés) | `integration/docs.test.js` (roles) |
| Añade un `AppError` / `denegar` / `fail` con un código o status que el catálogo no tiene | `unit/openapi.test.js` (catálogo frente al código) |
| Cambia un campo, límite (`maxLength`, `min`...), enum o `strict` en un esquema Zod, o el límite equivalente en el spec | `unit/openapi.test.js` (paridad con Zod y enums) |
| Cambia la forma de una respuesta (tipo de un campo, campo requerido, campo extra en `Usuario`) o su status o `error.code` | `integration/docs.contrato.test.js` |
| Rompe el documento (referencia sin resolver, ejemplo que no cumple su esquema) | `unit/openapi.test.js` (validez y ejemplos) |
| Cambia el **texto** de una regla en el código (p. ej. una frase de una descripción escrita a mano) | **Nadie**: la deriva semántica no se detecta |

### Qué no garantizan

- **Los esquemas de respuesta son abiertos** (solo `Usuario` lleva `additionalProperties: false`): Ajv no detecta un campo
  *nuevo* que el código empiece a devolver en `Servicio`, `Cita`, etc. `docs.contrato.test.js` lo compensa con una
  comprobación de claves en las entidades principales, pero no en todas las respuestas.
- **Los contratos se comprueban contra el fake de Prisma**, no contra PostgreSQL real (tipos y formatos de fecha, `Decimal`).
- **Casos representativos, no exhaustivos:** hay al menos una respuesta de contrato por operación y por cada código de error
  que el código sabe producir fácilmente; algunas ramas (p. ej. 409 `CONFLICTO_ESTADO`, que exige concurrencia) tienen su
  propio test en `integration/citas.estado.test.js` pero no uno de contrato.
- **No se prueba el navegador:** que Swagger UI se vea bien, que *Authorize* y *Try it out* funcionen, ni la importación en
  Postman. Eso es revisión manual (ver el README del backend).

## 7b. Pruebas del chatbot (REST y Socket.io)

El asistente virtual (`src/modules/chatbot/`) se prueba por capas, todas dentro de `npm test` y sin base de datos:

| Archivo | Qué garantiza |
|---|---|
| `unit/chatbot.normalizar.test.js`, `unit/chatbot.motor.test.js` | **Motor de reglas puro.** Normalización (tildes, mayúsculas, texto de 500 caracteres, control y emojis), clasificación por rol con muchas frases (sinónimos, raíces, frases, prioridad del consejo médico, umbrales, empates), entradas hostiles que nunca se repiten en la respuesta, que **toda sugerencia del catálogo se clasifica** a una intención válida para su rol y que las acciones solo usan rutas de la lista blanca. |
| `unit/chatbot.limitador.test.js` | Límite de mensajes por clave: cupo, ventana con reloj inyectado, `reiniciar` y purga. |
| `unit/chatbot.schema.test.js` | Esquemas Zod (`strict`, 1 a 500 caracteres, `trim`, slug e identificador de correlación). |
| `unit/sesion.test.js` | `resolverSesion(token)`: la misma resolución de sesión (firma, expiración, usuario activo, clínica suspendida) que usan el middleware `authenticate` y el *handshake* del chat. |
| `integration/chatbot.service.test.js` | **Aislamiento** con el motor real sobre el fake: un cliente ve los servicios de la clínica que indica y nunca los de otra, solo sus mascotas y sus citas; un veterinario solo las suyas y un administrador las de su clínica; el personal ignora un `clinicaSlug` ajeno; clínica inexistente o suspendida es 404; el cupo da 429 en el mensaje siguiente al máximo y se consume **antes** de resolver la clínica. |
| `integration/chatbot.rest.test.js` | Las dos rutas REST por la app completa: los 4 roles pasan, validación, 401/404/429 y errores internos. |
| `integration/chat.socket.test.js` (con `helpers/socket.js`) | **Capa Socket.io contra un servidor efímero real** (puerto 0, solo `127.0.0.1`): errores de *handshake* (`TOKEN_INVALIDO`, `USUARIO_INACTIVO`, `CLINICA_SUSPENDIDA`, `DEMASIADAS_CONEXIONES`), bienvenida con y sin slug, mensaje con ack y secuencia `chat:escribiendo`, validación, límite de mensajes, límite de conexiones y su liberación al desconectar, usuario desactivado a mitad de conversación (`chat:error` y desconexión), error interno sin tumbar el proceso y mensajes sin ack ignorados. Usa relojes reales (nunca `reloj.js`). |

`helpers/socket.js` es el ayudante de las pruebas del chat: `levantar(opciones)` crea `http.createServer(app)`, escucha en un puerto libre y engancha `crearServidorChat` (devuelve `url` y `urlBase`); `conectar(url, auth)` abre un cliente de `socket.io-client` (solo WebSocket, sin reconexión, con timeout de 2 s) con sus receptores ya registrados —`bienvenida`, `escribiendo`, `errores`, `eventos`— y rechaza con `err.data.code` si el servidor lo rechaza; `emitir(socket, payload)` envía `chat:mensaje` y espera el ack; `cerrarTodo()` (en `afterEach`) desconecta los clientes y cierra los servidores. El test que lo use debe haber hecho antes `jest.mock` de `src/config/prisma` con el fake.

**Fuera de Jest:** `npm run chat:test` (`postman/probar-chat.js`) repite lo esencial —login, conexión con `clinicaSlug`, bienvenida, cinco mensajes, el límite de mensajes, la revalidación de la sesión y la conexión sin token— a través de **el mismo servidor de prueba que usa Postman**, y `npm run postman:test` lo ejecuta antes de Newman. La carpeta `14 Chatbot` de la colección cubre el respaldo REST.

## 7c. Pruebas de las mejoras v2 y del endurecimiento

Todas dentro de `npm test` y sin base de datos (sobre el fake de Prisma), salvo lo indicado:

| Archivo | Qué garantiza |
|---|---|
| `unit/cita.rules.test.js` | Transiciones de estado con `RECHAZADA`, `entraEnBloqueo`, `marcarConflictos`, `estadoInicialPorRol` y el enmascarado del correo (umbral 95/95/100/95) |
| `integration/citas.solicitudes.test.js` | Solicitud del cliente (`PENDIENTE`, no ocupa horario), bandeja y resumen por rol, `leida`, `enConflicto` y `vencida`, aceptar (revalida el horario; dos aceptaciones simultáneas: una 200 y otra 409), rechazar con motivo, solicitud vencida (422: se puede rechazar pero no aceptar) y que el personal ya no cancela una `PENDIENTE` (`SOLICITUD_DUPLICADA` se prueba en `citas.crear` y `CONFLICTO_ESTADO` en `citas.estado`) |
| `integration/citas.staff.test.js` | Cita programada por el administrador o el veterinario (`CONFIRMADA`, origen `CLINICA`), el veterinario solo para sí mismo, mascota de un paciente de la clínica y solape con una confirmada |
| `integration/pacientes.test.js` | Listado de la clínica (correo enmascarado, sin teléfono), filtro por nombre, búsqueda por correo exacto, 404/400/403 y aislamiento entre clínicas |
| `unit/busqueda.rules.test.js`, `unit/etiquetas.test.js`, `integration/clinicas.busqueda.test.js` | Interpretación determinista de la necesidad (sinónimos, raíces, frases, máximo 3 etiquetas, chips con prioridad), catálogo de 18 etiquetas, relevancia, orden, ubicación, `sinInterpretacion` y parámetros inválidos |
| `integration/clinicas.especialidades.test.js` | Definir y leer especialidades (máximo 5, sin repetidas, solo del catálogo), roles y aislamiento |
| `integration/clinicas.logo.test.js`, `unit/storage.test.js`, `unit/subirArchivo.test.js`, `unit/migrarLogos.test.js` | Subida (tipo por magic bytes, 1 MiB, un solo campo, roles, multipart tras autorizar), descarga con cabeceras de seguridad, reemplazo y borrado, los tres drivers (incluido el path traversal del `local`) y el script de migración de logos |
| `integration/auth.limite.test.js`, `unit/limiteIntentos.test.js` | 429 `DEMASIADOS_INTENTOS` con `Retry-After` tras los intentos fallidos de login, registro y cambio de contraseña (por IP y correo), que los correctos no cuentan y el efecto de `TRUST_PROXY` (con `helpers/appAislada.js`) |
| `integration/seguridad.cabeceras.test.js` | Cabeceras de `helmet` en la API, CSP del logo y de `/api/docs` y `X-Request-Id` |
| `unit/logger.test.js`, `unit/requestLogger.test.js`, `integration/logs.http.test.js` | Los registros nunca contienen contraseñas, tokens, `Authorization` ni cookies; nivel según el estado y `LOG_LEVEL` (con `helpers/logs.js`) |
| `unit/env.test.js` | Valores por defecto y validación de `STORAGE_DRIVER`, `UPLOADS_DIR`, `LOGIN_*`, `TRUST_PROXY` y `LOG_LEVEL` |

### Helpers nuevos

- `helpers/appAislada.js` — `crearAppAislada(variables)` devuelve una **copia aislada** de la app (y de su Prisma falso, su logger y sus límites) cargada con variables de entorno a medida (`LOGIN_MAX_INTENTOS`, `TRUST_PROXY`, `LOG_LEVEL`...), para probar configuraciones que se leen al cargar los módulos. Simula `dotenv` para que el resultado no dependa del `.env` de quien ejecuta los tests.
- `helpers/logs.js` — `espiarErrores()` espía `logger.error` aunque `LOG_LEVEL=silent` (valor de `tests/setup/env.js`), para comprobar qué se registra sin imprimir nada.
- `helpers/imagenes.js` — PNG (1x1 real), JPEG y WebP válidos, y binarios que deben rechazarse (SVG con `<script>`, GIF, texto renombrado `.png`, un RIFF que no es WebP), más un generador de PNG de un tamaño dado para probar el límite de 1 MiB.

### Paridad (tests que fallan si algo no coincide)

Además de las pruebas de la [sección 7](#7-pruebas-de-la-documentación-swagger), hay comprobaciones de paridad que obligan a mantener juntas las piezas: rutas de Express ↔ spec OpenAPI (en ambos sentidos, 86 operaciones), esquemas Zod ↔ límites del spec, `AppError` del código ↔ catálogo de errores, roles de `authorize` ↔ `x-roles`, constantes (`ICONOS`, estados, etiquetas) ↔ enums del spec, colección Postman ↔ generador ↔ spec (cada operación tiene su request) ↔ seed, y el seed ↔ las cuentas del entorno de Postman. Por eso, si añades o cambias un endpoint hay que actualizar a la vez Zod, el spec, el catálogo de errores y los tests.

## 8. Trazabilidad con los requisitos del enunciado

Los casos son los del plan §5 (`docs/PLAN_PRUEBAS.md`). Todos los archivos de `integration/` usan la app
real con el fake de Prisma; los de `unit/` prueban funciones puras.

### Caso exitoso

| Módulo | Casos | Archivo |
|---|---|---|
| Auth | Registro 201 (rol `CLIENTE`, `clinicaId: null`, email normalizado, token, sin password); login 200 con JWT `{sub, rol, clinicaId}`; `/me` 200 con rol y clínica leídos de la BD | `integration/auth.test.js` |
| Servicios | Listado de la clínica (orden por nombre, `precio` numérico, `?activo`); alta 201 con valores por defecto; `PUT` reemplaza; `PATCH estado`; `DELETE` 204 sin citas; catálogo público; `GET /iconos` | `integration/servicios.test.js` |
| Mascotas | Alta 201, listado del dueño (ordenado), `GET /:id`, `PUT` (reemplazo: lo omitido queda en `null`) y `DELETE` 204; el personal lee una mascota con citas en su clínica | `integration/mascotas.test.js` |
| Clínicas | Clínica por slug, veterinarios activos, búsqueda de cercanas (distancia, radio por defecto, límite, icono, antimeridiano y polos); `GET /clinicas/mia`, marca parcial, listado, alta con su administrador (el login posterior funciona) y suspender/reactivar | `integration/clinicas.publico.test.js`, `integration/clinicas.admin.test.js`, `unit/clinica.rules.test.js` |
| Citas | Reserva presencial 201 y virtual con enlace; consulta por rol y rango; `GET /:id`; transiciones de estado (confirmar, iniciar, completar, cancelar, no asistió); `iniciar-virtual` dentro de la ventana | `integration/citas.crear.test.js`, `citas.consulta.test.js`, `citas.estado.test.js` |
| Veterinarios | Listado del equipo (activos e inactivos, por nombre, `meta.total`); alta 201 sin `password` y con login posterior y aparición en el catálogo público; `GET /:id`; `PUT` (reemplazo: `telefono` omitido queda en `null`; con `password` restablece la contraseña y sin ella la conserva); `PATCH estado` (desactivar, activar y repetir el mismo estado) | `integration/veterinarios.test.js` |
| Cambio de contraseña | `PATCH /auth/password`: la nueva funciona en el login y la antigua da 401; responde con el perfil del usuario | `integration/auth.password.test.js` |
| Historia clínica | Registrar (cita `EN_CURSO` o `COMPLETADA`), editar (reemplazo), leer con cada rol permitido e historial de una mascota (orden por fecha de la cita, solo `COMPLETADA` para el cliente) | `integration/historias.test.js`, `unit/historia.rules.test.js` |
| Solicitudes y citas del personal | El cliente crea una solicitud `PENDIENTE`; el personal acepta (200), rechaza con motivo y programa citas `CONFIRMADA`; bandeja y resumen | `integration/citas.solicitudes.test.js`, `integration/citas.staff.test.js` |
| Pacientes | Listado de la clínica y búsqueda por correo exacto (nombre, correo enmascarado y mascotas) | `integration/pacientes.test.js` |
| Búsqueda y especialidades | Búsqueda por texto y por chips, relevancia, ubicación; definir especialidades; etiqueta de un servicio | `integration/clinicas.busqueda.test.js`, `integration/clinicas.especialidades.test.js`, `unit/busqueda.rules.test.js` |
| Logo y plantilla | Subir, descargar, reemplazar y borrar el logo; elegir la plantilla de la ficha | `integration/clinicas.logo.test.js`, `integration/clinicas.admin.test.js` |
| Transversal | `GET /api/health` 200; seed idempotente y datos válidos | `integration/app.test.js`, `unit/seed.test.js` |

### Errores de validación

| Módulo | Casos | Archivo |
|---|---|---|
| Auth | Body con `rol` (400); contraseña de 7 caracteres (400) | `integration/auth.test.js` |
| Mascotas | Fecha de nacimiento futura, inexistente o con formato erróneo; campo extra (`usuarioId`); nombre vacío; especie demasiado larga | `integration/mascotas.test.js` |
| Clínicas | Query de cercanas (latitud/longitud fuera de rango, ausentes, vacías o no numéricas, radio fuera de 1 a 50, icono inexistente); slug inválido; marca vacía, con color o URL inválidos o con `clinicaId`; alta con datos inválidos o sin slug generable; estado inválido | `integration/clinicas.publico.test.js`, `integration/clinicas.admin.test.js` |
| Servicios | Icono `'Unicorn'`; `duracionMin` 7 / 500 / 2.5; `precio` −1 / 1.234; nombre de 1 carácter; `clinicaId` en el body (`.strict()`); `?activo=x`; `PATCH` con body vacío; `clinicaId` no UUID en el catálogo público; límites válidos (5, 480, precio 0 y 19.99) | `integration/servicios.test.js` |
| Citas | Fecha pasada, +10 min o +91 días → 422 `FECHA_INVALIDA` (+89 días → 201); cliente sin `clinicaId`; recomendados: body vacío, fecha sin offset, `2026-02-31`, modalidad inválida, campo extra → 400; consulta con query inválida o `desde >= hasta` → 400; `PATCH estado` con body inválido → 400 | `integration/citas.crear.test.js`, `citas.consulta.test.js`, `citas.estado.test.js` |
| Veterinarios | `rol` o `clinicaId` en el body (`.strict()`), correo inválido, contraseña de 7 caracteres, id que no es UUID; la tabla no cambia tras un 400 | `integration/veterinarios.test.js` |
| Cambio de contraseña | Contraseña actual incorrecta y nueva igual a la actual (400 con `details` por campo: es 400 y no 401 a propósito, porque el frontend cierra la sesión ante un 401), nueva de 7 caracteres y campos extra | `integration/auth.password.test.js` |
| Historia clínica | Diagnóstico demasiado corto o largo, `citaId` en el body, UUID inválido en la ruta | `integration/historias.test.js` |
| Solicitudes, pacientes y búsqueda | `RECHAZADA` sin motivo (o de menos de 5 caracteres), `veterinarioId` que no es UUID, correo mal formado, `q` y `etiquetas` ausentes, etiqueta desconocida o repetida, más de 5 etiquetas, `lat` sin `lng`, especialidades repetidas o fuera del catálogo | `integration/citas.solicitudes.test.js`, `integration/pacientes.test.js`, `integration/clinicas.busqueda.test.js`, `integration/clinicas.especialidades.test.js` |
| Logo | Sin archivo, campo con otro nombre, más de 1 MiB (413), SVG, GIF o texto renombrado (415), UUID inválido al descargar | `integration/clinicas.logo.test.js` |
| Transversal | JSON roto → 400 `JSON_INVALIDO`; body array → 400; body de 101 kb → 413; `validate` y `ZodError → VALIDATION_ERROR` | `integration/app.test.js`, `unit/middlewares.test.js`, `unit/errorHandler.test.js` |

### Accesos no autorizados

| Módulo | Casos | Archivo |
|---|---|---|
| Auth | `/me` sin token, firma errónea, token expirado o `sub` no UUID → 401 `TOKEN_INVALIDO`; usuario inactivo 401 `USUARIO_INACTIVO`; clínica suspendida 403; login: credenciales incorrectas 401 con el mismo mensaje para email inexistente y contraseña errónea, usuario inactivo 403 `USUARIO_INACTIVO`, clínica suspendida 403 `CLINICA_SUSPENDIDA` | `integration/auth.test.js` |
| Servicios | Sin token 401; cliente y superAdmin 403 `ROL_NO_PERMITIDO`; vet y cliente 403 en alta; **aislamiento**: admin A recibe 404 `SERVICIO_NO_ENCONTRADO` con GET/PUT/PATCH/DELETE sobre un servicio de B y la fila de B queda intacta | `integration/servicios.test.js` |
| Citas | Admin A con `clinicaId` de B → 403 `TENANT_MISMATCH`; vet y superAdmin 403 `ROL_NO_PERMITIDO` al reservar; alcance por rol en el listado (admin solo su clínica, vet solo las suyas, cliente solo las de sus mascotas); `GET /:id` de otro tenant, de otro vet o de otro cliente → 404 `CITA_NO_ENCONTRADA`; estado: cliente no confirma (403), otro vet 403 `NO_ES_VETERINARIO_ASIGNADO`, admin B 404, superAdmin 403; `iniciar-virtual`: otro vet 403, vet de B 404, admin/cliente 403 | `integration/citas.crear.test.js`, `citas.consulta.test.js`, `citas.estado.test.js` |
| Mascotas | **Aislamiento entre dueños**: otro cliente recibe 404 `MASCOTA_NO_ENCONTRADA` con GET/PUT/DELETE y la fila queda intacta; el personal de otra clínica o sin citas también 404; personal y superadministrador en el alta/edición/borrado y el superadministrador en la lectura: 403 | `integration/mascotas.test.js` |
| Clínicas | `/clinicas/mia`: cliente y superadministrador 403, clínica suspendida 403 `CLINICA_SUSPENDIDA`; marca: veterinario 403 y un administrador no altera la clínica de otro; `GET/POST /clinicas` y `PATCH /:id/estado`: solo el superadministrador | `integration/clinicas.admin.test.js` |
| Veterinarios | **Aislamiento**: el administrador de otra clínica recibe 404 `VETERINARIO_NO_ENCONTRADO` con GET/PUT/PATCH (y un id de administrador o de cliente también: nunca 403) y la tabla queda intacta; veterinario, cliente y superadministrador 403 `ROL_NO_PERMITIDO`; clínica suspendida 403 | `integration/veterinarios.test.js` |
| Cambio de contraseña | Sin token 401; usuario que desaparece entre `authenticate` y el servicio 401 | `integration/auth.password.test.js` |
| Solicitudes, pacientes y logo | Bandeja, resumen y pacientes solo para el personal (cliente y superadministrador 403); solo el veterinario asignado marca como leída y las solicitudes de otra clínica dan 404; solo el administrador sube o borra el logo (veterinario y cliente 403, sin token 401) y nadie puede tocar el de otra clínica | `integration/citas.solicitudes.test.js`, `integration/pacientes.test.js`, `integration/clinicas.logo.test.js` |
| Historia clínica | Solo el veterinario asignado escribe (otro veterinario 403 `NO_ES_VETERINARIO_ASIGNADO`, administrador y cliente 403 `ROL_NO_PERMITIDO`); la cita de otra clínica 404; el superadministrador no accede (403); el cliente solo lee con la cita `COMPLETADA` (antes 404 `HISTORIA_NO_ENCONTRADA`), el de otro dueño y el personal ajeno 404; historial de una mascota ajena 404 `MASCOTA_NO_ENCONTRADA` | `integration/historias.test.js` |
| Transversal | `authorize` (401/403), `tenantScope` (`SIN_CLINICA`), `assertTenant`; permisos por rol de las transiciones | `unit/middlewares.test.js`, `unit/cita.rules.test.js` |

### Reglas de negocio

| Regla | Archivo |
|---|---|
| Nombre de servicio único por clínica sin distinguir mayúsculas (409 `SERVICIO_DUPLICADO`; el mismo nombre en otra clínica es válido); no se borra un servicio con citas (409 `SERVICIO_CON_CITAS`) | `integration/servicios.test.js`; con BD real: `db/restricciones.db.test.js` (a, b, c) |
| Reserva: clínica activa (422 `CLINICA_NO_DISPONIBLE`), servicio activo de esa clínica (422 `SERVICIO_INACTIVO`), veterinario activo de la clínica (422 `VETERINARIO_INVALIDO`), mascota propia (404), fecha > ahora + 15 min y ≤ 90 días (422 `FECHA_INVALIDA`) | `integration/citas.crear.test.js`, `unit/cita.rules.test.js` |
| Solapes del veterinario (solo contra citas `CONFIRMADA` o `EN_CURSO`; una `PENDIENTE` no bloquea): idéntico, parcial y contenido → 409 `HORARIO_NO_DISPONIBLE`; contiguas → 201; `CANCELADA`/`COMPLETADA`/`NO_ASISTIO`/`RECHAZADA`/`PENDIENTE` no bloquean; duración congelada en `fechaFin`; candado por veterinario | `integration/citas.crear.test.js`, `unit/cita.rules.test.js`; concurrencia real: `db/citas.concurrencia.db.test.js` |
| Máquina de estados por rol (cancelar solo antes de la hora, `NO_ASISTIO` solo después, estados finales sin salida, virtual → `EN_CURSO` solo con `iniciar-virtual` y en su ventana, `CONFLICTO_ESTADO`) | `integration/citas.estado.test.js`, `unit/cita.rules.test.js` |
| Telemedicina: el enlace solo existe en citas VIRTUAL y el CLIENTE solo lo ve con la cita `EN_CURSO` | `integration/citas.crear.test.js`, `citas.consulta.test.js`, `citas.estado.test.js`, `unit/cita.rules.test.js` |
| Mascotas: no se elimina una mascota con citas (409 `MASCOTA_CON_CITAS`, también ante una FK `P2003`) | `integration/mascotas.test.js` |
| Clínicas: `slug` único (409 `SLUG_DUPLICADO`) y no reservado (422 `SLUG_RESERVADO`), correo del administrador único (409 `EMAIL_DUPLICADO`), alta atómica (si falla el usuario no queda la clínica); solo se listan clínicas activas en el catálogo público y suspender es inmediato; cercanas: Haversine en JS sobre una caja de búsqueda, orden por distancia y límite de 50 | `integration/clinicas.publico.test.js`, `integration/clinicas.admin.test.js`, `unit/clinica.rules.test.js` |
| Equipo: el rol es siempre `VETERINARIO` y la clínica sale del token; correo único en todo el sistema (409 `EMAIL_DUPLICADO`, también en mayúsculas y ante un P2002 simulado); **no se desactiva con citas `PENDIENTE`, `CONFIRMADA` o `EN_CURSO`** (409 `VETERINARIO_CON_CITAS_PENDIENTES` con `citasPendientes`); un inactivo recibe 401 con su token y 403 en el login | `integration/veterinarios.test.js` |
| Historia clínica: orden de comprobaciones al escribir (cita de la clínica, rol, veterinario asignado, estado `EN_CURSO`/`COMPLETADA` → 422 `HISTORIA_NO_PERMITIDA`, ya existe → 409 `HISTORIA_YA_EXISTE`); ventana de edición de 72 h desde `historia.createdAt` (422 `HISTORIA_NO_EDITABLE`; 72 h − 1 ms aún permite y 72 h deniega); `editableHasta` | `unit/historia.rules.test.js`, `integration/historias.test.js` |
| Solicitudes: una `PENDIENTE` no ocupa el horario (varios clientes piden el mismo hueco); aceptar revalida (veterinario activo, hora no vencida, sin solape con una `CONFIRMADA` o `EN_CURSO`) y no rechaza las demás solapadas (`enConflicto`); `SOLICITUD_DUPLICADA`; el personal ya no cancela una `PENDIENTE`, la rechaza; estados finales con `RECHAZADA` | `integration/citas.solicitudes.test.js`, `unit/cita.rules.test.js`; con BD real: `db/solicitudes.aceptar.concurrencia.db.test.js` |
| Logo: tipo por magic bytes (no por nombre ni `Content-Type`), 1 MiB, `logoUrl` y logo subido excluyentes, reemplazo que borra el anterior, descarga solo de clínicas activas, claves dentro de la carpeta del driver `local` | `integration/clinicas.logo.test.js`, `unit/clinica.rules.test.js`, `unit/storage.test.js`; con BD real: `db/storage.bd.db.test.js` |
| Límite de intentos fallidos: clave por IP y correo, los correctos no cuentan, registro ×3, cambio de contraseña por usuario, `Retry-After` y `TRUST_PROXY` | `integration/auth.limite.test.js`, `unit/limiteIntentos.test.js` |
| Tenancy del seed: `SUPER_ADMIN` y `CLIENTE` sin clínica; `ADMIN_CLINICA` y `VETERINARIO` con clínica | `unit/seed.test.js` |
| Documentación OpenAPI: spec válido, rutas y roles documentados = los reales, catálogo de errores = el del código, límites = esquemas Zod, respuestas reales conformes al spec | `unit/openapi.test.js`, `integration/docs.test.js`, `integration/docs.contrato.test.js` (ver [sección 7](#7-pruebas-de-la-documentación-swagger)) |

## 9. Cómo encaja con Postman y Swagger

- **Jest + Supertest** es la prueba automatizada y repetible: la fuente de verdad ejecutable de los
  status, los `error.code` y el formato `{ success, data|error, message }`.
- **Postman** (colección en `backend/postman/`, con sus propios tests automáticos; ver la sección *Probar con
  Postman* del [README del backend](../README.md)) reutiliza los **mismos escenarios y códigos** que estos tests:
  las cuentas del seed (`npm run prisma:seed`, contraseña `Demo1234`, dos clínicas), y sirve para recorrer el flujo
  contra una API y una base reales. Cubre las 100 operaciones (633 requests en 23 carpetas), incluidas las carpetas de mascotas (`08`), clínicas
  públicas (`09`), mi clínica y marca (`10`), super admin (`11`), veterinarios y cambio de contraseña (`12`),
  historia clínica (`13`), solicitudes y pacientes (`15`), búsqueda por necesidad y especialidades (`16`), logo y
  plantilla (`17`) y chatbot (`14`, solo el respaldo REST: Socket.io se prueba con `npm run chat:test`); no hay ningún id que rellenar a mano (la colección
  obtiene `mascotaId` con `GET /mascotas`) y es **idempotente** (la carpeta `10` restaura los colores y la `11` deja
  suspendida la clínica que crea). Sin base de datos se valida con `npm run postman:test` (una pasada completa; con
  `-- --repetir=3` se comprueba la idempotencia sobre el mismo servidor, en el puerto 3100), y
  `unit/postman.coleccion.test.js` (parte de `npm test`) evita que se desincronice del generador, del spec (las 53
  operaciones) y del seed, y comprueba que las carpetas `12` y `13` no dejan nada que bloquee la pasada siguiente y que la `14` no consume más de 3 mensajes del cupo por pasada.
- **Swagger** (`/api/docs`, con el spec en `/api/docs.json`) documenta los **mismos status y códigos de error**, y
  esa coincidencia **no depende de la disciplina de nadie**: la comprueban las pruebas de la
  [sección 7](#7-pruebas-de-la-documentación-swagger) (rutas, esquemas Zod, catálogo de errores y respuestas reales).
  Si un test cambia un código, el spec debe cambiar con él (o esas pruebas fallan) y también la colección Postman
  (`npm run postman:test` lo detecta).

## 10. Límites honestos

Para el informe técnico: esto es lo que la suite **no** garantiza.

- **El fake no es PostgreSQL.** No valida SQL real, la semántica de PostgreSQL ni la collation del `orderBy`
  (el orden por nombre del fake no equivale al de la base).
- **`pg_advisory_xact_lock`:** en `npm test` solo se verifica que se invoca, no que funcione. Que impida la
  doble reserva (y la doble aceptación de solicitudes solapadas) solo lo prueba `tests/db` con PostgreSQL real.
- **Sin concurrencia real ni aislamiento transaccional** en el fake: es secuencial y su `$transaction` es una
  instantánea con rollback.
- **Precisión de tipos:** el fake no reproduce `timestamptz(3)` ni la aritmética de `Decimal`; solo imita su
  serialización.
- **Schema y restricciones replicados a mano:** el fake reimplementa 3 unicidades y las FK; si
  `schema.prisma` cambia y el fake no, los tests pueden pasar con un schema distinto. No comprueba la
  generación del cliente Prisma.
- **`tests/db` cubre solo una parte** (9 suites, 80 tests: concurrencia de citas del personal y de solicitudes,
  4 restricciones, el driver `bd`, la tienda y la adopción: stock de la última unidad, aprobación única de una adopción, tope de fotos y los 5 `CHECK`, y los horarios y las recomendaciones: sus `CHECK`, FK y el candado del horario) y es opcional. Se **ejecutó contra una PostgreSQL 16 real y desechable y pasó en
  verde**, en la máquina de desarrollo y en el job `backend-db` de CI en GitHub (2026-12-01). Usa `db push`, así que **no valida el SQL de las migraciones**; eso se comprobó aparte con
  `prisma migrate deploy` sobre una base con datos.
- **El seed no se ejecuta contra una base real** en ninguna suite automatizada; `unit/seed.test.js` lo
  prueba contra un fake.
- **La cobertura mide ejecución, no calidad de las aserciones;** la mutación de la sección 6 es manual y
  solo cubre los puntos críticos de su tabla.
- **La documentación Swagger** tiene sus propios límites (deriva semántica de los textos, esquemas de respuesta
  abiertos, contrato solo contra el fake, sin pruebas en navegador): ver la sección «Qué no garantizan» de la
  [sección 7](#7-pruebas-de-la-documentación-swagger).
- **Alcance:** solo se prueba el backend de esta entrega (auth y cambio de contraseña, mascotas, clínicas,
  búsqueda, logo, veterinarios, servicios, citas y solicitudes, pacientes, historia clínica, chatbot) y su
  documentación OpenAPI. Los adjuntos de la historia y el frontend (que tiene su propia suite de Vitest) quedan fuera.
- **Logo desde un navegador real:** la subida solo se ha probado con Jest (`.attach`), Newman y `curl`; el selector de
  archivos del navegador no.
- **Límite de intentos y `TRUST_PROXY`:** se prueban con la app real y un proxy simulado por cabeceras
  (`X-Forwarded-For`); con nginx se comprobó a mano el 429 en local, pero `TRUST_PROXY=1` detrás del balanceador real
  de Render no se ha probado.
- **Mutaciones y CI:** la verificación por mutación es manual (no corre en CI) y GitHub Actions se ejecutó el 2026-12-01 con las cinco etapas en verde (lint y Jest, `tests/db` con PostgreSQL real, Newman y chat, frontend e imágenes Docker).
- **Chatbot:** el motor es de reglas (no hay LLM), así que las pruebas fijan frases concretas: una redacción que
  nadie probó puede caer en `no_entendido`. El chat se prueba con un servidor y un cliente reales pero **de un solo
  proceso** y con el fake de Prisma: no cubre varias instancias (el límite de mensajes y el conteo de conexiones son
  por proceso, sin Redis), un proxy real que filtre `Upgrade`, ni el navegador (el frontend tiene sus propias pruebas).
  Con PostgreSQL real, las consultas del servicio del chatbot (servicios, veterinarios, mascotas y citas) solo se han
  ejercitado con el fake.
- **Historia clínica y veterinarios contra PostgreSQL real:** `tests/db` no los cubre. La unicidad de `citaId` (una
  historia por cita), el filtro por relación `cita: { mascotaId, clinicaId }` del historial y el recuento de citas
  pendientes al desactivar solo se han ejercitado con el fake; la colección Postman contra tu base real
  (`npm run postman:run`, carpetas `12` y `13`) es la comprobación manual de esa parte. La ventana de 72 h se prueba
  con el reloj congelado en Jest, no en Postman.
- **Mascotas y clínicas contra PostgreSQL real:** `tests/db` no los cubre. En particular, los filtros por rango
  sobre `Decimal` de la búsqueda de cercanas, el orden por nombre (collation) y las restricciones únicas de `slug` y
  `email` en el alta de una clínica solo se han ejercitado con el fake; la colección Postman contra tu base real
  (`npm run postman:run`) es la comprobación manual de esa parte.
