# Plan de diseño — Plataforma SaaS Multi-Clínica Veterinaria (entrega 1)

> Análisis y decisiones de arquitectura (generado con Opus). Es la fuente de verdad para el código del backend y la propuesta del frontend.

## 1. Tenancy y visibilidad por rol

- **DECISIÓN: `Usuario.clinicaId` es nullable.** `SUPER_ADMIN` y `CLIENTE` tienen `clinicaId = null` (globales: un cliente puede reservar en cualquier clínica). `ADMIN_CLINICA` y `VETERINARIO` deben tener `clinicaId` no nulo (se valida en el servicio y en el seed; opcional CHECK SQL en la migración: `rol IN ('SUPER_ADMIN','CLIENTE') OR clinica_id IS NOT NULL`).
- **DECISIÓN: payload JWT** = `{ sub, rol, clinicaId }` (`clinicaId` null para SUPER_ADMIN y CLIENTE).
- **DECISIÓN: clínica al crear una cita.**
  - `CLIENTE`: `clinicaId` obligatorio en el body.
  - `ADMIN_CLINICA` (recepción, reserva por un cliente): siempre `req.user.clinicaId`. Si el body trae otro `clinicaId` → 403 `TENANT_MISMATCH`; si no trae, usa el del JWT.
  - `VETERINARIO` y `SUPER_ADMIN` no crean citas en esta entrega.
- **DECISIÓN: aislamiento de entidades sin `clinicaId`.**
  - `Mascota` pertenece al cliente (`usuarioId`). El cliente ve solo las suyas; el personal las ve vía citas de su clínica (`where: { citas: { some: { clinicaId: tenantId } } }`).
  - `HistoriaClinica` se aísla por relación (`where: { cita: { clinicaId: tenantId } }`). No se desnormaliza.

| Recurso | SUPER_ADMIN | ADMIN_CLINICA | VETERINARIO | CLIENTE |
|---|---|---|---|---|
| Clínica | CRUD de todas | Leer/editar la suya (marca blanca) | Leer la suya | Público: solo ACTIVAS |
| Servicio | Leer (`?clinicaId=`) | CRUD de su clínica | Leer los de su clínica | Público: activos de una clínica |
| Usuario | CRUD de todos | CRUD de veterinarios de su clínica | Su perfil | Su perfil |
| Mascota | — | Vía citas de su clínica | Vía citas de su clínica | CRUD de las suyas |
| Cita | Lectura global | Todas las de su clínica | Las asignadas a él | Las de sus mascotas |
| Historia clínica | — | Leer las de su clínica | Crear/editar en sus citas | Leer las de sus mascotas |

- **DECISIÓN:** un recurso de otra clínica o de otro dueño responde **404** (no se revela que existe). El **403** queda para "rol no permitido" y "es de tu clínica pero no eres el veterinario asignado".

## 2. Duración, solapes y concurrencia

- **DECISIÓN: duración.** `Servicio.duracionMin` (Int, default 30, 5–480, múltiplo de 5). `Cita.fechaFin = fechaHora + duracionMin` y se persiste. Cambiar la duración del servicio después no altera citas ya creadas.
- **DECISIÓN: solape** con intervalos semiabiertos `[inicio, fin)`: choca si `existente.fechaHora < nueva.fechaFin AND existente.fechaFin > nueva.fechaHora`. 10:00–10:30 y 10:30–11:00 NO chocan.
- **DECISIÓN: estados que bloquean horario:** `PENDIENTE`, `CONFIRMADA`, `EN_CURSO`. No bloquean `CANCELADA`, `COMPLETADA`, `NO_ASISTIO`.
- **DECISIÓN: concurrencia** con transacción interactiva de Prisma + `pg_advisory_xact_lock` por veterinario:

```js
await prisma.$transaction(async (tx) => {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${veterinarioId}, 0))`;
  const choque = await tx.cita.findFirst({ where: { veterinarioId, estado: { in: BLOQUEANTES },
    fechaHora: { lt: fin }, fechaFin: { gt: inicio } }, select: { id: true } });
  if (choque) throw new AppError(409, 'HORARIO_NO_DISPONIBLE', '...');
  return tx.cita.create({ ... });
});
```

  (`SELECT 1 FROM ...` evita el error de Prisma al deserializar `void`. Se descartó Serializable por reintentos P2034 y la exclusion constraint por requerir `btree_gist` y SQL manual.)

**Orden de validaciones al crear cita:**
1. Zod (estructura) → 400.
2. Resolver tenant según rol. Clínica inexistente → 404; no ACTIVA → 422 `CLINICA_NO_DISPONIBLE`.
3. Servicio `findFirst({ id, clinicaId })`: no existe → 404 `SERVICIO_NO_ENCONTRADO`; `activo=false` → 422 `SERVICIO_INACTIVO`.
4. Veterinario `findFirst({ id, clinicaId, rol: VETERINARIO, activo: true })`; si no → 422 `VETERINARIO_INVALIDO`.
5. Mascota: CLIENTE → `findFirst({ id, usuarioId: sub })`; ADMIN_CLINICA → cualquier mascota cuyo dueño tenga rol CLIENTE. Si no → 404 `MASCOTA_NO_ENCONTRADA`.
6. Fecha: `fechaHora > now() + 15 min` (si no → 422 `FECHA_INVALIDA`) y máximo 90 días adelante (422).
7. Transacción con candado + control de solape (409) y `create`.

Recorte: no se modela horario laboral (siguiente paso).

## 3. Telemedicina y máquinas de estado

- **Enums:** `Rol { SUPER_ADMIN, ADMIN_CLINICA, VETERINARIO, CLIENTE }`, `EstadoClinica { ACTIVA, SUSPENDIDA }`, `Modalidad { PRESENCIAL, VIRTUAL }`, `EstadoCita { PENDIENTE, CONFIRMADA, EN_CURSO, COMPLETADA, CANCELADA, NO_ASISTIO }`.
- **DECISIÓN: `linkReunion`.** Se genera al crear la cita solo si es VIRTUAL: `${TELEMED_BASE_URL}/vetsaas-${crypto.randomUUID()}` (por defecto `https://meet.jit.si`). Las PRESENCIALES llevan `null`. El CLIENTE recibe `linkReunion` solo cuando la cita está `EN_CURSO` (antes `null`); el personal de la clínica siempre lo ve. Centralizar en `serializeCita(cita, user)`.
- **DECISIÓN: `POST /api/citas/:id/iniciar-virtual`** (rol VETERINARIO):
  - cita `findFirst({ id, clinicaId: tenantId })` → 404 si no existe;
  - `veterinarioId !== sub` → 403 `NO_ES_VETERINARIO_ASIGNADO`;
  - no VIRTUAL → 422 `NO_ES_VIRTUAL`; `estado !== CONFIRMADA` → 422 `TRANSICION_INVALIDA`;
  - ventana `now ∈ [fechaHora − 15 min, fechaFin)`, si no → 422 `FUERA_DE_VENTANA`;
  - efecto: `estado = EN_CURSO`, `iniciadaEn = now` (regenera `linkReunion` si falta).
  - Única vía para pasar una VIRTUAL a EN_CURSO; solo el vet asignado puede cambiar `linkReunion`.

**Transiciones (`PATCH /api/citas/:id/estado`):**

| De → A | Quién | Condición extra |
|---|---|---|
| PENDIENTE → CONFIRMADA | Admin, Vet asignado | — |
| PENDIENTE/CONFIRMADA → CANCELADA | Cliente dueño, Admin, Vet asignado | Antes de `fechaHora`; `motivoCancelacion` opcional |
| CONFIRMADA → EN_CURSO | Vet asignado | Solo PRESENCIAL (las virtuales usan `iniciar-virtual`) |
| EN_CURSO → COMPLETADA | Vet asignado | — |
| CONFIRMADA → NO_ASISTIO | Admin, Vet asignado | `now ≥ fechaHora` |

Cualquier otra → 422 `TRANSICION_INVALIDA`; rol no permitido sobre cita visible → 403. Implementar como mapa `TRANSICIONES` en `citas/cita.rules.js`.

## 4. Esquema Prisma

- IDs UUID (`@default(uuid()) @db.Uuid`); camelCase en Prisma con `@map`/`@@map` a snake_case.
- Email único global (minúsculas + trim). `Servicio @@unique([clinicaId, nombre])` + chequeo case-insensitive en servicio → 409.
- `Clinica.slug` único. Lat/lng `Decimal(9,6)` (convertir con `Number()` al serializar). Fechas `Timestamptz(3)` UTC.
- `onDelete: Restrict`; bajas lógicas (`activo`, `estado`); las citas nunca se borran.
- Modelos: `Clinica`, `Servicio` (+`duracionMin`, `precio?`), `Usuario` (+`activo`, `clinicaId?`), `Mascota`, `Cita` (+`fechaFin`, `motivo`, `motivoCancelacion`, `iniciadaEn`), `HistoriaClinica` (`citaId @unique`).
- Índices: `Clinica[estado,latitud,longitud]`, `Servicio[clinicaId,activo]`, `Usuario[clinicaId,rol,activo]`, `Mascota[usuarioId]`, `Cita[clinicaId,fechaHora]`, `Cita[veterinarioId,fechaHora,fechaFin]`, `Cita[mascotaId,fechaHora]`, `Cita[clinicaId,estado]`.
- **Buscador sin PostGIS:** `GET /api/public/clinicas/cercanas?lat&lng&radioKm=10&icono=`. Zod: lat −90..90, lng −180..180, radioKm 1..50. Bounding box en JS (`dLat = r/111.045`, `dLng = r/(111.045·cos(lat))`), luego `$queryRaw` con `estado='ACTIVA'` + box, Haversine (`6371*2*asin(sqrt(...))`) en subconsulta filtrada a `<= radioKm`, `ORDER BY distancia_km LIMIT 50`, filtro opcional `EXISTS (SELECT 1 FROM servicios s WHERE s.clinica_id=c.id AND s.activo AND s.nombre_icono=${icono})`. Devolver `distanciaKm` a 2 decimales.

## 5. JWT y middlewares

- HS256, `JWT_SECRET`, `JWT_EXPIRES_IN=8h`, sin refresh token; `Authorization: Bearer`.
- **`authenticate`:** verifica token (falta/inválido/expirado → 401 `TOKEN_INVALIDO`); recarga el usuario (`id, rol, clinicaId, activo, clinica{estado}`); inexistente/inactivo → 401 `USUARIO_INACTIVO`; personal de clínica `SUSPENDIDA` → 403 `CLINICA_SUSPENDIDA`; fija `req.user = { id, rol, clinicaId }` (rol y clínica desde BD, el token solo identifica).
- **`authorize(...roles)`:** si no incluye el rol → 403 `ROL_NO_PERMITIDO`.
- **`tenantScope`:** exige `req.user.clinicaId` (si falta → 403 `SIN_CLINICA`) y fija `req.tenantId`. Las rutas mixtas (citas) resuelven el tenant en el servicio.
- **Patrón anti-olvido:** toda función de servicio con datos de tenant recibe `tenantId` como **primer parámetro obligatorio**; `assertTenant(tenantId)` lanza 500 si es undefined. Siempre `findFirst({ where: { id, clinicaId: tenantId } })`, nunca `findUnique({ id })` en recursos de tenant. Updates con `updateMany({ where:{id, clinicaId} })` revisando `count`, o find+update en transacción. Sin extensión de Prisma (demasiado "mágica").
- **Login:** credenciales malas → 401 `CREDENCIALES_INVALIDAS` (mismo mensaje siempre); usuario inactivo/clínica suspendida → 403. El registro público solo crea `CLIENTE`.

## 6. Estructura de carpetas

**Backend (`/backend`, CommonJS):**
```
prisma/schema.prisma, prisma/seed.js
src/app.js, src/server.js
src/config/{env.js (Zod sobre process.env), prisma.js}
src/constants/{iconos.js, roles.js, estados.js}
src/middlewares/{authenticate,authorize,tenantScope,validate,errorHandler,notFound}.js
src/utils/{AppError,asyncHandler,response,time}.js
src/modules/auth/{auth.routes,controller,service,schema}.js
src/modules/clinicas/...   (incl. public.routes.js)
src/modules/servicios/{servicio.routes,controller,service,schema}.js
src/modules/citas/{cita.routes,controller,service,schema,rules}.js
src/modules/mascotas/...
src/routes/index.js
```
- `validate({ body, params, query })` → `req.validated`; `ZodError` → 400.
- `errorHandler`: `AppError` → su código; `ZodError` → 400 `VALIDATION_ERROR` con `details:[{campo,mensaje}]`; Prisma `P2002` → 409 `DUPLICADO`, `P2025` → 404, `P2003` → 409 `EN_USO`; JSON roto → 400; otro → 500 genérico (stack solo en desarrollo).
- Respuestas: éxito `{ success:true, data, message, meta? }`; error `{ success:false, message, error:{ code, details? } }`; 204 sin cuerpo.

**Frontend (`/frontend`, Vite + React JS + Tailwind):** `react-router-dom`, `axios`, `@fullcalendar/react`, `lucide-react`.
```
src/services/{api,authService,clinicaService,servicioService,citaService,mascotaService}.js
src/context/{AuthContext.jsx,TenantProvider.jsx}
src/hooks/{useFetch,useServicios,useCitas,useClinicasCercanas}.js
src/icons/iconRegistry.js
src/components/{ui/(Button,Spinner,EmptyState,ErrorState),ServicioIcon,ServicioForm,ServicioList,CitaCalendar,CitaEvent,ReservaForm,BrandHeader}.jsx
src/pages/{Login,Registro,BuscarClinicas,ClinicaPublica,Reservar,MisCitas,admin/Servicios,admin/Marca,vet/Agenda}.jsx
src/routes/ProtectedRoute.jsx
```

## 7. Contratos de API

**Criterio de códigos:** 400 estructura inválida (Zod/UUID/JSON); 401 sin autenticación; 403 rol no permitido / no es el vet asignado / desajuste de tenant; 404 no existe o es de otro tenant/dueño; 422 regla de negocio; 409 conflicto con datos existentes (solape, duplicado, borrar recurso en uso).

**Iconos:** nombres de `lucide-react` (PascalCase) con lista blanca en `src/constants/iconos.js`: `Stethoscope, Syringe, Scissors, Bath, Bone, Dog, Cat, Bird, Rabbit, Fish, PawPrint, Pill, Microscope, HeartPulse, Video, Scan, Bandage, Thermometer, Activity, Ambulance, FlaskConical, Smile`. Validación `z.enum(ICONOS)`. `GET /api/servicios/iconos` (autenticado) devuelve la lista.

**Servicios** (`authenticate + tenantScope`; escritura además `authorize('ADMIN_CLINICA')`):

| Método y ruta | Roles | Body/query | Éxito | Errores |
|---|---|---|---|---|
| GET `/api/servicios?activo=` | ADMIN_CLINICA, VETERINARIO | `activo` opcional (coerce bool) | 200 `Servicio[]` por nombre | 401, 403 |
| GET `/api/servicios/:id` | ídem | uuid | 200 | 400, 404 |
| POST `/api/servicios` | ADMIN_CLINICA | `nombre` (trim 2–80), `descripcion?` (≤500), `nombreIcono` (enum), `duracionMin` (int 5–480 múltiplo de 5, def. 30), `precio?` (≥0, 2 dec.), `activo?` (def. true). Zod `.strict()`: un `clinicaId` en el body → 400 | 201 "Servicio creado" | 400, 409 `SERVICIO_DUPLICADO` |
| PUT `/api/servicios/:id` | ADMIN_CLINICA | mismo esquema sin `activo` (reemplazo) | 200 | 400, 404, 409 |
| PATCH `/api/servicios/:id/estado` | ADMIN_CLINICA | `{ activo: boolean }` | 200 "Servicio activado/desactivado" | 400, 404 |
| DELETE `/api/servicios/:id` | ADMIN_CLINICA | — | 204 si no tiene citas | 404, 409 `SERVICIO_CON_CITAS` |
| GET `/api/public/clinicas/:clinicaId/servicios` | público | — | 200 solo activos de clínica ACTIVA | 404 |

Desactivar un servicio no cancela citas existentes; solo bloquea reservas nuevas.

**Citas** (`authenticate`):

| Método y ruta | Roles | Body/query | Éxito | Errores |
|---|---|---|---|---|
| POST `/api/citas` | CLIENTE, ADMIN_CLINICA | `clinicaId` (uuid; obligatorio para CLIENTE), `veterinarioId`, `mascotaId`, `servicioId` (uuid), `fechaHora` (`z.string().datetime({offset:true})`), `modalidad` (def. PRESENCIAL), `motivo?` (≤500) | 201 cita con `servicio{id,nombre,nombreIcono,duracionMin}`, `veterinario{id,nombre}`, `mascota{id,nombre,especie}` y `linkReunion` según visibilidad | 400, 403 `TENANT_MISMATCH`, 404, 422 (`SERVICIO_INACTIVO`, `VETERINARIO_INVALIDO`, `FECHA_INVALIDA`, `CLINICA_NO_DISPONIBLE`), 409 `HORARIO_NO_DISPONIBLE` |
| GET `/api/citas?desde&hasta&estado&veterinarioId` | todos | ISO; default semana actual; alcance por rol; SUPER_ADMIN `?clinicaId` | 200 ordenadas por `fechaHora` | 400 |
| GET `/api/citas/:id` | todos (con alcance) | — | 200 | 404 |
| PATCH `/api/citas/:id/estado` | CLIENTE, ADMIN_CLINICA, VETERINARIO | `{ estado, motivoCancelacion? }` | 200 | 400, 403, 404, 422 `TRANSICION_INVALIDA` |
| POST `/api/citas/:id/iniciar-virtual` | VETERINARIO | — | 200 con `linkReunion`, `estado: EN_CURSO` | 403, 404, 422 |

**Apoyo mínimo:** `POST /api/auth/register`, `POST /api/auth/login` (`{token, usuario}`), `GET /api/auth/me`; `GET/POST /api/mascotas` (CLIENTE); `GET /api/public/clinicas/:slug` → `{id,nombre,slug,direccion,logoUrl,colorPrimario,colorSecundario}`; `GET /api/public/clinicas/cercanas`; `GET /api/public/clinicas/:clinicaId/veterinarios`; `GET /api/clinicas/mia` y `PUT /api/clinicas/mia/marca` (ADMIN_CLINICA; colores `/^#[0-9A-Fa-f]{6}$/`, `logoUrl` url); `POST /api/clinicas` (SUPER_ADMIN, crea clínica + admin inicial en transacción).

## 8. Frontend

- **Tenant en la UI (DECISIÓN):** por ruta con slug (`/c/:slug/*`), no por subdominio. Público/cliente → `GET /api/public/clinicas/:slug`; ADMIN_CLINICA/VETERINARIO → tenant desde `/auth/me` → `GET /api/clinicas/mia`; SUPER_ADMIN y buscador → tema neutro.
- **`TenantProvider`:** expone `{ clinica, loading, error }`; `useEffect` aplica `document.documentElement.style.setProperty('--color-primary', ...)` y `--color-secondary`; fallback a colores por defecto; actualiza `document.title` y favicon con `logoUrl`.
- **Tailwind:** `theme.extend.colors.primary = 'var(--color-primary)'`, `secondary = 'var(--color-secondary)'`. `BrandHeader` muestra logo o iniciales.
- **`iconRegistry.js`:** imports explícitos de los 22 iconos (sin `import *`); `getIcon(nombre) => ICONOS[nombre] ?? PawPrint`; `<ServicioIcon nombre size className/>` único punto de uso; `ServicioForm` usa selector en cuadrícula con `GET /api/servicios/iconos`.
- **`CitaCalendar`:** FullCalendar `timeGridWeek`; evento `{ id, start: fechaHora, end: fechaFin, extendedProps:{ nombreIcono, modalidad, estado, mascota } }`; `eventContent` → `<CitaEvent/>` con icono del servicio, mascota, icono `Video` si es virtual, color por estado (CANCELADA tachada/opaca); `datesSet` refetch con `desde/hasta`; en agenda del vet, evento VIRTUAL CONFIRMADA muestra "Iniciar" → `iniciar-virtual` y abre el enlace.
- **Datos/estados:** `useFetch(fn, deps)` → `{data, loading, error, refetch}`; `<Spinner/>`, `<ErrorState onRetry/>`, `<EmptyState/>`; toasts con el `message` del envelope; `ReservaForm`: 409 → "Horario no disponible", 422 → mensaje del backend. Flujo: clínica → servicio (activos con icono) → veterinario → mascota → fecha/hora → modalidad.

## 9. Riesgos, recortes y siguientes pasos

**Riesgos:** olvidar el filtro de tenant (patrón `tenantId` obligatorio + tests de aislamiento entre 2 clínicas); zona horaria (todo UTC/timestamptz, ISO con offset); serializar `Decimal` (`Number()`); filtrar `linkReunion` al cliente antes de tiempo (`serializeCita`); Jitsi público sin auth (aceptable en lo académico, UUID impredecible).

**Recortes:** sin refresh token, sin horario laboral/slots, sin subida de archivos (logo por URL), sin PostGIS, sin borrado físico de clínicas/usuarios, historia clínica solo crear/leer.

**Siguientes pasos:** (1) seed con 2 clínicas; (2) Jest + Supertest con `DATABASE_URL_TEST` (servicio inactivo → 422; servicio de otra clínica → 404; solape → 409; citas contiguas → 201; vet no asignado → 403; admin A no ve servicio de B → 404); (3) Swagger (`swagger-jsdoc` + `swagger-ui-express` en `/api/docs`); (4) Chatbot FAQs con Socket.io (namespace `/chat`, JWT en handshake, sala por `clinicaId`); (5) historia clínica completa y gestión de veterinarios por el admin.

**Variables `.env`:** `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN`, `PORT`, `TELEMED_BASE_URL`; frontend `VITE_API_URL`.
