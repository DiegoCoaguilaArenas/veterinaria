import { useState } from 'react';
import { ExternalLink, Video } from 'lucide-react';
import ServicioIcon from '../ServicioIcon';
import HistoriaPanel from '../historia/HistoriaPanel';
import RechazoDialog from '../solicitudes/RechazoDialog';
import { describirErrorAceptar } from '../solicitudes/mensajes';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import EstadoCitaBadge from '../ui/EstadoCitaBadge';
import Field from '../ui/Field';
import Modal from '../ui/Modal';
import Textarea from '../ui/Textarea';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastProvider';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { extraerError } from '../../services/api';
import { aceptarSolicitud, cambiarEstadoCita, cancelarCita, iniciarVirtual } from '../../services/citaService';
import { INICIAR_VIRTUAL, accionesDisponibles } from '../../utils/accionesCita';
import { duracion, fechaHora, fechaLarga, hora } from '../../utils/formato';
import { puedeVerSeccionHistoria } from '../../utils/historia';
import { ROLES } from '../../utils/roles';
import { urlHttpSegura } from '../../utils/tema';

const MENSAJES_EXITO = {
  aceptar: 'Cita confirmada.', // clave de accionesCita (antes 'confirmar')
  iniciar: 'Consulta iniciada.',
  iniciarVirtual: 'Videoconsulta iniciada.',
  completar: 'Consulta completada.',
  noAsistio: 'Cita marcada como «No asistió».',
  cancelar: 'Cita cancelada.',
};

// Acciones que piden confirmación antes de enviarse (son difíciles de deshacer). «aceptar» confirma con
// useConfirmacion (resumen de la cita) y «rechazar» abre RechazoDialog (pide el motivo).
const CON_CONFIRMACION = new Set(['cancelar', 'noAsistio']);

function Dato({ etiqueta, children }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{etiqueta}</dt>
      <dd className="mt-0.5 text-sm text-gray-900">{children}</dd>
    </div>
  );
}

function Contenido({ cita: citaProp, onCerrar, onActualizada }) {
  // La cita mostrada se actualiza con la respuesta de cada acción, aunque quien nos use no la devuelva como prop;
  // si recibe una cita distinta (p. ej. tras recargar), prevalece la nueva.
  const [citaPrevia, setCitaPrevia] = useState(citaProp);
  const [cita, setCita] = useState(citaProp);
  if (citaProp !== citaPrevia) {
    setCitaPrevia(citaProp);
    setCita(citaProp);
  }

  const { usuario } = useAuth();
  const toast = useToast();
  const [enCurso, setEnCurso] = useState(null); // clave de la acción en vuelo
  const [error, setError] = useState(null);
  const [pendiente, setPendiente] = useState(null); // acción que espera confirmación
  const [motivo, setMotivo] = useState('');
  const [abrioEnlace, setAbrioEnlace] = useState(false);
  const [rechazando, setRechazando] = useState(false);
  const { confirmar, dialogo } = useConfirmacion();

  const acciones = accionesDisponibles(cita, usuario?.rol);
  const enlace = urlHttpSegura(cita.linkReunion);
  const esVirtual = cita.modalidad === 'VIRTUAL';
  // Historia clínica: el personal la ve con la cita EN_CURSO o COMPLETADA; solo el veterinario puede escribirla
  // (el panel además exige que sea el asignado). El admin la lee sin poder editarla.
  const verHistoria = puedeVerSeccionHistoria(cita, usuario?.rol);

  async function ejecutar(accion) {
    setError(null);
    setEnCurso(accion.clave);
    try {
      let resp;
      if (accion.estadoDestino === INICIAR_VIRTUAL) resp = await iniciarVirtual(cita.id);
      else if (accion.clave === 'cancelar') resp = await cancelarCita(cita.id, motivo.trim() || undefined);
      else resp = await cambiarEstadoCita(cita.id, accion.estadoDestino);

      toast.exito(MENSAJES_EXITO[accion.clave] ?? 'Cita actualizada.');
      if (accion.estadoDestino === INICIAR_VIRTUAL) {
        const url = urlHttpSegura(resp?.linkReunion);
        if (url) {
          window.open(url, '_blank', 'noopener,noreferrer');
          setAbrioEnlace(true);
        }
      }
      if (resp) setCita(resp);
      onActualizada?.(resp);
    } catch (err) {
      const detalle = extraerError(err);
      setError(detalle);
      // Otro usuario cambió la cita (o ya no admite la transición): se recarga para mostrar su estado real.
      if (detalle.status === 409 || detalle.codigo === 'TRANSICION_INVALIDA') onActualizada?.();
    } finally {
      setEnCurso(null);
      setPendiente(null);
      setMotivo('');
    }
  }

  async function aceptar(accion) {
    setError(null);
    const confirmado = await confirmar({
      titulo: 'Aceptar solicitud',
      descripcion: 'La cita quedará confirmada y ocupará el horario del veterinario.',
      resumen: [
        { etiqueta: 'Mascota', valor: [cita.mascota?.nombre, cita.mascota?.especie].filter(Boolean).join(' · ') },
        { etiqueta: 'Servicio', valor: cita.servicio?.nombre },
        { etiqueta: 'Fecha y hora', valor: fechaHora(cita.fechaHora) },
        { etiqueta: 'Veterinario', valor: cita.veterinario?.nombre },
      ],
      textoConfirmar: 'Aceptar solicitud',
    });
    if (!confirmado) return;

    setEnCurso(accion.clave);
    try {
      const resp = await aceptarSolicitud(cita.id);
      toast.exito(MENSAJES_EXITO.aceptar);
      if (resp) setCita(resp);
      onActualizada?.(resp);
    } catch (err) {
      const info = describirErrorAceptar(extraerError(err));
      setError({ mensaje: info.texto, tipo: info.tipo });
      // El estado real cambió (horario ocupado, vencida, ya respondida): se recarga para mostrarlo.
      if (info.recargar) onActualizada?.();
    } finally {
      setEnCurso(null);
    }
  }

  function alRechazada(resp) {
    setRechazando(false);
    toast.exito('Solicitud rechazada. El cliente verá el motivo.');
    if (resp) setCita(resp);
    onActualizada?.(resp);
  }

  function alPulsar(accion) {
    if (accion.clave === 'aceptar') {
      aceptar(accion);
    } else if (accion.clave === 'rechazar') {
      setError(null);
      setRechazando(true);
    } else if (CON_CONFIRMACION.has(accion.clave)) {
      setError(null);
      setPendiente(accion);
    } else {
      ejecutar(accion);
    }
  }

  const pie = (
    <>
      <Button variante="secundario" onClick={onCerrar} disabled={enCurso !== null}>
        Cerrar
      </Button>
      {acciones.map((accion) => (
        <Button
          key={accion.clave}
          variante={accion.peligro ? 'peligro' : 'primario'}
          icono={accion.clave === 'iniciarVirtual' ? Video : undefined}
          cargando={enCurso === accion.clave}
          disabled={enCurso !== null}
          onClick={() => alPulsar(accion)}
        >
          {accion.etiqueta}
        </Button>
      ))}
    </>
  );

  return (
    <>
      <Modal abierto titulo="Detalle de la cita" onCerrar={onCerrar} pie={pie} tamano={verHistoria ? 'lg' : 'md'}>
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <ServicioIcon nombre={cita.servicio?.nombreIcono} size={26} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold text-gray-900">{cita.servicio?.nombre ?? 'Cita'}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <EstadoCitaBadge estado={cita.estado} />
                {esVirtual && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-700">
                    <Video size={14} aria-hidden="true" />
                    Videoconsulta
                  </span>
                )}
              </div>
            </div>
          </div>

          {error && <Alert tipo={error.tipo ?? 'error'}>{error.mensaje}</Alert>}

          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Dato etiqueta="Mascota">
              {cita.mascota?.nombre}
              {cita.mascota?.especie && <span className="text-gray-600"> · {cita.mascota.especie}</span>}
            </Dato>
            <Dato etiqueta="Veterinario">{cita.veterinario?.nombre ?? 'Sin asignar'}</Dato>
            <Dato etiqueta="Fecha y hora">
              {fechaLarga(cita.fechaHora)} · {hora(cita.fechaHora)}
              {cita.fechaFin && ` – ${hora(cita.fechaFin)}`}
            </Dato>
            <Dato etiqueta="Modalidad">{esVirtual ? 'Virtual' : 'Presencial'}</Dato>
            {cita.servicio?.duracionMin ? <Dato etiqueta="Duración">{duracion(cita.servicio.duracionMin)}</Dato> : null}
            {cita.motivo ? <Dato etiqueta="Motivo de la consulta">{cita.motivo}</Dato> : null}
            {cita.origen ? (
              <Dato etiqueta="Origen">{cita.origen === 'CLINICA' ? 'Programada por la clínica' : 'Solicitada por el cliente'}</Dato>
            ) : null}
            {cita.estado === 'RECHAZADA' && cita.motivoRechazo ? (
              <Dato etiqueta="Motivo del rechazo">{cita.motivoRechazo}</Dato>
            ) : null}
            {cita.estado === 'RECHAZADA' && cita.respondidaEn ? (
              <Dato etiqueta="Rechazada el">{fechaHora(cita.respondidaEn)}</Dato>
            ) : null}
            {cita.estado === 'CANCELADA' && cita.motivoCancelacion ? (
              <Dato etiqueta="Motivo de la cancelación">{cita.motivoCancelacion}</Dato>
            ) : null}
          </dl>

          {enlace && (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
              <a
                href={enlace}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-primary underline underline-offset-2"
              >
                <ExternalLink size={16} aria-hidden="true" />
                Abrir la videoconsulta
              </a>
              {abrioEnlace && (
                <p className="mt-1 text-gray-600">Si no se abrió una pestaña nueva, usa este enlace.</p>
              )}
            </div>
          )}

          {verHistoria && (
            <div className="border-t border-gray-200 pt-4">
              <h3 className="mb-3 text-base font-semibold text-gray-900">Historia clínica</h3>
              <HistoriaPanel cita={cita} soloLectura={usuario?.rol !== ROLES.VETERINARIO} />
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        abierto={pendiente !== null}
        titulo={pendiente?.clave === 'cancelar' ? 'Cancelar cita' : 'Marcar como no asistió'}
        mensaje={
          pendiente?.clave === 'cancelar'
            ? `¿Seguro que quieres cancelar la cita de ${cita.mascota?.nombre ?? 'la mascota'}?`
            : `¿Confirmas que ${cita.mascota?.nombre ?? 'la mascota'} no asistió a la cita?`
        }
        textoConfirmar={pendiente?.clave === 'cancelar' ? 'Sí, cancelar cita' : 'Sí, no asistió'}
        peligro
        cargando={enCurso !== null}
        onConfirmar={() => pendiente && ejecutar(pendiente)}
        onCancelar={() => {
          setPendiente(null);
          setMotivo('');
        }}
      >
        {pendiente?.clave === 'cancelar' && (
          <Field id="motivo-cancelacion" etiqueta="Motivo (opcional)" className="mt-3">
            <Textarea value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} />
          </Field>
        )}
      </ConfirmDialog>

      <RechazoDialog
        cita={rechazando ? cita : null}
        onCerrar={() => setRechazando(false)}
        onRechazada={alRechazada}
        onDesactualizada={() => onActualizada?.()}
      />
      {dialogo}
    </>
  );
}

/**
 * Hoja de detalle de una cita con las acciones que permite el estado y el rol del usuario
 * (accionesDisponibles). Se monta solo mientras hay una cita seleccionada (`cita` no nula), así su
 * estado interno se reinicia en cada apertura.
 *
 * Props: cita, onCerrar, onActualizada(citaActualizada?) — se llama tras cada acción con la cita
 * devuelta por la API (o sin argumento si hay que recargar por un conflicto de estado).
 */
export default function CitaDetalle({ cita, onCerrar, onActualizada }) {
  if (!cita) return null;
  return <Contenido key={cita.id} cita={cita} onCerrar={onCerrar} onActualizada={onActualizada} />;
}
