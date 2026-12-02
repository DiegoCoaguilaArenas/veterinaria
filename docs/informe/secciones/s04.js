'use strict';

// Sección 4 — Objetivos y alcance.

const { h1, h2, parrafo, lista, listaNumerada, tabla, refTabla } = require('../util');
const d = require('../datos');

const op = d.operacionesPorTag;
const totalOp = Object.values(op).reduce((s, n) => s + n, 0);
if (totalOp !== d.openapi.operaciones) {
  throw new Error(`datos.js: las operaciones por módulo suman ${totalOp}, no ${d.openapi.operaciones}`);
}

module.exports = [
  h1('Objetivos y alcance'),

  h2('Objetivo general'),
  parrafo(
    'Desarrollar e integrar **Clinipet**, una plataforma web multi-clínica para la gestión de citas veterinarias, mediante una API REST ' +
      'propia (Node.js y Express), persistencia en PostgreSQL con Prisma ORM y una interfaz React que consuma esos servicios, ' +
      'aplicando criterios de seguridad, documentación, pruebas y despliegue.'
  ),

  h2('Objetivos específicos'),
  ...listaNumerada([
    'Traducir el problema de la gestión de citas veterinarias en requerimientos funcionales y no funcionales (sección 5) y diseñar la arquitectura, el modelo de datos y la estructura modular del backend (secciones 6 y 7).',
    `Implementar las ${d.openapi.operaciones} operaciones REST y las reglas de negocio del dominio, con persistencia y migraciones versionadas en PostgreSQL y Prisma (secciones 7 y 8).`,
    'Incorporar validaciones con Zod, manejo centralizado de errores, autenticación con JWT y autorización por roles (secciones 8 y 9).',
    'Documentar la API con OpenAPI y Swagger UI y probarla con Postman, Newman, Jest y Supertest (sección 10).',
    'Construir una interfaz React que consuma la API propia, con gestión de sesión y de los estados de carga, éxito, error y ausencia de resultados (sección 11).',
    'Preparar el despliegue y exponer con honestidad los resultados y las limitaciones (secciones 12 y 13).',
  ]),

  h2('Alcance del sistema'),
  parrafo(
    `El sistema comprende los módulos de la ${refTabla('modulos')}, que suman las ${totalOp} operaciones REST. ` +
      'El asistente virtual ofrece además un canal en tiempo real con Socket.io (espacio `/chat`), que no figura en OpenAPI porque no describe WebSockets.',
    { keepNext: true }
  ),
  ...tabla({
    clave: 'modulos',
    titulo: 'Módulos funcionales del backend y número de operaciones.',
    fuente: 8.5,
    columnas: [
      { t: 'Módulo (etiqueta OpenAPI)', w: 21 },
      { t: 'Funcionalidad', w: 70 },
      { t: 'Ops.', w: 9, a: 'centro' },
    ],
    negritaPrimera: true,
    filas: [
      ['Sistema', 'Comprobación de vida (`/health`).', String(op['Sistema'])],
      ['Autenticación', 'Registro de clientes, inicio de sesión, perfil y cambio de contraseña, con límite de intentos.', String(op['Autenticación'])],
      ['Clínicas', 'Clínica propia, marca blanca, logotipo subido, especialidades (máx. 5); alta, listado y suspensión por el super administrador.', String(op['Clínicas'])],
      ['Veterinarios', 'Equipo de la clínica: alta, consulta, edición y baja lógica.', String(op['Veterinarios'])],
      ['Servicios', 'Catálogo con iconos, etiqueta de búsqueda, duración y precio.', String(op['Servicios'])],
      ['Catálogo público', 'Clínicas cercanas, búsqueda por necesidad, etiquetas, ficha, logotipo, servicios y veterinarios activos (sin autenticación).', String(op['Catálogo público'])],
      ['Mascotas', 'Registro y gestión de las mascotas del cliente; lectura restringida para el personal.', String(op['Mascotas'])],
      ['Citas', 'Solicitud del cliente o cita del personal, bandeja y contador, aceptar o rechazar, listado por rol, máquina de estados y videollamada.', String(op['Citas'])],
      ['Pacientes', 'Clientes de la clínica con correo enmascarado y búsqueda por correo exacto.', String(op['Pacientes'])],
      ['Productos', 'Tienda de la clínica: catálogo con imagen, stock y categoría (gestión del personal) y catálogo público.', String(op['Productos'])],
      ['Pedidos', 'Pedido de recojo y pago en la clínica: crear, listar por rol, aceptar, preparar, entregar, rechazar o cancelar, con descuento de stock.', String(op['Pedidos'])],
      ['Adopciones', 'Mascotas en adopción con hasta 4 fotos, gestión del personal y catálogo público.', String(op['Adopciones'])],
      ['Solicitudes de adopción', 'Solicitud del cliente, bandeja del personal, aprobar o rechazar con motivo y alta de la mascota del adoptante.', String(op['Solicitudes de adopción'])],
      ['Favoritos', 'Clínicas favoritas del cliente (listar, agregar y quitar).', String(op['Favoritos'])],
      ['Disponibilidad', 'Horario de cada veterinario (semana tipo y fechas especiales) y consulta pública de su disponibilidad por fecha.', String(op['Disponibilidad'])],
      ['Recomendaciones', 'Consejos por especie y categoría que escribe el personal (el veterinario edita los suyos, el administrador todos) y su listado público sin autor.', String(op['Recomendaciones'])],
      ['Historia clínica', 'Historia de cada cita e historial de cada mascota, con permisos por rol.', String(op['Historia clínica'])],
      ['Chatbot', 'Asistente de preguntas frecuentes por REST (bienvenida y mensajes) y en tiempo real.', String(op['Chatbot'])],
      ['**Total**', '', `**${totalOp}**`],
    ],
  }),

  parrafo(
    'En el **frontend**, el alcance por rol es: **público**, buscador de clínicas por cercanía y necesidad, ficha en una de tres plantillas con las pestañas Información, Tienda, Adopción y Consejos (recomendaciones por especie), inicio de sesión y registro; **cliente**, asistente de reserva que envía una solicitud, «Mis citas» (respuesta o motivo de rechazo, cancelar, enlace de videollamada), «Mis mascotas» y su historial clínico, carrito y «Mis pedidos», «Mis solicitudes de adopción» y «Mis favoritos»; ' +
      '**veterinario y administrador**, bandeja de solicitudes con contador, agenda en calendario, «Nueva cita» para sus pacientes, historia clínica, bandeja de pedidos y de solicitudes de adopción (con indicador de vencidos), gestión de productos y de mascotas en adopción con fotos, su **horario de atención** y las **recomendaciones por especie** (el administrador añade servicios, equipo y marca y edita el horario de cualquier veterinario); **super administrador**, alta, suspensión y reactivación de clínicas; y, para cliente y personal, el asistente virtual (widget de chat). Las acciones con datos personales o irreversibles piden confirmación.'
  ),

  h2('Fuera del alcance'),
  parrafo('Por decisión de diseño o falta de tiempo, **no** forman parte de esta entrega:', { keepNext: true, despues: 60 }),
  ...lista([
    'Refresh token, recuperación de contraseña por correo, envío de correos y notificaciones ~push~; los avisos de solicitudes, pedidos y adopciones se actualizan por sondeo cada 60 s; no hay expiración automática (los pedidos y solicitudes sin respuesta solo se marcan como vencidos y el personal los cierra).',
    'Reserva con huecos calculados por el servidor: cada veterinario define su horario (semana tipo y fechas especiales, en la zona horaria fija America/Lima, sin zona por clínica) y la API valida que la solicitud del cliente quepa en él, pero no calcula ni reserva huecos: la interfaz combina los bloques y los tramos ocupados que devuelve la consulta pública. Tampoco hay descansos recurrentes ni días festivos automáticos.',
    'Edición de imágenes (el logotipo, las imágenes de producto y las fotos de adopción se suben tal cual: PNG, JPG o WebP de hasta 1 MiB), adjuntos en la historia clínica, versionado, auditoría, firma digital y cifrado en reposo.',
    'Borrado físico (las bajas son lógicas), edición de las coordenadas de una clínica y paginación de los listados (devuelven todo con el total en `meta`; la búsqueda cercana se limita a 50 resultados y 50 km).',
    'IA generativa (el asistente es un motor de reglas por palabras clave, solo en español, sin consejo médico ni conversaciones guardadas; la búsqueda por necesidad usa un diccionario cerrado de 18 etiquetas), servicio de vídeo propio (las videollamadas son enlaces a una sala de Jitsi Meet), pasarela de pagos (la tienda solo registra pedidos que se pagan y recogen en la clínica), envíos a domicilio, facturación electrónica y recordatorios automáticos.',
  ]),

  h2('Restricciones y supuestos'),
  ...lista([
    'Viabilidad dentro de las 14 sesiones de 2 horas y las 44 horas de trabajo autónomo del enunciado, con las tecnologías impuestas: JavaScript (sin TypeScript), Node.js y Express, PostgreSQL o MySQL con Prisma (el equipo eligió **PostgreSQL**), Zod, JWT y bcryptjs, Swagger/OpenAPI, Postman, Jest, Supertest y React.',
    'Sin datos estáticos que simulen la funcionalidad: la interfaz obtiene sus datos a través de la API propia.',
    'Las videollamadas usan Jitsi Meet público, sin autenticación (la privacidad de la sala se apoya en un identificador aleatorio). Los datos del `seed` y sus credenciales son públicos y solo sirven para desarrollo.',
  ]),

  h2('Organización del trabajo'),
  parrafo(
    'Las cinco fases del enunciado se documentan así: análisis y diseño (secciones 3 a 7); construcción del backend (6 y 8); seguridad y calidad (8 a 10); frontend e integración (11); y despliegue y sustentación (12 y 13).'
  ),
];
