/*
 * Roles de la plataforma y rutas de inicio por rol.
 * Los nombres coinciden con los del backend (backend/src/constants/roles.js).
 */

export const ROLES = Object.freeze({
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN_CLINICA: 'ADMIN_CLINICA',
  VETERINARIO: 'VETERINARIO',
  CLIENTE: 'CLIENTE',
  // Cuenta de la plataforma (sin clínica) que solo gestiona el contenido del inicio: banners y clínicas destacadas.
  EDITOR_CONTENIDO: 'EDITOR_CONTENIDO',
});

/** Roles que operan dentro de una clínica (panel `/panel`). */
export const ROLES_STAFF = Object.freeze([ROLES.ADMIN_CLINICA, ROLES.VETERINARIO]);

/** Roles de la administración de la plataforma (`/superadmin`): el SUPER_ADMIN lo gestiona todo y el EDITOR_CONTENIDO solo el inicio. */
export const ROLES_PLATAFORMA = Object.freeze([ROLES.SUPER_ADMIN, ROLES.EDITOR_CONTENIDO]);

/** Pantalla de inicio tras iniciar sesión, según el rol del usuario. Sin usuario o rol desconocido: `/`. */
export function rutaInicio(usuario) {
  switch (usuario?.rol) {
    case ROLES.SUPER_ADMIN:
      return '/superadmin/clinicas';
    case ROLES.EDITOR_CONTENIDO:
      return '/superadmin/destacados';
    case ROLES.ADMIN_CLINICA:
    case ROLES.VETERINARIO:
      return '/panel/agenda';
    case ROLES.CLIENTE:
      return '/cuenta/citas';
    default:
      return '/';
  }
}

/**
 * Valida el parámetro `?volver=` para evitar redirecciones abiertas: solo rutas internas que
 * empiecen por una sola `/` (no `//dominio`, no `/\`, no esquemas, sin caracteres de control).
 * Devuelve la ruta o `null`.
 */
export function volverSeguro(param) {
  if (typeof param !== 'string') return null;
  if (!param.startsWith('/') || param.startsWith('//')) return null;
  // Los navegadores eliminan tabuladores/saltos y tratan `\` como `/`: podrían reinterpretar la URL.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(param)) return null;
  return param;
}
