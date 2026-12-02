import { useId, useState } from 'react';
import { CalendarClock, Check, ChevronDown, Stethoscope, Video, X } from 'lucide-react';
import ServicioIcon from '../ServicioIcon';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { esSolicitudVencida } from '../../utils/accionesCita';
import { fechaLarga, hora } from '../../utils/formato';

export const EXPLICACION_CONFLICTO =
  'Se solapa con una cita confirmada o con otra solicitud del mismo veterinario. Al aceptarla se vuelve a comprobar el horario y puede fallar.';
export const EXPLICACION_VENCIDA = 'La hora de la solicitud ya pasó: solo se puede rechazar.';

const MODALIDAD = { PRESENCIAL: 'Presencial', VIRTUAL: 'Videoconsulta' };

function Dato({ etiqueta, children }) {
  return (
    <div>
      <dt className="text-xs font-medium text-gray-600">{etiqueta}</dt>
      <dd className="mt-0.5 break-words text-sm text-gray-900">{children}</dd>
    </div>
  );
}

/** Color del filo izquierdo: lo no leído destaca; el conflicto y lo vencido avisan sin depender solo del color (hay texto). */
function claseFilo(s) {
  if (s.vencida) return 'border-l-gray-300';
  if (s.enConflicto) return 'border-l-amber-400';
  if (!s.leida) return 'border-l-primary';
  return 'border-l-transparent';
}

/**
 * Una solicitud de reserva en la bandeja del personal. La cabecera es un botón que despliega el detalle
 * (`aria-expanded`); al abrirla por primera vez llama a `onAbrir(solicitud)` (la página marca la leída si es el veterinario).
 *
 * Props:
 *  - `solicitud`: SolicitudItem ({ id, fechaHora, modalidad, motivo, servicio, mascota, veterinario, cliente, leida,
 *     enConflicto, vencida }).
 *  - `onAbrir(solicitud)`, `onAceptar(solicitud)`, `onRechazar(solicitud)`.
 *  - `ocupada`: hay una acción en curso sobre ella (deshabilita los botones).
 */
export default function SolicitudItem({ solicitud: s, onAbrir, onAceptar, onRechazar, ocupada = false }) {
  const idDetalle = useId();
  const [abierta, setAbierta] = useState(false);
  const virtual = s.modalidad === 'VIRTUAL';
  const vencida = Boolean(s.vencida) || esSolicitudVencida(s);
  const mascota = s.mascota?.nombre ?? 'la mascota';

  function alternar() {
    const siguiente = !abierta;
    setAbierta(siguiente);
    if (siguiente) onAbrir?.(s);
  }

  return (
    <li className={`overflow-hidden rounded-xl border border-l-4 border-gray-200 bg-white shadow-sm ${claseFilo({ ...s, vencida })}`}>
      <button
        type="button"
        onClick={alternar}
        aria-expanded={abierta}
        aria-controls={idDetalle}
        className="flex min-h-[44px] w-full items-start gap-3 p-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <ServicioIcon nombre={s.servicio?.nombreIcono} size={22} />
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold text-gray-900">{s.mascota?.nombre}</span>
            {s.mascota?.especie && <span className="text-sm text-gray-600">{s.mascota.especie}</span>}
            {!s.leida && (
              <Badge tono="primario">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-primary" />
                Nueva
              </Badge>
            )}
            {s.enConflicto && (
              <Badge tono="aviso">
                En conflicto
                <span className="sr-only">. {EXPLICACION_CONFLICTO}</span>
              </Badge>
            )}
            {vencida && (
              <Badge tono="neutro">
                Vencida
                <span className="sr-only">. {EXPLICACION_VENCIDA}</span>
              </Badge>
            )}
          </span>
          <span className="block text-sm text-gray-800">{s.servicio?.nombre}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-gray-700">
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock size={14} aria-hidden="true" className="shrink-0 text-gray-500" />
              {fechaLarga(s.fechaHora)} · {hora(s.fechaHora)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              {virtual ? (
                <Video size={14} aria-hidden="true" className="shrink-0 text-gray-500" />
              ) : (
                <Stethoscope size={14} aria-hidden="true" className="shrink-0 text-gray-500" />
              )}
              {MODALIDAD[s.modalidad] ?? s.modalidad}
            </span>
          </span>
          {s.cliente?.nombre && <span className="mt-0.5 block text-sm text-gray-600">Dueño: {s.cliente.nombre}</span>}
        </span>

        <ChevronDown
          size={18}
          aria-hidden="true"
          className={`mt-1 shrink-0 text-gray-500 transition-transform ${abierta ? 'rotate-180' : ''}`}
        />
      </button>

      <div id={idDetalle} hidden={!abierta} className="border-t border-gray-100 bg-gray-50/60 px-4 py-4">
        {abierta && (
          <div className="flex flex-col gap-4">
            {s.enConflicto && <Alert tipo="aviso">{EXPLICACION_CONFLICTO}</Alert>}
            {vencida && <Alert tipo="info">{EXPLICACION_VENCIDA}</Alert>}

            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Dato etiqueta="Motivo de la consulta">{s.motivo || 'No indicó un motivo.'}</Dato>
              <Dato etiqueta="Veterinario">{s.veterinario?.nombre ?? 'Sin asignar'}</Dato>
              <Dato etiqueta="Dueño">{s.cliente?.nombre ?? '—'}</Dato>
              <Dato etiqueta="Correo (parcial)">{s.cliente?.emailEnmascarado ?? '—'}</Dato>
            </dl>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                variante="secundario"
                icono={X}
                disabled={ocupada}
                aria-label={`Rechazar solicitud de ${mascota}`}
                onClick={() => onRechazar?.(s)}
              >
                Rechazar
              </Button>
              {!vencida && (
                <Button
                  icono={Check}
                  disabled={ocupada}
                  cargando={ocupada}
                  aria-label={`Aceptar solicitud de ${mascota}`}
                  onClick={() => onAceptar?.(s)}
                >
                  Aceptar
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </li>
  );
}
