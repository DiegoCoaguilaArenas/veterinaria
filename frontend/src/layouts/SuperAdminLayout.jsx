import { Suspense } from 'react';
import { Building2, LayoutTemplate, LogOut } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import MarcaClinipet from '../components/MarcaClinipet';
import Spinner from '../components/ui/Spinner';
import SaltarAlContenido from '../components/ui/SaltarAlContenido';
import { useAuth } from '../context/AuthContext';
import { TenantProvider } from '../context/TenantProvider';
import { ROLES, rutaInicio } from '../utils/roles';

/** Layout de la administración de la plataforma (`/superadmin/*`, tema neutro). */
export default function SuperAdminLayout() {
  const { usuario, logout } = useAuth();
  // El editor de contenido no gestiona clínicas: su menú lleva al contenido del inicio.
  const esEditor = usuario?.rol === ROLES.EDITOR_CONTENIDO;
  const inicio = esEditor ? rutaInicio(usuario) : '/superadmin/clinicas';

  return (
    <TenantProvider>
      <SaltarAlContenido />
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <MarcaClinipet to={inicio} />
            <span className="hidden text-[11px] font-semibold uppercase tracking-wider text-gray-500 sm:inline">
              Administración
            </span>
          </div>
          <nav aria-label="Administración" className="flex items-center gap-1">
            <NavLink
              to={inicio}
              className={({ isActive }) =>
                `inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm font-semibold ${
                  isActive ? 'bg-primary text-primary-foreground' : 'text-primary hover:bg-gray-100'
                }`
              }
            >
              {esEditor ? <LayoutTemplate size={18} aria-hidden="true" /> : <Building2 size={18} aria-hidden="true" />}
              {esEditor ? 'Contenido' : 'Clínicas'}
            </NavLink>
            <span className="mx-2 hidden max-w-[10rem] truncate text-sm text-gray-600 md:inline" title={usuario?.email}>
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
        </div>
      </header>
      <main id="contenido" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-8 focus:outline-none sm:px-6">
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
    </TenantProvider>
  );
}
