import { useId, useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Modal from '../ui/Modal';
import Textarea from '../ui/Textarea';

export const MOTIVO_MIN = 5;
export const MOTIVO_MAX = 500;

function Formulario({ titulo, descripcion, etiqueta, textoConfirmar, onConfirmar, onCerrar }) {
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
      setErrorCampo(largo === 0 ? 'Escribe el motivo: el cliente lo verá.' : `El motivo debe tener al menos ${MOTIVO_MIN} caracteres.`);
      return;
    }
    setErrorCampo(null);
    setEnviando(true);
    const { ok, error } = await onConfirmar(motivo.trim());
    if (!ok) {
      // Un motivo inválido sale bajo el campo; el resto, como aviso dentro del diálogo.
      if (error?.codigo === 'VALIDATION_ERROR') setErrorCampo(error.mensaje);
      else setErrorEnvio(error?.mensaje ?? 'No se pudo completar la acción.');
      setEnviando(false);
    }
  }

  return (
    <Modal
      abierto
      titulo={titulo}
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
            {textoConfirmar}
          </Button>
        </>
      }
    >
      <form noValidate onSubmit={enviar} className="flex flex-col gap-4">
        <p id={idDescripcion} className="text-sm text-gray-700">
          {descripcion}
        </p>
        {errorEnvio && <Alert tipo="error">{errorEnvio}</Alert>}
        <div>
          <Field id="motivo-pedido" etiqueta={etiqueta} requerido error={errorCampo} ayuda={`Entre ${MOTIVO_MIN} y ${MOTIVO_MAX} caracteres.`}>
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
 * Diálogo para pedir un MOTIVO obligatorio de 5 a 500 caracteres (rechazar un pedido, cancelar uno ya confirmado...). El
 * cliente verá el motivo. Se abre mientras `abierto` sea true y su estado se reinicia en cada apertura.
 * Props: `titulo`, `descripcion`, `etiqueta` (del campo), `textoConfirmar`, `onCerrar()` y
 * `onConfirmar(motivo)` -> `Promise<{ ok, error }>` (si `ok` es false el diálogo sigue abierto y muestra el error).
 */
export default function MotivoDialog({ abierto, titulo, descripcion, etiqueta = 'Motivo', textoConfirmar = 'Confirmar', onConfirmar, onCerrar }) {
  if (!abierto) return null;
  return <Formulario titulo={titulo} descripcion={descripcion} etiqueta={etiqueta} textoConfirmar={textoConfirmar} onConfirmar={onConfirmar} onCerrar={onCerrar} />;
}
