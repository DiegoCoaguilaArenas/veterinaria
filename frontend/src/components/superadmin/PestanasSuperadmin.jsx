import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../utils/roles';

const { SUPER_ADMIN, EDITOR_CONTENIDO } = ROLES;

/** Pestañas de la administración: cada una indica qué roles la ven (el editor solo gestiona el contenido del inicio). */
export const PESTANAS = [
  { to: '/superadmin/clinicas', etiqueta: 'Veterinarias', roles: [SUPER_ADMIN] },
  { to: '/superadmin/ficha', etiqueta: 'Ficha informativa', roles: [SUPER_ADMIN] },
  { to: '/superadmin/destacados', etiqueta: 'Destacados y popularidad', roles: [SUPER_ADMIN, EDITOR_CONTENIDO] },
  { to: '/superadmin/banners', etiqueta: 'Banners', roles: [SUPER_ADMIN, EDITOR_CONTENIDO] },
  { to: '/superadmin/usuarios', etiqueta: 'Usuarios y permisos', roles: [SUPER_ADMIN] },
];

/**
 * Pestañas de la administración de la plataforma (diseño «Administración general» del Figma). Es navegación entre páginas,
 * por eso son enlaces (la activa lleva `aria-current="page"`); cada rol ve solo las suyas.
 */
export default function PestanasSuperadmin() {
  const { usuario } = useAuth();
  const visibles = PESTANAS.filter((p) => p.roles.includes(usuario?.rol));
  return (
    <nav
      aria-label="Secciones de la administración"
      className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-gray-200 bg-white p-1 sm:grid-cols-3 lg:flex"
    >
      {visibles.map(({ to, etiqueta }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `inline-flex min-h-[44px] items-center justify-center rounded-lg px-2 py-1.5 text-center text-sm font-semibold leading-tight lg:flex-1 ${
              isActive ? 'bg-primary text-primary-foreground' : 'text-gray-700 hover:bg-gray-100'
            }`
          }
        >
          {etiqueta}
        </NavLink>
      ))}
    </nav>
  );
}
