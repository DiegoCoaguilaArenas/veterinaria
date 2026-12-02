const TAMANOS = {
  sm: 'h-4 w-4 border-2',
  md: 'h-8 w-8 border-[3px]',
  lg: 'h-12 w-12 border-4',
};

/** Indicador de carga con el color de la marca. `etiqueta` se anuncia a lectores de pantalla. */
export default function Spinner({ size = 'md', etiqueta = 'Cargando…', className = '' }) {
  return (
    <span role="status" aria-live="polite" className={`inline-flex items-center ${className}`}>
      <span
        className={`${TAMANOS[size] ?? TAMANOS.md} animate-spin rounded-full border-primary/25 border-t-primary`}
        aria-hidden="true"
      />
      <span className="sr-only">{etiqueta}</span>
    </span>
  );
}
