import { Suspense } from 'react';
import { Link, Outlet } from 'react-router-dom';
import MarcaClinipet from '../components/MarcaClinipet';
import Spinner from '../components/ui/Spinner';
import SaltarAlContenido from '../components/ui/SaltarAlContenido';
import { TenantProvider } from '../context/TenantProvider';

/** Layout neutro de login y registro: tarjeta centrada y enlace para volver al buscador. */
export default function AuthLayout() {
  return (
    <TenantProvider>
      <SaltarAlContenido />
      <div className="flex min-h-screen flex-col items-center justify-center px-4 py-8">
        <MarcaClinipet className="mb-6" />
        <main id="contenido" tabIndex={-1} className="w-full max-w-md focus:outline-none">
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
        <Link to="/" className="mt-6 inline-flex min-h-[44px] items-center text-sm text-gray-600 underline hover:text-gray-900">
          Volver al buscador de clínicas
        </Link>
      </div>
    </TenantProvider>
  );
}
