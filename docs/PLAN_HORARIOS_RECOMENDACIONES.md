# Plan: calendario compacto, horarios por veterinario y recomendaciones por especie

> Documento de traspaso para una **sesión nueva** (no depende del chat donde se escribió). Léelo entero, junto con `CLAUDE.md`, antes de tocar código. Estado al escribirlo: 2026-11-26, tras la Fase 7 de `docs/PLAN_TIENDA_ADOPCION.md`.
> Reglas del proyecto que NO cambian: responder en español; arquitectura `routes → controller → service → rules` + Zod `.strict()`; controladores/rutas sin Prisma; servicios/reglas sin `req/res`; páginas del frontend sin Axios (todo por `src/services/`); `clinicaId` sale del token, nunca del body; recurso de otra clínica → 404; cada endpoint nuevo exige Zod + OpenAPI + catálogo de errores + tests + Postman. No leer ni imprimir `.env`; no desplegar ni `git push`; no commit sin que se pida; informe/README/CLAUDE.md se regeneran **una vez al final**; informar siempre lo que NO se verificó.

## 1. Lo que el usuario quiere (texto original, resumido)

1. **Recomendaciones**: un panel con recomendaciones de limpieza, cuidado, alimentación general y comportamiento («psicológico») **para cada tipo de animal en cada clínica**, escritas por los **veterinarios**.
2. **Calendario** del veterinario **más pequeño y fácil de usar**.
3. **Disponibilidad**: cada veterinario puede marcar en su calendario **los días y horas** en que puede atender una cita o revisión.
4. Pregunta resuelta: *¿el proyecto da opciones de hora para las citas?* → Sí, pero una **lista fija** (ver §3); no hay disponibilidad real.

### Decisiones ya tomadas por el usuario

| Tema | Decisión |
|---|---|
| ¿Quién ve las recomendaciones? | **La ficha pública** de la clínica (visible sin iniciar sesión), además del panel del personal donde se escriben. |
| ¿Se puede crear una cita fuera del horario del veterinario? | **Sí, se debe poder**, pero mostrando **una ventana emergente de aviso «fuera de horario»** que el usuario confirma. No bloquear. |
| README pendientes | Ya actualizados (no es parte de este trabajo). |

Decisiones **aún abiertas** (el chat nuevo debe preguntarlas al usuario antes de implementar, con `AskUserQuestion`): ver §7.

## 2. Orden recomendado (de menor a mayor riesgo)

1. **Calendario compacto** (solo frontend).
2. **Disponibilidad por veterinario** (esquema + API + calendario + reserva + aviso fuera de horario).
3. **Recomendaciones por especie** (esquema + API + panel del personal + pestaña pública en las 3 plantillas).

Cada una debería cerrarse con sus tests antes de pasar a la siguiente (el patrón de las fases de `PLAN_TIENDA_ADOPCION.md` funcionó bien: una fase por vez, «Iniciar Fase N»).

## 3. Cómo funciona HOY (verificado en el código el 2026-11-26)

### Horas de las citas
- **No existe ningún modelo ni campo de horario laboral.** `Usuario` no tiene disponibilidad; no hay tabla de horarios. El informe y los README declaran «sin horario laboral ni *slots*».
- El paso 4 de la reserva (`frontend/src/components/reserva/PasoFechaHora.jsx`) muestra una **lista fija** `HORAS = generarHoras({ desde: '07:00', hasta: '20:30', pasoMin: 30 })`, igual para todas las clínicas y veterinarios; la fecha va de hoy a +90 días y se deshabilitan horas con menos de 15 min de antelación (`reservaUtils.js`: `fechaMinima`, `fechaMaxima`, `horaDisponible`).
- **El mismo componente `PasoFechaHora` sirve a las dos pantallas**: `pages/cliente/ReservaWizard.jsx` (cliente) y `components/citas/NuevaCitaStaff.jsx` (personal, origen `CLINICA`); `generarHoras` vive en `frontend/src/utils/fecha.js`. En el asistente del cliente el veterinario se elige **antes** de la fecha (`PasoVeterinario` → `PasoFechaHora`), así que ya se conoce al veterinario cuando se muestran las horas.
- En el backend, `cita.rules.js` y `cita.service.js` validan: antelación mínima 15 min, máximo 90 días, veterinario/servicio activos de la clínica, y **solape solo contra citas `CONFIRMADA` o `EN_CURSO`** (intervalo semiabierto `[fechaHora, fechaFin)`, `fechaFin` = inicio + duración del servicio, persistida al crear).
- **Una solicitud `PENDIENTE` NO ocupa horario**; el choque se resuelve al aceptar. Crear una cita del personal y aceptar una solicitud toman el candado `pg_advisory_xact_lock` **por veterinario** dentro de una transacción (`cita.service.js`). Cualquier regla nueva de horario debe vivir **dentro de ese flujo**.
- El API público no calcula huecos libres. `GET /public/clinicas/:clinicaId/veterinarios` devuelve solo `id` y nombre.

### Calendario del veterinario
- `frontend/src/components/CitaCalendar.jsx` (FullCalendar: `daygrid`, `timegrid`, `interaction`). Vista `timeGridWeek` en escritorio y `timeGridDay` en móvil; `slotMinTime 07:00`, `slotMaxTime 21:00`, `slotDuration 30 min`, `height="100%"`. Se usa en `pages/staff/Agenda.jsx`. Tiene tests (`CitaCalendar.test.jsx`, `CitaEvent.test.jsx`). `utils/citaEvento.js` y `utils/accionesCita.js` convierten citas en eventos y acciones.

### Ficha pública y permisos
- La ficha (`pages/publico/FichaClinica.jsx`) tiene pestañas **Información / Tienda / Adopción** (`PestanasClinica.jsx`; rutas `/c/:slug`, `/c/:slug/tienda`, `/c/:slug/adopcion`) y **3 plantillas** (`FichaClasica`, `FichaEditorial`, `FichaMosaico` en `components/ficha/`). Una pestaña nueva debe funcionar en las tres y con tests (`plantillasFicha.test.jsx`, `PestanasClinica.test.jsx`).
- **Hoy el veterinario NO puede editar datos de la clínica**: marca, especialidades, servicios, equipo son solo `ADMIN_CLINICA` (el veterinario solo consulta). Escribir recomendaciones por parte del veterinario exige permisos nuevos (el patrón ya existe en adopciones: `PERSONAL = [ADMIN_CLINICA, VETERINARIO]` en `adopcion.routes.js`).
- El **asistente virtual** (`modules/chatbot`) es un motor de reglas por palabras clave, sin IA y **sin consejo médico**. Las recomendaciones serían contenido aparte; no mezclarlas con el chatbot salvo que el usuario lo pida.
- Especies: el catálogo está en `backend/src/constants/especies.js` (un `VarChar`, no un enum de PostgreSQL: una especie nueva no exige migración, solo añadirla ahí). **Reutilízalo** para las recomendaciones en lugar de inventar otra lista.

### Candados de cuidado (cosas que rompen tests si se olvidan)
- **Contadores fijos de paridad**: `backend/tests/unit/openapi.test.js` fija 86 operaciones, 65 rutas, 15 públicas, 64 restringidas, 16 tags, 70 códigos de error; `backend/tests/unit/postman.coleccion.test.js` fija las requests/carpetas (565 en 21 carpetas, 00–20) y `docs.test.js` / `docs.contrato.test.js` validan spec y respuestas reales. **Un endpoint nuevo obliga a actualizar esos números** además de `backend/src/docs/openapi/**` (rutas, componentes, ejemplos, `errores.js`), `backend/postman/generar-coleccion.js` (luego `npm run postman:build`) y los tests.
- **`fakePrisma`** (`backend/tests/helpers/fakePrisma.js`) debe aprender los modelos nuevos; las restricciones de la base (únicos, CHECK) no las crea `db push`: en `tests/db` hay que aplicar los `CHECK` desde la migración (ver `tienda.restricciones.db.test.js`).
- **Migraciones**: nueva carpeta en `backend/prisma/migrations/` con SQL a mano para los `CHECK`; la base local de `npm run dev` necesita `npx prisma migrate deploy` (hoy tiene 3 migraciones aplicadas) y el compose la aplica al arrancar. Actualizar `prisma/seed.js` (idempotente) y `tests/unit/seed.test.js`.
- **No usar `jest.isolateModules` con servicios que importan Prisma desde archivos del spec OpenAPI** (registro de mocks compartido; ya causó fallos).
- **`tests/db` y `prisma db push --force-reset` vacían la base**: solo con `DATABASE_URL_TEST` cuya base contenga `test` y con el consentimiento explícito del usuario (Prisma bloquea a los agentes; el texto se pasa en `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION`). Nunca contra la base de desarrollo ni la de Docker.
- Frontend: multi-tenancy en la UI por slug; mensajes de error por `error.code`; confirmaciones con `useConfirmacion`; zona horaria de las pruebas `America/Lima`.

## 4. Fase A — Calendario más pequeño y fácil (solo frontend)

**Objetivo:** que la agenda del veterinario ocupe menos espacio y sea más cómoda. Ideas a validar con el usuario (mostrarle capturas antes/después en el navegador):
- Reducir altura y densidad: menos alto por franja (`slotDuration` 30 → mantener o 15 con `slotLabelInterval`), `contentHeight` en lugar de `100%`, tipografía y márgenes compactos, tarjetas de evento más pequeñas.
- Vista por defecto más útil (día/semana/lista), botones grandes en móvil, ir a «hoy» siempre visible, rango visible acotado al horario real de trabajo.
- No tocar la lógica de datos (`useCitas`, `citaEvento`, `accionesCita`).
**Criterios de hecho:** `npx vitest run` y `npm run lint` en verde; revisión en navegador a escritorio y a 375 px (el usuario ya pidió esto antes: la maquetación móvil no estaba verificada en todas las pantallas).

## 5. Fase B — Disponibilidad del veterinario (el cambio grande)

### Diseño propuesto (validar con el usuario)
- **Modelo nuevo** `DisponibilidadVeterinario` (o similar): `id`, `clinicaId` (para filtrar por tenant), `veterinarioId` → `Usuario`, y o bien **regla semanal** (`diaSemana` 0–6, `horaInicio`, `horaFin`) o **bloques por fecha** (`fecha`, `horaInicio`, `horaFin`); preguntar al usuario cuál prefiere («los días y las horas»: ¿semana tipo que se repite, fechas puntuales o ambos?). Índices por `(veterinarioId, diaSemana)` o `(veterinarioId, fecha)`; `CHECK horaFin > horaInicio`; sin solapes entre bloques del mismo veterinario (validar bajo candado como en `PedidoItem`/fotos).
- **API** (rol `VETERINARIO` para el suyo; `ADMIN_CLINICA` para cualquiera de su clínica): listar/guardar/borrar disponibilidad; endpoint **público** de horas libres de un veterinario para una fecha (`GET /public/clinicas/:clinicaId/veterinarios/:id/disponibilidad?fecha=`) que combine su horario con las citas `CONFIRMADA/EN_CURSO` ya ocupadas. Si un veterinario **no tiene horario definido**, decidir con el usuario el comportamiento (recomendado: sin horario = comportamiento actual, para no romper a las clínicas existentes ni al seed).
- **Reserva del cliente** (`PasoFechaHora`): mostrar solo las horas dentro del horario del veterinario elegido y libres (hay que cargar la disponibilidad al elegir veterinario; hoy el veterinario se elige en `PasoVeterinario`, revisar el orden de pasos).
- **Cita del personal** (`NuevaCitaStaff`): **permitir fuera de horario** con una **ventana emergente** («Esta hora está fuera del horario del veterinario. ¿Crear la cita de todos modos?») usando `ConfirmDialog`/`useConfirmacion`. El backend también debe aceptar la cita fuera de horario cuando la crea el personal (no 422), pero para la **solicitud del cliente** hay que decidir (recomendado: el cliente solo ve horas dentro del horario; si fuerza el API, 422 con código nuevo). Una decisión del usuario fija «se debe poder», así que el personal siempre puede.
- **Calendario**: pintar el horario disponible del veterinario (por ejemplo con `businessHours` de FullCalendar o fondos) y permitir editarlo desde la agenda o una pantalla `/panel/horario`.
- **Regla importante:** crear/aceptar sigue bajo el candado por veterinario; no abrir otra ruta que cree citas sin pasar por `cita.service.js`.
- Qué pasa con las citas ya existentes fuera de un horario nuevo: **no se cancelan**; solo se marcan visualmente (decidir con el usuario).
- Códigos de error nuevos probables: `HORARIO_SOLAPADO` (409), `FUERA_DE_HORARIO` (422), `DISPONIBILIDAD_NO_ENCONTRADA` (404).

### Criterios de hecho
Zod + OpenAPI + errores + Postman + tests (unit de reglas puras, integración, `tests/db` con concurrencia si hay candado), frontend con Vitest, y verificación en navegador del recorrido: veterinario define horario → cliente solo ve horas válidas → personal crea fuera de horario con el aviso emergente.

## 6. Fase C — Recomendaciones por especie y clínica

### Diseño propuesto (validar con el usuario)
- **Modelo nuevo** `Recomendacion`: `id`, `clinicaId`, `autorId` → `Usuario` (veterinario), `especie` (reutilizar el catálogo de especies existente o un enum cerrado), `categoria` (`LIMPIEZA`, `CUIDADO`, `ALIMENTACION`, `COMPORTAMIENTO`), `titulo` (máx. ~100), `contenido` (texto con límite, p. ej. 2000), `activa`, fechas. Índice `(clinicaId, especie, categoria, activa)`.
- **API**: el personal (`ADMIN_CLINICA`, `VETERINARIO`) crea y edita; decidir con el usuario quién puede **borrar o editar las de otro veterinario** (propuesta: cada veterinario edita las suyas y el administrador todas). Listado **público** `GET /public/clinicas/:clinicaId/recomendaciones?especie=&categoria=` solo de clínicas activas y recomendaciones activas. Paginación con `utils/paginacion.js` (patrón de la tienda).
- **Panel del personal** `/panel/recomendaciones` (menú nuevo o dentro de «Clínica»): lista con filtros por especie y categoría, formulario crear/editar, activar/desactivar, eliminar con confirmación.
- **Ficha pública**: pestaña nueva **«Consejos»** (o «Recomendaciones») en `PestanasClinica` y ruta `/c/:slug/consejos`, implementada en las **tres plantillas** (`FichaClasica`, `FichaEditorial`, `FichaMosaico`), con filtros por especie y categoría y estado vacío.
- **Seguridad:** texto plano (no HTML); mostrar con escape de React; incluir el autor como «Dr./Dra. Nombre» solo si el usuario lo quiere (privacidad). Aviso fijo en la ficha: «Información general; no reemplaza una consulta veterinaria» (coherente con «sin consejo médico» del chatbot).
- Seed: añadir algunas recomendaciones de ejemplo por clínica (idempotente).

## 7. Preguntas abiertas para el usuario (hacerlas al inicio del chat nuevo)

1. Horario: ¿**semana tipo que se repite**, **fechas puntuales** o ambos? ¿Cuántos bloques por día (p. ej. mañana y tarde)?
2. Un veterinario **sin horario definido**: ¿se comporta como hoy (todas las horas) o no recibe citas hasta definirlo? (Recomendado: como hoy.)
3. ¿La **solicitud del cliente** debe respetar el horario del veterinario (solo horas disponibles)? (Recomendado: sí; el personal siempre puede saltárselo con el aviso.)
4. ¿Quién edita o borra una **recomendación** escrita por otro veterinario? ¿Se muestra el nombre del autor en la ficha pública?
5. Especies: ¿lista cerrada (perro, gato, ave, conejo, otros) o reutilizar la que ya usan las mascotas?
6. Calendario compacto: ¿qué tan pequeño y qué se prioriza (vista de día/semana/lista, móvil primero)?

### Respuestas del usuario a la sección 7 (2026-11-27)

1. Horario: **semana tipo + fechas puntuales** (excepciones por fecha), con bloques por día (mañana/tarde).
2. Veterinario **sin horario definido**: **como hoy** (todas las horas).
3. La **solicitud del cliente respeta** el horario (solo horas disponibles); el personal siempre puede saltárselo con el aviso emergente.
4. Recomendaciones: cada veterinario edita/borra **las suyas**, el administrador **todas**; la ficha pública **no muestra el autor**.
5. Especies: **reutilizar** `backend/src/constants/especies.js`.
6. Calendario: **móvil primero, vista día**, reducción **moderada** (mostrar antes/después y ajustar).

## 8. Verificación y cierre (al terminar cada fase)

- Backend: `cd backend` → `npx jest` (63 suites / 7977 tests al empezar; los contadores subirán) y `npm run lint`. Postman: `npm run postman:build`, `npm run postman:test`.
- Frontend: `cd frontend` → `npx vitest run` (130 archivos / 2106 tests al empezar), `npm run lint`, `npm run build`.
- PostgreSQL real (solo con consentimiento y base desechable): `npm run test:integration` con `DATABASE_URL_TEST`; Docker (`docker compose up --build -d`, web en 8080) para la prueba integral, con Newman contra el stack.
- Navegador: recorrer cada flujo nuevo (veterinario, cliente, público) en escritorio y a 375 px.
- Documentación: registrar cada fase en este archivo (sección «Registro de avance», al final) y regenerar **una sola vez al final** `docs/informe/datos.js` + secciones + `node generar-informe.js`, README y `CLAUDE.md`.
- Informar siempre lo que NO se verificó.

## 9. Registro de avance

### Fase A — Calendario compacto (2026-11-27, solo frontend)
- `CitaCalendar.jsx`: contenedor `h-[62vh] min-h-[22rem] max-h-[40rem]` (antes 75vh/28rem), padding menor, `slotLabelInterval` 1 h, título corto en móvil («27 nov 2026») para que `‹ ›`, título y «Hoy» quepan en una fila a 375 px.
- `index.css`: franja de 30 min de 44 px → 28 px (≈ 64 %), botones táctiles de 40 px en móvil y pequeños en escritorio, barra sin salto de línea en móvil, tipografía de cabeceras 0,75 rem; las citas cortas (`fc-timegrid-event-short`) ocultan la línea del servicio.
- `CitaEvent.jsx`: clase `cita-evento-servicio` en la línea del servicio (sin cambio de lógica ni de datos).
- Verificado: Vitest (130 archivos; 2 fallos de timeout bajo carga en `AppRouter`/`cambio-password`, ajenos, pasan aislados) y `npm run lint` 0. Navegador (API simulada): franja 28 px, caja 496 px a 800 px de alto, sin desbordamiento horizontal a 375 px, vista día en móvil, «Hoy» visible.
- NO verificado: apariencia de citas reales en las franjas compactas (la API simulada no tiene citas cerca de hoy), capturas antes/después con el usuario, `npm run build`.

### Fase B — Disponibilidad por veterinario (2026-11-27)
**Decisiones del usuario aplicadas:** semana tipo + fechas puntuales (hasta 2 bloques por día); sin horario = como hoy; la solicitud del cliente respeta el horario; el personal siempre puede, con aviso emergente.

**Backend** (módulo nuevo `src/modules/disponibilidad/`: routes → controller → service → rules + schema Zod `.strict()`):
- Modelo `HorarioVeterinario` (una tabla: bloque de semana `diaSemana` 0=domingo…6, o de fecha con `libre`/bloque; horas en minutos desde la medianoche). Migración `20261127120000_horarios_veterinario` con 3 CHECK a mano (una por línea, para el helper de `tests/db`): día XOR fecha, día 0–6, «libre» sin horas / bloque 0 ≤ inicio < fin ≤ 1440.
- Zona horaria fija `America/Lima` (`constants/horario.js`, `utils/zonaHoraria.js` con Intl; no hay zona por clínica). Pasos de 15 min, máx. 2 bloques/día, máx. 60 excepciones.
- API (3 operaciones: 89 en total, 67 rutas, 16 públicas, 73 protegidas): `GET` y `PUT /api/disponibilidad/veterinarios/:id` (ADMIN_CLINICA cualquiera de su clínica; VETERINARIO solo el suyo; PUT **reemplaza todo** en una transacción bajo candado `horario:<id>`; fechas pasadas → 400) y pública `GET /api/public/clinicas/:clinicaId/veterinarios/:id/disponibilidad?fecha=` (bloques del día + tramos ocupados CONFIRMADA/EN_CURSO).
- `POST /citas`: solo el CLIENTE → 422 `FUERA_DE_HORARIO` si la cita no cabe entera en un bloque; el personal no tiene restricción. Aceptar una solicitud (PENDIENTE→CONFIRMADA) no revalida el horario.
- Códigos nuevos: `FUERA_DE_HORARIO` (422) y `HORARIO_AJENO` (403, un veterinario tocando el horario de otro) → **72 códigos** (antes 70). Reutiliza `VETERINARIO_NO_ENCONTRADO` y `CLINICA_NO_ENCONTRADA`.
- Spec OpenAPI (`rutas/disponibilidad.js`, `componentesDisponibilidad.js`, `ejemplosDisponibilidad.js`, tag «Disponibilidad»), Postman carpeta **21** (`postman/lib/horarios.js`, 28 requests → 593 en 22 carpetas), `fakePrisma` + factory `crearHorario`.

**Frontend:** `services/disponibilidadService.js`, `utils/disponibilidad.js`, `hooks/useDisponibilidad.js`; `PasoFechaHora` (cliente: solo horas dentro del horario y libres; personal: horas fuera de horario con borde punteado, ocupadas deshabilitadas); `ReservaWizard` (valida y reacciona a `FUERA_DE_HORARIO`); `NuevaCitaStaff` (ventana emergente «Fuera de horario» con `useConfirmacion` al pulsar Siguiente en fecha y hora, y recordatorio en el resumen); pantalla `/panel/horario` (menú «Horario», ADMIN y VETERINARIO: semana tipo, fechas especiales, descartar, quitar todo con confirmación); agenda: `businessHours` de FullCalendar sombrea lo que queda fuera del horario del veterinario (el suyo; el administrador, el filtrado).

**Verificado:** backend `npx jest` 66 suites / 8174 tests (líneas 100 %, ramas 99,38 %), `npm run lint` 0; Newman contra la API simulada 593/593, 0 fallos; frontend Vitest 136 archivos / 2205 tests, `npm run lint` 0, `npm run build` OK; navegador (API simulada, 800×600): el administrador guarda el horario de Dra. Lucía (martes 09:00–13:00), el cliente solo ve 09:00–12:30 ese martes y «no atiende ese día» el miércoles, el administrador programa un miércoles fuera de horario con la ventana emergente y la cita se crea, y la agenda sombrea lo que queda fuera del horario.
**NO verificado:** la migración contra PostgreSQL real (ni `tests/db` —`horarios.restricciones.db.test.js` está escrito pero no ejecutado—, ni `prisma migrate deploy`, ni Docker/Newman contra el compose); carrera real de dos guardados simultáneos; 375 px de las pantallas nuevas; que el horario sombreado coincida con las citas ya existentes fuera de horario (solo se ven, no se marcan aparte); navegadores en otra zona horaria (la interfaz asume que el navegador está en la zona de la clínica, igual que antes); el sombreado de excepciones por fecha en el calendario (solo se dibuja la semana tipo).
**Pendiente para el cierre final (una sola vez):** regenerar `docs/informe/datos.js` + secciones, READMEs y `CLAUDE.md` con las cifras nuevas (89 operaciones / 67 rutas / 72 códigos / 593 requests en 22 carpetas / 66 suites y 8174 tests backend / 136 archivos y 2205 tests frontend; migración nueva; RF de horarios).

### Fase C — Recomendaciones por especie (2026-11-28)
**Decisiones del usuario aplicadas:** cada veterinario edita/borra las suyas y el administrador todas; la ficha pública no muestra el autor; especies = el catálogo existente (`backend/src/constants/especies.js`: PERRO, GATO, CONEJO, AVE, OTRO).

**Backend** (módulo nuevo `src/modules/recomendaciones/`: routes → controller → service → rules + schema Zod `.strict()`):
- Modelo `Recomendacion` (`clinicaId`, `autorId`, `especie` VarChar, `categoria` enum `categoria_recomendacion` = LIMPIEZA/CUIDADO/ALIMENTACION/COMPORTAMIENTO, `titulo` ≤100, `contenido` ≤2000, `activa`). Migración `20261128120000_recomendaciones` con un CHECK a mano (título y contenido no vacíos) y FK `ON DELETE RESTRICT`. Índice `(clinicaId, especie, categoria, activa)`.
- API (5 operaciones: **94 en total, 70 rutas, 17 públicas, 77 protegidas**): `GET/POST /api/recomendaciones` y `PATCH/DELETE /api/recomendaciones/:id` (ADMIN_CLINICA y VETERINARIO; todo el personal ve las de su clínica; modifica el autor o el administrador) y pública `GET /api/public/clinicas/:clinicaId/recomendaciones?especie=&categoria=&pagina=&limite=` (solo clínicas activas y recomendaciones activas, **sin autor**, sin estado ni clínica). Listado del personal con filtros `especie`, `categoria`, `activa`, `mias` y paginación (`utils/paginacion.js`); cada elemento trae `autor`, `esMia` y `puedeModificar`. Orden: especie, categoría (orden del enum) y título.
- Texto plano: se rechaza lo que parezca una etiqueta HTML (Zod en el servidor y espejo en el formulario); la interfaz además escapa todo con React.
- Códigos nuevos: `RECOMENDACION_NO_ENCONTRADA` (404, antes que el permiso) y `RECOMENDACION_AJENA` (403) → **74 códigos** (antes 72).
- Spec OpenAPI (`rutas/recomendaciones.js`, `componentesRecomendaciones.js`, `ejemplosRecomendaciones.js`, tag «Recomendaciones»), Postman carpeta **22** (`postman/lib/recomendaciones.js`, 30 requests → **623** en 23 carpetas), `fakePrisma` + factory `crearRecomendacion`, seed idempotente (`prisma/datos-recomendaciones.js`: 8 + 6 = 14 recomendaciones, una oculta por clínica; el seed pasa a crear 14 recomendaciones).

**Frontend:** `services/recomendacionService.js`, `utils/recomendaciones.js`; panel `/panel/recomendaciones` (menú «Recomendaciones» en «Clínica», ADMIN y VETERINARIO: filtros especie/categoría/estado/«solo las mías», interruptor visible/oculta, editar, eliminar con confirmación, solo lectura en las ajenas); pestaña pública **«Consejos»** (`/c/:slug/consejos`) en las tres plantillas (tarjetas CLASICA/EDITORIAL/MOSAICO), con filtros por tipo de animal y tema, paginación, aviso fijo «Información general de la clínica; no reemplaza una consulta veterinaria» y estados vacío/error/cargando. Las cuatro pestañas caben a 375 px (iconos ocultos en móvil).

**Verificado:** backend `npx jest` 68 suites / 8392 tests (líneas 100 %, ramas 99,4 %), `npm run lint` 0; Newman contra la API simulada 623/623, 0 fallos; frontend Vitest 142 archivos / 2288 tests, `npm run lint` 0, `npm run build` OK; navegador (API simulada): la veterinaria crea una recomendación desde el panel (la validación rechaza el HTML en el título), la ficha pública de Patitas Felices (CLASICA) muestra solo las activas y sin autor, la de Wasi (EDITORIAL) a 375 px muestra las 4 pestañas en una fila sin desborde horizontal.
**NO verificado:** la migración contra PostgreSQL real (ni `tests/db` —`recomendaciones.restricciones.db.test.js` está escrito pero no ejecutado—, ni `prisma migrate deploy`, ni Docker/Newman contra el compose); la pestaña «Consejos» en el navegador con la plantilla MOSAICO (solo en tests); el panel a 375 px; no hay tope de recomendaciones por clínica; el orden por categoría sigue el orden del enum de PostgreSQL (comprobado solo en el fake).
**Pendiente para el cierre final (una sola vez):** regenerar `docs/informe/datos.js` + secciones, READMEs y `CLAUDE.md` con las cifras de las Fases B y C (94 operaciones / 70 rutas / 74 códigos / 623 requests en 23 carpetas / 68 suites y 8392 tests backend / 142 archivos y 2288 tests frontend; 5 migraciones; RF de horarios y recomendaciones).

### Cierre — documentación regenerada (2026-11-28)
`docs/informe/datos.js` (única fuente; bloque nuevo `ext2`), `datos2.js`, secciones 2, 4 a 8, 10, 11, 13 y 14 del informe (RF-86 a RF-97 y RNF-25 a RNF-27, tabla de estado, 8 operaciones nuevas marcadas con §, 4 códigos de error, 2 entidades y 2 migraciones, rutas y pantallas, lo no probado), figura 3 del informe con `HorarioVeterinario` y `Recomendacion`, documento del Hito 1 (RF, RNF, RN-35 a RN-38, entidades, campos y relaciones; sus figuras ER no incluyen las dos entidades nuevas), `README.md`, `backend/README.md` (tabla de las 94 operaciones, carpetas 21 y 22 de Postman), `backend/tests/README.md`, `frontend/README.md`, `docs/DESPLIEGUE.md` y `CLAUDE.md`. Informe: ≈ 50 páginas en Word (medidas con `medir-paginas.ps1`).
**No actualizado a propósito:** `Sesion02_Propuesta_Diseno_VetSaaS.docx` (cifras del 19-11). El informe y los README declaran como NO probado: las migraciones de horarios y recomendaciones y sus suites `tests/db` en PostgreSQL real, Newman de 623 requests contra el compose y la pestaña «Consejos» con MOSAICO en navegador.

### Cierre de los pendientes (2026-12-01)
Lo que los registros de las fases B y C dejaban como NO verificado o pendiente quedó resuelto:
- **Migraciones y `tests/db`:** `horarios_veterinario` y `recomendaciones` se aplicaron con `prisma migrate deploy` en la base local del usuario y las suites `horarios.restricciones.db.test.js` y `recomendaciones.restricciones.db.test.js` pasaron contra una PostgreSQL 16 desechable (2026-11-27): `tests/db` queda en **9 suites / 80 tests** en verde (14 y 7 tests de las dos nuevas). También pasan en el job `backend-db` del CI de GitHub.
- **Navegador:** el usuario probó a mano horarios, recomendaciones, reserva del cliente y la pestaña «Consejos» en su entorno local; resultado correcto.
- **Documentación:** informe, READMEs y `CLAUDE.md` regenerados con las cifras finales (backend 68 suites / 8396 tests; el 8392 de los registros anteriores es previo a los 4 tests de `GET /`, la bienvenida de la API).
- **Sigue sin verificarse:** Newman de 623 requests contra el compose y el despliegue en Render y Neon.

### Actualización (2026-12-04)
- La colección completa (hoy 628 requests) pasó contra el compose con PostgreSQL real: 3349 comprobaciones, 0 fallos.
- Se hicieron 25 mutaciones en el backend de los módulos nuevos, todas detectadas (tabla en `backend/tests/README.md`, sección 6).
- Sigue sin verificarse el despliegue en Render y Neon.
