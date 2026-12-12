# HANDOFF — estado del trabajo de Clinipet

Última actualización: 2026-12-11. Es el estado **cambiante** del trabajo; el contexto estable del proyecto está en `CLAUDE.md`. Se actualiza al cerrar cada tanda de trabajo. No contiene secretos.

## 1. Objetivo

Entregar **Clinipet** (antes VetSaaS), plataforma SaaS multi-clínica de gestión veterinaria, como proyecto integrador de la asignatura *Plataformas para el Desarrollo de Aplicaciones* (Unidad III). Lo trabajado en esta etapa:

1. Plan `docs/PLAN_HORARIOS_RECOMENDACIONES.md`: calendario compacto (A), horarios por veterinario con aviso «fuera de horario» (B) y recomendaciones por especie con pestaña «Consejos» (C). **Hecho.**
2. Entregable de la **Sesión 3** (guía «Configuración del backend»: Node, Express, estructura modular): backend verificable, `README`, `.env`/`.gitignore` y **repositorio en GitHub**, más un Word con las evidencias. **Hecho.**
3. **Renombre a Clinipet** (solo la marca visible). **Hecho.**
4. El **frontend lo rediseña un tercero** en Figma (archivo «Sin título», páginas «index principal», «veterinarias y doctores» y «admin y superad», con la marca «VetCare Hub»/«Huellas»). **Primera tanda aplicada el 2026-12-11** (tema, menús, panel de inicio, portada y tienda); falta el resto de pantallas (ver sección 6).
5. Entregable de la **Sesión 4** (diseño de API REST, endpoints y CRUD, pruebas con Postman). **Hecho, con las capturas de Postman.**
6. Entregable de la **Sesión 5** (base de datos, Prisma, relaciones y persistencia). **Hecho, con las capturas de Postman y de la consola.**

## 2. Dónde me quedé

- **Git:** rama `main`, subida a https://github.com/DiegoCoaguilaArenas/veterinaria (repositorio **público**). El último commit y si hay cambios pendientes se ven con `git log -1` y `git status` (aquí no se citan hashes para que este archivo no quede desfasado). La corrección del test del frontend se publicó el 2026-12-04.
- **Pruebas (última corrida completa):** backend 69 suites / 8550 tests, cobertura 99,97 % sentencias / 99,4 % ramas / 100 % funciones y líneas, lint 0 y Newman 633/633 (API simulada); frontend 148 archivos / 2324 tests, lint 0 y build OK (2026-12-12, tras la plataforma general del Figma); `tests/db` 9 suites / 80 tests (PostgreSQL 16 real, 2026-11-27).
- **CI de GitHub Actions:** en verde para `b4b5750`, `9537df7`, `d3c5f2e` y `ccd0cf6`; **la ejecución de `d9d10b5` falló** (trabajo del frontend, ver sección 5). Corregido y publicado (`931baca`): **el CI volvió a verde** con sus 5 trabajos. También en verde para `c1d671a` (`GET` y `PUT` de productos y Sesión 5) y, el 2026-12-04, para `4a419d1` (documentación de Newman contra el compose) y `bc93026` (documentación de las mutaciones).
- **Documentos:** informe técnico regenerado (50 páginas); documento de la Sesión 3 (14 páginas) y de la Sesión 4 (≈22 páginas, con las 15 capturas de Postman).
- **Postman:** instalado en el equipo; el 2026-12-03 el Collection Runner de la Sesión 4 dio 44 aprobadas y 0 fallidas contra `npm run dev` con la base local.
- **Sesión 4:** `docs/informe/Sesion04_Diseno_API_REST_Clinipet.docx` y `docs/informe/sesion04/`.
- **Sesión 5:** `GET` y `PUT /productos/:id` (96 operaciones; backend 68 suites / 8469 tests, lint 0, Newman 628/628), informe regenerado (50 páginas) y `docs/informe/Sesion05_Base_de_Datos_Prisma_Clinipet.docx` (≈21 páginas).
- **Docker:** el 2026-12-04 quedó encendido, con el compose del proyecto en marcha y las imágenes `:local` reconstruidas con el código actual (el próximo `docker compose up -d` las usa). El compose del proyecto (`vetsaas-web-1`, `-api-1`, `-db-1`, web en el puerto 8080) se levanta con `docker compose up --build -d`; sus contenedores arrancan las migraciones solos (`start:prod`). No hay contenedores de pruebas.
- **Newman contra el compose (2026-12-04):** 628/628 requests, 3349 comprobaciones, 0 fallos y 0 saltados contra PostgreSQL 16 en Docker, con el código de `a429df1`. Se usó un compose aparte y desechable (`-p vetsaas-newman`, `WEB_PORT=8090`, `DOCS_ENABLED=true`, `LOGIN_MAX_INTENTOS=1000`, seed), ya eliminado; los datos del compose propio no se tocaron. El resultado está reflejado en los README, `docs/DESPLIEGUE.md` y el informe (regenerado); de paso se corrigieron las frases que decían que GitHub Actions no se había ejecutado.
- **Mutaciones en el backend de los módulos nuevos (2026-12-04):** 25 mutaciones en pedidos, productos, adopciones, solicitudes de adopción, favoritos, horarios (incluida la reserva del cliente en `citas`) y recomendaciones: **las 25 detectadas, ninguna sobrevivió**. Se hicieron sobre una copia desechable, corriendo las pruebas de cada módulo (control previo sin cambios en verde, 0 errores de red). No se mutaron el frontend ni los candados de concurrencia. Ojo: encadenar 25 veces la suite completa en Windows agota los puertos (`EADDRINUSE`) y hace parecer detectado todo; esa corrida se descartó. El resultado está en `backend/tests/README.md` (sección 6), los README, `CLAUDE.md` y el informe (regenerado).
- **Sin verificar:** despliegue en Render y Neon y subida del logo desde un navegador real.

## 3. Archivos de uso

| Archivo o carpeta | Para qué sirve |
|---|---|
| `CLAUDE.md` | Contexto estable: stack, arquitectura, comandos, estado verificado y reglas de trabajo. |
| `docs/PLAN_HORARIOS_RECOMENDACIONES.md` | Plan y registro de las fases A, B y C, con su «Cierre de los pendientes». |
| `docs/informe/datos.js` (y `datos2.js`) | Única fuente de cifras del informe. Tras cambiarlas: `node generar-informe.js` una sola vez. |
| `docs/informe/Informe_Tecnico_Clinipet.docx` | Informe técnico. Se mide con `docs/informe/medir-paginas.ps1`. |
| `docs/informe/Sesion03_Configuracion_Backend_Clinipet.docx` y `docs/informe/sesion03/` | Documento de la Sesión 3 y sus scripts: `recoger-evidencias.js`, `capturar.js`, `generar-sesion03.js` (`npm run sesion03`). Necesitan `npm run dev` del backend en marcha. |
| `docs/informe/Sesion04_Diseno_API_REST_Clinipet.docx` y `docs/informe/sesion04/` | Documento de la Sesión 4, colección de Postman de la sesión (`postman/`), evidencias de Newman y `capturas/LEEME.md` (qué capturar). `npm run sesion04`. |
| `docs/informe/Sesion05_Base_de_Datos_Prisma_Clinipet.docx` y `docs/informe/sesion05/` | Documento de la Sesión 5, colección de Postman (`postman/`), evidencias de Newman y de la base, capturas y `capturas/LEEME.md`. `npm run sesion05`. |
| `docs/capturas-frontend/` | Capturas de todas las pantallas (escritorio y móvil) y `LEEME.md` (ruta ↔ archivo de código). `herramientas/` repite las capturas. |
| `backend/README.md` | API, variables, «Verificación rápida» y diferencias con la guía de la Sesión 3. |
| `backend/tests/README.md` | Estrategia de pruebas y cobertura de `tests/db`. |
| `docs/DESPLIEGUE.md` | Docker, Render, Neon y CI. |
| `.github/workflows/ci.yml` | Integración continua (5 trabajos). |

Comandos de arranque en local (en CMD): `cd backend` → `npm run dev`; en otra terminal `cd frontend` → `npm run dev`. Sin base de datos: `npm run postman:fake` (backend) y `npm run dev:fake` (frontend). Para correr los tests: **backend y frontend uno tras otro**, no a la vez.

## 4. Qué se cambió (resumen)

- **Fases A, B y C** (migraciones `horarios_veterinario` y `recomendaciones`, módulos `disponibilidad` y `recomendaciones`, paneles `/panel/horario` y `/panel/recomendaciones`, pestaña «Consejos», calendario compacto).
- **Verificación en PostgreSQL real:** migraciones aplicadas con `migrate deploy` y `tests/db` en verde.
- **Sesión 3:** `GET /` (bienvenida, fuera de `/api` y excluido de la prueba de paridad con OpenAPI), sección «Verificación rápida» en `backend/README.md`, `backend/.gitignore` reforzado, repositorio git creado y publicado, Word de la Sesión 3.
- **Renombre a Clinipet:** 766 ocurrencias en 72 archivos; archivos renombrados `Clinipet.postman_collection.json`, `Clinipet-Local.postman_environment.json`, `MarcaClinipet.jsx` e `Informe_Tecnico_Clinipet.docx`. Se conservan los identificadores técnicos `vetsaas` (correos `@vetsaas.test`, claves de localStorage, Docker, paquetes) y los documentos del Hito 1 y la Sesión 02.
- **Frontend:** `frontend/src/test/setup.js` ahora fija `asyncUtilTimeout: 5000` (ver sección 5).
- **Documentación:** se corrigió que el CI «nunca se había ejecutado» (sí corrió en verde), la cifra de tests (8396) y las cifras de `tests/db` (9 suites / 80 tests); `CLAUDE.md` reescrito y ordenado; este `HANDOFF.md`.
- **Capturas del frontend** (92 imágenes) con sus herramientas de repetición.
- **Sesión 4:** documento, colección corta de Postman (23 peticiones) y scripts en `docs/informe/sesion04/`; script `npm run sesion04`. No se tocó código de la aplicación.
- **Frontend con el tema del Figma (2026-12-11, sin commit):** `tailwind.config.js` redefine los `gray-*` con los neutros verdosos del diseño y añade Inter (texto) y Poppins (marca, vía Google Fonts en `index.html`); colores por defecto verde `#155a46` y lima `#c6ff00` (las clínicas siguen sobrescribiéndolos con su marca). Botón (variantes `suave` y `acento`), tarjeta, campos, encabezado y logotipo (`MarcaClinipet`, cruz verde) restilizados. Menú lateral del personal con el estilo «Huellas» y enlace «Ver mi página»; cabeceras de público, cuenta y superadmin; **Inicio del panel** nuevo (`Pendientes por atender`, `Agenda de hoy`, accesos agrupados y aviso «Configurar estilo»); **portada** del buscador (`components/inicio/PortadaInicio.jsx`: presentación, pasos e invitación a crear cuenta); **tienda** con tarjetas de 4 columnas y fondos pastel; **ficha de la clínica** (plantilla clásica: panel de presentación, pestañas en píldoras, chips y servicios a 3 columnas); **Mis citas** (recuadro de fecha y pestañas segmentadas) y **Mis mascotas** (tarjetas tintadas); barra superior de la cuenta sin iconos y desde `lg` (el asistente de chat sube su punto de corte a `lg` también); **reserva de cita** centrada en una tarjeta; **Mis citas** con el recuadro «Antes de tu visita»; **superadmin** con tarjetas de resumen (registradas, activas, suspendidas) y acciones menos estridentes; arreglado un desborde horizontal en móvil de los chips del buscador. Pruebas: se actualizó `Dashboard.test.jsx` y hay 4 nuevas. **No se descargaron las fotos del Figma** (la portada usa un panel decorativo): hace falta permiso del usuario para bajarlas.
- **Plataforma general según el Figma (2026-12-12, sin commit):** el usuario aclaró que «index principal» es el nivel de la plataforma (antes de entrar en una clínica), «veterinarias y doctores» es la plantilla de UNA clínica y «admin y superad» el diseño de los paneles. Backend: 4 lecturas públicas nuevas (`GET /public/clinicas`, `/public/recomendaciones`, `/public/productos`, `/public/productos/:id`; spec OpenAPI, esquemas `ClinicaResumen`/`ProductoGeneral`/`RecomendacionGeneral`, `tests/integration/publico.general.test.js`, contratos y colección Postman: **100 operaciones en 74 rutas, 21 públicas, 633 requests**). Frontend: inicio con la foto de la portada (única imagen bajada del Figma: `frontend/src/assets/portada-veterinaria.jpg`, permiso del usuario; las demás fotos del diseño son marcadores de posición y no se usaron), `/clinicas`, `/consejos`, `/tienda`, `/tienda/:id`, resumen `/cuenta`, cabecera y pie de la plataforma, plantilla CLASICA nueva. La selección de lo mostrado es automática (lo más reciente); curarla desde el superadmin sería una mejora (el diseño del superadmin trae «Destacadas y populares»).
- **Sesión 5:** `GET /api/productos/:id` y `PUT /api/productos/:id` (código, OpenAPI, Postman y pruebas); documento, colección de 20 peticiones y scripts en `docs/informe/sesion05/`; capturas de Postman del usuario contra su base (persistencia tras reiniciar; Runner 39/0). Se mantuvo Prisma 6 (la guía usa 7). Informe técnico regenerado.

## 5. Qué falló y por qué

| Qué falló | Por qué | Cómo se resolvió |
|---|---|---|
| Un test de `AppRouter.test.jsx` fallaba 2 de cada 3 veces | Las páginas cargan con `React.lazy` y el `findBy*` espera 1 s por defecto; en frío no alcanzaba. No era un fallo del producto. | `configure({ asyncUtilTimeout: 5000 })` en `frontend/src/test/setup.js`. |
| Un test de `citas.estado` del backend dio `write UNKNOWN` (error de comunicación de Jest) | Se corrían backend y frontend a la vez y los workers se saturaron. Pasa solo (223 de 223). | Correr los tests **en serie**; quedó anotado en `CLAUDE.md`. |
| Un test de `auth.limite` falló una vez (en una corrida solo del backend, de 20 s) | Muy probablemente tiempo: ese archivo hace muchos inicios de sesión con bcrypt y corre junto a otras suites. **No se investigó a fondo.** Pasó solo (24 de 24) y en las corridas completas siguientes. | Sin cambios; si reaparece, repetirlo solo antes de sospechar del código. |
| Al añadir `GET /` fallaron 2 pruebas | Una prueba exigía 404 en `GET /`, y la de paridad Express↔OpenAPI contaba la nueva ruta. | La prueba usa ahora `POST /` y `GET /otra-cosa`; `rutasExpress.js` excluye la raíz. |
| El renombre rompió referencias al archivo de la Sesión 02 | El reemplazo global cambió `Sesion02_Propuesta_Diseno_VetSaaS.docx` (que conserva su nombre) en 3 `.md`. | Corregido; no queda ninguna referencia a archivos inexistentes. |
| La documentación decía que el CI de GitHub nunca se había ejecutado | Estaba desactualizada: al publicar, el workflow corrió y salió en verde. | Corregido en `CLAUDE.md`, READMEs, informe y figura de despliegue. |
| La librería del informe (`util.js`) no sirvió para las figuras de la Sesión 3 | Numera figuras desde 5 y no admite referencias hacia adelante. | `figura03()` y `fig()` propios en `docs/informe/sesion03/datos03.js`, con comprobación del orden. |
| Varios scripts salieron mal desde la terminal | Bash se comía comillas inversas y barras invertidas dentro de comandos con `node -e` y heredocs. Un `rm -rf ./*` fue bloqueado por seguridad (y no hacía falta). | Los scripts se escriben con la herramienta de archivos, no por la terminal. |
| No se pudieron ver las páginas del PDF con `pdftoppm` | No está instalado. | Se usó `pdftotext` y el visor de PDF de Chrome (`pdf-shot.js`, en la carpeta temporal de la sesión). |
| Cancelar o iniciar citas en la API simulada falla (`VALIDATION_ERROR`, `ROL_NO_PERMITIDO`) | **No se investigó.** No afecta a las capturas. | Pendiente, baja prioridad. |
| Postman no estaba instalado en el equipo | La guía pide pruebas con Postman. | La colección se verificó con Newman; después el usuario instaló Postman y tomó las capturas. |
| El CI falló al subir la Sesión 4 (`d9d10b5`, que no tocaba código) | `Marca.tema.test.jsx` comprobaba el color del tema apenas aparecía el formulario; ambos cargan por separado y en GitHub el color aún estaba vacío. Carrera del test, no de la aplicación. | Espera con `waitFor`. Suite local 2288/2288 y lint 0; confirmado en GitHub (`931baca`, en verde). |
| La guía de la Sesión 5 pedía `GET /:id` y `PUT` en productos | El recurso solo tenía listar, crear, modificar y eliminar. | Se añadieron, con paridad entre código, OpenAPI y Postman. |
| En la Sesión 5, «16 Eliminar un producto con pedidos» dio 404 `RUTA_NO_ENCONTRADA` | La variable `conPedidoId` estaba vacía: faltaba ejecutar antes las peticiones 13 a 15. | Se ejecutaron en orden y dio 409. |
| La primera captura de «06 Eliminar» salió 404 | La petición se envió dos veces: la primera ya había borrado el servicio. | Se repitió la cadena 02→06 y dio 204. |
| `docker rm -f vetsaas-pg-test` falló al principio | Docker Desktop estaba apagado; después el contenedor ya no existía. | Sin consecuencias. |

## 6. Siguiente paso

0. **Sesión 5:** revisar el Word antes de entregar.
0a. **Informe técnico:** abrir el Word, actualizar el índice (F9) y revisarlo.
0b. **Sesión 4:** revisar el Word antes de entregar. Opcional: repetir `p14.png` (en la 18 se ve un rombo rojo en «Test Results» y la barra del asistente de Postman) y `p05.png` (es de una primera ejecución, con otro identificador).
1. **Antes de cualquier commit:** `git status` y comprobar que no entra ningún `.env`. Commit y push solo si el usuario lo pide.
2. **Completar los créditos del `README.md`** (integrantes, universidad, curso, docente, fecha, licencia: hoy son marcadores `[[...]]`). El repositorio es **público**: decidir con el equipo qué nombres se publican. Las URL de despliegue (mismo README) también faltan. **El informe técnico está sin completar** (revisado el 2026-12-04): carátula e integrantes (nombres, códigos, roles, universidad, facultad, ciclo, docente, fecha), URL del repositorio, presentación y enlace de despliegue como `[[COMPLETAR]]`, y **13 recuadros de captura**. Los documentos de las Sesiones 3, 4 y 5 no tienen marcadores.
3. **Decidir si el repositorio pasa a privado** (GitHub → Settings → Danger Zone) y dar acceso a compañeros y docente.
4b. **Cifras desfasadas tras los 4 endpoints** (por la regla del proyecto se corrigen una sola vez al final): `docs/DESPLIEGUE.md` (líneas con 68 suites / 8469 tests y 628 requests), `docs/PLAN_*.md`, el informe técnico (`docs/informe/datos.js`: 96 operaciones, 70 rutas, 628 requests, 8469 tests, 2288 tests) y los Word de las Sesiones 4 y 5; regenerar el informe con `node generar-informe.js` una sola vez.
4c. **Panel del administrador (2026-12-12, sin commit):** `components/panel/ResumenPanel.jsx` (tarjetas de resumen del diseño «admin y superad») en Pedidos, Solicitudes, Solicitudes de adopción, Servicios, Productos y Adopciones, con cifras reales (contadores del menú o del propio listado; en las listas paginadas las cifras de «esta página» lo dicen). Faltan las tablas del diseño (hoy son listas de tarjetas con las mismas acciones) y las pantallas de Horarios, Recomendaciones y Equipo.
4a. **Seguir con el Figma:** ya hecho el tema global, el menú del personal, el Inicio del panel, la portada y la tienda. Falta aplicar el diseño a: las plantillas EDITORIAL y MOSAICO de la ficha (son plantillas de marca blanca distintas a propósito; heredan colores y esquinas), la tarjeta «Tu próxima cita» de «Mis citas», las tarjetas de resumen de «Mis mascotas» y de «Productos» (necesitan datos agregados que la API no da sin peticiones extra), detalle de producto (no existe la ruta), panel del veterinario (pestañas Resumen/Agenda/Seguimiento/Pacientes; `Seguimiento` y `Pacientes` no existen en el frontend), tablas del administrador (Productos con tarjetas de resumen, Pedidos, Horarios, Servicios…) y el superadmin («Veterinarias» con pestañas y tarjetas). Ojo: el diseño trae secciones sin módulo en la app (Eventos, Animales perdidos, Directorio público, Banners).
4. **Entregar el frontend al tercero:** que clone el repositorio, use `docs/capturas-frontend/` y mantenga en verde `npm run test:run`, `npm run lint` y `npm run build`. Al recibir su trabajo: correr los tests de ambos lados en serie, repetir las capturas (`docs/capturas-frontend/herramientas/`) y regenerar el informe una sola vez si cambian cifras o figuras.
5. **Pendientes de verificación, por orden de valor:** despliegue en Render y Neon (lo ejecuta el usuario; el agente no maneja credenciales), subida del logo desde el navegador.
6. **Al terminar cualquier tanda:** actualizar este archivo.
