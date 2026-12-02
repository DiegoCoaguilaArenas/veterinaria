'use strict';

// Sección 11 — Frontend React: rutas, consumo de la API, búsqueda, marca y plantillas, solicitudes, chat, accesibilidad y rendimiento.

const { h1, h2, parrafo, lista, tabla, capturaRecuadro, refTabla } = require('../util');
const d = require('../datos');
const d2 = require('../datos2');

const f = d2.frontend;
const e = (s) => `\`${s}\``;
const v = d.version;

module.exports = [
  h1('Interfaz de usuario en React'),

  h2('Estructura y mapa de rutas'),
  parrafo(
    `La interfaz es una aplicación de una sola página con **React ${v('frontend', 'react').declarada}**, JavaScript, Vite ${v('frontend', 'vite').declarada}, Tailwind CSS y react-router ${v('frontend', 'react-router-dom').declarada}. ` +
      `El mapa de rutas está en \`frontend/src/router/AppRouter.jsx\`: la ${refTabla('rutas')} lista las 19 pantallas, cada una cargada bajo demanda con \`React.lazy\`. ` +
      'El guard `ProtectedRoute` redirige al login (con la ruta de retorno) si no hay sesión y a `/403` si el rol no está permitido; `SoloInvitados` impide ver el login a quien ya inició sesión.',
    { keepNext: true }
  ),
  ...tabla({
    clave: 'rutas',
    titulo: 'Mapa de rutas de la aplicación React.',
    fuente: 8,
    columnas: [
      { t: 'Ruta', w: 31 },
      { t: 'Pantalla', w: 31 },
      { t: 'Acceso', w: 20 },
      { t: 'Marca', w: 18 },
    ],
    filas: [
      [e('/'), 'Buscador de clínicas por necesidad y cercanía', 'Público', 'Neutra'],
      [`${e('/login')}, ${e('/registro')}`, 'Inicio de sesión y registro de cliente', 'Solo sin sesión', 'Neutra'],
      [e('/c/:slug'), 'Ficha pública de la clínica (3 plantillas)', 'Público', 'De la clínica (slug)'],
      [e('/c/:slug/reservar'), 'Asistente de reserva (6 pasos; envía una solicitud)', 'CLIENTE', 'De la clínica (slug)'],
      [`${e('/cuenta/citas')}, ${e('/cuenta/mascotas')}`, 'Mis citas (con solicitudes) y mis mascotas', 'CLIENTE', 'Neutra'],
      [`${e('/c/:slug/tienda')}, ${e('/c/:slug/adopcion')}, ${e('/c/:slug/consejos')}`, 'Pestañas Tienda (carrito), Adopción y Consejos (recomendaciones por especie) de la ficha', 'Público; CLIENTE para pedir', 'De la clínica (slug)'],
      [`${e('/adopcion')}, ${e('/adopcion/:id')}`, 'Catálogo global de mascotas en adopción y su detalle con galería', 'Público', 'Neutra'],
      [`${e('/cuenta/pedidos')}, ${e('/cuenta/adopciones')}, ${e('/cuenta/favoritos')}`, 'Mis pedidos, mis solicitudes de adopción y mis favoritos', 'CLIENTE', 'Neutra'],
      [`${e('/panel/productos')}, ${e('/panel/pedidos')}`, 'Inventario con imágenes; bandeja de pedidos (confirmar, rechazar, entregar; vencidos)', 'ADMIN_CLINICA, VETERINARIO (inventario solo lectura)', 'De la clínica (JWT)'],
      [`${e('/panel/adopciones')}, ${e('/panel/solicitudes-adopcion')}`, 'Mascotas en adopción con fotos; bandeja de solicitudes de adopción', 'ADMIN_CLINICA, VETERINARIO', 'De la clínica (JWT)'],
      [e('/cuenta/mascotas/:id/historial'), 'Historial clínico de la mascota', 'CLIENTE', 'Neutra'],
      [`${e('/panel')}, ${e('/panel/servicios')}`, 'Resumen del panel; catálogo de servicios', 'ADMIN_CLINICA, VETERINARIO', 'De la clínica (JWT)'],
      [`${e('/panel/agenda')}, ${e('/panel/solicitudes')}`, 'Agenda con calendario compacto, horario sombreado y «Nueva cita»; bandeja de solicitudes de reserva', 'ADMIN_CLINICA, VETERINARIO', 'De la clínica (JWT)'],
      [`${e('/panel/horario')}, ${e('/panel/recomendaciones')}`, 'Horario de atención (semana tipo y fechas especiales); recomendaciones por especie', 'ADMIN_CLINICA, VETERINARIO', 'De la clínica (JWT)'],
      [`${e('/panel/citas')}, ${e('/panel/equipo')}, ${e('/panel/marca')}`, 'Citas, equipo y marca (logo, plantilla, especialidades)', 'ADMIN_CLINICA', 'De la clínica (JWT)'],
      [`${e('/cuenta/password')}, ${e('/panel/password')}`, 'Cambio de contraseña', 'CLIENTE; personal', 'Neutra; de la clínica'],
      [e('/superadmin/clinicas'), 'Gestión de clínicas', 'SUPER_ADMIN', 'Neutra'],
      [`${e('/403')}, ${e('*')}`, 'No autorizado; no encontrado', 'Público', 'Neutra'],
    ],
    origen: 'frontend/src/router/AppRouter.jsx.',
  }),

  h2('Consumo de la API: servicios, hooks e interceptores'),
  parrafo(
    'Todas las peticiones salen de un único cliente **Axios** (`frontend/src/services/api.js`) con la URL base de `VITE_API_URL` (incluye `/api`) y un tiempo máximo de 15 segundos. ' +
      'Las pantallas no llaman a Axios: usan una capa de servicios por recurso (`authService`, `clinicaService`, `servicioService`, `veterinarioService`, `mascotaService`, `citaService`, `historiaService`, `pacienteService` y `chatService`) ' +
      'que devuelven el contenido de `data` del sobre (el logo se envía como `FormData`). Lo transversal lo resuelven los interceptores y los hooks:',
    { keepNext: true, despues: 60 }
  ),
  ...lista([
    '**Petición:** adjunta `Authorization: Bearer <token>`; el token se guarda en `localStorage`, con respaldo en memoria si el navegador lo bloquea.',
    '**Respuesta:** ante un 401, o un 403 `CLINICA_SUSPENDIDA`, con sesión activa, limpia la sesión y vuelve al login; en login y registro un 401 es un error del formulario, y un 429 `DEMASIADOS_INTENTOS` muestra el mensaje del servidor.',
    '**Errores y hooks:** `extraerError` normaliza cualquier fallo a `{ mensaje, codigo, detalles, status }` y `detallesPorCampo` lo convierte en mensajes por campo; `useFetch` y `useMutation` gestionan carga, cancelación y cambios; `useConfirmacion` convierte un diálogo en una promesa (`if (await confirmar({...}))`).',
  ]),

  h2('Búsqueda de clínicas por necesidad'),
  parrafo(
    'La portada permite describir la necesidad con palabras propias («¿Qué necesita tu mascota?») o elegir chips con las 18 etiquetas del catálogo (`GET /public/etiquetas`). El servidor la interpreta con un diccionario determinista y la interfaz muestra lo que entendió («Entendimos: …», con chips quitables). ' +
      'Cada resultado indica por qué aparece («Se especializa en …» u «Ofrece el servicio …»); sin interpretación hay un estado vacío con sugerencias, y se aclara que es una sugerencia de especialidad, no un diagnóstico.'
  ),
  ...capturaRecuadro(5, 'Buscador por necesidad en un móvil (ancho de 375 px): campo «¿Qué necesita tu mascota?», chips, línea «Entendimos» y resultados con insignias y distancia', { altoCm: 1.2 }),

  h2('Marca blanca, logo y plantillas de la ficha'),
  parrafo(
    'Cada clínica define sus colores, su logo y el diseño de su ficha, y la interfaz los aplica sin recompilar. `TenantProvider` resuelve la clínica activa por el `slug` de la URL (público y clientes), por el JWT (personal, `GET /clinicas/mia`) o con un tema neutro; ' +
      '`aplicarTema` escribe las variables CSS `--color-primary`, `--color-on-primary`, `--color-secondary` y `--color-on-secondary`, que Tailwind consume como `rgb(var(--color-primary) / <alpha-value>)`, y el color del texto sobre cada color de marca se calcula por luminancia (criterio WCAG). ' +
      'El logo es un archivo subido (`LogoUploader`, con vista previa y confirmación) o una URL externa, y `logoDeClinica` da prioridad al subido. ' +
      `La ${refTabla('plantillas')} resume las tres plantillas que se eligen con \`SelectorPlantilla\`: cada una es un componente con \`React.lazy\` que comparte el hook \`useFichaClinica\`, así que solo se descarga la que se muestra. Las especialidades (hasta 5) se editan con \`SelectorEspecialidades\`.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'plantillas',
    titulo: 'Plantillas de la ficha pública.',
    fuente: 8,
    columnas: [
      { t: 'Plantilla', w: 22 },
      { t: 'Concepto', w: 78 },
    ],
    filas: [
      ['`CLASICA` «Consultorio»', 'Una columna, tipografía sin serifa y densidad media: la ficha de siempre, ordenada. Es la opción por defecto.'],
      ['`EDITORIAL` «Cercana»', 'Cabecera a todo ancho con el color de la clínica y logo grande, titulares con serifa, mucho aire, bloque de especialidades y botón de reserva fijo en el móvil.'],
      ['`MOSAICO` «Panel»', 'Paneles compactos de alta densidad (contacto, cómo llegar, especialidades, servicios por etiqueta) y reserva fija en una columna lateral en pantallas grandes.'],
    ],
    origen: 'frontend/src/components/ficha y frontend/src/utils/plantillas.js; tamaños de cada bloque en la ' + refTabla('tamanos') + '.',
  }),
  ...capturaRecuadro(6, 'Dos fichas públicas de clínicas distintas (por ejemplo patitas-felices y wasi-mascotas) con marcas y plantillas diferentes: colores, logotipo y diseño', { altoCm: 1.2 }),

  h2('Solicitudes de reserva, citas del personal y agenda'),
  parrafo(
    'El cliente reserva con un **asistente de seis pasos** (servicio, veterinario, mascota, fecha y hora, modalidad y confirmación) fijado a la clínica de la URL; el último botón dice «Enviar solicitud», porque la clínica responde después. En «Mis citas» una solicitud aparece como «Esperando confirmación» o «Vista por la clínica», una rechazada muestra su motivo y una cita creada por la clínica lleva la insignia «Programada por la clínica». ' +
      'Un `HORARIO_NO_DISPONIBLE` (409) conserva la selección y vuelve al paso de fecha y hora; `SERVICIO_INACTIVO`, `VETERINARIO_INVALIDO` o `MASCOTA_NO_ENCONTRADA` vuelven al paso correspondiente y recargan la lista. El asistente consulta el **horario del veterinario** elegido en la fecha elegida (`useDisponibilidad`): las horas fuera de su horario o que chocan con una cita confirmada se deshabilitan según la duración del servicio, un día sin atención lo explica, y un `FUERA_DE_HORARIO` (422) vuelve al paso de fecha y hora; si la consulta falla se ofrecen todas las horas y el servidor decide.'
  ),
  ...capturaRecuadro(7, 'Asistente de reserva en el paso de fecha y hora tras un intento que devuelve 409 HORARIO_NO_DISPONIBLE, con el aviso «Ese horario ya está ocupado»', { altoCm: 1.2 }),
  parrafo(
    'Para el personal, `SolicitudesProvider` consulta `GET /citas/solicitudes/resumen` cada 60 segundos (sondeo; se **pausa con la pestaña oculta** y se refresca al recuperar el foco) y muestra una insignia en «Solicitudes». ' +
      'La bandeja (`/panel/solicitudes`) etiqueta cada solicitud como «Nueva», «En conflicto» o «Vencida»; abrirla la marca como leída (solo el veterinario asignado), **aceptar** pide confirmación con un resumen y **rechazar** exige un motivo de 5 a 500 caracteres; ante un 409 se avisa y se recarga. ' +
      '`NuevaCitaStaff` programa una cita confirmada en **siete pasos** (paciente —con búsqueda por correo exacto—, mascota, servicio, veterinario, fecha y hora, modalidad y motivo, y resumen); si la hora queda **fuera del horario** del veterinario, al avanzar sale una ventana emergente «Fuera de horario» que el usuario debe confirmar, y el resumen lo recuerda.'
  ),
  parrafo(
    'La **agenda** usa **FullCalendar** en español, con vista de día en pantallas pequeñas y de semana desde 768 px. Cada cita lleva el **icono de su servicio** (22 iconos de una lista blanca igual a la del backend), el nombre de la mascota, un color según el estado y un icono de vídeo si es virtual; ' +
      'las canceladas aparecen tachadas y las solicitudes pendientes y rechazadas quedan fuera (viven en la bandeja). Las acciones sobre una cita se abren en un detalle y solo se ofrecen las que el rol y la transición permiten. El calendario es **compacto** (franjas de 28 px en lugar de 44 px, una altura de 62 % de la pantalla, citas cortas con solo icono y mascota, y la barra de controles en una fila a 375 px) y **sombrea lo que queda fuera del horario** del veterinario (el propio, o el filtrado por el administrador); las fechas especiales no se dibujan en el calendario. ' +
      'La pantalla «Horario» edita la semana tipo (hasta dos bloques por día) y las fechas especiales (día libre u horario distinto), con validación local y la opción de quitar todo el horario, y «Recomendaciones» permite escribir, editar, ocultar y borrar consejos por especie (las ajenas son de solo lectura salvo para el administrador). ' +
      'En la ficha pública, la pestaña **«Consejos»** muestra las recomendaciones activas con filtros por tipo de animal y tema, paginación y el aviso «Información general de la clínica; no reemplaza una consulta veterinaria», sin el autor, y las cuatro pestañas caben a 375 px.'
  ),
  ...capturaRecuadro(8, 'Agenda del veterinario en vista semanal con citas de distintos servicios (iconos), estados (colores) y una cita virtual', { altoCm: 1.2 }),
  ...capturaRecuadro(9, 'Panel del super administrador (/superadmin/clinicas): listado de clínicas con su estado y formulario de alta o suspensión', { altoCm: 1.2 }),

  h2('Asistente de chat'),
  parrafo(
    'El **widget de chat** es un botón flotante en la cuenta del cliente, en la ficha de cada clínica y en el panel del personal; no se pinta sin sesión, usa los colores de marca y es un bloque aparte con conexión perezosa (el socket se abre al desplegar el panel). ' +
      'El hook `useChat` mantiene el estado de la conexión (conectando, conectado, reconectando, **modo de respaldo** y sin conexión), espera la confirmación de cada mensaje hasta 8 segundos y ofrece «Reintentar»; tras tres errores de conexión que no sean de autenticación (o si el servidor rechaza por exceso de conexiones) ' +
      'pasa al **respaldo REST** (`POST /chatbot/mensajes`) sin que el usuario lo note. Conserva como máximo 100 mensajes en el navegador y pinta todo como texto plano.'
  ),
  ...capturaRecuadro(10, 'Widget de chat abierto respondiendo a una pregunta (por ejemplo «¿Qué servicios ofrecen?») con el indicador de estado «Conectado»', { altoCm: 1.2 }),

  h2('Estados de la interfaz y accesibilidad'),
  parrafo(
    'Cada listado y formulario gestiona los cuatro estados del enunciado: **carga** (spinner o esqueleto), **éxito** (avisos emergentes con `aria-live`), **error** (componente con botón de reintento y mensajes por campo) y **ausencia de resultados** (estado vacío con una acción). ' +
      'En accesibilidad: la insignia de solicitudes anuncia con `aria-live="polite"` solo cuando el número de solicitudes sin leer **sube**; los diálogos de confirmación usan `role="dialog"` o `"alertdialog"` con `aria-describedby`, ' +
      'foco inicial en «Volver» —la opción segura—, trampa de foco, cierre con Escape y devolución del foco; hay un enlace para saltar al contenido, cargas con `role="status"` y errores de campo con `role="alert"`.'
  ),

  h2('Confirmación previa de acciones'),
  parrafo(
    `La ${refTabla('confirmaciones')} resume las acciones que cambian datos personales o son difíciles de deshacer: todas piden confirmación con un resumen de lo que se enviará (\`ConfirmDialog\` y \`useConfirmacion\`; en la primera versión varios formularios guardaban sin preguntar). ` +
      'Quedan sin diálogo, a propósito y para evitar la fatiga de confirmaciones, las acciones reversibles o de rutina: activar o desactivar un servicio, iniciar o completar una consulta y marcar una solicitud como leída.',
    { keepNext: true }
  ),
  ...tabla({
    clave: 'confirmaciones',
    titulo: 'Acciones con confirmación previa.',
    fuente: 8,
    columnas: [
      { t: 'Ámbito', w: 18 },
      { t: 'Acciones que piden confirmación', w: 82 },
    ],
    filas: [
      ['Solicitudes y citas', 'Aceptar una solicitud (resumen de mascota, servicio y fecha); rechazarla (con motivo); programar una cita del personal; cancelar una solicitud o una cita; marcar «no asistió»; enviar la solicitud en el último paso de la reserva.'],
      ['Pacientes', 'Buscar un cliente por correo exacto (el correo se muestra enmascarado en el diálogo).'],
      ['Cuenta del cliente', 'Registrarse; cambiar la contraseña (el diálogo nunca la muestra); crear, editar y eliminar una mascota.'],
      ['Clínica', 'Guardar la marca (contacto, colores y plantilla); subir, reemplazar y eliminar el logo; crear, editar, desactivar y reactivar un veterinario; eliminar un servicio; registrar o corregir una historia clínica.'],
      ['Super administrador', 'Crear una clínica con su administrador; suspender o reactivar una clínica.'],
    ],
    origen: 'frontend/src (useConfirmacion y ConfirmDialog) y docs/PLAN_MEJORAS.md.',
  }),

  h2('Rendimiento y calidad'),
  parrafo(
    `Se combinan la carga bajo demanda de cada pantalla y dos bloques manuales en \`vite.config.js\`: \`vendor\` (react, react-dom, react-router y axios) y \`fullcalendar\`, que solo descarga la agenda; las plantillas de la ficha y el panel de marca también son bloques propios. La ${refTabla('tamanos')} muestra los tamaños comprimidos de la compilación de producción.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'tamanos',
    titulo: 'Tamaño comprimido (gzip) de los bloques de la compilación de producción.',
    fuente: 8,
    columnas: [
      { t: 'Bloque', w: 34 },
      { t: 'Tamaño (kB gzip)', w: 24, a: 'centro' },
      { t: 'Cuándo se descarga', w: 42 },
    ],
    filas: [
      ['Código inicial (aplicación, bibliotecas y estilos)', `≈ ${f.chunkInicialKbGzip} (índice ${f.desglose.index} + vendor ${f.desglose.vendor} + CSS ${f.desglose.css})`, 'Siempre, en la primera visita'],
      ['Widget de chat', `≈ ${f.chatKbGzip}`, 'Al entrar a una pantalla con sesión que lo incluye'],
      ['FullCalendar', `≈ ${f.fullcalendarKbGzip}`, 'Solo al abrir la agenda del panel'],
      ['Panel de marca / Agenda / Buscador / Solicitudes', `${f.chunks.marca} / ${f.chunks.agenda} / ${f.chunks.buscador} / ${f.chunks.solicitudes}`, 'Al abrir esas pantallas (React.lazy)'],
      ['Horario / Recomendaciones (panel)', `${f.chunks.horario} / ${f.chunks.recomendaciones}`, 'Al abrir esas pantallas del personal (React.lazy)'],
      ['Plantillas: Consultorio / Cercana / Panel', `${f.chunks.clasica} / ${f.chunks.editorial} / ${f.chunks.mosaico}`, 'Solo la plantilla de la clínica que se visita'],
    ],
    origen: `salida de vite build y frontend/vite.config.js (medido el ${d2.FECHA}).`,
  }),
  parrafo(
    `La calidad estática se controla con ESLint (\`--max-warnings 0\`, ${f.lintAvisos} avisos) y las ${f.tests} pruebas de Vitest en ${f.archivosTest} archivos (sección 10). El diseño es ~mobile first~, pero solo la bandeja de solicitudes y las tres plantillas se revisaron a 375 px (sección 10).`
  ),
];
