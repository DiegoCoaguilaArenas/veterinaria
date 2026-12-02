import { Video } from 'lucide-react';
import ServicioIcon from './ServicioIcon';
import { estiloDeEstado } from '../utils/citaEvento';

/**
 * Contenido de un evento del calendario (se pasa a `eventContent` de FullCalendar).
 *
 * - Icono del servicio (dinámico, desde el registro) + nombre de la mascota.
 * - Icono Video fijo si la cita es VIRTUAL.
 * - Color por estado (lo pone el evento); CANCELADA va tachada.
 * - Puramente presentacional: sin estado ni botones (un `setState` dentro de `eventContent` provoca
 *   avisos de `flushSync` en FullCalendar). Las acciones (confirmar, iniciar...) van en el detalle
 *   de la cita, que se abre con `onCitaClick` del calendario.
 */
export default function CitaEvent({ nombreIcono, servicio, mascota, modalidad, estado, horaTexto }) {
  const estilo = estiloDeEstado(estado);
  const esVirtual = modalidad === 'VIRTUAL';

  const descripcion = [horaTexto, servicio, mascota, estilo.etiqueta, esVirtual ? 'Videoconsulta' : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      className="flex min-w-0 flex-col gap-0.5 px-1 py-0.5 text-xs leading-tight"
      style={{ color: estilo.texto }}
      title={descripcion}
    >
      <div className="flex min-w-0 items-center gap-1">
        {/* style.color (no la prop `color` de lucide): var() no es válida en atributos SVG, sí en CSS */}
        <ServicioIcon nombre={nombreIcono} size={14} style={{ color: estilo.borde }} className="shrink-0" />
        <span className={`min-w-0 flex-1 truncate font-semibold ${estilo.tachado ? 'line-through' : ''}`}>
          {mascota}
        </span>
        {esVirtual && <Video size={12} className="shrink-0" role="img" aria-label="Videoconsulta" />}
      </div>

      {/* En franjas cortas (calendario compacto) CSS oculta esta línea: queda solo icono + mascota. */}
      <div className="cita-evento-servicio flex min-w-0 items-center gap-1">
        <span className={`min-w-0 flex-1 truncate opacity-80 ${estilo.tachado ? 'line-through' : ''}`}>
          {servicio}
        </span>
        <span className="sr-only">{estilo.etiqueta}</span>
      </div>
    </div>
  );
}
