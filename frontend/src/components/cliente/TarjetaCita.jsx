import { CalendarClock, ClipboardList, PawPrint, RefreshCw, Star, Stethoscope, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import Estrellas from '../resenas/Estrellas';
import ServicioIcon from '../ServicioIcon';
import Badge from '../ui/Badge';
import Button, { claseBoton } from '../ui/Button';
import Card from '../ui/Card';
import EstadoCitaBadge from '../ui/EstadoCitaBadge';
import { fechaHora } from '../../utils/formato';
import { urlHttpSegura } from '../../utils/tema';

const MODALIDAD = { PRESENCIAL: 'Presencial', VIRTUAL: 'Videoconsulta' };

/** Mes corto y día de una fecha ISO (zona local) para el recuadro de fecha. */
function mesYDia(iso) {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return null;
  return { mes: fecha.toLocaleDateString('es', { month: 'short' }).replace('.', ''), dia: fecha.getDate() };
}

/**
 * Tarjeta de una cita en "Mis citas".
 * `cita`: { id, fechaHora, modalidad, estado, origen?, leidaEn?, motivoRechazo?, linkReunion?, servicio, mascota, clinica, veterinario }.
 * - PENDIENTE (una solicitud): «Esperando confirmación», o «Vista por la clínica» si hay `leidaEn`; si la hora ya pasó,
 *   «Sin respuesta». Su botón dice «Cancelar solicitud».
 * - RECHAZADA: muestra el motivo y el enlace «Volver a reservar» a la reserva de esa clínica (también en «Sin respuesta»).
 * - `onCalificar(cita)`: en una COMPLETADA muestra «Calificar» (o «Editar reseña» si llega `resena`, la del cliente).
 * - `destacada`: la resalta (es «Tu próxima cita», la primera confirmada de la lista).
 * - `origen === 'CLINICA'`: insignia «Programada por la clínica» (la creó el personal; nace confirmada).
 * - "Cancelar": solo PENDIENTE o CONFIRMADA que aún no empezó (`onCancelar(cita)`).
 * - "Unirse a la videoconsulta": solo EN_CURSO con un `linkReunion` http(s) (el backend solo lo envía en ese estado).
 * - VIRTUAL CONFIRMADA: el enlace aparece cuando el veterinario inicia; "Actualizar" (`onActualizar`) vuelve a consultar.
 * - "Ver diagnóstico": solo COMPLETADA y si se pasa `onVerHistoria(cita)` (el backend solo entrega la historia
 *   al cliente cuando la cita está COMPLETADA; quien la use abre el panel de solo lectura).
 */
export default function TarjetaCita({ cita, onCancelar, onActualizar, onVerHistoria, resena = null, onCalificar, destacada = false, ahora = new Date() }) {
  const futura = new Date(cita.fechaHora).getTime() > ahora.getTime();
  const verHistoria = cita.estado === 'COMPLETADA' && Boolean(onVerHistoria);
  const calificable = cita.estado === 'COMPLETADA' && Boolean(onCalificar);
  const esSolicitud = cita.estado === 'PENDIENTE';
  const cancelable = (esSolicitud || cita.estado === 'CONFIRMADA') && futura;
  const sinRespuesta = esSolicitud && !futura;
  const rechazada = cita.estado === 'RECHAZADA';
  const volverAReservar = (rechazada || sinRespuesta) && Boolean(cita.clinica?.slug);
  const nombreMascota = cita.mascota?.nombre ?? 'tu mascota';
  const virtual = cita.modalidad === 'VIRTUAL';
  const enlace = cita.estado === 'EN_CURSO' ? urlHttpSegura(cita.linkReunion) : null;
  const esperaEnlace = virtual && (cita.estado === 'CONFIRMADA' || (cita.estado === 'EN_CURSO' && !enlace));
  const fecha = mesYDia(cita.fechaHora);

  return (
    <Card as="li" className={`flex flex-col gap-3 ${destacada ? 'border-primary/30 bg-primary/5 ring-1 ring-primary/15' : ''}`}>
      <div className="flex items-start gap-3">
        {fecha ? (
          <span aria-hidden="true" className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-primary leading-none text-primary-foreground">
            <span className="text-[10px] font-semibold uppercase tracking-wide">{fecha.mes}</span>
            <span className="mt-0.5 text-xl font-semibold">{fecha.dia}</span>
          </span>
        ) : (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-primary">
            <ServicioIcon nombre={cita.servicio?.nombreIcono} size={22} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-gray-900">{cita.servicio?.nombre ?? 'Cita'}</h3>
            <span className="flex flex-wrap items-center gap-1.5">
              {cita.origen === 'CLINICA' && <Badge tono="info">Programada por la clínica</Badge>}
              <EstadoCitaBadge estado={cita.estado} />
            </span>
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm font-medium text-gray-800">
            <CalendarClock size={14} aria-hidden="true" />
            {fechaHora(cita.fechaHora)}
          </p>
        </div>
      </div>

      <dl className="grid gap-x-4 gap-y-1 text-sm text-gray-700 sm:grid-cols-2">
        <div className="flex items-center gap-1.5">
          <PawPrint size={14} aria-hidden="true" className="shrink-0 text-gray-500" />
          <dt className="sr-only">Mascota</dt>
          <dd>{cita.mascota?.nombre}</dd>
        </div>
        <div className="flex items-center gap-1.5">
          {virtual ? (
            <Video size={14} aria-hidden="true" className="shrink-0 text-gray-500" />
          ) : (
            <Stethoscope size={14} aria-hidden="true" className="shrink-0 text-gray-500" />
          )}
          <dt className="sr-only">Modalidad</dt>
          <dd>{MODALIDAD[cita.modalidad] ?? cita.modalidad}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="inline text-gray-500">Clínica: </dt>
          <dd className="inline">
            {cita.clinica?.slug ? (
              <Link to={`/c/${cita.clinica.slug}`} className="font-medium text-primary underline-offset-2 hover:underline">
                {cita.clinica.nombre}
              </Link>
            ) : (
              cita.clinica?.nombre
            )}
          </dd>
        </div>
        {cita.veterinario?.nombre && (
          <div className="sm:col-span-2">
            <dt className="inline text-gray-500">Veterinario: </dt>
            <dd className="inline">{cita.veterinario.nombre}</dd>
          </div>
        )}
      </dl>

      {esSolicitud && (
        <p
          className={`rounded-lg px-3 py-2 text-sm ${sinRespuesta ? 'bg-gray-100 text-gray-800' : 'bg-amber-50 text-amber-900'}`}
        >
          <strong className="font-semibold">
            {sinRespuesta ? 'Sin respuesta' : cita.leidaEn ? 'Vista por la clínica' : 'Esperando confirmación'}
          </strong>
          {sinRespuesta
            ? '. La hora pasó sin que la clínica respondiera; puedes volver a reservar.'
            : cita.leidaEn
              ? '. La clínica ya la vio; falta su respuesta.'
              : '. La clínica la revisará y confirmará tu cita.'}
        </p>
      )}

      {rechazada && (
        <div className="rounded-lg bg-orange-50 px-3 py-2 text-sm text-orange-950">
          <p className="font-semibold">La clínica no pudo aceptar esta solicitud</p>
          {cita.motivoRechazo && (
            <p>
              <span className="text-orange-900">Motivo: </span>
              {cita.motivoRechazo}
            </p>
          )}
        </div>
      )}

      {esperaEnlace && (
        <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
          {cita.estado === 'CONFIRMADA'
            ? 'El enlace aparecerá cuando el veterinario inicie la videoconsulta.'
            : 'La videoconsulta está en curso, pero aún no hay enlace disponible.'}
        </p>
      )}

      {resena && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
          Tu calificación: <Estrellas valor={resena.calificacion} />
        </p>
      )}

      {(enlace || esperaEnlace || cancelable || verHistoria || calificable || volverAReservar) && (
        <div className="flex flex-wrap gap-2">
          {verHistoria && (
            <Button
              variante="secundario"
              tamano="sm"
              icono={ClipboardList}
              aria-label={`Ver diagnóstico de ${cita.mascota?.nombre ?? 'tu mascota'}`}
              onClick={() => onVerHistoria(cita)}
            >
              Ver diagnóstico
            </Button>
          )}
          {calificable && (
            <Button
              variante={resena ? 'secundario' : 'primario'}
              tamano="sm"
              icono={Star}
              aria-label={resena ? `Editar tu reseña de ${cita.servicio?.nombre ?? 'la cita'}` : `Calificar la cita de ${nombreMascota}`}
              onClick={() => onCalificar(cita)}
            >
              {resena ? 'Editar reseña' : 'Calificar'}
            </Button>
          )}
          {enlace && (
            <a href={enlace} target="_blank" rel="noopener noreferrer" className={claseBoton()}>
              <Video size={16} aria-hidden="true" />
              Unirse a la videoconsulta
            </a>
          )}
          {esperaEnlace && onActualizar && (
            <Button variante="secundario" tamano="sm" icono={RefreshCw} onClick={onActualizar}>
              Actualizar
            </Button>
          )}
          {volverAReservar && (
            <Link
              to={`/c/${cita.clinica.slug}/reservar`}
              className={claseBoton({ variante: rechazada ? 'primario' : 'secundario', tamano: 'sm' })}
              aria-label={`Volver a reservar en ${cita.clinica.nombre ?? 'la clínica'}`}
            >
              Volver a reservar
            </Link>
          )}
          {cancelable && onCancelar && (
            <Button
              variante="fantasma"
              tamano="sm"
              aria-label={`${esSolicitud ? 'Cancelar solicitud' : 'Cancelar cita'} de ${nombreMascota}`}
              onClick={() => onCancelar(cita)}
            >
              {esSolicitud ? 'Cancelar solicitud' : 'Cancelar'}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
