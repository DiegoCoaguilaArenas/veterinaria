import { FUENTE_SERIF } from '../ficha/piezas';
import { infoCategoria } from '../../utils/recomendaciones';

/**
 * Tarjeta de un consejo de la ficha pública. Solo texto plano (React lo escapa) y NUNCA muestra el autor: la API pública
 * ya no lo envía. `variante` (plantilla de la clínica: CLASICA | EDITORIAL | MOSAICO) solo cambia el aspecto.
 */
export default function TarjetaConsejo({ consejo, variante = 'CLASICA' }) {
  const { icono: Icono } = infoCategoria(consejo.categoria);
  const etiquetas = (
    <p className="mb-2 flex flex-wrap items-center gap-2 text-xs font-medium">
      <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-primary">{consejo.especieNombre}</span>
      <span className="inline-flex items-center gap-1 text-gray-700">
        <Icono size={14} aria-hidden="true" />
        {consejo.categoriaNombre}
      </span>
    </p>
  );
  const texto = <p className="whitespace-pre-line break-words text-sm leading-relaxed text-gray-800">{consejo.contenido}</p>;

  if (variante === 'EDITORIAL') {
    return (
      <li className="border-t border-gray-300 pt-4">
        {etiquetas}
        <h3 style={{ fontFamily: FUENTE_SERIF }} className="mb-2 break-words text-xl font-semibold leading-snug text-gray-900">
          {consejo.titulo}
        </h3>
        {texto}
      </li>
    );
  }
  if (variante === 'MOSAICO') {
    return (
      <li className="rounded-xl border-l-4 border-primary bg-white p-4 shadow-sm ring-1 ring-gray-200">
        {etiquetas}
        <h3 className="mb-1.5 break-words text-base font-bold text-gray-900">{consejo.titulo}</h3>
        {texto}
      </li>
    );
  }
  return (
    <li className="rounded-xl border border-gray-200 bg-white p-4">
      {etiquetas}
      <h3 className="mb-1.5 break-words text-base font-semibold text-gray-900">{consejo.titulo}</h3>
      {texto}
    </li>
  );
}
