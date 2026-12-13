# Clinipet — contexto del proyecto

Plataforma SaaS multi-clínica de gestión veterinaria (proyecto integrador universitario). Responde siempre en español. **Estado del trabajo y siguiente paso: `HANDOFF.md`** (lee ese archivo al empezar una sesión).

**Nombre:** la plataforma se llama **Clinipet** (antes VetSaaS; cambio del 2026-12-01). Solo se cambió la marca VISIBLE (interfaz, Swagger, READMEs, informe, Postman). Se conservan en minúsculas, a propósito, los identificadores técnicos `vetsaas`: correos de demostración `@vetsaas.test`, claves de localStorage `vetsaas_token`/`vetsaas_usuario`, servicios y base de Docker/Render, nombres de paquetes. Los documentos del Hito 1 y de la Sesión 02 conservan «VetSaaS» (entregas históricas, incluidos los nombres de sus archivos).

## Stack
- `backend/`: Node 22, Express 4, Prisma 6 + PostgreSQL, Zod 3, JWT HS256, Socket.io (`/chat`), Swagger a mano (OpenAPI 3.0.3).
- `frontend/`: React 18, Vite 5, Tailwind 3.4, React Router 6, Axios, FullCalendar, Vitest + RTL.
- `docs/`: planes de diseño (`PLAN_*.md`), `DESPLIEGUE.md`, `capturas-frontend/` (capturas de todas las pantallas) e `informe/` (generadores de los Word con docx-js).

## Arquitectura (no romperla)
- Backend por módulo en `src/modules/<modulo>/`: `routes → controller → service → rules`, más `schema` (Zod `.strict()`).
- Controladores y rutas NO tocan Prisma. Servicios y reglas NO usan req/res/Express.
- Frontend: las páginas NO llaman a Axios; todo pasa por `src/services/`.
- Multi-tenancy: `clinicaId` sale del token/BD, nunca del body. Recurso de otra clínica → 404, no 403.
- Si añades o cambias un endpoint: actualiza Zod, el spec en `backend/src/docs/openapi/**`, el catálogo de errores y los tests (hay tests de paridad que fallan si no coinciden). `GET /` (bienvenida) está fuera de `/api` y excluido a propósito de esa paridad.

## Comandos
- Backend (`cd backend`): `npm run dev` · `npm test` (Jest + cobertura) · `npm run lint` · `npm run postman:fake` (API simulada en 3100) · `npm run prisma:seed`.
- Frontend (`cd frontend`): `npm run dev` · `npm run dev:fake` · `npm run test:run` · `npm run lint` · `npm run build`.
- Docker (raíz): `docker compose up --build -d` (web en 8080). El `.env` de la raíz es distinto de `backend/.env`.
- `tests/db` (PostgreSQL real): solo con `DATABASE_URL_TEST` (la base debe contener `test`). Vacía la base: nunca contra datos reales.
- Informe (`cd docs/informe`): `node generar-informe.js` · `npm run sesion03` · `npm run sesion04` · `npm run sesion05` · `powershell -ExecutionPolicy Bypass -File medir-paginas.ps1` (mide las páginas del informe).
- Terminal del usuario: CMD (`set VAR=valor`), no PowerShell.

## Estado verificado (2026-12-12, tras los listados públicos generales y el tema del Figma; el último CI en verde, en sus cinco trabajos, fue el de `c1d671a`)
Backend 69 suites / 8550 tests (100 % líneas, 99,4 % ramas), lint 0, 100 operaciones en 74 rutas, 74 códigos de error; frontend 152 archivos / 2350 tests, lint 0, build OK; Newman 633 requests en 23 carpetas, 0 fallos contra la API simulada (el 2026-12-04, con 628 requests, también contra el compose con PostgreSQL real); `tests/db` 9 suites / 80 tests en verde (PostgreSQL 16 real, 2026-11-27: incluye horarios y recomendaciones). Migraciones: 5 (las dos últimas, `20261127120000_horarios_veterinario` y `20261128120000_recomendaciones`, escritas a mano; aplicadas con `migrate deploy` en la base local del usuario y validadas por `tests/db`: CHECK, FK, candado `horario:<id>`); 17 modelos, 14 enums.

**GitHub (2026-12-01):** repositorio público https://github.com/DiegoCoaguilaArenas/veterinaria (rama `main`). El workflow `ci.yml` (cinco trabajos: lint y Jest, `tests/db` con PostgreSQL real, Newman y chat, frontend e imágenes Docker) salió en verde en las ejecuciones de `b4b5750`, `9537df7`, `d3c5f2e` y `ccd0cf6`. La de `d9d10b5` (solo documentación) **falló en un test del frontend con una carrera** (`Marca.tema.test.jsx`); se corrigió el 2026-12-04 (suite local 2288/2288) y la ejecución de `931baca` volvió a salir **en verde con los cinco trabajos**, igual que la de `c1d671a` (`GET` y `PUT` de productos) y las de `4a419d1` y `bc93026` (documentación, 2026-12-04). `.env` (raíz, backend y frontend), `uploads/`, `coverage/` y `node_modules/` están ignorados.

**Funcionalidad hecha:** tienda (`productos`, `pedidos`: pago y recojo en la clínica, stock al confirmar bajo candado `pedidos:<clinicaId>`), adopción (`adopciones`, `solicitudesAdopcion`: hasta 4 fotos, aprobar crea la `Mascota` del adoptante), `favoritos` (máx. 100) y vencidos calculados (pedidos >7 d, solicitudes de adopción >30 d; cierre = rechazo «Sin respuesta de la clínica»). **Horarios** (`disponibilidad`: `HorarioVeterinario`, semana tipo + fechas especiales en minutos, zona fija `America/Lima`; el CLIENTE recibe 422 `FUERA_DE_HORARIO` si la solicitud no cabe en un bloque, el personal puede programar fuera de horario con una ventana de aviso; sin horario = sin restricción; guardar reemplaza todo bajo candado `horario:<id>`) y **recomendaciones por especie** (`recomendaciones`: texto plano sin HTML, cada veterinario edita las suyas y el administrador todas — 403 `RECOMENDACION_AJENA` —, la vista pública solo trae las activas y nunca el autor; pestaña «Consejos» en las 3 plantillas). Calendario compacto (franja de 28 px). Mejoras v2 y endurecimiento (helmet, 429, pino, ESLint, CI) siguen vigentes. Plan y registro de las fases A, B y C: `docs/PLAN_HORARIOS_RECOMENDACIONES.md`.

**Plataforma general (2026-12-12):** antes de entrar en una clínica el visitante ve el inicio del diseño de Figma (`/`), el buscador (`/clinicas`), los consejos de todas las clínicas (`/consejos`), la tienda general (`/tienda` y `/tienda/:id`, que se pide en la clínica que vende) y las mascotas en adopción (`/adopcion`); el cliente suma un resumen en `/cuenta`. Los alimentan `GET /public/clinicas`, `/public/recomendaciones`, `/public/productos` y `/public/productos/:id` (clínicas activas; selección automática: lo más reciente). La plantilla CLASICA de la ficha sigue el diseño «Huellas» (cabecera y pie de la plataforma, pestañas Inicio · Recomendaciones · Productos · Adopción · Solicitar cita, más Mis citas y Mis mascotas para el cliente); EDITORIAL y MOSAICO conservan su identidad de marca blanca y suman los mismos adelantos de consejos y productos (`AdelantosClinica.jsx`).

**Horas de las citas:** lista base cada 30 min de 07:00 a 20:30 (`PasoFechaHora.jsx`, común a cliente y personal); si el veterinario tiene horario, el cliente solo ve las horas que caben en él y libres (`useDisponibilidad`, `GET /public/clinicas/:clinicaId/veterinarios/:id/disponibilidad`), y el personal ve las de fuera con borde punteado y confirma una ventana «Fuera de horario». Horario editable en `/panel/horario`; recomendaciones en `/panel/recomendaciones`. Sin descansos recurrentes ni festivos automáticos, sin zona horaria por clínica y sin tope de recomendaciones por clínica.

**NO probado:** despliegue en Render/Neon, subida del LOGO desde el navegador real, mutaciones manuales sobre el frontend de los módulos nuevos y sobre los candados de concurrencia (en su backend: 25 el 2026-12-04, todas detectadas).

**Probado por el usuario en su máquina** (`npm run dev`): el 2026-11-27, con las migraciones aplicadas, horarios, recomendaciones, reserva del cliente y pestaña «Consejos» (resultado correcto, informado por el usuario, sin detalle por pantalla ni capturas); el 2026-11-26, panel del administrador (productos, mascotas en adopción), cliente (tienda, pedidos, favoritos, solicitudes de adopción, catálogo `/adopcion`) y la confirmación de un pedido. El catálogo público de adopción muestra mascotas DISPONIBLE y EN_PROCESO (las ADOPTADA salen).

## Documentación
- **Informe técnico:** `docs/informe/Informe_Tecnico_Clinipet.docx` (≈50 páginas). Única fuente de cifras: `docs/informe/datos.js` (y `datos2.js`); tras cambiarlas, `node generar-informe.js` una sola vez. La figura 3 (`figuras.js`, `er2`) incluye HorarioVeterinario y Recomendacion.
- **Sesión 3** (guía «Configuración del backend»: Node, Express y estructura modular): `docs/informe/Sesion03_Configuracion_Backend_Clinipet.docx` (14 páginas, carátula oficial, evidencias REALES: respuestas HTTP, recarga con `node --watch`, estado de git y del CI, 7 capturas). Se regenera con `npm run sesion03` (en `docs/informe/`) tras correr desde la raíz `node docs/informe/sesion03/recoger-evidencias.js <log de npm run dev>` y `node docs/informe/sesion03/capturar.js`, con `npm run dev` del backend en marcha (puerto 3000; esas rutas no necesitan base de datos).
- **Sesión 4** (guía «Diseño de API REST, recursos, endpoints y CRUD»): `docs/informe/Sesion04_Diseno_API_REST_Clinipet.docx` (≈22 páginas; recurso principal `servicios`, segundo `mascotas`; matriz de 96 operaciones generada del spec). Colección corta en `docs/informe/sesion04/postman/` (23 peticiones, 44 comprobaciones, 0 fallos con Newman contra la API simulada). Las **15 capturas de la app de Postman** ya están (`sesion04/capturas/p01.png`…`p15.png`): el usuario ejecutó la colección el 2026-12-03 contra `npm run dev` con su PostgreSQL local; Collection Runner 44 aprobadas, 0 fallidas. Regenerar evidencias: `node docs/informe/sesion04/generar-coleccion-s4.js`, `recoger-evidencias-s4.js <urlBase>` y `capturar-s4.js <urlBase>` desde la raíz.
- **Sesión 5** (guía «Base de datos, Prisma, relaciones y persistencia»): `docs/informe/Sesion05_Base_de_Datos_Prisma_Clinipet.docx` (≈21 páginas). Para cumplirla se añadieron `GET /api/productos/:id` y `PUT /api/productos/:id`; se mantiene **Prisma 6** (la guía usa 7; decisión del usuario). Colección en `docs/informe/sesion05/postman/` (20 peticiones, 39 comprobaciones). Las **13 capturas** de Postman y consola ya están (`sesion05/capturas/p01.png`…`p13.png`): el usuario ejecutó la colección el 2026-12-04 contra `npm run dev` con su PostgreSQL local, con reinicio del servidor (persistencia demostrada); Collection Runner 39 aprobadas, 0 fallidas. Evidencias: `recoger-evidencias-s5.js <urlBase>` (también lee el catálogo de la base local) y `capturar-s5.js` (Prisma Studio en el puerto 5555).
- **Sesión 02** (`Sesion02_Propuesta_Diseno_VetSaaS.docx`): conserva las cifras del 19-11 (`sesion02/datos-hito1.js`); no cambia salvo que el usuario lo pida. **Hito 1** (`Hito1_Evidencia_VetSaaS.docx`, `npm run hito1`): YA NO SE USA, no se regenera ni se mantiene.
- **Capturas del frontend** para quien lo rediseñe: `docs/capturas-frontend/` (92 imágenes, escritorio y móvil, con `LEEME.md` que relaciona cada pantalla con su ruta y su archivo).
- READMEs: `README.md`, `backend/README.md` (incluye «Verificación rápida»), `backend/tests/README.md`, `frontend/README.md`, `docs/DESPLIEGUE.md`.

## Notas
`PUT /servicios/:id` reemplaza el registro (enviar siempre `etiqueta`); la base local de `npm run dev` necesita `npx prisma migrate deploy` tras cambios de esquema; `tests/db` exige consentimiento del usuario (Prisma bloquea `--force-reset` a una IA) y usa una PostgreSQL desechable.

## Reglas de trabajo
- Foco actual: entorno LOCAL y cambios de código/frontend. No desplegar ni hacer `git push` sin que el usuario lo pida (ni crear commits sin que lo pida).
- Usuarios demo (seed): contraseña `Demo1234`; p. ej. `admin.patitas@vetsaas.test`, `cliente@vetsaas.test`.
- No leer ni imprimir `.env`. Nunca versionar secretos.
- Tras cualquier cambio: correr los tests del lado afectado antes de dar algo por hecho (backend y frontend, uno tras otro: en paralelo dan fallos intermitentes de tiempo). Informar lo que NO se verificó.
- Si cambian cifras o funcionalidad, el informe (`docs/informe/datos.js` y secciones) se regenera UNA vez al final, no en cada cambio.
- Al cerrar una tanda de trabajo, actualizar `HANDOFF.md` (dónde quedó, qué cambió, qué falló y siguiente paso).
- Modelos: Opus para análisis y planeación; Sonnet para escribir código y tareas rutinarias.
