# Clinipet · Frontend

Aplicación web (SPA) de **Clinipet**, una plataforma multi-clínica (SaaS) para reservar citas veterinarias, presenciales o por videollamada. Cada clínica tiene su propia **marca blanca** (colores, logo y nombre) y cada tipo de usuario ve solo lo que le corresponde.

Este paquete es el cliente de la API REST de [`../backend`](../backend/README.md). No contiene lógica de negocio crítica: las reglas (horarios, transiciones de estado, permisos) las decide siempre el servidor; el frontend las refleja y muestra sus errores de forma legible.

## Contenido

1. [Tecnologías](#tecnologías)
2. [Requisitos e instalación](#requisitos-e-instalación)
3. [Variables de entorno](#variables-de-entorno)
4. [Ejecutar contra la API real](#ejecutar-contra-la-api-real-puerto-3000)
5. [Ejecutar contra la API simulada](#ejecutar-contra-la-api-simulada-sin-base-de-datos)
6. [Usuarios de prueba](#usuarios-de-prueba)
7. [Mapa de rutas por rol](#mapa-de-rutas-por-rol)
   - [Equipo, historia clínica y contraseña](#equipo-historia-clínica-y-contraseña)
   - [Solicitudes, citas del personal, buscador y marca (mejoras v2)](#solicitudes-citas-del-personal-buscador-y-marca-mejoras-v2)
8. [Estructura de carpetas](#estructura-de-carpetas)
9. [Marca blanca](#marca-blanca)
10. [Iconos de servicio en el calendario](#iconos-de-servicio-en-el-calendario)
11. [Estados de la interfaz](#estados-de-la-interfaz)
12. [Errores y sesión](#errores-y-sesión)
13. [Pruebas](#pruebas)
14. [Scripts](#scripts)
15. [Build](#build)
16. [Límites del alcance](#límites-del-alcance)
17. [Videollamadas: ventana de 15 minutos](#videollamadas-ventana-de-15-minutos-para-las-demos)
18. [Asistente de chat (chatbot)](#asistente-de-chat-chatbot)
19. [Capturas sugeridas para la sustentación](#capturas-sugeridas-para-la-sustentación)

## Tecnologías

| Pieza | Uso |
|---|---|
| **React 18** + **Vite 5** | Interfaz y herramienta de desarrollo/compilación (`React.lazy` para dividir el código por página). |
| **React Router 6** | Enrutado, layouts anidados y guards por rol (`ProtectedRoute`, `SoloInvitados`). |
| **Tailwind CSS 3** | Estilos *mobile-first*; los colores de marca salen de variables CSS. |
| **Axios** | Cliente HTTP único (`src/services/api.js`) con interceptores de sesión y normalización de errores. |
| **FullCalendar 6** | Agenda de citas del personal (día en móvil, semana desde `md`). Solo viaja en el chunk de `Agenda`. |
| **lucide-react** | Iconos (los de servicio se resuelven por nombre desde un registro cerrado). |
| **Vitest** + **Testing Library** + **axios-mock-adapter** + **jsdom** | Pruebas unitarias, de componentes y de integración. |
| **ESLint 9** (plugins `react` y `react-hooks`) | Calidad de código, con `--max-warnings 0`. |

## Requisitos e instalación

- **Node.js 18 o superior** y npm.
- Para trabajar con datos reales: la API de [`../backend`](../backend/README.md) en marcha (PostgreSQL + seed). Para una demostración rápida basta la API simulada (ver más abajo).

```bash
cd frontend
npm install
```

## Variables de entorno

Vite solo expone al navegador las variables que empiezan por `VITE_`. Hay una sola:

| Variable | Descripción | Valor |
|---|---|---|
| `VITE_API_URL` | URL base de la API **incluyendo el prefijo `/api`**. | `http://localhost:3000/api` (real) · `http://localhost:3100/api` (simulada) |

Archivos:

- **`.env.example`**: plantilla con el valor para la API real. Cópiala a `.env` (`cp .env.example .env`; en Windows, `copy .env.example .env`). `.env` no se versiona.
- **`.env.fake`**: valor para la API simulada. Lo lee automáticamente `npm run dev:fake` (`vite --mode fake`); no hay que copiarlo.

Si `VITE_API_URL` no está definida, el cliente usa `http://localhost:3000/api`.

> **El puerto del frontend es fijo: `5173`** (`strictPort`). El backend admite por defecto ese origen en CORS (`CORS_ORIGIN=http://localhost:5173`); si el puerto está ocupado, Vite falla en lugar de cambiar a otro y romper CORS.

## Ejecutar contra la API real (puerto 3000)

1. En `backend/`: PostgreSQL configurado, `npx prisma migrate deploy` (aplica las migraciones; repítelo tras actualizar el código), `npm run prisma:seed` y `npm run dev` (la API queda en `http://localhost:3000/api`).
2. En `frontend/`, con un `.env` que contenga `VITE_API_URL=http://localhost:3000/api`:

```bash
npm run dev
```

3. Abre <http://localhost:5173>.

## Ejecutar contra la API simulada (sin base de datos)

El backend incluye un servidor de prueba con la API real sobre datos **en memoria** (mismos usuarios y clínicas que el seed). Escucha en el puerto **3100**, de modo que no choca con la API de desarrollo. Los datos se pierden al detenerlo.

```bash
# Terminal 1
cd backend
npm run postman:fake

# Terminal 2
cd frontend
npm run dev:fake
```

Abre <http://localhost:5173>. Es ideal para ensayar la sustentación o grabar capturas sin depender de PostgreSQL.

## Usuarios de prueba

Creados por `npm run prisma:seed` del backend (y disponibles en la API simulada). **Todos usan la contraseña `Demo1234`. Solo para desarrollo: no usar en un entorno real.**

| Rol | Correo | Clínica | Al iniciar sesión va a |
|---|---|---|---|
| `SUPER_ADMIN` | `superadmin@vetsaas.test` | (global) | `/superadmin/clinicas` |
| `ADMIN_CLINICA` | `admin.patitas@vetsaas.test` | Veterinaria Patitas Felices (Lima, `patitas-felices`) | `/panel/agenda` |
| `VETERINARIO` | `vet1.patitas@vetsaas.test`, `vet2.patitas@vetsaas.test` | Patitas Felices | `/panel/agenda` |
| `ADMIN_CLINICA` | `admin.wasi@vetsaas.test` | Clínica Veterinaria Wasi Mascotas (Cusco, `wasi-mascotas`) | `/panel/agenda` |
| `VETERINARIO` | `vet1.wasi@vetsaas.test`, `vet2.wasi@vetsaas.test` | Wasi Mascotas | `/panel/agenda` |
| `CLIENTE` | `cliente@vetsaas.test` | (global) · dueña de la mascota Firulais | `/cuenta/citas` |
| `EDITOR_CONTENIDO` | `editor@vetsaas.test` | (global) · banners y destacadas | `/superadmin/destacados` |

Los clientes nuevos se registran desde `/registro` (el backend solo permite crear clientes por esa vía).

## Mapa de rutas por rol

Definido en `src/router/AppRouter.jsx`. Todas las páginas se cargan de forma perezosa.

| Ruta | Quién puede entrar | Layout y tema | Página |
|---|---|---|---|
| `/` | Todos | Público (neutro) | Buscador de clínicas **por necesidad** («¿Qué necesita tu mascota?», con chips de etiquetas) y por cercanía |
| `/c/:slug` | Todos | Clínica (**marca de esa clínica**) | Ficha con catálogo de servicios, en una de las **3 plantillas** (`CLASICA`, `EDITORIAL`, `MOSAICO`) |
| `/c/:slug/tienda`, `/c/:slug/adopcion` y `/c/:slug/consejos` | Público (pedir y adoptar exigen `CLIENTE`) | Clínica | Pestañas **Tienda** (carrito por clínica), **Adopción** y **Consejos** (recomendaciones por especie, con filtros por tipo de animal y tema, paginación y el aviso «no reemplaza una consulta veterinaria»; sin autor) de la ficha, en las tres plantillas |
| `/c/:slug/reservar` | `CLIENTE` | Clínica | Asistente de reserva (envía una **solicitud**) |
| `/login`, `/registro` | Solo invitados (con sesión redirige a su inicio) | Autenticación (neutro) | Inicio de sesión y registro de clientes |
| `/cuenta/citas` | `CLIENTE` | Cliente (neutro) | Mis citas: «Solicitudes enviadas» (esperando confirmación, vista por la clínica, rechazada con motivo, sin respuesta), próximas e historial; con la cita completada, «Ver diagnóstico» |
| `/cuenta/pedidos` | `CLIENTE` | Cliente (neutro) | Mis pedidos: estado, motivo, detalle y cancelar uno pendiente |
| `/cuenta/adopciones` | `CLIENTE` | Cliente (neutro) | Mis solicitudes de adopción: estado, motivo del rechazo y cancelar una pendiente |
| `/cuenta/favoritos` | `CLIENTE` | Cliente (neutro) | Mis clínicas favoritas |
| `/cuenta/mascotas` | `CLIENTE` | Cliente | Mis mascotas (CRUD) con enlace «Historial» por mascota |
| `/cuenta/mascotas/:id/historial` | `CLIENTE` | Cliente | Historial clínico de una de sus mascotas (solo citas completadas) |
| `/cuenta/password` | `CLIENTE` | Cliente | Cambio de contraseña |
| `/panel` | `ADMIN_CLINICA`, `VETERINARIO` | Panel (**marca de su clínica**, desde `/clinicas/mia`) | Inicio |
| `/panel/agenda` | `ADMIN_CLINICA`, `VETERINARIO` | Panel | Agenda en **calendario compacto** (franjas de 28 px; sin solicitudes pendientes) que sombrea lo que queda fuera del horario del veterinario, y botón «Nueva cita» (si la hora queda fuera de horario, pide confirmar una ventana «Fuera de horario») |
| `/panel/horario` | `ADMIN_CLINICA` (elige veterinario), `VETERINARIO` (el suyo) | Panel | Horario de atención: semana tipo (hasta 2 bloques por día) y fechas especiales (día libre u horario distinto); guardar reemplaza todo; «Quitar todo el horario» deja al veterinario sin restricciones |
| `/panel/recomendaciones` | `ADMIN_CLINICA`, `VETERINARIO` | Panel | Recomendaciones por especie: filtros, interruptor visible/oculta, editar y eliminar (las de otro veterinario son de solo lectura salvo para el administrador) |
| `/panel/solicitudes` | `ADMIN_CLINICA`, `VETERINARIO` | Panel | **Bandeja de solicitudes** de reserva: aceptar, rechazar con motivo y estados «Nueva», «En conflicto» y «Vencida»; el enlace del menú lleva una insignia con las no leídas |
| `/panel/citas` | `ADMIN_CLINICA` | Panel | Lista de citas de la clínica con acciones de estado |
| `/panel/servicios` | `ADMIN_CLINICA` (edita), `VETERINARIO` (solo lectura) | Panel | Catálogo de servicios (con la etiqueta de especialidad de cada uno) |
| `/panel/equipo` | `ADMIN_CLINICA` | Panel | Equipo: alta, edición, desactivación y activación de veterinarios |
| `/panel/marca` | `ADMIN_CLINICA` | Panel | Edición de la marca con vista previa: nombre, colores, **logo subido**, **plantilla de ficha** y **especialidades** |
| `/panel/productos` | `ADMIN_CLINICA` (gestiona), `VETERINARIO` (solo consulta) | Panel | **Inventario de la tienda**: búsqueda, categoría, estado y bajo stock; crear, editar, activar, subir la imagen y eliminar (solo si nunca se pidió) |
| `/panel/pedidos` | `ADMIN_CLINICA` (gestiona), `VETERINARIO` (consulta) | Panel | **Bandeja de pedidos**: «Nuevo» y «Vencido», contacto del cliente, confirmar (descuenta el stock), rechazar, marcar listo o entregado, cancelar con motivo y «Cerrar sin respuesta» |
| `/panel/adopciones` | `ADMIN_CLINICA`, `VETERINARIO` | Panel | **Mascotas en adopción**: publicar, editar, cambiar entre disponible y en proceso, galería de hasta 4 fotos (subir, ordenar, portada, quitar) y eliminar |
| `/panel/solicitudes-adopcion` | `ADMIN_CLINICA`, `VETERINARIO` | Panel | **Bandeja de solicitudes de adopción**: «Nueva», «En conflicto» y «Vencida», aprobar (crea la mascota del adoptante) o rechazar con motivo |
| `/panel/password` | `ADMIN_CLINICA`, `VETERINARIO` | Panel | Cambio de contraseña |
| `/superadmin/clinicas` | `SUPER_ADMIN` | Administración (neutro) | Alta, suspensión y reactivación de clínicas |
| `/superadmin/ficha` | `SUPER_ADMIN` | Administración (neutro) | Ficha informativa de cada clínica |
| `/superadmin/destacados` | `SUPER_ADMIN`, `EDITOR_CONTENIDO` | Administración (neutro) | Clínicas destacadas a mano (con orden) y ranking de popularidad |
| `/superadmin/banners` | `SUPER_ADMIN`, `EDITOR_CONTENIDO` | Administración (neutro) | Banners del inicio |
| `/superadmin/usuarios` | `SUPER_ADMIN` | Administración (neutro) | Cuentas de la plataforma, invitaciones y permisos por rol |
| `/invitacion/:token` | Público | Neutro | Elegir contraseña y crear la cuenta invitada |
| `/403` | Todos | Público | Acceso no autorizado |
| `*` | Todos | Público | Página no encontrada |

**Guards.**
- `ProtectedRoute({ roles })`: mientras se verifica la sesión muestra un indicador de carga; sin sesión lleva a `/login?volver=<ruta>`; con un rol no permitido, a `/403` (sin cerrar la sesión).
- `SoloInvitados`: si ya hay sesión redirige a `?volver=` (solo rutas internas) o al inicio del rol (`utils/roles.js#rutaInicio`).
- `volverSeguro` rechaza redirecciones a otros dominios (`//evil.com`, `https://…`, barras invertidas).
- **El frontend solo oculta o redirige por comodidad; la seguridad real está en el backend**, que valida el JWT y el rol en cada petición. El rol sale siempre de `GET /auth/me`, nunca de lo guardado en el navegador.

### Equipo, historia clínica y contraseña

**Equipo** (`/panel/equipo`, solo `ADMIN_CLINICA`; el veterinario que lo abra va a `/403`). Lista los veterinarios de la clínica (activos e inactivos, por nombre; tabla desde `md`, tarjetas en móvil) con su estado.
- *Nuevo veterinario* y *Editar* abren un formulario en un modal. Al crear, la contraseña inicial es obligatoria (8–72 caracteres; la elige el administrador y el veterinario puede cambiarla luego); al editar es opcional («Déjalo vacío para no cambiarla») y no se envía si está vacía. El rol y la clínica los fija siempre el servidor. Un correo repetido (409 `EMAIL_DUPLICADO`) se muestra bajo el campo del correo.
- *Desactivar* es una baja lógica con confirmación: el veterinario pierde el acceso y deja de aparecer al reservar; *Activar* la revierte. Si tiene citas pendientes, confirmadas o en curso, el servidor responde 409 `VETERINARIO_CON_CITAS_PENDIENTES` y la pantalla explica cuántas son. No existe borrado.

**Historia clínica** (un registro de diagnóstico, receta y observaciones por cita). Vive en el detalle de la cita y en el historial de la mascota.
- *Personal* (`CitaDetalle`, desde la agenda y la lista de citas): la sección «Historia clínica» aparece solo con la cita **en curso o completada**. El **veterinario asignado** puede *Registrar historia* y *Editar historia* (el servidor permite editar durante 72 h desde que se registró; después queda de solo lectura). El **administrador** la ve siempre en solo lectura. Ambos pueden abrir «Consultas anteriores» (el historial clínico de esa mascota en la clínica).
- *Cliente*: en «Mis citas», las citas **completadas** muestran «Ver diagnóstico», que abre un modal de solo lectura (si el veterinario aún no la registró dice «El veterinario aún no registró el diagnóstico»). En «Mis mascotas», el enlace «Historial» abre `/cuenta/mascotas/:id/historial` con todos los diagnósticos de esa mascota, del más reciente al más antiguo.
- No hay endpoint que diga si una cita tiene historia: el frontend la pide y trata el 404 `HISTORIA_NO_ENCONTRADA` como «sin historia». Las historias nunca llegan al super admin ni a otra clínica; al cliente solo con la cita completada.

**Contraseña** (`/panel/password` para el personal, `/cuenta/password` para el cliente). Pide la contraseña actual, la nueva (8–72 caracteres, distinta de la actual) y su confirmación (solo se valida en el navegador); una casilla muestra u oculta los tres campos. Los errores del servidor se muestran bajo el campo (`passwordActual`, `passwordNueva`) y el éxito avisa con «Contraseña actualizada» y vacía el formulario. Una contraseña actual incorrecta es un **400** (no un 401) a propósito: el cliente HTTP cierra la sesión ante cualquier 401. Enlaces: «Contraseña» (icono `KeyRound`) al final del menú del panel; en la cuenta del cliente, en la barra superior desde `md` y, en móvil, como enlace de la cabecera (la barra inferior se queda en sus 4 elementos para que quepan a 375 px). El super admin no tiene este enlace (ver límites).

### Solicitudes, citas del personal, buscador y marca (mejoras v2)

Detalle de diseño en [`docs/PLAN_MEJORAS.md`](../docs/PLAN_MEJORAS.md). Lo que el frontend añade sobre la API de las mejoras v2:

**Solicitudes de reserva.** El cliente que reserva envía una **solicitud** («Enviar solicitud»; el aviso dice «La clínica confirmará tu cita» y que no ocupa el horario). En «Mis citas» la ve en «Solicitudes enviadas» con su estado (*Esperando confirmación*, *Vista por la clínica*, *Sin respuesta* si venció, o *Rechazada* con el motivo y un enlace para volver a reservar); las citas que programó la clínica llevan la insignia «Programada por la clínica». El personal las gestiona en `/panel/solicitudes`: `SolicitudesProvider` (en `StaffLayout`) **consulta `GET /citas/solicitudes/resumen` cada 60 s**, se pausa mientras la pestaña está oculta y se refresca al volver el foco; la insignia del enlace «Solicitudes» y una región `aria-live="polite"` anuncian las nuevas. Abrir una solicitud la marca como leída (solo el veterinario asignado); **aceptar** (con confirmación y resumen) revalida el horario en el servidor: si responde 409 la pantalla avisa y recarga; **rechazar** exige un motivo de 5 a 500 caracteres (`RechazoDialog`).

**Nueva cita del personal.** En la agenda, «Nueva cita» (`NuevaCitaStaff`) guía por: paciente (lista de la clínica o búsqueda por correo **exacto**; los correos se muestran enmascarados) → mascota → servicio → veterinario (fijo si quien programa es el veterinario) → fecha y hora → modalidad y motivo → resumen con confirmación. La cita nace confirmada.

**Buscador por necesidad.** `/` ofrece la barra «¿Qué necesita tu mascota?» (`role="search"`) y chips de `GET /public/etiquetas`; «Entendimos: …» muestra las necesidades interpretadas, quitables una a una; cada tarjeta lleva las insignias «Se especializa en X» y «Ofrece el servicio X», y hay un estado vacío con sugerencias. Es una sugerencia de especialidad, no un diagnóstico (la pantalla lo dice). Con solo la ubicación se usa la búsqueda de cercanas.

**Marca: logo, plantillas y especialidades.** `LogoUploader` sube un PNG, JPG o WebP de hasta 1 MiB (la validación previa es solo comodidad: la decisión es del servidor), con vista previa, progreso y confirmación al reemplazar o quitar; `logoDeClinica(clinica)` (en `utils/tema.js`) elige entre el logo subido (`logoArchivoUrl`, ruta relativa a la API a la que se antepone `VITE_API_URL`) y el `logoUrl` externo. `SelectorPlantilla` elige entre **Consultorio** (`CLASICA`, por defecto), **Cercana** (`EDITORIAL`) y **Panel** (`MOSAICO`); la ficha pública carga la plantilla de la clínica con `React.lazy` (`components/ficha/`). `SelectorEspecialidades` elige hasta 5 especialidades.

**Confirmaciones.** Las acciones con datos personales o difíciles de deshacer piden confirmación con `useConfirmacion` (un `ConfirmDialog` con resumen de los datos en una lista `<dl>`, `role="alertdialog"` en las confirmaciones destructivas y contraseñas nunca mostradas): registro, formularios de mascota, veterinario, clínica, historia y contraseña, aceptar y rechazar solicitudes, crear una cita del personal, subir o quitar el logo y buscar un paciente por correo. No confirman, para evitar la fatiga de diálogos: cambiar el estado de un servicio y confirmar, iniciar o completar una cita.

### Tienda, adopción y favoritos

- **Ficha pública:** la ficha de cada clínica tiene cuatro pestañas, *Información*, *Tienda*, *Adopción* y *Consejos* (`/c/:slug`, `/c/:slug/tienda`, `/c/:slug/adopcion`, `/c/:slug/consejos`), en las tres plantillas (a 375 px los iconos se ocultan para que quepan las cuatro). Además hay un catálogo global en `/adopcion` y el detalle en `/adopcion/:id` (galería, ficha de datos y «Quiero adoptar»).
- **Carrito:** `CarritoProvider` guarda el carrito **por clínica** en el navegador (`sessionStorage`: sobrevive a recargar la pestaña, no a cerrarla; con tope de líneas y de unidades); el total que se muestra es una estimación y el real lo calcula el servidor al crear el pedido. Pedir exige iniciar sesión como cliente y confirmar el pedido; el pago se hace en la clínica.
- **Contadores del menú:** `PedidosProvider` y `SolicitudesAdopcionProvider` consultan el resumen cada 60 s (en pausa con la pestaña oculta) y muestran la insignia roja en «Pedidos» y «Solicitudes de adopción».
- **Vencidos:** el personal ve la marca «Vencido» o «Vencida» (pedido de más de 7 días, solicitud de adopción de más de 30) y el botón «Cerrar sin respuesta», que equivale a rechazar con el motivo «Sin respuesta de la clínica».
- **Favoritos:** el corazón de las tarjetas del buscador y de la ficha usa `FavoritosProvider`; solo el cliente lo ve.
- **Imágenes:** `utils/imagenes.js` valida el archivo antes de subirlo (solo comodidad: el servidor decide por el contenido) y las pantallas de productos y de adopción reutilizan el patrón del logo.

## Estructura de carpetas

```
frontend/
├── index.html · vite.config.js · tailwind.config.js · eslint.config.js · postcss.config.js
├── .env.example · .env.fake
└── src/
    ├── main.jsx · App.jsx · index.css       # arranque y proveedores (Router > Toast > Auth > AppRouter)
    ├── router/        # AppRouter, ProtectedRoute, SoloInvitados
    ├── context/       # AuthContext (sesión), TenantProvider (marca), ToastProvider (avisos), SolicitudesProvider (sondeo del contador),
    │                  # CarritoProvider, PedidosProvider, SolicitudesAdopcionProvider y FavoritosProvider
    ├── services/      # api.js (axios) + authService, clinicaService, servicioService, mascotaService, citaService,
    │                  # pacienteService, veterinarioService, historiaService, chatService, productoService,
    │                  # pedidoService, adopcionService, solicitudAdopcionService, favoritoService
    ├── hooks/         # useFetch, useMutation, useCitas, useBuscadorClinicas, useConfirmacion, useGeolocalizacion,
    │                  # useMediaQuery, useTrampaFoco, useChat
    ├── utils/         # roles, jwt, tema (incluye logoDeClinica), plantillas, fecha, formato, ciudades, citaEvento,
    │                  # accionesCita, enmascarar, historia, chat, carrito, pedidos, adopcion, imagenes
    ├── icons/         # iconRegistry.js (nombre de icono -> componente de lucide)
    ├── layouts/       # Public, Auth, Clinica, Cliente, Staff, SuperAdmin
    ├── components/
    │   ├── ui/        # Button, Field, Input, Select, Textarea, Modal, ConfirmDialog, Badge, Card, Alert,
    │   │              # PageHeader, Skeleton, Spinner, EmptyState, ErrorState, Toast, EstadoCitaBadge
    │   ├── chat/      # ChatWidget (botón flotante + panel) y ChatMensaje (burbujas)
    │   ├── buscador/ · citas/ · cliente/ · clinicas/ · equipo/ · ficha/ · historia/ · marca/ · mascotas/ · perfil/
    │   │   · reserva/ · servicios/ · solicitudes/ · tienda/ · adopcion/ · favoritos/
    │   └── BrandHeader, TenantGate, ServicioIcon, CitaCalendar, CitaEvent, MarcaClinipet
    ├── pages/
    │   ├── publico/ · auth/ · cliente/ · staff/ · comun/ · superadmin/ · errores/
    └── test/
        ├── setup.js · utils.jsx          # configuración de Vitest y `renderConProviders`
        ├── socketFalso.js                # Socket.io falso para probar useChat y ChatWidget
        └── integracion/                  # app completa: guards por rol y sesión de punta a punta (montarApp.jsx)
```

Las pruebas unitarias y de componentes viven junto a su archivo (`*.test.js` / `*.test.jsx`).

## Marca blanca

Cada clínica define `colorPrimario`, `colorSecundario` (`#RRGGBB`), un logo (subido como archivo, `logoArchivoUrl`, o una URL externa, `logoUrl`), una `plantilla` de ficha y su `nombre`. La interfaz se re-tematiza en tiempo de ejecución, sin recompilar:

1. **Variables CSS.** `tailwind.config.js` define `primary` y `secondary` como `rgb(var(--color-primary) / <alpha-value>)`, etc. Así las clases `bg-primary`, `text-primary`, `ring-primary/40`… cambian de color con solo cambiar la variable.
2. **`TenantProvider`** resuelve de qué clínica se trata y llama a `aplicarTema(clinica)` (`utils/tema.js`), que escribe en `<html>` las variables `--color-primary`, `--color-on-primary`, `--color-secondary` y `--color-on-secondary` (en formato `"r g b"`), el título del documento y el favicon (con `logoDeClinica`: el logo subido o, si no hay, el `logoUrl` externo, y solo si es `http(s)`). Al desmontarse restaura el tema anterior.
3. **Contraste automático.** `--color-on-*` se calcula con la luminancia relativa WCAG (`colorContraste`): texto blanco u oscuro, el que se lea mejor sobre el color de la clínica.
4. **Qué clínica se aplica**, según quién navega:
   - Visitante o cliente en `/c/:slug`: `GET /public/clinicas/:slug` (la marca sale **del slug de la URL**; un cliente puede reservar en varias clínicas y cada una se ve con su marca).
   - Personal en `/panel/*`: `GET /clinicas/mia` (la clínica sale del JWT; nunca se envía un id).
   - Buscador, login, `/cuenta/*` y `/superadmin/*`: **tema neutro** (valores por defecto de `index.css`), sin petición.
5. **Edición.** En `/panel/marca` el admin ve una vista previa en vivo que fija sus propias variables en un contenedor, sin tocar el documento hasta guardar; al guardar, `actualizarClinica(resp)` re-tematiza el panel al instante.
6. **Slugs.** La dirección pública de una clínica es `/c/<slug>` (3–80 caracteres: minúsculas, números y guiones). El super admin puede indicarlo al crear la clínica o dejar que se genere desde el nombre; `cercanas`, `mia`, `admin`, `api`, `public` y `docs` están reservados.

## Iconos de servicio en el calendario

Cada servicio guarda un `nombreIcono` (texto) elegido de una **lista blanca** de 22 nombres que comparten backend (`backend/src/constants/iconos.js`) y frontend (`src/icons/iconRegistry.js`).

- `citaAEvento` (`utils/citaEvento.js`) convierte cada cita en un evento de FullCalendar y copia `servicio.nombreIcono` a `extendedProps.nombreIcono`.
- `CitaEvent` (contenido del evento) pinta `<ServicioIcon nombre={nombreIcono} />`, que consulta el registro (`getIcon`). Si el nombre no existe (p. ej. el backend añadió un icono nuevo), muestra **`PawPrint`**, así que la interfaz nunca se rompe.
- Las citas **virtuales** muestran además un icono `Video` fijo. El color de cada evento depende del **estado** (pendiente, confirmada con el color de la clínica, en curso, completada, cancelada tachada, no asistió).
- Por seguridad y para aprovechar el *tree-shaking* no se usa `import * as` de lucide: solo se empaquetan los 22 iconos del registro. El selector de iconos del formulario de servicios llama a `GET /servicios/iconos` y usa el registro local como respaldo.

## Estados de la interfaz

Cada pantalla que consulta la API resuelve cuatro estados, siempre en este orden:

| Estado | Qué se muestra |
|---|---|
| **Error** | `ErrorState` con el mensaje de la API y botón **Reintentar**. |
| **Cargando** (sin datos aún) | `Skeleton` o `Spinner` (con texto para lectores de pantalla). |
| **Vacío** | `EmptyState` con una acción útil (p. ej. «Crear la primera clínica», ampliar el radio de búsqueda). |
| **Éxito** | El contenido. Tras cada mutación se avisa con un *toast* y se actualiza la lista. |

Los formularios validan en el cliente con los mismos límites que el backend y muestran los errores bajo cada campo (`aria-invalid` + `aria-describedby`); los errores por campo que devuelve el servidor (400, y 409/422 con código conocido) se asignan al input correspondiente, y lo demás va a una alerta del formulario. Accesibilidad: enlace «Saltar al contenido», un único `<h1>` por página (que fija el título del documento), objetivos táctiles de al menos 44 px, foco visible y modales con trampa de foco y cierre con Esc.

## Errores y sesión

- **Cliente HTTP** (`services/api.js`): adjunta `Authorization: Bearer <token>` y normaliza cualquier error de axios a `{ mensaje, codigo, detalles, status }` (`extraerError`), distinguiendo error de la API, falta de red, tiempo agotado y cancelación. Los `details` de validación se convierten en `{ campo: mensaje }` (`detallesPorCampo`).
- **Hooks**: `useFetch` (carga con cancelación) y `useMutation` (envíos que **nunca lanzan**: devuelven `{ ok, data, error }`, y `erroresCampo` solo con `VALIDATION_ERROR`).
- **Sesión** (`context/AuthContext.jsx`): el token vive en `localStorage` (con respaldo en memoria si el navegador lo bloquea); el usuario guardado es solo una caché para pintar.
  - **Arranque:** si el token ya expiró (se lee su `exp` sin verificar la firma) se limpia la sesión y el login avisa «Tu sesión expiró»; si no, `GET /auth/me` confirma usuario y rol. Sin conexión se conserva la sesión con la caché.
  - **401 durante el uso** (salvo en `/auth/login` y `/auth/register`): se cierra la sesión y se lleva a `/login?volver=<ruta actual>` con un aviso.
  - **403 `CLINICA_SUSPENDIDA`:** se cierra la sesión con el mensaje «Tu clínica está suspendida. Contacta al administrador de la plataforma.».
  - **Expiración automática** del token a su `exp` (8 h) y **logout** manual (deja `/login` limpio).
- **Páginas de error:** `/403` ofrece «Ir a mi inicio» y «Cerrar sesión»; `*` (404) ofrece «Ir al buscador».

## Pruebas

```bash
npm run test:run     # toda la suite una vez (Vitest + jsdom)
npm test             # modo vigilancia
npm run coverage     # informe de cobertura (@vitest/coverage-v8)
npm run lint         # ESLint con --max-warnings 0
```

- La capa de servicios se simula con `vi.mock('../services/xService')` en las pruebas de componentes; la red (`axios-mock-adapter`) solo se simula en `api.test.js`, `AuthContext.test.jsx` y las pruebas de integración.
- `src/test/utils.jsx#renderConProviders(ui, { ruta, usuario, auth })` monta `MemoryRouter`, `ToastProvider` y un `AuthContext` simulado; `usuarioDePrueba(rol)` crea usuarios con la forma de `GET /auth/me`.
- **Pruebas de integración** (`src/test/integracion/`): montan la aplicación completa (`AppRouter` + `AuthProvider` reales + servicios reales con la red simulada) y sustituyen solo las páginas que no son objeto de la prueba.
  - `guards-por-rol.test.jsx`: matriz rol × ruta (los 4 roles: permitido o `/403`, incluidas `/panel/equipo`, `/panel/password`, `/cuenta/password` y el historial de la mascota), sin sesión (`/login?volver=`), rutas públicas, `SoloInvitados`, rol tomado del servidor y no de la caché, token expirado.
  - `cambio-password.test.jsx`: el cambio de contraseña con la app completa (cliente, veterinario y administrador): un 400 por contraseña actual incorrecta se queda en el formulario **sin cerrar la sesión**; el éxito envía el `Bearer` y solo las dos contraseñas; un 401 sí cierra la sesión.
  - `sesion.test.jsx`: arranque con token válido, expirado, 401 y `CLINICA_SUSPENDIDA`; 401 y 403 durante el uso; login (por rol, con `?volver=`, credenciales inválidas), registro, cierre de sesión y el panel del super admin dentro de la app.
- Las pruebas son deterministas: la zona horaria se fija en `America/Lima` (`vite.config.js`), no hay red real ni espera de tiempo real.
- Objetivo de cobertura: **80 %** de líneas en `services`, `hooks`, `utils`, `context` y `router`, y 60 % global.
- **Estado verificado el 2026-12-12:** 160 archivos y 2453 tests en verde, `npm run lint` con 0 avisos y `npm run build` sin errores. Cada pantalla y componente nuevo (bandeja de solicitudes, `SolicitudesProvider` con temporizadores falsos, `NuevaCitaStaff`, `useConfirmacion`, `LogoUploader`, `SelectorPlantilla`, las 3 plantillas, el buscador, `tema.js` y `accionesCita.js`) tiene su prueba junto al archivo.
- **No cubierto por las pruebas automáticas:** el navegador real (la selección de un archivo en `LogoUploader`, la maquetación a 375 px de todas las pantallas y el flujo de reserva de punta a punta). En el navegador (26-11-2026, contra el stack de Docker y en `npm run dev`) se probaron además la tienda, los pedidos del cliente y del administrador (confirmar y bandeja), los favoritos, la adopción pública y la subida de imágenes de productos y de mascotas. Antes solo se revisaron a mano el buscador, la bandeja de solicitudes (aceptar), el paso 1 de «Nueva cita», las 3 plantillas y la bandeja a 375 px.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo (Vite) en el puerto 5173, con `.env` (API real). |
| `npm run dev:fake` | Igual, pero con `.env.fake` (API simulada en el 3100). |
| `npm run build` | Compilación de producción en `dist/`. |
| `npm run preview` | Sirve `dist/` en el puerto 4173 para revisar la compilación. |
| `npm test` | Vitest en modo vigilancia. |
| `npm run test:run` | Vitest una sola vez. |
| `npm run coverage` | Vitest con informe de cobertura. |
| `npm run lint` | ESLint sobre todo el proyecto, sin avisos permitidos. |

## Build

```bash
npm run build      # genera dist/
npm run preview    # http://localhost:4173
```

Cada página es un *chunk* aparte (`React.lazy`) y `manualChunks` separa `fullcalendar` (solo lo descarga la agenda) y `vendor` (React, React Router y Axios). Para desplegar, sirve `dist/` como sitio estático con *fallback* a `index.html` (SPA) y define `VITE_API_URL` **al compilar** (Vite lo incrusta): `VITE_API_URL=https://tu-api/api npm run build`. En la API, `CORS_ORIGIN` debe incluir el origen donde se sirva el frontend. Con Docker Compose (`frontend/Dockerfile`) se compila con `VITE_API_URL=/api` y nginx (`frontend/nginx.conf`) sirve la SPA y reenvía `/api/` y `/socket.io/` a la API (mismo origen, sin CORS); la imagen compila en Debian (en Alpine falla Rollup). Ver [`docs/DESPLIEGUE.md`](../docs/DESPLIEGUE.md).

## Límites del alcance

Se construyó solo lo que tiene endpoint en el backend. Queda **fuera**, a propósito:

| No construido | Motivo |
|---|---|
| Chat con una persona | No existe: el asistente de chat es **automático** (reglas por palabras clave, sin IA generativa), responde solo preguntas frecuentes y no guarda el historial (vive en la memoria de la pestaña). Ver [Asistente de chat](#asistente-de-chat-chatbot). |
| Horarios y disponibilidad de los veterinarios | El backend solo gestiona su cuenta (alta, edición, baja lógica); no hay horarios. Tampoco existe el borrado de veterinarios: un inactivo sigue apareciendo en sus citas históricas. |
| Cambio de contraseña del super admin | `PATCH /auth/password` admite a cualquier rol, pero el panel del super admin no ofrece la pantalla (no hay enlace ni ruta `/superadmin/password`). |
| Recuperar la contraseña por correo, forzar el cambio de la inicial | Sin endpoints. La contraseña inicial de un veterinario la elige el administrador y no se obliga a cambiarla. Los JWT ya emitidos siguen vigentes tras cambiar la contraseña hasta que expiran (desactivar a alguien sí corta su acceso al instante). |
| Adjuntos e imágenes en la historia clínica, versionado, firma | Sin endpoints: la historia es texto (diagnóstico, receta y observaciones) con ventana de edición de 72 h. |
| Indicar en los listados si una cita ya tiene historia | El backend no lo devuelve; el detalle la pide al abrirse. |
| Notificaciones push o por correo de las solicitudes | Sin endpoints: la bandeja se actualiza por sondeo (cada 60 s) y no hay aviso con la pestaña cerrada. Tampoco hay expiración automática de solicitudes vencidas (el personal las rechaza). |
| Subir el logo al crear la clínica (super admin) | El logo lo sube después el administrador de cada clínica desde `/panel/marca`. |
| Paginación de clínicas | `GET /clinicas` y la búsqueda de cercanas devuelven la lista completa (con `meta.total`); no hay `page`/`limit`. |
| Huecos libres del día | No hay endpoint de disponibilidad: el asistente propone horas fijas (cada 30 min, 07:00–20:30) y el servidor responde 409 `HORARIO_NO_DISPONIBLE` si está ocupada. |
| Edición de clínica por el super admin | Solo se crean, listan, suspenden y reactivan; la marca la edita cada admin de clínica. |

No hay datos inventados en pantalla: las únicas constantes locales son los iconos, la paleta de estados de cita y la lista de ciudades para ubicación manual.

## Videollamadas: ventana de 15 minutos para las demos

Las citas virtuales se confirman primero; el veterinario asignado inicia la sala con `POST /citas/:id/iniciar-virtual`, que pasa la cita a `EN_CURSO` y devuelve `linkReunion`. El backend solo lo permite **desde 15 minutos antes de la hora de la cita hasta que termina**; fuera de esa ventana responde 422 `FUERA_DE_VENTANA` (la interfaz lo muestra con un mensaje legible). A la vez, una cita solo se puede reservar con **más de 15 minutos de antelación**.

Para una demostración en vivo: reserva la cita virtual con 20 a 30 minutos de margen, confírmala con el veterinario y espera a que falten menos de 15 minutos para pulsar «Iniciar videoconsulta». Mientras tanto se puede enseñar el error 422 (iniciarla demasiado pronto), y al cliente solo le aparece «Unirse a la videoconsulta» cuando la cita está `EN_CURSO` y trae enlace.

## Asistente de chat (chatbot)

Botón flotante «Asistente» (abajo a la derecha) que abre un panel de chat con el asistente de preguntas frecuentes de Clinipet. Está disponible **solo con sesión iniciada** y se monta en tres layouts: la cuenta del cliente (`ClienteLayout`), el panel del personal (`StaffLayout`) y la página de una clínica (`ClinicaLayout`, que le pasa el `slug` de la URL para que el asistente responda sobre esa clínica: servicios, ubicación, veterinarios). No aparece en el panel del super admin, ni en login/registro, ni en las páginas públicas. El plan completo y el protocolo están en [`docs/PLAN_CHATBOT.md`](../docs/PLAN_CHATBOT.md).

**Qué hace.** Responde con reglas (sin IA generativa): reservar y cancelar citas, teleconsulta, historia clínica, cambio de contraseña, buscar clínicas, servicios y precios, ubicación, veterinarios, mis mascotas y mi próxima cita. Ante una consulta médica (síntomas, medicamentos...) **nunca diagnostica**: muestra un descargo fijo y ofrece reservar una cita. Cada respuesta puede traer **sugerencias** (botones que envían la pregunta) y **acciones** (enlaces a pantallas de la propia app, p. ej. «Reservar cita»). Un pie permanente recuerda: «Asistente automático: no sustituye una consulta veterinaria».

**Cómo se conecta.**

- **Socket.io** (`useChat`, namespace `/chat`): la URL es el *origen* de `VITE_API_URL` sin `/api` más `/chat` (p. ej. `http://localhost:3000/chat`). El JWT viaja en `auth.token` (nunca en la URL). La **conexión es perezosa**: no se abre ningún socket hasta la primera vez que se abre el panel, y desde entonces se mantiene aunque se cierre. Al conectar el servidor emite `chat:bienvenida`; cada mensaje es `chat:mensaje` con *ack* (la respuesta viaja solo en el ack) y `chat:escribiendo` alimenta el indicador «El asistente está escribiendo…».
- **Respaldo REST**: si el socket no es viable (reconexión agotada tras 5 intentos, 3 errores de conexión seguidos o demasiadas pestañas abiertas), el chat pasa a `GET /chatbot/bienvenida` y `POST /chatbot/mensajes` con la misma interfaz y las mismas respuestas.
- Si la sesión caduca o la clínica se suspende, el servidor lo comunica por el socket y la app cierra la sesión con el aviso habitual.

**Estados visibles** (insignia en la cabecera del panel, con texto además de color):

| Insignia | Significado |
|---|---|
| Conectando… | Abriendo el socket. |
| Conectado | Tiempo real activo. |
| Reconectando… | Se perdió la conexión; reintenta con espera creciente (1 s a 10 s, con aleatoriedad). |
| Modo de respaldo | Los mensajes viajan por REST; el chat sigue funcionando. Hay botón **Reconectar**. |
| Sin conexión | El servidor cerró la conexión (o no hay sesión). Botón **Reconectar**. |

Un mensaje que no recibe respuesta en 8 s, o que falla por un error temporal, genera un aviso con el botón **Reintentar** (reenvía el mismo mensaje).

**Límites.** 500 caracteres por mensaje (contador `n/500` bajo el campo), un solo mensaje en vuelo a la vez, 100 mensajes como máximo en pantalla, 20 mensajes por minuto por usuario en el servidor (compartidos entre socket y REST: al superarlos, aviso con los segundos de espera) y 5 pestañas con el chat abierto por usuario. **Enter** envía y **Shift+Enter** inserta un salto de línea. El historial se pierde al recargar la página.

**Seguridad del renderizado.** Todo el texto (del bot o del usuario) se pinta como **texto plano** en un `<p className="whitespace-pre-line break-words">`: no se usa `dangerouslySetInnerHTML` y un `<b>x</b>` o un `<script>` se ven literalmente. Las acciones solo se convierten en `<Link>` si la ruta es interna (`esRutaInterna`: empieza por una sola `/` y solo contiene letras, números, `/`, `_` y `-`); una URL externa, `//host` o `javascript:` se descarta sin mostrar nada. En móvil, pulsar una acción cierra el panel para ver la pantalla de destino.

**Accesibilidad y marca blanca.** El botón tiene `aria-expanded`/`aria-controls` y nombre «Abrir asistente»/«Cerrar asistente»; el panel es un `role="dialog"` con título, ocupa toda la pantalla en móvil y es una tarjeta de 24 rem (`sm:w-96`) desde `sm`; al abrir el foco va al campo de texto, **Esc** cierra y devuelve el foco al botón; la lista de mensajes es `role="log"` con `aria-live="polite"`; los controles táctiles miden al menos 44 px. Los colores son `bg-primary`/`text-primary-foreground`/`ring-primary`: heredan la marca de la clínica. El botón flotante queda por encima de la barra inferior del cliente (`bottom-20`) y debajo del menú deslizante del personal (`z-40` frente a `z-50`). El widget se carga con `React.lazy` en un chunk aparte (incluye `socket.io-client`), así que no engorda la carga inicial.

**Cómo probarlo con la API simulada.**

```bash
# Terminal 1 (API simulada con el chat, puerto 3100)
cd backend && npm run postman:fake
# Terminal 2
cd frontend && npm run dev:fake
```

Abre <http://localhost:5173/c/patitas-felices>, inicia sesión (usuarios en [Usuarios de prueba](#usuarios-de-prueba)) y pulsa el botón del asistente. Prueba: «¿Qué servicios ofrecen?», «mis mascotas», «mi perro vomita» (descargo médico), «xyzzy» (no entendido). Para ver el respaldo y la reconexión, detén el servidor del terminal 1 (pasa a «Reconectando…» y luego a «Modo de respaldo») y vuelve a arrancarlo (**Reconectar**). Para el límite, envía 21 mensajes en un minuto. Sin backend, las pruebas usan un socket falso (`src/test/socketFalso.js`) y `axios-mock-adapter`: `npx vitest run src/components/chat src/hooks/useChat.test.jsx`.

## Capturas de todas las pantallas

`docs/capturas-frontend/` (en la raíz del repositorio) contiene capturas de **todas** las pantallas, en escritorio (1440 px) y móvil (390 px), por rol: visitante, cliente, administrador, veterinario y super administrador. Su `LEEME.md` relaciona cada captura con su ruta y con el archivo que la dibuja, y explica cómo repetirlas con las herramientas de `docs/capturas-frontend/herramientas/` (API simulada con datos de ejemplo y Chrome en modo headless). Están pensadas para quien rediseñe la interfaz: si se cambian textos o etiquetas, hay que actualizar también las pruebas (Vitest).

## Capturas sugeridas para la sustentación

1. **Buscador en móvil (375 px)**: «Usar mi ubicación», filtros de radio y de servicio, y tarjetas de resultados.
2. **Dos fichas con marcas distintas** (`/c/patitas-felices` y `/c/wasi-mascotas`): mismos componentes, distinto color, logo y nombre.
3. **Asistente de reserva**: barra «Paso n de 6» con la selección acumulada.
4. **Error 409 en la interfaz**: reservar dos veces el mismo horario y mostrar «Ese horario ya está ocupado».
5. **Agenda del veterinario**: eventos con icono de servicio, icono de videollamada y color por estado; hoja de detalle con acciones.
6. **Formulario con errores por campo**: p. ej. el alta de mascota o de servicio con `aria-invalid` y mensajes bajo cada input.
7. **Re-tematizado en vivo**: cambiar el color en `/panel/marca` y ver el panel con la nueva marca.
8. **Página 403**: un admin abriendo `/superadmin/clinicas`.
9. **Aviso de clínica suspendida**: el login tras suspender una clínica y entrar como su admin.
10. **Panel del super admin**: tabla de clínicas (y tarjetas en móvil), filtro por estado, alta de clínica con su administrador inicial y diálogo de confirmación al suspender.
11. **Equipo**: tabla de veterinarios con insignias Activo/Inactivo (y tarjetas en móvil), el formulario de alta con la contraseña inicial y el aviso de «tiene citas pendientes» al intentar desactivar.
12. **Historia clínica en el detalle de la cita**: el veterinario registrando el diagnóstico con una cita en curso, y el administrador viéndola en solo lectura.
13. **«Consultas anteriores»** desplegado en el detalle de la cita (historial de la mascota).
14. **Cliente**: «Ver diagnóstico» en una cita completada de «Mis citas» y la página de historial de Firulais.
15. **Cambio de contraseña** a 375 px, con el error «La contraseña actual no es correcta» bajo el campo, y el enlace «Contraseña» en la cabecera móvil de la cuenta del cliente.
16. **Asistente de chat en la ficha de una clínica** (`/c/patitas-felices`): bienvenida con sugerencias, la respuesta de servicios con precios y el botón «Reservar cita», con la marca de la clínica.
17. **Asistente a 375 px** en la cuenta del cliente: el botón flotante por encima de la barra inferior y el panel a pantalla completa.
18. **Consulta médica**: «mi perro vomita» con el descargo fijo y el pie «no sustituye una consulta veterinaria».
19. **Estados**: «Reconectando…» y «Modo de respaldo» (con el servidor detenido) y el aviso con «Reintentar».
20. **Límite**: el aviso de demasiados mensajes (21 en un minuto) y el contador `n/500`.
21. **Buscador por necesidad**: «mi perro se rasca mucho» con «Entendimos: Dermatología», las insignias «Se especializa en…» y el aviso de que no es un diagnóstico.
22. **Bandeja de solicitudes** (`/panel/solicitudes`, a 375 px y en escritorio): insignia de no leídas, «En conflicto», el diálogo de aceptar con resumen y el de rechazar con motivo.
23. **Las 3 plantillas de ficha** (`CLASICA`, `EDITORIAL` y `MOSAICO`) de la misma clínica, y el selector de plantilla y el subidor de logo en `/panel/marca`.
