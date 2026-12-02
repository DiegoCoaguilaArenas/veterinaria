import { useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useMutation } from '../../hooks/useMutation';
import { actualizarMascota, crearMascota } from '../../services/mascotaService';
import { hoyLocal } from '../../utils/fecha';

const CAMPOS = ['nombre', 'especie', 'raza', 'fechaNacimiento'];
const ESPECIES_SUGERIDAS = ['Perro', 'Gato', 'Ave', 'Conejo', 'Hámster', 'Tortuga'];

function valoresIniciales(mascota) {
  return {
    nombre: mascota?.nombre ?? '',
    especie: mascota?.especie ?? '',
    raza: mascota?.raza ?? '',
    fechaNacimiento: mascota?.fechaNacimiento ? String(mascota.fechaNacimiento).slice(0, 10) : '',
  };
}

/** `2020-03-05` -> `05/03/2020` (solo para mostrar). */
function textoFecha(iso) {
  if (!iso) return 'No indicada';
  const [anio, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${anio}`;
}

function validar(valores) {
  const errores = {};
  const nombre = valores.nombre.trim();
  const especie = valores.especie.trim();
  if (!nombre) errores.nombre = 'Escribe el nombre de tu mascota.';
  else if (nombre.length > 80) errores.nombre = 'El nombre admite hasta 80 caracteres.';
  if (!especie) errores.especie = 'Indica la especie (perro, gato...).';
  else if (especie.length < 2) errores.especie = 'La especie debe tener al menos 2 caracteres.';
  else if (especie.length > 40) errores.especie = 'La especie admite hasta 40 caracteres.';
  if (valores.raza.trim().length > 80) errores.raza = 'La raza admite hasta 80 caracteres.';
  if (valores.fechaNacimiento && valores.fechaNacimiento > hoyLocal()) {
    errores.fechaNacimiento = 'La fecha de nacimiento no puede ser futura.';
  }
  return errores;
}

/**
 * Formulario de mascota (alta y edición). Con `mascota` edita con PUT completo: se envían SIEMPRE los cuatro
 * campos y `raza` / `fechaNacimiento` vacíos viajan como `null` (el PUT reemplaza el recurso).
 * `onGuardado(mascota)` recibe la mascota devuelta por la API; `onCancelar` cierra el contenedor (p. ej. un Modal).
 */
export default function MascotaForm({ mascota = null, onGuardado, onCancelar }) {
  const editando = Boolean(mascota);
  const [valores, setValores] = useState(() => valoresIniciales(mascota));
  const [erroresLocales, setErroresLocales] = useState({});

  const { ejecutar, enviando, error, erroresCampo, limpiar } = useMutation(
    (payload) => (editando ? actualizarMascota(mascota.id, payload) : crearMascota(payload)),
    { mensajeExito: editando ? 'Mascota actualizada' : 'Mascota registrada' },
  );

  const { confirmar, dialogo } = useConfirmacion();

  // Los errores locales tienen prioridad; los del servidor se muestran bajo el input de su campo.
  const errores = { ...erroresCampo, ...erroresLocales };
  const sinInput = Object.entries(erroresCampo).filter(([campo]) => !CAMPOS.includes(campo));
  const errorGeneral = error && error.codigo !== 'VALIDATION_ERROR' ? error.mensaje : null;

  function cambiar(campo) {
    return (evento) => {
      const valor = evento.target.value;
      setValores((v) => ({ ...v, [campo]: valor }));
      setErroresLocales(({ [campo]: _descartado, ...resto }) => resto);
      if (error) limpiar();
    };
  }

  async function alEnviar(evento) {
    evento.preventDefault();
    const locales = validar(valores);
    setErroresLocales(locales);
    if (Object.keys(locales).length > 0) return;

    const payload = {
      nombre: valores.nombre.trim(),
      especie: valores.especie.trim(),
      raza: valores.raza.trim() || null,
      fechaNacimiento: valores.fechaNacimiento || null,
    };
    if (enviando) return;
    const acepta = await confirmar({
      titulo: editando ? 'Guardar cambios de la mascota' : 'Registrar la mascota',
      descripcion: editando
        ? 'Se actualizarán los datos de tu mascota con lo que escribiste.'
        : 'Se añadirá esta mascota a tu cuenta con los datos que escribiste.',
      resumen: [
        { etiqueta: 'Nombre', valor: payload.nombre },
        { etiqueta: 'Especie', valor: payload.especie },
        { etiqueta: 'Raza', valor: payload.raza ?? 'No indicada' },
        { etiqueta: 'Fecha de nacimiento', valor: textoFecha(payload.fechaNacimiento) },
      ],
      aviso: 'La clínica donde reserves una cita podrá ver estos datos para atender a tu mascota.',
      textoConfirmar: editando ? 'Guardar cambios' : 'Registrar mascota',
    });
    if (!acepta) return;

    const { ok, data } = await ejecutar(payload);
    if (ok) onGuardado?.(data);
  }

  return (
    <>
    <form noValidate onSubmit={alEnviar} aria-label={editando ? 'Editar mascota' : 'Nueva mascota'} className="flex flex-col gap-4">
      {errorGeneral && <Alert tipo="error">{errorGeneral}</Alert>}
      {sinInput.length > 0 && (
        <Alert tipo="error" titulo="Revisa los datos">
          <ul className="list-disc pl-4">
            {sinInput.map(([campo, mensaje]) => (
              <li key={campo}>{mensaje}</li>
            ))}
          </ul>
        </Alert>
      )}

      <Field id="mascota-nombre" etiqueta="Nombre" error={errores.nombre} requerido>
        <Input value={valores.nombre} onChange={cambiar('nombre')} maxLength={80} autoComplete="off" data-autofocus />
      </Field>

      <Field id="mascota-especie" etiqueta="Especie" error={errores.especie} requerido ayuda="Por ejemplo: perro, gato, ave.">
        <Input value={valores.especie} onChange={cambiar('especie')} maxLength={40} list="mascota-especies" autoComplete="off" />
      </Field>
      <datalist id="mascota-especies">
        {ESPECIES_SUGERIDAS.map((e) => (
          <option key={e} value={e} />
        ))}
      </datalist>

      <Field id="mascota-raza" etiqueta="Raza (opcional)" error={errores.raza}>
        <Input value={valores.raza} onChange={cambiar('raza')} maxLength={80} autoComplete="off" />
      </Field>

      <Field id="mascota-nacimiento" etiqueta="Fecha de nacimiento (opcional)" error={errores.fechaNacimiento}>
        <Input type="date" value={valores.fechaNacimiento} onChange={cambiar('fechaNacimiento')} max={hoyLocal()} />
      </Field>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancelar && (
          <Button variante="secundario" onClick={onCancelar} disabled={enviando}>
            Cancelar
          </Button>
        )}
        <Button type="submit" cargando={enviando}>
          {editando ? 'Guardar cambios' : 'Registrar mascota'}
        </Button>
      </div>
    </form>
    {dialogo}
    </>
  );
}
