'use strict';

/**
 * components del spec OpenAPI para las recomendaciones por especie: schemas y parámetros.
 * Los enums se IMPORTAN de src/constants/*.js y los límites replican src/modules/recomendaciones/recomendacion.schema.js
 * (tests/unit/openapi.test.js comprueba la paridad campo a campo).
 */

const { CLAVES_ESPECIE } = require('../../constants/especies');
const {
  CATEGORIA_RECOMENDACION,
  TITULO_MIN,
  TITULO_MAX,
  CONTENIDO_MIN,
  CONTENIDO_MAX,
} = require('../../constants/recomendaciones');

const uuid = (description) => ({ type: 'string', format: 'uuid', description });
const fechaHora = (description) => ({ type: 'string', format: 'date-time', description });

const CATEGORIAS = Object.values(CATEGORIA_RECOMENDACION);

const especie = (description) => ({ type: 'string', enum: [...CLAVES_ESPECIE], description });
const categoria = (description) => ({ type: 'string', enum: CATEGORIAS, description });
const titulo = { type: 'string', minLength: TITULO_MIN, maxLength: TITULO_MAX, description: 'Título corto. Texto plano (sin etiquetas HTML).' };
const contenido = {
  type: 'string',
  minLength: CONTENIDO_MIN,
  maxLength: CONTENIDO_MAX,
  description: 'Texto de la recomendación. Texto plano (sin etiquetas HTML).',
};

const schemas = {
  CategoriaRecomendacion: {
    type: 'string',
    enum: CATEGORIAS,
    description: 'Tema de la recomendación: limpieza, cuidado, alimentación general o comportamiento.',
  },

  Recomendacion: {
    type: 'object',
    description: 'Recomendación tal como la ve el PERSONAL de su clínica (con autor y permisos).',
    additionalProperties: false,
    required: [
      'id',
      'especie',
      'especieNombre',
      'categoria',
      'categoriaNombre',
      'titulo',
      'contenido',
      'activa',
      'autor',
      'esMia',
      'puedeModificar',
      'createdAt',
      'updatedAt',
    ],
    properties: {
      id: uuid('Identificador de la recomendación.'),
      especie: especie('Clave de la especie (catálogo de especies de la plataforma).'),
      especieNombre: { type: 'string', example: 'Perro', description: 'Nombre legible de la especie.' },
      categoria: categoria('Tema de la recomendación.'),
      categoriaNombre: { type: 'string', example: 'Cuidado', description: 'Nombre legible de la categoría.' },
      titulo,
      contenido,
      activa: { type: 'boolean', description: 'Solo las activas se muestran en la ficha pública de la clínica.' },
      autor: {
        type: 'object',
        nullable: true,
        additionalProperties: false,
        required: ['id', 'nombre'],
        description: 'Quién la escribió (visible solo para el personal; nunca en la ficha pública).',
        properties: { id: uuid('Usuario autor.'), nombre: { type: 'string', example: 'Dra. Lucía Fernández' } },
      },
      esMia: { type: 'boolean', description: 'La escribió el usuario que consulta.' },
      puedeModificar: {
        type: 'boolean',
        description: '`true` si el usuario puede editarla o borrarla: su autor, o el ADMIN_CLINICA (cualquiera de su clínica).',
      },
      createdAt: fechaHora('Fecha de creación (UTC).'),
      updatedAt: fechaHora('Fecha de la última modificación (UTC).'),
    },
  },

  RecomendacionPublica: {
    type: 'object',
    description: 'Recomendación activa de una clínica tal como la ve cualquier visitante: sin autor, sin estado y sin la clínica.',
    additionalProperties: false,
    required: ['id', 'especie', 'especieNombre', 'categoria', 'categoriaNombre', 'titulo', 'contenido', 'updatedAt'],
    properties: {
      id: uuid('Identificador de la recomendación.'),
      especie: especie('Clave de la especie.'),
      especieNombre: { type: 'string', example: 'Perro' },
      categoria: categoria('Tema de la recomendación.'),
      categoriaNombre: { type: 'string', example: 'Cuidado' },
      titulo,
      contenido,
      updatedAt: fechaHora('Fecha de la última modificación (UTC).'),
    },
  },

  RecomendacionCrear: {
    type: 'object',
    description:
      'Datos para crear una recomendación. No admite campos adicionales: `clinicaId` y `autorId` salen SIEMPRE del token y, ' +
      'si se envían, se rechazan con 400.',
    additionalProperties: false,
    required: ['especie', 'categoria', 'titulo', 'contenido'],
    properties: {
      especie: especie('Clave de la especie (PERRO, GATO, CONEJO, AVE u OTRO).'),
      categoria: categoria('Tema de la recomendación.'),
      titulo,
      contenido,
      activa: { type: 'boolean', default: true, description: '`true` si se omite. Las inactivas no se muestran en la ficha pública.' },
    },
  },

  RecomendacionActualizar: {
    type: 'object',
    description: 'Cambio parcial: solo se modifican los campos enviados (al menos uno).',
    additionalProperties: false,
    properties: {
      especie: especie('Nueva especie.'),
      categoria: categoria('Nueva categoría.'),
      titulo,
      contenido,
      activa: { type: 'boolean', description: '`false` la oculta de la ficha pública sin borrarla.' },
    },
  },
};

const parameters = {
  RecomendacionId: {
    name: 'id',
    in: 'path',
    required: true,
    description: 'Identificador (UUID) de la recomendación. Una de otra clínica responde 404.',
    schema: { type: 'string', format: 'uuid' },
  },
  RecomendacionEspecieQuery: {
    name: 'especie',
    in: 'query',
    required: false,
    description: 'Filtra por especie (clave del catálogo de especies).',
    schema: { type: 'string', enum: [...CLAVES_ESPECIE] },
  },
  RecomendacionCategoriaQuery: {
    name: 'categoria',
    in: 'query',
    required: false,
    description: 'Filtra por categoría.',
    schema: { type: 'string', enum: CATEGORIAS },
  },
  RecomendacionActivaQuery: {
    name: 'activa',
    in: 'query',
    required: false,
    description: '`true`: solo las activas; `false`: solo las ocultas. Sin el parámetro, todas.',
    schema: { type: 'string', enum: ['true', 'false'] },
  },
  RecomendacionMiasQuery: {
    name: 'mias',
    in: 'query',
    required: false,
    description: '`true`: solo las que escribió el usuario que consulta. Sin el parámetro (o `false`), todas las de la clínica.',
    schema: { type: 'string', enum: ['true', 'false'] },
  },
};

// Consejos generales de la plataforma: la vista pública de una recomendación más la clínica que la publicó.
schemas.RecomendacionGeneral = {
  type: 'object',
  description: 'Consejo activo de una clínica activa en el listado general: sin autor ni estado, con la clínica que lo publicó.',
  additionalProperties: false,
  required: [...schemas.RecomendacionPublica.required, 'clinica'],
  properties: { ...schemas.RecomendacionPublica.properties, clinica: { $ref: '#/components/schemas/ClinicaResumen' } },
};

module.exports = { schemas, parameters };
