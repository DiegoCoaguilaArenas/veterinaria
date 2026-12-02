# Plan de implementación del frontend de Clinipet

> Generado con Opus tras leer la base existente en `frontend/` y los contratos del backend. Rutas relativas a `frontend/` salvo indicación.

## 0. Hechos que condicionan el plan
- **La base existente se conserva casi entera:** `api.js` (cliente HTTP + normalización de errores), `useFetch` (AbortController), `TenantProvider` (restaura el tema), `tema.js` (contraste WCAG, logo solo http/https), `iconRegistry.js`, `CitaCalendar`, `ui/*`. Faltan autenticación, enrutado real, UI kit de formularios y casi todas las páginas.
- **CORS del servidor de prueba:** `backend/postman/servidor-prueba.js` carga `tests/setup/env.js` que fija `CORS_ORIGIN=http://localhost:5173`. **DECISIÓN:** `server: { port: 5173, strictPort: true }` en Vite.
- **`GET /servicios/iconos` exige token:** el buscador público usa `NOMBRES_ICONO` de `iconRegistry.js`; solo `ServicioForm` (admin) llama al endpoint, con `NOMBRES_ICONO` como respaldo.
- **`PUT` = reemplazo completo** en `/servicios/:id` y `/mascotas/:id` (opcionales omitidos → null): los formularios de edición mandan SIEMPRE todos los campos.
- **`GET /citas` sin rango = semana actual**, máx. 366 días: "Mis citas" pide rango explícito.
- **`fechaHora` ISO con zona horaria** (p. ej. `-05:00`), >15 min de antelación y ≤90 días; no hay endpoint de huecos libres.
- **Las citas no traen el nombre del dueño** (`CITA_INCLUDE`: servicio, veterinario, mascota (id,nombre,especie), clínica (id,nombre,slug)).
- `POST /clinicas` devuelve `{ clinica, admin }`. `/clinicas` y `/public/clinicas/cercanas` traen `meta` (`total`, `radioKm`, `limite`).
- **Transiciones de estado de una cita (las que debe ofrecer la UI):**

| Origen | Destino | Quién | Condición |
|---|---|---|---|
| PENDIENTE | CONFIRMADA | Admin, Vet | — |
| PENDIENTE o CONFIRMADA | CANCELADA | Cliente, Admin, Vet | Antes de la hora |
| CONFIRMADA | EN_CURSO | Vet | Solo presencial (las virtuales usan `iniciar-virtual`) |
| CONFIRMADA | NO_ASISTIO | Admin, Vet | Desde la hora de la cita |
| EN_CURSO | COMPLETADA | Vet | — |

## 1. Alcance y límites
**Se construye ahora.** Público: buscador georreferenciado, ficha de clínica con catálogo, login y registro de clientes. CLIENTE: asistente de reserva, Mis citas (lista, cancelar, enlace de videollamada cuando EN_CURSO), Mis mascotas (CRUD). VETERINARIO: agenda en calendario con hoja de detalle (confirmar, iniciar presencial o virtual, completar, no asistió, cancelar) y servicios en solo lectura. ADMIN_CLINICA: agenda de la clínica con filtro por veterinario, lista de citas con acciones de estado, CRUD de servicios y edición de marca. SUPER_ADMIN: listado de clínicas filtrado por estado, alta de clínica con su admin inicial, suspender y reactivar.
**Se omite (no hay endpoint):** reserva por el admin, gestión de veterinarios, historia clínica, chatbot, paginación de clínicas. No aparecen en la navegación; solo el dashboard `/panel` muestra una `ProximamenteCard` de texto fijo: "Próximamente: gestión del equipo, historia clínica y chat". Nada de datos inventados: las únicas constantes locales son iconos, paleta de estados y lista de ciudades para ubicación manual.

## 2. Mapa de rutas (React Router 6, `src/router/AppRouter.jsx`)
| Ruta | Layout / Tenant | Guard | Página |
|---|---|---|---|
| `/` | `PublicLayout` (neutro) | — | `pages/publico/BuscadorClinicas.jsx` |
| `/login`, `/registro` | `AuthLayout` (neutro) | `SoloInvitados` | `pages/auth/Login.jsx`, `Registro.jsx` |
| `/c/:slug` | `ClinicaLayout` (`TenantProvider slug` + `TenantGate`) | — | `pages/publico/FichaClinica.jsx` |
| `/c/:slug/reservar` | `ClinicaLayout` | `ProtectedRoute roles={['CLIENTE']}` | `pages/cliente/ReservaWizard.jsx` |
| `/cuenta/citas` | `ClienteLayout` (neutro) | CLIENTE | `pages/cliente/MisCitas.jsx` |
| `/cuenta/mascotas` | `ClienteLayout` | CLIENTE | `pages/cliente/MisMascotas.jsx` |
| `/panel` | `StaffLayout` (`TenantProvider staff`) | ADMIN_CLINICA o VETERINARIO | `pages/staff/Dashboard.jsx` |
| `/panel/agenda` | `StaffLayout` | ADMIN_CLINICA o VETERINARIO | `pages/staff/Agenda.jsx` |
| `/panel/citas` | `StaffLayout` | ADMIN_CLINICA | `pages/staff/CitasClinica.jsx` |
| `/panel/servicios` | `StaffLayout` | ADMIN_CLINICA o VETERINARIO | `pages/staff/Servicios.jsx` (`puedeEditar` solo admin) |
| `/panel/marca` | `StaffLayout` | ADMIN_CLINICA | `pages/staff/Marca.jsx` |
| `/superadmin/clinicas` | `SuperAdminLayout` (neutro) | SUPER_ADMIN | `pages/superadmin/Clinicas.jsx` |
| `/403` | neutro | — | `pages/errores/NoAutorizado.jsx` |
| `*` | neutro | — | `pages/errores/NoEncontrado.jsx` |

**Guards.** `ProtectedRoute({ roles, children })`: si `cargando` → `Spinner` a pantalla completa; sin usuario → `<Navigate to={'/login?volver=' + encodeURIComponent(pathname)} replace>`; rol no permitido → `<Navigate to="/403">`. `SoloInvitados` redirige a `rutaInicio(usuario)` si ya hay sesión. `utils/roles.js` exporta `rutaInicio(u)` (SUPER_ADMIN → `/superadmin/clinicas`; ADMIN_CLINICA y VETERINARIO → `/panel/agenda`; CLIENTE → `/cuenta/citas`) y `volverSeguro(param)` (solo rutas internas que empiecen por `/` y no por `//`).
**Flujo.** La tarjeta del buscador enlaza a `/c/{slug}`; "Reservar" de la ficha va a `/c/{slug}/reservar`; sin sesión, el guard lleva a `/login?volver=/c/{slug}/reservar` y después vuelve. Un CLIENTE puede reservar en varias clínicas: la marca se aplica según el slug de la URL; `/cuenta/*` usa tema neutro y cada cita muestra la clínica con enlace a `/c/{clinica.slug}`. Staff: la marca sale de `/clinicas/mia`; tras guardar la marca se llama a `actualizarClinica(resp)` y el panel se re-tematiza.
**Layouts** (`src/layouts/`): `PublicLayout` (cabecera neutra con enlace a login o "Mi cuenta"), `ClinicaLayout` (`TenantProvider` + `TenantGate` + `BrandHeader` + `Outlet`), `ClienteLayout` (barra inferior fija en móvil: Buscar, Mis citas, Mascotas, Salir; barra superior desde `md`), `StaffLayout` (sidebar desde `lg`; en móvil cabecera con botón de menú que abre un drawer), `SuperAdminLayout`, `AuthLayout`. Páginas de error: 403 ofrece "Ir a mi inicio" y "Cerrar sesión"; 404 ofrece "Ir al buscador".

## 3. Autenticación
**DECISIÓN: `src/context/AuthContext.jsx`**, `useAuth()` expone datos `{ usuario, token, cargando, avisoSesion }` y acciones `login(email, password)`, `registrar(datos)`, `logout(motivo?)`, `refrescarPerfil()`.
- Persistencia: token en `localStorage` vía `getToken`/`setToken` (con try/catch); usuario en `vetsaas_usuario` (también con try/catch) solo como caché de pintado.
- Arranque: si hay token, `utils/jwt.js#tokenExpirado(token)` decodifica `exp` (base64url, sin verificar firma); si expiró → limpia sesión y `avisoSesion = 'Tu sesión expiró'`; si no → `GET /auth/me`: 401 limpia sesión; 403 `CLINICA_SUSPENDIDA` → `logout('Tu clínica está suspendida. Contacta al administrador de la plataforma.')`.
- Expiración durante el uso: `setTimeout` hasta `exp` (8 h) que llama a `logout('Tu sesión expiró...')`. `api.js` se amplía con un gestor global: `onErrorSesion(cb)` (sustituye a `onSesionExpirada`, que queda como alias); se dispara ante 401 (salvo `/auth/login` y `/auth/register`) con `cb({ motivo: 'EXPIRADA' })` y ante 403 con `error.code === 'CLINICA_SUSPENDIDA'` con `cb({ motivo: 'SUSPENDIDA' })`. `AuthContext` se suscribe, limpia la sesión, navega a `/login` con `state.aviso` y `Login` muestra un `Alert` en `aria-live`.
- Formularios: `logout` limpia token y usuario y navega a `/login`. Registro: `POST /auth/register` (solo clientes); errores de `details` por campo; `EMAIL_DUPLICADO` (409) → campo `email`. Login: `CREDENCIALES_INVALIDAS` como alerta del formulario.

## 4. Capa de servicios y hooks
Reglas: todas las funciones devuelven el `data` del envelope vía `unwrap`; las de listado aceptan `config` (para `{ signal }`); se añade `unwrapConMeta = r => ({ data: r.data?.data, meta: r.data?.meta })`.
**DECISIÓN:** no hay `adminClinicaService`; las funciones de super admin van en `clinicaService`.

| Archivo | Funciones |
|---|---|
| `services/api.js` (refactor) | Se conserva todo; añade `unwrapConMeta`, `onErrorSesion` y detección de `CLINICA_SUSPENDIDA`. `baseURL` desde `VITE_API_URL`. |
| `services/authService.js` (nuevo) | `login({email,password})` POST `/auth/login` → `{token, usuario}`; `registrar({nombre,email,password,telefono?})` POST `/auth/register`; `obtenerPerfil(config)` GET `/auth/me` |
| `services/servicioService.js` | Se conserva (listar, obtener, iconos, crear, actualizar, cambiarEstado, eliminar, listarServiciosPublicos). |
| `services/mascotaService.js` (nuevo) | `listarMascotas(config)`; `obtenerMascota(id,config)`; `crearMascota(p)` POST; `actualizarMascota(id,p)` PUT (todos los campos); `eliminarMascota(id)` DELETE (204; 409 `MASCOTA_CON_CITAS`) |
| `services/citaService.js` | Se conserva y añade `cancelarCita(id, motivo)` = `cambiarEstadoCita(id,'CANCELADA',motivo)`. |
| `services/clinicaService.js` | Se conserva y añade: `buscarClinicasCercanas` devuelve `{data, meta}`; `listarVeterinariosPublicos(clinicaId,config)` GET `/public/clinicas/:id/veterinarios`; `listarClinicas({estado?},config)` GET `/clinicas` → `{data, meta}`; `crearClinica(p)` POST `/clinicas` → `{clinica, admin}`; `cambiarEstadoClinica(id, estado)` PATCH `/clinicas/:id/estado` |

**Hooks** (`src/hooks/`): `useFetch`, `useCitas({ veterinarioId, estado })`, `useMediaQuery` se conservan. Nuevos: `useMutation(fn, { onExito, mensajeExito })` → `ejecutar(...args)` (devuelve `{ ok, data, error }`, nunca lanza), `enviando`, `error` (objeto normalizado de `extraerError`), `erroresCampo` (`detallesPorCampo(error.detalles)`, solo si `codigo === 'VALIDATION_ERROR'`), `limpiar()`; con `mensajeExito` lanza toast de éxito. `useGeolocalizacion()` → `{ estado, coords, error, solicitar }` con `estado` en `'inactivo'|'solicitando'|'ok'|'denegado'|'no_disponible'|'error'`, usa `navigator.geolocation.getCurrentPosition` con `{ enableHighAccuracy:false, timeout:10000, maximumAge:300000 }`.
**Errores y estados.** Los formularios combinan errores locales con `erroresCampo` del servidor, asignados por nombre de campo de la API (`nombreIcono`, `fechaNacimiento`…); si el campo es `(raíz)` o no corresponde a ningún input, va al `Alert` del formulario. Cada página aplica el orden: `error` → `ErrorState` con reintento; `loading` sin datos → `Skeleton`/`Spinner`; vacío → `EmptyState` con acción; si no, contenido.

## 5. UI/UX y sistema de diseño
**Contratos del UI kit** (`src/components/ui/`, los escribe la Fase 0):
- `Button({ variante='primario'|'secundario'|'peligro'|'fantasma', tamano='md'|'sm', cargando, icono, ...props })`: con `cargando` queda deshabilitado y muestra spinner; altura mínima 44 px.
- `Field({ id, etiqueta, error, ayuda, requerido, children })`: genera `label htmlFor`, `<p id={id+'-error'} role="alert">` y pasa `aria-invalid`/`aria-describedby` al hijo con cloneElement.
- `Input`, `Select({opciones:[{valor,etiqueta}]})`, `Textarea`: `forwardRef`, `invalido`, estilos de foco `ring-primary`.
- `Modal({ abierto, titulo, onCerrar, children, pie })`: `role="dialog"`, `aria-modal`, trampa de foco, cierre con Esc, devuelve el foco al disparador, hoja inferior en móvil.
- `ConfirmDialog({ abierto, titulo, mensaje, textoConfirmar, peligro, cargando, onConfirmar, onCancelar })`.
- `ToastProvider` + `useToast()` → `{ exito(msg), error(msg), info(msg) }`: región `aria-live="polite"` (errores `assertive`), autocierre a los 5 s.
- `Badge({ tono })`, `EstadoCitaBadge({ estado })` (usa `ESTADO_CITA` de `citaEvento.js`), `Card`, `PageHeader({ titulo, descripcion, acciones })`, `Skeleton({ className })`, `Alert({ tipo, children })`. `EmptyState`, `ErrorState`, `Spinner` se conservan.
**Tokens:** se conservan `primary`, `primary-foreground`, `secondary`; se añade `secondary.foreground` (`--color-on-secondary`, calculado en `aplicarTema` con `colorContraste`). Neutros y semánticos de Tailwind. Idioma `es`. Precios con `utils/formato.js#precio(n)` (`Intl` es-PE, PEN) y fechas con `fechaHora(iso)` en zona local.

**Flujos**
a) **Buscador `/`:** botón "Usar mi ubicación"; si el permiso se deniega, `Alert` que explica cómo activarlo y plan B: selector de ciudad (`utils/ciudades.js`: Lima -12.0464,-77.0428; Cusco -13.5320,-71.9675; Arequipa; Trujillo) o coordenadas manuales. Filtros: radio (`Select` 5/10/25/50 km) y servicio (cuadrícula de chips con iconos de `NOMBRES_ICONO`). Resultados en tarjetas con logo, nombre, dirección, `distanciaKm` ("a 1,2 km") y "Ver clínica"; vacío ofrece ampliar el radio; muestra `meta.total`.
b) **Ficha `/c/:slug`:** cabecera de marca, dirección y teléfono (`tel:`), grilla del catálogo con `ServicioIcon`, duración y precio, y CTA "Reservar cita" fijo abajo en móvil.
c) **`ReservaWizard`:** pasos en `components/reserva/` (`PasoServicio`, `PasoVeterinario`, `PasoMascota`, `PasoFechaHora`, `PasoModalidad`, `PasoConfirmacion`); estado con `useReducer`; barra de progreso "Paso n de 6" con `aria-current`, botones Atrás/Siguiente; la clínica ya está fijada por el slug. Si el cliente no tiene mascotas, un `EmptyState` crea una inline con `MascotaForm` en modal (sin perder el asistente). Fecha y hora: `input type="date"` entre hoy y hoy+90 y horas en botones cada 30 min de 07:00 a 20:30; se valida en cliente que falten más de 15 min. Modalidad: si el servicio usa el icono `Video` se preselecciona VIRTUAL; siempre elegible. Antes de enviar: `fechaHora = utils/fecha.js#isoConOffset(fecha, hora)` → `YYYY-MM-DDTHH:mm:00±hh:mm`. Errores: 409 `HORARIO_NO_DISPONIBLE` → vuelve al paso de fecha/hora con Alert "Ese horario ya está ocupado, elige otro" conservando el resto; 422 `FECHA_INVALIDA` → igual con el mensaje del backend; 422 `SERVICIO_INACTIVO`/`VETERINARIO_INVALIDO` → vuelve al paso correspondiente y recarga la lista; 400 → errores por campo. Éxito: toast y navegación a `/cuenta/citas`.
d) **Mis citas:** pestañas "Próximas" (ahora → +90 días) e "Historial" (−180 días → ahora) con `listarCitas({desde,hasta})`. Tarjeta: icono del servicio, mascota, clínica (enlace), veterinario, fecha, `EstadoCitaBadge`. "Cancelar" solo en PENDIENTE o CONFIRMADA futuras, con `ConfirmDialog` y motivo opcional. EN_CURSO con `linkReunion` → botón "Unirse a la videoconsulta" (validado con `urlHttpSegura`, `target _blank`, `rel="noopener noreferrer"`). VIRTUAL CONFIRMADA → texto "El enlace aparecerá cuando el veterinario inicie" y botón "Actualizar".
e) **Mis mascotas:** tarjetas con "Nueva mascota"; `MascotaForm` en `Modal` (crear y editar; el PUT envía todos los campos, con `null` en `raza` y `fechaNacimiento` vacíos); eliminar con `ConfirmDialog`; 409 `MASCOTA_CON_CITAS` → toast "Tiene citas registradas; no se puede eliminar".
f) **Agenda:** `CitaCalendar` (día en móvil, semana desde `md`). **DECISIÓN anti-`flushSync`:** `CitaEvent` pasa a ser puramente presentacional (sin `useState` ni botón); todas las acciones van en `components/citas/CitaDetalle.jsx` (un `Modal`) que se abre desde `onCitaClick`. Las acciones aparecen según la tabla de transiciones de §0, con la lógica en `utils/accionesCita.js#accionesDisponibles(cita, rol, ahora)` → `[{ clave, etiqueta, estadoDestino|'INICIAR_VIRTUAL', peligro }]` (función pura y testeable). "Iniciar videoconsulta" llama a `iniciarVirtual`, abre el enlace y deja enlace de respaldo. El admin tiene encima un `Select` de veterinario alimentado por `listarVeterinariosPublicos(clinica.id)`.
g) **Admin:** `Servicios`: `ServicioList` refactorizado con acciones Editar/Eliminar y "Nuevo servicio", más `ServicioForm` en `Modal`: selector de icono en cuadrícula como `radiogroup` navegable con flechas; duración step 5 y precio step 0.01 enviados como `Number`; 409 `SERVICIO_DUPLICADO` al campo nombre; eliminar con confirmación y 409 `SERVICIO_CON_CITAS` sugiere "Desactívalo en su lugar". `Marca`: formulario parcial (nombre, dirección, teléfono, logoUrl, `input type=color` + texto hex por color); vista previa en vivo con un contenedor que fija sus propias variables CSS vía `style`, sin tocar el documento hasta guardar, más aviso de contraste; al guardar llama a `actualizarClinica`. `CitasClinica`: lista filtrable por estado, rango de fechas y veterinario, con las mismas acciones de `CitaDetalle`.
h) **Super admin:** tabla en escritorio y tarjetas en móvil con filtro ACTIVA/SUSPENDIDA y `meta.total`; `ClinicaForm` en modal (datos de la clínica, lat/lng con botón "Usar mi ubicación" y datos del admin inicial; 409 `SLUG_DUPLICADO` y `EMAIL_DUPLICADO` y 422 `SLUG_RESERVADO` al campo); suspender/reactivar con `ConfirmDialog`.
**Accesibilidad:** enlace "Saltar al contenido" y `<main id="contenido">`; `document.title` por página vía `PageHeader`; foco visible `outline-primary`; objetivos táctiles ≥44 px; iconos decorativos con `aria-hidden`.

## 6. Estructura final y reparto
```
src/
  main.jsx  App.jsx (Providers: BrowserRouter > ToastProvider > AuthProvider > AppRouter)
  router/AppRouter.jsx  router/ProtectedRoute.jsx  router/SoloInvitados.jsx
  context/AuthContext.jsx  TenantProvider.jsx  ToastProvider.jsx
  services/ api authService servicioService mascotaService citaService clinicaService
  hooks/ useFetch useMutation useCitas useMediaQuery useGeolocalizacion
  utils/ tema citaEvento accionesCita fecha formato roles jwt ciudades
  icons/iconRegistry.js
  layouts/ PublicLayout ClinicaLayout ClienteLayout StaffLayout SuperAdminLayout AuthLayout
  components/ui/*  components/{BrandHeader,TenantGate,ServicioIcon,CitaCalendar,CitaEvent}.jsx
  components/citas/{CitaDetalle,CitaCard}.jsx  components/reserva/*  components/mascotas/MascotaForm.jsx
  components/servicios/{ServicioList,ServicioForm,IconPicker}.jsx  components/clinicas/{ClinicaCard,ClinicaForm}.jsx
  pages/{auth,publico,cliente,staff,superadmin,errores}/*
  test/{setup.js, utils.jsx(renderConProviders)}  **/*.test.jsx junto a cada archivo
```
**DECISIÓN:** `pages/vet/Agenda.jsx` pasa a `pages/staff/Agenda.jsx`; `ServicioList.jsx` se mueve a `components/servicios/`.
- **Fase 0 (1 agente):** `package.json`, `vite.config.js`, `tailwind.config.js`, `.env.example`, `.env.fake`, `index.html`, `index.css`; `App.jsx`, `main.jsx`, `router/*`, `context/*`; todos los `services/*`, `hooks/*` y `utils/*` (incluye `accionesCita`, `fecha`, `formato`, `roles`, `jwt`, `ciudades` con sus pruebas); `components/ui/*`, `layouts/*`, `CitaEvent` (vuelto puro), `test/setup.js` y `test/utils.jsx`; `pages/auth/*` completas. Deja las demás páginas como **stubs** (`PageHeader` + `EmptyState "En construcción"`) con la ruta ya declarada. **Solo la Fase 0 edita `AppRouter.jsx`.**
- **Fase 1-A (público y cliente):** `pages/publico/*`, `pages/cliente/*`, `components/reserva/*`, `components/mascotas/*`, `components/clinicas/ClinicaCard.jsx` y sus pruebas.
- **Fase 1-B (staff):** `pages/staff/*`, `components/citas/*`, `components/servicios/*`, `CitaCalendar.jsx` y sus pruebas.
- **Fase 1-C (super admin, errores, tests transversales):** `pages/superadmin/*`, `components/clinicas/ClinicaForm.jsx`, `pages/errores/*`; pruebas de `router` y `context` (guards, `AuthContext`, interceptores); `frontend/README.md`.
- **Coordinación:** si un agente necesita un cambio en un archivo compartido, lo anota en `docs/PENDIENTES_FRONT.md` bajo su sección y no lo edita; la Fase 2 lo aplica.
- **Fase 2 (1 agente):** integración, `npm run build`, lint, verificación E2E y capturas.

## 7. Pruebas
- **Herramientas:** Vitest + @testing-library/react + @testing-library/user-event + jest-dom, `environment: 'jsdom'` en `vite.config.js`. Se mockea la capa de servicios con `vi.mock('../services/xService')` (sin MSW). Solo `api.test.js` usa axios-mock-adapter (interceptores `Authorization`, 401, `CLINICA_SUSPENDIDA`, `extraerError`). `test/utils.jsx#renderConProviders(ui, { ruta, usuario })` monta `MemoryRouter`, `ToastProvider` y un `AuthContext` simulado.
- **Casos obligatorios:** login correcto con redirección por rol y credenciales inválidas; `ProtectedRoute` sin sesión → `/login?volver=`, rol ajeno → `/403`; `MascotaForm` con 400 → error bajo el input con `aria-invalid`; `ReservaWizard` con 409 → vuelve al paso de fecha y mantiene la selección; CRUD de `ServicioForm`/`ServicioList` (crear, editar con PUT completo, eliminar con 409); `MisCitas` en cada estado (loading, empty, error con reintento, éxito) y enlace visible solo si EN_CURSO; `accionesDisponibles` en tabla; `tema.js`, `fecha.js` e `iconRegistry` (icono desconocido → PawPrint).
- **Cobertura:** 80 % de líneas en `services`, `hooks`, `utils`, `context` y `router`; 60 % global (`vitest run --coverage`, @vitest/coverage-v8).
- **E2E real:** (1) `cd backend && npm run postman:fake` levanta la API en el 3100 con datos en memoria (no se toca el servidor `--watch` del usuario en el 3000); (2) `cd frontend && npm run dev:fake` (`vite --mode fake`, lee `.env.fake` con `VITE_API_URL=http://localhost:3100/api`) en el 5173 (el navegador integrado se lanza con `.claude/launch.json`); (3) recorrido con captura de cada paso: *Visitante* buscador (ubicación manual Lima, radio 10 km → Patitas Felices, filtro Scissors), ficha con colores #0F766E, reserva → login. *`cliente@vetsaas.test`:* reserva VIRTUAL de Teleconsulta para mañana a las 10:00; repetir la misma hora para ver el 409 en la UI; crear y editar mascota; eliminar Firulais con citas para ver el 409; cancelar una cita. *`vet1.patitas@vetsaas.test`:* ve la cita en la agenda con el icono Video y la confirma; iniciar videollamada solo desde 15 min antes: el 422 `FUERA_DE_VENTANA` debe mostrarse legible; para la prueba feliz se crea una cita a +20 min y se inicia a los 5 min. *`admin.patitas@vetsaas.test`:* CRUD de servicios con selector de iconos; cambiar el color de marca y verlo aplicado; 403 al abrir `/superadmin/clinicas`. *`superadmin@vetsaas.test`:* crear una clínica y suspender Wasi; luego entrar como `admin.wasi` para ver el aviso de clínica suspendida y el logout. Viewport móvil de 375 px para cliente y escritorio para staff.
- **Criterio de aceptación:** cada flujo termina sin errores en consola ni peticiones 4xx inesperadas.
- **Contra la API real:** `.env` con `VITE_API_URL=http://localhost:3000/api` y `npm run dev` (el `CORS_ORIGIN` por defecto del backend ya es `http://localhost:5173`).

## 8. Build, despliegue y documentación
- **Scripts:** `dev`, `dev:fake`, `build`, `preview`, `test` (`vitest`), `test:run`, `coverage`, `lint` (eslint con plugins react y react-hooks, `--max-warnings 0`). Dev deps: `vitest`, `@vitest/coverage-v8`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom`, `axios-mock-adapter`, `eslint` y plugins.
- **Code splitting:** todas las páginas con `React.lazy` + `Suspense` (fallback `Spinner`); FullCalendar solo en el chunk de `Agenda`. `build.rollupOptions.output.manualChunks`: `{ fullcalendar: [...@fullcalendar/*], vendor: ['react','react-dom','react-router-dom','axios'] }`. Objetivo: chunk inicial <200 kB gzip y `vite build` sin warnings de tamaño.
- **Evitar warnings de FullCalendar (`flushSync`):** `CitaEvent` sin estado; eventos y callbacks memorizados; sin `setState` del padre dentro de `eventContent`; `datesSet` deduplicado; `StrictMode` se mantiene.
- **`frontend/README.md`:** requisitos, instalación, `.env`, modos real y fake; tabla de usuarios del seed por rol (contraseña `Demo1234`, solo desarrollo); mapa de rutas, estructura, cómo se aplica la marca blanca, cómo ejecutar pruebas; límites; capturas sugeridas para la sustentación (buscador en móvil, dos fichas con marcas distintas, asistente de reserva, 409 en la UI, agenda con iconos, formulario con errores por campo, 403, panel del super admin).

## 9. Riesgos y orden
- **Límite de uso de los agentes:** cada fase en tareas acotadas (1–3 archivos con su prueba), `npm run test:run` al cerrar cada una. **Desfase de zona horaria:** siempre `isoConOffset` con prueba unitaria. **Fake vs PostgreSQL:** ensayar la sustentación también contra el 3000. **El servidor `--watch` del usuario no se toca**; datos de seed solo para desarrollo. **Ventana de 15 min de la videollamada:** documentarla.

| Fase | Contenido | Criterio de aceptación |
|---|---|---|
| F0 | Base completa | `npm run build`, `lint` y `test:run` en verde. Login real contra el 3100 que redirige según el rol. Todas las rutas navegables (stubs). Toasts. 403 y 404 visibles. |
| F1-A | Público y cliente | Reserva completa y el 409 se ve en la UI con el fake. CRUD de mascotas. Mis citas con los cuatro estados. Diseño correcto a 375 px. |
| F1-B | Staff | Agenda del vet con iconos y acciones por estado. CRUD de servicios y marca re-tematizando al guardar. Lista de citas del admin. Sin warnings de `flushSync`. |
| F1-C | Super admin y tests | Alta, suspensión y reactivación de clínicas. Pruebas de guards y de `AuthContext`. README. |
| F2 | Integración | Resuelve `PENDIENTES_FRONT.md`. E2E completo de los 4 roles con capturas. Cobertura en los umbrales. Build sin warnings. |
