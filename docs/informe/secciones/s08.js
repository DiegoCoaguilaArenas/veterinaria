'use strict';

// Sección 8 — API REST: operaciones, formato de respuesta, reglas de negocio, códigos de error y chat.

const { h1, h2, parrafo, tabla, codigo, refTabla } = require('../util');
const d = require('../datos');
const d2 = require('../datos2');

const r = d2.reglas;
const o = d2.openapi;
const e = (s) => `\`${s}\``;

// Abreviaturas de rol usadas en las tablas de las secciones 5, 8 y 9.
const SA = 'SA';
const AC = 'AC';
const VET = 'VET';
const CLI = 'CLI';
const TODOS = 'Todos';
const PUB = 'Público';

// [método y ruta, quién, descripción] en el orden del spec OpenAPI (backend/src/docs/openapi). El rol sale del `x-roles`
// de cada operación; «Público» = sin token. Las rutas con `:x` corresponden a `{x}` del spec.
const OPERACIONES = [
  ['GET /health', PUB, 'Comprobación de vida (sin consultar la BD).'],
  ['POST /auth/register', PUB, 'Registra un cliente; devuelve token y perfil.'],
  ['POST /auth/login', PUB, 'Inicia sesión; devuelve token y perfil.'],
  ['GET /auth/me', TODOS, 'Perfil del token (rol y clínica leídos de la BD).'],
  ['PATCH /auth/password', TODOS, 'Cambia la contraseña propia (8 a 72 caracteres).'],
  ['GET /clinicas/mia', `${AC}, ${VET}`, 'Clínica propia, con plantilla y especialidades.'],
  ['PUT /clinicas/mia/marca', AC, 'Cambia colores, contacto, logo por URL y plantilla.'],
  ['POST /clinicas/mia/logo', AC, 'Sube el logo (multipart, hasta 1 MiB; PNG, JPEG, WebP).'],
  ['DELETE /clinicas/mia/logo', AC, 'Quita el logo subido (idempotente).'],
  ['PUT /clinicas/mia/especialidades', AC, `Define las especialidades (hasta ${r.maxEspecialidades}, de ${r.etiquetas} etiquetas).`],
  ['GET /clinicas', SA, 'Lista las clínicas (`?estado`), con `meta.total`.'],
  ['POST /clinicas', SA, 'Crea una clínica y su administrador inicial.'],
  ['PATCH /clinicas/:id/estado', SA, 'Suspende o reactiva una clínica.'],
  ['GET /veterinarios', AC, 'Equipo de la clínica (activos e inactivos).'],
  ['POST /veterinarios', AC, 'Da de alta un veterinario.'],
  ['GET /veterinarios/:id', AC, 'Un veterinario de la clínica.'],
  ['PUT /veterinarios/:id', AC, 'Reemplaza sus datos; con `password` la restablece.'],
  ['PATCH /veterinarios/:id/estado', AC, 'Baja lógica o reactivación.'],
  ['GET /servicios/iconos', TODOS, 'Lista blanca de iconos de servicio.'],
  ['GET /servicios', `${AC}, ${VET}`, 'Servicios de la clínica (`?activo`).'],
  ['POST /servicios', AC, 'Crea un servicio (con etiqueta opcional).'],
  ['GET /servicios/:id', `${AC}, ${VET}`, 'Un servicio (404 si es de otra clínica).'],
  ['PUT /servicios/:id', AC, 'Reemplaza un servicio (enviar siempre `etiqueta`).'],
  ['DELETE /servicios/:id', AC, 'Elimina un servicio sin citas (204).'],
  ['PATCH /servicios/:id/estado', AC, 'Activa o desactiva un servicio.'],
  ['GET /public/clinicas/cercanas', PUB, `Clínicas activas en un radio de hasta ${r.radioKmMax} km, con distancia; máx. ${r.cercanasLimite}.`],
  ['GET /public/clinicas/buscar', PUB, 'Busca por necesidad (`q`, `etiquetas`); devuelve coincidencias e interpretación.'],
  ['GET /public/etiquetas', PUB, 'Catálogo de etiquetas (clave, nombre, icono).'],
  ['GET /public/clinicas/:slug', PUB, 'Datos públicos de una clínica activa.'],
  ['GET /public/clinicas/:clinicaId/servicios', PUB, 'Servicios activos de una clínica activa.'],
  ['GET /public/clinicas/:clinicaId/logo', PUB, 'Logo de una clínica activa (binario; 404 si no hay).'],
  ['GET /public/clinicas/:clinicaId/veterinarios', PUB, 'Veterinarios activos (id y nombre).'],
  ['GET /mascotas', CLI, 'Mascotas del cliente del token.'],
  ['POST /mascotas', CLI, 'Registra una mascota.'],
  ['GET /mascotas/:id', `${CLI}, ${AC}, ${VET}`, 'Mascota propia; el personal, solo con citas en su clínica.'],
  ['PUT /mascotas/:id', CLI, 'Reemplaza una mascota propia.'],
  ['DELETE /mascotas/:id', CLI, 'Elimina una mascota propia sin citas (204).'],
  ['POST /citas', `${CLI}, ${AC}, ${VET}`, 'El cliente envía una solicitud (PENDIENTE); el personal programa una CONFIRMADA.'],
  ['GET /citas', TODOS, 'Lista citas por rango de fechas y rol.'],
  ['GET /citas/solicitudes', `${AC}, ${VET}`, `Bandeja (máx. ${r.limiteSolicitudes}) con \`leida\`, \`enConflicto\`, \`vencida\`.`],
  ['GET /citas/solicitudes/resumen', `${AC}, ${VET}`, 'Contadores `pendientes` y `noLeidas`.'],
  ['GET /citas/:id', TODOS, 'Una cita con servicio, veterinario, mascota y clínica.'],
  ['PATCH /citas/:id/estado', `${CLI}, ${AC}, ${VET}`, 'Cambia el estado según el mapa; rechazar exige `motivoRechazo`.'],
  ['PATCH /citas/:id/leida', VET, 'Marca una solicitud como leída (idempotente).'],
  ['POST /citas/:id/iniciar-virtual', VET, 'Inicia la videollamada (pasa a `EN_CURSO`).'],
  ['GET /pacientes', `${AC}, ${VET}`, 'Clientes con citas en la clínica (`?q`), correo enmascarado; máx. 100.'],
  ['GET /pacientes/buscar', `${AC}, ${VET}`, 'Busca un cliente activo por correo exacto.'],
  ['GET /productos', `${AC}, ${VET}`, 'Inventario de la clínica (`?q`, `?categoria`, `?activo`, `?bajoStock`, `?pagina`).'],
  ['POST /productos', AC, 'Crea un producto (nombre único en la clínica).'],
  ['GET /productos/:id', `${AC}, ${VET}`, 'Un producto de la clínica (404 si es de otra).'],
  ['PUT /productos/:id', AC, 'Reemplaza el producto completo (la imagen se conserva).'],
  ['PATCH /productos/:id', AC, 'Cambio parcial: precio, stock, estado, etc.'],
  ['DELETE /productos/:id', AC, 'Elimina un producto que nunca se pidió (204).'],
  ['POST /productos/:id/imagen', AC, 'Sube la imagen (multipart, campo `imagen`, hasta 1 MiB).'],
  ['DELETE /productos/:id/imagen', AC, 'Quita la imagen (idempotente).'],
  ['GET /public/clinicas/:clinicaId/productos', PUB, 'Tienda de una clínica activa: solo productos activos con stock (`?q`, `?categoria`, `?pagina`).'],
  ['GET /public/clinicas/:clinicaId/productos/:id/imagen', PUB, 'Imagen de un producto activo (binario; 404 si no hay).'],
  ['POST /pedidos', CLI, 'Crea un pedido de una sola clínica (máx. ' + d.ext.maxItemsPedido + ' líneas); el total lo calcula el servidor.'],
  ['GET /pedidos', `${CLI}, ${AC}, ${VET}`, 'Pedidos del cliente o de la clínica (`?estado`, `?pagina`); el personal ve el contacto y `vencido`.'],
  ['GET /pedidos/resumen', AC, 'Contadores `pendientes`, `noLeidos` y `vencidos`.'],
  ['GET /pedidos/:id', `${CLI}, ${AC}, ${VET}`, 'Un pedido con su detalle (404 si es de otro cliente o clínica).'],
  ['PATCH /pedidos/:id/leido', AC, 'Marca un pedido como leído (idempotente).'],
  ['PATCH /pedidos/:id/estado', `${CLI}, ${AC}`, 'Confirma (descuenta stock), rechaza, marca listo o entregado, o cancela con motivo.'],
  ['GET /adopciones', `${AC}, ${VET}`, 'Mascotas en adopción de la clínica (`?estado`, `?especie`, `?pagina`).'],
  ['POST /adopciones', `${AC}, ${VET}`, 'Publica una mascota en adopción (201).'],
  ['GET /adopciones/:id', `${AC}, ${VET}`, 'Una mascota con sus fotos y solicitudes.'],
  ['PATCH /adopciones/:id', `${AC}, ${VET}`, 'Cambio parcial de la ficha o del estado.'],
  ['DELETE /adopciones/:id', `${AC}, ${VET}`, 'Elimina una mascota sin solicitudes (204).'],
  ['POST /adopciones/:id/fotos', `${AC}, ${VET}`, 'Sube una foto (multipart, campo `foto`; máx. ' + d.ext.maxFotosAdopcion + ').'],
  ['PUT /adopciones/:id/fotos/orden', `${AC}, ${VET}`, 'Reordena las fotos; la primera es la portada.'],
  ['DELETE /adopciones/:id/fotos/:fotoId', `${AC}, ${VET}`, 'Elimina una foto y reordena las demás.'],
  ['GET /public/adopciones', PUB, 'Mascotas DISPONIBLES y EN_PROCESO de clínicas activas, sin las adoptadas (especie, tamaño, sexo, clínica, cercanía, paginación).'],
  ['GET /public/adopciones/:id', PUB, 'Detalle con galería y datos de la clínica.'],
  ['GET /public/adopciones/:id/fotos/:fotoId', PUB, 'Foto de una mascota de una clínica activa (binario).'],
  ['POST /adopciones/:id/solicitudes', CLI, 'Solicita adoptar (mensaje y teléfono opcional); una por mascota y cliente.'],
  ['GET /solicitudes-adopcion', `${CLI}, ${AC}, ${VET}`, 'Solicitudes del cliente o de la clínica (`?estado`, `?pagina`); el personal ve `enConflicto` y `vencida`.'],
  ['GET /solicitudes-adopcion/resumen', `${AC}, ${VET}`, 'Contadores `pendientes`, `noLeidas` y `vencidas`.'],
  ['PATCH /solicitudes-adopcion/:id/leida', `${AC}, ${VET}`, 'Marca una solicitud como leída (idempotente).'],
  ['PATCH /solicitudes-adopcion/:id/estado', `${CLI}, ${AC}, ${VET}`, 'Aprueba (crea la mascota del adoptante), rechaza con motivo o cancela.'],
  ['GET /favoritos', CLI, 'Clínicas favoritas del cliente (máx. ' + d.ext.limiteFavoritos + ').'],
  ['POST /favoritos/:clinicaId', CLI, 'Marca una clínica activa como favorita (idempotente).'],
  ['DELETE /favoritos/:clinicaId', CLI, 'Quita una favorita (idempotente, 204).'],
  ['GET /disponibilidad/veterinarios/:id', `${AC}, ${VET}`, 'Horario guardado de un veterinario (semana tipo y fechas especiales desde hoy); el veterinario solo el suyo.'],
  ['PUT /disponibilidad/veterinarios/:id', `${AC}, ${VET}`, 'Reemplaza el horario completo (máx. ' + d.ext2.maxBloquesPorDia + ' bloques por día, sin solapes) bajo candado.'],
  ['GET /public/clinicas/:clinicaId/veterinarios/:id/disponibilidad', PUB, 'Bloques de atención y tramos ocupados de un veterinario en una fecha (`?fecha`).'],
  ['GET /recomendaciones', `${AC}, ${VET}`, 'Recomendaciones de la clínica con `autor`, `esMia` y `puedeModificar` (`?especie`, `?categoria`, `?activa`, `?mias`, `?pagina`).'],
  ['POST /recomendaciones', `${AC}, ${VET}`, 'Crea una recomendación (201); el autor es quien la crea; texto plano.'],
  ['PATCH /recomendaciones/:id', `${AC}, ${VET}`, 'Cambio parcial; el veterinario solo las suyas (403 `RECOMENDACION_AJENA`), el administrador todas.'],
  ['DELETE /recomendaciones/:id', `${AC}, ${VET}`, 'Elimina una recomendación (204); mismos permisos que el PATCH.'],
  ['GET /public/clinicas/:clinicaId/recomendaciones', PUB, 'Recomendaciones activas de una clínica activa, sin autor (`?especie`, `?categoria`, `?pagina`).'],
  ['GET /citas/:id/historia', `${AC}, ${VET}, ${CLI}`, 'Historia de la cita (el cliente, solo completada).'],
  ['POST /citas/:id/historia', VET, 'Registra la historia clínica (201); una por cita.'],
  ['PUT /citas/:id/historia', VET, `Reemplaza la historia durante ${r.ventanaEdicionHistoriaHoras} horas.`],
  ['GET /mascotas/:id/historial', `${AC}, ${VET}, ${CLI}`, 'Historias de una mascota, de la más reciente.'],
  ['GET /chatbot/bienvenida', TODOS, 'Bienvenida y sugerencias; no consume cupo.'],
  ['POST /chatbot/mensajes', TODOS, `Mensaje al asistente (1 a ${r.chatMaxCaracteres} caracteres); respaldo REST.`],
];

// Operaciones nuevas de la segunda versión (las 11 que no existían en la primera).
const NUEVAS = new Set([
  'POST /clinicas/mia/logo',
  'DELETE /clinicas/mia/logo',
  'PUT /clinicas/mia/especialidades',
  'GET /public/clinicas/buscar',
  'GET /public/etiquetas',
  'GET /public/clinicas/:clinicaId/logo',
  'GET /citas/solicitudes',
  'GET /citas/solicitudes/resumen',
  'PATCH /citas/:id/leida',
  'GET /pacientes',
  'GET /pacientes/buscar',
]);

// Las 35 operaciones de la ampliación (tienda, adopción y favoritos): van entre los pacientes y la historia clínica.
const AMPLIACION = new Set(OPERACIONES.slice(47, 82).map(([ruta]) => ruta));
if (AMPLIACION.size !== d.ext.operacionesNuevas) throw new Error('s08: la ampliación debe tener ' + d.ext.operacionesNuevas + ' operaciones');

// Las 8 operaciones de los horarios y las recomendaciones: van entre los favoritos y la historia clínica.
const HORARIOS = new Set(OPERACIONES.slice(82, 82 + d.ext2.operacionesNuevas).map(([ruta]) => ruta));
if (HORARIOS.size !== d.ext2.operacionesNuevas || !HORARIOS.has('PUT /disponibilidad/veterinarios/:id')) throw new Error('s08: los horarios y las recomendaciones deben tener ' + d.ext2.operacionesNuevas + ' operaciones');

module.exports = [
  h1('API REST'),

  h2('Convenciones y formato de respuesta'),
  parrafo(
    `La API cuelga del prefijo ${e('/api')} y expone **${o.operaciones} operaciones** en ${o.paths} rutas y ${o.tags} módulos (${o.publicas} públicas, ${o.restringidasPorRol} restringidas por rol y ${o.cualquierAutenticado} abiertas a cualquier usuario autenticado). Los recursos son sustantivos en plural y los verbos tienen su ` +
      'sentido habitual: `GET` consulta, `POST` crea (201) o ejecuta una acción, `PUT` reemplaza, `PATCH` cambia un estado o una contraseña y `DELETE` elimina (204 sin cuerpo). ' +
      'Los identificadores son UUID y el cuerpo JSON se limita a ' + r.jsonLimite + ' (salvo el logo, las imágenes de productos y las fotos de adopción: `multipart/form-data` de hasta 1 MiB). Los listados de la tienda, los pedidos y la adopción son paginados (`?pagina` y `?limite`, máximo 50 por página y 12 por defecto) y su `meta` incluye `total`, `pagina`, `limite` y `paginas`. Todas las respuestas comparten el mismo sobre, y el cliente decide por `error.code`, no por el mensaje:',
    { keepNext: true }
  ),
  ...codigo([
    '// Éxito (200 / 201); meta solo en listados y búsquedas',
    '{ "success": true, "data": { ... }, "message": "OK", "meta": { "total": 3 } }',
    '// Error (400, 401, 403, 404, 409, 413, 415, 422, 429, 500, 503...)',
    '{ "success": false, "message": "Los datos enviados no son válidos",',
    '  "error": { "code": "VALIDATION_ERROR", "details": [{ "campo": "texto", "mensaje": "..." }] } }',
  ]),

  h2('Operaciones'),
  parrafo(
    `La ${refTabla('operaciones')} lista las ${o.operaciones} operaciones con el rol que puede ejecutarlas; las ${o.nuevasOperaciones} marcadas con † se añadieron con las mejoras de la segunda versión y las ${d.ext.operacionesNuevas} marcadas con ‡, con la tienda, la adopción y los favoritos, y las ${d.ext2.operacionesNuevas} marcadas con §, con los horarios y las recomendaciones. Abreviaturas: SA = SUPER_ADMIN, AC = ADMIN_CLINICA, ` +
      'VET = VETERINARIO, CLI = CLIENTE; «Todos» es cualquier usuario autenticado; «Público» no exige token. Las rutas con `:id` esperan un UUID.',
    { keepNext: true }
  ),
  ...tabla({
    clave: 'operaciones',
    titulo: `Operaciones de la API REST (${o.operaciones}).`,
    fuente: 8,
    columnas: [
      { t: 'N.º', w: 5, a: 'centro' },
      { t: 'Método y ruta', w: 42 },
      { t: 'Rol', w: 11, a: 'centro' },
      { t: 'Descripción', w: 42 },
    ],
    filas: OPERACIONES.map(([ruta, rol, desc], i) => [`${i + 1}${NUEVAS.has(ruta) ? ' †' : AMPLIACION.has(ruta) ? ' ‡' : HORARIOS.has(ruta) ? ' §' : ''}`, e(ruta), rol, desc]),
    origen: 'especificación OpenAPI (backend/src/docs/openapi), en su orden; todas las rutas llevan el prefijo /api.',
  }),

  h2('Reglas de negocio y códigos de error'),
  parrafo(
    `Las reglas de dominio se validan antes de persistir y responden con un código HTTP y un \`error.code\` estables (${refTabla('reglas-negocio')}); ` +
      `sus constantes (${r.antelacionMinMin} minutos, ${r.maxDiasAdelante} días, ${r.ventanaEdicionHistoriaHoras} horas) viven en \`cita.rules.js\` e \`historia.rules.js\`. ` +
      'Una cita **PENDIENTE no ocupa el horario**: solo bloquean al veterinario las CONFIRMADA y EN_CURSO, de modo que varios clientes pueden pedir el mismo hueco y la clínica acepta una.',
    { keepNext: true }
  ),
  ...tabla({
    clave: 'reglas-negocio',
    titulo: 'Reglas de negocio, su validación y el error que producen.',
    fuente: 8,
    columnas: [
      { t: 'Regla', w: 18 },
      { t: 'Validación', w: 43 },
      { t: 'HTTP', w: 8, a: 'centro' },
      { t: 'Código', w: 31 },
    ],
    filas: [
      ['Fecha de la reserva', `Más de ${r.antelacionMinMin} minutos de antelación y como máximo ${r.maxDiasAdelante} días adelante.`, '422', e('FECHA_INVALIDA')],
      ['Clínica, servicio y veterinario', 'Clínica activa; servicio y veterinario activos de esa clínica.', '422', [e('CLINICA_NO_DISPONIBLE'), e('SERVICIO_INACTIVO'), e('VETERINARIO_INVALIDO')]],
      ['Horario del veterinario', `Si el veterinario definió su horario, la **solicitud del cliente** debe caber entera en un bloque de ese día (hora de ${d.ext2.zonaHoraria}); sin horario no hay restricción. El personal puede programar fuera de horario (la interfaz le pide confirmar). Guardar el horario exige bloques sin solapes, de a lo sumo ${d.ext2.maxBloquesPorDia} por día, y fechas especiales no pasadas.`, '422 / 403 / 400', [e('FUERA_DE_HORARIO'), e('HORARIO_AJENO'), e('VALIDATION_ERROR')]],
      ['Recomendaciones', `Texto plano de ${d.ext2.tituloMin} a ${d.ext2.tituloMax} (título) y ${d.ext2.contenidoMin} a ${d.ext2.contenidoMax} (texto) caracteres, sin HTML; todo el personal las ve, pero solo su autor (veterinario) y el administrador las modifican o borran. La vista pública solo trae las activas, sin autor.`, '403 / 404 / 400', [e('RECOMENDACION_AJENA'), e('RECOMENDACION_NO_ENCONTRADA'), e('VALIDATION_ERROR')]],
      ['Solapes de horario', 'Intervalos semiabiertos del veterinario contra citas CONFIRMADA o EN_CURSO, bajo candado (`pg_advisory_xact_lock`); una solicitud no puede ir sobre un hueco ocupado.', '409', e('HORARIO_NO_DISPONIBLE')],
      ['Solicitud duplicada', 'La misma mascota no puede tener otra cita vigente (PENDIENTE, CONFIRMADA o EN_CURSO) solapada en esa clínica.', '409', e('SOLICITUD_DUPLICADA')],
      ['Quién crea la cita', 'El cliente crea una solicitud (PENDIENTE, origen CLIENTE) con su mascota; el administrador o el veterinario, una CONFIRMADA (origen CLINICA; el veterinario, solo con su `veterinarioId`) con la mascota de cualquier cliente, localizado por correo exacto.', '403 / 404', [e('NO_ES_VETERINARIO_ASIGNADO'), e('TENANT_MISMATCH'), e('MASCOTA_NO_ENCONTRADA'), e('PACIENTE_NO_ENCONTRADO')]],
      ['Aceptar o rechazar una solicitud', `Solo el personal (el veterinario, si es el asignado). Aceptar exige que no haya vencido y revalida el solape con candado y \`updateMany\` condicional sobre PENDIENTE; rechazar exige \`motivoRechazo\` de ${r.motivoRechazoMin} a ${r.motivoRechazoMax} caracteres. La bandeja marca \`enConflicto\` sin rechazar sola.`, '422 / 409 / 400', [e('SOLICITUD_VENCIDA'), e('HORARIO_NO_DISPONIBLE'), e('CONFLICTO_ESTADO'), e('VALIDATION_ERROR')]],
      ['Máquina de estados', 'Solo existen las transiciones del mapa; el personal rechaza una PENDIENTE, no la cancela; cancelar antes de la hora e inasistencia desde la hora; el veterinario debe ser el asignado.', '422 / 403', [e('TRANSICION_INVALIDA'), e('ROL_NO_PERMITIDO'), e('NO_ES_VETERINARIO_ASIGNADO')]],
      ['Videollamada', `Cita virtual confirmada; el veterinario asignado la inicia desde ${r.ventanaInicioVirtualMin} minutos antes.`, '422', [e('NO_ES_VIRTUAL'), e('FUERA_DE_VENTANA')]],
      ['Historia clínica', `Solo el veterinario asignado, con la cita en curso o completada; una por cita; corregible ${r.ventanaEdicionHistoriaHoras} horas. El cliente solo la ve completada; el super administrador nunca (403).`, '422 / 409 / 404', [e('HISTORIA_NO_PERMITIDA'), e('HISTORIA_YA_EXISTE'), e('HISTORIA_NO_EDITABLE'), e('HISTORIA_NO_ENCONTRADA')]],
      ['Servicios, mascotas y veterinarios', 'No se elimina un servicio ni una mascota con citas; el nombre de un servicio es único en la clínica; no se desactiva a un veterinario con citas vigentes.', '409', [e('SERVICIO_CON_CITAS'), e('MASCOTA_CON_CITAS'), e('SERVICIO_DUPLICADO'), e('VETERINARIO_CON_CITAS_PENDIENTES')]],
      ['Unicidad de cuenta y de clínica', 'Correo único; slug único y no reservado (`cercanas`, `buscar`, `etiquetas`, `mia`, `admin`, `api`, `public`, `docs`).', '409 / 422', [e('EMAIL_DUPLICADO'), e('SLUG_DUPLICADO'), e('SLUG_RESERVADO')]],
      ['Subida de imágenes', `Un archivo de hasta ${r.logoMaxMiB} MiB en el campo \`logo\`, \`imagen\` o \`foto\`; el tipo se decide por los primeros bytes (PNG, JPEG o WebP).`, '400 / 413 / 415', [e('ARCHIVO_REQUERIDO'), e('ARCHIVO_DEMASIADO_GRANDE'), e('TIPO_ARCHIVO_NO_PERMITIDO')]],
      ['Tienda y stock', `Solo se piden productos activos con stock de una única clínica; el pedido admite hasta ${d.ext.maxItemsPedido} líneas y ${d.ext.maxPedidosPendientes} pendientes por cliente (bajo candado). El nombre del producto es único en la clínica y un producto con pedidos no se elimina.`, '409 / 422 / 404', [e('PRODUCTO_NO_DISPONIBLE'), e('PEDIDO_MULTICLINICA'), e('LIMITE_PEDIDOS_PENDIENTES'), e('PRODUCTO_DUPLICADO'), e('PRODUCTO_CON_PEDIDOS'), e('PRODUCTO_NO_ENCONTRADO'), e('PEDIDO_NO_ENCONTRADO')]],
      ['Confirmar y cancelar pedidos', 'Confirmar revalida y descuenta el stock en una transacción con `pg_advisory_xact_lock` por clínica (el último en llegar recibe 409); cancelar un pedido confirmado o listo lo devuelve. Rechazar y cancelar exigen un motivo; el cliente solo cancela uno pendiente.', '409 / 422', [e('STOCK_INSUFICIENTE'), e('TRANSICION_INVALIDA'), e('VALIDATION_ERROR')]],
      ['Adopción y fotos', `El catálogo público muestra las mascotas DISPONIBLES y EN_PROCESO de clínicas activas (las ADOPTADAS salen); hasta ${d.ext.maxFotosAdopcion} fotos por mascota (bajo candado); una mascota con solicitudes no se elimina.`, '409 / 404', [e('LIMITE_FOTOS'), e('MASCOTA_CON_SOLICITUDES'), e('MASCOTA_ADOPCION_NO_ENCONTRADA'), e('FOTO_NO_ENCONTRADA'), e('IMAGEN_NO_ENCONTRADA')]],
      ['Solicitar una adopción', `El cliente tiene una solicitud por mascota y hasta ${d.ext.maxSolicitudesAdopcionPendientes} pendientes en total; la mascota debe estar disponible.`, '409 / 404', [e('SOLICITUD_ADOPCION_DUPLICADA'), e('LIMITE_SOLICITUDES_PENDIENTES'), e('MASCOTA_NO_DISPONIBLE'), e('SOLICITUD_ADOPCION_NO_ENCONTRADA')]],
      ['Aprobar una adopción', 'Bajo candado por mascota, solo una solicitud se aprueba (409 `MASCOTA_NO_DISPONIBLE` para la otra); la mascota pasa a ADOPTADA y se crea la mascota del adoptante, sin duplicarla. Rechazar exige motivo.', '409 / 422', [e('MASCOTA_NO_DISPONIBLE'), e('TRANSICION_INVALIDA')]],
      ['Vencidos y favoritos', `Un pedido pendiente de más de ${d.ext.diasPedidoVencido} días y una solicitud de adopción de más de ${d.ext.diasSolicitudAdopcionVencida} se marcan \`vencido\` (dato calculado, sin tarea programada) y el personal los cierra con el motivo «${d.ext.motivoCierre}». Un cliente guarda hasta ${d.ext.limiteFavoritos} clínicas favoritas.`, '200 / 404', [e('CLINICA_NO_ENCONTRADA')]],
      ['Clínica suspendida', 'Su personal recibe 403; la clínica sale del catálogo y la búsqueda, su logo deja de servirse (404) y no admite reservas.', '403 / 404', [e('CLINICA_SUSPENDIDA'), e('LOGO_NO_ENCONTRADO')]],
      ['Límites de uso', `Más de ${r.loginMaxIntentos} intentos fallidos en ${r.loginVentanaMin} minutos por IP y correo (con \`Retry-After\`); más de ${r.chatMaxMensajes} mensajes del asistente por usuario y minuto.`, '429', [e('DEMASIADOS_INTENTOS'), e('DEMASIADOS_MENSAJES')]],
    ],
    origen: 'backend/src/modules/*/*.rules.js, backend/src/middlewares y backend/src/docs/openapi/errores.js.',
  }),

  parrafo(
    `El catálogo de errores de OpenAPI (\`CATALOGO_ERRORES\`) es la fuente única de los **${o.codigosError} códigos**; una prueba automática falla si el código emite uno ` +
      `que no está en él. La ${refTabla('codigos-error')} los agrupa por estado HTTP (un código con dos estados figura en ambas filas y lleva asterisco).`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'codigos-error',
    titulo: `Códigos de error de la API (${o.codigosError}) agrupados por estado HTTP.`,
    fuente: 8,
    columnas: [
      { t: 'HTTP', w: 8, a: 'centro' },
      { t: 'Significado', w: 16 },
      { t: 'Códigos (error.code)', w: 76 },
    ],
    filas: [
      ['400', 'Petición inválida', '`VALIDATION_ERROR`, `JSON_INVALIDO`, `PETICION_INVALIDA`*, `ARCHIVO_REQUERIDO`'],
      ['401', 'No autenticado', '`TOKEN_INVALIDO`, `CREDENCIALES_INVALIDAS`, `USUARIO_INACTIVO`*'],
      ['403', 'Sin permiso', '`USUARIO_INACTIVO`* (login), `CLINICA_SUSPENDIDA`, `ROL_NO_PERMITIDO`, `SIN_CLINICA`, `TENANT_MISMATCH`, `NO_ES_VETERINARIO_ASIGNADO`, `HORARIO_AJENO`, `RECOMENDACION_AJENA`'],
      ['404', 'No encontrado', '`RUTA_NO_ENCONTRADA`, `SERVICIO_NO_ENCONTRADO`, `LOGO_NO_ENCONTRADO`, `PRODUCTO_NO_ENCONTRADO`, `IMAGEN_NO_ENCONTRADA`, `PEDIDO_NO_ENCONTRADO`, `MASCOTA_ADOPCION_NO_ENCONTRADA`, `SOLICITUD_ADOPCION_NO_ENCONTRADA`, `FOTO_NO_ENCONTRADA`, `RECOMENDACION_NO_ENCONTRADA`, `CLINICA_NO_ENCONTRADA`, `MASCOTA_NO_ENCONTRADA`, `CITA_NO_ENCONTRADA`, `PACIENTE_NO_ENCONTRADO`, `VETERINARIO_NO_ENCONTRADO`, `HISTORIA_NO_ENCONTRADA`, `NO_ENCONTRADO`'],
      ['409', 'Conflicto', '`EMAIL_DUPLICADO`, `SERVICIO_DUPLICADO`, `SERVICIO_CON_CITAS`, `PRODUCTO_DUPLICADO`, `PRODUCTO_CON_PEDIDOS`, `STOCK_INSUFICIENTE`, `LIMITE_PEDIDOS_PENDIENTES`, `MASCOTA_NO_DISPONIBLE`, `SOLICITUD_ADOPCION_DUPLICADA`, `LIMITE_SOLICITUDES_PENDIENTES`, `LIMITE_FOTOS`, `MASCOTA_CON_SOLICITUDES`, `HORARIO_NO_DISPONIBLE`, `SOLICITUD_DUPLICADA`, `CONFLICTO_ESTADO`, `MASCOTA_CON_CITAS`, `SLUG_DUPLICADO`, `VETERINARIO_CON_CITAS_PENDIENTES`, `HISTORIA_YA_EXISTE`, `DUPLICADO`, `EN_USO`'],
      ['413', 'Cuerpo grande', '`PAYLOAD_DEMASIADO_GRANDE` (JSON de más de ' + r.jsonLimite + '), `ARCHIVO_DEMASIADO_GRANDE` (archivo de más de 1 MiB)'],
      ['415', 'Tipo no admitido', '`TIPO_ARCHIVO_NO_PERMITIDO`, `PETICION_INVALIDA`*'],
      ['422', 'Regla de negocio', '`PRODUCTO_NO_DISPONIBLE`, `PEDIDO_MULTICLINICA`, `CLINICA_NO_DISPONIBLE`, `SERVICIO_INACTIVO`, `VETERINARIO_INVALIDO`, `FECHA_INVALIDA`, `FUERA_DE_HORARIO`, `SOLICITUD_VENCIDA`, `TRANSICION_INVALIDA`, `NO_ES_VIRTUAL`, `FUERA_DE_VENTANA`, `SLUG_RESERVADO`, `HISTORIA_NO_PERMITIDA`, `HISTORIA_NO_EDITABLE`'],
      ['429', 'Demasiadas peticiones', '`DEMASIADOS_MENSAJES`, `DEMASIADOS_INTENTOS` (con `Retry-After`)'],
      ['500 / 503', 'Servidor', '`ERROR_INTERNO`, `TENANT_REQUERIDO` (500); `BASE_DE_DATOS_NO_DISPONIBLE` (503)'],
    ],
    origen: 'CATALOGO_ERRORES en backend/src/docs/openapi/errores.js. Los códigos DUPLICADO, NO_ENCONTRADO y EN_USO traducen los errores P2002, P2025 y P2003 de Prisma.',
  }),

  h2('Chat en tiempo real (Socket.io)'),
  parrafo(
    `Además de sus dos rutas REST, el asistente funciona por Socket.io en el espacio ${e('/chat')} del mismo servidor y puerto (no cuelga de ${e('/api')}; detrás de nginx llega por \`/socket.io/\`). ` +
      'El JWT viaja en `auth.token` del handshake, nunca en la URL, y la sesión se revalida en cada mensaje. Es un motor de reglas por palabras clave, sin IA generativa ni consejo médico, y el servidor no guarda la conversación. ' +
      'No aparece en Swagger UI porque OpenAPI no describe WebSockets (`npm run chat:test`: ' + d2.newman.chatComprobaciones + ').',
    { keepNext: true }
  ),
  ...tabla({
    clave: 'eventos-chat',
    titulo: 'Eventos del espacio de nombres /chat.',
    fuente: 8,
    columnas: [
      { t: 'Evento', w: 20 },
      { t: 'Dirección', w: 15 },
      { t: 'Contenido', w: 65 },
    ],
    filas: [
      [e('chat:bienvenida'), 'servidor → cliente', 'Una vez al conectar, con las sugerencias iniciales del rol; no consume cupo.'],
      [e('chat:mensaje'), 'cliente → servidor', `\`{ id, texto, clinicaSlug? }\` con confirmación (ack) obligatoria; \`texto\` de 1 a ${r.chatMaxCaracteres} caracteres. La respuesta viaja solo en el ack, con el mismo sobre que el REST.`],
      [e('chat:escribiendo'), 'servidor → cliente', '`{ activo }`: verdadero mientras el asistente procesa el mensaje y falso al terminar, también si falla.'],
      [e('chat:error'), 'servidor → cliente', '`{ code, message }` cuando la sesión deja de ser válida (`TOKEN_INVALIDO`, `USUARIO_INACTIVO`, `CLINICA_SUSPENDIDA`); después se cierra la conexión.'],
    ],
    origen: 'backend/README.md (Chat en tiempo real) y backend/src/modules/chatbot/chat.socket.js.',
  }),
  parrafo(
    `Los errores del handshake llegan como \`connect_error\` con el código en \`err.data.code\` (\`TOKEN_INVALIDO\`, \`USUARIO_INACTIVO\`, \`CLINICA_SUSPENDIDA\`, \`DEMASIADAS_CONEXIONES\` y \`ERROR_INTERNO\`). ` +
      `Los límites (${r.chatMaxCaracteres} caracteres, ${r.chatMaxMensajes} mensajes por usuario y minuto —compartidos con \`POST /chatbot/mensajes\`— y ${r.chatMaxSockets} conexiones) están en la sección 9; si el socket no es viable, la interfaz recurre al respaldo REST (sección 11).`
  ),
];
