'use strict';

const { z } = require('zod');

// ---------------------------------------------------------------------------
// Mensajes de validación de Zod en español (mapa de errores global).
// Un mensaje definido en el propio esquema (p. ej. .min(2, 'texto')) tiene prioridad.
// ---------------------------------------------------------------------------
const TIPOS = { string: 'texto', number: 'número', boolean: 'booleano', object: 'objeto', array: 'lista' };

const mapaErroresEs = (issue, ctx) => {
  switch (issue.code) {
    case z.ZodIssueCode.invalid_type:
      if (issue.received === 'undefined') return { message: 'Este campo es obligatorio' };
      return { message: `Tipo de dato inválido (se esperaba ${TIPOS[issue.expected] || issue.expected})` };

    case z.ZodIssueCode.too_small:
      if (issue.type === 'string') {
        return { message: issue.minimum === 1 ? 'No puede estar vacío' : `Debe tener al menos ${issue.minimum} caracteres` };
      }
      if (issue.type === 'number') {
        return { message: `Debe ser mayor ${issue.inclusive ? 'o igual ' : ''}a ${issue.minimum}` };
      }
      if (issue.type === 'array') return { message: `Debe contener al menos ${issue.minimum} elemento(s)` };
      break;

    case z.ZodIssueCode.too_big:
      if (issue.type === 'string') return { message: `Debe tener como máximo ${issue.maximum} caracteres` };
      if (issue.type === 'number') {
        return { message: `Debe ser menor ${issue.inclusive ? 'o igual ' : ''}a ${issue.maximum}` };
      }
      if (issue.type === 'array') return { message: `Debe contener como máximo ${issue.maximum} elemento(s)` };
      break;

    case z.ZodIssueCode.invalid_string:
      if (issue.validation === 'email') return { message: 'Correo electrónico inválido' };
      if (issue.validation === 'uuid') return { message: 'Debe ser un identificador UUID válido' };
      if (issue.validation === 'url') return { message: 'Debe ser una URL válida' };
      if (issue.validation === 'datetime') {
        return { message: 'Debe ser una fecha y hora ISO 8601 con zona horaria (ej. 2026-11-20T10:00:00-05:00)' };
      }
      if (issue.validation === 'regex') return { message: 'Formato inválido' };
      break;

    case z.ZodIssueCode.invalid_enum_value:
      return { message: `Valor no permitido. Opciones válidas: ${issue.options.join(', ')}` };

    case z.ZodIssueCode.unrecognized_keys:
      return { message: `Campos no permitidos: ${issue.keys.join(', ')}` };

    case z.ZodIssueCode.not_multiple_of:
      return { message: `Debe ser múltiplo de ${issue.multipleOf}` };

    case z.ZodIssueCode.invalid_union:
      return { message: 'Valor inválido' };

    default:
      break;
  }
  return { message: ctx.defaultError };
};

z.setErrorMap(mapaErroresEs);

/**
 * validate({ params, query, body }) -> valida cada parte con su esquema Zod y deja los datos
 * ya parseados (con defaults, trim, coerciones) en req.validated.{params,query,body}.
 * Reúne los errores de todas las partes y los lanza como un único ZodError (el errorHandler
 * lo convierte en 400 VALIDATION_ERROR).
 */
function validate(esquemas = {}) {
  return (req, _res, next) => {
    const validated = {};
    const issues = [];

    for (const parte of ['params', 'query', 'body']) {
      if (!esquemas[parte]) continue;
      const resultado = esquemas[parte].safeParse(req[parte] === undefined ? {} : req[parte]);
      if (resultado.success) validated[parte] = resultado.data;
      else issues.push(...resultado.error.issues);
    }

    if (issues.length > 0) return next(new z.ZodError(issues));
    req.validated = validated;
    return next();
  };
}

module.exports = validate;
