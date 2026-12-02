# PLAN_MEJORAS — Clinipet v2 (diseño de Opus, 2026-11-20)

Cinco mejoras: (1) búsqueda de clínicas por necesidad, (2) solicitudes de reserva con bandeja del veterinario, (3) logo por archivo + 3 plantillas de ficha, (4) confirmaciones en acciones con datos personales, (5) el veterinario crea citas para sus pacientes y el cliente las ve.

**Decisiones del usuario (cerradas):** una cita PENDIENTE NO ocupa el horario · logos en carpeta local ahora y BD después (abstracción `storage`) · búsqueda por diccionario de sinónimos (sin LLM) · orden: diseño sesión 2 → backend (solicitudes, búsqueda, logo) → frontend con frontend-design → probar todo y regenerar el informe UNA vez.

## Decisiones finales del usuario sobre las 4 abiertas (PREVALECEN sobre lo escrito abajo)
1. Buscar cliente por **email exacto** desde el panel: **sí** (devuelve nombre y mascotas, sin teléfono).
2. «Pacientes» del veterinario = **toda la clínica**, con email enmascarado.
3. Al aceptar una solicitud, las otras PENDIENTE solapadas **no se rechazan solas**: se marcan «En conflicto».
4. **Logos en la base de datos AHORA, junto con la subida** (cambia lo recomendado en §E, §I y §J): F2C implementa los dos drivers, `local` y `bd`. Añadir a la migración el modelo `Archivo { id, clave @unique, mime, tamano, contenido Bytes @db.ByteA, createdAt }` (`@@map("archivos")`) y vaciarlo en `tests/db/limpiarBd.js`. `STORAGE_DRIVER` admite `local | bd | memoria` (por defecto `local` en desarrollo; Docker y Render usan `bd`, así el logo sobrevive a reinicios y despliegues; el volumen `uploads` queda solo para `local`). `tests/unit/storage.test.js` cubre también `bd` sobre el fake (añadir `bytes` al fake si hace falta). El servicio sigue guardando solo la clave, así que cambiar de driver no toca controladores. F2C pasa de esfuerzo M a L. Hay que añadir un script `backend/prisma/migrar-logos-a-bd.js` opcional para mover logos ya guardados en disco.

## Hallazgos que condicionan el diseño
- `fakePrisma` no soporta `contains`, `some`, `skip/take`, `createMany`, `upsert`, listas escalares ni relaciones a-muchos → especialidades en **tabla puente**; texto comparado en JS.
- `urlHttpSegura` (frontend `utils/tema.js`) rechaza URLs relativas → hace falta `logoDeClinica()`.
- nginx limita el body a 1 MB por defecto → `client_max_body_size 2m` en `/api/`.
- `ESTADOS_BLOQUEANTES` se usa también en `veterinario.service.js:145`, `chatbot.service.js:123` y `cita.rules.bloqueaHorario` → separar `ESTADOS_VIGENTES`.
- Hoy el ADMIN puede crear cita para cualquier mascota de cualquier cliente y el personal no ve al dueño (`CITA_INCLUDE`): la mejora 5 lo formaliza con el módulo `pacientes`.
- No hay multer (solo `express.json({limit:'100kb'})`).

## A. Modelo de datos (`schema.prisma`) — 1 migración `solicitudes_busqueda_logo`
```prisma
enum EstadoCita { PENDIENTE CONFIRMADA EN_CURSO COMPLETADA CANCELADA NO_ASISTIO RECHAZADA /*nuevo*/ }
enum OrigenCita { CLIENTE CLINICA }                    // @@map("origen_cita")
enum PlantillaFicha { CLASICA EDITORIAL MOSAICO }      // @@map("plantilla_ficha")

model Clinica   { logoClave String? @map("logo_clave") @db.VarChar(120)   // prioridad sobre logoUrl
                  plantilla PlantillaFicha @default(CLASICA)
                  especialidades ClinicaEspecialidad[] }
model ClinicaEspecialidad { id uuid; clinicaId uuid; etiqueta String @db.VarChar(40); createdAt
                  @@unique([clinicaId, etiqueta]) @@index([etiqueta]) @@map("clinica_especialidades") }   // FK Restrict
model Servicio  { etiqueta String? @db.VarChar(40) }   // lista blanca en constants/etiquetas.js (como nombreIcono)
model Cita      { origen OrigenCita @default(CLIENTE)
                  leidaEn DateTime? @map("leida_en") @db.Timestamptz(3)
                  respondidaEn DateTime? @map("respondida_en") @db.Timestamptz(3)
                  motivoRechazo String? @map("motivo_rechazo") @db.VarChar(500)
                  @@index([veterinarioId, estado]) }
```
- `etiqueta` es VarChar (no enum): una etiqueta nueva no exige migración.
- `ALTER TYPE estado_cita ADD VALUE 'RECHAZADA'` ok en PG16 si no se usa en la misma migración. Las PENDIENTE existentes pasan a ser solicitudes no leídas (sin migrar datos).
- Sin BD: `npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --script` (requiere shadow DB).
- **Seed:** especialidades (Patitas: DERMATOLOGIA, CIRUGIA; Wasi: ODONTOLOGIA, EMERGENCIAS, EXOTICOS), `etiqueta` por servicio, plantilla (Patitas CLASICA, Wasi EDITORIAL), citas demo opcionales (solo si el cliente no tiene citas). Espejos: `postman/servidor-prueba.js`, `tests/unit/seed.test.js`, `tests/unit/postman.coleccion.test.js`.

## B. Máquina de estados
| Transición | Roles | Condición |
|---|---|---|
| PENDIENTE → CONFIRMADA (aceptar) | ADMIN, VET asignado | ahora < fechaHora (422 `SOLICITUD_VENCIDA`); revalida solape con candado; vet activo |
| PENDIENTE → RECHAZADA | ADMIN, VET asignado | `motivoRechazo` obligatorio (5–500) |
| PENDIENTE → CANCELADA | solo CLIENTE | antes de la hora (el personal ya no cancela: rechaza) |
| CONFIRMADA → CANCELADA | CLIENTE, ADMIN, VET | antes de la hora |
| CONFIRMADA → EN_CURSO | VET | solo presencial (virtual: `iniciar-virtual`) |
| CONFIRMADA → NO_ASISTIO | ADMIN, VET | desde la hora |
| EN_CURSO → COMPLETADA | VET | — |
| Finales: COMPLETADA, CANCELADA, NO_ASISTIO, RECHAZADA | — | — |

`constants/estados.js`: `ESTADOS_BLOQUEANTES=[CONFIRMADA,EN_CURSO]`; `ESTADOS_VIGENTES=[PENDIENTE,CONFIRMADA,EN_CURSO]` (veterinario.service y chatbot.service pasan a VIGENTES).
Reglas puras nuevas en `cita.rules.js`: `entraEnBloqueo(actual,nuevo)`, `marcarConflictos(solicitudes,ocupadas)`, `estadoInicialPorRol(rol)` (CLIENTE→PENDIENTE/CLIENTE; personal→CONFIRMADA/CLINICA), `enmascararEmail`.

**Revalidación al aceptar** (`cita.service.cambiarEstado`): lectura fuera de tx (404/403/422 como hoy) → si `entraEnBloqueo`, dentro de `$transaction`: `pg_advisory_xact_lock(hashtextextended(veterinarioId,0))` (mismo que al crear) → vet activo (422 `VETERINARIO_INVALIDO`) → otra cita del vet con `id:{not:id}`, estado en BLOQUEANTES y solape ⇒ 409 `HORARIO_NO_DISPONIBLE` → `updateMany({id,clinicaId,estado:'PENDIENTE'})`, count 0 ⇒ 409 `CONFLICTO_ESTADO` → `respondidaEn=ahora`, `leidaEn=leidaEn??ahora`.
Carreras: dos aceptaciones solapadas → el candado serializa, la segunda 409; aceptar vs cancelar → `updateMany` condicionado; dos clientes mismo hueco → ambas 201 PENDIENTE (lo pedido). Al aceptar no se rechazan solas las otras PENDIENTE: la bandeja las marca `enConflicto`.
Errores nuevos: `SOLICITUD_VENCIDA` 422, `SOLICITUD_DUPLICADA` 409 (misma mascota con cita vigente solapada), `PACIENTE_NO_ENCONTRADO` 404, `ARCHIVO_REQUERIDO` 400, `ARCHIVO_DEMASIADO_GRANDE` 413, `TIPO_ARCHIVO_NO_PERMITIDO` 415, `LOGO_NO_ENCONTRADO` 404.

## C. API (42 → 53 operaciones; públicas 7 → 10 en `OPERACIONES_PUBLICAS`)
| Método y ruta | Roles | Notas |
|---|---|---|
| **M** `POST /citas` | CLIENTE, ADMIN, **VETERINARIO** | `veterinarioId` opcional (obligatorio para CLIENTE/ADMIN; el VET usa el suyo, otro ⇒ 403 `NO_ES_VETERINARIO_ASIGNADO`). CLIENTE→PENDIENTE; personal→CONFIRMADA |
| **M** `PATCH /citas/:id/estado` | CLIENTE, ADMIN, VET | `{estado, motivoCancelacion?, motivoRechazo?}` (`superRefine`: RECHAZADA exige motivo) |
| **M** `GET /citas`, `/citas/:id` | igual | añaden `origen, leidaEn, respondidaEn, motivoRechazo` |
| **N** `GET /citas/solicitudes` | VET (suyas), ADMIN (clínica) | query `{veterinarioId?, incluirVencidas?}`; `[cita+leida,enConflicto,vencida]` por fecha asc, máx. 200. **Va antes de `/:id`** |
| **N** `GET /citas/solicitudes/resumen` | VET, ADMIN | `{pendientes, noLeidas}` (no vencidas) |
| **N** `PATCH /citas/:id/leida` | solo VET asignado | idempotente |
| **N** `GET /pacientes` | ADMIN, VET | `{q?}`; `[{id,nombre,emailEnmascarado,mascotas[]}]` máx. 100; solo clientes con citas en la clínica |
| **N** `GET /pacientes/buscar` | ADMIN, VET | `{email}` exacto; `{id,nombre,mascotas}` o 404 (sin teléfono) |
| **N** `GET /public/clinicas/buscar` | Público | `{q?≤200, etiquetas?(máx.5), lat?,lng?,radioKm?}`; `data:[clínica+distanciaKm+coincidencias+relevancia]`, `meta:{total,limite,interpretacion,sinInterpretacion}`. Antes de `/:slug`; añadir `buscar` y `etiquetas` a `SLUGS_RESERVADOS` |
| **N** `GET /public/etiquetas` | Público | `[{clave,nombre,icono}]` |
| **N** `GET /public/clinicas/:clinicaId/logo` | Público (ACTIVAS) | binario png/jpeg/webp |
| **N** `POST /clinicas/mia/logo` | ADMIN | multipart campo `logo` |
| **N** `DELETE /clinicas/mia/logo` | ADMIN | idempotente |
| **N** `PUT /clinicas/mia/especialidades` | ADMIN | `{etiquetas: enum[] ≤5, sin duplicados}` |
| **M** `PUT /clinicas/mia/marca` | ADMIN | añade `plantilla`; `logoUrl` no nulo borra `logoClave` y el archivo |
| **M** `POST/PUT /servicios` | ADMIN | añade `etiqueta?` |
| **M** respuestas de clínica | — | añaden `plantilla`, `logoArchivoUrl` (`/public/clinicas/<id>/logo?v=<8 car.>`), `especialidades` (ficha por slug y `mia`) |

Capas: controladores sin Prisma (`subirLogo` usa `req.file`→servicio; `obtenerLogo` fija cabeceras); servicios usan `storage/` y Prisma; reglas puras. Módulo nuevo `src/modules/pacientes/{routes,controller,service,schema}.js`. Nuevos: `constants/etiquetas.js`, `storage/{index,local,memoria}.js`, `middlewares/subirArchivo.js` (multer@^2 → AppError), `clinicas/busqueda.rules.js`. `config/env.js`: `STORAGE_DRIVER`, `UPLOADS_DIR`.

## D. Búsqueda por necesidad
- Catálogo cerrado `constants/etiquetas.js` (~18): `{clave,nombre,icono,raices[],frases[]}` normalizado al cargar (como `definir()` de `chatbot/intenciones.js`). Ej.: VACUNACION, DERMATOLOGIA, ODONTOLOGIA, TRAUMATOLOGIA, IMAGENES, EMERGENCIAS, EXOTICOS, CONSULTA_GENERAL, DESPARASITACION, CIRUGIA, CARDIOLOGIA, OFTALMOLOGIA, LABORATORIO, PELUQUERIA, TELEMEDICINA, FELINOS, NUTRICION, REHABILITACION.
- Reutilizar `tokenizar`/`coincideRaiz` de `chatbot/normalizar.js`; `q` recortado a 200.
- `interpretarNecesidad(q)` pura: +1 por raíz distinta, +2 por frase; etiquetas con ≥1 punto, máx. 3; chips elegidos con prioridad; no se devuelve el texto del usuario.
- Por clínica (en JS, solo `in/equals/findMany/count`): candidatas ACTIVAS (+ caja/Haversine si hay lat/lng) → especialidades → servicios activos (coincide por `etiqueta` o por raíz en el nombre si no tiene etiqueta). Coincidencias: `{tipo:'ESPECIALIDAD',texto:'Se especializa en X'}` y `{tipo:'SERVICIO',servicio:{id,nombre},texto:'Ofrece el servicio X'}` (máx. 2/etiqueta). Relevancia = 3·especialidad + 2·servicio; desempate distancia y nombre; tope `LIMITE_CERCANAS` (50).
- Sin etiquetas interpretadas → 200 `data:[]`, `meta.sinInterpretacion:true`. Aviso en front: es una sugerencia de especialidad, no un diagnóstico.

## E. Almacenamiento de logos
- `storage.guardar({contenido,mime,carpeta})→clave`, `leer(clave)→{contenido,mime}|null`, `eliminar(clave)`. Drivers: `local` (UPLOADS_DIR, escritura a temporal + rename), `memoria` (Jest/Postman fake; `tests/setup/env.js` fija `STORAGE_DRIVER=memoria`), `bd` (futuro: modelo `Archivo{id,clave @unique,mime,tamano,contenido Bytes,createdAt}`; el servicio solo guarda la clave).
- Seguridad: multer 2 `memoryStorage` límites `{fileSize:1MiB,files:1,fields:0,parts:1}`; `LIMIT_FILE_SIZE`→413; tipo por **magic bytes** (`detectarTipoImagen`: PNG `89504E470D0A1A0A`, JPEG `FFD8FF`, WebP `RIFF....WEBP`), SVG/GIF → 415; se ignora `originalname`/`mimetype`; clave `logos/<uuid>.<ext>` validada con `^logos/[0-9a-f-]{36}\.(png|jpg|webp)$` + `path.resolve` dentro de la raíz; reemplazo: guardar nuevo → actualizar BD → borrar anterior sin bloquear.
- Cabeceras del GET: `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Content-Disposition: inline`, `Cache-Control: public, max-age=31536000, immutable` (URL con `?v=`), `Cross-Origin-Resource-Policy: cross-origin`.
- Docker: `mkdir /app/uploads && chown node` antes de `USER node`; volumen `uploads:/app/uploads`; `client_max_body_size 2m` en `location /api/`; `uploads/` en `.gitignore` y `.dockerignore`. Render: disco efímero (motivo del driver BD futuro).

## F. Frontend
- **Servicios** (`src/services/`): `citaService` (+listarSolicitudes, resumenSolicitudes, marcarLeida, aceptar/rechazarSolicitud), `clinicaService` (+buscarClinicas, listarEtiquetas, subirLogo FormData, eliminarLogo, actualizarEspecialidades), `pacienteService` (nuevo). `utils/tema.js`: `logoDeClinica(clinica)` (sustituir en StaffLayout.MarcaClinica, BrandHeader, ClinicaCard, favicon de `aplicarTema`, VistaPreviaMarca).
- **Solicitudes:** `context/SolicitudesProvider.jsx` en `StaffLayout`: sondeo de `/solicitudes/resumen` cada 60 s, pausa con `document.hidden`, refresca al volver el foco; insignia en «Solicitudes» (aria-label + región aria-live polite). Página `pages/staff/Solicitudes.jsx` (`/panel/solicitudes`, ADMIN y VET) con `components/solicitudes/{SolicitudItem,RechazoDialog}.jsx`; puntos «Nueva / En conflicto / Vencida»; abrir marca leída (solo VET); aceptar confirma con resumen; 409 → aviso y recarga. Estados loading/empty/error/success. `Agenda.jsx` excluye PENDIENTE y RECHAZADA y gana «Nueva cita». `utils/accionesCita.js`: PENDIENTE → «Aceptar/Rechazar». `EstadoCitaBadge` + RECHAZADA.
- **Cita del personal:** `components/citas/NuevaCitaStaff.jsx` (Modal lg): paciente (combobox + buscar por email exacto) → mascota → servicio → veterinario (fijo si VET) → fecha/hora (`PasoFechaHora`) → modalidad/motivo → resumen → `crearCita`; 409 en el paso de fecha.
- **Cliente:** `MisCitas`/`TarjetaCita`: «Solicitudes enviadas» (Esperando confirmación / Vista por la clínica), RECHAZADA con motivo y enlace a reservar, PENDIENTE pasada = «Sin respuesta», insignia «Programada por la clínica» si `origen==='CLINICA'`. `PasoConfirmacion`/wizard: «Enviar solicitud», éxito «La clínica confirmará tu cita».
- **Buscador:** barra «¿Qué necesita tu mascota?» (`role=search`) + chips de `/public/etiquetas`, línea «Entendimos: …» con chips quitables, `ClinicaCard` con insignias «Se especializa en X» (rellena) y «Ofrece el servicio X» (contorno), estado vacío con sugerencias; solo geolocalización → `/cercanas`.
- **3 plantillas** (`components/ficha/{FichaClasica,FichaEditorial,FichaMosaico}.jsx`, elegidas por `clinica.plantilla` con `lazy`, hook común `useFichaClinica`; sin fuentes de CDN): CLASICA «Consultorio» (ficha actual pulida, 1 columna, sans, densidad media, por defecto) · EDITORIAL «Cercana» (cabecera a todo ancho con colorPrimario y logo grande, titulares serif, aire, bloque «En qué nos especializamos», servicios como lista narrativa, botón de reserva fijo en móvil) · MOSAICO «Panel» (bento: contacto, cómo llegar, especialidades, servicios por etiqueta; cifras monoespaciadas; densidad alta; columna lateral fija con reserva en escritorio).
- **Marca:** `components/marca/{LogoUploader,SelectorPlantilla,SelectorEspecialidades}.jsx` (accept png/jpeg/webp, validación previa solo UX, vista previa con `createObjectURL` liberada, confirmación al reemplazar/eliminar, progreso); `ServicioForm` + Select de etiqueta.
- **Confirmaciones (auditoría).** Ya confirman: cancelar cita, marcar no asistió, eliminar mascota, desactivar veterinario, eliminar servicio, suspender/reactivar clínica, paso de resumen de la reserva. **No confirman:** `Registro`, `MascotaForm` (crear/editar), `VeterinarioForm`, `ClinicaForm`, `HistoriaForm`, `CambiarPasswordForm`, `MarcaForm`, `Equipo` al reactivar. Nuevas acciones que deben confirmar: aceptar/rechazar solicitud, crear cita del personal, subir/eliminar logo, buscar paciente por email. Sin diálogo (evitar fatiga): cambiar estado de servicio, confirmar/iniciar/completar cita.
- **Patrón:** `ConfirmDialog` ampliado (`resumen:[{etiqueta,valor,sensible?}]` como `<dl>`, `aviso`, `role="alertdialog"` + `aria-describedby`, foco inicial en «Volver», contraseñas nunca mostradas) y hook `hooks/useConfirmacion.js` (`const {confirmar,dialogo}=useConfirmacion(); if (await confirmar({...}))`).

## G. Pruebas y documentación
- **Unit:** `cita.rules.test.js` (umbral 95/95/100), `busqueda.rules.test.js`, `clinica.rules.test.js` (magic bytes, slugs), `storage.test.js` (memoria/local, traversal), actualizar `fakePrisma.test.js`, `seed.test.js`, `env.test.js`.
- **Integración (fake):** `citas.solicitudes.test.js`, `citas.staff.test.js`, `pacientes.test.js`, `clinicas.busqueda.test.js`, `clinicas.logo.test.js` (`.attach`), ajustar `citas.estado/crear.test.js` y `veterinarios.test.js` (el personal ya no cancela PENDIENTE).
- **Paridad/contrato:** 53 operaciones; `tests/helpers/contrato.js` necesita soportar `image/*` y multipart (**no verificado**, revisar en F2C).
- **tests/db:** `solicitudes.aceptar.concurrencia.db.test.js` (2 PENDIENTE solapadas, PATCH en paralelo vet+admin → exactamente un 200 y un 409, 5 repeticiones; y dos clientes simultáneos → ambas se crean); `limpiarBd.js` vacía `clinica_especialidades`. `globalSetup` usa `db push`, así que el SQL de la migración se verifica aparte con `migrate deploy`.
- **Frontend:** tests de Solicitudes, SolicitudesProvider (timers falsos), NuevaCitaStaff, useConfirmacion, LogoUploader, SelectorPlantilla, 3 plantillas, BuscadorClinicas, `tema.test.js`, `accionesCita.test.js`, MisCitas.
- **Docs:** OpenAPI (`rutas/{citas,clinicas,publico,servicios,pacientes}.js`, `componentes.js`, `ejemplos.js`, `errores.js` —incluye separar `PAYLOAD_DEMASIADO_GRANDE`—, tag «Pacientes»), Postman (`generar-coleccion.js`, luego `postman:build` y `postman:test`), CLAUDE.md. **Informe solo al final** (`datos.js`: 53 operaciones, públicas 10, tags 11, 7 modelos, 6 enums, 2 migraciones; secciones s04, s05, s07+figuras ER, s08, s09, s10, s11, s14).

## H. Sesión 2 (Hito 1: propuesta y diseño técnico)
RF nuevos (el informe tiene RF-01…44): **RF-45** buscar por necesidad (público) · **RF-46** catálogo de etiquetas · **RF-47** especialidades de la clínica (máx. 5) · **RF-48** etiqueta en servicio · **RF-49** solicitud de reserva que no ocupa horario · **RF-50** bandeja y contador (VET/ADMIN) · **RF-51** marcar leída · **RF-52** aceptar revalidando horario · **RF-53** rechazar con motivo · **RF-54** cliente consulta estado/motivo · **RF-55** programar cita confirmada (VET/ADMIN) · **RF-56** listar pacientes y buscar por email exacto · **RF-57** cliente ve citas programadas por la clínica · **RF-58** subir logo · **RF-59** eliminar logo · **RF-60** servir logo · **RF-61** elegir plantilla · **RF-62** ficha en 3 plantillas · **RF-63** confirmación previa en acciones con datos personales.
RNF nuevos: **RNF-14** seguridad de subida · **RNF-15** almacenamiento intercambiable · **RNF-16** notificaciones por sondeo ≤60 s sin estado en memoria · **RNF-17** búsqueda determinista sin servicios externos.
ER: +`ClinicaEspecialidad` (N:1 Clinica); Clinica +`logoClave`,`plantilla`; Servicio +`etiqueta`; Cita +`origen`,`leidaEn`,`respondidaEn`,`motivoRechazo`; enums +`OrigenCita`,`PlantillaFicha`, `RECHAZADA` → 8 entidades (con `ClinicaEspecialidad` y `Archivo`) y 6 enums.
Arquitectura: componente **Almacenamiento** (driver local + volumen Docker), módulo **pacientes**, ciclo de sondeo al `/solicitudes/resumen`.
Mostrar: ER antes/después, diagrama de estados con RECHAZADA y revalidación, secuencia «dos solicitudes → aceptar → 409», tabla RF, bocetos de las 3 plantillas, tabla de auditoría de confirmaciones.

## I. Fases (agentes Sonnet; Opus revisa)
| Fase | Objetivo | Posee | Depende | Esf. |
|---|---|---|---|---|
| F0 (Opus) | Propuesta sesión 2 | este documento y notas «propuesta» en `docs/PLAN_DISENO.md` §2–4 y `docs/PLAN_FRONTEND.md` §2 | — | S |
| F1 | Modelo y base | `schema.prisma`, migración, `constants/{estados,etiquetas}.js`, `tests/helpers/{fakePrisma,factories,escenario}.js`, `tests/unit/fakePrisma.test.js`, `prisma/seed.js`, `tests/unit/seed.test.js`, `postman/servidor-prueba.js`, `tests/db/limpiarBd.js`, cambio a `ESTADOS_VIGENTES` en `veterinario.service.js` y `chatbot.service.js` | F0 | M |
| F2A | Solicitudes, citas del personal, pacientes | `citas/*`, `pacientes/*`, `routes/index.js`, openapi (`rutas/{citas,pacientes}`, `componentes`, `ejemplos`, `errores`, `index`, `info`), `postman/generar-coleccion.js`, tests y `tests/db/solicitudes.*` | F1 | L |
| F2B | Búsqueda y especialidades | `clinicas/*`, `busqueda.rules.js`, `servicios/servicio.{schema,service}.js`, openapi/postman | F2A | M |
| F2C | Logo, storage, plantilla | `src/storage/*`, `middlewares/subirArchivo.js`, `config/env.js`, `clinicas/*`, `package.json`, `Dockerfile`, `docker-compose.yml`, `nginx.conf`, `.gitignore`, `.dockerignore`, `tests/helpers/contrato.js`, `tests/setup/env.js`, openapi/postman | F2B | M |
| F3.0 | Base frontend | `src/services/*`, `utils/{tema,accionesCita}.js`, `ui/{ConfirmDialog,Modal,EstadoCitaBadge}.jsx`, `hooks/useConfirmacion.js` + tests | F2C | M |
| F3A | Bandeja y citas | `context/SolicitudesProvider.jsx`, `pages/staff/{Solicitudes,Agenda,Dashboard}.jsx`, `layouts/StaffLayout.jsx`, `router/AppRouter.jsx`, `components/{solicitudes,citas}/*`, `pages/cliente/{MisCitas,ReservaWizard}.jsx`, `components/cliente/TarjetaCita.jsx`, `components/reserva/PasoConfirmacion.jsx` | F3.0 | L |
| F3B | Buscador | `pages/publico/BuscadorClinicas.jsx`, `components/clinicas/ClinicaCard.jsx` | F3.0 | M |
| F3C | Plantillas y marca | `pages/publico/FichaClinica.jsx`, `components/ficha/*`, `components/marca/*`, `pages/staff/Marca.jsx`, `components/servicios/ServicioForm.jsx`, `components/BrandHeader.jsx` | F3.0 | L |
| F3D | Confirmaciones restantes | `Registro.jsx`, `MascotaForm`, `VeterinarioForm`, `ClinicaForm`, `HistoriaForm`, `CambiarPasswordForm`, `Equipo.jsx` | F3.0 | M |
| F4 (Opus revisa) | Verificación integral, informe, CLAUDE.md | `docs/informe/**`, `CLAUDE.md` | todo | M |

Serie: F0→F1→F2A→F2B→F2C (comparten openapi, errores y Postman). Paralelo tras F3.0: F3A, F3B, F3C, F3D. `logoDeClinica` en `StaffLayout` lo hace F3A y en `ClinicaCard` F3B. F3A/F3B/F3C usan la skill frontend-design.
**Hecho y verificación:** backend `cd backend && npx prisma validate && npm test` (umbrales y paridad en verde) + `npm run postman:build && npm run postman:test` (0 fallos); F1 además `prisma migrate deploy` en BD de prueba; F2A además `npm run test:integration` con `DATABASE_URL_TEST` (la suite exige consentimiento del usuario por el `--force-reset`); frontend `cd frontend && npm run test:run && npm run lint && npm run build` y prueba manual con `dev:fake`; F2C además `docker compose up --build -d`, subir un logo, reiniciar `api` y comprobar persistencia; F4 regenera el Word una vez.

## J. Riesgos y decisiones abiertas
Riesgos: spam de solicitudes (sin tope por cliente) · solicitudes vencidas sin tarea que las cierre · contrato binario/multipart no verificado · `db push` no valida el SQL de la migración · disco efímero en Render · archivos políglotas sin re-codificación (mitigado con cabeceras) · búsqueda sin geolocalización recorre todas las clínicas · el personal ya no cancela una PENDIENTE.
Decisiones abiertas (usuario) con recomendación: (1) buscar cliente por email exacto desde el panel → sí, solo exacto, devolviendo nombre y mascotas; (2) «pacientes» = toda la clínica con email enmascarado; (3) al aceptar, NO rechazar automáticamente las otras PENDIENTE solapadas (marcar «En conflicto»); (4) driver de BD después (fase propia con modelo `Archivo`).
No cubre: emails/push/Socket.io, expiración automática, tabla genérica de notificaciones, huecos libres calculados, recorte de imágenes, driver BD, logo subido por SUPER_ADMIN al crear clínica, búsqueda difusa, despliegue, revisión a 375 px.
