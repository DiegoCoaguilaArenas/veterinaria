'use strict';

/**
 * Validador de CONTRATO: comprueba que una respuesta REAL de la API (supertest) cumple lo que el spec
 * OpenAPI documenta para esa operación. Es la mitad "dinámica" de las pruebas de la documentación:
 * la paridad con rutas y con Zod se prueba en otros archivos; aquí se prueba que lo documentado
 * (status, forma del cuerpo y `error.code`) es lo que el código realmente devuelve.
 *
 *   const { validarRespuesta, validarContraComponente } = crearValidador(spec);
 *   validarRespuesta('GET', '/servicios/{id}', res);          // lanza ErrorContrato si no cumple
 *   validarContraComponente('ErrorValidacion', res.body);     // cuerpo contra un schema de components
 *
 * `rutaSpec` es la ruta TAL COMO figura en `spec.paths` (relativa a servers[0], con `{id}`), no la
 * URL pedida.
 *
 * `validarRespuesta` exige, por este orden:
 *   (a) que `res.status` esté documentado para esa operación (`$ref` de `responses` resueltos con
 *       `resolverRef`; no se admite `default` ni `2XX`: cada status debe figurar explícitamente);
 *   (b) que el cuerpo sea coherente con el spec: si el spec declara `content` JSON, la respuesta
 *       debe traer un cuerpo JSON que valide contra su schema; si no lo declara (204, p. ej.), la
 *       respuesta NO debe traer cuerpo, y un 204 nunca puede declarar `content`. Si declara `image/*` (el logo),
 *       no hay esquema JSON que validar: se exige que el `Content-Type` sea uno de los documentados, que el
 *       cuerpo sea un binario no vacío y que estén las cabeceras que el spec declara (con su `enum`, si lo tienen);
 *   (c) si status >= 400, que `res.body.error.code` sea una clave de `examples` de esa respuesta
 *       (la clave de cada ejemplo ES el código; ver `respuestaError` en src/docs/openapi/errores.js).
 *
 * `validarPeticionMultipart(metodo, rutaSpec, partes)` hace lo propio con una PETICIÓN `multipart/form-data`
 * (`partes`: { campo: Buffer | string }): la operación debe documentar ese cuerpo, los campos enviados deben existir
 * en su schema, los obligatorios deben estar y los de `format: binary` deben ser un archivo (Buffer).
 *
 * Cada fallo lanza un `ErrorContrato` cuyo mensaje dice método, ruta, status y los errores de Ajv
 * resumidos, para que la causa se lea directamente en la salida de Jest.
 */

const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const { resolverRef } = require('../../src/docs/openapi/utils');

const TIPO_JSON = 'application/json';
const MAX_ERRORES_AJV = 8;
const MAX_CUERPO = 500;

/** Error de contrato (la respuesta real no cumple el spec, o el spec es incoherente). */
class ErrorContrato extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = 'ErrorContrato';
  }
}

/** Errores de Ajv en líneas legibles: "  - /data/0/precio: must be number". Sin duplicados y acotado. */
function resumirErroresAjv(errores = []) {
  const lineas = [];
  for (const e of errores) {
    let extra = '';
    if (e.params && e.params.additionalProperty !== undefined) extra = ` [campo no permitido: ${e.params.additionalProperty}]`;
    else if (Array.isArray(e.params && e.params.allowedValues)) extra = ` [permitidos: ${e.params.allowedValues.join(', ')}]`;
    const linea = `  - ${e.instancePath || '(raíz del cuerpo)'}: ${e.message}${extra}`;
    if (!lineas.includes(linea)) lineas.push(linea);
  }
  const mostradas = lineas.slice(0, MAX_ERRORES_AJV);
  if (lineas.length > MAX_ERRORES_AJV) mostradas.push(`  ... y ${lineas.length - MAX_ERRORES_AJV} errores más`);
  return mostradas.join('\n');
}

/** Cuerpo de la respuesta como texto corto para los mensajes de error. */
function cuerpoCorto(res) {
  let texto;
  try {
    texto = typeof res.text === 'string' && res.text.length > 0 ? res.text : JSON.stringify(res.body);
  } catch {
    texto = String(res.body);
  }
  if (texto === undefined) texto = '(sin cuerpo)';
  return texto.length > MAX_CUERPO ? `${texto.slice(0, MAX_CUERPO)}...` : texto;
}

/** ¿La respuesta trae cuerpo? (supertest deja `text` vacío y `body` en `{}` cuando no hay.) */
function tieneCuerpo(res) {
  if (typeof res.text === 'string' && res.text.length > 0) return true;
  const { body } = res;
  if (body === undefined || body === null) return false;
  if (Array.isArray(body)) return body.length > 0;
  if (typeof body === 'object') return Object.keys(body).length > 0;
  return true;
}

/**
 * Crea el validador de contrato de un documento OpenAPI.
 *
 * @param {object} spec  Documento OpenAPI (p. ej. `crearEspecificacion()`).
 * @returns {{
 *   validarRespuesta: (metodo: string, rutaSpec: string, res: object) => true,
 *   validarContraComponente: (nombre: string, cuerpo: *) => true,
 * }}
 */
function crearValidador(spec) {
  const ajv = new Ajv({ strict: false, allErrors: true, multipleOfPrecision: 9 });
  addFormats(ajv);
  ajv.addFormat('password', true); // formato solo informativo de OpenAPI
  ajv.addSchema({ $id: 'openapi', components: spec.components });

  // Validadores ya compilados (compilar es lo caro): clave -> función de Ajv.
  const cache = new Map();

  /** Compila (o recupera) el schema. Las referencias locales se reescriben para apuntar al documento 'openapi'. */
  function compilar(clave, schema) {
    if (!cache.has(clave)) {
      const reescrito = JSON.parse(JSON.stringify(schema).replace(/"#\/components\//g, '"openapi#/components/'));
      cache.set(clave, ajv.compile(reescrito));
    }
    return cache.get(clave);
  }

  /** Resuelve la operación documentada o lanza si la ruta/método no existen en el spec. */
  function buscarOperacion(metodo, rutaSpec) {
    const m = String(metodo).toLowerCase();
    const item = spec.paths && spec.paths[rutaSpec];
    if (!item) {
      throw new ErrorContrato(
        `${String(metodo).toUpperCase()} ${rutaSpec}: la ruta no existe en el spec. Rutas documentadas: ${Object.keys(spec.paths).join(', ')}`
      );
    }
    if (!item[m] || typeof item[m] !== 'object') {
      throw new ErrorContrato(
        `${String(metodo).toUpperCase()} ${rutaSpec}: el método no está documentado. Métodos documentados en esa ruta: ${
          Object.keys(item).filter((k) => typeof item[k] === 'object' && item[k] && item[k].responses).map((k) => k.toUpperCase()).join(', ')
        }`
      );
    }
    return item[m];
  }

  /** Respuesta binaria (`image/*`): estado ya comprobado; valida Content-Type, cuerpo y cabeceras declaradas. */
  function validarBinario(etiqueta, status, documentada, tiposImagen, res) {
    const recibido = String((res.headers && res.headers['content-type']) || '');
    const tipo = recibido.split(';')[0].trim().toLowerCase();
    if (!tiposImagen.includes(tipo)) {
      throw new ErrorContrato(
        `${etiqueta} -> HTTP ${status}: el spec documenta ${tiposImagen.join(', ')} pero la respuesta es "${recibido || '(sin Content-Type)'}".`
      );
    }
    if (!Buffer.isBuffer(res.body) || res.body.length === 0) {
      throw new ErrorContrato(`${etiqueta} -> HTTP ${status}: el spec documenta un cuerpo binario (${tipo}) pero la respuesta no trae bytes.`);
    }
    for (const [nombre, definicion] of Object.entries(documentada.headers || {})) {
      const valor = res.headers[nombre.toLowerCase()];
      if (valor === undefined) {
        throw new ErrorContrato(`${etiqueta} -> HTTP ${status}: falta la cabecera "${nombre}" que documenta el spec.`);
      }
      const permitidos = definicion.schema && definicion.schema.enum;
      if (permitidos && !permitidos.includes(valor)) {
        throw new ErrorContrato(
          `${etiqueta} -> HTTP ${status}: la cabecera "${nombre}" vale "${valor}" y el spec solo admite: ${permitidos.join(', ')}.`
        );
      }
    }
    return true;
  }

  function validarRespuesta(metodo, rutaSpec, res) {
    const etiqueta = `${String(metodo).toUpperCase()} ${rutaSpec}`;
    const status = res.status;
    const operacion = buscarOperacion(metodo, rutaSpec);

    // (a) el status está documentado
    const documentados = Object.keys(operacion.responses || {});
    if (!documentados.includes(String(status))) {
      throw new ErrorContrato(
        `${etiqueta} -> HTTP ${status}: ese status NO está documentado en el spec. Status documentados: ${documentados.join(', ')}.\n` +
          `Cuerpo recibido: ${cuerpoCorto(res)}`
      );
    }
    const documentada = resolverRef(spec, operacion.responses[String(status)]);
    const contenidoJson = documentada.content && documentada.content[TIPO_JSON];

    // (b') respuesta binaria: el spec declara image/* (no hay esquema JSON que validar)
    const tiposImagen = Object.keys(documentada.content || {}).filter((t) => t.startsWith('image/'));
    if (tiposImagen.length > 0 && status < 400) return validarBinario(etiqueta, status, documentada, tiposImagen, res);

    // (b) cuerpo coherente con el spec
    if (status === 204 && documentada.content) {
      throw new ErrorContrato(`${etiqueta} -> HTTP 204: el spec declara "content" para un 204, pero un 204 no puede tener cuerpo.`);
    }
    if (!contenidoJson) {
      if (documentada.content) {
        throw new ErrorContrato(
          `${etiqueta} -> HTTP ${status}: el spec declara un cuerpo (${Object.keys(documentada.content).join(', ')}) que este validador no soporta (solo ${TIPO_JSON}).`
        );
      }
      if (tieneCuerpo(res)) {
        throw new ErrorContrato(
          `${etiqueta} -> HTTP ${status}: el spec no declara cuerpo para este status, pero la respuesta trae uno: ${cuerpoCorto(res)}`
        );
      }
      return true; // p. ej. 204 sin cuerpo: cumple
    }

    if (!tieneCuerpo(res)) {
      throw new ErrorContrato(`${etiqueta} -> HTTP ${status}: el spec documenta un cuerpo JSON pero la respuesta no trae cuerpo.`);
    }
    const tipo = res.headers && res.headers['content-type'];
    if (tipo !== undefined && !/json/i.test(tipo)) {
      throw new ErrorContrato(`${etiqueta} -> HTTP ${status}: el spec documenta ${TIPO_JSON} pero la respuesta es "${tipo}".`);
    }

    const validar = compilar(`${String(metodo).toUpperCase()} ${rutaSpec} ${status}`, contenidoJson.schema);
    if (!validar(res.body)) {
      throw new ErrorContrato(
        `${etiqueta} -> HTTP ${status}: el cuerpo NO cumple el schema documentado (${validar.errors.length} errores):\n` +
          `${resumirErroresAjv(validar.errors)}\n` +
          `Cuerpo recibido: ${cuerpoCorto(res)}`
      );
    }

    // (c) error.code documentado para ese status
    if (status >= 400) {
      const codigos = Object.keys(contenidoJson.examples || {});
      const code = res.body && res.body.error && res.body.error.code;
      if (!codigos.includes(code)) {
        throw new ErrorContrato(
          `${etiqueta} -> HTTP ${status}: error.code "${code}" NO está documentado para esta respuesta. ` +
            `Códigos documentados: ${codigos.join(', ') || '(ninguno)'}.\nCuerpo recibido: ${cuerpoCorto(res)}`
        );
      }
    }
    return true;
  }

  function validarContraComponente(nombre, cuerpo) {
    const esquemas = (spec.components && spec.components.schemas) || {};
    if (!esquemas[nombre]) {
      throw new ErrorContrato(`El componente "${nombre}" no existe en components.schemas. Disponibles: ${Object.keys(esquemas).join(', ')}`);
    }
    const validar = compilar(`#${nombre}`, { $ref: `#/components/schemas/${nombre}` });
    if (!validar(cuerpo)) {
      let texto;
      try {
        texto = JSON.stringify(cuerpo);
      } catch {
        texto = String(cuerpo);
      }
      throw new ErrorContrato(
        `El cuerpo NO cumple el componente "${nombre}" (${validar.errors.length} errores):\n` +
          `${resumirErroresAjv(validar.errors)}\n` +
          `Cuerpo recibido: ${texto && texto.length > MAX_CUERPO ? `${texto.slice(0, MAX_CUERPO)}...` : texto}`
      );
    }
    return true;
  }

  /**
   * Valida una PETICIÓN multipart/form-data contra el requestBody documentado.
   * @param {Record<string, Buffer | string>} partes  Campo -> archivo (Buffer) o texto.
   */
  function validarPeticionMultipart(metodo, rutaSpec, partes) {
    const etiqueta = `${String(metodo).toUpperCase()} ${rutaSpec}`;
    const operacion = buscarOperacion(metodo, rutaSpec);
    const contenido = operacion.requestBody && operacion.requestBody.content && operacion.requestBody.content['multipart/form-data'];
    if (!contenido) throw new ErrorContrato(`${etiqueta}: el spec no documenta un cuerpo multipart/form-data para esta operación.`);

    const esquema = resolverRef(spec, contenido.schema);
    const propiedades = esquema.properties || {};
    for (const [campo, valor] of Object.entries(partes)) {
      const definicion = propiedades[campo];
      if (!definicion) {
        throw new ErrorContrato(`${etiqueta}: el campo "${campo}" no está documentado (campos del spec: ${Object.keys(propiedades).join(', ')}).`);
      }
      const esArchivo = definicion.type === 'string' && definicion.format === 'binary';
      if (esArchivo && !Buffer.isBuffer(valor)) throw new ErrorContrato(`${etiqueta}: el campo "${campo}" debe ser un archivo (format: binary).`);
      if (!esArchivo && typeof valor !== 'string') throw new ErrorContrato(`${etiqueta}: el campo "${campo}" debe ser texto.`);
    }
    for (const campo of esquema.required || []) {
      if (!(campo in partes)) throw new ErrorContrato(`${etiqueta}: falta el campo obligatorio "${campo}".`);
    }
    return true;
  }

  return { validarRespuesta, validarContraComponente, validarPeticionMultipart };
}

module.exports = { crearValidador, ErrorContrato, resumirErroresAjv };
