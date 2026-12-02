# Plan — Módulos Mascotas y Clínicas (backend Clinipet)

> Generado con Opus tras revisar código, tests, fake de Prisma y colección Postman. **No hace falta migrar el schema ni ampliar el fake**: todo se apoya en operaciones ya soportadas (`findFirst`, `findUnique` por id/slug/email, `findMany` con `in`/`gte`/`lte` también sobre `Decimal`, `count`, `create`, `updateMany`, `deleteMany`, `$transaction(callback)`).

## 1. Alcance final

**DECISIÓN:** 13 operaciones nuevas; la API pasa de 17 a **30**.
- **A. Mascotas (5):** `GET/POST /mascotas`, `GET/PUT/DELETE /mascotas/{id}`.
- **B. Públicas (3):** `GET /public/clinicas/cercanas`, `GET /public/clinicas/{slug}`, `GET /public/clinicas/{clinicaId}/veterinarios`.
- **C. Personal y administración (5):** `GET /clinicas/mia`, `PUT /clinicas/mia/marca`, `GET /clinicas`, `POST /clinicas`, `PATCH /clinicas/{id}/estado`.
- **Se pospone:** paginación de `GET /clinicas`, edición de lat/lng, gestión de veterinarios por el admin.
- **El seed no cambia** (`tests/unit/seed.test.js` fija sus cantidades; ya trae Lima y Cusco con coordenadas reales y a Firulais).

## 2. Matriz de roles

| Operación | SUPER_ADMIN | ADMIN_CLINICA | VETERINARIO | CLIENTE | Público |
|---|---|---|---|---|---|
| GET/POST /mascotas, PUT/DELETE /mascotas/{id} | 403 | 403 | 403 | sí (las suyas) | 401 |
| GET /mascotas/{id} | 403 | sí, si la mascota tiene alguna cita en su clínica | ídem | sí (la suya) | 401 |
| GET /clinicas/mia | 403 | sí | sí | 403 | 401 |
| PUT /clinicas/mia/marca | 403 | sí | 403 | 403 | 401 |
| GET/POST /clinicas, PATCH /clinicas/{id}/estado | sí | 403 | 403 | 403 | 401 |
| /public/clinicas/* (3) | sí | sí | sí | sí | sí |

En cada ruta `authorize` va **primero** (así `docs.test.js` siempre recibe 403 `ROL_NO_PERMITIDO`, nunca 400/404). Operaciones con `x-roles` restringido: de 9 a **19**.

## 3. Códigos de error

Tres nuevos en `CATALOGO_ERRORES` (`src/docs/openapi/errores.js`), escritos literalmente como `new AppError(STATUS, 'CODE', ...)`: `SLUG_DUPLICADO` → [409], `SLUG_RESERVADO` → [422], `MASCOTA_CON_CITAS` → [409].
Se reutilizan: `MASCOTA_NO_ENCONTRADA` 404, `CLINICA_NO_ENCONTRADA` 404, `EMAIL_DUPLICADO` 409, `VALIDATION_ERROR` 400 (lanzado desde el servicio si el cuerpo de la marca llega vacío o no se puede generar un slug).
**404 vs 403:** mascota de otro dueño o sin citas en la clínica del personal → 404; clínica suspendida o inexistente en rutas públicas → 404; rol no permitido → 403. El admin no puede tocar la marca de otra clínica por diseño: la URL no lleva id, el tenant sale del JWT y `.strict()` rechaza `clinicaId` con 400.

## 4. Mascotas — `src/modules/mascotas/{mascota.schema,mascota.service,mascota.controller,mascota.routes}.js`

**Esquema** (`crearMascotaSchema`; `actualizarMascotaSchema` es el mismo objeto). `.strict()`, **sin `.refine` a nivel de objeto** (el test de paridad necesita `zod.shape`):
- `nombre`: `z.string().trim().min(1).max(80)`
- `especie`: **texto libre**, `trim().min(2).max(40)` (columna `VarChar(40)`, sin migración)
- `raza`: `trim().max(80).nullable().optional()`
- `fechaNacimiento`: `z.string().regex(SOLO_FECHA).refine(esDiaReal,'La fecha indicada no existe').refine(v => v <= hoyUTC(),'La fecha de nacimiento no puede ser futura').nullable().optional()`

**DECISIÓN:** `SOLO_FECHA`, `esDiaReal` y la nueva `hoyUTC()` (devuelve `'YYYY-MM-DD'` en UTC) se mueven a `src/utils/time.js`; `cita.schema.js` las importa de ahí y desaparecen sus copias. `idParamsSchema` = `{ id: uuid }`.

**Servicio** (primer parámetro `usuarioId`, con `assertTenant(usuarioId)`: el dueño es el "tenant" de la mascota):
- `listar(usuarioId)`: `findMany({ where:{usuarioId}, orderBy:{nombre:'asc'} })`.
- `crear(usuarioId, datos)`: `create`; `usuarioId` siempre del JWT.
- `obtener(user, id)`: CLIENTE → `where = {id, usuarioId:user.id}`, si no `{id}`; `mascota.findFirst`; null → 404. Si no es CLIENTE: `tenantId = assertTenant(user.clinicaId)` y `cita.findFirst({ where:{ mascotaId:id, clinicaId:tenantId }, select:{id:true} })`; null → 404 (sustituye al `some`, que el fake no soporta).
- `actualizar(usuarioId, id, datos)`: **reemplazo** (los opcionales omitidos quedan en null, igual que servicios). `updateMany({where:{id,usuarioId}})`; `count===0` → 404; luego `findFirst`.
- `eliminar(usuarioId, id)`: `findFirst` → 404; `cita.count({where:{mascotaId:id}}) > 0` → 409 `MASCOTA_CON_CITAS` (mismo patrón multilínea `conCitas()` que servicios); `deleteMany({where:{id,usuarioId}})`; P2003 → 409.
- Fechas: al guardar `new Date(\`${v}T00:00:00.000Z\`)`; al serializar `toISOString().slice(0,10)` o null.
- `serializeMascota` devuelve exactamente: `id, usuarioId, nombre, especie, raza, fechaNacimiento, createdAt, updatedAt`.
- Respuestas: 201 "Mascota creada"; 200 "Mascotas obtenidas" / "Mascota obtenida" / "Mascota actualizada"; 204 al borrar.

**Rutas:** `router.use(authenticate)` y luego: `get('/', authorize(CLIENTE))`; `post('/', authorize(CLIENTE), validate({body}))`; `get('/:id', authorize(CLIENTE, ADMIN_CLINICA, VETERINARIO), validate({params}))` (sin `tenantScope`: ruta mixta como citas); `put('/:id', authorize(CLIENTE), validate({params, body}))`; `delete('/:id', authorize(CLIENTE), validate({params}))`.

## 5. Clínicas — `src/modules/clinicas/` (`clinica.rules.js`, `clinica.schema.js`, `clinica.service.js`, `clinica.controller.js`, `clinica.routes.js`, `clinica.public.routes.js`)

### 5.1 `clinica.rules.js` (funciones puras)
Constantes: `RADIO_TIERRA_KM = 6371`, `KM_POR_GRADO = 111.045`, `RADIO_POR_DEFECTO_KM = 10`, `RADIO_MAX_KM = 50`, `LIMITE_CERCANAS = 50`, `SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/`, `SLUGS_RESERVADOS = Object.freeze(['cercanas','mia','admin','api','public','docs'])`.
Funciones:
- `slugificar(nombre)`: NFD, quitar diacríticos, minúsculas, `[^a-z0-9]+` → `-`, recortar guiones, `slice(0,80)` y recortar de nuevo.
- `haversineKm(lat1, lng1, lat2, lng2)`: `2·R·asin(min(1, √a))`. `redondear2(n) = Math.round(n*100)/100`.
- `cajaBusqueda(lat, lng, radioKm)`: `dLat = r/KM_POR_GRADO`; `latMin = max(-90, lat−dLat)`, `latMax = min(90, lat+dLat)`; si toca un polo (`latMin === -90 || latMax === 90`) devuelve solo `{ latitud:{gte,lte} }`; si no, `dLng = r/(KM_POR_GRADO·cos(max(|latMin|,|latMax|)))`; si `lng−dLng < −180` o `lng+dLng > 180` (antimeridiano) devuelve solo `latitud`; si no añade `longitud:{gte: lng−dLng, lte: lng+dLng}`.
**DECISIÓN:** polos y antimeridiano sí se manejan (se omite el filtro de longitud y Haversine en JS lo resuelve).

### 5.2 Algoritmo de cercanía
**DECISIÓN:** `findMany` con caja + Haversine en JS (no `$queryRaw`: el fake solo lo registra).
```
candidatas = clinica.findMany({ where:{ estado:'ACTIVA', ...cajaBusqueda(...) }, select: SELECT_PUBLICA + latitud,longitud })
enRadio = candidatas → { c, d: haversineKm(lat,lng,Number(c.latitud),Number(c.longitud)) } → filter d <= radioKm
si icono y enRadio.length:
    ids = enRadio.map(id)
    con = servicio.findMany({ where:{ clinicaId:{in:ids}, activo:true, nombreIcono:icono }, select:{clinicaId:true} })
    filtrar por Set
ordenar por d asc, luego nombre.localeCompare('es')
slice(0, LIMITE_CERCANAS)
map serializeClinicaCercana (distanciaKm = redondear2(d))
```
El filtro de icono va **antes** del límite. El índice `[estado, latitud, longitud]` cubre la caja.
**Query** (`cercanasQuerySchema`) con `preprocess`: `const num = (s) => z.preprocess(v => typeof v === 'string' && v.trim() !== '' ? Number(v) : v, s)`; `lat: num(z.number().min(-90).max(90))`, `lng: num(z.number().min(-180).max(180))`, `radioKm: num(z.number().min(1).max(50).default(10))`, `icono: z.enum(ICONOS).optional()`. Vacío, "abc" y ausente → 400.
**Respuesta:** `data` array y `meta = { total, radioKm, limite: 50 }`.

### 5.3 Esquemas
- `slugParamsSchema`: `{ slug: z.string().trim().toLowerCase().min(3).max(80).regex(SLUG_RE) }`. `clinicaIdParamsSchema`: reutiliza el de servicios.
- `marcaSchema` (`.strict()`, todo opcional): `nombre` trim 2–120; `direccion` trim 5–255; `telefono` trim 6–30 nullable; `logoUrl` `z.string().trim().url().max(500).regex(/^https?:\/\//i, ...)` nullable (bloquea `javascript:`); `colorPrimario`/`colorSecundario` `.regex(/^#[0-9A-Fa-f]{6}$/)`. **El PUT es parcial**: lo omitido no cambia y `null` borra `telefono`/`logoUrl` (lo espera `frontend/clinicaService.actualizarMarca`). Lat/lng no se editan.
- `crearClinicaSchema` (cuerpo **plano**, `.strict()`; `compararCampo` no admite `ZodObject` anidado): `nombre`, `slug?` (igual que el param), `direccion`, `telefono?`, `latitud` (−90..90), `longitud` (−180..180), `logoUrl?`, `colorPrimario?`, `colorSecundario?` (sin default: aplica el de la BD), `adminNombre` (2–100), `adminEmail` (el `email` de `auth.schema`, que se **exporta**), `adminPassword` (8–72, obligatoria), `adminTelefono?`.
- `estadoClinicaSchema`: `{ estado: z.enum(Object.values(ESTADO_CLINICA)) }` `.strict()`. `listarClinicasQuerySchema`: `{ estado: enum.optional() }`.

### 5.4 Servicio
Serializadores: `serializeClinica` (`id, nombre, slug, direccion, telefono, latitud, longitud, logoUrl, colorPrimario, colorSecundario, estado, createdAt, updatedAt`; lat/lng con `Number()`); `serializeClinicaPublica` (`id, nombre, slug, direccion, telefono, logoUrl, colorPrimario, colorSecundario`); `serializeClinicaCercana` (públicos + `latitud`, `longitud`, `distanciaKm`).
Funciones:
- `obtenerPorSlug(slug)`: `findFirst({slug, estado:ACTIVA})` → 404 `CLINICA_NO_ENCONTRADA`.
- `listarVeterinarios(clinicaId)`: comprueba clínica ACTIVA (→ 404) y `usuario.findMany({ where:{clinicaId, rol:VETERINARIO, activo:true}, select:{id,nombre}, orderBy:{nombre:'asc'} })`.
- `obtenerMia(tenantId)`: `assertTenant` y `findFirst({id:tenantId})`; null → 404 (guard cubierto con un spy).
- `actualizarMarca(tenantId, datos)`: sin claves → `new AppError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [{campo:'body', mensaje:'Indica al menos un campo a modificar'}])`; si no, `updateMany({where:{id:tenantId}})`; `count===0` → 404; luego `obtenerMia`.
- `listar({estado})`: `findMany` ordenado por nombre, `meta {total}`. Sin paginación.
- `crear(datos)`: (1) `slug = datos.slug ?? slugificar(nombre)`; si no cumple `SLUG_RE` o tiene <3 caracteres → 400 `VALIDATION_ERROR` con details `[{campo:'slug', ...}]`; (2) slug reservado → 422 `SLUG_RESERVADO`; (3) `clinica.findUnique({where:{slug}})` → 409 `SLUG_DUPLICADO`; (4) `usuario.findUnique({where:{email}})` → 409 `EMAIL_DUPLICADO`; (5) `bcrypt.hash(pw,10)`; (6) `$transaction(async tx => { clinica = tx.clinica.create; admin = tx.usuario.create({ data:{rol:'ADMIN_CLINICA', clinicaId:clinica.id,...}, select: USUARIO_SELECT }) })`; (7) P2002: `String(err.meta?.target).includes('slug')` → `SLUG_DUPLICADO`, si no `EMAIL_DUPLICADO`; (8) devuelve `{ clinica: serializeClinica, admin: serializeUsuario(admin) }`. Se exportan `USUARIO_SELECT` desde `auth.service.js` (y `serializeUsuario`, ya exportado). El hash nunca sale porque el `select` no lo incluye.
- `cambiarEstado(id, estado)`: `updateMany({where:{id}})`; `count===0` → 404. Mensaje "Clínica suspendida" / "Clínica reactivada". Repetir el mismo estado responde 200.
Efecto de la suspensión (ya existe): `authenticate` da 403 `CLINICA_SUSPENDIDA` al personal; rutas públicas 404; crear cita 422 existente. Los SUPER_ADMIN operan de forma global y sus funciones no reciben `tenantId`.

### 5.5 Rutas y montaje
- `clinica.routes.js`: `router.use(authenticate)` y luego `get('/mia', authorize(ADMIN,VET), tenantScope)`; `put('/mia/marca', authorize(ADMIN), tenantScope, validate({body}))`; `get('/', authorize(SUPER_ADMIN), validate({query}))`; `post('/', authorize(SUPER_ADMIN), validate({body}))`; `patch('/:id/estado', authorize(SUPER_ADMIN), validate({params, body}))`.
- `clinica.public.routes.js`, en este orden: `get('/cercanas')`, `get('/:slug')`, `get('/:clinicaId/veterinarios')`. `'/:slug'` solo casa con un segmento (no choca con `/:clinicaId/servicios` ni `/:clinicaId/veterinarios`); `cercanas` es slug reservado; `GET /public/clinicas/mia` responde 404.
- `src/routes/index.js`:
```js
router.use('/auth', authRoutes);
router.use('/clinicas', clinicaRoutes);
router.use('/servicios', servicioRoutes);
router.use('/mascotas', mascotaRoutes);
router.use('/citas', citaRoutes);
router.use('/public/clinicas/:clinicaId/servicios', servicioRoutes.publicRouter);
router.use('/public/clinicas', clinicaPublicRoutes);
```

## 6. Fake y helpers de test
**El fake no se toca.** Helpers nuevos: en `factories.js` `crearClinicaEn(db, lat, lng, over)` (atajo de `crearClinica`). `escenario.js` sin cambios (A en Lima −12.1219,−77.0297; B junto a Cusco −13.5319,−71.9675; S suspendida en Lima). Constante de test `PUNTOS = { limaMiraflores:[-12.1219,-77.0297], limaCentro:[-12.0464,-77.0428], cuscoPlaza:[-13.5167,-71.9788] }` dentro de `clinicas.publico.test.js`.

## 7. Pruebas (cobertura 100 %, sin bajar umbrales)
Añadir a `coverageThreshold`: `'./src/modules/clinicas/clinica.rules.js'` con 95/95/100/95 (como `cita.rules`). Suites: de 18 a **22**.

**`tests/unit/clinica.rules.test.js`:** `slugificar('Clínica Ñandú  & Co!')` → `'clinica-nandu-co'`; nombre de 200 chars → ≤80 y sin guion final; Haversine consigo mismo = 0, Lima–Cusco seed entre 560 y 580 (≈569), antípodas ≈ 20015 ± 1; `cajaBusqueda` normal (tiene `longitud`), polo (89.99) y antimeridiano (lng 179.95) sin `longitud`; `redondear2`. **`tests/unit/time.test.js`:** añadir `esDiaReal` y `hoyUTC` con reloj congelado.

**`tests/integration/mascotas.test.js`:** CRUD feliz de cliente1 (201, 200, 204) y `noFiltraPassword`; `GET /mascotas` solo las suyas, ordenadas; **aislamiento:** cliente2 → GET/PUT/DELETE de firulais 404 `MASCOTA_NO_ENCONTRADA` y la tabla intacta; 400 por fecha futura (reloj 2030-01-14 y `2030-01-15`), `2030-02-31`, formato `15/03/2021`, `usuarioId` en body (strict), nombre vacío, especie de 41 chars; PUT reemplazo (`raza` omitida → null); DELETE con cita (`crearCita`) → 409 `MASCOTA_CON_CITAS`; con `$failNext('mascota','deleteMany', P2003)` → 409; otro error → 500; **personal:** adminA o vetA2 ven firulais si tiene cita en A (200); adminB → 404; mascota sin citas → 404; UUID inexistente → 404; superAdmin → 403; personal en POST/PUT/DELETE → 403; `clienteInactivo` → 401.

**`tests/integration/clinicas.publico.test.js`:** *Slug:* A → 200 con los 8 campos exactos (sin `estado` ni lat/lng); S → 404; inexistente → 404; `CLINICA-NORTE` → 200; `a_b` → 400. *Veterinarios:* A → `[Vet A1, Vet A2]` sin el inactivo ni el admin; S → 404; UUID inválido → 400. *Cercanas:* desde Lima radio 10 → `[A]` con `distanciaKm` 0, ni S ni B; desde Lima centro radio 10 → A con distancia 8–9, radio 5 → `[]`; clínica dentro de la caja pero fuera del círculo (origen +0.07/+0.07, ~10.9 km, radio 10) excluida; `distanciaKm` 2 decimales y `number`, lat/lng numéricos; Cusco Plaza radio 10 → B a ~2.1 km (1.8–2.4); icono `Stethoscope` → `[A]`, `Syringe` (inactivo) → `[]`, `Dog` sin resultados en la caja → `[]` sin consultar servicios, icono inválido → 400; 55 clínicas en Lima → 50 en orden ascendente, empate de distancia → orden por nombre; antimeridiano: clínica en (0, 179.95), búsqueda desde (0, −179.95) radio 20 → hallada a ~11.1 km; polo: clínica (89.95, 10), búsqueda desde (89.9, −170) radio 50 → hallada; 400 por lat 91, lng −181, radioKm 0 y 51, lat ausente, `lat=` vacío y `lat=abc`; `radioKm` por defecto 10 en `meta`.

**`tests/integration/clinicas.admin.test.js`:** `mia`: adminA y vetA1 → 200 de A; cliente y superAdmin → 403; adminS → 403 `CLINICA_SUSPENDIDA`; spy de `findFirst` que devuelve null → 404. Marca parcial → 200 y solo cambia lo enviado; `logoUrl:null` lo borra; colores `#12345G` o `123456` → 400; `javascript:alert(1)` → 400; `{}` → 400; `clinicaId` → 400; vet → 403; adminA no altera B (tabla de B intacta). `GET /clinicas` → 3; `?estado=SUSPENDIDA` → `[S]`; `?estado=X` → 400. POST con slug explícito → 201, admin con `clinicaId` nuevo y sin password, **login posterior OK**; slug generado desde el nombre. POST con slug `clinica-norte` → 409 `SLUG_DUPLICADO`; `cercanas` → 422 `SLUG_RESERVADO`; email de adminA (mayúsculas) → 409 `EMAIL_DUPLICADO`; nombre `!!!` sin slug → 400. P2002 simulado en `usuario.create` → 409 y **rollback** (clínicas siguen 3); P2002 de slug en `clinica.create` → 409; otro error → 500. PATCH a SUSPENDIDA → adminA 403 en `mia` y slug público 404; reactivar → 200 en ambos; UUID inexistente → 404.

**Actualizar paridad:** `docs.test.js`: guardianes 17→30 rutas, 9→19 restringidas, 13→23 protegidas, 13→22 paths en `docs.json`; `ESPERADO_PUBLICAS` añade `GET /public/clinicas/{slug}` → 404 `CLINICA_NO_ENCONTRADA` (el UUID cumple `SLUG_RE`), `cercanas` → 400 `VALIDATION_ERROR`, `veterinarios` → 404 `CLINICA_NO_ENCONTRADA`. `openapi.test.js`: `OPERACIONES_ESPERADAS` (30) y `PUBLICAS_ESPERADAS` (7), test de 22 paths; `CUERPOS` añade POST `/mascotas`, PUT `/mascotas/{id}`, PUT `/clinicas/mia/marca`, POST `/clinicas`, PATCH `/clinicas/{id}/estado`; `QUERIES` añade `cercanas` y `GET /clinicas`; `PARAMETROS_RUTA` añade las 6 nuevas (excepción: `slug` se valida como `{type:'string', pattern}`, no uuid); el test de Prisma Studio exige que la descripción mencione `GET /mascotas` y `/veterinarios`; tags en orden `['Sistema','Autenticación','Clínicas','Servicios','Catálogo público','Mascotas','Citas']`; lista exacta de las 19 restringidas; `SLUG_DUPLICADO`, `SLUG_RESERVADO` y `MASCOTA_CON_CITAS` entre los códigos usados; `Clinica.estado.enum` = `ESTADO_CLINICA`; las 3 públicas nuevas sin 401 ni 403. `docs.contrato.test.js`: al menos un `conforme('MÉTODO','/ruta',...)` por cada una de las 13 operaciones nuevas. `postman.coleccion.test.js`: 30 operaciones; se eliminan las referencias a `REQUESTS_CON_MASCOTA` y a la guardia de 06b.

**Mutaciones para verificar a mano (cada una debe poner algún test en rojo):** (1) quitar `usuarioId` del `where` de mascotas; (2) `<=` por `<` en el filtro de radio; (3) quitar `estado:'ACTIVA'` en `cercanas` o en el slug; (4) declarar `'/:slug'` antes de `'/cercanas'`; (5) `slice(0,50)` antes del filtro de icono; (6) quitar `select: USUARIO_SELECT` en `crear`; (7) sacar el `create` del admin fuera de la transacción; (8) olvidar el `Number()` en lat/lng.

## 8. Spec OpenAPI (`src/docs/openapi/**`)
Nuevos `rutas/mascotas.js` y `rutas/clinicas.js`; `rutas/publico.js` añade las 3 públicas (tag "Catálogo público"). En `index.js`, `OPERACIONES_PUBLICAS` pasa a 7 y se añaden los módulos a `paths`.
Componentes: schemas `Mascota`, `MascotaCrear`, `Clinica`, `ClinicaPublica`, `ClinicaCercana`, `ClinicaMarca`, `ClinicaCrear`, `ClinicaCreada` (`{clinica: Clinica, admin: Usuario}`), `ClinicaEstado`, `VeterinarioPublico`, `MetaCercanas`, `MetaTotal`; parámetros `SlugPath`, `MascotaIdPath`, `LatQuery`, `LngQuery`, `RadioKmQuery` (default 10), `IconoQuery`, `EstadoClinicaQuery`.
Reglas: `additionalProperties:false` donde ya se use en schemas equivalentes, con los campos exactos de los serializadores; `logoUrl` y `fechaNacimiento` **sin `format`** (el test lo exige: Zod no tiene equivalente; usar `pattern` y descripción); `ejemplos.js`: IDS nuevos UUID v4; `info.js`: el párrafo de Prisma Studio se sustituye por: `mascotaId` → `GET /mascotas` como CLIENTE; `veterinarioId` → `GET /public/clinicas/{clinicaId}/veterinarios`; `clinicaId` → `GET /public/clinicas/{slug}` o `cercanas`.

## 9. Postman
**DECISIÓN:** `mascotaId` deja de ser variable de entorno y pasa a `VARIABLES_ESTADO`. Se elimina `mascotaId` de `construirEntorno` y `ES_CONFIGURACION`; se eliminan la opción `{mascota}` de `S.exigir`, `soloSinMascota`, el request 07.3 y los exports `REQUESTS_CON_MASCOTA`/`REQUESTS_SOLO_SIN_MASCOTA`; los de 06b pasan a `requiere:['mascotaId']` con la guardia normal. Nuevo request **al final de la carpeta 01**: `GET /mascotas` (cliente) → 200, guarda `mascotaId` (Firulais por nombre, o la primera); va al final para no renumerar las referencias del README.
Carpetas nuevas (todas se limpian solas):
- **08 Mascotas:** crear (201, guarda `mascotaPostmanId`); 400 por fecha futura y por `usuarioId` extra; listar incluye ambas; obtener; `clienteNuevo` → GET, PUT y DELETE dan 404; PUT 200; Firulais vista por adminPatitas → 200 y por adminWasi → 404; DELETE de Firulais → 409 `MASCOTA_CON_CITAS`; DELETE de la creada → 204; superAdmin → 403.
- **09 Clínicas públicas:** slug (`{{clinicaPatitasSlug}}`) → 200; inexistente → 404; `cercanas` sin parámetros → 400; Lima radio 10 incluye Patitas y no Wasi, ordenadas; Cusco con `icono=Scan` → Wasi; Lima con `icono=Scan` → sin Patitas; lat 100 → 400; veterinarios de Patitas incluyen `vetPatitasId`; `uuidInexistente` → 404.
- **10 Mi clínica y marca:** `mia` como admin → 200 (guarda slug y colores originales); como vet → 200; como cliente → 403; marca → 200; color inválido → 400; `{}` → 400; vet → 403; **restaurar los colores originales** → 200 (idempotencia).
- **11 Super admin:** listar → 200; admin → 403; crear con slug `postman-{{runId}}`, Arequipa (−16.3989, −71.535) y `admin.{{runId}}@postman.test` → 201; slug repetido → 409; `cercanas` → 422; email `admin.patitas` → 409; login del admin nuevo (nuevo rol `adminNuevo` con `email:null`) → 200; slug público → 200; suspender → 200; slug → 404; login → 403 `CLINICA_SUSPENDIDA`. La clínica queda SUSPENDIDA, así que no contamina búsquedas posteriores.
Otros: `probar-con-fake.js` una sola pasada (o `--repetir`) esperando `TOTAL_REQUESTS` ejecutados (se elimina la pasada sin mascota); `servidor-prueba.js` solo el texto (deja de exigir `mascotaId`, puede seguir imprimiéndolo); `npm run postman:build` regenera los JSON.

## 10. Desajustes con el frontend (no se toca el frontend en este paso)
1. No existe `mascotaService.js` (el plan §6 lo prevé). 2. No hay función para `/public/clinicas/{id}/veterinarios` (la necesitará `ReservaForm`). 3. `actualizarMarca` documenta 3 campos y el backend acepta 6, en parcial (compatible; `{}` da 400). 4. El resto coincide: `obtenerClinicaPorSlug`, `obtenerMiClinica` (devuelve superconjunto de la marca) y `buscarClinicasCercanas` (recibe el array en `data`).

## 11. Fases, paralelismo y riesgos
- **Fase 0 (1 agente, secuencial):** `utils/time.js` y refactor de `cita.schema.js`; `clinica.rules.js` con sus tests unitarios; exportar `email` (auth.schema) y `USUARIO_SELECT` (auth.service); crear `mascota.routes.js`, `clinica.routes.js` y `clinica.public.routes.js` como **Routers vacíos** y montarlos en `index.js`. A partir de aquí nadie más edita `index.js`.
- **Fase 1 (en paralelo, sin archivos compartidos):** **A:** `src/modules/mascotas/*` y `tests/integration/mascotas.test.js`. **B:** `src/modules/clinicas/*` (salvo rules) y `tests/integration/clinicas.{publico,admin}.test.js`, más el helper de factories. **C:** `src/docs/openapi/**` y `tests/unit/openapi.test.js`, siguiendo los contratos de §4 y §5. Mientras tanto los guardianes de `docs.test`, `openapi`, `contrato` y `postman` estarán en rojo; cada agente ejecuta solo sus archivos.
- **Fase 2 (integración):** `docs.test.js` y `docs.contrato.test.js`, luego `npm test` y `npm run test:cov` (100 % de líneas).
- **Fase 3:** Postman (generador, scripts, probar-con-fake, servidor-prueba, build y `npm run postman:test`), `backend/README.md` (30 endpoints, ids sin Prisma Studio, carpetas Postman, límites) y `tests/README.md` (suites y fake sin cambios).
- **Riesgos:** `node --watch` reinicia el servidor del usuario con cada guardado de un archivo cargado: escribir schema, service y controller antes y rellenar el `*.routes.js` **de una sola vez al final** (un archivo a medias tumba el servidor hasta el siguiente guardado). PostgreSQL real: los filtros `Decimal` con números JS funcionan; opcional `tests/db/clinicas.cercanas.db.test.js`. **No hay migración ni hay que volver a ejecutar el seed.**
