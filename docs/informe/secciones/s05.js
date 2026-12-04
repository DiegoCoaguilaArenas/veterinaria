'use strict';

// Sección 5 — Requerimientos funcionales y no funcionales.

const { h1, h2, parrafo, tabla, nota, refTabla } = require('../util');
const d = require('../datos');

const r = d.reglas;
const e = (s) => `\`${s}\``; // endpoint en monoespaciado

// Abreviaturas de rol (las mismas de las secciones 8 y 9).
const SA = 'SA';
const AC = 'AC';
const VET = 'VET';
const CLI = 'CLI';
const TODOS = 'Todos';
const PUB = 'Público';

// [ID, descripción, rol, endpoint]; el orden es por módulo (ver el párrafo de la tabla).
const RF = [
  // Autenticación
  ['RF-01', 'Registrar un cliente (el registro público solo crea clientes).', PUB, e('POST /auth/register')],
  ['RF-02', 'Iniciar sesión y recibir un JWT junto con el perfil.', PUB, e('POST /auth/login')],
  ['RF-03', 'Consultar el perfil propio (rol y clínica leídos de la BD).', TODOS, e('GET /auth/me')],
  ['RF-04', 'Cambiar la contraseña propia.', TODOS, e('PATCH /auth/password')],
  // Catálogo público
  ['RF-05', 'Buscar clínicas activas cercanas a unas coordenadas (radio y filtro opcional por icono de servicio).', PUB, e('GET /public/clinicas/cercanas')],
  ['RF-06', 'Consultar la ficha pública de una clínica por su slug.', PUB, e('GET /public/clinicas/:slug')],
  ['RF-07', 'Listar los servicios activos de una clínica activa.', PUB, e('GET /public/clinicas/:clinicaId/servicios')],
  ['RF-08', 'Listar los veterinarios activos de una clínica activa.', PUB, e('GET /public/clinicas/:clinicaId/veterinarios')],
  // Clínicas
  ['RF-09', 'Consultar la clínica propia.', `${AC}, ${VET}`, e('GET /clinicas/mia')],
  ['RF-10', 'Editar colores, contacto y plantilla de la ficha de la clínica propia.', AC, e('PUT /clinicas/mia/marca')],
  ['RF-11', 'Listar todas las clínicas, con filtro por estado.', SA, e('GET /clinicas')],
  ['RF-12', 'Crear una clínica con su administrador inicial en una transacción.', SA, e('POST /clinicas')],
  ['RF-13', 'Suspender o reactivar una clínica.', SA, e('PATCH /clinicas/:id/estado')],
  // Veterinarios
  ['RF-14', 'Listar el equipo de veterinarios (activos e inactivos).', AC, e('GET /veterinarios')],
  ['RF-15', 'Dar de alta a un veterinario (rol y clínica salen del token).', AC, e('POST /veterinarios')],
  ['RF-16', 'Consultar un veterinario de la clínica.', AC, e('GET /veterinarios/:id')],
  ['RF-17', 'Editar un veterinario y, opcionalmente, restablecer su contraseña.', AC, e('PUT /veterinarios/:id')],
  ['RF-18', 'Desactivar o reactivar a un veterinario (baja lógica).', AC, e('PATCH /veterinarios/:id/estado')],
  // Servicios
  ['RF-19', 'Obtener la lista blanca de iconos válidos para un servicio.', TODOS, e('GET /servicios/iconos')],
  ['RF-20', 'Listar (con filtro por estado) y consultar los servicios de la clínica.', `${AC}, ${VET}`, `${e('GET /servicios')}, ${e('GET /servicios/:id')}`],
  ['RF-21', 'Crear un servicio con nombre, icono, duración, precio y etiqueta de búsqueda opcional (RF-48).', AC, e('POST /servicios')],
  ['RF-22', 'Reemplazar los datos de un servicio.', AC, e('PUT /servicios/:id')],
  ['RF-23', 'Activar o desactivar un servicio.', AC, e('PATCH /servicios/:id/estado')],
  ['RF-24', 'Eliminar un servicio que no tenga citas.', AC, e('DELETE /servicios/:id')],
  // Mascotas
  ['RF-25', 'Listar las mascotas del cliente.', CLI, e('GET /mascotas')],
  ['RF-26', 'Registrar una mascota (el dueño sale del token).', CLI, e('POST /mascotas')],
  ['RF-27', 'Consultar una mascota: el cliente, las suyas; el personal, las que tengan citas en su clínica.', `${CLI}, ${AC}, ${VET}`, e('GET /mascotas/:id')],
  ['RF-28', 'Reemplazar los datos de una mascota propia.', CLI, e('PUT /mascotas/:id')],
  ['RF-29', 'Eliminar una mascota propia que no tenga citas.', CLI, e('DELETE /mascotas/:id')],
  // Citas
  ['RF-30', 'Crear una cita validando datos y solapes: la del cliente nace PENDIENTE (solicitud); la del personal, CONFIRMADA.', `${CLI}, ${AC}, ${VET}`, e('POST /citas')],
  ['RF-31', 'Listar citas por rango de fechas, con filtros por estado y veterinario, según el rol.', TODOS, e('GET /citas')],
  ['RF-32', 'Consultar una cita con su servicio, veterinario, mascota y clínica.', TODOS, e('GET /citas/:id')],
  ['RF-33', 'Cambiar el estado de una cita según el mapa de transiciones (aceptar, rechazar, cancelar, completar…).', `${CLI}, ${AC}, ${VET}`, e('PATCH /citas/:id/estado')],
  ['RF-34', 'Iniciar la videollamada de una cita virtual y obtener su enlace.', VET, e('POST /citas/:id/iniciar-virtual')],
  // Historia clínica
  ['RF-35', 'Registrar la historia clínica de una cita (diagnóstico, receta y observaciones).', VET, e('POST /citas/:id/historia')],
  ['RF-36', 'Consultar la historia clínica de una cita según el alcance del rol.', `${AC}, ${VET}, ${CLI}`, e('GET /citas/:id/historia')],
  ['RF-37', `Corregir la historia durante las ${r.ventanaEdicionHistoriaHoras} horas posteriores a su registro.`, VET, e('PUT /citas/:id/historia')],
  ['RF-38', 'Consultar el historial de historias clínicas de una mascota.', `${AC}, ${VET}, ${CLI}`, e('GET /mascotas/:id/historial')],
  // Asistente virtual
  ['RF-39', 'Obtener la bienvenida del asistente con las sugerencias del rol.', TODOS, e('GET /chatbot/bienvenida')],
  ['RF-40', 'Enviar un mensaje al asistente y recibir su respuesta (respaldo REST).', TODOS, e('POST /chatbot/mensajes')],
  ['RF-41', 'Conversar con el asistente en tiempo real.', TODOS, `Socket.io, espacio ${e('/chat')} (${e('chat:mensaje')}, ${e('chat:bienvenida')}, ${e('chat:escribiendo')}, ${e('chat:error')})`],
  // Interfaz
  ['RF-42', 'Aplicar la marca de la clínica (colores y logotipo) según el slug de la ruta o el usuario.', TODOS, `${e('GET /public/clinicas/:slug')}, ${e('GET /clinicas/mia')}`],
  ['RF-43', 'Mantener la sesión, proteger las rutas por rol y cerrarla al expirar el token o suspenderse la clínica.', TODOS, e('GET /auth/me')],
  ['RF-44', 'Mostrar la agenda en un calendario (día o semana) con las acciones disponibles de cada cita.', `${AC}, ${VET}`, `${e('GET /citas')}, ${e('PATCH /citas/:id/estado')}`],
  // Mejoras v2 (docs/PLAN_MEJORAS.md §H)
  ['RF-45', 'Buscar clínicas por necesidad (texto libre y etiquetas), con cercanía opcional y explicación de la coincidencia.', PUB, e('GET /public/clinicas/buscar')],
  ['RF-46', 'Consultar el catálogo cerrado de etiquetas de necesidad.', PUB, e('GET /public/etiquetas')],
  ['RF-47', 'Definir las especialidades de la clínica (máximo 5, sin repetir).', AC, e('PUT /clinicas/mia/especialidades')],
  ['RF-48', 'Asignar una etiqueta de búsqueda a un servicio.', AC, `${e('POST /servicios')}, ${e('PUT /servicios/:id')}`],
  ['RF-49', 'Solicitar una cita: nace PENDIENTE, no ocupa el horario y se rechaza una duplicada de la misma mascota.', CLI, e('POST /citas')],
  ['RF-50', 'Ver la bandeja de solicitudes (nueva, en conflicto, vencida) y su contador de pendientes.', `${AC}, ${VET}`, `${e('GET /citas/solicitudes')}, ${e('GET /citas/solicitudes/resumen')}`],
  ['RF-51', 'Marcar una solicitud como leída (idempotente).', VET, e('PATCH /citas/:id/leida')],
  ['RF-52', 'Aceptar una solicitud revalidando el horario con candado (409 si ya no está libre, 422 si venció).', `${AC}, ${VET}`, `${e('PATCH /citas/:id/estado')} (CONFIRMADA)`],
  ['RF-53', 'Rechazar una solicitud con un motivo de 5 a 500 caracteres.', `${AC}, ${VET}`, `${e('PATCH /citas/:id/estado')} (RECHAZADA)`],
  ['RF-54', 'Consultar el estado de las solicitudes propias y el motivo del rechazo.', CLI, `${e('GET /citas')}, ${e('GET /citas/:id')}`],
  ['RF-55', 'Programar una cita ya confirmada para un paciente de la clínica (origen CLINICA).', `${AC}, ${VET}`, e('POST /citas')],
  ['RF-56', 'Listar los pacientes de la clínica (correo enmascarado) y buscar un cliente por correo exacto.', `${AC}, ${VET}`, `${e('GET /pacientes')}, ${e('GET /pacientes/buscar')}`],
  ['RF-57', 'Ver como programadas por la clínica las citas que creó el personal.', CLI, e('GET /citas')],
  ['RF-58', 'Subir el logotipo de la clínica (PNG, JPG o WebP de hasta 1 MiB).', AC, e('POST /clinicas/mia/logo')],
  ['RF-59', 'Eliminar el logotipo subido (idempotente).', AC, e('DELETE /clinicas/mia/logo')],
  ['RF-60', 'Servir el logotipo de una clínica activa.', PUB, e('GET /public/clinicas/:clinicaId/logo')],
  ['RF-61', 'Elegir la plantilla de la ficha pública (CLASICA, EDITORIAL o MOSAICO).', AC, e('PUT /clinicas/mia/marca')],
  ['RF-62', 'Mostrar la ficha pública de la clínica en la plantilla elegida: Consultorio, Cercana o Panel.', PUB, e('GET /public/clinicas/:slug')],
  ['RF-63', 'Pedir confirmación previa en acciones con datos personales o irreversibles (aceptar, rechazar, crear cita, logotipo, buscar paciente).', TODOS, '—'],
  // Tienda, adopción y favoritos (docs/PLAN_TIENDA_ADOPCION.md)
  ['RF-64', 'Consultar la tienda de una clínica activa (búsqueda por texto, categoría y paginación).', PUB, e('GET /public/clinicas/:clinicaId/productos')],
  ['RF-65', 'Registrar, consultar, editar (reemplazo o cambio parcial), activar o desactivar y eliminar productos (solo si nunca se pidieron).', AC, `${e('POST /productos')}, ${e('GET /productos/:id')}, ${e('PUT /productos/:id')}, ${e('PATCH /productos/:id')}, ${e('DELETE /productos/:id')}`],
  ['RF-66', 'Subir, reemplazar y quitar la imagen de un producto (PNG, JPG o WebP de hasta 1 MiB); se sirve sin autenticación.', AC, `${e('POST /productos/:id/imagen')}, ${e('DELETE /productos/:id/imagen')}`],
  ['RF-67', 'Consultar el inventario con filtros por texto, categoría, estado y bajo stock (el veterinario solo consulta).', `${AC}, ${VET}`, e('GET /productos')],
  ['RF-68', 'Armar un carrito por clínica en el navegador y enviar un pedido para recoger y pagar en la clínica.', CLI, e('POST /pedidos')],
  ['RF-69', 'Calcular el total en el servidor y copiar nombre y precio de cada producto al crear el pedido.', CLI, e('POST /pedidos')],
  ['RF-70', 'Consultar los pedidos con estado, motivo y detalle: el cliente, los suyos; el personal, los de su clínica con el contacto.', `${CLI}, ${AC}, ${VET}`, `${e('GET /pedidos')}, ${e('GET /pedidos/:id')}`],
  ['RF-71', 'Ver el contador de pedidos pendientes y marcar un pedido como leído.', AC, `${e('GET /pedidos/resumen')}, ${e('PATCH /pedidos/:id/leido')}`],
  ['RF-72', 'Confirmar un pedido: se revalida y se descuenta el stock en una transacción con candado por clínica (409 si no alcanza).', AC, `${e('PATCH /pedidos/:id/estado')} (CONFIRMADO)`],
  ['RF-73', 'Rechazar un pedido con motivo, marcarlo listo o entregado, o cancelarlo con motivo devolviendo el stock.', AC, `${e('PATCH /pedidos/:id/estado')}`],
  ['RF-74', 'Cancelar el pedido propio mientras esté pendiente.', CLI, `${e('PATCH /pedidos/:id/estado')} (CANCELADO)`],
  ['RF-75', 'Publicar, editar y eliminar mascotas en adopción con su ficha de datos.', `${AC}, ${VET}`, `${e('POST /adopciones')}, ${e('PATCH /adopciones/:id')}, ${e('DELETE /adopciones/:id')}, ${e('GET /adopciones')}`],
  ['RF-76', 'Subir (hasta 4), ordenar, elegir como portada y eliminar las fotos de una mascota en adopción.', `${AC}, ${VET}`, `${e('POST /adopciones/:id/fotos')}, ${e('PUT /adopciones/:id/fotos/orden')}, ${e('DELETE /adopciones/:id/fotos/:fotoId')}`],
  ['RF-77', 'Listar las mascotas en adopción (especie, tamaño, sexo, clínica, cercanía y paginación) y ver el detalle con su galería.', PUB, `${e('GET /public/adopciones')}, ${e('GET /public/adopciones/:id')}, ${e('GET /public/adopciones/:id/fotos/:fotoId')}`],
  ['RF-78', 'Enviar una solicitud de adopción con un mensaje y un teléfono opcional (una por mascota y cliente).', CLI, e('POST /adopciones/:id/solicitudes')],
  ['RF-79', 'Consultar las solicitudes de adopción propias y cancelar una pendiente.', CLI, `${e('GET /solicitudes-adopcion')}, ${e('PATCH /solicitudes-adopcion/:id/estado')}`],
  ['RF-80', 'Ver la bandeja de solicitudes de adopción (nueva, en conflicto), su contador y marcarlas como leídas.', `${AC}, ${VET}`, `${e('GET /solicitudes-adopcion')}, ${e('GET /solicitudes-adopcion/resumen')}, ${e('PATCH /solicitudes-adopcion/:id/leida')}`],
  ['RF-81', 'Aprobar una solicitud (la mascota pasa a ADOPTADA bajo candado) o rechazarla con un motivo.', `${AC}, ${VET}`, `${e('PATCH /solicitudes-adopcion/:id/estado')}`],
  ['RF-82', 'Marcar clínicas como favoritas, quitarlas y listarlas (idempotente, máximo 100).', CLI, `${e('GET /favoritos')}, ${e('POST /favoritos/:clinicaId')}, ${e('DELETE /favoritos/:clinicaId')}`],
  ['RF-83', 'Cerrar desde la bandeja los pedidos (más de 7 días) y las solicitudes de adopción (más de 30 días) vencidos, con el motivo «Sin respuesta de la clínica».', `${AC}, ${VET}`, `${e('PATCH /pedidos/:id/estado')}, ${e('PATCH /solicitudes-adopcion/:id/estado')}`],
  ['RF-84', 'Al aprobar una adopción, registrar la mascota en «Mis mascotas» del adoptante, sin duplicarla.', `${AC}, ${VET}`, `${e('PATCH /solicitudes-adopcion/:id/estado')} (APROBADA)`],
  ['RF-85', 'Mostrar en la ficha pública las pestañas Información, Tienda y Adopción en las tres plantillas.', PUB, e('GET /public/clinicas/:slug')],
  // Horarios por veterinario, recomendaciones por especie y calendario compacto (docs/PLAN_HORARIOS_RECOMENDACIONES.md)
  ['RF-86', 'Definir el horario de un veterinario: semana tipo (hasta 2 bloques por día) y fechas especiales (día libre u horario distinto); el administrador, el de cualquiera de su clínica; el veterinario, el suyo. Guardar reemplaza todo bajo candado.', `${AC}, ${VET}`, e('PUT /disponibilidad/veterinarios/:id')],
  ['RF-87', 'Consultar el horario guardado de un veterinario (semana tipo y fechas especiales desde hoy).', `${AC}, ${VET}`, e('GET /disponibilidad/veterinarios/:id')],
  ['RF-88', 'Consultar la disponibilidad de un veterinario en una fecha: bloques de atención y tramos ocupados por citas confirmadas o en curso.', PUB, e('GET /public/clinicas/:clinicaId/veterinarios/:id/disponibilidad')],
  ['RF-89', 'Rechazar con 422 la solicitud del cliente que no cabe entera en el horario del veterinario; un veterinario sin horario no tiene restricción.', CLI, `${e('POST /citas')} (FUERA_DE_HORARIO)`],
  ['RF-90', 'Permitir al personal programar una cita fuera de horario tras confirmar una ventana emergente de aviso.', `${AC}, ${VET}`, e('POST /citas')],
  ['RF-91', 'Ofrecer en el asistente de reserva solo las horas dentro del horario y libres, según la duración del servicio.', CLI, e('GET /public/clinicas/:clinicaId/veterinarios/:id/disponibilidad')],
  ['RF-92', 'Sombrear en la agenda lo que queda fuera del horario del veterinario (el suyo, o el filtrado por el administrador) y mostrar el calendario en versión compacta.', `${AC}, ${VET}`, e('GET /disponibilidad/veterinarios/:id')],
  ['RF-93', 'Escribir recomendaciones por especie (perro, gato, conejo, ave u otro) y categoría (limpieza, cuidado, alimentación o comportamiento), en texto plano.', `${AC}, ${VET}`, e('POST /recomendaciones')],
  ['RF-94', 'Listar las recomendaciones de la clínica con filtros y paginación, y editarlas, ocultarlas o borrarlas: el veterinario las suyas; el administrador, todas.', `${AC}, ${VET}`, `${e('GET /recomendaciones')}, ${e('PATCH /recomendaciones/:id')}, ${e('DELETE /recomendaciones/:id')}`],
  ['RF-95', 'Listar las recomendaciones activas de una clínica activa, con filtros por especie y categoría y paginación, sin mostrar el autor.', PUB, e('GET /public/clinicas/:clinicaId/recomendaciones')],
  ['RF-96', 'Mostrar en la ficha pública la pestaña «Consejos» en las tres plantillas, con el aviso fijo de que no reemplaza una consulta veterinaria.', PUB, e('GET /public/clinicas/:clinicaId/recomendaciones')],
  ['RF-97', 'Pintar el horario del veterinario en el panel: pantalla para definir la semana tipo y las fechas especiales, y «Recomendaciones» en el menú.', `${AC}, ${VET}`, `${e('GET /disponibilidad/veterinarios/:id')}, ${e('GET /recomendaciones')}`],
];

const RNF = [
  ['RNF-01', 'Seguridad', `JWT (HS256, vigencia ${r.jwtExpiraPorDefecto} por defecto); contraseñas con bcryptjs (coste ${r.bcryptCoste}), nunca en claro ni devueltas; el inicio de sesión fallido responde igual exista o no el correo.`],
  ['RNF-02', 'Seguridad', 'Aislamiento entre clínicas: la clínica (tenant) sale siempre del usuario autenticado, cuyo rol y clínica se recargan de la BD en cada petición, nunca del cuerpo ni de la URL. Un recurso ajeno responde 404.'],
  ['RNF-03', 'Seguridad', `Validación estricta con Zod (\`.strict()\`), cuerpo JSON de hasta ${r.jsonLimite}, CORS configurable y secretos solo en variables de entorno validadas al arrancar.`],
  ['RNF-04', 'Privacidad', 'El super administrador nunca lee la historia clínica; el cliente solo ve la de las citas completadas y el enlace de la videollamada solo con la cita en curso.'],
  ['RNF-05', 'Seguridad', `Límites del asistente: ${r.chatMaxMensajes} mensajes por usuario y minuto (REST y socket), ${r.chatMaxCaracteres} caracteres por mensaje y ${r.chatMaxSockets} conexiones por usuario.`],
  ['RNF-06', 'Integridad', 'Reserva y aceptación en una transacción con candado de PostgreSQL por veterinario (sin dobles reservas), claves foráneas `Restrict`, bajas lógicas y fechas en UTC con zona horaria.'],
  ['RNF-07', 'Rendimiento', `Código inicial ≈ ${d.frontend.chunkInicialKbGzip} kB gzip (páginas bajo demanda; calendario ≈ ${d.frontend.fullcalendarKbGzip} kB y chat ≈ ${d.frontend.chatKbGzip} kB aparte); índices por clínica, fecha y veterinario; clínicas cercanas con caja geográfica antes de la distancia.`],
  ['RNF-08', 'Usabilidad', 'Interfaz adaptable a móvil y escritorio, con estados de carga, éxito, error y vacío; errores de la API en español; contraste del texto calculado según el color de marca.'],
  ['RNF-09', 'Mantenibilidad', `Arquitectura modular por capas, documentación y código en paridad por pruebas automáticas, cobertura de ${d.pct(d.backend.cobertura.lineas)} en líneas (${d.backend.suites} suites y ${d.backend.tests} pruebas).`],
  ['RNF-10', 'Portabilidad', `Node.js ${d.motoresNode}, PostgreSQL y variables de entorno con plantillas \`.env.example\`; contenedores probados en local, Render preparado y no ejecutado (sección 12).`],
  ['RNF-11', 'Observabilidad', 'Comprobación de vida `/api/health` sin consultar la BD, cierre ordenado ante SIGINT y SIGTERM, errores 500 genéricos fuera de desarrollo y un registro por petición (RNF-19).'],
  ['RNF-12', 'Documentación', `OpenAPI ${d.openapi.version} con un ejemplo por cada código de error y colección Postman de ${d.newman.requests} requests que recorre las ${d.openapi.operaciones} operaciones.`],
  ['RNF-13', 'Escalabilidad (límite)', 'Los límites de mensajes y conexiones del asistente viven en la memoria de cada proceso (sin Redis): con varias instancias harían falta sesiones fijas (sección 13).'],
  ['RNF-14', 'Seguridad', 'Subida segura del logotipo: PNG, JPG o WebP de hasta 1 MiB, tipo por los primeros bytes (SVG y GIF, 415), nombre generado por el servidor y `nosniff` con CSP `sandbox` (sección 9).'],
  ['RNF-15', 'Portabilidad', 'Almacenamiento intercambiable (`STORAGE_DRIVER`: `local`, `bd` o `memoria`); Docker y Render usan `bd` (tabla `archivos`) porque su disco es efímero.'],
  ['RNF-16', 'Rendimiento', 'Avisos de solicitudes por sondeo del contador cada 60 s (en pausa con la pestaña oculta), sin Socket.io ni estado en el proceso: funciona con varias instancias.'],
  ['RNF-17', 'Privacidad', 'Búsqueda por necesidad determinista y sin servicios externos (diccionario cerrado de 18 etiquetas): el texto no sale del servidor y el mismo texto da el mismo resultado.'],
  ['RNF-18', 'Seguridad', 'Cabeceras con `helmet` (CSP estricta) y límite de 5 intentos fallidos en 15 minutos por IP y correo en el login (429 `DEMASIADOS_INTENTOS`); `TRUST_PROXY` fija la IP real (sección 9).'],
  ['RNF-19', 'Observabilidad', 'Registros `pino` (JSON en producción), una línea por petición, con censura de contraseñas, JWT, `Authorization` y cookies; nivel con `LOG_LEVEL`.'],
  ['RNF-20', 'Mantenibilidad', `ESLint con --max-warnings 0 (backend: ${d.backend.lintAvisos} avisos; frontend: ${d.frontend.lintAvisos}) y un flujo de GitHub Actions (\`.github/workflows/ci.yml\`) con lint, pruebas, suite PostgreSQL, Newman, frontend e imágenes: **ejecutado en GitHub el 1-12-2026, con todos sus trabajos en verde**.`],
  ['RNF-21', 'Seguridad', 'Las imágenes de productos (1 por producto) y de mascotas en adopción (hasta 4) tienen las mismas defensas que el logotipo (tipo por magic bytes, 1 MiB, nombre generado, `nosniff` y CSP `sandbox`).'],
  ['RNF-22', 'Integridad', 'El stock no queda negativo: se revalida bajo candado por clínica al confirmar un pedido y la base de datos lo impide con un `CHECK`; las aprobaciones de adopción y el tope de fotos usan candados análogos.'],
  ['RNF-23', 'Rendimiento', 'Los listados nuevos (productos, pedidos, adopciones y solicitudes) son paginados, con un máximo de 50 elementos por página (12 por defecto), y llevan índices según sus consultas.'],
  ['RNF-24', 'Privacidad', 'El contacto del cliente en pedidos y solicitudes de adopción solo lo ve el personal de esa clínica; ningún endpoint público lo expone.'],
  ['RNF-25', 'Integridad', `El horario no admite solapes ni más de ${d.ext2.maxBloquesPorDia} bloques por día, horas en múltiplos de ${d.ext2.pasoMin} min y fechas especiales no pasadas (máximo ${d.ext2.maxExcepciones}); guardar se serializa con un candado por veterinario y la base lo respalda con ${d.bd.checksHorarios} \`CHECK\` (solo en el SQL de la migración). Las horas se interpretan en ${d.ext2.zonaHoraria}.`],
  ['RNF-26', 'Seguridad y privacidad', `Las recomendaciones son texto plano (se rechaza lo que parezca HTML y la interfaz escapa todo); la vista pública no incluye al autor, el estado ni la clínica; solo el autor y el administrador las modifican (403 \`RECOMENDACION_AJENA\`) y una de otra clínica responde 404.`],
  ['RNF-27', 'Usabilidad', 'Calendario compacto (franjas de 28 px en lugar de 44, botones táctiles de 40 px y una sola fila de controles a 375 px) y cuatro pestañas de la ficha que caben a 375 px sin desbordar.'],
];

module.exports = [
  h1('Requerimientos funcionales y no funcionales'),

  h2('Requerimientos funcionales'),
  parrafo(
    `La ${refTabla('rf')} lista los requerimientos funcionales con el rol que los ejecuta y el endpoint que los atiende (todas las rutas llevan el prefijo \`/api\`). ` +
      'Abreviaturas: SA = `SUPER_ADMIN`, AC = `ADMIN_CLINICA`, VET = `VETERINARIO`, CLI = `CLIENTE`; «Todos» es cualquier usuario autenticado. ' +
      'El orden es por módulo: autenticación (RF-01 a 04), catálogo público (05 a 08), clínicas (09 a 13), veterinarios (14 a 18), servicios (19 a 24), mascotas (25 a 29), citas (30 a 34), ' +
      'historia clínica (35 a 38), asistente virtual (39 a 41), interfaz (42 a 44), mejoras v2 (45 a 63: búsqueda, solicitudes, pacientes, logo y plantilla, interfaz) la ampliación (64 a 85: tienda, pedidos, adopción, favoritos y vencidos) y los horarios, las recomendaciones y el calendario compacto (86 a 97).',
    { keepNext: true }
  ),
  ...tabla({
    clave: 'rf',
    titulo: 'Requerimientos funcionales (RF).',
    fuente: 8,
    columnas: [
      { t: 'ID', w: 7, a: 'centro' },
      { t: 'Descripción', w: 45 },
      { t: 'Rol', w: 11 },
      { t: 'Endpoint', w: 37 },
    ],
    filas: RF,
    origen: 'elaboración propia a partir de backend/src/modules y backend/src/docs/openapi; RF-42 a RF-44, RF-62 y RF-63 se atienden en el frontend (sección 11). RF-45 a RF-63: mejoras v2 (docs/PLAN_MEJORAS.md, apartado H). RF-64 a RF-85: tienda, adopción y favoritos (docs/PLAN_TIENDA_ADOPCION.md); RF-68 y RF-85 incluyen interfaz. RF-86 a RF-97: horarios, recomendaciones y calendario compacto (docs/PLAN_HORARIOS_RECOMENDACIONES.md); RF-91, RF-92, RF-96 y RF-97 se atienden en el frontend.',
  }),

  h2('Reglas de negocio que condicionan los requerimientos'),
  parrafo(
    `Además del CRUD, el dominio impone reglas que se validan antes de persistir y tienen su código HTTP y \`error.code\` en la ${refTabla('reglas-negocio')}: antelación mínima de ${r.antelacionMinMin} minutos y máxima de ${r.maxDiasAdelante} días; ` +
      '**una solicitud pendiente no ocupa el horario** y el conflicto se resuelve al aceptar, con candado; rechazar exige un motivo de ' + `${d.v2.motivoRechazoMin} a ${d.v2.motivoRechazoMax} caracteres; ` +
      `el estado cambia solo según un mapa de transiciones; la videollamada se inicia desde ${r.ventanaInicioVirtualMin} minutos antes; la historia clínica es única por cita y se corrige durante ${r.ventanaEdicionHistoriaHoras} horas; ` +
      'no se elimina un servicio ni una mascota con citas; el pedido tiene un máximo de ' + `${d.ext.maxItemsPedido} líneas y ${d.ext.maxPedidosPendientes} pendientes por cliente, y el stock se descuenta al confirmar; ` +
      `una mascota en adopción admite ${d.ext.maxFotosAdopcion} fotos y una solicitud por cliente; aprobar una adopción es excluyente y crea la mascota del adoptante; ` +
      'y la clínica suspendida bloquea a su personal y sale del catálogo.'
  ),

  h2('Requerimientos no funcionales'),
  parrafo(`La ${refTabla('rnf')} resume los requerimientos no funcionales y cómo se satisface cada uno.`, { keepNext: true }),
  ...tabla({
    clave: 'rnf',
    titulo: 'Requerimientos no funcionales (RNF).',
    fuente: 8,
    columnas: [
      { t: 'ID', w: 8, a: 'centro' },
      { t: 'Categoría', w: 14 },
      { t: 'Requerimiento y cómo se satisface', w: 78 },
    ],
    filas: RNF,
    origen: 'elaboración propia; las cifras proceden de las mediciones del ' + d.FECHA_MEDICION + ' (sección 10).',
  }),

  parrafo(
    `La ${refTabla('estado-v2')} resume el estado y la evidencia de los requerimientos nuevos (RF-45 a RF-63 y RNF-14 a RNF-20), la ${refTabla('estado-ext')}, el de la ampliación de tienda, adopción y favoritos (${d.ext.rf} y ${d.ext.rnf}), y la ${refTabla('estado-ext2')}, el de los horarios y las recomendaciones (${d.ext2.rf} y ${d.ext2.rnf}).`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'estado-v2',
    titulo: 'Estado y evidencia de los requerimientos de las mejoras v2.',
    fuente: 8,
    columnas: [
      { t: 'Requerimientos', w: 21 },
      { t: 'Estado', w: 12 },
      { t: 'Evidencia', w: 67 },
    ],
    negritaPrimera: true,
    filas: [
      ['RF-45 a RF-63 (búsqueda, solicitudes, pacientes, logo, plantilla e interfaz)', 'Implementados', 'Pruebas de integración y de reglas puras; `tests/db` con concurrencia (un 200 y un 409 al aceptar dos solicitudes solapadas) y almacenamiento en BD; carpetas 15 a 17 de Newman; en el navegador sobre Docker: buscador, bandeja y aceptación, nueva cita (paso 1), las tres plantillas y la bandeja a 375 px; el logo persiste tras reiniciar la API. **La subida del logo desde el navegador real no se probó** (solo curl y Newman).'],
      ['RNF-14 a RNF-19', 'Cumplidos', 'Pruebas de magic bytes, límites, cabeceras, drivers, sondeo, búsqueda determinista, límite de intentos y registros; el 429 del login se comprobó a través de nginx en Docker.'],
      ['RNF-20', 'Implementados', 'ESLint con 0 avisos en backend y frontend; el flujo de GitHub Actions se ejecutó en GitHub el 1-12-2026 con todos sus trabajos en verde.'],
    ],
    origen: 'elaboración propia; mediciones del ' + d.FECHA_MEDICION + ' (sección 10).',
  }),

  ...tabla({
    clave: 'estado-ext',
    titulo: 'Estado y evidencia de los requerimientos de la tienda, la adopción y los favoritos.',
    fuente: 8,
    columnas: [
      { t: 'Requerimientos', w: 21 },
      { t: 'Estado', w: 12 },
      { t: 'Evidencia', w: 67 },
    ],
    negritaPrimera: true,
    filas: [
      [
        `${d.ext.rf} (tienda, pedidos, adopción, favoritos y vencidos)`,
        'Implementados',
        `Pruebas de integración y de reglas puras; \`tests/db\` contra PostgreSQL real (${d.backend.testsDb.tests} pruebas: stock de la última unidad, doble cancelación, tope de pedidos, doble aprobación de adopción, tope de fotos y \`CHECK\`); carpetas 18 a 20 de Newman (dentro de las ${d.newman.requestsContraCompose} requests contra el compose el 4-12, 0 fallos); en el navegador sobre Docker: subida de imágenes, pedidos vencidos y rechazo con motivo.`,
      ],
      [`${d.ext.rnf}`, 'Cumplidos', 'Pruebas de imágenes, candados, \`CHECK\`, paginación y privacidad del contacto (\`tests/db\` y de integración).'],
    ],
    origen: 'elaboración propia; mediciones del ' + d.FECHA_MEDICION + ' (sección 10).',
  }),

  ...tabla({
    clave: 'estado-ext2',
    titulo: 'Estado y evidencia de los requerimientos de los horarios y las recomendaciones.',
    fuente: 8,
    columnas: [
      { t: 'Requerimientos', w: 21 },
      { t: 'Estado', w: 12 },
      { t: 'Evidencia', w: 67 },
    ],
    negritaPrimera: true,
    filas: [
      [
        `${d.ext2.rf} (horarios, aviso de fuera de horario, recomendaciones, pestaña «Consejos» y calendario compacto)`,
        'Implementados',
        `Pruebas de integración, de reglas puras, de contrato OpenAPI y de componentes (backend ${d.backend.suites} suites y ${d.backend.tests} pruebas; frontend ${d.frontend.archivosTest} archivos y ${d.frontend.tests} pruebas); carpetas 21 y 22 de Newman (${d.newman.requests} requests contra la API simulada y, el 4-12, contra el compose, 0 fallos); en el navegador sobre la API simulada: guardar un horario, ver solo las horas válidas como cliente, programar fuera de horario con el aviso emergente, la agenda sombreada, crear una recomendación (con rechazo de HTML) y la pestaña «Consejos» en la plantilla clásica y, a 375 px, en la editorial. Después, las dos migraciones y las dos suites \`tests/db\` se ejecutaron en PostgreSQL 16 real (${d.backend.testsDb.suites} suites y ${d.backend.testsDb.tests} pruebas en verde) y el uso manual en el entorno local, con la base migrada, resultó correcto.`,
      ],
      [`${d.ext2.rnf}`, 'Implementados', 'RNF-25: reglas y candado probados con el simulador y, en PostgreSQL 16 real, los `CHECK` y el candado por veterinario (`tests/db`). RNF-26 y RNF-27: pruebas de esquema, de permisos y de privacidad, y revisión a 375 px de la ficha editorial.'],
    ],
    origen: 'elaboración propia; mediciones del ' + d.FECHA_MEDICION + ' (sección 10).',
  }),

  h2('Trazabilidad con los requerimientos mínimos del enunciado'),
  ...tabla({
    clave: 'trazabilidad-min',
    titulo: 'Requerimientos funcionales mínimos del enunciado y los RF que los cubren.',
    fuente: 8,
    columnas: [
      { t: 'Requerimiento mínimo del enunciado', w: 42 },
      { t: 'Cobertura en Clinipet', w: 58 },
    ],
    filas: [
      ['Gestión de usuarios: registro, inicio de sesión y consulta', 'RF-01 a RF-04 y RF-14 a RF-18'],
      ['Al menos dos módulos centrales además de usuarios', 'Citas y solicitudes (RF-30 a RF-34, RF-49 a RF-57), servicios (RF-19 a RF-24), mascotas (RF-25 a RF-29), historia clínica (RF-35 a RF-38), tienda y pedidos (RF-64 a RF-74), adopción (RF-75 a RF-81), horarios (RF-86 a RF-92) y recomendaciones (RF-93 a RF-96)'],
      ['Consulta, creación, actualización y eliminación según el negocio', 'RF-21 a RF-24 (servicios) y RF-25 a RF-29 (mascotas) completos; veterinarios con baja lógica (RF-14 a RF-18)'],
      ['Búsqueda, filtros o paginación en al menos un recurso', 'Búsqueda por cercanía (RF-05) y por necesidad (RF-45); filtros por estado (RF-11, RF-20) y por rango, estado y veterinario (RF-31); y paginación con filtros en la tienda, los pedidos y la adopción (RF-64, RF-67, RF-70, RF-77). Los listados anteriores no se paginan (sección 4)'],
      ['Control de acceso según roles o permisos', 'Cuatro roles y matriz de permisos (RNF-02, sección 9)'],
      ['Validación de reglas de negocio antes de persistir', 'RF-30, RF-33 a RF-35, RF-37, RF-49, RF-52, RF-53 y la sección 8'],
      ['Interfaz React que ejecute los casos de uso a través de la API', 'RF-42 a RF-44 y las páginas de la sección 11'],
    ],
  }),
  nota(`Las ${d.openapi.operaciones - 1} operaciones REST de negocio están cubiertas por RF-01 a RF-40, RF-45 a RF-62, RF-64 a RF-84 y RF-86 a RF-95; la operación ${d.openapi.operaciones}, la comprobación de vida (\`/health\`), es el requerimiento no funcional RNF-11. El canal Socket.io del asistente se cubre con RF-41.`),
];
