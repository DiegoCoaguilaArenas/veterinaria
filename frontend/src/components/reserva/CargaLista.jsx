import ErrorState from '../ui/ErrorState';
import Skeleton from '../ui/Skeleton';

/**
 * Estados de carga de una lista dentro de un paso: error con reintento, esqueleto mientras carga,
 * `vacio` si no hay elementos y, si no, los `children`.
 * `lista`: { data, loading, error, refetch } (como devuelve useFetch).
 */
export default function CargaLista({ lista, vacio, etiqueta = 'Cargando…', children }) {
  const { data, loading, error, refetch } = lista;

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (loading && !data) {
    return (
      <div aria-busy="true">
        <p role="status" className="sr-only">
          {etiqueta}
        </p>
        <div aria-hidden="true" className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      </div>
    );
  }
  if (!data || data.length === 0) return vacio;
  return children;
}
