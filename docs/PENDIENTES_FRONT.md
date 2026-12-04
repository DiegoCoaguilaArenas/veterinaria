# Pendientes del frontend entre agentes

Este archivo es el canal de coordinación de las fases 1-A, 1-B y 1-C del frontend (ver `docs/PLAN_FRONTEND.md`, sección 6).

> **Registro histórico (revisado el 2026-12-04).** Las notas de abajo son de la fase de construcción. Ya no aplican los fallos de `AppRouter.test.jsx` (la suite pasa), la tarjeta «Próximamente: el chat» (ya no existe) ni el mapa local de etiquetas de iconos. Siguen abiertas, como mejoras opcionales: umbrales de cobertura en `vite.config.js` y los avisos de sesión repetidos entre `AuthContext.jsx` y `utils/chat.js`. Las verificaciones en navegador marcadas abajo no se repasaron una por una.

**Regla.** Cada agente es dueño solo de los archivos que le asigna el plan. Si necesita un cambio en un archivo compartido que NO es suyo (por ejemplo `router/AppRouter.jsx`, `components/ui/*`, `services/*`, `hooks/*`, `utils/*`, `context/*`, `layouts/*`, `tailwind.config.js`, `package.json`), **no lo edita**: lo anota aquí, bajo su sección, y la Fase 2 (integración) lo aplica.

**Formato de cada nota.** Una viñeta por pedido, con: archivo afectado, cambio que se necesita, motivo y, si ayuda, el fragmento exacto. Cuando la Fase 2 lo resuelve, lo marca con `[hecho]`.

Ejemplo:

```
- `services/mascotaService.js`: añadir `listarMascotasConCitas()` porque la pantalla X necesita Y. [pendiente]
```

## Agente A (público y cliente)

Sin cambios obligatorios en archivos compartidos: todo se resolvió con soluciones locales. Notas para la Fase 2:

- `icons/iconRegistry.js`: el buscador (`BuscadorClinicas.jsx`) mantiene un mapa local `ETIQUETA_ICONO` (nombre de icono -> etiqueta en español: Scissors = "Peluquería", Video = "Teleconsulta"...) para rotular los chips de servicio. Si se prefiere un único origen, exportar ese mapa desde el registro (p. ej. `ETIQUETAS_ICONO`) y consumirlo desde ambos sitios. Revisar que las etiquetas sean coherentes con los servicios reales del seed. [pendiente, opcional]
- `pages/cliente/MisCitas.jsx`: la pestaña "Próximas" pide `desde = ahora − 4 h` (en vez de `ahora`) y filtra en cliente (`fechaHora >= ahora` o `EN_CURSO`); "Historial" excluye las `EN_CURSO`. Motivo: una videoconsulta EN_CURSO que empezó hace minutos quedaría fuera del rango "ahora → +90 días" y el cliente no vería su botón "Unirse". Verificar en el E2E (reserva a +20 min, iniciar a los 5 min). [verificar en Fase 2]
- `components/reserva/PasoFechaHora.jsx`: además de la antelación de 15 min también se deshabilitan las horas posteriores a `ahora + 90 días` (el backend rechaza >90 días). No hay endpoint de huecos libres: el 409 `HORARIO_NO_DISPONIBLE` se resuelve al enviar (vuelve al paso 4 conservando la selección, incluida la hora, que el cliente debe cambiar).
- `pages/publico/FichaClinica.jsx`: el CTA "Reservar cita" es un único elemento `fixed` abajo en móvil y `static` desde `md`; la página añade `pb-24` en móvil para no tapar contenido. Comprobar visualmente a 375 px que no choca con la cabecera/pie de `ClinicaLayout`.
- A11y (verificar con lector de pantalla en la Fase 2): el asistente enfoca el `<h2>` del paso al avanzar/retroceder; los radios de las tarjetas son `input[type=radio]` reales con `sr-only` (flechas nativas).

## Agente B (staff)

- Sin cambios obligatorios en archivos compartidos: todo se resolvió con soluciones locales. [informativo]
- `src/router/AppRouter.test.jsx`: las filas de las páginas de staff (`/panel/citas` «Citas de la clínica», `/panel/marca` «Marca de la clínica») siguen pasando con las páginas reales (los `PageHeader` conservan los títulos del stub). No se ejecutan en esa tabla `/panel`, `/panel/agenda` ni `/panel/servicios`; si se quiere cubrirlas basta con añadir filas con los títulos «Inicio», «Agenda» y «Servicios». [informativo]
- `hooks/useCitas.js`: devuelve solo `data` de `GET /citas` (sin `meta`); el rango visible lo fija `CitaCalendar` con `datesSet`. Para `CitasClinica` (rango por fechas, no por calendario) uso `useFetch` + `listarCitas` directamente. Si se prefiere un hook compartido con rango explícito, extraerlo en la Fase 2. [informativo]
- `components/ui/Field.jsx`: `Field` asocia `<label htmlFor>` al hijo; para el `IconPicker` (un `div role="radiogroup"`) el nombre accesible se da con `aria-label` propio (la etiqueta visible de `Field` no es «labelable»). Si se quisiera `aria-labelledby`, `Field` tendría que exponer el id de la etiqueta (`${id}-etiqueta`). [informativo]
- `tailwind.config.js`: no se necesitó nada; la vista previa de la marca depende de que `primary`, `primary-foreground`, `secondary` y `secondary-foreground` se resuelvan con `rgb(var(--color-…) / <alpha-value>)` para poder sobrescribir las variables CSS en un contenedor (comprobar visualmente en la verificación de navegador de la Fase 2). [verificar en Fase 2]
- Verificación en navegador pendiente para la Fase 2 (no se arrancó Vite): ausencia de warnings `flushSync` en la agenda, la ventana `window.open` de la videoconsulta (los bloqueadores de ventanas emergentes pueden impedirla tras la espera de red: por eso queda el enlace de respaldo) y la maquetación a 375 px de `CitaDetalle`, `ServicioList` y `Marca`. [verificar en Fase 2]

## Agente C (super admin, errores y tests)

- `src/router/AppRouter.test.jsx` (Fase 0, compartido): comprueba los encabezados de las páginas STUB de las fases A y B (`Ficha de la clínica`, `Reservar cita`, `Mis citas`, `Mis mascotas`, `Inicio`, `Citas de la clínica`, `Servicios`, `Marca de la clínica`). Al sustituir los stubs por las páginas reales esas filas de `it.each` dejarán de coincidir (y `/panel/agenda` no está en esa tabla). Ajustar los textos al `PageHeader` real o sustituirlos por mocks de página, como hace `src/test/integracion/guards-por-rol.test.jsx`. Ya fallan 2 pruebas por esto (comprobado al ejecutar `npx vitest run src/router` con la `FichaClinica` real del agente A): la fila `/c/patitas-felices` («Ficha de la clínica») y «la ficha de una clínica pinta la cabecera de marca…» (`findByText('Veterinaria Patitas Felices')` ahora encuentra varios elementos: usar `findAllByText` o `getByRole('heading', …)`). La fila de `/superadmin/clinicas` («Clínicas») ya pasa con la página real (con `listarClinicas` automockeado devuelve `undefined` y la página muestra el estado vacío, sin fallar). [pendiente]
- `vite.config.js` (`test.coverage`): el plan (§7) fija umbrales de 80 % en `services`, `hooks`, `utils`, `context` y `router` y 60 % global, pero no hay `thresholds` configurados; `npm run coverage` solo informa. Añadir `thresholds` (por carpeta con la clave glob) si se quiere que falle por debajo del umbral. [pendiente]
- `src/test/integracion/montarApp.jsx` (mío, no es un `*.test.jsx`): helper compartido por las dos pruebas de integración (monta `AppRouter` + `AuthProvider` reales y simula la red con axios-mock-adapter). Si la Fase 2 quiere moverlo a `src/test/`, basta con actualizar los imports de `guards-por-rol.test.jsx` y `sesion.test.jsx`. [informativo]
- Sin cambios necesarios en `ui/*`, `hooks/*`, `services/*` ni `utils/*` para el panel del super admin: se resolvió con soluciones locales (el campo contraseña usa una casilla «Mostrar contraseña» en lugar de un botón dentro de `Field`, porque `Field` clona `id`/`aria-*` sobre su único hijo y no admite un hijo compuesto). [informativo]

## Equipo e historia (FE1)

FE1 entrega servicios, utilidades y componentes **sin tocar archivos compartidos**; todo se resolvió con soluciones locales. Notas para la FE2 (que enlaza las piezas):

- `router/AppRouter.jsx`: añadir `/panel/equipo` con `ProtectedRoute roles={[ADMIN_CLINICA]}` y `React.lazy(() => import('../pages/staff/Equipo'))` (export por defecto, sin props). [hecho en FE2]
- `layouts/StaffLayout.jsx` y `pages/staff/Dashboard.jsx`: enlace/acceso «Equipo» (icono `Users`, solo admin). [hecho en FE2]
- `components/citas/CitaDetalle.jsx`: montar `<HistoriaPanel cita={cita} soloLectura={usuario.rol !== 'VETERINARIO'} />` cuando `puedeVerSeccionHistoria(cita, usuario.rol)`. `HistoriaPanel` necesita `cita.id`, `cita.estado`, `cita.veterinario.id` y `cita.mascota.id` (los trae `CITA_INCLUDE`). El panel lee el usuario de `useAuth()`. [hecho en FE2]
- Cliente: `MisCitas`/`TarjetaCita` abren `<HistoriaPanel cita={cita} soloLectura />` en un `Modal` (con la cita COMPLETADA); para el cliente el panel ya muestra «El veterinario aún no registró el diagnóstico.» y NO muestra «Consultas anteriores». La página `HistorialMascota` puede reutilizar `<HistorialLista mascotaId={id} />` (sin `excluirCitaId`); su estado vacío dice «Sin consultas anteriores». [hecho en FE2]
- `HistoriaPanel` muestra «Registrar historia» / «Editar historia» él mismo (con `utils/historia`); tras guardar actualiza su estado local sin recargar. `CitaDetalle` no necesita gestionar el formulario.
- `cambiarPassword({ passwordActual, passwordNueva })` ya está en `services/authService.js` (PATCH `/auth/password`); un 400 `VALIDATION_ERROR` trae `details` con `campo` `passwordActual` o `passwordNueva` (usar `useMutation().erroresCampo`).
- `ProximamenteCard`: queda solo con «chat» (FE2). [hecho en FE2]
- Informativo: `HistoriaPanel` solo pide `GET /mascotas/:id/historial` al abrir «Consultas anteriores» (no antes). La prueba del `<details>` depende de que jsdom dispare `toggle` al pulsar el `<summary>`; funciona con jsdom 25.

## Equipo e historia (FE2)

FE2 enlaza las piezas de la FE1 y añade el cambio de contraseña. Sin cambios en `backend/`, `.env`, dependencias ni `utils/accionesCita.js`. Se contrastaron los contratos de la FE1 con `backend/src/modules/{veterinarios,historias,auth}`: **sin diferencias** (campos, códigos, `details.citasPendientes`, mensajes de `passwordActual`/`passwordNueva`, `meta.total`, `editableHasta` exclusivo y `veterinario.id`/`mascota.id` en toda respuesta de cita).

- Hecho: rutas `/panel/equipo` (guard ADMIN), `/panel/password` (todo el personal), `/cuenta/password` y `/cuenta/mascotas/:id/historial` (CLIENTE) en `AppRouter.jsx`; enlaces «Equipo» (entre Servicios y Marca, solo admin) y «Contraseña» en `StaffLayout`; acceso «Equipo» en `Dashboard`; `ProximamenteCard` solo con «el chat»; sección «Historia clínica» en `CitaDetalle`; «Ver diagnóstico» en `TarjetaCita`/`MisCitas`; enlace «Historial» en `MisMascotas`; páginas `HistorialMascota` y `comun/CambiarPassword` con `CambiarPasswordForm`.
- Decisión: en `ClienteLayout`, «Contraseña» está en la barra superior desde `md` y, en móvil, como enlace con icono y texto en la cabecera (junto al logo), no en la barra inferior (se queda en 4 elementos). Cubierto en `ClienteLayout.test.jsx`. [verificar visualmente a 375 px]
- Decisión: `StaffLayout` añade `overflow-y-auto` al drawer y a la barra lateral (ahora son 7 enlaces para el admin y podían no caber en pantallas bajas).
- Decisión: `HistorialMascota` pide la mascota (`GET /mascotas/:id`) y el historial a la vez; si la mascota da 404 muestra «No encontramos a esa mascota» con enlace de vuelta y no monta el historial.
- Los tests de `Agenda`, `CitasClinica` y `CitaDetalle` mockean ahora `historiaService` (el detalle pide la historia al mostrar la sección con la cita EN_CURSO/COMPLETADA); `AppRouter.test.jsx` mockea también `citaService`, `mascotaService`, `veterinarioService` e `historiaService` para no salir a la red.
- Límite documentado: el SUPER_ADMIN no tiene pantalla de cambio de contraseña (`SuperAdminLayout` sin cambios; no existe `/superadmin/password`). El endpoint sí lo admite.
- Verificación en navegador pendiente (la hace quien integra, con `postman:fake` en el 3100 y `dev:fake` en el 5173): flujo completo del plan §8 (admin crea/edita/desactiva veterinario con y sin citas pendientes; el vet nuevo entra y cambia su contraseña; el vet registra y edita la historia y completa la cita; el admin la ve en solo lectura; el cliente ve «Ver diagnóstico» y el historial de Firulais); foco y teclado del modal de diagnóstico; maquetación a 375 px de `CitaDetalle` con la sección de historia (el modal pasa a tamaño `lg` desde `sm`), del formulario de contraseña y del enlace de la cabecera móvil del cliente; que el desplegable «Consultas anteriores» (`<details>`) se comporte igual en el navegador que en jsdom. [verificar en integración]

## Chatbot (F9-F10)

Hook, servicio, utilidades y socket falso del chat (`utils/chat.js`, `services/chatService.js`, `hooks/useChat.js`, `test/socketFalso.js` + tests). Sin tocar archivos compartidos.

- `context/AuthContext.jsx`: los avisos de sesión (`MSG_EXPIRADA`, `MSG_SUSPENDIDA`) no se exportan, así que `utils/chat.js` repite los textos como `MSG_SESION_EXPIRADA` y `MSG_CLINICA_SUSPENDIDA`. Si se cambian en AuthContext hay que cambiarlos también ahí (o exportarlos desde AuthContext y reutilizarlos). [pendiente, opcional]
- `package.json`: `socket.io-client` quedó como `^4.8.4` (la versión que resolvió npm, compatible con el `^4.8.1` del plan). [informativo]
- Decisión local: `mensajeErrorChat(code, detalles?)` admite un segundo parámetro opcional (`{ reintentarEnSeg }`) para el aviso de DEMASIADOS_MENSAJES, y conoce además `TIMEOUT` y `SIN_RED` (errores REST/ack). `useChat` añade `puedeReintentar` y `reintentar()` a la API del plan. [informativo]
- La conexión con `clinicaSlug` falsy envía `auth.clinicaSlug: undefined` y el payload sin `clinicaSlug` (el esquema del backend es `.strict()` y `optional`, no `nullable`).
- Verificación pendiente en navegador (la hace quien integra el widget): reconexión real (parar y rearrancar el servidor), paso a respaldo, 429 y 6 pestañas (plan §9).

## Chatbot (F11-F12)

`ChatWidget` y `ChatMensaje` (`components/chat/`) montados en `ClienteLayout`, `ClinicaLayout` (con el `slug` de la URL) y `StaffLayout`. Sin tocar `AppRouter`, SuperAdmin/Auth/Public, hooks/servicios/utils del chat, `package.json`, `.env` ni `backend/`.

- Decisión: el widget se carga con `React.lazy` + `<Suspense fallback={null}>` en los tres layouts (los layouts están en el chunk inicial y, sin lazy, arrastrarían `socket.io-client`). Resultado del build: chunk inicial 46,88 kB → 47,40 kB (gzip 14,44 → 14,53); el widget va en su propio chunk (~56 kB, 18,5 kB gzip). Consecuencia: en las pruebas de layout el botón aparece tras `await screen.findByRole(...)`.
- Decisión: el panel solo se monta cuando está abierto (no `hidden`: la clase `flex` de Tailwind anularía el atributo). El borrador del campo se conserva en el widget al cerrar y reabrir; el historial vive en `useChat`.
- Decisión: el panel usa `z-50` (el botón `z-40`, como en el plan) para cubrir la barra inferior del cliente y la cabecera del personal en móvil; el drawer del personal (`z-50`) queda por encima del botón.
- Decisión: el botón «Reconectar» se ofrece en `sin_conexion` **y** en `respaldo` (el plan solo lo pedía en `sin_conexion`; `useChat.reconectar()` reabre el socket desde ambos). El botón de cerrar del panel se llama «Cerrar chat» para no duplicar el nombre «Cerrar asistente» del botón flotante.
- Decisión: «Reintentar» sale en los mensajes de sistema con `error.reintentable` mientras no haya un envío en vuelo.
- Límite conocido (accesibilidad): el panel no es modal (`aria-modal` ausente, sin trampa de foco): en escritorio es una tarjeta no bloqueante; en móvil ocupa toda la pantalla pero Tab aún puede llegar a la página de detrás. Si hiciera falta, usar `useTrampaFoco` solo por debajo de `sm`.
- Límite conocido (maquetación): el botón flotante (`bottom-20` en móvil, `md:bottom-6`) puede tapar el final de contenido a la derecha en `StaffLayout` y `ClinicaLayout` (sin barra inferior); no se añadió padding a los `main` por no ser alcance de esta fase. [verificar visualmente a 375 px]
- `ProximamenteCard` (`pages/staff/Dashboard`) sigue diciendo «Próximamente: el chat», que ya no es cierto; no se tocó por estar fuera de los archivos permitidos. [pendiente: quitar o reformular]
- Nuevo test: `layouts/ClinicaLayout.test.jsx` (no existía). Los tests de `ClienteLayout` y `StaffLayout` ganaron un `vi.mock('socket.io-client')` defensivo y casos del asistente. La ausencia en SuperAdmin/Auth/Public se prueba en `ChatWidget.test.jsx`.
- Informativo: con `vitest run` y el paralelismo por defecto, bajo CPU saturada (otros agentes ejecutando suites a la vez) fallaron por tiempo de espera, de forma intermitente y en archivos ajenos al chat (`ClinicaForm`, `AppRouter`, `sesion`), 2 a 6 tests; la suite completa pasó con el paralelismo por defecto en las otras ejecuciones y limitada a 4 workers (`--poolOptions.forks.minForks=1 --poolOptions.forks.maxForks=4 --poolOptions.threads.minThreads=1 --poolOptions.threads.maxThreads=4`) dos veces seguidas.
- Verificación pendiente en navegador (la hace quien integra, con `postman:fake` en el 3100 y `dev:fake` en el 5173): cliente en `/c/patitas-felices` (servicios con precios, «Reservar cita» que cierra el panel en móvil, mascotas, consulta médica con descargo), vet en `/panel` (próxima cita), maquetación a 375 px (botón sobre la barra inferior del cliente y sin tapar el drawer del personal; panel a pantalla completa con teclado virtual), marca blanca (color de la clínica en botón, burbujas y chips), parar el servidor → «Reconectando…» y «Modo de respaldo», rearrancar y «Reconectar»/«Reintentar», 21 mensajes en un minuto → aviso 429, 6 pestañas → la sexta pasa a respaldo. [verificar en integración]
