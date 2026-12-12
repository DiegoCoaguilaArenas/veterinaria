import { Check } from 'lucide-react';
import ServicioIcon from '../ServicioIcon';
import ErrorState from '../ui/ErrorState';
import Skeleton from '../ui/Skeleton';

/** Clases del chip (píldora de 44 px de alto, con foco visible). */
export const claseChip = (activo, bloqueado = false) =>
  `inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
    activo
      ? 'border-primary bg-primary text-primary-foreground'
      : bloqueado
        ? 'cursor-not-allowed border-gray-200 bg-gray-50 text-gray-500'
        : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
  }`;

/**
 * Chips de necesidades del catálogo (`listarEtiquetas`): selección múltiple con tope (`maximo`).
 * Al llegar al tope las no elegidas quedan con `aria-disabled` (siguen enfocables) y se avisa en texto.
 */
export default function ChipsEtiquetas({
  etiquetas,
  seleccionadas,
  onAlternar,
  maximo = 5,
  cargando = false,
  error = null,
  onReintentar,
}) {
  const limite = seleccionadas.length >= maximo;

  if (error) {
    return <ErrorState compacto titulo="No pudimos cargar las necesidades" error={error} onRetry={onReintentar} />;
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-1">
      <legend className="mb-2 text-sm font-medium text-gray-800">
        O elige lo que buscas <span className="font-normal text-gray-600">(hasta {maximo})</span>
      </legend>

      {cargando ? (
        <div aria-hidden="true" className="flex gap-2 overflow-hidden">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-11 w-28 shrink-0 rounded-full" />
          ))}
        </div>
      ) : (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {(etiquetas ?? []).map((e) => {
            const activa = seleccionadas.includes(e.clave);
            const bloqueada = limite && !activa;
            return (
              <button
                key={e.clave}
                type="button"
                aria-pressed={activa}
                aria-disabled={bloqueada || undefined}
                onClick={() => {
                  if (!bloqueada) onAlternar(e.clave);
                }}
                className={claseChip(activa, bloqueada)}
              >
                {activa ? <Check size={16} aria-hidden="true" /> : <ServicioIcon nombre={e.icono} size={16} />}
                {e.nombre}
              </button>
            );
          })}
        </div>
      )}

      <p role="status" className="min-h-[1.25rem] text-sm text-amber-800">
        {limite ? `Elegiste el máximo de ${maximo} necesidades. Quita una para elegir otra.` : ''}
      </p>
    </fieldset>
  );
}
