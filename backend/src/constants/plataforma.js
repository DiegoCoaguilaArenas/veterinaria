'use strict';

const { ROLES } = require('./roles');

// Cuentas de la plataforma (sin clínica) que se crean por invitación.
const ROLES_PLATAFORMA = Object.freeze([ROLES.SUPER_ADMIN, ROLES.EDITOR_CONTENIDO]);

/** Días que vale una invitación. */
const INVITACION_DIAS = 7;
const INVITACION_NOMBRE_MIN = 2;
const NOMBRE_MAX = 100;
const EMAIL_MAX = 254;

module.exports = { ROLES_PLATAFORMA, INVITACION_DIAS, INVITACION_NOMBRE_MIN, NOMBRE_MAX, EMAIL_MAX };
