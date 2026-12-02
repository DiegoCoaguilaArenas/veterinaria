import { useTenant } from '../context/TenantProvider';
import ErrorState from './ui/ErrorState';
import Spinner from './ui/Spinner';

/**
 * Resuelve los estados de carga del tenant antes de pintar la app de la clínica:
 * loading -> Spinner, error -> ErrorState (404: "no encontrada", sin reintento), éxito -> children.
 */
export default function TenantGate({ children }) {
  const { loading, error, recargar } = useTenant();

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner size="lg" etiqueta="Cargando clínica…" />
      </div>
    );
  }

  if (error) {
    const noExiste = error.status === 404;
    return (
      <div className="mx-auto max-w-xl p-4">
        <ErrorState
          titulo={noExiste ? 'Clínica no encontrada' : 'No pudimos cargar la clínica'}
          mensaje={noExiste ? 'Revisa el enlace o busca otra clínica.' : undefined}
          error={error}
          onRetry={noExiste ? undefined : recargar}
        />
      </div>
    );
  }

  return children;
}
