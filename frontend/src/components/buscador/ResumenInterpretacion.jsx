import { Info, X } from 'lucide-react';

/**
 * «Entendimos: Dermatología ×» — necesidades interpretadas por el buscador, quitables una a una.
 * `interpretacion`: [{ clave, nombre }]. Incluye el aviso: es una sugerencia, no un diagnóstico.
 */
export default function ResumenInterpretacion({ interpretacion = [], onQuitar, mostrarAviso = true }) {
  if (interpretacion.length === 0 && !mostrarAviso) return null;

  return (
    <div className="flex flex-col gap-2">
      {interpretacion.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <p id="entendimos" className="text-sm font-medium text-gray-800">
            Entendimos:
          </p>
          <ul aria-labelledby="entendimos" className="flex flex-wrap gap-2">
            {interpretacion.map((item) => (
              <li key={item.clave}>
                <button
                  type="button"
                  onClick={() => onQuitar(item.clave)}
                  aria-label={`Quitar ${item.nombre}`}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 pl-3.5 pr-3 text-sm font-medium text-primary transition-colors hover:bg-primary/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {item.nombre}
                  <X size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {mostrarAviso && (
        <p className="flex items-start gap-1.5 text-xs text-gray-600">
          <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>Es una sugerencia de especialidad, no un diagnóstico. Si es una urgencia, llama a tu clínica.</span>
        </p>
      )}
    </div>
  );
}
