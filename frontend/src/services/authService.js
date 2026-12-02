import api, { unwrap } from './api';

/*
 * Endpoints de autenticación. Devuelven el `data` del envelope.
 * Errores relevantes: 401 CREDENCIALES_INVALIDAS, 403 USUARIO_INACTIVO / CLINICA_SUSPENDIDA (login),
 * 409 EMAIL_DUPLICADO y 400 VALIDATION_ERROR (registro).
 */

/** POST /auth/login -> { token, usuario }. */
export const login = ({ email, password }) => api.post('/auth/login', { email, password }).then(unwrap);

/**
 * POST /auth/register (solo crea clientes) -> { token, usuario }.
 * payload: { nombre, email, password, telefono? } (el teléfono vacío no se envía).
 */
export const registrar = ({ nombre, email, password, telefono }) => {
  const cuerpo = { nombre, email, password };
  if (telefono && String(telefono).trim() !== '') cuerpo.telefono = telefono;
  return api.post('/auth/register', cuerpo).then(unwrap);
};

/** GET /auth/me -> usuario { id, nombre, email, telefono, rol, clinicaId, activo, clinica }. */
export const obtenerPerfil = (config = {}) => api.get('/auth/me', config).then(unwrap);

/**
 * PATCH /auth/password (cualquier rol autenticado) -> usuario.
 * Errores: 400 VALIDATION_ERROR con details `passwordActual` (no es correcta) o `passwordNueva`
 * (8-72 caracteres o igual a la actual). Un 400 (no 401) para no cerrar la sesión.
 */
export const cambiarPassword = ({ passwordActual, passwordNueva }) =>
  api.patch('/auth/password', { passwordActual, passwordNueva }).then(unwrap);
