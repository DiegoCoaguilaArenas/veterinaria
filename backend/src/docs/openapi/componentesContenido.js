'use strict';

/**
 * components del spec OpenAPI para el contenido del inicio (banners y clínicas destacadas), las reseñas con su popularidad
 * y las cuentas de la plataforma con sus invitaciones. Los límites replican los esquemas Zod de src/modules/{inicio,resenas,
 * plataforma}/*.schema.js (tests/unit/openapi.test.js comprueba la paridad campo a campo).
 */

const { ESTADO_CLINICA } = require('../../constants/estados');
const {
  ESTILO_BANNER,
  BANNER_TITULO_MAX,
  BANNER_TEXTO_MAX,
  BANNER_BOTON_MAX,
  BANNER_ENLACE_MAX,
  BANNER_ORDEN_MAX,
  DESTACADAS_MAX,
} = require('../../constants/inicio');
const { CALIFICACION_MIN, CALIFICACION_MAX, COMENTARIO_MAX, POPULARES_MAX } = require('../../constants/resenas');
const { ROLES_PLATAFORMA, INVITACION_NOMBRE_MIN, NOMBRE_MAX, EMAIL_MAX } = require('../../constants/plataforma');

const ref = (nombre) => ({ $ref: `#/components/schemas/${nombre}` });
const uuid = (description) => ({ type: 'string', format: 'uuid', description });
const fechaHora = (description) => ({ type: 'string', format: 'date-time', description });
const parametroRuta = (name, description, schema = { type: 'string', format: 'uuid' }) => ({ name, in: 'path', required: true, description, schema });
const parametroQuery = (name, description, schema) => ({ name, in: 'query', required: false, description, schema });

// --- Banners ---------------------------------------------------------------------------------

const DESCRIPCION_ENLACE =
  'Destino del botón: una ruta interna (`/clinicas`, que no empiece por `//`) o una URL `http://`/`https://`. Cualquier otro esquema se rechaza.';
const camposBanner = {
  titulo: { type: 'string', minLength: 3, maxLength: BANNER_TITULO_MAX, description: 'Título del banner. Texto plano (sin etiquetas HTML).' },
  texto: { type: 'string', nullable: true, minLength: 1, maxLength: BANNER_TEXTO_MAX, description: 'Texto de apoyo (opcional). Texto plano.' },
  etiquetaBoton: { type: 'string', nullable: true, minLength: 1, maxLength: BANNER_BOTON_MAX, description: 'Texto del botón (opcional). Texto plano.' },
  enlace: { type: 'string', nullable: true, maxLength: BANNER_ENLACE_MAX, description: DESCRIPCION_ENLACE },
  estilo: { type: 'string', enum: Object.values(ESTILO_BANNER), description: 'Color del banner: `PRIMARIO` (color de la marca), `ACENTO` (color secundario) o `NEUTRO`.' },
  orden: { type: 'integer', minimum: 0, maximum: BANNER_ORDEN_MAX, description: 'Posición en el inicio (menor primero). Sin enviarlo al crear, va al final.' },
  activo: { type: 'boolean', description: 'Solo los activos se muestran en el inicio.' },
};

// --- Esquemas ---------------------------------------------------------------------------------

const schemas = {
  Banner: {
    type: 'object',
    description: 'Banner de la portada de inicio.',
    additionalProperties: false,
    required: ['id', 'titulo', 'texto', 'etiquetaBoton', 'enlace', 'estilo', 'orden', 'activo', 'createdAt', 'updatedAt'],
    properties: { id: uuid('Identificador del banner.'), ...camposBanner, createdAt: fechaHora('Fecha de creación (UTC).'), updatedAt: fechaHora('Fecha de última modificación (UTC).') },
  },
  BannerCrear: {
    type: 'object',
    description: 'Cuerpo de `POST /banners`. Sin claves desconocidas (400). `estilo` es `PRIMARIO` y `activo` es `true` si se omiten.',
    additionalProperties: false,
    required: ['titulo'],
    properties: {
      ...camposBanner,
      estilo: { ...camposBanner.estilo, default: ESTILO_BANNER.PRIMARIO },
      activo: { ...camposBanner.activo, default: true },
    },
  },
  BannerActualizar: {
    type: 'object',
    description: 'Cuerpo de `PATCH /banners/{id}`: al menos un campo. `""` o `null` vacían `texto`, `etiquetaBoton` y `enlace`.',
    additionalProperties: false,
    minProperties: 1,
    properties: { ...camposBanner },
  },
  ClinicaDestacadaAdmin: {
    type: 'object',
    description: 'Clínica fijada a mano en el inicio, con su posición y su estado actual (por si se suspendió después).',
    additionalProperties: false,
    required: ['orden', 'clinica', 'estado'],
    properties: {
      orden: { type: 'integer', minimum: 0, description: 'Posición en el inicio (0 es la primera).' },
      clinica: ref('ClinicaResumen'),
      estado: { type: 'string', enum: Object.values(ESTADO_CLINICA), description: 'Una clínica `SUSPENDIDA` no aparece en el inicio aunque siga en la lista.' },
    },
  },
  DestacadasEntrada: {
    type: 'object',
    description: `Cuerpo de \`PUT /destacados/clinicas\`: la lista COMPLETA y ordenada (máx. ${DESTACADAS_MAX}, sin repetidas). Vacía = volver a la selección automática.`,
    additionalProperties: false,
    required: ['clinicaIds'],
    properties: { clinicaIds: { type: 'array', maxItems: DESTACADAS_MAX, uniqueItems: true, items: { type: 'string', format: 'uuid' } } },
  },

  // --- Reseñas ---
  ResenaCrear: {
    type: 'object',
    description: 'Cuerpo de `POST /resenas`. La clínica sale de la cita y el cliente del token: un `clinicaId` o `clienteId` responde 400.',
    additionalProperties: false,
    required: ['citaId', 'calificacion'],
    properties: {
      citaId: uuid('Cita COMPLETADA del cliente que se califica.'),
      calificacion: { type: 'integer', minimum: CALIFICACION_MIN, maximum: CALIFICACION_MAX, description: 'De 1 (mala) a 5 (excelente).' },
      comentario: { type: 'string', nullable: true, maxLength: COMENTARIO_MAX, description: 'Opcional. Texto plano (sin etiquetas HTML); `""` o `null` lo quitan.' },
    },
  },
  ResenaActualizar: {
    type: 'object',
    description: 'Cuerpo de `PATCH /resenas/{id}`: al menos un campo.',
    additionalProperties: false,
    minProperties: 1,
    properties: {
      calificacion: { type: 'integer', minimum: CALIFICACION_MIN, maximum: CALIFICACION_MAX },
      comentario: { type: 'string', nullable: true, maxLength: COMENTARIO_MAX },
    },
  },
  ResenaPropia: {
    type: 'object',
    description: 'Reseña tal como la ve su autor: con la cita y la clínica.',
    additionalProperties: false,
    required: ['id', 'citaId', 'calificacion', 'comentario', 'clinica', 'createdAt', 'updatedAt'],
    properties: {
      id: uuid('Identificador de la reseña.'),
      citaId: uuid('Cita calificada.'),
      calificacion: { type: 'integer', minimum: CALIFICACION_MIN, maximum: CALIFICACION_MAX },
      comentario: { type: 'string', nullable: true },
      clinica: ref('ClinicaResumen'),
      createdAt: fechaHora('Fecha de creación (UTC).'),
      updatedAt: fechaHora('Fecha de última modificación (UTC).'),
    },
  },
  ResenaPublica: {
    type: 'object',
    description: 'Reseña en la ficha pública: el autor aparece abreviado («María Q.») y no se publica ningún identificador del cliente.',
    additionalProperties: false,
    required: ['id', 'calificacion', 'comentario', 'autor', 'createdAt', 'updatedAt'],
    properties: {
      id: uuid('Identificador de la reseña.'),
      calificacion: { type: 'integer', minimum: CALIFICACION_MIN, maximum: CALIFICACION_MAX },
      comentario: { type: 'string', nullable: true },
      autor: { type: 'string', description: 'Nombre y la inicial del primer apellido.', example: 'María Q.' },
      createdAt: fechaHora('Fecha de creación (UTC).'),
      updatedAt: fechaHora('Fecha de última modificación (UTC).'),
    },
  },
  ResumenResenas: {
    type: 'object',
    description: 'Promedio (un decimal; 0 si no hay reseñas), total y cuántas hay de cada calificación.',
    additionalProperties: false,
    required: ['promedio', 'total', 'distribucion'],
    properties: {
      promedio: { type: 'number', minimum: 0, maximum: CALIFICACION_MAX, example: 4.5 },
      total: { type: 'integer', minimum: 0 },
      distribucion: {
        type: 'object',
        description: 'Cantidad de reseñas por calificación (claves "1" a "5").',
        additionalProperties: false,
        required: ['1', '2', '3', '4', '5'],
        properties: Object.fromEntries(['1', '2', '3', '4', '5'].map((n) => [n, { type: 'integer', minimum: 0 }])),
      },
    },
  },
  ResenasClinica: {
    type: 'object',
    description: 'Reseñas de una clínica: el resumen de TODAS y la página pedida (las más recientes primero).',
    additionalProperties: false,
    required: ['resumen', 'resenas'],
    properties: { resumen: ref('ResumenResenas'), resenas: { type: 'array', items: ref('ResenaPublica') } },
  },
  ClinicaPopular: {
    type: 'object',
    description: 'Clínica del ranking de popularidad: la ficha pública más su promedio y su número de reseñas.',
    additionalProperties: false,
    required: ['clinica', 'promedio', 'total'],
    properties: { clinica: ref('ClinicaPublica'), promedio: { type: 'number', minimum: 1, maximum: CALIFICACION_MAX }, total: { type: 'integer', minimum: 1 } },
  },

  // --- Plataforma ---
  UsuarioPlataforma: {
    type: 'object',
    description: 'Cuenta de la plataforma (sin clínica): superadministrador o editor de contenido.',
    additionalProperties: false,
    required: ['id', 'nombre', 'email', 'rol', 'activo', 'createdAt'],
    properties: {
      id: uuid('Identificador de la cuenta.'),
      nombre: { type: 'string' },
      email: { type: 'string', format: 'email' },
      rol: { type: 'string', enum: [...ROLES_PLATAFORMA] },
      activo: { type: 'boolean', description: 'Una cuenta desactivada no puede iniciar sesión (401 `USUARIO_INACTIVO`).' },
      createdAt: fechaHora('Fecha de alta (UTC).'),
    },
  },
  InvitacionPendiente: {
    type: 'object',
    description: 'Invitación vigente (sin aceptar y sin vencer). Nunca incluye el token.',
    additionalProperties: false,
    required: ['id', 'nombre', 'email', 'rol', 'expiraEn', 'createdAt'],
    properties: {
      id: uuid('Identificador de la invitación.'),
      nombre: { type: 'string' },
      email: { type: 'string', format: 'email' },
      rol: { type: 'string', enum: [...ROLES_PLATAFORMA] },
      expiraEn: fechaHora('Vencimiento (7 días después de crearla).'),
      createdAt: fechaHora('Fecha de creación (UTC).'),
    },
  },
  PlataformaUsuarios: {
    type: 'object',
    description: 'Las cuentas de la plataforma y las invitaciones pendientes.',
    additionalProperties: false,
    required: ['usuarios', 'invitaciones'],
    properties: { usuarios: { type: 'array', items: ref('UsuarioPlataforma') }, invitaciones: { type: 'array', items: ref('InvitacionPendiente') } },
  },
  InvitacionCrear: {
    type: 'object',
    description: 'Cuerpo de `POST /plataforma/invitaciones`. Sin claves desconocidas (400).',
    additionalProperties: false,
    required: ['nombre', 'email', 'rol'],
    properties: {
      nombre: { type: 'string', minLength: INVITACION_NOMBRE_MIN, maxLength: NOMBRE_MAX, description: 'Nombre de la persona invitada. Texto plano.' },
      email: { type: 'string', format: 'email', maxLength: EMAIL_MAX, description: 'Correo (se guarda en minúsculas).' },
      rol: { type: 'string', enum: [...ROLES_PLATAFORMA] },
    },
  },
  InvitacionCreada: {
    type: 'object',
    description: 'La invitación y su **token en claro, que solo se muestra esta vez** (del token solo se guarda su hash). El enlace para la persona invitada es `/invitacion/{token}`.',
    additionalProperties: false,
    required: ['invitacion', 'token'],
    properties: { invitacion: ref('InvitacionPendiente'), token: { type: 'string', description: 'Token de la invitación (43 caracteres base64url).' } },
  },
  EstadoCuentaEntrada: {
    type: 'object',
    description: 'Cuerpo de `PATCH /plataforma/usuarios/{id}/estado`.',
    additionalProperties: false,
    required: ['activo'],
    properties: { activo: { type: 'boolean' } },
  },
  InvitacionConsulta: {
    type: 'object',
    description: 'Lo justo para saludar a la persona invitada (sin identificadores).',
    additionalProperties: false,
    required: ['nombre', 'email', 'rol', 'expiraEn'],
    properties: {
      nombre: { type: 'string' },
      email: { type: 'string', format: 'email' },
      rol: { type: 'string', enum: [...ROLES_PLATAFORMA] },
      expiraEn: fechaHora('Vencimiento de la invitación.'),
    },
  },
  InvitacionAceptar: {
    type: 'object',
    description: 'Cuerpo de `POST /public/invitaciones/{token}/aceptar`: la contraseña elegida (8 a 72 caracteres).',
    additionalProperties: false,
    required: ['password'],
    properties: { password: { type: 'string', minLength: 8, maxLength: 72, format: 'password' } },
  },
  CuentaCreada: {
    type: 'object',
    description: 'Cuenta creada al aceptar la invitación (se entra después con `POST /auth/login`).',
    additionalProperties: false,
    required: ['usuario'],
    properties: { usuario: ref('Usuario') },
  },
};

const parameters = {
  BannerId: parametroRuta('id', 'Identificador (UUID) del banner.'),
  ResenaId: parametroRuta('id', 'Identificador (UUID) de la reseña. Una de otro cliente responde 404.'),
  InvitacionId: parametroRuta('id', 'Identificador (UUID) de la invitación pendiente.'),
  CuentaId: parametroRuta('id', 'Identificador (UUID) de la cuenta de la plataforma.'),
  TokenInvitacion: parametroRuta('token', 'Token de la invitación (43 caracteres base64url, el último tramo del enlace).', { type: 'string', pattern: '^[A-Za-z0-9_-]{20,64}$' }),
  DestacadasLimiteQuery: parametroQuery('limite', `Cuántas clínicas devolver (1 a ${DESTACADAS_MAX}; 6 por defecto).`, { type: 'integer', minimum: 1, maximum: DESTACADAS_MAX }),
  PopularesLimiteQuery: parametroQuery('limite', `Cuántas clínicas devolver (1 a ${POPULARES_MAX}; 6 por defecto).`, { type: 'integer', minimum: 1, maximum: POPULARES_MAX }),
};

module.exports = { schemas, parameters };
