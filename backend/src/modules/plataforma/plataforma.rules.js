'use strict';

// Reglas puras de las cuentas de la plataforma e invitaciones (sin acceso a BD).

const crypto = require('crypto');
const { INVITACION_DIAS } = require('../../constants/plataforma');

const MS_DIA = 24 * 60 * 60 * 1000;

/** Token de invitación: 32 bytes aleatorios en base64url (43 caracteres). Solo se muestra una vez. */
const nuevoToken = () => crypto.randomBytes(32).toString('base64url');

/** SHA-256 en hexadecimal: lo único que se guarda del token. */
const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

const expiracion = (ahora) => new Date(ahora.getTime() + INVITACION_DIAS * MS_DIA);

const haExpirado = (invitacion, ahora) => invitacion.expiraEn.getTime() <= ahora.getTime();

function serializarUsuarioPlataforma(usuario) {
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    email: usuario.email,
    rol: usuario.rol,
    activo: usuario.activo,
    createdAt: usuario.createdAt,
  };
}

function serializarInvitacion(invitacion) {
  return {
    id: invitacion.id,
    nombre: invitacion.nombre,
    email: invitacion.email,
    rol: invitacion.rol,
    expiraEn: invitacion.expiraEn,
    createdAt: invitacion.createdAt,
  };
}

module.exports = { nuevoToken, hashToken, expiracion, haExpirado, serializarUsuarioPlataforma, serializarInvitacion };
