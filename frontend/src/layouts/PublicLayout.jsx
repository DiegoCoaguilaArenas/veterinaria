import { Suspense } from 'react';
import { Link, Outlet } from 'react-router-dom';
import MarcaClinipet from '../components/MarcaClinipet';
import Spinner from '../components/ui/Spinner';
import SaltarAlContenido from '../components/ui/SaltarAlContenido';
import { claseBoton } from '../components/ui/Button';
import { TenantProvider } from '../context/TenantProvider';
import { useAuth } from '../context/AuthContext';
import { rutaInicio } from '../utils/roles';

// A 375 px caben cuatro elementos (marca, Adopción y las dos cuentas) con menos relleno y «Entrar» en vez de «Iniciar sesión».
const ENLACE = '!px-2 whitespace-nowrap sm:!px-3';

/** Layout neutro (sin marca de clínica): buscador, 403 y 404. Cabecera con enlace a login o a "Mi cuenta". */
export default function PublicLayout() {
  const { usuario } = useAuth();

  return (
    <TenantProvider>
      <SaltarAlContenido />
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <MarcaClinipet />
          <nav aria-label="Cuenta" className="flex items-center gap-1 sm:gap-2">
            <Link to="/adopcion" className={claseBoton({ variante: 'fantasma', tamano: 'sm', className: `${ENLACE} text-primary` })}>
              Adopción
            </Link>
            {usuario ? (
              <Link to={rutaInicio(usuario)} className={claseBoton({ variante: 'secundario', tamano: 'sm', className: ENLACE })}>
                Mi cuenta
              </Link>
            ) : (
              <>
                <Link to="/login" aria-label="Iniciar sesión" className={claseBoton({ variante: 'secundario', tamano: 'sm', className: `${ENLACE} text-primary` })}>
                  <span className="sm:hidden" aria-hidden="true">Entrar</span>
                  <span className="hidden sm:inline" aria-hidden="true">Iniciar sesión</span>
                </Link>
                <Link to="/registro" className={claseBoton({ variante: 'primario', tamano: 'sm', className: ENLACE })}>
                  Registrarme
                </Link>
              </>
            )}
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
      <footer className="mt-8 border-t border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <p className="font-marca text-xl font-semibold text-primary">Clinipet</p>
            <p className="text-sm text-gray-600">Un mundo de cuidados para quienes hacen mejor el nuestro.</p>
          </div>
          <p className="text-xs text-gray-600">Hecho para personas que aman a sus mascotas.</p>
        </div>
      </footer>
    </TenantProvider>
  );
}
