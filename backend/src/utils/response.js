'use strict';

// Helpers de respuesta con el formato del plan:
//   éxito: { success:true, data, message, meta? }
//   error: { success:false, message, error:{ code, details? } }
//   204: sin cuerpo

function ok(res, data = null, message = 'OK', meta) {
  const body = { success: true, data, message };
  if (meta !== undefined) body.meta = meta;
  return res.status(200).json(body);
}

function created(res, data = null, message = 'Creado', meta) {
  const body = { success: true, data, message };
  if (meta !== undefined) body.meta = meta;
  return res.status(201).json(body);
}

function noContent(res) {
  return res.status(204).end();
}

function fail(res, status, code, message, details) {
  const error = { code };
  if (details !== undefined) error.details = details;
  return res.status(status).json({ success: false, message, error });
}

module.exports = { ok, created, noContent, fail };
