import { Stethoscope } from 'lucide-react';
import ServicioIcon from '../ServicioIcon';
import EmptyState from '../ui/EmptyState';
import ErrorState from '../ui/ErrorState';
import Skeleton from '../ui/Skeleton';
import { useFetch } from '../../hooks/useFetch';
import { historialMascota } from '../../services/historiaService';
import { fechaHora } from '../../utils/formato';

function Dato({ etiqueta, children }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{etiqueta}</dt>
      <dd className="whitespace-pre-wrap break-words text-sm text-gray-900">{children}</dd>
    </div>
  );
}

/**
 * Historial clínico de una mascota (entradas de `GET /mascotas/:id/historial`, la más reciente primero).
 * Props:
 *  - mascotaId: mascota cuyo historial se lista.
 *  - excluirCitaId (opcional): oculta la entrada de esa cita (p. ej. la que se está atendiendo).
 * Estados: cargando (esqueletos), error (con reintento), vacío y lista. Cada entrada muestra fecha, servicio
 * (con su icono), veterinario, diagnóstico y, si existen, receta y observaciones.
 */
export default function HistorialLista({ mascotaId, excluirCitaId }) {
  const { data, loading, error, refetch } = useFetch((signal) => historialMascota(mascotaId, { signal }), [mascotaId]);
  const entradas = (data?.data ?? []).filter((entrada) => !excluirCitaId || entrada.cita?.id !== excluirCitaId);

  if (error) {
    return <ErrorState compacto titulo="No pudimos cargar el historial" error={error} onRetry={refetch} />;
  }
  if (loading && !data) {
    return (
      <div role="status" aria-label="Cargando historial" className="flex flex-col gap-2">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (entradas.length === 0) {
    return (
      <EmptyState
        icono={Stethoscope}
        titulo="Sin consultas anteriores"
        descripcion="Esta mascota aún no tiene diagnósticos registrados."
      />
    );
  }

  return (
    <ul aria-label="Historial clínico" className="flex flex-col gap-3">
      {entradas.map((entrada) => {
        const { cita } = entrada;
        return (
          <li key={entrada.id} className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="inline-flex items-center gap-2 text-sm font-medium text-gray-900">
                <ServicioIcon nombre={cita?.servicio?.nombreIcono} size={18} className="shrink-0 text-primary" />
                {cita?.servicio?.nombre}
              </p>
              <p className="text-xs text-gray-600">{fechaHora(cita?.fechaHora)}</p>
            </div>
            {(cita?.veterinario?.nombre || cita?.clinica?.nombre) && (
              <p className="text-xs text-gray-600">
                {cita?.veterinario?.nombre && <span>Atendió {cita.veterinario.nombre}</span>}
                {cita?.veterinario?.nombre && cita?.clinica?.nombre && ' · '}
                {cita?.clinica?.nombre}
              </p>
            )}
            <dl className="flex flex-col gap-2">
              <Dato etiqueta="Diagnóstico">{entrada.diagnostico}</Dato>
              {entrada.receta && <Dato etiqueta="Receta">{entrada.receta}</Dato>}
              {entrada.observaciones && <Dato etiqueta="Observaciones">{entrada.observaciones}</Dato>}
            </dl>
          </li>
        );
      })}
    </ul>
  );
}
