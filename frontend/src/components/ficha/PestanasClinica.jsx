import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../utils/roles';

/**
 * Secciones de la ficha pública de una clínica (diseño «veterinarias y doctores»). Son rutas (enlazables y con botón Atrás), no un
 * `role="tab"`. Un CLIENTE con sesión ve además «Mis citas» y «Mis mascotas» (su cuenta, sin salir del hilo de la clínica).
 */
export function pestanasDe(slug, { cliente = false } = {}) {
  const base = [
    { clave: 'info', to: `/c/${slug}`, etiqueta: 'Inicio', end: true },
    { clave: 'consejos', to: `/c/${slug}/consejos`, etiqueta: 'Recomendaciones' },
    { clave: 'tienda', to: `/c/${slug}/tienda`, etiqueta: 'Productos' },
    { clave: 'adopcion', to: `/c/${slug}/adopcion`, etiqueta: 'Adopción' },
    { clave: 'reservar', to: `/c/${slug}/reservar`, etiqueta: 'Solicitar cita' },
  ];
  if (!cliente) return base;
  return [
    ...base,
    { clave: 'mis-citas', to: '/cuenta/citas', etiqueta: 'Mis citas' },
    { clave: 'mis-mascotas', to: '/cuenta/mascotas', etiqueta: 'Mis mascotas' },
  ];
}

const clase = ({ isActive }) =>
  `inline-flex min-h-[44px] shrink-0 items-center justify-center whitespace-nowrap rounded-xl px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
    isActive ? 'bg-primary text-primary-foreground' : 'bg-white text-primary hover:bg-gray-50'
  }`;

/**
 * Navegación entre las secciones de la clínica. La activa lleva `aria-current="page"`. En pantallas pequeñas la barra se desplaza
 * en horizontal.
 */
export default function PestanasClinica({ slug, className = '' }) {
  const { usuario } = useAuth();
  if (!slug) return null;
  const cliente = usuario?.rol === ROLES.CLIENTE;
  return (
    <nav aria-label="Secciones de la clínica" className={`flex gap-1.5 overflow-x-auto rounded-2xl bg-gray-100 p-2 ${className}`}>
      {pestanasDe(slug, { cliente }).map(({ clave, to, etiqueta, end }) => (
        <NavLink key={clave} to={to} end={end} className={clase}>
          {etiqueta}
        </NavLink>
      ))}
    </nav>
  );
}
