import { useEffect, useRef, useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Textarea from '../ui/Textarea';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useMutation } from '../../hooks/useMutation';
import { actualizarHistoria, crearHistoria } from '../../services/historiaService';

const MAX_TEXTO = 5000;
const MAX_RESUMEN = 120; // caracteres de cada campo clínico que se muestran en la confirmación
const CAMPOS = ['diagnostico', 'receta', 'observaciones'];

// Mensajes legibles para los errores de reglas de negocio (el resto usa el mensaje del servidor).
const MENSAJES_ERROR = {
  NO_ES_VETERINARIO_ASIGNADO: 'Solo el veterinario asignado a la cita puede registrar o editar su historia clínica.',
  HISTORIA_NO_PERMITIDA: 'La historia clínica solo puede registrarse cuando la cita está en curso o completada.',
  HISTORIA_YA_EXISTE: 'Esta cita ya tiene una historia clínica. Cierra el formulario y vuelve a abrir la cita para editarla.',
  HISTORIA_NO_EDITABLE: 'Ya pasó el plazo de edición (72 horas) de esta historia clínica.',
};

function valoresIniciales(inicial) {
  return {
    diagnostico: inicial?.diagnostico ?? '',
    receta: inicial?.receta ?? '',
    observaciones: inicial?.observaciones ?? '',
  };
}

/** Validación local (espejo de historia.schema.js del backend); devuelve { campo: mensaje }. */
function validar(v) {
  const errores = {};
  const diagnostico = v.diagnostico.trim();
  if (diagnostico.length < 3) errores.diagnostico = 'Escribe el diagnóstico (mínimo 3 caracteres).';
  else if (diagnostico.length > MAX_TEXTO) errores.diagnostico = `El diagnóstico no puede superar ${MAX_TEXTO} caracteres.`;
  if (v.receta.trim().length > MAX_TEXTO) errores.receta = `La receta no puede superar ${MAX_TEXTO} caracteres.`;
  if (v.observaciones.trim().length > MAX_TEXTO) {
    errores.observaciones = `Las observaciones no pueden superar ${MAX_TEXTO} caracteres.`;
  }
  return errores;
}

/** Cuerpo completo (el PUT es un reemplazo): receta y observaciones vacías viajan como null. */
function aPayload(v) {
  return {
    diagnostico: v.diagnostico.trim(),
    receta: v.receta.trim() || null,
    observaciones: v.observaciones.trim() || null,
  };
}

/**
 * Valor breve de un campo clínico para la confirmación: una sola línea, máximo MAX_RESUMEN caracteres. Si se recorta,
 * termina en «…» y un texto solo para lectores de pantalla avisa de que se guardará completo.
 */
function textoBreve(texto, vacio) {
  const limpio = (texto ?? '').replace(/\s+/g, ' ').trim();
  if (!limpio) return vacio;
  if (limpio.length <= MAX_RESUMEN) return limpio;
  return (
    <>
      {limpio.slice(0, MAX_RESUMEN).trimEnd()}…
      <span className="sr-only"> (texto recortado en este resumen; se guardará completo)</span>
    </>
  );
}

/**
 * Formulario de historia clínica (alta y edición), pensado para mostrarse en línea dentro de `HistoriaPanel`.
 * Props:
 *  - modo: 'crear' (POST) | 'editar' (PUT).
 *  - citaId: cita a la que pertenece la historia.
 *  - inicial: historia existente para precargar (en modo editar).
 *  - onGuardado(historia): se llama con la historia devuelta por la API tras guardar.
 *  - onCancelar(): cierra el formulario (si no se pasa, no se muestra «Cancelar»).
 */
export default function HistoriaForm({ inicial = null, onGuardado, onCancelar, citaId, modo = 'crear' }) {
  const editando = modo === 'editar';
  const [valores, setValores] = useState(() => valoresIniciales(inicial));
  const [errores, setErrores] = useState({});
  const refs = useRef({});

  const { ejecutar, enviando, error, erroresCampo, limpiar } = useMutation(
    (payload) => (editando ? actualizarHistoria(citaId, payload) : crearHistoria(citaId, payload)),
    { mensajeExito: editando ? 'Historia clínica actualizada.' : 'Historia clínica registrada.' },
  );

  const { confirmar, dialogo } = useConfirmacion();

  // Al abrirse en línea, el foco va al primer campo.
  useEffect(() => {
    refs.current.diagnostico?.focus();
  }, []);

  function cambiar(campo, valor) {
    setValores((previo) => ({ ...previo, [campo]: valor }));
    setErrores((previo) => (previo[campo] ? { ...previo, [campo]: undefined } : previo));
    if (error) limpiar();
  }

  const errorDe = (campo) => errores[campo] ?? erroresCampo[campo];

  // Lo que no corresponde a ningún campo (reglas de negocio, red, "(raíz)") va a la alerta del formulario.
  const sinCampo = Object.entries(erroresCampo)
    .filter(([campo]) => !CAMPOS.includes(campo))
    .map(([, mensaje]) => mensaje);
  let mensajeGeneral = null;
  if (error) {
    if (error.codigo !== 'VALIDATION_ERROR') mensajeGeneral = MENSAJES_ERROR[error.codigo] ?? error.mensaje;
    else if (sinCampo.length > 0) mensajeGeneral = sinCampo.join(' ');
    else if (Object.keys(erroresCampo).length === 0) mensajeGeneral = error.mensaje;
  }

  async function alEnviar(evento) {
    evento.preventDefault();
    const locales = validar(valores);
    setErrores(locales);
    const primero = CAMPOS.find((c) => locales[c]);
    if (primero) {
      refs.current[primero]?.focus();
      return;
    }
    if (enviando) return;
    const payload = aPayload(valores);
    const acepta = await confirmar({
      titulo: editando ? 'Guardar cambios de la historia clínica' : 'Registrar la historia clínica',
      descripcion: editando
        ? 'Se reemplazarán los datos clínicos de esta cita por los que escribiste.'
        : 'Se guardarán estos datos clínicos en la cita.',
      resumen: [
        { etiqueta: 'Diagnóstico', valor: textoBreve(payload.diagnostico) },
        { etiqueta: 'Receta', valor: textoBreve(payload.receta, 'Sin receta') },
        { etiqueta: 'Observaciones', valor: textoBreve(payload.observaciones, 'Sin observaciones') },
      ],
      aviso:
        'Son datos clínicos sensibles. Podrás editar la historia hasta 72 horas después de registrada, y el cliente la verá cuando la cita esté completada.',
      textoConfirmar: editando ? 'Guardar cambios' : 'Registrar historia',
    });
    if (!acepta) return;

    const { ok, data } = await ejecutar(payload);
    if (ok) onGuardado?.(data);
  }

  const ref = (campo) => (el) => {
    refs.current[campo] = el;
  };

  return (
    <>
    <form
      noValidate
      onSubmit={alEnviar}
      aria-label={editando ? 'Editar historia clínica' : 'Registrar historia clínica'}
      className="flex flex-col gap-4"
    >
      {mensajeGeneral && <Alert tipo="error">{mensajeGeneral}</Alert>}

      <Field id="historia-diagnostico" etiqueta="Diagnóstico" error={errorDe('diagnostico')} requerido>
        <Textarea
          ref={ref('diagnostico')}
          rows={4}
          value={valores.diagnostico}
          maxLength={MAX_TEXTO}
          onChange={(e) => cambiar('diagnostico', e.target.value)}
        />
      </Field>

      <Field id="historia-receta" etiqueta="Receta" error={errorDe('receta')} ayuda="Opcional. Medicamentos, dosis e indicaciones.">
        <Textarea
          ref={ref('receta')}
          rows={4}
          value={valores.receta}
          maxLength={MAX_TEXTO}
          onChange={(e) => cambiar('receta', e.target.value)}
        />
      </Field>

      <Field id="historia-observaciones" etiqueta="Observaciones" error={errorDe('observaciones')} ayuda="Opcional.">
        <Textarea
          ref={ref('observaciones')}
          rows={3}
          value={valores.observaciones}
          maxLength={MAX_TEXTO}
          onChange={(e) => cambiar('observaciones', e.target.value)}
        />
      </Field>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancelar && (
          <Button variante="secundario" onClick={onCancelar} disabled={enviando}>
            Cancelar
          </Button>
        )}
        <Button type="submit" cargando={enviando}>
          {editando ? 'Guardar cambios' : 'Registrar historia'}
        </Button>
      </div>
    </form>
    {dialogo}
    </>
  );
}
