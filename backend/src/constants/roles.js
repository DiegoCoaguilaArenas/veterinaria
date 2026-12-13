'use strict';

// Roles del sistema (coinciden con el enum Rol de Prisma).
const ROLES = Object.freeze({
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN_CLINICA: 'ADMIN_CLINICA',
  VETERINARIO: 'VETERINARIO',
  CLIENTE: 'CLIENTE',
  // Cuenta de la plataforma (sin clínica) que solo gestiona el contenido del inicio: banners y clínicas destacadas.
  EDITOR_CONTENIDO: 'EDITOR_CONTENIDO',
});

// Roles que pertenecen a una clínica concreta (deben tener clinicaId no nulo).
const ROLES_PERSONAL_CLINICA = Object.freeze([ROLES.ADMIN_CLINICA, ROLES.VETERINARIO]);

module.exports = { ROLES, ROLES_PERSONAL_CLINICA };
