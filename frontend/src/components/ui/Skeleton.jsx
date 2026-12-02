/** Bloque gris animado para el estado de carga. Define su tamaño con `className` (p. ej. "h-4 w-32"). Es decorativo. */
export default function Skeleton({ className = 'h-4 w-full' }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-md bg-gray-200 ${className}`} />;
}
