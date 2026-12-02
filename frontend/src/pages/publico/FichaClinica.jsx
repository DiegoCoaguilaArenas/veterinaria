import { Suspense, lazy } from 'react';
import ErrorState from '../../components/ui/ErrorState';
import Skeleton from '../../components/ui/Skeleton';
import { useTenant } from '../../context/TenantProvider';
import FichaAdopcion from '../../components/ficha/FichaAdopcion';
import FichaConsejos from '../../components/ficha/FichaConsejos';
import FichaTienda from '../../components/ficha/FichaTienda';
import PestanasClinica from '../../components/ficha/PestanasClinica';
import { normalizarPlantilla } from '../../utils/plantillas';

// Cada plantilla es su propio chunk: un visitante solo descarga la de la clínica que visita.
const PLANTILLAS_FICHA = {
  CLASICA: lazy(() => import('../../components/ficha/FichaClasica')),
  EDITORIAL: lazy(() => import('../../components/ficha/FichaEditorial')),
  MOSAICO: lazy(() => import('../../components/ficha/FichaMosaico')),
};

/** Esqueleto accesible mientras llega la clínica o el chunk de la plantilla. */
function FichaCargando() {
  return (
    <div role="status" aria-busy="true" className="mx-auto max-w-3xl">
      <span className="sr-only">Cargando la ficha de la clínica…</span>
      <div aria-hidden="true" className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <Skeleton className="h-14 w-14 shrink-0 rounded-xl" />
          <Skeleton className="h-8 w-2/3" />
        </div>
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-11 w-40 rounded-lg" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/**
 * Ficha pública de una clínica (`/c/:slug` y sus pestañas `/c/:slug/tienda`, `/c/:slug/adopcion` y `/c/:slug/consejos`, según `pestana`: 'info' | 'tienda' | 'adopcion' | 'consejos'). La clínica la resuelve `ClinicaLayout` (TenantProvider + TenantGate);
 * aquí solo se elige la plantilla (`clinica.plantilla`; una desconocida o ausente cae en CLASICA) y se carga su chunk.
 * Los datos (servicios, etiquetas) los pide cada plantilla con `useFichaClinica`.
 */
export default function FichaClinica({ pestana = 'info' }) {
  const { clinica, loading, error, recargar } = useTenant();

  if (loading) return <FichaCargando />;
  if (error) {
    const noExiste = error.status === 404;
    return (
      <ErrorState
        titulo={noExiste ? 'Clínica no encontrada' : 'No pudimos cargar la clínica'}
        mensaje={noExiste ? 'Revisa el enlace o busca otra clínica.' : undefined}
        error={error}
        onRetry={noExiste ? undefined : recargar}
      />
    );
  }
  if (!clinica) return null;

  if (pestana === 'tienda') return <FichaTienda />;
  if (pestana === 'adopcion') return <FichaAdopcion />;
  if (pestana === 'consejos') return <FichaConsejos />;

  const Plantilla = PLANTILLAS_FICHA[normalizarPlantilla(clinica.plantilla)];
  return (
    <Suspense fallback={<FichaCargando />}>
      <Plantilla pestanas={<PestanasClinica slug={clinica.slug} />} />
    </Suspense>
  );
}
