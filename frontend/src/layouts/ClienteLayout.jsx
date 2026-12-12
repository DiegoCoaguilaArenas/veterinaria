import { Suspense, lazy } from 'react';
import { CalendarDays, Heart, HeartHandshake, KeyRound, LogOut, PawPrint, Search, ShoppingBag } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import CabeceraPlataforma from '../components/plataforma/CabeceraPlataforma';
import PiePlataforma from '../components/plataforma/PiePlataforma';
import Spinner from '../components/ui/Spinner';
import SaltarAlContenido from '../components/ui/SaltarAlContenido';
import { useAuth } from '../context/AuthContext';
import { TenantProvider } from '../context/TenantProvider';

// El asistente (y socket.io-client) se carga aparte: no engorda el chunk inicial.
const ChatWidget = lazy(() => import('../components/chat/ChatWidget'));

// Barra inferior (móvil): Buscar, citas, mascotas, pedidos, adopción y salir.
const ENLACES = [
  { to: '/clinicas', etiqueta: 'Buscar', icono: Search },
  { to: '/cuenta/citas', etiqueta: 'Mis citas', icono: CalendarDays },
  { to: '/cuenta/mascotas', etiqueta: 'Mis mascotas', etiquetaCorta: 'Mascotas', icono: PawPrint },
  { to: '/cuenta/pedidos', etiqueta: 'Mis pedidos', etiquetaCorta: 'Pedidos', icono: ShoppingBag },
  { to: '/cuenta/adopciones', etiqueta: 'Mis adopciones', etiquetaCorta: 'Adopción', icono: HeartHandshake },
];

// Pestañas de la cuenta (escritorio): el resumen y todo lo del cliente.
const PESTANAS = [
  { to: '/cuenta', etiqueta: 'Resumen', end: true },
  { to: '/cuenta/citas', etiqueta: 'Mis citas' },
  { to: '/cuenta/mascotas', etiqueta: 'Mis mascotas' },
  { to: '/cuenta/pedidos', etiqueta: 'Mis pedidos' },
  { to: '/cuenta/adopciones', etiqueta: 'Mis adopciones' },
  { to: '/cuenta/favoritos', etiqueta: 'Favoritas' },
  { to: '/cuenta/password', etiqueta: 'Contraseña' },
];

// «Contraseña» y «Favoritas» no van en la barra inferior (se queda en 6 elementos con etiquetas cortas para que quepa a 375 px): en móvil
// son enlaces con icono en la cabecera, siempre a la vista; desde `lg` están en las pestañas de la cuenta.
const ENLACE_PASSWORD = { to: '/cuenta/password', etiqueta: 'Contraseña', icono: KeyRound };
const ENLACE_FAVORITAS = { to: '/cuenta/favoritos', etiqueta: 'Favoritas', icono: Heart };

const clasePestana = ({ isActive }) =>
  `inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl px-3 text-sm font-semibold ${
    isActive ? 'bg-primary text-primary-foreground' : 'text-primary hover:bg-gray-100'
  }`;

const claseInferior = ({ isActive }) =>
  `flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
    isActive ? 'text-primary' : 'text-gray-600'
  }`;

/**
 * Layout de la cuenta del cliente (`/cuenta/*`, tema neutro): la cabecera de la plataforma, las pestañas de la cuenta desde `lg`
 * y una barra inferior fija en móvil (Buscar, Mis citas, Mascotas, Pedidos, Adopción, Salir). «Favoritas» y «Contraseña» van como
 * enlaces con icono en la cabecera en móvil.
 */
export default function ClienteLayout() {
  const { usuario, logout } = useAuth();

  const enlacesMovil = (
    <>
      <NavLink to={ENLACE_FAVORITAS.to} aria-label={ENLACE_FAVORITAS.etiqueta} title={ENLACE_FAVORITAS.etiqueta} className={`${clasePestana} lg:hidden`}>
        <Heart size={20} aria-hidden="true" />
      </NavLink>
      <NavLink to={ENLACE_PASSWORD.to} className={`${clasePestana} lg:hidden`}>
        <KeyRound size={18} aria-hidden="true" />
        {ENLACE_PASSWORD.etiqueta}
      </NavLink>
    </>
  );

  return (
    <TenantProvider>
      <SaltarAlContenido />
      <CabeceraPlataforma extra={enlacesMovil} />

      <div className="hidden border-b border-gray-200 bg-white lg:block">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <nav aria-label="Mi cuenta" className="flex items-center gap-1 py-2">
            {PESTANAS.map(({ to, etiqueta, end }) => (
              <NavLink key={to} to={to} end={end} className={clasePestana}>
                {etiqueta}
              </NavLink>
            ))}
            <span className="ml-auto mr-2 hidden max-w-[10rem] truncate text-sm text-gray-600 2xl:inline" title={usuario?.email}>
              {usuario?.nombre}
            </span>
            <button
              type="button"
              onClick={() => logout()}
              className="ml-auto inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm font-semibold text-gray-700 hover:bg-gray-100 2xl:ml-0"
            >
              <LogOut size={18} aria-hidden="true" />
              Salir
            </button>
          </nav>
        </div>
      </div>

      <main id="contenido" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-24 pt-8 focus:outline-none sm:px-6 lg:pb-10">
        <Suspense
          fallback={
            <div className="flex justify-center py-16">
              <Spinner size="lg" />
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>

      <div className="pb-16 lg:pb-0">
        <PiePlataforma />
      </div>

      <nav
        aria-label="Navegación móvil"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {ENLACES.map(({ to, etiqueta, etiquetaCorta, icono: Icono }) => (
          <NavLink key={to} to={to} className={claseInferior}>
            <Icono size={22} aria-hidden="true" />
            {etiquetaCorta ?? etiqueta}
          </NavLink>
        ))}
        <button type="button" onClick={() => logout()} className={`${claseInferior({ isActive: false })}`}>
          <LogOut size={22} aria-hidden="true" />
          Salir
        </button>
      </nav>

      {/* Después de la barra inferior: el botón flotante (bottom-20) queda por encima de ella. */}
      <Suspense fallback={null}>
        <ChatWidget />
      </Suspense>
    </TenantProvider>
  );
}
