# Plan de pruebas automatizadas — Backend Clinipet (Jest + Supertest)

> Estrategia generada con Opus. Fuente de verdad para escribir los tests. Complementa `docs/PLAN_DISENO.md`.

Hechos del código que condicionan el plan:
- `src/config/env.js` llama a `dotenv.config()`, y dotenv **no sobrescribe** variables ya existentes.
- `backend/` no es repositorio git → `jest --watch` falla; usar `--watchAll`.
- No existe `prisma/migrations` → la suite con PostgreSQL real usa `prisma db push`.
- En esta máquina no hay PostgreSQL: `npm test` debe correr sin base de datos.

## 1. Arquitectura de test sin BD

**DECISIÓN:** fake en memoria reutilizable `backend/tests/helpers/fakePrisma.js`, promovido desde `C:\Users\LENOVO\AppData\Local\Temp\claude\70c60436aac28ebc\d14742cd-230a-4da8-96f0-dac158a62c2f\scratchpad\test-http-fake-db.js`. Se inyecta en la primera línea de cada test HTTP:

```js
jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());
const db = require('../../src/config/prisma'); // misma instancia que usa la app
```
Se descartan los `jest.fn` por test (acoplan a la forma exacta de las consultas y no prueban el filtrado de tenant).

**API pública del fake** (métodos con `$` para no chocar con modelos):
- `createFakePrisma()` → delegados `usuario`, `clinica`, `servicio`, `mascota`, `cita`.
- `$reset()` vacía tablas y `$calls`. `$insert(modelo, datos)` inserta aplicando defaults del schema (`id` uuid, `createdAt/updatedAt`, `activo:true`, `estado`, `modalidad:'PRESENCIAL'`, colores, `null` en opcionales) y devuelve copia. `$tabla(modelo)` copia de filas. `$calls` = `{ queryRaw: [{sql, values}], transaction: number }`.
- `$failNext(modelo, op, error)` hace que la siguiente llamada lance `error` (ramas catch P2002/P2003, 500/503).
- `$transaction(fn)`: instantánea del estado, ejecuta `fn(this)`, restaura si `fn` lanza. `$queryRaw(strings, ...values)` registra en `$calls` y devuelve `[{}]`. `$connect/$disconnect` no-op.

**Soporte mínimo de Prisma (fallo explícito ante lo no soportado):**
- `findUnique` solo por campo único (`id`, `email`, `slug`); otra clave → lanza.
- `findFirst/findMany/count`: `AND` (array u objeto), `NOT`; operadores `equals` (con `mode:'insensitive'`), `in`, `lt`, `lte`, `gt`, `gte`, `not`; filtros por relación a-uno (`mascota:{usuarioId}`, `usuario:{rol}`, `clinica:{…}`); `orderBy` objeto/array asc/desc (Date por `getTime`); `select/include` anidados en `create`, `findFirst`, `findUnique`.
- `updateMany/deleteMany` → `{count}`; `updateMany` actualiza `updatedAt`.
- Cualquier otra opción (`skip`, `take`, `some`, `contains`, `historiaClinica`…) → `Error('fakePrisma: no soporta X')`.

**Fidelidad:** (1) unicidad `usuario.email`, `clinica.slug`, `servicio(clinicaId,nombre)` sensible a mayúsculas → `{ name:'PrismaClientKnownRequestError', code:'P2002', meta:{target} }`; (2) FK Restrict: `deleteMany` de servicio/usuario/mascota/clínica referenciado → P2003, y `create` de cita con FK inexistente → P2003; (3) `precio` se guarda como `FakeDecimal` con `toString/valueOf/toJSON` (string) → si alguien quita `Number()` en `serializeServicio`, el test de precio numérico falla; (4) salidas son copias (`clonarFila`).

**Aislamiento:** `beforeEach(() => { db.$reset(); esc = crearEscenario(db); })`.

**Tiempo:** reloj congelado solo para `Date` en `tests/helpers/reloj.js`:
```js
const AHORA = new Date('2030-01-14T12:00:00.000Z'); // lunes
congelarReloj(fecha = AHORA)  // jest.useFakeTimers({ now: fecha, doNotFake: ['nextTick','setImmediate','clearImmediate','setTimeout','clearTimeout','setInterval','clearInterval','queueMicrotask','hrtime','performance'] })
moverReloj(fechaOMs)          // jest.setSystemTime
restaurarReloj()              // jest.useRealTimers
enMin(n)                      // ISO de AHORA + n minutos
enDias(n, hh = 10, mm = 0)    // ISO de AHORA + n días, a hh:mm UTC
```
Los temporizadores reales se mantienen (bcrypt y supertest no se cuelgan). Las pruebas de reglas puras no usan reloj: pasan `ahora` como parámetro.

## 2. Suite opcional con PostgreSQL real (`tests/db/`, fuera de `npm test`)

**DECISIÓN:** plantilla funcional pequeña, activa con `npm run test:integration`, se auto-omite con `const describeDb = process.env.DATABASE_URL_TEST ? describe : describe.skip;`.
- `tests/db/globalSetup.js`: sin `DATABASE_URL_TEST` imprime aviso y termina; si el nombre de la BD no contiene `test` → aborta (protege la BD de desarrollo); si no, `execSync('npx prisma db push --force-reset --skip-generate', { env:{...process.env, DATABASE_URL:url}, stdio:'inherit' })`.
- `tests/setup/env.db.js`: tras `env.js`, `process.env.DATABASE_URL = process.env.DATABASE_URL_TEST` si existe.
- `tests/db/limpiarBd.js`: `limpiarBd(prisma)` → `TRUNCATE historias_clinicas, citas, mascotas, servicios, usuarios, clinicas RESTART IDENTITY CASCADE` con `$executeRawUnsafe`; `beforeEach`; `afterAll` → `$disconnect`.
- Sin reloj falso; fechas con `Date.now()` + 2–10 días a hora UTC fija.
- `citas.concurrencia.db.test.js`: dos `POST /api/citas` mismo vet y horario con `Promise.all` → status ordenados `[201, 409]` y una sola cita en BD; repetir 5 veces con horarios distintos.
- `restricciones.db.test.js`: (a) `'consulta GENERAL'` duplicado → 409 `SERVICIO_DUPLICADO` (insensitive real); (b) dos `prisma.servicio.create` mismo nombre → `code === 'P2002'`; (c) `prisma.servicio.delete` con citas → P2003 y `DELETE /api/servicios/:id` → 409 `SERVICIO_CON_CITAS`; (d) `precio` 19.99 vuelve número desde `Decimal(10,2)`.

## 3. Configuración Jest

- devDependencies: `jest@^29.7.0`, `supertest@^7.1.0`. Sin `cross-env`. Scripts: `"test":"jest"`, `"test:watch":"jest --watchAll"`, `"test:cov":"jest --coverage"`, `"test:integration":"jest -c jest.db.config.js --runInBand"`.
- `tests/setup/env.js` (`setupFiles`, corre antes de cualquier `require` de `src`), asigna **sin condición**:
```js
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://fake:fake@127.0.0.1:1/vetsaas_fake?schema=public',
  JWT_SECRET: 'jest-secreto-de-pruebas-0123456789',
  JWT_EXPIRES_IN: '1h',
  CORS_ORIGIN: 'http://localhost:5173',
  PORT: '3999',
  TELEMED_BASE_URL: 'https://meet.jit.si',
});
```
(el puerto 1 hace que, si un test olvida el mock, falle rápido con 503 en lugar de tocar una BD real).
- `jest.config.js`:
```js
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['<rootDir>/tests/{unit,integration}/**/*.test.js'],
  setupFiles: ['<rootDir>/tests/setup/env.js'],
  clearMocks: true, restoreMocks: true,
  testTimeout: 10000,
  collectCoverageFrom: ['src/**/*.js', '!src/server.js', '!src/config/prisma.js'],
  coverageReporters: ['text', 'text-summary', 'lcov', 'html'],
  coverageThreshold: {
    global: { statements: 85, branches: 75, functions: 85, lines: 85 },
    './src/modules/citas/cita.rules.js': { statements: 95, branches: 95, functions: 100, lines: 95 },
    './src/modules/**/*.service.js': { statements: 85, branches: 75, lines: 85 },
  },
};
```
  Si un umbral no se alcanza se añaden tests; **no se baja el umbral**.
- `jest.db.config.js`: `testMatch: ['<rootDir>/tests/db/**/*.test.js']`, `setupFiles: [env.js, env.db.js]`, `globalSetup: tests/db/globalSetup.js`, `maxWorkers: 1`, `testTimeout: 30000`.
- `app.js` no abre puerto (solo `server.js`): usar `request(app)`.

## 4. Helpers (contratos)

- `helpers/auth.js`: `tokenDe(usuario, { expiresIn='1h', secret=process.env.JWT_SECRET, payload={} } = {})` firma HS256 `{ sub, rol, clinicaId, ...payload }`; `bearer(usuario, opts)` → `'Bearer ' + token`; `tokenExpirado(usuario)` firma con `expiresIn: -10`.
- `helpers/http.js`: `api()` → `request(require('../../src/app'))`; `esperarExito(res, status=200)` comprueba status, `success===true`, `'data' in body`, `message` string y devuelve `body.data`; `esperarError(res, status, code)` comprueba status, `success===false`, `message` string, `error.code===code` y devuelve `body.error`; `noFiltraPassword(res)` comprueba que `res.text` no contiene `"password"` ni `/\$2[aby]\$/`.
- `helpers/factories.js` (todas reciben `db` y `over`, usan `$insert`): `crearClinica`, `crearUsuario(db, rol, over)` (password por defecto `HASH_DEMO` = `bcrypt.hashSync('Demo1234', 4)` calculado una vez), `crearServicio(db, clinicaId, over)` (def. `duracionMin:30`, `precio:60`, `nombreIcono:'Stethoscope'`), `crearMascota(db, usuarioId, over)`, `crearCita(db, { clinicaId, servicioId, veterinarioId, mascotaId, fechaHora, duracionMin=30, modalidad='PRESENCIAL', estado='PENDIENTE', linkReunion=null })` (calcula `fechaFin`). Exporta `PASSWORD='Demo1234'`.
- `helpers/escenario.js`: `crearEscenario(db)` → `clinicas:{A,B,S(suspendida)}`; `usuarios:{superAdmin, adminA, adminB, adminS, vetA1, vetA2, vetAInactivo, vetB1, cliente1, cliente2, clienteInactivo}`; `servicios:{consultaA(30min), vacunaAInactiva(20), cirugiaA(90), peluqueriaB}`; `mascotas:{firulais(cliente1), michi(cliente2), mascotaDeAdmin(adminA)}`.

## 5. Catálogo de casos (P1 imprescindible, P2 recomendado, P3 opcional)

### tests/unit/cita.rules.test.js (P1) — promover los 51 checks de `test-rules.js` (scratchpad) con `it.each`
- `calcularFin` (Date y string ISO). `haySolape`: contiguas → false en ambos órdenes; parcial, contenida, idéntica y 1 ms → true; separadas → false. `bloqueaHorario`: 3 estados true, 3 false.
- `evaluarFechaReserva`: inválidas +10 min, +15 min exactos (límite es `>`), pasada, +90 días +1 min, `'basura'`; válidas +15 min +1 s, +90 días exactos.
- `linkParaModalidad`/`generarLinkReunion`: PRESENCIAL → null; VIRTUAL `/^https:\/\/meet\.jit\.si\/vetsaas-[0-9a-f-]{36}$/`; recorta `/` finales de la base; dos llamadas distintas.
- `puedeTransicionar`: tabla `it.each` de transiciones válidas por rol; rol no permitido → 403 `ROL_NO_PERMITIDO`; otro vet → 403 `NO_ES_VETERINARIO_ASIGNADO`; virtual → EN_CURSO → 422 `TRANSICION_INVALIDA`; cancelar a la hora o después → 422; NO_ASISTIO antes de la hora → 422; estados finales sin salida → 422; `__proto__`/`constructor` → 422.
- `puedeIniciarVirtual`: admin 403 `ROL_NO_PERMITIDO`; otro vet 403 `NO_ES_VETERINARIO_ASIGNADO`; presencial 422 `NO_ES_VIRTUAL`; PENDIENTE 422 `TRANSICION_INVALIDA`; ventana: −15 min ok, −16 min `FUERA_DE_VENTANA`, dentro de la cita ok, justo en `fechaFin` `FUERA_DE_VENTANA`.
- `serializeCita`/`puedeVerLinkReunion`: personal ve el link; CLIENTE ve null en PENDIENTE/CONFIRMADA y el link en EN_CURSO; sin link → null; no muta la entrada.
- `resolverRango`: sin parámetros → semana lunes–lunes (también si `ahora` es domingo); solo `desde` → +7 días; solo `hasta` → −7 días; `desde>=hasta` → error; >366 días → error.

### tests/unit/errorHandler.test.js (P1)
`errorHandler(err, req, resMock, next)` con `resMock` (`status`/`json` = `jest.fn().mockReturnThis()`): `AppError` → status/code/details; `ZodError` `unrecognized_keys` → 400 `VALIDATION_ERROR` con `details[0].campo==='clinicaId'`; P2002 → 409 `DUPLICADO` (`details.campos`), P2025 → 404 `NO_ENCONTRADO`, P2003 → 409 `EN_USO`, otro código Prisma → 500; `PrismaClientInitializationError` → 503 `BASE_DE_DATOS_NO_DISPONIBLE`; `entity.parse.failed` → 400 `JSON_INVALIDO`; `entity.too.large` → 413; `{status:405, expose:true}` → `PETICION_INVALIDA`; `Error` genérico → 500 `ERROR_INTERNO` sin `details` (espiar `console.error`); `headersSent` → `next(err)`.

### tests/unit/middlewares.test.js (P1)
`authorize`: sin `req.user` 401; rol fuera 403; dentro `next()` sin args. `tenantScope`: CLIENTE 403 `SIN_CLINICA`; personal → `req.tenantId`. `validate`: reúne errores de params/query/body en un solo ZodError, deja `req.validated` con defaults, mensajes en español (`'Este campo es obligatorio'`). `assertTenant(null)` → 500 `TENANT_REQUERIDO`. `notFound`, `response.fail` (sin `details` no incluye la clave), `asyncHandler` (rechazo llega a `next`).

### tests/unit/fakePrisma.test.js (P2)
Insensible a mayúsculas, filtro por relación, P2002, P2003, operador no soportado lanza, rollback de `$transaction`, `findUnique` por campo no único lanza.

### tests/unit/time.test.js (P3) · tests/unit/seed.test.js (P3)
Seed: promover `test-seed-fake-db.js`; `jest.mock('@prisma/client')`, cargar con `jest.isolateModules`, esperar promesa que resuelve en `$disconnect`; idempotencia; sin `clinicaId` en SUPER_ADMIN ni CLIENTE.

### tests/integration/app.test.js (P1)
`GET /api/health` 200 `status:'ok'`; `GET /api/nope` 404 `RUTA_NO_ENCONTRADA`; JSON roto con token 400 `JSON_INVALIDO`; body array 400 `VALIDATION_ERROR`; body de 101 kb 413; `OPTIONS /api/servicios` con Origin permitido → 204 con `access-control-allow-origin: http://localhost:5173`, origen no permitido → sin esa cabecera; `$failNext` de `servicio.findMany` → 500 `ERROR_INTERNO` sin stack; sin cabecera `x-powered-by`.

### tests/integration/auth.test.js (P1)
- Register: 201 rol `CLIENTE`, `clinicaId:null`, email normalizado (`'  NUEVA@Mail.COM '`), token presente y `noFiltraPassword`; email duplicado (otra capitalización) 409 `EMAIL_DUPLICADO`; body con `rol` 400; password de 7 caracteres 400; P2002 inyectado con `$failNext` → 409 `EMAIL_DUPLICADO`.
- Login: 200 con payload JWT `{sub, rol, clinicaId}` y `noFiltraPassword`; password incorrecta y email inexistente → ambos 401 `CREDENCIALES_INVALIDAS` con el **mismo** `message`; usuario inactivo con password correcta 403 `USUARIO_INACTIVO`; admin de clínica suspendida 403 `CLINICA_SUSPENDIDA`.
- `/me`: 200 (rol y clínica salen de la BD aunque el token traiga `payload:{rol:'SUPER_ADMIN'}`); sin token 401 `TOKEN_INVALIDO`; firma errónea/expirado/`sub` no UUID 401 `TOKEN_INVALIDO`; inactivo 401 `USUARIO_INACTIVO`; clínica suspendida 403.

### tests/integration/servicios.test.js (P1)
- Lectura: `GET /` admin A solo servicios de A, orden por nombre, `precio` numérico; `?activo=true|false` filtran; `?activo=x` 400; vet 200; cliente y superAdmin 403 `ROL_NO_PERMITIDO`; sin token 401; `GET /iconos` → 22.
- Alta: admin 201 `'Servicio creado'` con defaults (30 min, activo), `clinicaId` del token; `clinicaId` en body → 400 `campo:'clinicaId'` y sin fila; `'consulta GENERAL'` en A → 409 `SERVICIO_DUPLICADO`, mismo nombre en B → 201; 400 por icono `'Unicorn'`, `duracionMin` 7/500/2.5, `precio` −1/1.234, nombre de 1 carácter; límites válidos 5, 480, precio 0 y 19.99; vet/cliente 403; sin token 401.
- Modificación/borrado: `PUT` reemplaza (opcionales omitidos → null), renombrar a nombre ajeno 409, mantener el propio 200; `PATCH estado` mensajes `'Servicio desactivado'`/`'Servicio activado'`, body vacío 400; `DELETE` sin citas 204 sin cuerpo, con citas 409 `SERVICIO_CON_CITAS`, P2003 inyectado 409.
- **Aislamiento:** admin A recibe 404 `SERVICIO_NO_ENCONTRADO` con GET/PUT/PATCH/DELETE sobre servicio de B y la fila de B queda intacta.
- Catálogo público: solo activos, sin token; clínica suspendida/inexistente 404 `CLINICA_NO_ENCONTRADA`; `clinicaId` no UUID 400.

### tests/integration/citas.crear.test.js (P1, reloj congelado)
- Felices: presencial 201 `PENDIENTE`, `fechaFin`=+30 min, `linkReunion:null`, include de servicio/veterinario/mascota/clínica; el candado queda registrado (`$calls.queryRaw[0].values` contiene `vetA1.id`); virtual → fila en BD con link, respuesta al CLIENTE `null`, si la crea el admin sí se ve; admin sin `clinicaId` usa su clínica 201.
- Tenant/rol: cliente sin `clinicaId` 400 `VALIDATION_ERROR`; admin A con `clinicaId` de B 403 `TENANT_MISMATCH`; vet/superAdmin 403 `ROL_NO_PERMITIDO`; clínica inexistente 404 `CLINICA_NO_ENCONTRADA`; suspendida 422 `CLINICA_NO_DISPONIBLE`.
- Recursos: servicio de otra clínica o inexistente 404 `SERVICIO_NO_ENCONTRADO`; inactivo 422 `SERVICIO_INACTIVO`; vet de B/inactivo/admin/inexistente 422 `VETERINARIO_INVALIDO`; mascota ajena o inexistente 404 `MASCOTA_NO_ENCONTRADA`; admin con `mascotaDeAdmin` 404.
- Fecha: pasada, +10 min, +91 días → 422 `FECHA_INVALIDA`; +89 días → 201.
- Solapes: idéntico, parcial y servicio de 90 min que cubre otra → 409 `HORARIO_NO_DISPONIBLE`; contiguas por delante y por detrás → 201; otro vet mismo horario 201; `CANCELADA`/`COMPLETADA`/`NO_ASISTIO` no bloquean (`it.each`).
- P2: body vacío, fecha sin offset, `2026-02-31`, modalidad inválida o campo extra → 400; orden de validaciones (clínica suspendida gana sobre servicio inválido); duración congelada (cambiar el servicio no altera `fechaFin`).

### tests/integration/citas.consulta.test.js (P1)
Con `?desde&hasta`: admin A solo citas de A, ordenadas, `meta.total`; vet solo las suyas y `?veterinarioId=vetA2` no las amplía; cliente las de sus mascotas en todas las clínicas; superAdmin todas y `?clinicaId` filtra; admin A con `?clinicaId=B` nada de B; una cita que cruza el rango aparece; sin rango → semana del lunes: `meta.desde === '2030-01-14T00:00:00.000Z'`; query inválida o `desde>=hasta` 400. `GET /:id`: otro tenant 404 `CITA_NO_ENCONTRADA`; vet no asignado 404; cliente ajeno 404; cliente no ve el link de una virtual CONFIRMADA.

### tests/integration/citas.estado.test.js (P1)
- `PATCH /:id/estado`: PENDIENTE→CONFIRMADA admin 200, vet asignado 200, cliente 403, otro vet 403 `NO_ES_VETERINARIO_ASIGNADO`, admin B 404; cancelar: cliente dueño 200 con `motivoCancelacion`, cliente ajeno 404, ya cancelada 422, hora pasada (con `moverReloj`) 422; presencial→EN_CURSO por vet asigna `iniciadaEn`, luego →COMPLETADA, admin no puede (403); virtual→EN_CURSO por PATCH 422; NO_ASISTIO antes de la hora 422, después 200; body inválido 400; `motivoCancelacion` se ignora si no es CANCELADA; superAdmin 403; P2: `db.cita.updateMany` espiado → `{count:0}` → 409 `CONFLICTO_ESTADO`.
- `POST /:id/iniciar-virtual`: vet asignado en ventana (reloj −10 min) 200 EN_CURSO con link e `iniciadaEn`, luego GET del cliente ve el link; otro vet misma clínica 403 `NO_ES_VETERINARIO_ASIGNADO`; vet de B 404; admin/cliente 403 `ROL_NO_PERMITIDO`; presencial 422 `NO_ES_VIRTUAL`; PENDIENTE 422 `TRANSICION_INVALIDA`; 2 h antes o después del fin 422 `FUERA_DE_VENTANA`; P2: regenera link si faltaba; `CONFLICTO_ESTADO` con `count:0` 409.

## 6. Calidad / anti-flakiness
Sin reloj real en suites HTTP, sin puertos fijos (supertest usa efímeros), sin red, bcrypt coste 4 en fixtures, `beforeEach` reconstruye estado, `testTimeout` 10 s y `npm test` completo < 20 s, `console.error` espiado y silenciado solo en tests que esperan 500, aserciones sobre `error.code` (no mensajes) salvo login (igualdad de mensaje).

**Verificación manual de mutación** (documentar en README: aplicar, `npm test` en rojo, revertir):
1. Quitar `clinicaId: tenantId` en `servicio.service.obtener` → aislamiento en rojo. 2. `lt`→`lte` en la consulta de solape → contiguas en rojo. 3. Eliminar `serializeCita` en `listar` → link oculto en rojo. 4. Quitar `.strict()` en `crearServicioSchema` → caso `clinicaId` en body en rojo. 5. Borrar el `$queryRaw` del candado → aserción de `$calls` en rojo. 6. Quitar `Number()` en `serializeServicio` → precio numérico en rojo.

## 7. README de pruebas (`backend/tests/README.md`)
Comandos (`npm test`, `test:cov`, `test:watch`, `test:integration`); cómo leer `coverage/lcov-report/index.html` y los umbrales; tabla fake vs PostgreSQL real; cómo crear `vetsaas_test` y exportar `DATABASE_URL_TEST`; tabla de mutaciones; tabla de trazabilidad con los requisitos del PDF (caso exitoso, validación, no autorizado, reglas de negocio → archivo que lo cubre). Encaje: Postman reutiliza los mismos escenarios/códigos; Swagger documentará los mismos status/code.

## 8. Riesgos y límites honestos (para el informe técnico)
El fake NO garantiza: SQL real/semántica PostgreSQL/collation en `orderBy`; que `pg_advisory_xact_lock` funcione (solo se verifica que se invoca); concurrencia real ni aislamiento transaccional (fake secuencial); precisión de `timestamptz(3)` ni `Decimal`; que schema/restricciones coincidan con la BD (replica a mano 3 unicidades y las FK); la generación del cliente Prisma. Parcialmente cubierto por `tests/db/` cuando hay PostgreSQL. El seed no se ejecuta contra BD real en `npm test`.

## Árbol final y orden de implementación
```
backend/
  jest.config.js, jest.db.config.js
  tests/
    README.md
    setup/{env.js, env.db.js}
    helpers/{fakePrisma,factories,escenario,auth,http,reloj}.js
    unit/{cita.rules,errorHandler,middlewares,fakePrisma,time,seed}.test.js
    integration/{app,auth,servicios,citas.crear,citas.consulta,citas.estado}.test.js
    db/{globalSetup.js, limpiarBd.js, citas.concurrencia.db.test.js, restricciones.db.test.js}
```
Orden: (1) devDeps, scripts, `jest.config.js`, `setup/env.js`; (2) `unit/cita.rules`; (3) `unit/errorHandler` y `unit/middlewares`; (4) `helpers/fakePrisma` + `unit/fakePrisma`; (5) factories, escenario, auth, http, reloj; (6) app → auth → servicios → los tres de citas; (7) `npm run test:cov` y ajustar hasta superar umbrales; (8) `tests/db/` y `jest.db.config.js`; (9) README y mutación manual; (10) P3.
