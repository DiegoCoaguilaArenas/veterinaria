import { RotateCw, TriangleAlert } from 'lucide-react';

/**
 * Estado de error con reintento.
 * `error` es el objeto normalizado de extraerError ({ mensaje, codigo, ... }); `mensaje` lo sobrescribe.
 * `compacto` lo muestra como banner en línea (p. ej. encima del calendario).
 */
export default function ErrorState({
  titulo = 'No pudimos cargar la información',
  error = null,
  mensaje,
  onRetry,
  compacto = false,
}) {
  const detalle = mensaje ?? error?.mensaje ?? 'Ocurrió un error inesperado.';

  return (
    <div
      role="alert"
      className={`flex rounded-xl border border-red-200 bg-red-50 text-red-800 ${
        compacto ? 'items-center gap-3 px-4 py-2' : 'flex-col items-center gap-2 px-6 py-10 text-center'
      }`}
    >
      <TriangleAlert size={compacto ? 18 : 28} aria-hidden="true" className="shrink-0" />
      <div className={compacto ? 'flex-1 text-sm' : ''}>
        <p className="font-semibold">{titulo}</p>
        <p className="text-sm">{detalle}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <RotateCw size={14} aria-hidden="true" />
          Reintentar
        </button>
      )}
    </div>
  );
}
