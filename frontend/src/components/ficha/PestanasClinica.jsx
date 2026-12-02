import { Info, Lightbulb, PawPrint, ShoppingBag } from 'lucide-react';
import { NavLink } from 'react-router-dom';

/** Pestañas de la ficha pública de una clínica. Son rutas (enlazables y con botón Atrás), no un `role="tab"`. */
export function pestanasDe(slug) {
  return [
    { clave: 'info', to: `/c/${slug}`, etiqueta: 'Información', icono: Info, end: true },
    { clave: 'tienda', to: `/c/${slug}/tienda`, etiqueta: 'Tienda', icono: ShoppingBag },
    { clave: 'adopcion', to: `/c/${slug}/adopcion`, etiqueta: 'Adopción', icono: PawPrint },
    { clave: 'consejos', to: `/c/${slug}/consejos`, etiqueta: 'Consejos', icono: Lightbulb },
  ];
}

const clase = ({ isActive }) =>
  `inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 border-b-2 px-1 text-[13px] font-semibold sm:flex-none sm:gap-2 sm:px-5 sm:text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary ${
    isActive ? 'border-primary text-gray-900' : 'border-transparent text-gray-600 hover:border-gray-300 hover:text-gray-900'
  }`;

/**
 * Navegación entre las secciones de la clínica («Información», «Tienda», «Adopción» y «Consejos»). La
 * activa lleva `aria-current="page"`. A 375 px las pestañas se reparten el ancho; desde `sm` quedan a la izquierda.
 */
export default function PestanasClinica({ slug, className = '' }) {
  if (!slug) return null;
  return (
    <nav aria-label="Secciones de la clínica" className={`flex border-b border-gray-200 ${className}`}>
      {pestanasDe(slug).map(({ clave, to, etiqueta, icono: Icono, end }) => (
        <NavLink key={clave} to={to} end={end} className={clase}>
          <Icono size={18} aria-hidden="true" className="hidden sm:block" />
          {etiqueta}
        </NavLink>
      ))}
    </nav>
  );
}
