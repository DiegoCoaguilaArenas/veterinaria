# Clinipet — contexto del proyecto

**Nombre:** la plataforma se llama **Clinipet** (antes VetSaaS; cambio del 2026-12-02). Solo se cambió la marca VISIBLE (interfaz, Swagger, READMEs, informe, Postman). Se conservan en minúsculas, a propósito, los identificadores técnicos `vetsaas`: correos de demostración `@vetsaas.test`, claves de localStorage `vetsaas_token`/`vetsaas_usuario`, servicios y base de Docker/Render, nombres de paquetes. Los documentos del Hito 1 y de la Sesión 02 conservan «VetSaaS» (entregas históricas).

Plataforma SaaS multi-clínica de gestión veterinaria (proyecto integrador universitario). Responde siempre en español.

## Stack
- `backend/`: Node 22, Express 4, Prisma 6 + PostgreSQL, Zod 3, JWT HS256, Socket.io (`/chat`), Swagger a mano (OpenAPI 3.0.3).
- `frontend/`: React 18, Vite 5, Tailwind 3.4, React Router 6, Axios, FullCalendar, Vitest + RTL.
- `docs/`: planes de diseño (`PLAN_*.md`), `DESPLIEGUE.md` y `informe/` (generador del Word con docx-js).

## Arquitectura (no romperla)
- Backend por módulo en `src/modules/<modulo>/`: `routes → controller → service → rules`, más `schema` (Zod `.strict()`).
- Controladores y rutas NO tocan Prisma. Servicios y reglas NO usan req/res/Express.
- Frontend: las páginas NO llaman a Axios; todo pasa por `src/services/`.
- Multi-tenancy: `clinicaId` sale del token/BD, nunca del body. Recurso de otra clínica → 404, no 403.
- Si añades o cambias un endpoint: actualiza Zod, el spec en `backend/src/docs/openapi/**`, el catálogo de errores y los tests (hay tests de paridad que fallan si no coinciden).

## Comandos
- Backend (`cd backend`): `npm run dev` · `npm test` (Jest + cobertura) · `npm run postman:fake` (API simulada en 3100) · `npm run prisma:seed`.
- Frontend (`cd frontend`): `npm run dev` · `npm run dev:fake` · `npm run test:run` · `npm run lint` · `npm run build`.
- Docker (raíz): `docker compose up --build -d` (web en 8080). El `.env` de la raíz es distinto de `backend/.env`.
- `tests/db` (PostgreSQL real): solo con `DATABASE_URL_TEST` (la base debe contener `test`). Vacía la base: nunca contra datos reales.

## Estado verificado (2026-11-28, tras el calendario compacto, los horarios por veterinario y las recomendaciones por especie — ver `docs/PLAN_HORARIOS_RECOMENDACIONES.md`)
Backend 68 suites / 8396 tests (100 % líneas, 99,4 % ramas), 94 operaciones en 70 rutas, 74 códigos de error; frontend 142 archivos / 2288 tests, lint 0, build OK; Newman 623 requests en 23 carpetas, 0 fallos (contra la API simulada; las 565 anteriores también contra el compose con PostgreSQL real); `tests/db` 9 suites / 80 tests ejecutadas en verde (PostgreSQL 16 real, 27-11: incluye las de horarios y recomendaciones). Migraciones: 5 (las dos últimas, `20261127120000_horarios_veterinario` y `20261128120000_recomendaciones`, escritas a mano; aplicadas con `migrate deploy` en la base local del usuario y validadas por `tests/db`: CHECK, FK, candado `horario:<id>`); 17 modelos, 14 enums.
Ampliación hecha: tienda (`productos`, `pedidos`: pago y recojo en la clínica, stock al confirmar bajo candado `pedidos:<clinicaId>`), adopción (`adopciones`, `solicitudesAdopcion`: hasta 4 fotos, aprobar crea la `Mascota` del adoptante), `favoritos` (máx. 100) y vencidos calculados (pedidos >7 d, solicitudes de adopción >30 d; cierre = rechazo «Sin respuesta de la clínica»). **Horarios** (`disponibilidad`: `HorarioVeterinario`, semana tipo + fechas especiales en minutos, zona fija `America/Lima`; el CLIENTE recibe 422 `FUERA_DE_HORARIO` si la solicitud no cabe en un bloque, el personal puede programar fuera de horario con una ventana de aviso; sin horario = sin restricción; guardar reemplaza todo bajo candado `horario:<id>`) y **recomendaciones por especie** (`recomendaciones`: texto plano sin HTML, cada veterinario edita las suyas y el administrador todas — 403 `RECOMENDACION_AJENA` —, la vista pública solo trae las activas y nunca el autor; pestaña «Consejos» en las 3 plantillas). Calendario compacto (franja de 28 px). Mejoras v2 y endurecimiento (helmet, 429, pino, ESLint, CI) siguen vigentes.
NO probado: despliegue en Render/Neon, ejecución del workflow de GitHub Actions, subida del LOGO desde el navegador real, mutaciones manuales sobre los módulos nuevos y Newman de 623 requests contra el compose.
Probado por el usuario en su máquina (`npm run dev`, 2026-11-27, con las migraciones aplicadas): horarios, recomendaciones, reserva del cliente y pestaña «Consejos»; resultado correcto (lo informó el usuario, sin detalle por pantalla ni capturas). Probado también por el usuario el 2026-11-26: panel del administrador (productos, mascotas en adopción), cliente (tienda, pedidos, favoritos, solicitudes de adopción, catálogo `/adopcion`) y la confirmación de un pedido. El catálogo público de adopción muestra mascotas DISPONIBLE y EN_PROCESO (las ADOPTADA salen).
Horas de las citas: lista base cada 30 min de 07:00 a 20:30 (`PasoFechaHora.jsx`, común a cliente y personal); si el veterinario tiene horario, el cliente solo ve las horas que caben en él y libres (`useDisponibilidad`, `GET /public/clinicas/:clinicaId/veterinarios/:id/disponibilidad`), y el personal ve las de fuera con borde punteado y confirma una ventana «Fuera de horario». Horario editable en `/panel/horario`; recomendaciones en `/panel/recomendaciones`. Sin descansos recurrentes ni festivos automáticos, sin zona horaria por clínica y sin tope de recomendaciones por clínica. Plan y registro de las fases A, B y C: `docs/PLAN_HORARIOS_RECOMENDACIONES.md`.
Documentación REGENERADA el 2026-11-28 y actualizada tras las pruebas locales (el documento del Hito 1 ya no se usa: no se regenera ni se mantiene) (informe `docs/informe/Informe_Tecnico_Clinipet.docx`, ≈50 páginas en Word, antes 46; mídelas con `docs/informe/medir-paginas.ps1`; documento del Hito 1; READMEs y `docs/DESPLIEGUE.md`). `Sesion02_Propuesta_Diseno_Clinipet.docx` conserva las cifras del 19-11 (`sesion02/datos-hito1.js`) y no cambia salvo que lo pidas. Si cambian cifras: editar `docs/informe/datos.js` (única fuente) y correr `node generar-informe.js`. El documento del Hito 1 (`npm run hito1` en `docs/informe/`) lee el esquema Prisma, `datos.js` y el registro de `docs/PLAN_TIENDA_ADOPCION.md`; RF-64 a RF-97 y RNF-21 a RNF-27 están en `docs/informe/hito1/contenido.js` y en la sección 5 del informe. La figura 3 del informe (`figuras.js`, `er2`) ya incluye HorarioVeterinario y Recomendacion; las figuras del Hito 1 (`hito1/figuras-hito1.js`) NO.
Notas: `PUT /servicios/:id` reemplaza el registro (enviar siempre `etiqueta`); la base local de `npm run dev` necesita `npx prisma migrate deploy` tras cambios de esquema; `tests/db` exige consentimiento del usuario (Prisma bloquea `--force-reset` a una IA) y usa una PostgreSQL desechable.

## Reglas de trabajo
- Foco actual: entorno LOCAL y cambios de código/frontend. No desplegar ni hacer `git push` sin que el usuario lo pida.
- Repositorio git LOCAL creado el 2026-12-01 (rama `main`, primer commit con todo el proyecto). Remoto: https://github.com/DiegoCoaguilaArenas/veterinaria.git (público, rama `main` subida el 2026-12-01 con el primer commit). Nuevos `git push` solo si el usuario lo pide. `.env` (raíz, backend y frontend), `uploads/`, `coverage/` y `node_modules/` están ignorados.
- Usuarios demo (seed): contraseña `Demo1234`; p. ej. `admin.patitas@vetsaas.test`, `cliente@vetsaas.test`.
- No leer ni imprimir `.env`. Nunca versionar secretos.
- Tras cualquier cambio: correr los tests del lado afectado antes de dar algo por hecho. Informar lo que NO se verificó.
- Si cambian cifras o funcionalidad, el informe (`docs/informe/datos.js` y secciones) se regenera UNA vez al final, no en cada cambio.
- Modelos: Opus para análisis y planeación; Sonnet para escribir código y tareas rutinarias.
