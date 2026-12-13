import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, LogOut, Menu, X } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import TenantGate from '../components/TenantGate';
import {
  AnuncioSolicitudes,
  InsigniaSolicitudes,
  etiquetaSolicitudes,
} from '../components/solicitudes/Insignia';
import {
  AnuncioSolicitudesAdopcion,
  InsigniaSolicitudesAdopcion,
  etiquetaSolicitudesAdopcion,
} from '../components/adopcion/InsigniaAdopcion';
import {
  AnuncioPedidos,
  InsigniaPedidos,
  etiquetaPedidos,
} from '../components/tienda/InsigniaPedidos';
import Spinner from '../components/ui/Spinner';
import SaltarAlContenido from '../components/ui/SaltarAlContenido';
import { useAuth } from '../context/AuthContext';
import { PedidosProvider, usePedidos } from '../context/PedidosProvider';
import { SolicitudesAdopcionProvider, useSolicitudesAdopcion } from '../context/SolicitudesAdopcionProvider';
import { SolicitudesProvider, useSolicitudes } from '../context/SolicitudesProvider';
import { TenantProvider, useTenant } from '../context/TenantProvider';
import { useTrampaFoco } from '../hooks/useTrampaFoco';
import { ROLES, ROLES_STAFF } from '../utils/roles';
import { logoDeClinica } from '../utils/tema';

// El asistente (y socket.io-client) se carga aparte: no engorda el chunk inicial.
const ChatWidget = lazy(() => import('../components/chat/ChatWidget'));

// Menú agrupado en secciones (el orden del DOM es el orden de lectura). `soloAdmin`: solo ADMIN_CLINICA.
// El veterinario ve Productos y Pedidos en solo lectura, sin insignia (no puede marcarlos como leídos).
const GRUPOS = [
  { clave: 'inicio', titulo: null, enlaces: [{ to: '/panel', etiqueta: 'Inicio', end: true }] },
  {
    clave: 'reservas',
    titulo: 'Reservas',
    enlaces: [
      { to: '/panel/solicitudes', etiqueta: 'Solicitudes', solicitudes: true },
      { to: '/panel/agenda', etiqueta: 'Agenda' },
      { to: '/panel/horario', etiqueta: 'Horario' },
      { to: '/panel/citas', etiqueta: 'Citas de la clínica', soloAdmin: true },
    ],
  },
  {
    clave: 'tienda',
    titulo: 'Tienda',
    enlaces: [
      { to: '/panel/productos', etiqueta: 'Productos' },
      { to: '/panel/pedidos', etiqueta: 'Pedidos', pedidos: true },
    ],
  },
  {
    clave: 'adopcion',
    titulo: 'Adopción',
    enlaces: [
      { to: '/panel/adopciones', etiqueta: 'Mascotas' },
      { to: '/panel/solicitudes-adopcion', etiqueta: 'Solicitudes de adopción', adopcion: true },
    ],
  },
  {
    clave: 'clinica',
    titulo: 'Clínica',
    enlaces: [
      { to: '/panel/servicios', etiqueta: 'Servicios' },
      { to: '/panel/recomendaciones', etiqueta: 'Recomendaciones' },
      { to: '/panel/equipo', etiqueta: 'Equipo', soloAdmin: true },
    ],
  },
  {
    clave: 'ajustes',
    titulo: 'Ajustes',
    enlaces: [
      { to: '/panel/marca', etiqueta: 'Configurar estilo', soloAdmin: true },
      { to: '/panel/password', etiqueta: 'Contraseña' },
    ],
  },
];

const claseEnlace = ({ isActive }) =>
  `flex min-h-[44px] items-center gap-3 rounded-xl px-4 text-[15px] font-medium ${
    isActive ? 'bg-primary text-primary-foreground' : 'text-gray-800 hover:bg-gray-100'
  }`;

function iniciales(nombre = '') {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

/** Logo (o iniciales) y nombre de la clínica del personal. */
function MarcaClinica() {
  const { clinica } = useTenant();
  const nombre = clinica?.nombre ?? 'Mi clínica';
  const logo = logoDeClinica(clinica);
  const [logoRoto, setLogoRoto] = useState(false);

  useEffect(() => {
    setLogoRoto(false);
  }, [logo]);

  return (
    <div className="flex min-w-0 items-center gap-3">
      {logo && !logoRoto ? (
        <img
          src={logo}
          alt=""
          onError={() => setLogoRoto(true)}
          className="h-10 w-10 shrink-0 rounded-xl bg-white object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-foreground"
        >
          {iniciales(nombre)}
        </span>
      )}
      <span className="line-clamp-2 font-marca text-lg font-semibold leading-tight text-primary">{nombre}</span>
    </div>
  );
}

/** Enlaces del panel según el rol + datos del usuario y botón de salir. */
function ContenidoNav({ alNavegar }) {
  const { usuario, logout } = useAuth();
  const esAdmin = usuario?.rol === ROLES.ADMIN_CLINICA;
  const { noLeidas } = useSolicitudes();
  const { noLeidas: pedidosSinLeer } = usePedidos();
  const { noLeidas: adopcionSinLeer } = useSolicitudesAdopcion();

  return (
    <div className="flex h-full flex-col gap-4">
      <MarcaClinica />
      <nav aria-label="Panel de la clínica" className="flex flex-1 flex-col gap-4">
        {GRUPOS.map(({ clave, titulo, enlaces }) => {
          const visibles = enlaces.filter((e) => !e.soloAdmin || esAdmin);
          if (visibles.length === 0) return null;
          return (
            <div key={clave} role={titulo ? 'group' : undefined} aria-label={titulo ?? undefined} className="flex flex-col gap-1">
              {titulo && (
                <p aria-hidden="true" className="px-4 pb-0.5 pt-2 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                  {titulo}
                </p>
              )}
              {visibles.map(({ to, etiqueta, end, solicitudes, pedidos, adopcion }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={claseEnlace}
                  onClick={alNavegar}
                  aria-label={
                    solicitudes
                      ? etiquetaSolicitudes(noLeidas)
                      : pedidos && esAdmin
                        ? etiquetaPedidos(pedidosSinLeer)
                        : adopcion
                          ? etiquetaSolicitudesAdopcion(adopcionSinLeer)
                          : undefined
                  }
                >
                  {etiqueta}
                  {solicitudes && <InsigniaSolicitudes />}
                  {pedidos && esAdmin && <InsigniaPedidos />}
                  {adopcion && <InsigniaSolicitudesAdopcion />}
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>
      <div className="border-t border-gray-200 pt-4">
        <p className="truncate px-4 text-sm font-semibold text-gray-900">{usuario?.nombre}</p>
        <p className="mb-2 px-4 text-xs text-gray-600">{esAdmin ? 'Administrador' : 'Veterinario'}</p>
        <button
          type="button"
          onClick={() => logout()}
          className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-4 text-[15px] font-medium text-gray-700 hover:bg-gray-100"
        >
          <LogOut size={18} aria-hidden="true" />
          Salir
        </button>
      </div>
    </div>
  );
}

/** Menú lateral deslizante para móvil y tablet (trampa de foco, Esc y clic fuera cierran). */
function Drawer({ abierto, onCerrar }) {
  const panelRef = useRef(null);
  const onKeyDownTrampa = useTrampaFoco(abierto, panelRef);
  const { pathname } = useLocation();

  // Cierra al cambiar de ruta (por si la navegación no vino de un clic en el menú).
  useEffect(() => {
    onCerrar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  if (!abierto) return null;

  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div aria-hidden="true" className="absolute inset-0 bg-black/50" onMouseDown={onCerrar} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Menú del panel"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onCerrar();
            return;
          }
          onKeyDownTrampa(e);
        }}
        className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-white p-4 shadow-xl focus:outline-none"
      >
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar menú"
          className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100"
        >
          <X size={20} aria-hidden="true" />
        </button>
        <div data-contenido className="mt-8 flex-1">
          <ContenidoNav alNavegar={onCerrar} />
        </div>
      </div>
    </div>
  );
}

/** «Ver mi página ↗»: abre la ficha pública de la clínica (solo escritorio; el móvil ya tiene su cabecera). */
function EnlacePagina() {
  const { clinica } = useTenant();
  if (!clinica?.slug) return null;
  return (
    <div className="mb-2 hidden justify-end lg:flex">
      <Link
        to={`/c/${clinica.slug}`}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-primary hover:underline"
      >
        Ver mi página
        <ArrowUpRight size={16} aria-hidden="true" />
      </Link>
    </div>
  );
}

function Estructura() {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const botonMenuRef = useRef(null);

  return (
    <>
      <SaltarAlContenido />
      <AnuncioSolicitudes />
      <AnuncioPedidos />
      <AnuncioSolicitudesAdopcion />

      {/* Barra superior (móvil y tablet) */}
      <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-gray-200 bg-white px-3 py-1.5 lg:hidden">
        <button
          ref={botonMenuRef}
          type="button"
          onClick={() => setMenuAbierto(true)}
          aria-label="Abrir menú"
          aria-expanded={menuAbierto}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100"
        >
          <Menu size={22} aria-hidden="true" />
        </button>
        <MarcaClinica />
      </header>

      <Drawer abierto={menuAbierto} onCerrar={() => setMenuAbierto(false)} />

      <div className="lg:flex">
        {/* Barra lateral fija (escritorio) */}
        <aside className="hidden w-64 shrink-0 border-r border-gray-200 bg-white p-5 lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto">
          <ContenidoNav />
        </aside>

        <main id="contenido" tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 focus:outline-none lg:px-10 lg:py-8">
          <div className="mx-auto max-w-6xl">
            <EnlacePagina />
            <TenantGate>
              <Suspense
                fallback={
                  <div className="flex justify-center py-16">
                    <Spinner size="lg" />
                  </div>
                }
              >
                <Outlet />
              </Suspense>
            </TenantGate>
          </div>
        </main>
      </div>

      <Suspense fallback={null}>
        <ChatWidget />
      </Suspense>
    </>
  );
}

/**
 * Layout del personal de la clínica (`/panel/*`): la clínica (y su marca) sale del JWT vía
 * GET /clinicas/mia. los contadores de solicitudes (SolicitudesProvider), de pedidos de la tienda (PedidosProvider, solo
 * ADMIN_CLINICA) y de solicitudes de adopción (SolicitudesAdopcionProvider) se sondean cada 60 s para las insignias del menú.
 * Menú lateral desde `lg`; en pantallas menores, cabecera con botón que abre un drawer.
 */
export default function StaffLayout() {
  const { usuario } = useAuth();
  const conBandeja = ROLES_STAFF.includes(usuario?.rol);
  const gestionaPedidos = usuario?.rol === ROLES.ADMIN_CLINICA;

  return (
    <TenantProvider staff>
      <SolicitudesProvider habilitado={conBandeja}>
        <PedidosProvider habilitado={gestionaPedidos}>
          <SolicitudesAdopcionProvider habilitado={conBandeja}>
            <Estructura />
          </SolicitudesAdopcionProvider>
        </PedidosProvider>
      </SolicitudesProvider>
    </TenantProvider>
  );
}
