import { useId, useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Modal from '../ui/Modal';
import Textarea from '../ui/Textarea';
import { detallesPorCampo, extraerError } from '../../services/api';
import { rechazarSolicitud } from '../../services/citaService';
import { fechaHora } from '../../utils/formato';
import { describirErrorRechazo } from './mensajes';

export const MOTIVO_MIN = 5;
export const MOTIVO_MAX = 500;

function Formulario({ cita, onCerrar, onRechazada, onDesactualizada }) {
  const idDescripcion = useId();
  const [motivo, setMotivo] = useState('');
  const [errorCampo, setErrorCampo] = useState(null);
  const [errorEnvio, setErrorEnvio] = useState(null);
  const [enviando, setEnviando] = useState(false);

  const largo = motivo.trim().length;

  async function enviar(evento) {
    evento?.preventDefault();
    if (enviando) return;
    setErrorEnvio(null);
    if (largo < MOTIVO_MIN) {
      setErrorCampo(
        largo === 0
          ? 'Escribe el motivo del rechazo: el cliente lo verá.'
          : `El motivo debe tener al menos ${MOTIVO_MIN} caracteres.`,
      );
      return;
    }
    setErrorCampo(null);
    setEnviando(true);
    try {
      const actualizada = await rechazarSolicitud(cita.id, motivo.trim());
      onRechazada?.(actualizada);
    } catch (err) {
      const detalle = extraerError(err);
      const textoCampo = detalle.codigo === 'VALIDATION_ERROR' ? detallesPorCampo(detalle.detalles).motivoRechazo : null;
      if (textoCampo) {
        setErrorCampo(textoCampo);
      } else {
        const info = describirErrorRechazo(detalle);
        setErrorEnvio(info);
        if (info.recargar) onDesactualizada?.();
      }
      setEnviando(false);
    }
  }

  const resumen = `${cita.mascota?.nombre ?? 'La mascota'} · ${cita.servicio?.nombre ?? 'Cita'} · ${fechaHora(cita.fechaHora)}`;

  return (
    <Modal
      abierto
      titulo="Rechazar solicitud"
      tamano="sm"
      onCerrar={enviando ? undefined : onCerrar}
      cerrarAlClickFuera={!enviando}
      descripcionId={idDescripcion}
      pie={
        <>
          <Button variante="secundario" onClick={onCerrar} disabled={enviando}>
            Volver
          </Button>
          <Button variante="peligro" onClick={enviar} cargando={enviando}>
            Rechazar solicitud
          </Button>
        </>
      }
    >
      <form noValidate onSubmit={enviar} className="flex flex-col gap-4">
        <p id={idDescripcion} className="text-sm text-gray-700">
          Vas a rechazar la solicitud de <strong>{resumen}</strong>. El cliente verá el motivo que escribas.
        </p>

        {errorEnvio && <Alert tipo={errorEnvio.tipo}>{errorEnvio.texto}</Alert>}

        <div>
          <Field
            id="motivo-rechazo"
            etiqueta="Motivo del rechazo"
            requerido
            error={errorCampo}
            ayuda={`Entre ${MOTIVO_MIN} y ${MOTIVO_MAX} caracteres. Por ejemplo: «Ese día no atendemos a domicilio».`}
          >
            <Textarea
              rows={4}
              maxLength={MOTIVO_MAX}
              value={motivo}
              data-autofocus
              onChange={(e) => {
                setMotivo(e.target.value);
                if (errorCampo) setErrorCampo(null);
              }}
            />
          </Field>
          <p className="mt-1 text-right text-xs text-gray-600" aria-hidden="true">
            {motivo.length}/{MOTIVO_MAX}
          </p>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Diálogo para rechazar una solicitud (cita PENDIENTE) con un motivo OBLIGATORIO de 5 a 500 caracteres.
 * Llama a `rechazarSolicitud(cita.id, motivo)`; el cliente verá el motivo.
 *
 * Props:
 *  - `cita`: la solicitud a rechazar; el diálogo está abierto mientras no sea nula (su estado se reinicia en cada apertura).
 *  - `onCerrar()`: «Volver», Esc o clic fuera (no se puede cerrar mientras se envía).
 *  - `onRechazada(citaActualizada)`: el rechazo se guardó (quien llama muestra el toast y recarga).
 *  - `onDesactualizada()`: el servidor dijo que la solicitud ya cambió (409/404): conviene recargar la lista.
 * Errores: el motivo inválido sale bajo el campo; el resto (409, 404, red) como aviso dentro del diálogo.
 */
export default function RechazoDialog({ cita, onCerrar, onRechazada, onDesactualizada }) {
  if (!cita) return null;
  return <Formulario key={cita.id} cita={cita} onCerrar={onCerrar} onRechazada={onRechazada} onDesactualizada={onDesactualizada} />;
}
