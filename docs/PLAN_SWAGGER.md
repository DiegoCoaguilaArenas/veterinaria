# Plan de implementación — Documentación Swagger/OpenAPI del backend Clinipet

> Generado con Opus tras leer el código real (`app.js`, rutas, controladores, esquemas, servicios, `cita.rules.js`, middlewares, `env.js`, `seed.js`, tests). No hay `helmet`/CSP y no había ninguna dependencia de Swagger. Se documenta **lo que hace el código**, no lo que decía `PLAN_DISENO.md` cuando difieren.

## 1. Cómo se produce el spec

**DECISIÓN: spec escrito a mano en JS, dividido en módulos por recurso, con toque híbrido.** El spec NO copia enums ni límites: los importa de `src/constants/*` (`ICONOS`, `ESTADO_CITA`, `MODALIDAD`, `ROLES`) y de `cita.rules.js` (`TRANSICIONES`, `ANTELACION_MINIMA_MIN`, `MAX_DIAS_ADELANTE`, `VENTANA_INICIO_VIRTUAL_MIN`). La deriva la detectan los tests (paridad con rutas, paridad con Zod, catálogo de errores, contratos con supertest).
- Descartado `swagger-jsdoc`: YAML en comentarios sin comprobar, la deriva no se detecta, enums duplicados.
- Descartado `zod-to-openapi`: obliga a `extendZodWithOpenApi(z)` en esquemas de producción, no traduce bien `fechaFiltro` (union+transform+refine) ni `activo` (enum+transform), y las respuestas no están en Zod.

**DECISIÓN: OpenAPI `3.0.3`** (la mejor soportada por Postman, swagger-parser 10 y Swagger UI 5). Campos que admiten null → `nullable: true`. En 3.0 lo que se escribe junto a un `$ref` se ignora: los objetos que admiten null se definen como componentes con `nullable:true` propio.

Dependencias (Node ≥18, Express 4.22): `dependencies`: `swagger-ui-express@^5.0.1`. `devDependencies`: `@apidevtools/swagger-parser@^10.1.1`, `ajv@^8.17.1`, `ajv-formats@^3.0.1` (si npm avisa del peer `openapi-types`, añadir `openapi-types@^12.1.3`). NO instalar `swagger-jsdoc`.

## 2. Inventario real (17 operaciones, 13 paths; rutas relativas a `servers[0]` = `/api`)

Errores comunes en autenticadas: **401** `TOKEN_INVALIDO`, `USUARIO_INACTIVO`; **403** `CLINICA_SUSPENDIDA`; **500** `ERROR_INTERNO`; **503** `BASE_DE_DATOS_NO_DISPONIBLE`. Endpoints con body JSON suman **400** `JSON_INVALIDO` y **413** `PAYLOAD_DEMASIADO_GRANDE`.

| # | Op | Tag | Seguridad / roles | Entrada | Éxito | Errores específicos |
|---|---|---|---|---|---|---|
| 1 | GET `/health` | Sistema | pública | – | 200 `{status:'ok', uptime:int, timestamp}` (no consulta BD) | – |
| 2 | POST `/auth/register` | Autenticación | pública | `nombre` trim 2–100; `email` trim, minúsculas, email, ≤254; `password` 8–72; `telefono?` trim 6–30; strict | 201 `{token, usuario}` (siempre CLIENTE) | 400 VALIDATION_ERROR, 409 EMAIL_DUPLICADO |
| 3 | POST `/auth/login` | Autenticación | pública | `email`, `password` 1–72; strict | 200 `{token, usuario}` | 400, 401 CREDENCIALES_INVALIDAS, 403 USUARIO_INACTIVO, 403 CLINICA_SUSPENDIDA |
| 4 | GET `/auth/me` | Autenticación | bearer, los 4 roles | – | 200 Usuario | comunes |
| 5 | GET `/servicios/iconos` | Servicios | bearer, **cualquier rol** (sin authorize ni tenantScope) | – | 200 `string[]` (enum ICONOS) | comunes |
| 6 | GET `/servicios` | Servicios | ADMIN_CLINICA, VETERINARIO + tenantScope | query `activo` = `'true'`\|`'false'` (string) | 200 Servicio[] por nombre | 400, 403 ROL_NO_PERMITIDO, SIN_CLINICA |
| 7 | GET `/servicios/{id}` | Servicios | ídem | `id` uuid | 200 Servicio | 400, 403, 404 SERVICIO_NO_ENCONTRADO (también si es de otra clínica) |
| 8 | POST `/servicios` | Servicios | ADMIN_CLINICA + tenant | `nombre` trim 2–80; `descripcion?` ≤500 (admite null); `nombreIcono` enum; `duracionMin` int 5–480 múltiplo de 5 (def. 30); `precio?` 0–99999999.99 multipleOf 0.01 (admite null); `activo` def. true; strict (un `clinicaId` → 400) | 201 Servicio | 400, 403, 409 SERVICIO_DUPLICADO (sin distinguir mayúsculas) |
| 9 | PUT `/servicios/{id}` | Servicios | ADMIN_CLINICA | mismo body sin `activo`; **reemplazo**: opcionales omitidos → null y `duracionMin` vuelve a 30 | 200 | 400, 403, 404, 409 SERVICIO_DUPLICADO |
| 10 | PATCH `/servicios/{id}/estado` | Servicios | ADMIN_CLINICA | `{activo:boolean}` strict | 200 ("Servicio activado"/"desactivado") | 400, 403, 404 |
| 11 | DELETE `/servicios/{id}` | Servicios | ADMIN_CLINICA | – | 204 sin cuerpo | 400, 403, 404, 409 SERVICIO_CON_CITAS |
| 12 | GET `/public/clinicas/{clinicaId}/servicios` | Catálogo público | pública | `clinicaId` uuid | 200 ServicioPublico[] (id, nombre, descripcion, nombreIcono, duracionMin, precio), solo activos | 400, 404 CLINICA_NO_ENCONTRADA (no existe o SUSPENDIDA) |
| 13 | POST `/citas` | Citas | CLIENTE, ADMIN_CLINICA (sin tenantScope) | `clinicaId?` uuid; `veterinarioId`, `mascotaId`, `servicioId` uuid; `fechaHora` ISO con offset; `modalidad` def. PRESENCIAL; `motivo?` trim ≤500; strict | 201 Cita (PENDIENTE) | 400 (incluye "falta clinicaId" para CLIENTE), 403 ROL_NO_PERMITIDO, TENANT_MISMATCH, 404 CLINICA_NO_ENCONTRADA, SERVICIO_NO_ENCONTRADO, MASCOTA_NO_ENCONTRADA, 409 HORARIO_NO_DISPONIBLE, 422 CLINICA_NO_DISPONIBLE, SERVICIO_INACTIVO, VETERINARIO_INVALIDO, FECHA_INVALIDA (>15 min de antelación y ≤90 días) |
| 14 | GET `/citas` | Citas | bearer, los 4 roles, alcance por rol | `desde?`, `hasta?` (YYYY-MM-DD o ISO con zona); `estado?` enum; `veterinarioId?`; `clinicaId?` (solo lo aplican SUPER_ADMIN y CLIENTE) | 200 Cita[] + `meta{desde,hasta,total}`; por defecto semana actual UTC (lunes a lunes); un solo extremo → ±7 días; incluye citas que se solapan con el rango | 400 (formato, desde ≥ hasta, rango > 366 días) |
| 15 | GET `/citas/{id}` | Citas | los 4 roles, con alcance | `id` uuid | 200 | 400, 404 CITA_NO_ENCONTRADA |
| 16 | PATCH `/citas/{id}/estado` | Citas | CLIENTE, ADMIN_CLINICA, VETERINARIO | `estado` enum; `motivoCancelacion?` ≤500; strict | 200 | 400, 403 ROL_NO_PERMITIDO, NO_ES_VETERINARIO_ASIGNADO, 404, 409 CONFLICTO_ESTADO, 422 TRANSICION_INVALIDA |
| 17 | POST `/citas/{id}/iniciar-virtual` | Citas | VETERINARIO + tenantScope | – | 200 Cita EN_CURSO con `linkReunion` | 400, 403 ROL_NO_PERMITIDO, SIN_CLINICA, NO_ES_VETERINARIO_ASIGNADO, 404, 409 CONFLICTO_ESTADO, 422 NO_ES_VIRTUAL, TRANSICION_INVALIDA, FUERA_DE_VENTANA |

Reglas que deben aparecer en las descripciones:
- **`linkReunion`:** el personal lo ve siempre; el CLIENTE solo cuando la cita está `EN_CURSO` (antes null). Las PRESENCIALES siempre null.
- Errores de cualquier ruta (`DUPLICADO`, `NO_ENCONTRADO`, `EN_USO` de Prisma, `PETICION_INVALIDA`, `RUTA_NO_ENCONTRADA`, `TENANT_REQUERIDO` 500) van solo al catálogo global, no a cada operación.
- La descripción del PATCH de estado se genera a partir de `TRANSICIONES`.

**Diferencias código vs `PLAN_DISENO.md`:** (1) `?activo` es enum de strings `'true'|'false'`; (2) `GET /servicios/iconos` lo puede llamar cualquier rol autenticado; (3) la Cita incluye `clinica{id,nombre,slug}`; (4) `?clinicaId` en listado de citas lo aplica también el CLIENTE; (5) existen 413, 503, 409 `CONFLICTO_ESTADO`, 403 `SIN_CLINICA`, y `USUARIO_INACTIVO` es **403 en login y 401 en authenticate/me**; (6) el catálogo público devuelve un subconjunto de campos; (7) **NO están implementados** `mascotas`, `clinicas`, `public/clinicas/{slug|cercanas|veterinarios}` → no se documentan. Consecuencia para "Try it out": no hay endpoint para obtener `mascotaId`/`veterinarioId`; se sacan con `npx prisma studio` y debe decirse en `info.description` y en el README.

## 3. Componentes reutilizables

- **`info`:** `title` "Clinipet API — Plataforma multi-clínica veterinaria"; `version` = `require('../../../package.json').version`; `description` markdown con formato de respuestas, criterio de códigos (400/401/403/404/409/422), fechas UTC ISO 8601 con offset, y pasos para autenticarse: (1) `POST /auth/login`, (2) copiar `data.token`, (3) **Authorize** y pegar el token **sin** prefijo "Bearer". Tabla de credenciales del seed (contraseña `Demo1234`): `superadmin@`, `admin.patitas@`, `vet1.patitas@`, `admin.wasi@`, `cliente@vetsaas.test`. Flujo para IDs: `/auth/me` → `/servicios`, más Prisma Studio para mascotas y veterinarios.
- **`servers`:** `[{ url: serverUrl, description: 'Servidor actual' }]`, `serverUrl` = `env.DOCS_SERVER_URL` (def. `/api`).
- **Seguridad:** `securitySchemes.bearerAuth = {type:'http', scheme:'bearer', bearerFormat:'JWT'}` (descripción: HS256, expira según `JWT_EXPIRES_IN` (8 h), sin refresh, rol y clínica se recargan desde la BD). `security: [{bearerAuth:[]}]` global; las públicas lo anulan con `security: []`.
- **`tags`** en orden: Sistema, Autenticación, Servicios, Catálogo público, Citas.
- **`schemas`:** `RespuestaExito`, `Error` (`success:false`, `message`, `error{code: enum de TODOS los códigos del catálogo, details}`), `DetalleCampo` (`{campo, mensaje}`), `ErrorValidacion` (`details: DetalleCampo[]`), `MetaCitas`; `Usuario` (`additionalProperties:false`, sin `password`), `ClinicaDeUsuario` (nullable, id, nombre, slug, logoUrl?, colorPrimario, colorSecundario, estado), `AuthRespuesta`; `NombreIcono` (enum ICONOS), `Servicio`, `ServicioPublico`, `ServicioCrear`, `ServicioActualizar`, `ServicioEstado`; `EstadoCita`, `Modalidad`, `Cita` con `ServicioDeCita`, `VeterinarioDeCita`, `MascotaDeCita`, `ClinicaDeCita`, más `CitaCrear` y `CitaCambiarEstado`; `Health`. Los bodies de entrada llevan `additionalProperties:false` (replican `.strict()`).
- **`parameters`:** `ServicioId`, `CitaId`, `ClinicaIdPath`, `ActivoQuery`, `DesdeQuery`, `HastaQuery`, `EstadoQuery`, `VeterinarioIdQuery`, `ClinicaIdQuery`.
- **`responses`:** `ValidationError` (400), `Unauthorized` (401), `Forbidden` (403), `NotFound` (404), `Conflict` (409), `PayloadTooLarge` (413), `UnprocessableEntity` (422), `InternalError` (500), `ServiceUnavailable` (503). Las respuestas de cada operación las genera `respuestaError(status, codigos[])` como **`examples` con clave = código** (p. ej. `SERVICIO_DUPLICADO: {summary, value:{...}}`) sacados del catálogo.
- **Extensión `x-roles`** en cada operación protegida; la descripción empieza con "**Roles:** …" generado por helper.
- **Ejemplos** (`ejemplos.js`): UUIDs ilustrativos fijos y entidades realistas del seed (Patitas Felices, "Consulta general", 30 min, 60). En `/auth/login` un `examples` por rol con las credenciales del seed.

## 4. Montaje en Express

- **`env.js`:** `DOCS_ENABLED: z.enum(['true','false']).optional()` exportado como booleano: `datos.DOCS_ENABLED ? datos.DOCS_ENABLED === 'true' : datos.NODE_ENV !== 'production'`. `DOCS_SERVER_URL: z.string().min(1).refine(v => v.startsWith('/') || /^https?:\/\//.test(v)).default('/api')`. Añadir ambas a `.env.example` y a `tests/setup/env.js` (`DOCS_ENABLED:'true'`, `DOCS_SERVER_URL:'/api'`).
- **`app.js`:** tras `/api/health` y **antes** de `app.use('/api', routes)`: `if (env.DOCS_ENABLED) app.use('/api', require('./docs/docs.routes'));`. Con docs desactivadas `/api/docs` → 404 `RUTA_NO_ENCONTRADA`.
- **`docs.routes.js`:** `router.get('/docs.json', (req,res) => res.json(spec))` (crudo, sin envoltorio); `router.use('/docs', swaggerUi.serveFiles(spec, opciones), swaggerUi.setup(spec, opciones))` (`serveFiles`, no `serve`: `serve` comparte estado global y los tests crean varias apps con `isolateModules`).
- **Opciones UI:** `customSiteTitle: 'Clinipet API — Docs'`, `swaggerOptions: { persistAuthorization:true, docExpansion:'list', displayRequestDuration:true, filter:true }`; sin sorters (respeta el orden del spec).
- No hay interferencia con CORS (mismo origen), `app.test.js` ni `x-powered-by`. **`server.js`** (fuera de cobertura): si docs activas, log `Swagger UI: http://localhost:${PORT}/api/docs`.

## 5. Estructura de archivos

```
backend/src/docs/
  docs.routes.js            exporta Router (/docs.json, /docs)
  openapi/
    index.js                crearEspecificacion({ serverUrl='/api' }={}) -> objeto OpenAPI (puro, sin env); exporta también OPERACIONES_PUBLICAS
    info.js                 info, tags
    componentes.js          securitySchemes, schemas, parameters, responses
    errores.js              CATALOGO_ERRORES {CODE:{status:number[], mensaje}}, respuestaError(status, codigos, descripcion)
    utils.js                ref(nombre), exito(schemaData,{meta}), cuerpoJson(ref, examples), descripcionRoles(roles)
    ejemplos.js             IDS, CREDENCIALES_SEED, ejemplos de entidades
    rutas/{sistema,auth,servicios,publico,citas}.js   cada uno exporta un objeto `paths`
backend/tests/helpers/rutasExpress.js   listarRutas(app) -> [{metodo:'GET', ruta:'/api/servicios/:id'}]
backend/tests/helpers/contrato.js       crearValidador(spec) -> validarRespuesta(metodo, rutaSpec, res)
backend/tests/unit/openapi.test.js
backend/tests/integration/docs.test.js
backend/tests/integration/docs.contrato.test.js
backend/README.md
```
`docs.routes.js` construye el spec una sola vez al cargarse con `crearEspecificacion({ serverUrl: env.DOCS_SERVER_URL })`.

## 6. Estrategia de pruebas (dentro de `npm test`, sin BD; ~170 tests nuevos)

**`tests/unit/openapi.test.js`** (no carga app ni Prisma):
1. `SwaggerParser.validate(structuredClone(spec))` se resuelve sin error (el clon: `validate` muta).
2. Cabecera: `openapi === '3.0.3'`, `info.version === package.json.version`, `servers[0].url` refleja `serverUrl` (probar con `'/x'`), `bearerAuth` con `scheme:'bearer'` y `bearerFormat:'JWT'`.
3. `it.each` sobre las 17 operaciones: tiene `tags`, `summary`, `operationId` (únicos); públicas (health, register, login, catálogo público) con `security:[]`, las demás heredan bearer y documentan 401; toda respuesta ≥400 tiene `examples` y cada clave existe en `CATALOGO_ERRORES` con ese status; las que tienen `x-roles` documentan 403.
4. Catálogo frente al código fuente: leer con `fs` todos los `src/**/*.js` (excepto `src/docs`) y extraer con `/(?:AppError|denegar|fail)\((?:res,\s*)?(\d{3}),\s*'([A-Z_]+)'/g`; `it.each` por par: debe estar en el catálogo con ese status; todo código del catálogo aparece en el fuente (salvo `PETICION_INVALIDA`, añadido a mano); `Error.error.code.enum` = claves del catálogo.
5. Paridad con Zod: `registerSchema`, `loginSchema` ↔ bodies de register/login; `crearServicioSchema`, `actualizarServicioSchema`, `estadoServicioSchema` ↔ bodies de servicios; `crearCitaSchema`, `cambiarEstadoSchema` ↔ bodies de citas; `listarServiciosQuerySchema`, `listarCitasQuerySchema` ↔ parámetros de query. `Object.keys(z.shape)` = `properties`; requeridos (`!campo.isOptional()`) = `required`; `z._def.unknownKeys === 'strict'` ⇔ `additionalProperties:false`; cada `example` de request pasa `schema.safeParse(...).success`.
6. Enums del spec = `ICONOS`, `Object.values(ESTADO_CITA)`, `MODALIDAD`. La descripción del PATCH de estado menciona cada transición de `TRANSICIONES`.

**`tests/integration/docs.test.js`** (patrón de `app.test.js`, con el fake de Prisma):
1. Paridad con rutas: `listarRutas(app)` recorre `app._router.stack` recursivamente: capa con `layer.route` → un registro por método de `route.methods` (sin `_all`); capa `layer.name === 'router'` → se recorre con prefijo calculado desde `layer.regexp` (si `fast_slash` → `''`; si no, `regexp.source` sin `^` inicial ni `\/?(?=\/|$)` final, cada `(?:([^\/]+?))` → `:${layer.keys[i].name}` y `\/` → `/`); se excluye todo lo que empiece por `/api/docs`; se normaliza quitando `/api` y `:p` → `{p}`. Tests: `it.each(rutasExpress)` "está documentada", `it.each(operacionesSpec)` "existe en Express", guardián `expect(rutas).toHaveLength(17)`.
2. Roles: `it.each` sobre las 9 operaciones con `x-roles` restringido: se toma un rol del escenario que no esté en la lista (`superAdmin`/`adminA`/`vetA1`/`cliente1`), paths con UUID cualquiera, se espera 403 `ROL_NO_PERMITIDO` (`authorize` va antes que `validate`).
3. `GET /api/docs.json` → 200 `application/json`, body con `openapi:'3.0.3'`, sin envoltorio.
4. `GET /api/docs` con `.redirects(1)` y `GET /api/docs/` → 200 `text/html` que contiene `swagger-ui`; `/api/docs/swagger-ui-init.js` → 200.
5. Con `jest.isolateModules` y `DOCS_ENABLED='false'`: `/api/docs` y `/api/docs.json` → 404 `RUTA_NO_ENCONTRADA`, `/api/health` sigue 200 (cubre la rama de `app.js`).
6. Con `DOCS_SERVER_URL='http://x.test/api'`, `docs.json` refleja ese `servers[0].url`.

**`tests/integration/docs.contrato.test.js`** (reloj congelado y `crearEscenario`):
- `contrato.js`: `new Ajv({ strict:false, allErrors:true, multipleOfPrecision:9 })` + `addFormats`; `ajv.addSchema({ $id:'openapi', components: spec.components })`; al schema de cada respuesta se le reescribe `"#/components/` → `"openapi#/components/` antes de compilar; `validarRespuesta(metodo, ruta, res)` exige que `res.status` esté documentado; si hay cuerpo valida el schema; si status ≥400 exige que `res.body.error.code` sea clave de `examples`; para 204 el spec no debe tener `content`.
- ~12 casos: login 200 y 401 `CREDENCIALES_INVALIDAS`; `/auth/me` del CLIENTE con `clinica` null; `/servicios` de adminA; POST servicio duplicado → 409; con `clinicaId` en body → 400 `ErrorValidacion`; DELETE de `vacunaAInactiva` → 204; `/servicios/iconos`; catálogo público 200 y 404 con UUID aleatorio; POST `/citas` VIRTUAL como cliente1 → 201 con `linkReunion` null; la misma cita leída por adminA → link string; GET `/citas` → 200 con `meta`; `/health`.

**Cobertura:** `src/docs/**` se ejecuta entero al hacer `require`; `docs.routes` queda cubierto por el test 3, la rama de `app.js` por el 5, `env.js` por nuevos tests en `tests/unit/env.test.js` (def. true en test/development, false en production, `'false'` explícito, `'si'` inválido → `process.exit(1)`, `DOCS_SERVER_URL` por defecto e inválido). **No se excluye nada ni se tocan los umbrales.** Al terminar, actualizar conteos y estructura en `tests/README.md`.

## 7. Documentación para humanos — `backend/README.md`
1. Requisitos y arranque (`npm i`, `.env`, `prisma migrate`, `seed`, `npm run dev`). 2. **Documentación de la API:** abrir `http://localhost:3000/api/docs`; login con credenciales del seed → Authorize → "Try it out"; IDs con `/auth/me`, `/servicios` y Prisma Studio; variables `DOCS_ENABLED` y `DOCS_SERVER_URL`. 3. **Postman:** Import → Link → `http://localhost:3000/api/docs.json` ("Generate collection from: Tags"); variable `baseUrl = http://localhost:3000/api` (el server relativo no le sirve a Postman); Auth = Bearer `{{token}}` y script de Tests en login: `pm.collectionVariables.set('token', pm.response.json().data.token)`. 4. Tests (enlace a `tests/README.md`). 5. Para el informe técnico: capturas de Swagger UI (Authorize, ejemplos por código de error), tabla del inventario, trazabilidad de que los tests de paridad y contrato garantizan que lo documentado coincide con el código.

## 8. Riesgos y límites
- **Deriva futura:** ruta nueva sin documentar → falla paridad; código de error nuevo → falla catálogo; campo Zod nuevo → falla paridad con Zod. La deriva semántica (cambio de texto de una regla) no se detecta.
- **Parser de `regexp`:** depende de internos de Express 4 (path-to-regexp 0.1.x); el guardián de 17 rutas avisa si cambia.
- **Rutas públicas:** solo las 4 indicadas llevan `security:[]` (lo comprueba un test).
- **Credenciales de desarrollo** en ejemplos y README: aceptable (datos del seed local, UI desactivada por defecto en producción); nunca en `.env.example` como secretos reales ni en un despliegue público con `DOCS_ENABLED=true` (quitar ejemplos o cambiar contraseñas).
- **IDs de ejemplo** ilustrativos: el seed genera UUIDs aleatorios.

## Orden de implementación
1. Deps. 2. `env.js` + `.env.example` + `tests/setup/env.js` + tests de env. 3. `errores.js`, `utils.js`, `ejemplos.js`, `componentes.js`, `info.js`. 4. `rutas/*.js` + `index.js`. 5. `tests/unit/openapi.test.js` en verde. 6. `docs.routes.js` + montaje en `app.js` + log en `server.js`. 7. `rutasExpress.js` + `docs.test.js`. 8. `contrato.js` + `docs.contrato.test.js`. 9. `npm run test:cov` en verde sin tocar umbrales. 10. `backend/README.md` + `tests/README.md`. 11. Revisión manual en navegador (login, Authorize, crear un servicio) y prueba de importación en Postman.
