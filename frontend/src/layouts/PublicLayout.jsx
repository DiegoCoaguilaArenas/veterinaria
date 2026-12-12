import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import CabeceraPlataforma from '../components/plataforma/CabeceraPlataforma';
import PiePlataforma from '../components/plataforma/PiePlataforma';
import Spinner from '../components/ui/Spinner';
import SaltarAlContenido from '../components/ui/SaltarAlContenido';
import { TenantProvider } from '../context/TenantProvider';

/** Layout de la plataforma sin clínica (inicio, buscador, consejos, tienda, adopción, 403 y 404): cabecera y pie generales. */
export default function PublicLayout() {
  return (
    <TenantProvider>
      <SaltarAlContenido />
      <CabeceraPlataforma />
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
      <PiePlataforma />
    </TenantProvider>
  );
}
