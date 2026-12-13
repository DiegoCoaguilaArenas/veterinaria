import api, { unwrap } from './api';

/*
 * Cuentas de la plataforma (SUPER_ADMIN y EDITOR_CONTENIDO) e invitaciones. Contrato real: backend/src/docs/openapi/rutas/plataforma.js.
 * Solo el SUPER_ADMIN las gestiona; las cuentas nuevas nacen de una invitación (token de un solo uso, 7 días).
 *
 * UsuarioPlataforma: { id, nombre, email, rol: 'SUPER_ADMIN'|'EDITOR_CONTENIDO', activo, createdAt }
 * InvitacionPendiente: { id, nombre, email, rol, expiraEn, createdAt } (nunca incluye el token)
 */

/** SUPER_ADMIN: -> { usuarios: UsuarioPlataforma[], invitaciones: InvitacionPendiente[] }. */
export const listarUsuariosPlataforma = (config = {}) => api.get('/plataforma/usuarios', config).then(unwrap);

/** SUPER_ADMIN: payload { nombre, email, rol } -> { invitacion, token }. El token SOLO se muestra esta vez: el enlace es /invitacion/{token}. */
export const crearInvitacion = (payload) => api.post('/plataforma/invitaciones', payload).then(unwrap);

/** SUPER_ADMIN: 204. El enlace deja de funcionar. */
export const revocarInvitacion = (id) => api.delete(`/plataforma/invitaciones/${id}`).then(unwrap);

/** SUPER_ADMIN: activa o desactiva una cuenta (422 AUTOACCION_NO_PERMITIDA si es la propia). */
export const cambiarEstadoUsuarioPlataforma = (id, activo) => api.patch(`/plataforma/usuarios/${id}/estado`, { activo }).then(unwrap);

/** Público: a quién va dirigida la invitación -> { nombre, email, rol, expiraEn } (404 si no existe o ya se usó; 410 si venció). */
export const consultarInvitacion = (token, config = {}) => api.get(`/public/invitaciones/${token}`, config).then(unwrap);

/** Público: elige la contraseña y se crea la cuenta -> { usuario }. Después se entra con el login normal. */
export const aceptarInvitacion = (token, password) => api.post(`/public/invitaciones/${token}/aceptar`, { password }).then(unwrap);

/** Enlace que se comparte con la persona invitada. */
export const enlaceInvitacion = (token, origen = window.location.origin) => `${origen}/invitacion/${token}`;
