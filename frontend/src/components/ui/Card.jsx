/**
 * Tarjeta contenedora. `as` cambia la etiqueta (p. ej. 'li', 'article', 'section'); `padding` (true por defecto)
 * aplica el relleno estándar. El resto de props pasan al elemento.
 */
export default function Card({ as: Componente = 'div', padding = true, className = '', children, ...resto }) {
  return (
    <Componente
      className={`rounded-xl border border-gray-200 bg-white shadow-sm ${padding ? 'p-4 sm:p-5' : ''} ${className}`}
      {...resto}
    >
      {children}
    </Componente>
  );
}
