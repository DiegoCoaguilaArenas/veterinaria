'use strict';

/**
 * components del spec OpenAPI: esquemas de seguridad, schemas, parámetros y respuestas
 * reutilizables.
 *
 * Los enums (roles, iconos, estados, modalidades) se IMPORTAN de src/constants/*: el spec no
 * copia listas, así que no se desincroniza del código. Los límites de los cuerpos de entrada
 * replican los esquemas Zod (src/modules/*\/*.schema.js); tests/unit/openapi.test.js comprueba
 * la paridad campo a campo.
 *
 * Nota OpenAPI 3.0: las propiedades escritas junto a un `$ref` se IGNORAN. Por eso los objetos
 * que admiten null (ClinicaDeUsuario) llevan su propio `nullable: true` y las propiedades con
 * `$ref` no añaden descripción al lado.
 */

const { ROLES } = require('../../constants/roles');
const { ESTADO_CITA, ESTADO_CLINICA, MODALIDAD, ORIGEN_CITA, PLANTILLA_FICHA } = require('../../constants/estados');
const { ICONOS } = require('../../constants/iconos');
const { CLAVES_ETIQUETAS } = require('../../constants/etiquetas');
const { CATALOGO_ERRORES, respuestaError } = require('./errores');
const { ref } = require('./utils');
const tienda = require('./componentesTienda');
const adopcion = require('./componentesAdopcion');
const disponibilidad = require('./componentesDisponibilidad');
const recomendaciones = require('./componentesRecomendaciones');
const fichaInformativa = require('./componentesFicha');
const contenido = require('./componentesContenido');
const {
  MAX_DIAS_ADELANTE,
  ANTELACION_MINIMA_MIN,
  MOTIVO_RECHAZO_MIN,
  MOTIVO_RECHAZO_MAX,
  LIMITE_SOLICITUDES,
} = require('../../modules/citas/cita.rules');
const { LIMITE_PACIENTES, MAX_BUSQUEDA } = require('../../modules/pacientes/paciente.rules');
const { SLUG_RE, RADIO_POR_DEFECTO_KM, RADIO_MAX_KM, LIMITE_CERCANAS } = require('../../modules/clinicas/clinica.rules');
const { MAX_BYTES_LOGO } = require('../../middlewares/subirArchivo');
const {
  MAX_TEXTO_BUSQUEDA,
  MAX_ETIQUETAS_INTERPRETADAS,
  MAX_ETIQUETAS_ELEGIDAS,
  MAX_COINCIDENCIAS_POR_ETIQUETA,
  PESO_ESPECIALIDAD,
  PESO_SERVICIO,
  TIPO_COINCIDENCIA,
} = require('../../modules/clinicas/busqueda.rules');
const { SOLO_FECHA } = require('../../utils/time');
const { VENTANA_EDICION_HORAS, MAX_TEXTO_HISTORIA } = require('../../modules/historias/historia.rules');
const { IDS_INTENCION } = require('../../modules/chatbot/intenciones');
const { MAX_TEXTO_CHAT } = require('../../modules/chatbot/normalizar');
const { LIMITES_CHAT } = require('../../modules/chatbot/motor');

const uuid = (description, extra = {}) => ({ type: 'string', format: 'uuid', description, ...extra });
const fechaHora = (description) => ({ type: 'string', format: 'date-time', description });

// Zod no tiene equivalente OpenAPI para estos formatos (la fecha se valida con regex + comprobación de
// día real; la URL con `.url()` + regex http/https), así que van como `pattern` y SIN `format`.
const PATRON_FECHA = SOLO_FECHA.source;
const PATRON_SLUG = SLUG_RE.source;
const PATRON_COLOR = '^#[0-9A-Fa-f]{6}$';
const PATRON_HTTP = '^https?://';
// `logoArchivoUrl`: /public/clinicas/<uuid de la clínica>/logo?v=<8 primeros caracteres del uuid de la clave del archivo>.
const PATRON_LOGO_ARCHIVO = '^/public/clinicas/[0-9a-f-]{36}/logo\\?v=[0-9a-f]{8}$';

const textoClinica = {
  nombre: (description) => ({ type: 'string', minLength: 2, maxLength: 120, description }),
  direccion: (description) => ({ type: 'string', minLength: 5, maxLength: 255, description }),
  slug: (description) => ({ type: 'string', minLength: 3, maxLength: 80, pattern: PATRON_SLUG, description }),
  color: (description, example) => ({ type: 'string', pattern: PATRON_COLOR, description, example }),
};

const DESCRIPCION_LOGO =
  'URL del logo: solo `http://` o `https://` (se rechaza cualquier otro esquema, p. ej. `javascript:`), hasta 500 caracteres. ' +
  'No lleva `format` porque Zod no tiene un equivalente exacto: la regla es "URL válida que empiece por http(s)://".';

// Campos que comparten ClinicaPublica y ClinicaCercana (el serializador público de la clínica).
const camposClinicaPublica = {
  id: uuid('Identificador de la clínica (es el `clinicaId` que se usa en `POST /citas` y en `/public/clinicas/{clinicaId}/...`).'),
  nombre: { type: 'string', example: 'Veterinaria Patitas Felices' },
  slug: { type: 'string', description: 'Identificador legible y único de la clínica (en minúsculas, números y guiones).', example: 'patitas-felices' },
  direccion: { type: 'string', example: 'Av. Larco 1150, Miraflores, Lima' },
  telefono: { type: 'string', nullable: true, description: 'Teléfono de contacto (puede no tener).' },
  logoUrl: { type: 'string', nullable: true, description: 'URL externa del logo (puede no tener). Si hay `logoArchivoUrl`, el logo subido tiene prioridad.' },
  logoArchivoUrl: {
    type: 'string',
    nullable: true,
    pattern: PATRON_LOGO_ARCHIVO,
    description:
      'Ruta del logo SUBIDO (relativa a la API, sin el prefijo del servidor), que sirve `GET /public/clinicas/{clinicaId}/logo`. ' +
      '`null` si la clínica no subió un logo. El `?v=` cambia en cada subida (la imagen se cachea un año). Tiene prioridad sobre `logoUrl`.',
    example: '/public/clinicas/3f9d2c1e-7b4a-4e8d-9c5f-1a2b3c4d5e6f/logo?v=0a1b2c3d',
  },
  plantilla: { $ref: '#/components/schemas/PlantillaFicha' },
  colorPrimario: { type: 'string', description: 'Color primario de la marca (hexadecimal `#RRGGBB`).', example: '#0F766E' },
  colorSecundario: { type: 'string', description: 'Color secundario de la marca (hexadecimal `#RRGGBB`).', example: '#F59E0B' },
};

// Etiqueta de una especialidad o de un servicio: clave del catálogo cerrado (GET /public/etiquetas).
const DESCRIPCION_ETIQUETA_CLAVE = 'Clave del catálogo cerrado de etiquetas (las lista `GET /public/etiquetas`).';
// Versión que admite `null` (OpenAPI 3.0: `nullable` exige además incluir null en `enum`).
const etiquetaNullable = (description) => ({
  type: 'string',
  nullable: true,
  enum: [...CLAVES_ETIQUETAS, null],
  description,
});

// Campos de la clínica completa (los ven el SUPER_ADMIN en `Clinica` y el personal en `ClinicaMia`).
const camposClinicaCompleta = {
  ...camposClinicaPublica,
  latitud: { type: 'number', minimum: -90, maximum: 90, description: 'Latitud en grados decimales (la columna es `Decimal(9,6)`; la API la devuelve como número).', example: -12.1219 },
  longitud: { type: 'number', minimum: -180, maximum: 180, description: 'Longitud en grados decimales (la columna es `Decimal(9,6)`; la API la devuelve como número).', example: -77.0297 },
  estado: {
    type: 'string',
    enum: Object.values(ESTADO_CLINICA),
    description:
      'Estado de la clínica. Con `SUSPENDIDA` su personal recibe 403 `CLINICA_SUSPENDIDA`, no admite reservas (422) y ' +
      'desaparece del catálogo público (404).',
  },
  createdAt: fechaHora('Fecha de creación (UTC).'),
  updatedAt: fechaHora('Fecha de última modificación (UTC).'),
};
const REQUERIDOS_CLINICA_COMPLETA = [
  'id', 'nombre', 'slug', 'direccion', 'telefono', 'latitud', 'longitud', 'logoUrl', 'logoArchivoUrl', 'plantilla', 'colorPrimario',
  'colorSecundario', 'estado', 'createdAt', 'updatedAt',
];

// Especialidades de una clínica: claves del catálogo, en el orden del catálogo y sin repetir.
const ESPECIALIDADES_CLINICA = {
  type: 'array',
  maxItems: MAX_ETIQUETAS_ELEGIDAS,
  uniqueItems: true,
  items: { $ref: '#/components/schemas/EtiquetaClave' },
  description: `Especialidades de la clínica: de 0 a ${MAX_ETIQUETAS_ELEGIDAS} claves del catálogo (\`GET /public/etiquetas\`), en el orden del catálogo.`,
};

// --- Seguridad ---------------------------------------------------------------------------------

const securitySchemes = {
  bearerAuth: {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description:
      'Token JWT (HS256) obtenido en `POST /auth/login` (campo `data.token`). Expira según ' +
      '`JWT_EXPIRES_IN` (8 h por defecto) y no hay refresh: al expirar hay que iniciar sesión de nuevo. ' +
      'El token solo identifica al usuario; su rol y su clínica se recargan desde la base de datos en ' +
      'cada petición, así que un cambio de rol, una baja o la suspensión de la clínica surten efecto ' +
      'de inmediato. En Swagger UI pega SOLO el token, sin el prefijo `Bearer`.',
  },
};

// --- Esquemas ----------------------------------------------------------------------------------

const schemas = {
  // Sobre de respuesta ------------------------------------------------------------------------
  RespuestaExito: {
    type: 'object',
    description:
      'Sobre de TODAS las respuestas de éxito con cuerpo: `{ success: true, data, message, meta? }`. ' +
      'Las respuestas 204 no tienen cuerpo.',
    required: ['success', 'data', 'message'],
    properties: {
      success: { type: 'boolean', enum: [true], description: 'Siempre `true` en las respuestas de éxito.' },
      data: { description: 'Datos de la respuesta (el tipo depende del endpoint).' },
      message: { type: 'string', description: 'Mensaje legible en español.' },
      meta: { type: 'object', description: 'Metadatos opcionales (solo en algunos listados).' },
    },
  },

  DetalleCampo: {
    type: 'object',
    description: 'Un campo inválido de una petición rechazada con `VALIDATION_ERROR`.',
    required: ['campo', 'mensaje'],
    properties: {
      campo: {
        type: 'string',
        description: 'Nombre del campo (con punto si es anidado). Para campos no permitidos, los campos sobrantes. `(raíz)` si no aplica.',
        example: 'nombre',
      },
      mensaje: { type: 'string', description: 'Qué regla incumple, en español.', example: 'Debe tener al menos 2 caracteres' },
    },
  },

  Error: {
    type: 'object',
    description:
      'Sobre de TODAS las respuestas de error: `{ success: false, message, error: { code, details? } }`. ' +
      '`error.code` es estable y es el que debe usar el cliente para decidir qué hacer; `message` es un texto ' +
      'legible en español que puede cambiar.',
    required: ['success', 'message', 'error'],
    properties: {
      success: { type: 'boolean', enum: [false], description: 'Siempre `false` en las respuestas de error.' },
      message: { type: 'string', description: 'Mensaje legible en español.' },
      error: {
        type: 'object',
        required: ['code'],
        properties: {
          code: {
            type: 'string',
            enum: Object.keys(CATALOGO_ERRORES),
            description: 'Código de error estable (catálogo completo de la API).',
          },
          details: {
            description:
              'Información adicional según el código: lista `[{ campo, mensaje }]` en `VALIDATION_ERROR`, ' +
              '`{ campos }` en `DUPLICADO`, `{ citasPendientes }` en `VETERINARIO_CON_CITAS_PENDIENTES`, ' +
              '`{ reintentarEnSeg }` en `DEMASIADOS_MENSAJES` y `DEMASIADOS_INTENTOS`, lista `[{ productoId, ... }]` en ' +
              '`PRODUCTO_NO_DISPONIBLE` y `STOCK_INSUFICIENTE` (lo solicitado y lo disponible); ausente en los demás.',
          },
        },
      },
    },
  },

  ErrorValidacion: {
    type: 'object',
    description: 'Error `VALIDATION_ERROR` (400): incluye el detalle por campo.',
    required: ['success', 'message', 'error'],
    properties: {
      success: { type: 'boolean', enum: [false] },
      message: { type: 'string', example: 'Los datos enviados no son válidos' },
      error: {
        type: 'object',
        required: ['code', 'details'],
        properties: {
          code: { type: 'string', enum: ['VALIDATION_ERROR'] },
          details: { type: 'array', items: ref('DetalleCampo') },
        },
      },
    },
  },

  MetaCitas: {
    type: 'object',
    description: 'Metadatos del listado de citas: rango efectivamente consultado y total de citas devueltas.',
    required: ['desde', 'hasta', 'total'],
    properties: {
      desde: fechaHora('Inicio del rango consultado (incluido), ISO 8601 en UTC.'),
      hasta: fechaHora('Fin del rango consultado (excluido), ISO 8601 en UTC.'),
      total: { type: 'integer', minimum: 0, description: 'Número de citas devueltas.' },
    },
  },

  MetaListaAcotada: {
    type: 'object',
    description:
      'Metadatos de un listado con tope de resultados (bandeja de solicitudes y pacientes): cuántos resultados hay y el máximo que se devuelve.',
    required: ['total', 'limite'],
    properties: {
      total: { type: 'integer', minimum: 0, description: 'Número de resultados que cumplen el filtro (antes de aplicar el tope).' },
      limite: { type: 'integer', minimum: 1, description: 'Máximo de elementos que devuelve la operación.' },
    },
  },

  Health: {
    type: 'object',
    description: 'Estado del servicio (no consulta la base de datos).',
    required: ['status', 'uptime', 'timestamp'],
    properties: {
      status: { type: 'string', enum: ['ok'] },
      uptime: { type: 'integer', minimum: 0, description: 'Segundos que lleva en marcha el proceso.' },
      timestamp: fechaHora('Hora del servidor (UTC).'),
    },
  },

  // Autenticación -----------------------------------------------------------------------------
  RegistroCrear: {
    type: 'object',
    description: 'Datos para crear una cuenta de CLIENTE. No admite campos adicionales.',
    additionalProperties: false,
    required: ['nombre', 'email', 'password'],
    properties: {
      nombre: { type: 'string', minLength: 2, maxLength: 100, description: 'Nombre completo (se recortan los espacios de los extremos).' },
      email: {
        type: 'string',
        format: 'email',
        maxLength: 254,
        description: 'Correo electrónico. Se recorta y se pasa a minúsculas antes de validarlo y guardarlo; es único en toda la plataforma.',
      },
      password: { type: 'string', format: 'password', minLength: 8, maxLength: 72, description: 'Contraseña (8 a 72 caracteres; bcrypt solo considera los primeros 72).' },
      telefono: { type: 'string', minLength: 6, maxLength: 30, description: 'Teléfono de contacto (opcional; se recortan los espacios de los extremos).' },
    },
  },

  LoginCredenciales: {
    type: 'object',
    description: 'Credenciales de acceso. No admite campos adicionales.',
    additionalProperties: false,
    required: ['email', 'password'],
    properties: {
      email: { type: 'string', format: 'email', maxLength: 254, description: 'Correo (se recorta y se pasa a minúsculas).' },
      password: { type: 'string', format: 'password', minLength: 1, maxLength: 72, description: 'Contraseña.' },
    },
  },

  ClinicaDeUsuario: {
    type: 'object',
    nullable: true,
    description: 'Clínica a la que pertenece el usuario (marca blanca). `null` para SUPER_ADMIN y CLIENTE, que no pertenecen a ninguna.',
    required: ['id', 'nombre', 'slug', 'logoUrl', 'colorPrimario', 'colorSecundario', 'estado'],
    properties: {
      id: uuid('Identificador de la clínica.'),
      nombre: { type: 'string', example: 'Veterinaria Patitas Felices' },
      slug: { type: 'string', description: 'Identificador legible y único de la clínica.', example: 'patitas-felices' },
      logoUrl: { type: 'string', nullable: true, description: 'URL del logo (puede no tener).' },
      colorPrimario: { type: 'string', description: 'Color primario de la marca (hexadecimal).', example: '#0F766E' },
      colorSecundario: { type: 'string', description: 'Color secundario de la marca (hexadecimal).', example: '#F59E0B' },
      estado: { type: 'string', enum: Object.values(ESTADO_CLINICA), description: 'Estado de la clínica. Con `SUSPENDIDA` su personal no puede iniciar sesión.' },
    },
  },

  Usuario: {
    type: 'object',
    description: 'Usuario de la plataforma. Nunca incluye la contraseña.',
    additionalProperties: false,
    required: ['id', 'nombre', 'email', 'telefono', 'rol', 'clinicaId', 'activo', 'clinica'],
    properties: {
      id: uuid('Identificador del usuario.'),
      nombre: { type: 'string' },
      email: { type: 'string', format: 'email' },
      telefono: { type: 'string', nullable: true },
      rol: { type: 'string', enum: Object.values(ROLES), description: 'Rol del usuario en la plataforma.' },
      clinicaId: { type: 'string', format: 'uuid', nullable: true, description: 'Clínica del usuario; `null` para SUPER_ADMIN y CLIENTE.' },
      activo: { type: 'boolean' },
      clinica: ref('ClinicaDeUsuario'),
    },
  },

  AuthRespuesta: {
    type: 'object',
    description: 'Resultado de registrarse o iniciar sesión: el token JWT y el perfil del usuario.',
    required: ['token', 'usuario'],
    properties: {
      token: { type: 'string', description: 'JWT (HS256) para el header `Authorization: Bearer <token>`.' },
      usuario: ref('Usuario'),
    },
  },

  // Servicios ---------------------------------------------------------------------------------
  NombreIcono: {
    type: 'string',
    enum: [...ICONOS],
    description: 'Nombre de icono de la lista blanca (nombres de lucide-react). El frontend usa `PawPrint` si no reconoce uno.',
  },

  Servicio: {
    type: 'object',
    description: 'Servicio del catálogo de una clínica.',
    required: ['id', 'clinicaId', 'nombre', 'descripcion', 'nombreIcono', 'etiqueta', 'duracionMin', 'precio', 'activo', 'createdAt', 'updatedAt'],
    properties: {
      id: uuid('Identificador del servicio.'),
      clinicaId: uuid('Clínica propietaria.'),
      nombre: { type: 'string', description: 'Nombre (único dentro de la clínica, sin distinguir mayúsculas).' },
      descripcion: { type: 'string', nullable: true },
      nombreIcono: ref('NombreIcono'),
      etiqueta: etiquetaNullable('Etiqueta del catálogo (`GET /public/etiquetas`) con la que el servicio aparece en la búsqueda de clínicas por necesidad. `null` si no tiene.'),
      duracionMin: { type: 'integer', description: 'Duración en minutos (5 a 480, múltiplo de 5). Cambiarla no altera las citas ya creadas.' },
      precio: { type: 'number', nullable: true, description: 'Precio (≥ 0, hasta 2 decimales); `null` si no se indica.' },
      activo: { type: 'boolean', description: 'Los servicios inactivos no se pueden reservar ni aparecen en el catálogo público.' },
      createdAt: fechaHora('Fecha de creación (UTC).'),
      updatedAt: fechaHora('Fecha de última modificación (UTC).'),
    },
  },

  ServicioPublico: {
    type: 'object',
    description: 'Servicio tal como se muestra en el catálogo público: solo los campos necesarios para reservar.',
    required: ['id', 'nombre', 'descripcion', 'nombreIcono', 'etiqueta', 'duracionMin', 'precio'],
    properties: {
      id: uuid('Identificador del servicio (se usa como `servicioId` al reservar).'),
      nombre: { type: 'string' },
      descripcion: { type: 'string', nullable: true },
      nombreIcono: ref('NombreIcono'),
      etiqueta: etiquetaNullable('Etiqueta del catálogo (`GET /public/etiquetas`) del servicio; `null` si no tiene.'),
      duracionMin: { type: 'integer', description: 'Duración en minutos.' },
      precio: { type: 'number', nullable: true },
    },
  },

  ServicioCrear: {
    type: 'object',
    description:
      'Datos para crear un servicio. No admite campos adicionales: un `clinicaId` en el cuerpo se rechaza con 400, ' +
      'porque la clínica sale SIEMPRE del token.',
    additionalProperties: false,
    required: ['nombre', 'nombreIcono'],
    properties: {
      nombre: { type: 'string', minLength: 2, maxLength: 80, description: 'Nombre (se recortan los espacios de los extremos).' },
      descripcion: { type: 'string', nullable: true, maxLength: 500, description: 'Descripción opcional. Vacía o `null` se guarda como `null`.' },
      nombreIcono: ref('NombreIcono'),
      etiqueta: etiquetaNullable('Etiqueta opcional del catálogo (`GET /public/etiquetas`) para la búsqueda por necesidad. `null` u omitida: sin etiqueta.'),
      duracionMin: { type: 'integer', minimum: 5, maximum: 480, multipleOf: 5, default: 30, description: 'Duración en minutos (5 a 480, múltiplo de 5).' },
      precio: { type: 'number', nullable: true, minimum: 0, maximum: 99999999.99, multipleOf: 0.01, description: 'Precio (≥ 0, hasta 2 decimales). `null` u omitido: sin precio.' },
      activo: { type: 'boolean', default: true, description: 'Si el servicio nace activo.' },
    },
  },

  ServicioActualizar: {
    type: 'object',
    description:
      'Reemplazo completo de un servicio (PUT). Igual que `ServicioCrear` pero SIN `activo` (eso se cambia con ' +
      '`PATCH /servicios/{id}/estado`; enviarlo aquí da 400). Los campos opcionales omitidos (`descripcion`, `precio`, `etiqueta`) ' +
      'quedan en `null` y `duracionMin` vuelve a 30.',
    additionalProperties: false,
    required: ['nombre', 'nombreIcono'],
    properties: {
      nombre: { type: 'string', minLength: 2, maxLength: 80, description: 'Nombre (se recortan los espacios de los extremos).' },
      descripcion: { type: 'string', nullable: true, maxLength: 500, description: 'Si se omite, queda en `null`.' },
      nombreIcono: ref('NombreIcono'),
      etiqueta: etiquetaNullable('Etiqueta opcional del catálogo (`GET /public/etiquetas`). Si se omite, queda en `null`.'),
      duracionMin: { type: 'integer', minimum: 5, maximum: 480, multipleOf: 5, default: 30, description: 'Si se omite, vuelve a 30.' },
      precio: { type: 'number', nullable: true, minimum: 0, maximum: 99999999.99, multipleOf: 0.01, description: 'Si se omite, queda en `null`.' },
    },
  },

  ServicioEstado: {
    type: 'object',
    description: 'Activar o desactivar un servicio. No admite campos adicionales.',
    additionalProperties: false,
    required: ['activo'],
    properties: {
      activo: { type: 'boolean', description: '`true` activa el servicio; `false` lo desactiva (no cancela las citas ya creadas).' },
    },
  },

  // Citas -------------------------------------------------------------------------------------
  EstadoCita: {
    type: 'string',
    enum: Object.values(ESTADO_CITA),
    description:
      'Estado de la cita. `PENDIENTE` es una **solicitud** enviada por el cliente que la clínica aún no responde: NO ocupa el ' +
      'horario del veterinario. Ocupan el horario: `CONFIRMADA` y `EN_CURSO`. ' +
      'Estados finales (sin salida): `COMPLETADA`, `CANCELADA`, `NO_ASISTIO` y `RECHAZADA` (la clínica no aceptó la solicitud; lleva `motivoRechazo`).',
  },

  OrigenCita: {
    type: 'string',
    enum: Object.values(ORIGEN_CITA),
    description: '`CLIENTE`: el cliente la solicitó. `CLINICA`: la programó el personal (nace `CONFIRMADA`).',
  },

  Modalidad: {
    type: 'string',
    enum: Object.values(MODALIDAD),
    description: '`PRESENCIAL` o `VIRTUAL` (videollamada).',
  },

  ServicioDeCita: {
    type: 'object',
    description: 'Servicio reservado (resumen).',
    required: ['id', 'nombre', 'nombreIcono', 'duracionMin'],
    properties: {
      id: uuid('Identificador del servicio.'),
      nombre: { type: 'string' },
      nombreIcono: ref('NombreIcono'),
      duracionMin: { type: 'integer', description: 'Duración actual del servicio en minutos.' },
    },
  },

  VeterinarioDeCita: {
    type: 'object',
    description: 'Veterinario asignado (resumen).',
    required: ['id', 'nombre'],
    properties: { id: uuid('Identificador del veterinario.'), nombre: { type: 'string' } },
  },

  MascotaDeCita: {
    type: 'object',
    description: 'Mascota atendida (resumen).',
    required: ['id', 'nombre', 'especie'],
    properties: { id: uuid('Identificador de la mascota.'), nombre: { type: 'string' }, especie: { type: 'string' } },
  },

  ClinicaDeCita: {
    type: 'object',
    description: 'Clínica donde es la cita (resumen).',
    required: ['id', 'nombre', 'slug'],
    properties: { id: uuid('Identificador de la clínica.'), nombre: { type: 'string' }, slug: { type: 'string' } },
  },

  Cita: {
    type: 'object',
    description: 'Cita veterinaria con sus datos relacionados (servicio, veterinario, mascota y clínica).',
    required: [
      'id', 'clinicaId', 'servicioId', 'veterinarioId', 'mascotaId', 'fechaHora', 'fechaFin', 'modalidad', 'estado',
      'linkReunion', 'motivo', 'motivoCancelacion', 'iniciadaEn', 'origen', 'leidaEn', 'respondidaEn', 'motivoRechazo',
      'createdAt', 'updatedAt', 'servicio', 'veterinario', 'mascota', 'clinica',
    ],
    properties: {
      id: uuid('Identificador de la cita.'),
      clinicaId: uuid('Clínica de la cita.'),
      servicioId: uuid('Servicio reservado.'),
      veterinarioId: uuid('Veterinario asignado.'),
      mascotaId: uuid('Mascota atendida.'),
      fechaHora: fechaHora('Inicio de la cita (ISO 8601, siempre en UTC en las respuestas).'),
      fechaFin: fechaHora('Fin de la cita: `fechaHora` + duración del servicio al momento de reservar (no cambia si luego se edita el servicio).'),
      modalidad: ref('Modalidad'),
      estado: ref('EstadoCita'),
      linkReunion: {
        type: 'string',
        format: 'uri',
        nullable: true,
        description:
          'Enlace de la videollamada (formato `<TELEMED_BASE_URL>/vetsaas-<uuid>`). Solo las citas VIRTUAL lo tienen: ' +
          'las PRESENCIALES siempre devuelven `null`. El personal (SUPER_ADMIN, ADMIN_CLINICA y VETERINARIO) lo ve ' +
          'siempre; el CLIENTE solo lo ve cuando la cita está `EN_CURSO` (antes recibe `null`).',
      },
      motivo: { type: 'string', nullable: true, description: 'Motivo de la consulta indicado al reservar.' },
      motivoCancelacion: { type: 'string', nullable: true, description: 'Motivo indicado al cancelar (solo en citas CANCELADA).' },
      iniciadaEn: { ...fechaHora('Momento en que la cita pasó a `EN_CURSO` (UTC).'), nullable: true },
      origen: ref('OrigenCita'),
      leidaEn: {
        ...fechaHora('Momento en que el veterinario asignado abrió la solicitud (UTC). `null` mientras no la haya leído.'),
        nullable: true,
      },
      respondidaEn: {
        ...fechaHora('Momento en que la clínica aceptó o rechazó la solicitud (UTC). `null` si no se ha respondido.'),
        nullable: true,
      },
      motivoRechazo: {
        type: 'string',
        nullable: true,
        description: 'Motivo indicado por la clínica al rechazar la solicitud (solo en citas `RECHAZADA`).',
      },
      createdAt: fechaHora('Fecha de creación (UTC).'),
      updatedAt: fechaHora('Fecha de última modificación (UTC).'),
      servicio: ref('ServicioDeCita'),
      veterinario: ref('VeterinarioDeCita'),
      mascota: ref('MascotaDeCita'),
      clinica: ref('ClinicaDeCita'),
    },
  },

  CitaCrear: {
    type: 'object',
    description:
      'Datos para reservar una cita. No admite campos adicionales. El CLIENTE envía una solicitud (`PENDIENTE`); ' +
      'el personal programa una cita ya `CONFIRMADA`.',
    additionalProperties: false,
    required: ['mascotaId', 'servicioId', 'fechaHora'],
    properties: {
      clinicaId: uuid(
        'Clínica donde se reserva. OBLIGATORIO para el CLIENTE. Para el personal es opcional y, si se envía, debe ser la de su token (si no, 403 `TENANT_MISMATCH`).'
      ),
      veterinarioId: uuid(
        'Veterinario activo de esa clínica. OBLIGATORIO para el CLIENTE y el ADMIN_CLINICA (400 si falta). El VETERINARIO puede omitirlo ' +
          '(se usa él mismo); si envía el de otro veterinario recibe 403 `NO_ES_VETERINARIO_ASIGNADO`.'
      ),
      mascotaId: uuid('Mascota: el CLIENTE solo puede usar las suyas; el personal, la de cualquier cliente (ver `GET /pacientes/buscar`).'),
      servicioId: uuid('Servicio ACTIVO de esa clínica.'),
      fechaHora: {
        type: 'string',
        format: 'date-time',
        description:
          `Inicio de la cita, ISO 8601 CON zona horaria (offset o \`Z\`). Debe empezar dentro de más de ${ANTELACION_MINIMA_MIN} minutos ` +
          `y como máximo dentro de ${MAX_DIAS_ADELANTE} días.`,
        example: '2026-11-24T10:00:00-05:00',
      },
      modalidad: {
        type: 'string',
        enum: Object.values(MODALIDAD),
        default: MODALIDAD.PRESENCIAL,
        description: 'Las citas `VIRTUAL` generan un enlace de videollamada que el veterinario activa con `iniciar-virtual`.',
      },
      motivo: { type: 'string', maxLength: 500, description: 'Motivo de la consulta (opcional; se recortan los espacios de los extremos).' },
    },
  },

  CitaCambiarEstado: {
    type: 'object',
    description: 'Cambio de estado de una cita. No admite campos adicionales.',
    additionalProperties: false,
    required: ['estado'],
    properties: {
      estado: ref('EstadoCita'),
      motivoCancelacion: {
        type: 'string',
        maxLength: 500,
        description: 'Motivo de la cancelación (opcional; solo se guarda cuando `estado` es `CANCELADA`).',
      },
      motivoRechazo: {
        type: 'string',
        minLength: MOTIVO_RECHAZO_MIN,
        maxLength: MOTIVO_RECHAZO_MAX,
        description:
          `Motivo del rechazo, de ${MOTIVO_RECHAZO_MIN} a ${MOTIVO_RECHAZO_MAX} caracteres. OBLIGATORIO cuando \`estado\` es \`RECHAZADA\` (400 si falta); ` +
          'solo se guarda en ese caso y el cliente lo ve en su solicitud.',
      },
    },
  },

  ClienteDeSolicitud: {
    type: 'object',
    description:
      'Dueño de la mascota tal como lo ve el personal en la bandeja: solo su nombre y su correo **enmascarado** ' +
      '(nunca teléfono ni correo completo).',
    additionalProperties: false,
    required: ['nombre', 'emailEnmascarado'],
    properties: {
      nombre: { type: 'string', example: 'María Quispe' },
      emailEnmascarado: { type: 'string', example: 'c***@vetsaas.test', description: 'Primera letra y dominio del correo; el resto se oculta.' },
    },
  },

  SolicitudItem: {
    description:
      'Solicitud (cita `PENDIENTE`) de la bandeja del personal: todos los campos de `Cita` más el estado de lectura, ' +
      'si está en conflicto, si ya venció y quién la envió.',
    allOf: [
      ref('Cita'),
      {
        type: 'object',
        required: ['leida', 'enConflicto', 'vencida', 'cliente'],
        properties: {
          leida: { type: 'boolean', description: '`true` si el veterinario asignado ya la abrió (`leidaEn` no es null).' },
          enConflicto: {
            type: 'boolean',
            description:
              '`true` si se solapa con una cita CONFIRMADA o EN_CURSO del mismo veterinario o con otra solicitud suya. Es solo un aviso: ' +
              'no se rechaza nada automáticamente y aceptarla sigue revalidando el horario.',
          },
          vencida: { type: 'boolean', description: '`true` si la hora de la cita ya pasó (ya no se puede aceptar, solo rechazar).' },
          cliente: ref('ClienteDeSolicitud'),
        },
      },
    ],
  },

  ResumenSolicitudes: {
    type: 'object',
    description: 'Contadores para la insignia de «Solicitudes». Solo cuentan las solicitudes que aún no vencieron.',
    additionalProperties: false,
    required: ['pendientes', 'noLeidas'],
    properties: {
      pendientes: { type: 'integer', minimum: 0, description: 'Solicitudes PENDIENTE no vencidas.' },
      noLeidas: { type: 'integer', minimum: 0, description: 'De ellas, las que el veterinario asignado aún no ha abierto.' },
    },
  },

  MascotaDePaciente: {
    type: 'object',
    description: 'Mascota de un paciente (resumen mínimo, suficiente para programarle una cita).',
    additionalProperties: false,
    required: ['id', 'nombre', 'especie'],
    properties: {
      id: uuid('Identificador de la mascota (es el `mascotaId` de `POST /citas`).'),
      nombre: { type: 'string', example: 'Firulais' },
      especie: { type: 'string', example: 'Perro' },
    },
  },

  Paciente: {
    type: 'object',
    description:
      'Paciente de la clínica: un cliente con al menos una cita en ella. El personal ve solo su nombre, su correo **enmascarado** ' +
      'y sus mascotas (nunca teléfono ni correo completo).',
    additionalProperties: false,
    required: ['id', 'nombre', 'emailEnmascarado', 'mascotas'],
    properties: {
      id: uuid('Identificador del cliente.'),
      nombre: { type: 'string', example: 'María Quispe' },
      emailEnmascarado: { type: 'string', example: 'c***@vetsaas.test' },
      mascotas: { type: 'array', items: ref('MascotaDePaciente') },
    },
  },

  PacienteEncontrado: {
    type: 'object',
    description:
      'Cliente hallado por su correo exacto. Solo nombre y mascotas: **sin teléfono ni correo**. Puede no tener aún citas en la clínica.',
    additionalProperties: false,
    required: ['id', 'nombre', 'mascotas'],
    properties: {
      id: uuid('Identificador del cliente.'),
      nombre: { type: 'string', example: 'María Quispe' },
      mascotas: { type: 'array', items: ref('MascotaDePaciente') },
    },
  },

  // Mascotas ----------------------------------------------------------------------------------
  Mascota: {
    type: 'object',
    description:
      'Mascota de un cliente. No pertenece a ninguna clínica sino a su dueño (`usuarioId`, siempre el del token). ' +
      'Estos son exactamente los 8 campos que devuelve la API.',
    additionalProperties: false,
    required: ['id', 'usuarioId', 'nombre', 'especie', 'raza', 'fechaNacimiento', 'createdAt', 'updatedAt'],
    properties: {
      id: uuid('Identificador de la mascota (es el `mascotaId` que se usa en `POST /citas`).'),
      usuarioId: uuid('Dueño de la mascota (el CLIENTE que la registró).'),
      nombre: { type: 'string', example: 'Firulais' },
      especie: { type: 'string', description: 'Especie en texto libre (no hay catálogo cerrado).', example: 'Perro' },
      raza: { type: 'string', nullable: true, description: 'Raza (opcional).', example: 'Mestizo' },
      fechaNacimiento: {
        type: 'string',
        nullable: true,
        pattern: PATRON_FECHA,
        description: 'Fecha de nacimiento: solo la fecha en formato `YYYY-MM-DD` (sin hora ni zona horaria); `null` si no se indicó.',
        example: '2021-03-15',
      },
      createdAt: fechaHora('Fecha de creación (UTC).'),
      updatedAt: fechaHora('Fecha de última modificación (UTC).'),
    },
  },

  MascotaCrear: {
    type: 'object',
    description:
      'Datos de una mascota, tanto para crearla (`POST /mascotas`) como para reemplazarla (`PUT /mascotas/{id}`). ' +
      'No admite campos adicionales: un `usuarioId` en el cuerpo se rechaza con 400, porque el dueño sale SIEMPRE del token. ' +
      'En el PUT los opcionales que se omitan quedan en `null` (reemplazo, no actualización parcial).',
    additionalProperties: false,
    required: ['nombre', 'especie'],
    properties: {
      nombre: { type: 'string', minLength: 1, maxLength: 80, description: 'Nombre (se recortan los espacios de los extremos).' },
      especie: { type: 'string', minLength: 2, maxLength: 40, description: 'Especie en texto libre, de 2 a 40 caracteres (p. ej. `Perro`, `Gato`, `Conejo`).' },
      raza: { type: 'string', nullable: true, maxLength: 80, description: 'Raza (opcional). Omitida o `null`: sin raza.' },
      fechaNacimiento: {
        type: 'string',
        nullable: true,
        pattern: PATRON_FECHA,
        description:
          'Fecha de nacimiento (opcional): `YYYY-MM-DD` de un día que exista (`2030-02-31` se rechaza) y que no sea futuro ' +
          '(se compara con la fecha de hoy en UTC). Omitida o `null`: sin fecha. No lleva `format` porque Zod no tiene un ' +
          'equivalente: la regla es `pattern` + comprobación de día real.',
        example: '2021-03-15',
      },
    },
  },

  // Clínicas ----------------------------------------------------------------------------------
  PlantillaFicha: {
    type: 'string',
    enum: Object.values(PLANTILLA_FICHA),
    description:
      'Diseño de la ficha pública de la clínica: `CLASICA` (por defecto, una columna), `EDITORIAL` (cabecera a todo ancho y ' +
      'aire) o `MOSAICO` (paneles de alta densidad). La elige el administrador con `PUT /clinicas/mia/marca`.',
  },

  Clinica: {
    type: 'object',
    description:
      'Clínica completa, tal como la ve el SUPER_ADMIN (listado, alta y cambio de estado). A diferencia de ' +
      '`ClinicaPublica`, incluye el `estado`, las coordenadas y las fechas. No lleva las especialidades: las ve el ' +
      'personal en `ClinicaMia`.',
    additionalProperties: false,
    required: REQUERIDOS_CLINICA_COMPLETA,
    properties: { ...camposClinicaCompleta },
  },

  ClinicaMia: {
    type: 'object',
    description:
      'Mi clínica, tal como la ven su personal (`GET /clinicas/mia`) y el administrador tras cambiar su marca: los datos ' +
      'de `Clinica` más las claves de sus `especialidades`.',
    additionalProperties: false,
    required: [...REQUERIDOS_CLINICA_COMPLETA, 'especialidades'],
    properties: { ...camposClinicaCompleta, especialidades: ESPECIALIDADES_CLINICA },
  },

  ClinicaPublica: {
    type: 'object',
    description:
      'Clínica tal como se muestra en el catálogo público: solo los 10 campos de marca y contacto (incluye `logoArchivoUrl` y ' +
      '`plantilla`). NO incluye `estado` ' +
      '(las clínicas suspendidas no se muestran), coordenadas ni fechas.',
    additionalProperties: false,
    required: ['id', 'nombre', 'slug', 'direccion', 'telefono', 'logoUrl', 'logoArchivoUrl', 'plantilla', 'colorPrimario', 'colorSecundario'],
    properties: { ...camposClinicaPublica },
  },

  ClinicaFicha: {
    type: 'object',
    description:
      'Ficha pública de una clínica (`GET /public/clinicas/{slug}`): los 10 campos de `ClinicaPublica` más las claves de ' +
      'sus `especialidades`. Sigue sin incluir `estado`, coordenadas ni fechas.',
    additionalProperties: false,
    required: [
      'id', 'nombre', 'slug', 'direccion', 'telefono', 'logoUrl', 'logoArchivoUrl', 'plantilla', 'colorPrimario', 'colorSecundario',
      'especialidades',
    ],
    properties: { ...camposClinicaPublica, especialidades: ESPECIALIDADES_CLINICA },
  },

  EtiquetaClave: {
    type: 'string',
    enum: [...CLAVES_ETIQUETAS],
    description: DESCRIPCION_ETIQUETA_CLAVE,
  },

  Etiqueta: {
    type: 'object',
    description:
      'Entrada del catálogo cerrado de etiquetas (especialidades y necesidades). El diccionario interno de sinónimos que ' +
      'usa la búsqueda NO se publica.',
    additionalProperties: false,
    required: ['clave', 'nombre', 'icono'],
    properties: {
      clave: ref('EtiquetaClave'),
      nombre: { type: 'string', description: 'Texto para mostrar en la interfaz.', example: 'Dermatología' },
      icono: ref('NombreIcono'),
    },
  },

  EtiquetaInterpretada: {
    type: 'object',
    description: 'Etiqueta con la que se buscó (entendida del texto o elegida como chip): solo clave y nombre, nunca el texto escrito.',
    additionalProperties: false,
    required: ['clave', 'nombre'],
    properties: {
      clave: ref('EtiquetaClave'),
      nombre: { type: 'string', example: 'Dermatología' },
    },
  },

  Coincidencia: {
    type: 'object',
    description:
      'Motivo por el que una clínica aparece en la búsqueda por necesidad. `ESPECIALIDAD`: la clínica declara esa ' +
      'especialidad. `SERVICIO`: tiene un servicio activo que encaja (por su `etiqueta` o, si no tiene, por su nombre); ' +
      `se muestran como máximo ${MAX_COINCIDENCIAS_POR_ETIQUETA} por etiqueta.`,
    additionalProperties: false,
    required: ['tipo', 'etiqueta', 'texto'],
    properties: {
      tipo: { type: 'string', enum: Object.values(TIPO_COINCIDENCIA) },
      etiqueta: ref('EtiquetaClave'),
      servicio: {
        type: 'object',
        description: 'Solo en las coincidencias de tipo `SERVICIO`: el servicio que encaja.',
        additionalProperties: false,
        required: ['id', 'nombre'],
        properties: {
          id: uuid('Identificador del servicio.'),
          nombre: { type: 'string', example: 'Rayos X' },
        },
      },
      texto: {
        type: 'string',
        description: 'Frase lista para mostrar: `Se especializa en <Etiqueta>` o `Ofrece el servicio <Servicio>`.',
        example: 'Se especializa en Dermatología',
      },
    },
  },

  ClinicaBusqueda: {
    type: 'object',
    description:
      'Resultado de la búsqueda por necesidad: los 10 campos públicos de la clínica (sin coordenadas, estado ni fechas) ' +
      'más la distancia (solo con ubicación), los motivos de la coincidencia y la relevancia.',
    additionalProperties: false,
    required: [
      'id', 'nombre', 'slug', 'direccion', 'telefono', 'logoUrl', 'logoArchivoUrl', 'plantilla', 'colorPrimario', 'colorSecundario',
      'distanciaKm', 'coincidencias', 'relevancia',
    ],
    properties: {
      ...camposClinicaPublica,
      distanciaKm: {
        type: 'number',
        nullable: true,
        minimum: 0,
        description: 'Distancia en línea recta en km (2 decimales) desde `lat`/`lng`; `null` si la búsqueda no incluyó ubicación.',
        example: 2.08,
      },
      coincidencias: { type: 'array', minItems: 1, items: ref('Coincidencia') },
      relevancia: {
        type: 'integer',
        minimum: Math.min(PESO_ESPECIALIDAD, PESO_SERVICIO),
        description: `Suma de ${PESO_ESPECIALIDAD} puntos por cada especialidad y ${PESO_SERVICIO} por cada servicio que aparece en \`coincidencias\`.`,
        example: 3,
      },
    },
  },

  ClinicaCercana: {
    type: 'object',
    description:
      'Resultado de la búsqueda por cercanía: los campos públicos de la clínica más sus coordenadas y la distancia al punto ' +
      'buscado.',
    additionalProperties: false,
    required: [
      'id', 'nombre', 'slug', 'direccion', 'telefono', 'logoUrl', 'logoArchivoUrl', 'plantilla', 'colorPrimario', 'colorSecundario',
      'latitud', 'longitud', 'distanciaKm',
    ],
    properties: {
      ...camposClinicaPublica,
      latitud: { type: 'number', description: 'Latitud de la clínica (grados decimales).', example: -13.5167 },
      longitud: { type: 'number', description: 'Longitud de la clínica (grados decimales).', example: -71.9788 },
      distanciaKm: {
        type: 'number',
        minimum: 0,
        description: 'Distancia en línea recta (Haversine) desde el punto buscado, en kilómetros y redondeada a 2 decimales.',
        example: 2.08,
      },
    },
  },

  ClinicaMarca: {
    type: 'object',
    description:
      'Datos de marca y contacto de la clínica propia. **El PUT es PARCIAL** (a diferencia de los demás PUT de la API): ' +
      'lo que se omite NO cambia, y `null` borra `telefono` y `logoUrl`. Debe enviarse al menos un campo (`{}` da 400). ' +
      'Un `logoUrl` no nulo BORRA el logo subido (el logo por URL y el subido son excluyentes). ' +
      'No admite campos adicionales: un `clinicaId` se rechaza con 400 porque la clínica sale SIEMPRE del token. ' +
      'Las coordenadas y el `slug` no se pueden editar.',
    additionalProperties: false,
    minProperties: 1,
    properties: {
      nombre: textoClinica.nombre('Nombre comercial (2 a 120 caracteres; se recortan los espacios de los extremos).'),
      direccion: textoClinica.direccion('Dirección (5 a 255 caracteres).'),
      telefono: { type: 'string', nullable: true, minLength: 6, maxLength: 30, description: 'Teléfono de contacto (6 a 30 caracteres). `null` lo borra.' },
      logoUrl: {
        type: 'string',
        nullable: true,
        maxLength: 500,
        pattern: PATRON_HTTP,
        description: `${DESCRIPCION_LOGO} \`null\` borra el logo.`,
      },
      colorPrimario: textoClinica.color('Color primario, hexadecimal de 6 dígitos con `#` (p. ej. `#0F766E`).', '#0F766E'),
      colorSecundario: textoClinica.color('Color secundario, hexadecimal de 6 dígitos con `#` (p. ej. `#F59E0B`).', '#F59E0B'),
      plantilla: { $ref: '#/components/schemas/PlantillaFicha' },
    },
  },

  ClinicaLogoSubida: {
    type: 'object',
    description:
      'Cuerpo `multipart/form-data` de `POST /clinicas/mia/logo`: UN único campo `logo` con el archivo y ningún otro campo. ' +
      'El tipo se valida por el contenido (PNG, JPEG o WebP; se ignoran el nombre y el tipo que declare el cliente) y el ' +
      'tamaño máximo es 1 MiB.',
    required: ['logo'],
    properties: {
      logo: {
        type: 'string',
        format: 'binary',
        description: `Imagen PNG, JPEG o WebP de hasta ${MAX_BYTES_LOGO / 1024 / 1024} MiB.`,
      },
    },
  },

  ClinicaEspecialidades: {
    type: 'object',
    description:
      'Conjunto COMPLETO de especialidades de la clínica propia: reemplaza al anterior (una lista vacía las quita todas). ' +
      'No admite campos adicionales: un `clinicaId` se rechaza con 400 porque la clínica sale SIEMPRE del token.',
    additionalProperties: false,
    required: ['etiquetas'],
    properties: {
      etiquetas: {
        type: 'array',
        maxItems: MAX_ETIQUETAS_ELEGIDAS,
        uniqueItems: true,
        items: ref('EtiquetaClave'),
        description: `De 0 a ${MAX_ETIQUETAS_ELEGIDAS} claves del catálogo (\`GET /public/etiquetas\`), sin repetir.`,
      },
    },
  },

  ClinicaCrear: {
    type: 'object',
    description:
      'Alta de una clínica **junto con su administrador inicial** (cuerpo plano, sin objetos anidados). No admite campos ' +
      'adicionales. Si se omiten los colores, se aplican los de la marca por defecto (`#0F766E` y `#F59E0B`). Las ' +
      'coordenadas son obligatorias y luego no se pueden editar.',
    additionalProperties: false,
    required: ['nombre', 'direccion', 'latitud', 'longitud', 'adminNombre', 'adminEmail', 'adminPassword'],
    properties: {
      nombre: textoClinica.nombre('Nombre comercial (2 a 120 caracteres).'),
      slug: {
        ...textoClinica.slug(
          'Slug de la clínica (3 a 80 caracteres: minúsculas, números y guiones sueltos; se recorta y se pasa a minúsculas). ' +
            'Si se omite se genera a partir del `nombre` (sin tildes). Es único (409 `SLUG_DUPLICADO`) y algunos valores ' +
            'están reservados (422 `SLUG_RESERVADO`, p. ej. `cercanas` o `mia`).'
        ),
        example: 'clinica-veterinaria-misti',
      },
      direccion: textoClinica.direccion('Dirección (5 a 255 caracteres).'),
      telefono: { type: 'string', minLength: 6, maxLength: 30, description: 'Teléfono de contacto (opcional, 6 a 30 caracteres).' },
      latitud: { type: 'number', minimum: -90, maximum: 90, description: 'Latitud en grados decimales (−90 a 90).', example: -16.3989 },
      longitud: { type: 'number', minimum: -180, maximum: 180, description: 'Longitud en grados decimales (−180 a 180).', example: -71.535 },
      logoUrl: { type: 'string', maxLength: 500, pattern: PATRON_HTTP, description: `${DESCRIPCION_LOGO} Opcional.` },
      colorPrimario: textoClinica.color('Color primario `#RRGGBB` (opcional; por defecto `#0F766E`).', '#0F766E'),
      colorSecundario: textoClinica.color('Color secundario `#RRGGBB` (opcional; por defecto `#F59E0B`).', '#F59E0B'),
      adminNombre: { type: 'string', minLength: 2, maxLength: 100, description: 'Nombre del administrador inicial (`ADMIN_CLINICA`) de la clínica.' },
      adminEmail: {
        type: 'string',
        format: 'email',
        maxLength: 254,
        description: 'Correo del administrador. Se recorta y se pasa a minúsculas; es único en toda la plataforma (409 `EMAIL_DUPLICADO`).',
      },
      adminPassword: { type: 'string', format: 'password', minLength: 8, maxLength: 72, description: 'Contraseña inicial del administrador (8 a 72 caracteres; obligatoria). Nunca se devuelve.' },
      adminTelefono: { type: 'string', minLength: 6, maxLength: 30, description: 'Teléfono del administrador (opcional, 6 a 30 caracteres).' },
    },
  },

  ClinicaCreada: {
    type: 'object',
    description: 'Resultado del alta: la clínica y su administrador inicial (sin contraseña, con `clinicaId` apuntando a la clínica nueva).',
    additionalProperties: false,
    required: ['clinica', 'admin'],
    properties: {
      clinica: ref('Clinica'),
      admin: ref('Usuario'),
    },
  },

  ClinicaEstado: {
    type: 'object',
    description: 'Suspender o reactivar una clínica. No admite campos adicionales.',
    additionalProperties: false,
    required: ['estado'],
    properties: {
      estado: {
        type: 'string',
        enum: Object.values(ESTADO_CLINICA),
        description: '`SUSPENDIDA` bloquea a su personal y la oculta del catálogo público; `ACTIVA` la reactiva. Repetir el estado actual responde 200 igualmente.',
      },
    },
  },

  VeterinarioPublico: {
    type: 'object',
    description: 'Veterinario activo de una clínica, con solo los datos necesarios para elegirlo al reservar.',
    additionalProperties: false,
    required: ['id', 'nombre'],
    properties: {
      id: uuid('Identificador del veterinario (es el `veterinarioId` que se usa en `POST /citas`).'),
      nombre: { type: 'string', example: 'Dra. Lucía Fernández' },
    },
  },

  // Veterinarios (equipo de la clínica) --------------------------------------------------------
  Veterinario: {
    type: 'object',
    description:
      'Veterinario del equipo de una clínica, tal como lo ve su ADMIN_CLINICA. Estos son exactamente los 9 campos que ' +
      'devuelve la API; nunca incluye la contraseña.',
    additionalProperties: false,
    required: ['id', 'nombre', 'email', 'telefono', 'rol', 'clinicaId', 'activo', 'createdAt', 'updatedAt'],
    properties: {
      id: uuid('Identificador del veterinario (es el `veterinarioId` que se usa en `POST /citas`).'),
      nombre: { type: 'string', example: 'Dra. Lucía Fernández' },
      email: { type: 'string', format: 'email', description: 'Correo (único en toda la plataforma, en minúsculas).' },
      telefono: { type: 'string', nullable: true, description: 'Teléfono de contacto (puede no tener).' },
      rol: { type: 'string', enum: [ROLES.VETERINARIO], description: 'Siempre `VETERINARIO`.' },
      clinicaId: uuid('Clínica del veterinario (siempre la del administrador que lo consulta).'),
      activo: {
        type: 'boolean',
        description:
          '`false` si fue dado de baja: no puede iniciar sesión, sus tokens dejan de funcionar y no aparece en el catálogo ' +
          'público ni se puede elegir al reservar.',
      },
      createdAt: fechaHora('Fecha de alta (UTC).'),
      updatedAt: fechaHora('Fecha de última modificación (UTC).'),
    },
  },

  VeterinarioCrear: {
    type: 'object',
    description:
      'Datos para dar de alta un veterinario. No admite campos adicionales: `rol` y `clinicaId` en el cuerpo se rechazan ' +
      'con 400, porque el rol es siempre `VETERINARIO` y la clínica sale SIEMPRE del token.',
    additionalProperties: false,
    required: ['nombre', 'email', 'password'],
    properties: {
      nombre: { type: 'string', minLength: 2, maxLength: 100, description: 'Nombre completo (se recortan los espacios de los extremos).' },
      email: {
        type: 'string',
        format: 'email',
        maxLength: 254,
        description: 'Correo electrónico. Se recorta y se pasa a minúsculas; es único en toda la plataforma (409 `EMAIL_DUPLICADO`).',
      },
      password: {
        type: 'string',
        format: 'password',
        minLength: 8,
        maxLength: 72,
        description: 'Contraseña inicial (8 a 72 caracteres; bcrypt solo considera los primeros 72). Nunca se devuelve.',
      },
      telefono: { type: 'string', nullable: true, minLength: 6, maxLength: 30, description: 'Teléfono de contacto (opcional; 6 a 30 caracteres). Omitido o `null`: sin teléfono.' },
    },
  },

  VeterinarioActualizar: {
    type: 'object',
    description:
      'Reemplazo de un veterinario (PUT): `nombre` y `email` son obligatorios y el `telefono` omitido queda en `null`. ' +
      '**Excepción:** `password` es opcional; si se envía restablece la contraseña y, si se omite, la contraseña NO cambia. ' +
      'No admite campos adicionales (`rol`, `clinicaId` y `activo` se rechazan con 400).',
    additionalProperties: false,
    required: ['nombre', 'email'],
    properties: {
      nombre: { type: 'string', minLength: 2, maxLength: 100, description: 'Nombre completo (se recortan los espacios de los extremos).' },
      email: {
        type: 'string',
        format: 'email',
        maxLength: 254,
        description: 'Correo electrónico (se recorta y se pasa a minúsculas). Debe ser único: 409 `EMAIL_DUPLICADO` si lo usa otra cuenta.',
      },
      telefono: { type: 'string', nullable: true, minLength: 6, maxLength: 30, description: 'Teléfono de contacto (6 a 30 caracteres). Si se omite, queda en `null`.' },
      password: {
        type: 'string',
        format: 'password',
        minLength: 8,
        maxLength: 72,
        description: 'Opcional. Si se envía, **restablece** la contraseña del veterinario (8 a 72 caracteres); si se omite, no cambia.',
      },
    },
  },

  VeterinarioEstado: {
    type: 'object',
    description: 'Activar o desactivar un veterinario. No admite campos adicionales.',
    additionalProperties: false,
    required: ['activo'],
    properties: {
      activo: {
        type: 'boolean',
        description:
          '`true` lo reactiva; `false` lo da de baja (rechazado con 409 `VETERINARIO_CON_CITAS_PENDIENTES` si tiene citas ' +
          '`PENDIENTE`, `CONFIRMADA` o `EN_CURSO`). Repetir el estado actual responde 200.',
      },
    },
  },

  CambiarPassword: {
    type: 'object',
    description:
      'Cambio de la contraseña del usuario autenticado. No admite campos adicionales. Una contraseña actual incorrecta o una ' +
      'nueva igual a la actual se rechazan con 400 `VALIDATION_ERROR` (no con 401).',
    additionalProperties: false,
    required: ['passwordActual', 'passwordNueva'],
    properties: {
      passwordActual: { type: 'string', format: 'password', minLength: 1, maxLength: 72, description: 'Contraseña actual (solo se compara).' },
      passwordNueva: { type: 'string', format: 'password', minLength: 8, maxLength: 72, description: 'Contraseña nueva (8 a 72 caracteres). Debe ser distinta de la actual.' },
    },
  },

  // Historia clínica ----------------------------------------------------------------------------
  HistoriaClinica: {
    type: 'object',
    description:
      'Historia clínica de una cita (una por cita). Estos son exactamente los 8 campos que devuelve la API. Los textos se ' +
      'muestran tal como se guardaron (sin espacios en los extremos).',
    additionalProperties: false,
    required: ['id', 'citaId', 'diagnostico', 'receta', 'observaciones', 'createdAt', 'updatedAt', 'editableHasta'],
    properties: {
      id: uuid('Identificador de la historia.'),
      citaId: uuid('Cita a la que pertenece (única: cada cita tiene como máximo una historia).'),
      diagnostico: { type: 'string', description: 'Diagnóstico del veterinario.' },
      receta: { type: 'string', nullable: true, description: 'Receta o tratamiento indicado (`null` si no se indicó).' },
      observaciones: { type: 'string', nullable: true, description: 'Observaciones adicionales (`null` si no hay).' },
      createdAt: fechaHora('Momento en que se registró (UTC). El plazo de edición se mide desde aquí.'),
      updatedAt: fechaHora('Fecha de última modificación (UTC).'),
      editableHasta: fechaHora(
        `Instante (UTC) hasta el que el veterinario asignado puede editarla: \`createdAt\` + ${VENTANA_EDICION_HORAS} horas. ` +
          'Pasado ese instante, el PUT responde 422 `HISTORIA_NO_EDITABLE`.'
      ),
    },
  },

  HistoriaClinicaGuardar: {
    type: 'object',
    description:
      'Contenido de una historia clínica, tanto para registrarla (`POST /citas/{id}/historia`) como para reemplazarla ' +
      '(`PUT /citas/{id}/historia`). No admite campos adicionales: un `citaId` en el cuerpo se rechaza con 400 (la cita sale ' +
      'de la URL). En el PUT los opcionales que se omitan, y las cadenas vacías, quedan en `null` (reemplazo, no actualización parcial).',
    additionalProperties: false,
    required: ['diagnostico'],
    properties: {
      diagnostico: {
        type: 'string',
        minLength: 3,
        maxLength: MAX_TEXTO_HISTORIA,
        description: `Diagnóstico (3 a ${MAX_TEXTO_HISTORIA} caracteres; se recortan los espacios de los extremos).`,
      },
      receta: {
        type: 'string',
        nullable: true,
        maxLength: MAX_TEXTO_HISTORIA,
        description: `Receta o tratamiento (opcional, hasta ${MAX_TEXTO_HISTORIA} caracteres). Omitida, vacía o \`null\`: se guarda \`null\`.`,
      },
      observaciones: {
        type: 'string',
        nullable: true,
        maxLength: MAX_TEXTO_HISTORIA,
        description: `Observaciones (opcional, hasta ${MAX_TEXTO_HISTORIA} caracteres). Omitidas, vacías o \`null\`: se guarda \`null\`.`,
      },
    },
  },

  EntradaHistorial: {
    type: 'object',
    description:
      'Entrada del historial clínico de una mascota: los 8 campos de la historia más un resumen de su cita (`cita`).',
    additionalProperties: false,
    required: ['id', 'citaId', 'diagnostico', 'receta', 'observaciones', 'createdAt', 'updatedAt', 'editableHasta', 'cita'],
    properties: {
      id: uuid('Identificador de la historia.'),
      citaId: uuid('Cita a la que pertenece.'),
      diagnostico: { type: 'string', description: 'Diagnóstico del veterinario.' },
      receta: { type: 'string', nullable: true, description: 'Receta o tratamiento indicado (`null` si no se indicó).' },
      observaciones: { type: 'string', nullable: true, description: 'Observaciones adicionales (`null` si no hay).' },
      createdAt: fechaHora('Momento en que se registró (UTC).'),
      updatedAt: fechaHora('Fecha de última modificación (UTC).'),
      editableHasta: fechaHora(`Fin del plazo de edición (UTC): \`createdAt\` + ${VENTANA_EDICION_HORAS} horas.`),
      cita: {
        type: 'object',
        description: 'Resumen de la cita de la historia.',
        additionalProperties: false,
        required: ['id', 'fechaHora', 'estado', 'clinica', 'servicio', 'veterinario'],
        properties: {
          id: uuid('Identificador de la cita.'),
          fechaHora: fechaHora('Inicio de la cita (UTC).'),
          estado: ref('EstadoCita'),
          clinica: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'nombre'],
            properties: { id: uuid('Identificador de la clínica.'), nombre: { type: 'string' } },
          },
          servicio: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'nombre', 'nombreIcono'],
            properties: { id: uuid('Identificador del servicio.'), nombre: { type: 'string' }, nombreIcono: ref('NombreIcono') },
          },
          veterinario: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'nombre'],
            properties: { id: uuid('Identificador del veterinario.'), nombre: { type: 'string' } },
          },
        },
      },
    },
  },

  MetaCercanas: {
    type: 'object',
    description: 'Metadatos de la búsqueda por cercanía: resultados devueltos, radio aplicado y límite de resultados.',
    required: ['total', 'radioKm', 'limite'],
    properties: {
      total: { type: 'integer', minimum: 0, description: 'Número de clínicas devueltas (tras filtrar por icono y aplicar el límite).' },
      radioKm: { type: 'number', description: `Radio aplicado en km (\`${RADIO_POR_DEFECTO_KM}\` si no se indicó \`radioKm\`).` },
      limite: { type: 'integer', description: `Máximo de resultados por consulta (${LIMITE_CERCANAS}); no hay paginación.` },
    },
  },

  MetaBusqueda: {
    type: 'object',
    description: 'Metadatos de la búsqueda por necesidad.',
    required: ['total', 'limite', 'interpretacion', 'sinInterpretacion'],
    properties: {
      total: { type: 'integer', minimum: 0, description: 'Número de clínicas devueltas.' },
      limite: { type: 'integer', description: `Máximo de resultados por consulta (${LIMITE_CERCANAS}); no hay paginación.` },
      interpretacion: {
        type: 'array',
        items: ref('EtiquetaInterpretada'),
        description: 'Etiquetas con las que se buscó: primero las elegidas como chips y luego las deducidas del texto.',
      },
      sinInterpretacion: {
        type: 'boolean',
        description: '`true` si no se entendió ninguna necesidad (sin chips ni palabras reconocidas): `data` viene vacío.',
      },
    },
  },

  MetaTotal: {
    type: 'object',
    description: 'Metadatos de un listado sin paginación: total de elementos devueltos.',
    required: ['total'],
    properties: {
      total: { type: 'integer', minimum: 0, description: 'Número de elementos devueltos.' },
    },
  },

  // Chatbot -----------------------------------------------------------------------------------
  RespuestaChatbot: {
    type: 'object',
    description:
      'Respuesta del asistente (la misma por REST y por el ack del socket `chat:mensaje`). Es texto plano: sin HTML ni ' +
      'Markdown, las listas usan `• `. El asistente **nunca repite el texto del usuario** y las rutas de `acciones` son ' +
      'siempre rutas internas del frontend (empiezan por `/`) generadas por el servidor.',
    additionalProperties: false,
    required: ['intencion', 'texto', 'sugerencias', 'acciones', 'clinica'],
    properties: {
      intencion: {
        type: 'string',
        enum: [...IDS_INTENCION],
        description:
          'Intención detectada. `bienvenida` solo la devuelve `GET /chatbot/bienvenida` (y el evento `chat:bienvenida`); ' +
          '`no_entendido` es la respuesta cuando ninguna regla puntúa; `consejo_medico` lleva siempre el descargo de que el ' +
          'asistente no da diagnósticos ni indica medicamentos.',
      },
      texto: { type: 'string', description: 'Texto de la respuesta, en español y en texto plano (puede tener varias líneas).' },
      sugerencias: {
        type: 'array',
        maxItems: LIMITES_CHAT.MAX_SUGERENCIAS,
        items: { type: 'string' },
        description: `Preguntas que el usuario puede enviar a continuación (como máximo ${LIMITES_CHAT.MAX_SUGERENCIAS}). Puede ser una lista vacía.`,
      },
      acciones: {
        type: 'array',
        maxItems: LIMITES_CHAT.MAX_ACCIONES,
        description: `Enlaces internos útiles para el rol del usuario (como máximo ${LIMITES_CHAT.MAX_ACCIONES}). Puede ser una lista vacía.`,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['etiqueta', 'ruta'],
          properties: {
            etiqueta: { type: 'string', description: 'Texto del enlace.', example: 'Reservar una cita' },
            ruta: {
              type: 'string',
              pattern: '^/',
              description:
                'Ruta interna del frontend: `/`, `/c/{slug}/reservar`, `/cuenta/citas`, `/cuenta/mascotas`, `/cuenta/password`, ' +
                '`/panel/citas` o `/panel/password`. Nunca una URL externa.',
              example: '/c/patitas-felices/reservar',
            },
          },
        },
      },
      clinica: {
        type: 'object',
        nullable: true,
        additionalProperties: false,
        required: ['slug', 'nombre'],
        description: 'Clínica de la conversación; `null` si no hay ninguna (p. ej. un CLIENTE sin `clinicaSlug`).',
        properties: {
          slug: { type: 'string', example: 'patitas-felices' },
          nombre: { type: 'string', example: 'Veterinaria Patitas Felices' },
        },
      },
    },
  },

  MensajeChatbot: {
    type: 'object',
    description:
      'Mensaje del usuario al asistente (`POST /chatbot/mensajes`). No admite campos adicionales: uno extra se rechaza con 400.',
    additionalProperties: false,
    required: ['texto'],
    properties: {
      texto: {
        type: 'string',
        minLength: 1,
        maxLength: MAX_TEXTO_CHAT,
        description: `Pregunta del usuario: de 1 a ${MAX_TEXTO_CHAT} caracteres (se recortan los espacios de los extremos).`,
      },
      clinicaSlug: textoClinica.slug(
        'Slug de la clínica sobre la que se pregunta (opcional). Lo usan CLIENTE y SUPER_ADMIN; el **personal siempre ' +
          'conversa en su propia clínica** y el valor se ignora. Una clínica inexistente o suspendida responde 404.'
      ),
    },
  },
};

// --- Parámetros reutilizables ------------------------------------------------------------------

const parametroRutaUuid = (name, description) => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string', format: 'uuid' },
});

const parametroQueryUuid = (name, description) => ({
  name,
  in: 'query',
  required: false,
  description,
  schema: { type: 'string', format: 'uuid' },
});

const parameters = {
  ServicioId: parametroRutaUuid('id', 'Identificador (UUID) del servicio. Un servicio de otra clínica responde 404.'),
  CitaId: parametroRutaUuid('id', 'Identificador (UUID) de la cita.'),
  ClinicaIdPath: parametroRutaUuid('clinicaId', 'Identificador (UUID) de la clínica.'),
  ActivoQuery: {
    name: 'activo',
    in: 'query',
    required: false,
    description: 'Filtra por estado: `true` solo activos, `false` solo inactivos. Sin el parámetro, devuelve todos.',
    schema: { type: 'string', enum: ['true', 'false'] },
  },
  DesdeQuery: {
    name: 'desde',
    in: 'query',
    required: false,
    description:
      'Inicio del rango (incluido): fecha `YYYY-MM-DD` (interpretada a las 00:00 UTC) o fecha y hora ISO 8601 con zona horaria. ' +
      'Si solo se indica un extremo, el otro se completa con ±7 días; sin ninguno, se usa la semana actual (UTC).',
    schema: { type: 'string' },
    examples: {
      soloFecha: { summary: 'Solo fecha (UTC)', value: '2026-11-23' },
      isoConZona: { summary: 'Fecha y hora con zona', value: '2026-11-23T00:00:00-05:00' },
    },
  },
  HastaQuery: {
    name: 'hasta',
    in: 'query',
    required: false,
    description:
      'Fin del rango (excluido): mismo formato que `desde`. Debe ser posterior a `desde` y el rango no puede superar 366 días.',
    schema: { type: 'string' },
    examples: {
      soloFecha: { summary: 'Solo fecha (UTC)', value: '2026-11-30' },
      isoConZona: { summary: 'Fecha y hora con zona', value: '2026-11-30T00:00:00-05:00' },
    },
  },
  EstadoQuery: {
    name: 'estado',
    in: 'query',
    required: false,
    description: 'Filtra por estado de la cita.',
    schema: ref('EstadoCita'),
  },
  VeterinarioIdQuery: parametroQueryUuid('veterinarioId', 'Filtra por veterinario asignado. Un veterinario solo ve sus propias citas aunque indique otro id.'),
  SolicitudesVeterinarioIdQuery: parametroQueryUuid(
    'veterinarioId',
    'Filtra las solicitudes de un veterinario concreto. Útil para el ADMIN_CLINICA; el VETERINARIO siempre ve solo las suyas (si indica otro id, no ve ninguna).'
  ),
  IncluirVencidasQuery: {
    name: 'incluirVencidas',
    in: 'query',
    required: false,
    description: `\`true\` incluye también las solicitudes cuya hora ya pasó (vencidas). Por defecto se omiten. Se devuelven como máximo ${LIMITE_SOLICITUDES}.`,
    schema: { type: 'string', enum: ['true', 'false'] },
  },
  PacienteQQuery: {
    name: 'q',
    in: 'query',
    required: false,
    description: `Texto a buscar en el nombre del cliente (sin distinguir mayúsculas ni tildes), hasta ${MAX_BUSQUEDA} caracteres. Se devuelven como máximo ${LIMITE_PACIENTES} pacientes.`,
    schema: { type: 'string', maxLength: MAX_BUSQUEDA },
    example: 'quispe',
  },
  PacienteEmailQuery: {
    name: 'email',
    in: 'query',
    required: true,
    description: 'Correo **exacto** del cliente (se recorta y se pasa a minúsculas). No hay búsqueda parcial.',
    schema: { type: 'string', format: 'email', maxLength: 254 },
    example: 'cliente@vetsaas.test',
  },
  ClinicaIdQuery: parametroQueryUuid(
    'clinicaId',
    'Filtra por clínica. Solo lo aplican SUPER_ADMIN y CLIENTE; para el personal se ignora (siempre ven su propia clínica).'
  ),

  VeterinarioIdPath: parametroRutaUuid(
    'id',
    'Identificador (UUID) del veterinario. Un veterinario de otra clínica (o un usuario que no sea veterinario) responde 404.'
  ),

  // Mascotas y clínicas
  MascotaIdPath: parametroRutaUuid('id', 'Identificador (UUID) de la mascota. Una mascota de otro dueño responde 404.'),
  ClinicaId: parametroRutaUuid('id', 'Identificador (UUID) de la clínica.'),
  FavoritoClinicaId: parametroRutaUuid('clinicaId', 'Identificador (UUID) de la clínica a marcar o quitar de los favoritos.'),
  SlugPath: {
    name: 'slug',
    in: 'path',
    required: true,
    description:
      'Slug de la clínica (3 a 80 caracteres: minúsculas, números y guiones sueltos). Se recorta y se pasa a minúsculas ' +
      'antes de validarlo, así que `Patitas-Felices` y `patitas-felices` son la misma clínica. No es un UUID: este es ' +
      'el único parámetro de ruta de la API que no lo es.',
    schema: { type: 'string', minLength: 3, maxLength: 80, pattern: PATRON_SLUG },
    example: 'patitas-felices',
  },
  LatQuery: {
    name: 'lat',
    in: 'query',
    required: true,
    description: 'Latitud del punto de búsqueda, en grados decimales (−90 a 90). Obligatoria: vacía o no numérica da 400.',
    schema: { type: 'number', minimum: -90, maximum: 90 },
    example: -13.5319,
  },
  LngQuery: {
    name: 'lng',
    in: 'query',
    required: true,
    description: 'Longitud del punto de búsqueda, en grados decimales (−180 a 180). Obligatoria: vacía o no numérica da 400.',
    schema: { type: 'number', minimum: -180, maximum: 180 },
    example: -71.9675,
  },
  RadioKmQuery: {
    name: 'radioKm',
    in: 'query',
    required: false,
    description: `Radio de búsqueda en kilómetros (1 a ${RADIO_MAX_KM}). Si se omite se usan ${RADIO_POR_DEFECTO_KM} km.`,
    schema: { type: 'number', minimum: 1, maximum: RADIO_MAX_KM, default: RADIO_POR_DEFECTO_KM },
  },
  IconoQuery: {
    name: 'icono',
    in: 'query',
    required: false,
    description:
      'Devuelve solo las clínicas que tengan al menos un servicio **activo** con ese `nombreIcono` (uno de los valores de ' +
      '`GET /servicios/iconos`). El filtro se aplica antes del límite de resultados.',
    schema: ref('NombreIcono'),
    example: 'Stethoscope',
  },
  BuscarTextoQuery: {
    name: 'q',
    in: 'query',
    required: false,
    description:
      `Qué necesita tu mascota, en texto libre (hasta ${MAX_TEXTO_BUSQUEDA} caracteres): «mi perro se rasca mucho». Se interpreta ` +
      `con un diccionario de sinónimos (sin tildes ni mayúsculas) y se deducen hasta ${MAX_ETIQUETAS_INTERPRETADAS} etiquetas. ` +
      'Hace falta `q` (con texto) o `etiquetas`. El texto no se devuelve en la respuesta.',
    schema: { type: 'string', maxLength: MAX_TEXTO_BUSQUEDA },
    example: 'mi perro se rasca mucho',
  },
  BuscarEtiquetasQuery: {
    name: 'etiquetas',
    in: 'query',
    required: false,
    description:
      'Etiquetas elegidas (chips): claves de `GET /public/etiquetas` separadas por comas, p. ej. `DERMATOLOGIA,CIRUGIA`. ' +
      `Máximo ${MAX_ETIQUETAS_ELEGIDAS}, sin repetir; una clave desconocida da 400. Tienen prioridad sobre las deducidas de ` +
      '`q`. Vacío equivale a no enviarlo.',
    schema: { type: 'string', maxLength: 200 },
    example: 'DERMATOLOGIA,CIRUGIA',
  },
  LatOpcionalQuery: {
    name: 'lat',
    in: 'query',
    required: false,
    description: 'Latitud del punto de referencia (−90 a 90). Opcional, pero va junto con `lng`: una sin la otra da 400.',
    schema: { type: 'number', minimum: -90, maximum: 90 },
    example: -12.1219,
  },
  LngOpcionalQuery: {
    name: 'lng',
    in: 'query',
    required: false,
    description: 'Longitud del punto de referencia (−180 a 180). Opcional, pero va junto con `lat`.',
    schema: { type: 'number', minimum: -180, maximum: 180 },
    example: -77.0297,
  },
  ClinicaSlugQuery: {
    name: 'clinicaSlug',
    in: 'query',
    required: false,
    description:
      'Slug de la clínica sobre la que conversa el asistente (opcional). Lo usan CLIENTE y SUPER_ADMIN; el personal siempre ' +
      'conversa en su propia clínica y el valor se ignora. Una clínica inexistente o suspendida responde 404.',
    schema: { type: 'string', minLength: 3, maxLength: 80, pattern: PATRON_SLUG },
    example: 'patitas-felices',
  },
  EstadoClinicaQuery: {
    name: 'estado',
    in: 'query',
    required: false,
    description: 'Filtra las clínicas por estado (`ACTIVA` o `SUSPENDIDA`). Sin el parámetro, devuelve todas.',
    schema: { type: 'string', enum: Object.values(ESTADO_CLINICA) },
  },
};

// --- Respuestas reutilizables ------------------------------------------------------------------
//
// Las operaciones referencian por $ref las que son idénticas en todas (Unauthorized,
// PayloadTooLarge, InternalError, ServiceUnavailable). Las demás se generan en línea en cada
// operación con los códigos concretos que puede devolver; aquí quedan las versiones genéricas
// para reutilizar.

const responses = {
  ValidationError: respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Petición inválida: datos que no cumplen las reglas o JSON mal formado'),
  Unauthorized: respuestaError(
    401,
    ['TOKEN_INVALIDO', 'USUARIO_INACTIVO'],
    'No autenticado: token ausente, inválido o expirado, o usuario desactivado'
  ),
  Forbidden: respuestaError(403, ['ROL_NO_PERMITIDO', 'CLINICA_SUSPENDIDA', 'SIN_CLINICA'], 'Sin permiso para esta operación'),
  NotFound: respuestaError(404, ['NO_ENCONTRADO'], 'El recurso no existe'),
  Conflict: respuestaError(409, ['DUPLICADO', 'EN_USO'], 'Conflicto con el estado actual de los datos'),
  PayloadTooLarge: respuestaError(413, ['PAYLOAD_DEMASIADO_GRANDE'], 'El cuerpo de la petición supera el límite de 100 kb'),
  UnprocessableEntity: respuestaError(422, ['TRANSICION_INVALIDA'], 'Petición válida pero rechazada por una regla de negocio'),
  InternalError: respuestaError(500, ['ERROR_INTERNO'], 'Error interno del servidor'),
  ServiceUnavailable: respuestaError(503, ['BASE_DE_DATOS_NO_DISPONIBLE'], 'Base de datos no disponible temporalmente'),
};


Object.assign(schemas, tienda.schemas, adopcion.schemas, disponibilidad.schemas, recomendaciones.schemas, fichaInformativa.schemas, contenido.schemas);
Object.assign(parameters, tienda.parameters, adopcion.parameters, disponibilidad.parameters, recomendaciones.parameters, fichaInformativa.parameters, contenido.parameters);

module.exports = { securitySchemes, schemas, parameters, responses };
