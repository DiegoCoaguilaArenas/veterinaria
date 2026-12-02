'use strict';

/**
 * Helpers para construir el spec OpenAPI sin repetir estructura. Todo es código puro: devuelve
 * objetos planos (sin undefined) listos para serializarse a JSON.
 */

const { ROLES } = require('../../constants/roles');

const TIPO_JSON = 'application/json';

/** Referencia a un esquema de components.schemas. */
const ref = (nombre) => ({ $ref: `#/components/schemas/${nombre}` });

/** Referencia a un parámetro reutilizable de components.parameters. */
const refParametro = (nombre) => ({ $ref: `#/components/parameters/${nombre}` });

/** Referencia a una respuesta reutilizable de components.responses. */
const refRespuesta = (nombre) => ({ $ref: `#/components/responses/${nombre}` });

/**
 * Esquema del cuerpo de una respuesta de éxito: { success:true, data, message, meta? }.
 * Extiende RespuestaExito (sobre) concretando el tipo de `data` (y de `meta` si se indica).
 *
 * @param {object} schemaData  Esquema de `data` (inline o $ref).
 * @param {{ meta?: object }} [opciones]  `meta`: esquema del campo `meta` (p. ej. ref('MetaCitas')).
 */
function exito(schemaData, { meta } = {}) {
  const propiedades = { data: schemaData };
  const requeridos = ['data'];
  if (meta) {
    propiedades.meta = meta;
    requeridos.push('meta');
  }
  return {
    allOf: [ref('RespuestaExito'), { type: 'object', required: requeridos, properties: propiedades }],
  };
}

/**
 * Respuesta de éxito completa (Response Object) con un ejemplo del sobre {success, data, message}.
 *
 * @param {string} descripcion
 * @param {object} schemaData  Esquema de `data`.
 * @param {{ data: *, message: string, meta?: * }} ejemplo  Contenido del ejemplo.
 * @param {{ meta?: object, summary?: string }} [opciones]
 */
function respuestaExito(descripcion, schemaData, ejemplo, { meta, summary = 'Respuesta exitosa' } = {}) {
  const value = { success: true, data: ejemplo.data, message: ejemplo.message };
  if (ejemplo.meta !== undefined) value.meta = ejemplo.meta;
  return {
    description: descripcion,
    content: { [TIPO_JSON]: { schema: exito(schemaData, { meta }), examples: { exito: { summary, value } } } },
  };
}

/**
 * requestBody JSON.
 *
 * @param {object} schema    Esquema del cuerpo (normalmente ref('...')).
 * @param {Record<string, {summary: string, value: *}>} examples  Ejemplos con nombre.
 * @param {{ descripcion?: string }} [opciones]
 */
function cuerpoJson(schema, examples, { descripcion } = {}) {
  const cuerpo = { required: true, content: { [TIPO_JSON]: { schema, examples } } };
  if (descripcion) cuerpo.description = descripcion;
  return cuerpo;
}

/**
 * Texto "**Roles:** ..." con el que empieza la descripción de toda operación protegida.
 * Si se admiten los cuatro roles se indica "cualquier usuario autenticado".
 *
 * @param {string[]} roles  Roles de ROLES que pueden usar la operación.
 */
function descripcionRoles(roles) {
  const todos = Object.values(ROLES);
  const lista = roles.map((r) => `\`${r}\``).join(', ');
  if (todos.every((r) => roles.includes(r))) {
    return `**Roles:** cualquier usuario autenticado (${lista}).`;
  }
  return `**Roles:** ${lista}.`;
}

/**
 * Descripción de una operación protegida: línea de roles + texto libre (markdown).
 *
 * @param {string[]} roles
 * @param {string} texto
 */
function descripcionProtegida(roles, texto) {
  return `${descripcionRoles(roles)}\n\n${texto}`;
}

/**
 * Resuelve un objeto que puede ser un `$ref` local (`#/components/...`) contra el spec.
 * Útil en tests y validadores: las respuestas comunes (401, 413, 500, 503) y los parámetros se
 * reutilizan por referencia.
 *
 * @param {object} spec
 * @param {object} objeto
 */
function resolverRef(spec, objeto) {
  let actual = objeto;
  const vistos = new Set();
  while (actual && typeof actual.$ref === 'string') {
    if (vistos.has(actual.$ref)) throw new Error(`Referencia circular: ${actual.$ref}`);
    vistos.add(actual.$ref);
    const ruta = actual.$ref.replace(/^#\//, '').split('/').map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
    actual = ruta.reduce((nodo, clave) => (nodo === undefined ? undefined : nodo[clave]), spec);
    if (actual === undefined) throw new Error(`Referencia sin resolver: ${[...vistos].pop()}`);
  }
  return actual;
}

module.exports = {
  TIPO_JSON,
  ref,
  refParametro,
  refRespuesta,
  exito,
  respuestaExito,
  cuerpoJson,
  descripcionRoles,
  descripcionProtegida,
  resolverRef,
};
