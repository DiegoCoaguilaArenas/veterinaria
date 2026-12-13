import { Star } from 'lucide-react';

/** Cinco estrellas de solo lectura; el valor se anuncia como texto («4 de 5 estrellas»). */
export default function Estrellas({ valor, tamano = 14 }) {
  return (
    <span role="img" aria-label={`${valor} de 5 estrellas`} className="inline-flex gap-0.5 text-amber-600">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={tamano} aria-hidden="true" className={n <= valor ? 'fill-current' : 'text-gray-300'} />
      ))}
    </span>
  );
}
