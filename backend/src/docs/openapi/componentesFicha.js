'use strict';

/**
 * components del spec OpenAPI para la ficha informativa de la clínica. Los límites replican
 * src/modules/fichaInformativa/ficha.schema.js (tests/unit/openapi.test.js comprueba la paridad campo a campo).
 */

const { DESCRIPCION_MAX, URL_MAX, HORARIO_MAX } = require('../../modules/fichaInformativa/ficha.schema');

const texto = (max, description, example) => ({ type: 'string', nullable: true, minLength: 1, maxLength: max, description, example });
const enlace = (description, example) => ({
  type: 'string',
  nullable: true,
  maxLength: URL_MAX,
  pattern: '^https?://',
  description: `${description} Solo \`http://\` o \`https://\`.`,
  example,
});

const propiedades = {
  descripcion: texto(DESCRIPCION_MAX, 'Presentación breve de la clínica. Texto plano (sin etiquetas HTML).', 'Clínica familiar con más de 10 años cuidando a perros, gatos y mascotas exóticas.'),
  sitioWeb: enlace('Sitio web de la clínica.', 'https://patitasfelices.example.pe'),
  facebook: enlace('Página de Facebook.', 'https://facebook.com/patitasfelices'),
  instagram: enlace('Perfil de Instagram.', 'https://instagram.com/patitasfelices'),
  horarioTexto: texto(HORARIO_MAX, 'Horario general escrito a mano (texto libre, no el de los veterinarios).', 'Lunes a sábado de 9:00 a 19:00'),
};
const CAMPOS = Object.keys(propiedades);

const schemas = {
  FichaInformativa: {
    type: 'object',
    description:
      'Ficha informativa de una clínica: cinco datos de presentación que edita el SUPER_ADMIN. Siempre trae los cinco campos ' +
      '(`null` si no se llenó o la clínica aún no tiene ficha).',
    additionalProperties: false,
    required: CAMPOS,
    properties: propiedades,
  },
  FichaInformativaEntrada: {
    type: 'object',
    description:
      'Cuerpo de `PUT /clinicas/{id}/ficha-informativa`. **Reemplaza la ficha completa**: lo que no se envía (o se envía vacío o ' +
      '`null`) queda en `null`. Sin claves desconocidas (400).',
    additionalProperties: false,
    properties: propiedades,
  },
};

module.exports = { schemas, parameters: {} };
