import { Suspense, lazy } from 'react';
import { CalendarDays, Heart, HeartHandshake, KeyRound, LogOut, PawPrint, Search, ShoppingBag } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import MarcaClinipet from '../components/MarcaClinipet';
import Spinner from '../components/ui/Spinner';
import SaltarAlContenido from '../components/ui/SaltarAlContenido';
import { useAuth } from '../context/AuthContext';
import { TenantProvider } from '../context/TenantProvider';

// El asistente (y socket.io-client) se carga aparte: no engorda el chunk inicial.
const ChatWidget = lazy(() => import('../components/chat/ChatWidget'));

const ENLACES = [
  { to: '/', etiqueta: 'Buscar', icono: Search, end: true },
  { to: '/cuenta/citas', etiqueta: 'Mis citas', icono: CalendarDays },
  { to: '/cuenta/mascotas', etiqueta: 'Mis mascotas', etiquetaCorta: 'Mascotas', icono: PawPrint },
  { to: '/cuenta/pedidos', etiqueta: 'Mis pedidos', etiquetaCorta: 'Pedidos', icono: ShoppingBag },
  { to: '/cuenta/adopciones', etiqueta: 'Mis adopciones', etiquetaCorta: 'Adopción', icono: HeartHandshake },
];

// «Contraseña» no va en la barra inferior (se queda en 6 elementos —con «Salir»— y etiquetas cortas para que quepan a 375 px): desde `md` está en la
// barra superior junto al resto y en móvil es un enlace con icono en la cabecera, siempre a la vista.
const ENLACE_PASSWORD = { to: '/cuenta/password', etiqueta: 'Contraseña', icono: KeyRound };

// «Mis favoritas» (clínicas guardadas con el corazón) tampoco va en la barra inferior: desde `md` está en la barra superior y en
// móvil es un enlace con icono (sin texto visible, para que quepa con «Contraseña» a 375 px) en la cabecera.
const ENLACE_FAVORITAS = { to: '/cuenta/favoritos', etiqueta: 'Favoritas', icono: Heart };

const claseSuperior =({ isActive }) =>
  `inline-flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-sm font-medium ${
    isActive ? 'bg-primary/10 text-primary' : 'text-gray-700 hover:bg-gray-100'
  }`;

const claseInferior = ({ isActive }) =>
  `flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
    isActive ? 'text-primary' : 'text-gray-600'
  }`;

/**
 * Layout de la cuenta del cliente (`/cuenta/*`, tema neutro): barra superior desde `md`
 * y barra inferior fija en móvil (Buscar, Mis citas, Mascotas, Pedidos, Adopción, Salir). «Contraseña» está en la barra superior
 * (con el resto de enlaces desde `md`; como enlace de la cabecera en móvil).
 */
export default function ClienteLayout() {
  const { usuario, logout } = useAuth();

  return (
    <TenantProvider>
      <SaltarAlContenido />
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4">
          <MarcaClinipet />
          <nav aria-label="Mi cuenta" className="hidden items-center gap-1 md:flex">
            {[...ENLACES, ENLACE_FAVORITAS, ENLACE_PASSWORD].map(({ to, etiqueta, icono: Icono, end }) => (
              <NavLink key={to} to={to} end={end} className={claseSuperior}>
                <Icono size={18} aria-hidden="true" />
                {etiqueta}
              </NavLink>
            ))}
            <span className="mx-2 max-w-[10rem] truncate text-sm text-gray-600" title={usuario?.email}>
              {usuario?.nombre}
            </span>
            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-3 text-sm font-medium text-gray-700 hover:bg-gray-100"
            >
              <LogOut size={18} aria-hidden="true" />
              Salir
            </button>
          </nav>
          <div className="flex items-center">
            <NavLink to={ENLACE_FAVORITAS.to} aria-label={ENLACE_FAVORITAS.etiqueta} title={ENLACE_FAVORITAS.etiqueta} className={`${claseSuperior} md:hidden`}>
              <Heart size={20} aria-hidden="true" />
            </NavLink>
            <NavLink to={ENLACE_PASSWORD.to} className={`${claseSuperior} md:hidden`}>
              <KeyRound size={18} aria-hidden="true" />
              {ENLACE_PASSWORD.etiqueta}
            </NavLink>
          </div>
        </div>
      </header>

      <main id="contenido" tabIndex={-1} className="mx-auto max-w-5xl px-4 pb-24 pt-6 focus:outline-none md:pb-8">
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

      <nav
        aria-label="Navegación móvil"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {ENLACES.map(({ to, etiqueta, etiquetaCorta, icono: Icono, end }) => (
          <NavLink key={to} to={to} end={end} className={claseInferior}>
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
