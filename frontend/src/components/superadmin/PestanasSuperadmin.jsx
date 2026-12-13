import { NavLink } from 'react-router-dom';

const PESTANAS = [
  { to: '/superadmin/clinicas', etiqueta: 'Veterinarias' },
  { to: '/superadmin/destacados', etiqueta: 'Destacados del inicio' },
  { to: '/superadmin/roles', etiqueta: 'Roles y permisos' },
];

/**
 * Pestañas de la administración de la plataforma (diseño «Administración general» del Figma): Veterinarias, Destacados del
 * inicio y Roles y permisos. Es navegación entre páginas, por eso son enlaces (la activa lleva `aria-current="page"`).
 */
export default function PestanasSuperadmin() {
  return (
    <nav aria-label="Secciones de la administración" className="mb-6 grid grid-cols-3 gap-1 rounded-xl border border-gray-200 bg-white p-1">
      {PESTANAS.map(({ to, etiqueta }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `inline-flex min-h-[44px] items-center justify-center rounded-lg px-2 py-1.5 text-center text-sm font-semibold leading-tight sm:px-4 ${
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
