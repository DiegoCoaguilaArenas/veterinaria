import { Link, NavLink } from 'react-router-dom';
import MarcaClinipet from '../MarcaClinipet';
import { claseBoton } from '../ui/Button';
import { useAuth } from '../../context/AuthContext';
import { rutaInicio } from '../../utils/roles';

// Secciones generales de la plataforma (antes de entrar en una clínica).
export const SECCIONES = [
  { to: '/clinicas', etiqueta: 'Encontrar veterinaria' },
  { to: '/consejos', etiqueta: 'Consejos' },
  { to: '/tienda', etiqueta: 'Tienda de productos' },
  { to: '/adopcion', etiqueta: 'Adopción' },
];

const claseSeccion = ({ isActive }) =>
  `inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-xl px-3 text-sm font-semibold ${
    isActive ? 'bg-gray-100 text-primary' : 'text-primary hover:bg-gray-50'
  }`;

/**
 * Cabecera de la plataforma (diseño «index principal»): marca, secciones generales y cuenta. Se usa en el inicio, en las páginas
 * generales y en la cuenta del cliente. `extra` (opcional) se pinta junto a los botones de cuenta (enlaces solo móviles).
 */
export default function CabeceraPlataforma({ extra = null, ancho = 'mx-auto max-w-6xl px-4 sm:px-6' }) {
  const { usuario } = useAuth();

  return (
    <header className="border-b border-gray-200 bg-white">
      <div className={`${ancho} flex flex-wrap items-center gap-x-6 gap-y-0`}>
        <MarcaClinipet />
        <nav aria-label="Secciones" className="order-last -mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 lg:order-none lg:mx-0 lg:w-auto lg:flex-1 lg:overflow-visible lg:px-0 lg:pb-0">
          {SECCIONES.map(({ to, etiqueta }) => (
            <NavLink key={to} to={to} className={claseSeccion}>
              {etiqueta}
            </NavLink>
          ))}
        </nav>
        <nav aria-label="Cuenta" className="ml-auto flex items-center gap-1 sm:gap-2">
          {extra}
          {usuario ? (
            <Link to={rutaInicio(usuario)} className={claseBoton({ variante: 'suave', tamano: 'sm', className: 'text-primary' })}>
              Mi cuenta
            </Link>
          ) : (
            <>
              <Link to="/login" aria-label="Iniciar sesión" className={claseBoton({ variante: 'secundario', tamano: 'sm', className: '!px-2 whitespace-nowrap text-primary sm:!px-4' })}>
                <span className="sm:hidden" aria-hidden="true">Entrar</span>
                <span className="hidden sm:inline" aria-hidden="true">Iniciar sesión</span>
              </Link>
              <Link to="/registro" className={claseBoton({ tamano: 'sm', className: '!px-2 whitespace-nowrap sm:!px-4' })}>
                Registrarme
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
