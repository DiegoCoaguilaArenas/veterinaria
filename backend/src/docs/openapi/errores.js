'use strict';

/**
 * Catálogo de errores de la API y generador de respuestas de error OpenAPI.
 *
 * CATALOGO_ERRORES es la fuente única de los códigos de error documentados: el esquema `Error`
 * (enum de `error.code`), los `examples` de cada respuesta y los tests de paridad con el código
 * fuente salen de aquí. Cada entrada lista los status HTTP con los que el código real emite ese
 * `code` (USUARIO_INACTIVO es 403 en el login y 401 en authenticate) y un mensaje de ejemplo
 * copiado del código.
 *
 * Un código nuevo en el código fuente (AppError / denegar / fail) sin su entrada aquí hace
 * fallar tests/unit/openapi.test.js.
 */

const {
  ANTELACION_MINIMA_MIN,
  VENTANA_INICIO_VIRTUAL_MIN,
} = require('../../modules/citas/cita.rules');
const { SLUGS_RESERVADOS } = require('../../modules/clinicas/clinica.rules');
const { ESTADOS_CON_HISTORIA, VENTANA_EDICION_HORAS } = require('../../modules/historias/historia.rules');

/**
 * @typedef {Object} EntradaCatalogo
 * @property {number[]} status   Status HTTP con los que se emite el código.
 * @property {string}   mensaje  Mensaje de ejemplo (el de la respuesta real, en español).
 * @property {string}   cuando   Cuándo ocurre (resumen corto, se usa como `summary` del ejemplo).
 * @property {*}        [detalles] `error.details` de ejemplo (si el código real lo envía).
 */

/** @type {Record<string, EntradaCatalogo>} */
const CATALOGO_ERRORES = {
  // --- Validación y formato de la petición ------------------------------------------------
  VALIDATION_ERROR: {
    status: [400],
    mensaje: 'Los datos enviados no son válidos',
    cuando: 'Algún campo del cuerpo, de la ruta o de la query no cumple las reglas',
    detalles: [{ campo: 'campo', mensaje: 'Este campo es obligatorio' }],
  },
  JSON_INVALIDO: {
    status: [400],
    mensaje: 'El cuerpo de la petición no es un JSON válido',
    cuando: 'El cuerpo no se puede interpretar como JSON',
  },
  PETICION_INVALIDA: {
    status: [400, 415],
    mensaje: 'unsupported charset "UTF-16"',
    cuando: 'Otro error 4xx lanzado por Express o body-parser (el mensaje es el original)',
  },
  PAYLOAD_DEMASIADO_GRANDE: {
    status: [413],
    mensaje: 'El cuerpo de la petición es demasiado grande',
    cuando: 'El cuerpo JSON supera el límite de 100 kb (la subida de archivos tiene su propio código: ARCHIVO_DEMASIADO_GRANDE)',
  },
  RUTA_NO_ENCONTRADA: {
    status: [404],
    mensaje: 'Ruta no encontrada: GET /api/nope',
    cuando: 'La URL no corresponde a ningún endpoint',
  },

  // --- Autenticación y autorización -------------------------------------------------------
  TOKEN_INVALIDO: {
    status: [401],
    mensaje: 'Debes iniciar sesión para acceder a este recurso',
    cuando: 'Token ausente, malformado, con firma errónea o expirado',
  },
  CREDENCIALES_INVALIDAS: {
    status: [401],
    mensaje: 'Correo o contraseña incorrectos',
    cuando: 'Correo o contraseña incorrectos (mismo mensaje exista o no el correo)',
  },
  USUARIO_INACTIVO: {
    status: [401, 403],
    mensaje: 'Tu usuario no existe o está desactivado',
    cuando: 'El usuario del token ya no existe o fue desactivado (401); login con usuario desactivado (403)',
  },
  CLINICA_SUSPENDIDA: {
    status: [403],
    mensaje: 'La clínica a la que perteneces está suspendida',
    cuando: 'Personal (ADMIN_CLINICA / VETERINARIO) de una clínica suspendida',
  },
  ROL_NO_PERMITIDO: {
    status: [403],
    mensaje: 'Tu rol no tiene permiso para realizar esta acción',
    cuando: 'El rol del usuario no puede ejecutar la operación',
  },
  SIN_CLINICA: {
    status: [403],
    mensaje: 'Tu usuario no está asociado a ninguna clínica',
    cuando: 'La operación exige pertenecer a una clínica y el usuario no tiene clínica',
  },
  TENANT_MISMATCH: {
    status: [403],
    mensaje: 'No puedes crear citas en otra clínica',
    cuando: 'Un ADMIN_CLINICA indicó en el cuerpo una clínica distinta de la suya',
  },
  NO_ES_VETERINARIO_ASIGNADO: {
    status: [403],
    mensaje: 'No eres el veterinario asignado a esta cita',
    cuando: 'Un veterinario intenta actuar sobre la cita de otro, o crear una cita asignada a otro veterinario',
  },

  // --- Cuentas ----------------------------------------------------------------------------
  EMAIL_DUPLICADO: {
    status: [409],
    mensaje: 'Ya existe una cuenta con ese correo',
    cuando: 'Ya hay una cuenta registrada con ese correo',
  },

  // --- Servicios y clínicas ---------------------------------------------------------------
  SERVICIO_NO_ENCONTRADO: {
    status: [404],
    mensaje: 'El servicio no existe en tu clínica',
    cuando: 'El servicio no existe o pertenece a otra clínica',
  },
  SERVICIO_DUPLICADO: {
    status: [409],
    mensaje: 'Ya existe un servicio con ese nombre en tu clínica',
    cuando: 'Otro servicio de la clínica tiene el mismo nombre (sin distinguir mayúsculas)',
  },
  SERVICIO_CON_CITAS: {
    status: [409],
    mensaje: 'El servicio tiene citas asociadas y no puede eliminarse. Desactívalo en su lugar.',
    cuando: 'Se intenta eliminar un servicio que ya se usó en alguna cita',
  },
  // --- Logo de la clínica (subida y descarga de archivos) -----------------------------------
  ARCHIVO_REQUERIDO: {
    status: [400],
    mensaje: 'Debes adjuntar un archivo en el campo "logo"',
    cuando: 'La petición multipart no trae ningún archivo en el campo esperado (`logo`, `imagen` o `foto`, según la operación) o no es multipart',
  },
  ARCHIVO_DEMASIADO_GRANDE: {
    status: [413],
    mensaje: 'El archivo supera el tamaño máximo permitido de 1 MB',
    cuando: 'El archivo subido pesa más de 1 MiB',
  },
  TIPO_ARCHIVO_NO_PERMITIDO: {
    status: [415],
    mensaje: 'Solo se admiten imágenes PNG, JPEG o WebP',
    cuando: 'Los primeros bytes del archivo no son de un PNG, JPEG o WebP (SVG, GIF, texto... se rechazan; el nombre y el tipo declarado se ignoran)',
  },
  LOGO_NO_ENCONTRADO: {
    status: [404],
    mensaje: 'La clínica no tiene un logo disponible',
    cuando: 'La clínica no existe, está suspendida o no tiene un logo subido (el logo por URL externa no se sirve aquí)',
  },
  // --- Tienda: productos y pedidos ---------------------------------------------------------
  PRODUCTO_NO_ENCONTRADO: {
    status: [404],
    mensaje: 'El producto no existe en tu clínica',
    cuando: 'El producto no existe o pertenece a otra clínica (no se distingue)',
  },
  PRODUCTO_DUPLICADO: {
    status: [409],
    mensaje: 'Ya existe un producto con ese nombre en tu clínica',
    cuando: 'El nombre del producto ya existe en la clínica (sin distinguir mayúsculas)',
  },
  PRODUCTO_CON_PEDIDOS: {
    status: [409],
    mensaje: 'El producto tiene pedidos: desactívalo en lugar de eliminarlo',
    cuando: 'Se intenta eliminar un producto que ya se pidió alguna vez (los pedidos conservan su historial)',
  },
  IMAGEN_NO_ENCONTRADA: {
    status: [404],
    mensaje: 'El producto no tiene una imagen disponible',
    cuando: 'La clínica está suspendida, el producto no existe, es de otra clínica, está inactivo o no tiene imagen',
  },
  PEDIDO_NO_ENCONTRADO: {
    status: [404],
    mensaje: 'El pedido no existe',
    cuando: 'El pedido no existe o es de otro cliente o de otra clínica (no se distingue)',
  },
  PRODUCTO_NO_DISPONIBLE: {
    status: [422],
    mensaje: 'Uno o más productos ya no están disponibles',
    cuando: 'Algún producto del pedido no existe, está inactivo o es de una clínica suspendida',
    detalles: [{ productoId: '7d1c2b9e-4a53-4c0e-9f6a-2b8e5d3a1c47', mensaje: 'El producto no existe o ya no está disponible' }],
  },
  PEDIDO_MULTICLINICA: {
    status: [422],
    mensaje: 'Un pedido solo puede tener productos de una clínica',
    cuando: 'Los productos del pedido pertenecen a más de una clínica',
  },
  STOCK_INSUFICIENTE: {
    status: [409],
    mensaje: 'No hay stock suficiente para uno o más productos',
    cuando: 'Al crear el pedido, o al confirmarlo (se revalida bajo candado), alguna cantidad supera el stock actual',
    detalles: [{ productoId: '7d1c2b9e-4a53-4c0e-9f6a-2b8e5d3a1c47', nombre: 'Collar antipulgas', solicitado: 3, disponible: 2 }],
  },
  LIMITE_PEDIDOS_PENDIENTES: {
    status: [409],
    mensaje: 'Ya tienes 5 pedidos pendientes. Espera la respuesta de la clínica o cancela alguno',
    cuando: 'El cliente ya tiene el máximo de pedidos PENDIENTES (5)',
  },
  // --- Adopción: mascotas, fotos y solicitudes -----------------------------------------------
  MASCOTA_ADOPCION_NO_ENCONTRADA: {
    status: [404],
    mensaje: 'La mascota en adopción no existe en tu clínica',
    cuando: 'La mascota no existe o es de otra clínica (panel), o ya no está en adopción / su clínica está suspendida (público y solicitudes)',
  },
  SOLICITUD_ADOPCION_NO_ENCONTRADA: {
    status: [404],
    mensaje: 'La solicitud de adopción no existe',
    cuando: 'La solicitud no existe o es de otro cliente o de otra clínica (no se distingue)',
  },
  FOTO_NO_ENCONTRADA: {
    status: [404],
    mensaje: 'La foto no existe',
    cuando: 'La foto no existe, no es de esa mascota, su clínica está suspendida o el archivo ya no está en el almacenamiento',
  },
  MASCOTA_NO_DISPONIBLE: {
    status: [409],
    mensaje: 'Esta mascota ya fue adoptada y no admite más solicitudes',
    cuando: 'La mascota ya está ADOPTADA: no admite solicitudes, no cambia de estado y no se puede aprobar otra solicitud',
  },
  SOLICITUD_ADOPCION_DUPLICADA: {
    status: [409],
    mensaje: 'Ya tienes una solicitud pendiente para esta mascota',
    cuando: 'El cliente ya tiene una solicitud PENDIENTE para esa mascota',
  },
  LIMITE_SOLICITUDES_PENDIENTES: {
    status: [409],
    mensaje: 'Ya tienes 5 solicitudes de adopción pendientes. Espera la respuesta de las clínicas o cancela alguna',
    cuando: 'El cliente ya tiene el máximo de solicitudes de adopción PENDIENTES (5)',
  },
  LIMITE_FOTOS: {
    status: [409],
    mensaje: 'Cada mascota admite como máximo 4 fotos: elimina alguna antes de subir otra',
    cuando: 'La mascota ya tiene el máximo de fotos (4); se comprueba bajo candado',
  },
  MASCOTA_CON_SOLICITUDES: {
    status: [409],
    mensaje: 'La mascota tiene solicitudes de adopción y no puede eliminarse: se conserva su historial',
    cuando: 'Se intenta eliminar una mascota en adopción que tiene solicitudes (de cualquier estado)',
  },
  CLINICA_NO_ENCONTRADA: {
    status: [404],
    mensaje: 'La clínica no existe',
    cuando: 'La clínica no existe (en el catálogo público, también si está suspendida)',
  },

  // --- Citas ------------------------------------------------------------------------------
  CLINICA_NO_DISPONIBLE: {
    status: [422],
    mensaje: 'La clínica no está disponible para reservar citas',
    cuando: 'La clínica está suspendida y no admite reservas',
  },
  SERVICIO_INACTIVO: {
    status: [422],
    mensaje: 'El servicio no está disponible para reservas',
    cuando: 'El servicio está desactivado',
  },
  VETERINARIO_INVALIDO: {
    status: [422],
    mensaje: 'El veterinario no existe, no está activo o no pertenece a esta clínica',
    cuando: 'El veterinario indicado no es un veterinario activo de esa clínica',
  },
  MASCOTA_NO_ENCONTRADA: {
    status: [404],
    mensaje: 'La mascota no existe',
    cuando: 'La mascota no existe o no se puede usar para reservar con tu rol',
  },
  FECHA_INVALIDA: {
    status: [422],
    mensaje: `La cita debe reservarse con más de ${ANTELACION_MINIMA_MIN} minutos de anticipación`,
    cuando: 'La fecha no cumple la antelación mínima o supera el máximo de días por adelantado',
  },
  FUERA_DE_HORARIO: {
    status: [422],
    mensaje: 'El veterinario no atiende en ese día y horario. Elige una hora dentro de su horario',
    cuando:
      'Una SOLICITUD del CLIENTE cae fuera del horario que el veterinario definió (semana tipo y excepciones). ' +
      'El personal no recibe este error: puede programar fuera de horario',
  },
  RECOMENDACION_NO_ENCONTRADA: {
    status: [404],
    mensaje: 'La recomendación no existe en tu clínica',
    cuando: 'La recomendación no existe o es de otra clínica (no se distingue)',
  },
  RECOMENDACION_AJENA: {
    status: [403],
    mensaje: 'Solo su autor o el administrador de la clínica pueden modificar esta recomendación',
    cuando: 'Un VETERINARIO intenta modificar o borrar una recomendación escrita por otro (el administrador sí puede con cualquiera de su clínica)',
  },
  BANNER_NO_ENCONTRADO: {
    status: [404],
    mensaje: 'El banner no existe',
    cuando: 'El banner no existe (o ya se eliminó)',
  },
  RESENA_NO_ENCONTRADA: {
    status: [404],
    mensaje: 'La reseña no existe',
    cuando: 'La reseña no existe o es de otro cliente (no se distingue)',
  },
  RESENA_DUPLICADA: {
    status: [409],
    mensaje: 'Ya calificaste esta cita',
    cuando: 'La cita ya tiene una reseña (solo hay una por cita; se puede editar con PATCH)',
  },
  CITA_NO_COMPLETADA: {
    status: [422],
    mensaje: 'Solo puedes calificar una cita que ya se completó',
    cuando: 'El cliente intenta reseñar una cita que no está COMPLETADA',
  },
  INVITACION_NO_ENCONTRADA: {
    status: [404],
    mensaje: 'La invitación no existe o ya se usó',
    cuando: 'El token no corresponde a ninguna invitación pendiente (no existe, se revocó o ya se aceptó)',
  },
  INVITACION_EXPIRADA: {
    status: [410],
    mensaje: 'La invitación venció: pide una nueva',
    cuando: 'La invitación pasó su fecha de vencimiento (7 días)',
  },
  INVITACION_PENDIENTE: {
    status: [409],
    mensaje: 'Ya hay una invitación pendiente para ese correo',
    cuando: 'Ya existe una invitación vigente para ese correo (revócala antes de crear otra)',
  },
  USUARIO_NO_ENCONTRADO: {
    status: [404],
    mensaje: 'La cuenta no existe',
    cuando: 'La cuenta no existe o no es una cuenta de la plataforma (SUPER_ADMIN o EDITOR_CONTENIDO)',
  },
  AUTOACCION_NO_PERMITIDA: {
    status: [422],
    mensaje: 'No puedes desactivar tu propia cuenta',
    cuando: 'El superadministrador intenta desactivar su propia cuenta',
  },
  HORARIO_AJENO: {
    status: [403],
    mensaje: 'Solo puedes gestionar tu propio horario',
    cuando: 'Un VETERINARIO intenta ver o guardar el horario de otro veterinario (el administrador sí puede con cualquiera de su clínica)',
  },
  HORARIO_NO_DISPONIBLE: {
    status: [409],
    mensaje: 'El veterinario ya tiene una cita en ese horario',
    cuando:
      'El veterinario ya tiene una cita CONFIRMADA o EN_CURSO que se solapa (las solicitudes PENDIENTE no ocupan el horario, ' +
      'pero no se pueden enviar sobre un hueco ya ocupado ni aceptar si el hueco se ocupó)',
  },
  SOLICITUD_DUPLICADA: {
    status: [409],
    mensaje: 'Esta mascota ya tiene una cita o solicitud en ese horario',
    cuando: 'La misma mascota ya tiene una cita vigente (PENDIENTE, CONFIRMADA o EN_CURSO) que se solapa en esa clínica',
  },
  SOLICITUD_VENCIDA: {
    status: [422],
    mensaje: 'La solicitud ya venció: la hora de la cita ya pasó, no se puede aceptar. Recházala o pide una nueva',
    cuando: 'Se intenta aceptar una solicitud cuya hora de inicio ya pasó',
  },
  CITA_NO_ENCONTRADA: {
    status: [404],
    mensaje: 'La cita no existe',
    cuando: 'La cita no existe o está fuera del alcance del usuario',
  },
  CONFLICTO_ESTADO: {
    status: [409],
    mensaje: 'La cita cambió de estado mientras la modificabas. Recárgala e inténtalo de nuevo',
    cuando: 'Otra petición cambió el estado de la cita (o del pedido) mientras se procesaba esta',
  },
  TRANSICION_INVALIDA: {
    status: [422],
    mensaje: 'No se puede pasar una cita de COMPLETADA a PENDIENTE',
    cuando: 'La transición de estado no existe o no se cumple su condición temporal',
  },
  NO_ES_VIRTUAL: {
    status: [422],
    mensaje: 'La cita no es virtual',
    cuando: 'Se intenta iniciar la videollamada de una cita PRESENCIAL',
  },
  FUERA_DE_VENTANA: {
    status: [422],
    mensaje: `Solo puedes iniciar la videollamada desde ${VENTANA_INICIO_VIRTUAL_MIN} minutos antes de la cita hasta que termine`,
    cuando: 'La videollamada se intenta iniciar fuera de su ventana horaria',
  },

  // --- Pacientes (personal) ----------------------------------------------------------------
  PACIENTE_NO_ENCONTRADO: {
    status: [404],
    mensaje: 'No hay ningún cliente con ese correo',
    cuando: 'No existe un cliente activo con ese correo exacto',
  },

  // --- Mascotas y alta de clínicas --------------------------------------------------------
  MASCOTA_CON_CITAS: {
    status: [409],
    mensaje: 'La mascota tiene citas asociadas y no puede eliminarse.',
    cuando: 'Se intenta eliminar una mascota que tiene (o tuvo) alguna cita',
  },
  SLUG_DUPLICADO: {
    status: [409],
    mensaje: 'Ya existe una clínica con ese slug',
    cuando: 'Otra clínica ya usa ese slug (indicado o generado a partir del nombre)',
  },
  SLUG_RESERVADO: {
    status: [422],
    mensaje: 'Ese slug está reservado por el sistema',
    cuando: `El slug coincide con una palabra reservada (${SLUGS_RESERVADOS.join(', ')})`,
  },

  // --- Equipo e historia clínica ----------------------------------------------------------
  VETERINARIO_NO_ENCONTRADO: {
    status: [404],
    mensaje: 'El veterinario no existe en tu clínica',
    cuando: 'El veterinario no existe, es de otra clínica o el usuario no es un veterinario',
  },
  VETERINARIO_CON_CITAS_PENDIENTES: {
    status: [409],
    mensaje: 'El veterinario tiene citas pendientes, confirmadas o en curso. Reasígnalas o cancélalas antes de desactivarlo',
    cuando: 'Se intenta desactivar a un veterinario con citas PENDIENTE, CONFIRMADA o EN_CURSO (de cualquier fecha)',
    detalles: { citasPendientes: 2 },
  },
  HISTORIA_NO_ENCONTRADA: {
    status: [404],
    mensaje: 'La cita no tiene historia clínica registrada',
    cuando: 'La cita no tiene historia clínica (para el CLIENTE, también mientras la cita no está COMPLETADA)',
  },
  HISTORIA_YA_EXISTE: {
    status: [409],
    mensaje: 'La cita ya tiene una historia clínica registrada',
    cuando: 'Se intenta registrar la historia de una cita que ya tiene una (cada cita admite una sola)',
  },
  HISTORIA_NO_PERMITIDA: {
    status: [422],
    mensaje: `La historia clínica solo se registra en citas ${ESTADOS_CON_HISTORIA.join(' o ')}`,
    cuando: `La cita no está en un estado que admita historia (${ESTADOS_CON_HISTORIA.join(' o ')})`,
  },
  HISTORIA_NO_EDITABLE: {
    status: [422],
    mensaje: `La historia clínica solo se puede editar durante ${VENTANA_EDICION_HORAS} horas desde que se registró`,
    cuando: `Pasaron ${VENTANA_EDICION_HORAS} horas desde que se registró la historia`,
  },

  // --- Chatbot ----------------------------------------------------------------------------
  DEMASIADOS_MENSAJES: {
    status: [429],
    mensaje: 'Has enviado demasiados mensajes; espera un momento antes de seguir',
    cuando: 'Se superó el límite de mensajes al asistente por minuto',
    detalles: { reintentarEnSeg: 30 },
  },

  DEMASIADOS_INTENTOS: {
    status: [429],
    mensaje: 'Demasiados intentos fallidos; espera unos minutos antes de volver a intentarlo',
    cuando:
      'Se superó el límite de intentos fallidos por IP y correo (login, registro) o por IP y usuario (cambio de contraseña); ' +
      'la respuesta no depende de que el correo exista y trae la cabecera `Retry-After`',
    detalles: { reintentarEnSeg: 600 },
  },

  // --- Errores genéricos de base de datos y del servidor -----------------------------------
  DUPLICADO: {
    status: [409],
    mensaje: 'Ya existe un registro con esos datos',
    cuando: 'Violación de unicidad detectada por la base de datos (Prisma P2002)',
    detalles: { campos: ['clinica_id', 'nombre'] },
  },
  NO_ENCONTRADO: {
    status: [404],
    mensaje: 'El recurso solicitado no existe',
    cuando: 'La base de datos no encontró el registro (Prisma P2025)',
  },
  EN_USO: {
    status: [409],
    mensaje: 'El recurso está en uso o referencia datos inexistentes',
    cuando: 'Violación de clave foránea (Prisma P2003)',
  },
  BASE_DE_DATOS_NO_DISPONIBLE: {
    status: [503],
    mensaje: 'El servicio no está disponible temporalmente',
    cuando: 'No se pudo conectar con la base de datos',
  },
  ERROR_INTERNO: {
    status: [500],
    mensaje: 'Ocurrió un error interno del servidor',
    cuando: 'Error no controlado del servidor',
  },
  TENANT_REQUERIDO: {
    status: [500],
    mensaje: 'Error interno del servidor: falta el contexto de clínica (tenantId)',
    cuando: 'Bug interno: una operación de clínica se ejecutó sin tenant (nunca consulta sin filtro)',
  },
};

// Descripción por defecto de la respuesta según el status (si no se indica otra).
const DESCRIPCION_POR_STATUS = {
  400: 'Petición inválida',
  401: 'No autenticado',
  403: 'Sin permiso',
  404: 'No encontrado',
  409: 'Conflicto con el estado actual',
  413: 'Cuerpo demasiado grande',
  415: 'Tipo de contenido no soportado',
  422: 'Regla de negocio incumplida',
  429: 'Límite de peticiones superado',
  500: 'Error interno del servidor',
  503: 'Servicio no disponible',
};

/**
 * Respuesta de error OpenAPI (Response Object) con un `example` por código. La clave de cada
 * ejemplo ES el `error.code`, de modo que los tests pueden comprobar que la respuesta real usa
 * un código documentado.
 *
 * @param {number}   status       Status HTTP de la respuesta.
 * @param {string[]} codigos      Códigos de CATALOGO_ERRORES que puede devolver con ese status.
 * @param {string}   [descripcion] Descripción de la respuesta.
 * @param {Record<string, { summary?: string, message?: string, details?: * }>} [sobrescribir]
 *        Resumen/mensaje/detalles específicos de la operación para algún código (ejemplos más realistas).
 */
function respuestaError(status, codigos, descripcion, sobrescribir = {}) {
  if (!Array.isArray(codigos) || codigos.length === 0) {
    throw new Error(`respuestaError(${status}): se requiere al menos un código`);
  }

  const examples = {};
  for (const code of codigos) {
    const entrada = CATALOGO_ERRORES[code];
    if (!entrada) throw new Error(`respuestaError: el código "${code}" no está en CATALOGO_ERRORES`);
    if (!entrada.status.includes(status)) {
      throw new Error(`respuestaError: el código "${code}" no se emite con el status ${status} (${entrada.status.join(', ')})`);
    }

    const ajuste = sobrescribir[code] || {};
    const detalles = ajuste.details !== undefined ? ajuste.details : entrada.detalles;
    const error = { code };
    if (detalles !== undefined) error.details = detalles;

    examples[code] = {
      summary: ajuste.summary || entrada.cuando,
      value: { success: false, message: ajuste.message || entrada.mensaje, error },
    };
  }

  // Un 400 que solo puede ser VALIDATION_ERROR siempre lleva `details` por campo.
  const soloValidacion = status === 400 && codigos.length === 1 && codigos[0] === 'VALIDATION_ERROR';
  const esquema = { $ref: `#/components/schemas/${soloValidacion ? 'ErrorValidacion' : 'Error'}` };

  return {
    description: descripcion || DESCRIPCION_POR_STATUS[status] || `Error ${status}`,
    content: { 'application/json': { schema: esquema, examples } },
  };
}

module.exports = { CATALOGO_ERRORES, respuestaError };
