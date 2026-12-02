'use strict';

/**
 * components del spec OpenAPI para la adopción de mascotas: schemas y parámetros. Los enums se IMPORTAN de
 * src/constants/* y los límites de los cuerpos replican los esquemas Zod de
 * src/modules/{adopciones,solicitudesAdopcion}/*.schema.js (tests/unit/openapi.test.js comprueba la paridad campo a campo).
 */

const { CLAVES_ESPECIE, ESPECIES_ADOPCION } = require('../../constants/especies');
const {
  ESTADO_ADOPCION,
  ESTADO_SOLICITUD_ADOPCION,
  SEXO_ADOPCION,
  TAMANO_ADOPCION,
  MAX_FOTOS_ADOPCION,
  MAX_SOLICITUDES_ADOPCION_PENDIENTES_CLIENTE,
  DIAS_SOLICITUD_ADOPCION_VENCIDA,
} = require('../../constants/tienda');
const { ESTADOS_EDITABLES } = require('../../modules/adopciones/adopcion.rules');
const { MOTIVO_MIN, MOTIVO_MAX } = require('../../modules/solicitudesAdopcion/solicitudAdopcion.rules');
const { MAX_BYTES_IMAGEN } = require('../../middlewares/subirArchivo');
const { ref } = require('./utils');

const uuid = (description, extra = {}) => ({ type: 'string', format: 'uuid', description, ...extra });
const fechaHora = (description) => ({ type: 'string', format: 'date-time', description });

// Ruta pública de una foto: /public/adopciones/<mascota>/fotos/<foto>?v=<8 caracteres>.
const PATRON_FOTO = '^/public/adopciones/[0-9a-f-]{36}/fotos/[0-9a-f-]{36}\\?v=[0-9a-f]{8}$';
const urlFoto = { type: 'string', pattern: PATRON_FOTO, description: 'Ruta pública de la foto (`GET /public/adopciones/{id}/fotos/{fotoId}`, con `?v=` para la caché).' };

const descripcionEspecies = Object.entries(ESPECIES_ADOPCION).map(([clave, nombre]) => `\`${clave}\` (${nombre})`).join(', ');

const schemas = {
  EspecieAdopcion: { type: 'string', enum: [...CLAVES_ESPECIE], description: `Especie de la mascota en adopción: ${descripcionEspecies}.` },
  SexoAdopcion: { type: 'string', enum: Object.values(SEXO_ADOPCION), description: 'Sexo de la mascota.' },
  TamanoAdopcion: { type: 'string', enum: Object.values(TAMANO_ADOPCION), description: 'Tamaño aproximado: `PEQUENO`, `MEDIANO` o `GRANDE`.' },
  EstadoAdopcion: {
    type: 'string',
    enum: Object.values(ESTADO_ADOPCION),
    description:
      '`DISPONIBLE` y `EN_PROCESO` se muestran al público y admiten solicitudes (el personal alterna entre ambos a mano); `ADOPTADA` solo se alcanza al ' +
      'aprobar una solicitud: deja de aparecer en el listado público pero se conserva en el panel.',
  },
  EstadoSolicitudAdopcion: {
    type: 'string',
    enum: Object.values(ESTADO_SOLICITUD_ADOPCION),
    description:
      '`PENDIENTE`, `APROBADA` (la mascota pasa a ADOPTADA), `RECHAZADA` (con motivo) o `CANCELADA` (por el cliente). «En conflicto» no es un estado: ' +
      'es una marca (`enConflicto`) de una PENDIENTE cuya mascota ya fue adoptada por otra solicitud.',
  },

  FotoAdopcion: {
    type: 'object',
    description: 'Foto de una mascota. `orden` 0 es la portada.',
    required: ['id', 'orden', 'url'],
    properties: {
      id: uuid('Identificador de la foto.'),
      orden: { type: 'integer', minimum: 0, maximum: MAX_FOTOS_ADOPCION - 1, description: 'Posición en la galería (0 = portada).' },
      url: urlFoto,
    },
  },

  MascotaAdopcion: {
    type: 'object',
    description: 'Mascota en adopción tal como la ve el personal de su clínica (ficha completa, fotos y solicitudes pendientes).',
    required: [
      'id', 'nombre', 'especie', 'especieNombre', 'raza', 'sexo', 'edadMeses', 'tamano', 'vacunado', 'esterilizado', 'estado', 'clinicaId',
      'descripcion', 'estadoSalud', 'caracter', 'adoptadaEn', 'createdAt', 'updatedAt', 'fotos', 'portadaUrl', 'solicitudesPendientes',
    ],
    properties: {
      id: uuid('Identificador de la mascota en adopción.'),
      nombre: { type: 'string' },
      especie: ref('EspecieAdopcion'),
      especieNombre: { type: 'string', description: 'Nombre legible de la especie (p. ej. `Perro`).' },
      raza: { type: 'string', nullable: true },
      sexo: ref('SexoAdopcion'),
      edadMeses: { type: 'integer', minimum: 0, maximum: 360, description: 'Edad aproximada en meses.' },
      tamano: ref('TamanoAdopcion'),
      vacunado: { type: 'boolean' },
      esterilizado: { type: 'boolean' },
      estado: ref('EstadoAdopcion'),
      clinicaId: uuid('Clínica que la publica.'),
      descripcion: { type: 'string' },
      estadoSalud: { type: 'string', nullable: true },
      caracter: { type: 'string', nullable: true },
      adoptadaEn: { ...fechaHora('Cuándo se aprobó la adopción (solo `ADOPTADA`).'), nullable: true },
      createdAt: fechaHora('Fecha de publicación (UTC).'),
      updatedAt: fechaHora('Fecha de la última modificación (UTC).'),
      fotos: { type: 'array', items: ref('FotoAdopcion'), description: `Hasta ${MAX_FOTOS_ADOPCION} fotos, ordenadas.` },
      portadaUrl: { ...urlFoto, nullable: true, description: 'Ruta de la portada (la foto de orden 0) o `null` si no tiene fotos.' },
      solicitudesPendientes: { type: 'integer', minimum: 0, description: 'Solicitudes `PENDIENTE` de esta mascota.' },
    },
  },

  ClinicaDeAdopcion: {
    type: 'object',
    description: 'Clínica que publica la mascota (resumen público).',
    required: ['id', 'nombre', 'slug', 'direccion'],
    properties: { id: uuid('Identificador de la clínica.'), nombre: { type: 'string' }, slug: { type: 'string' }, direccion: { type: 'string' } },
  },

  ClinicaDeAdopcionDetalle: {
    type: 'object',
    description: 'Clínica en el detalle público de una mascota: añade su teléfono (ya público en su ficha).',
    required: ['id', 'nombre', 'slug', 'direccion', 'telefono'],
    properties: {
      id: uuid('Identificador de la clínica.'),
      nombre: { type: 'string' },
      slug: { type: 'string' },
      direccion: { type: 'string' },
      telefono: { type: 'string', nullable: true },
    },
  },

  TarjetaAdopcion: {
    type: 'object',
    description: 'Mascota en el listado público: ficha corta, portada y clínica. Nunca incluye datos de clientes ni de solicitudes.',
    required: ['id', 'nombre', 'especie', 'especieNombre', 'raza', 'sexo', 'edadMeses', 'tamano', 'vacunado', 'esterilizado', 'estado', 'portadaUrl', 'clinica'],
    properties: {
      id: uuid('Identificador de la mascota en adopción.'),
      nombre: { type: 'string' },
      especie: ref('EspecieAdopcion'),
      especieNombre: { type: 'string' },
      raza: { type: 'string', nullable: true },
      sexo: ref('SexoAdopcion'),
      edadMeses: { type: 'integer', minimum: 0, maximum: 360 },
      tamano: ref('TamanoAdopcion'),
      vacunado: { type: 'boolean' },
      esterilizado: { type: 'boolean' },
      estado: { type: 'string', enum: [ESTADO_ADOPCION.DISPONIBLE, ESTADO_ADOPCION.EN_PROCESO], description: 'Solo `DISPONIBLE` o `EN_PROCESO` (las adoptadas no se listan).' },
      portadaUrl: { ...urlFoto, nullable: true },
      clinica: ref('ClinicaDeAdopcion'),
      distanciaKm: { type: 'number', minimum: 0, description: 'Distancia en km a la clínica. Solo si la petición trae `lat` y `lng`.' },
    },
  },

  DetalleAdopcion: {
    type: 'object',
    description: 'Detalle público de una mascota en adopción: ficha completa, galería y datos de la clínica (sin datos de clientes).',
    required: [
      'id', 'nombre', 'especie', 'especieNombre', 'raza', 'sexo', 'edadMeses', 'tamano', 'vacunado', 'esterilizado', 'estado',
      'descripcion', 'estadoSalud', 'caracter', 'createdAt', 'fotos', 'portadaUrl', 'clinica',
    ],
    properties: {
      id: uuid('Identificador de la mascota en adopción.'),
      nombre: { type: 'string' },
      especie: ref('EspecieAdopcion'),
      especieNombre: { type: 'string' },
      raza: { type: 'string', nullable: true },
      sexo: ref('SexoAdopcion'),
      edadMeses: { type: 'integer', minimum: 0, maximum: 360 },
      tamano: ref('TamanoAdopcion'),
      vacunado: { type: 'boolean' },
      esterilizado: { type: 'boolean' },
      estado: { type: 'string', enum: [ESTADO_ADOPCION.DISPONIBLE, ESTADO_ADOPCION.EN_PROCESO] },
      descripcion: { type: 'string' },
      estadoSalud: { type: 'string', nullable: true },
      caracter: { type: 'string', nullable: true },
      createdAt: fechaHora('Fecha de publicación (UTC).'),
      fotos: { type: 'array', items: ref('FotoAdopcion') },
      portadaUrl: { ...urlFoto, nullable: true },
      clinica: ref('ClinicaDeAdopcionDetalle'),
    },
  },

  AdopcionCrear: {
    type: 'object',
    description:
      'Datos para publicar una mascota en adopción. No admite campos adicionales: un `clinicaId`, un `estado` o un `adoptadaEn` en el cuerpo se rechazan ' +
      'con 400 (la clínica sale SIEMPRE del token, ADOPTADA solo se alcanza al aprobar una solicitud y las fotos se suben aparte).',
    additionalProperties: false,
    required: ['nombre', 'especie', 'sexo', 'edadMeses', 'tamano', 'descripcion'],
    properties: {
      nombre: { type: 'string', minLength: 2, maxLength: 80 },
      especie: { type: 'string', enum: [...CLAVES_ESPECIE] },
      raza: { type: 'string', maxLength: 80, nullable: true },
      sexo: { type: 'string', enum: Object.values(SEXO_ADOPCION) },
      edadMeses: { type: 'integer', minimum: 0, maximum: 360 },
      tamano: { type: 'string', enum: Object.values(TAMANO_ADOPCION) },
      descripcion: { type: 'string', minLength: 10, maxLength: 2000 },
      estadoSalud: { type: 'string', maxLength: 500, nullable: true },
      vacunado: { type: 'boolean', default: false },
      esterilizado: { type: 'boolean', default: false },
      caracter: { type: 'string', maxLength: 500, nullable: true },
    },
  },

  AdopcionActualizar: {
    type: 'object',
    description:
      'Cambio parcial de una mascota en adopción: solo se modifica lo enviado (al menos un campo). `raza`, `estadoSalud` y `caracter` en `null` (o vacíos) se ' +
      'borran. `estado` solo admite `DISPONIBLE` y `EN_PROCESO`.',
    additionalProperties: false,
    properties: {
      nombre: { type: 'string', minLength: 2, maxLength: 80 },
      especie: { type: 'string', enum: [...CLAVES_ESPECIE] },
      raza: { type: 'string', maxLength: 80, nullable: true },
      sexo: { type: 'string', enum: Object.values(SEXO_ADOPCION) },
      edadMeses: { type: 'integer', minimum: 0, maximum: 360 },
      tamano: { type: 'string', enum: Object.values(TAMANO_ADOPCION) },
      descripcion: { type: 'string', minLength: 10, maxLength: 2000 },
      estadoSalud: { type: 'string', maxLength: 500, nullable: true },
      vacunado: { type: 'boolean' },
      esterilizado: { type: 'boolean' },
      caracter: { type: 'string', maxLength: 500, nullable: true },
      estado: { type: 'string', enum: [...ESTADOS_EDITABLES] },
    },
  },

  AdopcionFotoSubida: {
    type: 'object',
    description: `Cuerpo multipart de \`POST /adopciones/{id}/fotos\`: UN archivo de hasta ${MAX_BYTES_IMAGEN / 1024 / 1024} MiB en el campo \`foto\` y ningún otro campo.`,
    required: ['foto'],
    properties: {
      foto: { type: 'string', format: 'binary', description: 'Imagen PNG, JPEG o WebP (se valida por sus primeros bytes; el nombre y el tipo declarado se ignoran).' },
    },
  },

  AdopcionOrdenFotos: {
    type: 'object',
    description:
      'Orden nuevo de la galería: la lista COMPLETA de ids de foto de la mascota, sin repetir (el primero es la portada). Si no es exactamente el conjunto ' +
      'actual de fotos, responde 400 con el campo `fotoIds`.',
    additionalProperties: false,
    required: ['fotoIds'],
    properties: {
      fotoIds: { type: 'array', minItems: 1, maxItems: MAX_FOTOS_ADOPCION, items: { type: 'string', format: 'uuid' } },
    },
  },

  MascotaDeSolicitud: {
    type: 'object',
    description: 'Resumen de la mascota de una solicitud (con la clínica y la portada).',
    required: ['id', 'nombre', 'especie', 'especieNombre', 'estado', 'portadaUrl', 'clinica'],
    properties: {
      id: uuid('Identificador de la mascota en adopción.'),
      nombre: { type: 'string' },
      especie: ref('EspecieAdopcion'),
      especieNombre: { type: 'string' },
      estado: ref('EstadoAdopcion'),
      portadaUrl: { ...urlFoto, nullable: true },
      clinica: ref('ClinicaDeCita'),
    },
  },

  ClienteDeSolicitudAdopcion: {
    type: 'object',
    description:
      'Datos de contacto del adoptante. **Solo los recibe el personal de la clínica de la mascota**; nunca el propio cliente en sus listados ni el público.',
    required: ['id', 'nombre', 'email', 'telefono'],
    properties: {
      id: uuid('Identificador del cliente.'),
      nombre: { type: 'string' },
      email: { type: 'string', format: 'email' },
      telefono: { type: 'string', nullable: true, description: 'Teléfono de la cuenta del cliente.' },
    },
  },

  SolicitudAdopcion: {
    type: 'object',
    description:
      'Solicitud de adopción. El cliente la ve sin `leida`, `enConflicto`, `vencida` ni `cliente`; el personal de la clínica de la mascota los recibe además.',
    required: ['id', 'estado', 'mensaje', 'telefonoContacto', 'motivoRechazo', 'respondidaEn', 'createdAt', 'updatedAt', 'mascota'],
    properties: {
      id: uuid('Identificador de la solicitud.'),
      estado: ref('EstadoSolicitudAdopcion'),
      mensaje: { type: 'string' },
      telefonoContacto: { type: 'string', nullable: true, description: 'Teléfono de contacto que el cliente indicó para esta solicitud.' },
      motivoRechazo: { type: 'string', nullable: true, description: 'Motivo con el que la clínica rechazó la solicitud (`RECHAZADA`).' },
      respondidaEn: { ...fechaHora('Cuándo la clínica aprobó o rechazó la solicitud.'), nullable: true },
      createdAt: fechaHora('Fecha de la solicitud (UTC).'),
      updatedAt: fechaHora('Fecha de la última modificación (UTC).'),
      mascota: ref('MascotaDeSolicitud'),
      leida: { type: 'boolean', description: 'Solo en la vista del personal: ¿ya la vio alguien del personal? (marca «Nueva»).' },
      enConflicto: {
        type: 'boolean',
        description: 'Solo en la vista del personal: `true` si está `PENDIENTE` y la mascota ya fue adoptada por otra solicitud. No se rechaza sola: el personal decide.',
      },
      vencida: {
        type: 'boolean',
        description:
          `Solo en la vista del personal: \`true\` si está \`PENDIENTE\` y lleva más de ${DIAS_SOLICITUD_ADOPCION_VENCIDA} días sin respuesta. Es un dato **calculado** (no se guarda); el personal la cierra ` +
          'rechazándola con el motivo «Sin respuesta de la clínica».',
      },
      cliente: ref('ClienteDeSolicitudAdopcion'),
    },
  },

  SolicitudAdopcionCrear: {
    type: 'object',
    description:
      'Datos de una solicitud de adopción. La mascota va en la ruta y el cliente sale del token: un `clienteId` o un `estado` en el cuerpo se rechazan con 400.',
    additionalProperties: false,
    required: ['mensaje'],
    properties: {
      mensaje: { type: 'string', minLength: 10, maxLength: 1000, description: 'Presentación del adoptante (de 10 a 1000 caracteres).' },
      telefonoContacto: {
        type: 'string',
        minLength: 6,
        maxLength: 30,
        nullable: true,
        pattern: '^[0-9+()\\s-]+$',
        description: 'Teléfono opcional de contacto para esta solicitud: dígitos, espacios, `+`, guiones y paréntesis.',
      },
    },
  },

  SolicitudAdopcionCambiarEstado: {
    type: 'object',
    description:
      'Cambio de estado de una solicitud. `RECHAZADA` exige `motivoRechazo` (de ' + MOTIVO_MIN + ' a ' + MOTIVO_MAX + ' caracteres). `APROBADA` y `RECHAZADA` son del ' +
      'personal; `CANCELADA`, del cliente.',
    additionalProperties: false,
    required: ['estado'],
    properties: {
      estado: ref('EstadoSolicitudAdopcion'),
      motivoRechazo: { type: 'string', minLength: MOTIVO_MIN, maxLength: MOTIVO_MAX },
    },
  },

  ResumenSolicitudesAdopcion: {
    type: 'object',
    description: 'Contadores de la insignia «Solicitudes de adopción» del panel.',
    required: ['pendientes', 'noLeidas', 'vencidas'],
    properties: {
      pendientes: { type: 'integer', minimum: 0, description: 'Solicitudes `PENDIENTE` de las mascotas de la clínica (incluidas las «en conflicto»).' },
      noLeidas: { type: 'integer', minimum: 0, description: 'De esas, las que aún no se han marcado como leídas.' },
      vencidas: { type: 'integer', minimum: 0, description: `De esas, las que llevan más de ${DIAS_SOLICITUD_ADOPCION_VENCIDA} días sin respuesta (\`vencida\`).` },
    },
  },
};

const parametroRutaUuid = (name, description) => ({ name, in: 'path', required: true, description, schema: { type: 'string', format: 'uuid' } });

const parameters = {
  AdopcionId: parametroRutaUuid('id', 'Identificador (UUID) de la mascota en adopción. Una mascota de otra clínica responde 404 en el panel.'),
  AdopcionFotoId: parametroRutaUuid('fotoId', 'Identificador (UUID) de la foto. Una foto que no es de esa mascota responde 404.'),
  SolicitudAdopcionId: parametroRutaUuid(
    'id',
    'Identificador (UUID) de la solicitud de adopción. Una solicitud ajena (de otro cliente o de otra clínica) responde 404.'
  ),
  AdopcionEstadoQuery: {
    name: 'estado',
    in: 'query',
    required: false,
    description: 'Filtra las mascotas por estado.',
    schema: { type: 'string', enum: Object.values(ESTADO_ADOPCION) },
  },
  AdopcionEspecieQuery: {
    name: 'especie',
    in: 'query',
    required: false,
    description: 'Filtra por especie.',
    schema: { type: 'string', enum: [...CLAVES_ESPECIE] },
  },
  AdopcionTamanoQuery: {
    name: 'tamano',
    in: 'query',
    required: false,
    description: 'Filtra por tamaño.',
    schema: { type: 'string', enum: Object.values(TAMANO_ADOPCION) },
  },
  AdopcionSexoQuery: {
    name: 'sexo',
    in: 'query',
    required: false,
    description: 'Filtra por sexo.',
    schema: { type: 'string', enum: Object.values(SEXO_ADOPCION) },
  },
  AdopcionClinicaQuery: {
    name: 'clinicaId',
    in: 'query',
    required: false,
    description: 'Muestra solo las mascotas de esa clínica.',
    schema: { type: 'string', format: 'uuid' },
  },
  SolicitudAdopcionEstadoQuery: {
    name: 'estado',
    in: 'query',
    required: false,
    description: 'Filtra las solicitudes por estado.',
    schema: { type: 'string', enum: Object.values(ESTADO_SOLICITUD_ADOPCION) },
  },
};

module.exports = { schemas, parameters, MAX_SOLICITUDES_ADOPCION_PENDIENTES_CLIENTE };
