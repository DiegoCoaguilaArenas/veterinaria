import { useState } from 'react';
import { Star } from 'lucide-react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Modal from '../ui/Modal';
import Textarea from '../ui/Textarea';
import { useMutation } from '../../hooks/useMutation';
import { actualizarResena, crearResena, eliminarResena } from '../../services/resenaService';

const ID_FORM = 'resena-form';
const COMENTARIO_MAX = 500;

function Formulario({ cita, resena, onCerrar, onGuardada }) {
  const [calificacion, setCalificacion] = useState(resena?.calificacion ?? 0);
  const [comentario, setComentario] = useState(resena?.comentario ?? '');
  const [falta, setFalta] = useState(false);
  const guardar = useMutation(
    (datos) => (resena ? actualizarResena(resena.id, datos) : crearResena({ citaId: cita.id, ...datos })),
    { mensajeExito: resena ? 'Reseña actualizada' : '¡Gracias por tu reseña!', onExito: onGuardada },
  );
  const borrar = useMutation(() => eliminarResena(resena.id), { mensajeExito: 'Reseña eliminada', onExito: onGuardada });
  const ocupado = guardar.enviando || borrar.enviando;
  const error = guardar.error || borrar.error;

  function enviar(e) {
    e.preventDefault();
    if (!calificacion) {
      setFalta(true);
      return;
    }
    guardar.ejecutar({ calificacion, comentario: comentario.trim() || null });
  }

  return (
    <Modal
      abierto
      titulo={resena ? 'Editar tu reseña' : `Califica a ${cita.clinica?.nombre ?? 'la clínica'}`}
      onCerrar={ocupado ? undefined : onCerrar}
      cerrarAlClickFuera={false}
      pie={
        <>
          {resena && (
            <Button variante="fantasma" className="mr-auto text-red-700 hover:bg-red-50" cargando={borrar.enviando} onClick={() => borrar.ejecutar()}>
              Borrar reseña
            </Button>
          )}
          <Button variante="secundario" onClick={onCerrar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button type="submit" form={ID_FORM} cargando={guardar.enviando}>
            {resena ? 'Guardar cambios' : 'Publicar reseña'}
          </Button>
        </>
      }
    >
      <form id={ID_FORM} noValidate onSubmit={enviar} className="flex flex-col gap-4">
        {error && <Alert tipo="error">{error.mensaje}</Alert>}
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-gray-800">
            Calificación <span aria-hidden="true" className="text-red-600">*</span>
          </legend>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="cursor-pointer rounded-lg p-1 focus-within:outline focus-within:outline-2 focus-within:outline-primary">
                <input
                  type="radio"
                  name="calificacion"
                  value={n}
                  checked={calificacion === n}
                  onChange={() => {
                    setCalificacion(n);
                    setFalta(false);
                  }}
                  className="sr-only"
                  aria-label={`${n} ${n === 1 ? 'estrella' : 'estrellas'}`}
                />
                <Star size={32} aria-hidden="true" className={n <= calificacion ? 'fill-current text-amber-600' : 'text-gray-300'} />
              </label>
            ))}
          </div>
          {falta && (
            <p role="alert" className="mt-1 text-sm text-red-700">
              Elige de 1 a 5 estrellas.
            </p>
          )}
        </fieldset>
        <Field id="resena-comentario" etiqueta="Comentario" ayuda={`Opcional. Se publica con tu nombre abreviado. ${comentario.length}/${COMENTARIO_MAX}`}>
          <Textarea rows={3} maxLength={COMENTARIO_MAX} value={comentario} onChange={(e) => setComentario(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}

/** Calificar una cita completada (o editar/borrar la reseña propia). `cita` = null cierra el diálogo. */
export default function ResenaForm({ cita, resena = null, onCerrar, onGuardada }) {
  if (!cita) return null;
  return <Formulario key={cita.id} cita={cita} resena={resena} onCerrar={onCerrar} onGuardada={onGuardada} />;
}
