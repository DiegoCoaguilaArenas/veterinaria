import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import FotoMascota from './FotoMascota';

/**
 * Galería de una mascota: foto grande con flechas (táctiles y con teclado: ← →) y miniaturas. Sin fotos muestra un recuadro con
 * una huella. `fotos` = [{ id, orden, url }] ya ordenadas (la primera es la portada); `nombre` da el texto alternativo.
 */
export default function GaleriaAdopcion({ fotos = [], nombre }) {
  const [actual, setActual] = useState(0);
  const total = fotos.length;

  // Si la lista cambia y el índice ya no existe, vuelve a la portada.
  useEffect(() => {
    if (actual >= total) setActual(0);
  }, [total, actual]);

  const ir = (i) => setActual(((i % total) + total) % total);

  function alTeclear(e) {
    if (total < 2) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      ir(actual + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      ir(actual - 1);
    }
  }

  if (total === 0) {
    return <FotoMascota ruta={null} className="aspect-[4/3] w-full rounded-2xl" iconoSize={56} />;
  }

  const foto = fotos[Math.min(actual, total - 1)];

  return (
    <section aria-roledescription="galería" aria-label={`Fotos de ${nombre}`} onKeyDown={alTeclear} className="flex flex-col gap-3">
      <div className="relative">
        <FotoMascota ruta={foto.url} alt={`${nombre}: foto ${actual + 1} de ${total}`} prioridad className="aspect-[4/3] w-full rounded-2xl" iconoSize={56} />
        {total > 1 && (
          <>
            <button
              type="button"
              onClick={() => ir(actual - 1)}
              aria-label="Foto anterior"
              className="absolute left-2 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-gray-800 shadow hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => ir(actual + 1)}
              aria-label="Foto siguiente"
              className="absolute right-2 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-gray-800 shadow hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <ChevronRight size={22} aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {total > 1 && (
        <ul aria-label="Miniaturas" className="flex gap-2">
          {fotos.map((f, i) => (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => setActual(i)}
                aria-label={`Ver foto ${i + 1} de ${total}`}
                aria-current={i === actual ? 'true' : undefined}
                className={`block rounded-lg border-2 p-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${i === actual ? 'border-primary' : 'border-transparent'}`}
              >
                <FotoMascota ruta={f.url} className="h-14 w-14 rounded-md sm:h-16 sm:w-16" iconoSize={20} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
