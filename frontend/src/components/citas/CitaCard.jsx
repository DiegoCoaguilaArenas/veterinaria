import { Video } from 'lucide-react';
import ServicioIcon from '../ServicioIcon';
import Card from '../ui/Card';
import EstadoCitaBadge from '../ui/EstadoCitaBadge';
import { fechaHora } from '../../utils/formato';

/**
 * Tarjeta de una cita para listas. Toda la tarjeta es un botón que llama a `onAbrir(cita)`
 * (el detalle y sus acciones los muestra quien la usa, normalmente con CitaDetalle).
 */
export default function CitaCard({ cita, onAbrir }) {
  const esVirtual = cita.modalidad === 'VIRTUAL';
  const resumen = `${cita.servicio?.nombre ?? 'Cita'} de ${cita.mascota?.nombre ?? 'la mascota'}, ${fechaHora(cita.fechaHora)}`;

  return (
    <Card as="li" padding={false} className="transition-shadow focus-within:shadow-md hover:shadow-md">
      <button
        type="button"
        onClick={() => onAbrir?.(cita)}
        aria-label={`Ver detalle: ${resumen}`}
        className="flex min-h-[44px] w-full items-center gap-3 rounded-xl p-4 text-left"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <ServicioIcon nombre={cita.servicio?.nombreIcono} size={22} />
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-semibold text-gray-900">{cita.mascota?.nombre}</span>
            {esVirtual && <Video size={14} aria-hidden="true" className="shrink-0 text-gray-600" />}
          </span>
          <span className="block truncate text-sm text-gray-700">{cita.servicio?.nombre}</span>
          <span className="block truncate text-xs text-gray-600">
            {fechaHora(cita.fechaHora)}
            {cita.veterinario?.nombre && ` · ${cita.veterinario.nombre}`}
            {esVirtual && ' · Virtual'}
          </span>
        </span>

        <EstadoCitaBadge estado={cita.estado} className="shrink-0" />
      </button>
    </Card>
  );
}
