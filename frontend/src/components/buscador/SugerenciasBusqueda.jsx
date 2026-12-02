// Necesidades frecuentes que se ofrecen cuando no hay nada que mostrar (se filtran contra el catálogo real).
const POPULARES = ['VACUNACION', 'CONSULTA_GENERAL', 'DERMATOLOGIA', 'ODONTOLOGIA', 'EMERGENCIAS', 'PELUQUERIA'];

/** Chips populares para probar otra búsqueda. Sin catálogo cargado no pinta nada. */
export default function SugerenciasBusqueda({ etiquetas, excluir = [], onElegir, maximo = 6 }) {
  const porClave = new Map((etiquetas ?? []).map((e) => [e.clave, e]));
  const sugeridas = POPULARES.filter((c) => porClave.has(c) && !excluir.includes(c))
    .slice(0, maximo)
    .map((c) => porClave.get(c));
  if (sugeridas.length === 0) return null;

  return (
    <div className="flex flex-col items-center gap-2">
      <p id="sugerencias-titulo" className="text-sm font-medium text-gray-800">
        Prueba con una necesidad frecuente
      </p>
      <ul aria-labelledby="sugerencias-titulo" className="flex flex-wrap justify-center gap-2">
        {sugeridas.map((e) => (
          <li key={e.clave}>
            <button
              type="button"
              aria-label={`Buscar ${e.nombre}`}
              onClick={() => onElegir(e.clave)}
              className="inline-flex min-h-[44px] items-center rounded-full border border-primary/40 bg-white px-3.5 text-sm font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {e.nombre}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
