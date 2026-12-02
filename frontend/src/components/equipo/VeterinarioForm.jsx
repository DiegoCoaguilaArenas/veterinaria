import { useRef, useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useMutation } from '../../hooks/useMutation';
import { actualizarVeterinario, crearVeterinario } from '../../services/veterinarioService';

const ID_FORM = 'veterinario-form';
const CAMPOS = ['nombre', 'email', 'telefono', 'password'];
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MENSAJE_EMAIL_DUPLICADO = 'Ya existe una cuenta con ese correo. Usa otro.';

function valoresIniciales(veterinario) {
  return {
    nombre: veterinario?.nombre ?? '',
    email: veterinario?.email ?? '',
    telefono: veterinario?.telefono ?? '',
    password: '',
  };
}

/** Validación local (espejo de veterinario.schema.js del backend); devuelve { campo: mensaje }. */
function validar(v, esEdicion) {
  const errores = {};
  const nombre = v.nombre.trim();
  if (nombre.length < 2) errores.nombre = 'El nombre debe tener al menos 2 caracteres.';
  else if (nombre.length > 100) errores.nombre = 'El nombre no puede superar 100 caracteres.';

  const email = v.email.trim();
  if (!email) errores.email = 'Escribe el correo electrónico.';
  else if (!RE_EMAIL.test(email)) errores.email = 'El correo electrónico no es válido.';

  const telefono = v.telefono.trim();
  if (telefono && (telefono.length < 6 || telefono.length > 30)) {
    errores.telefono = 'El teléfono debe tener entre 6 y 30 caracteres.';
  }

  // Al crear la contraseña es obligatoria; al editar solo se valida si se escribió una.
  if (!esEdicion || v.password !== '') {
    if (v.password.length < 8 || v.password.length > 72) {
      errores.password = 'La contraseña debe tener entre 8 y 72 caracteres.';
    }
  }
  return errores;
}

/**
 * Cuerpo de la petición.
 * - Crear: `telefono` solo si se escribió.
 * - Editar (PUT = reemplazo): SIEMPRE `nombre`, `email` y `telefono` (null si está vacío); `password` solo si se escribió.
 */
function aPayload(v, esEdicion) {
  const payload = { nombre: v.nombre.trim(), email: v.email.trim() };
  const telefono = v.telefono.trim();
  if (esEdicion) payload.telefono = telefono || null;
  else if (telefono) payload.telefono = telefono;
  if (v.password !== '') payload.password = v.password;
  return payload;
}

function Formulario({ veterinario, onCerrar, onGuardado }) {
  const esEdicion = Boolean(veterinario);
  const [valores, setValores] = useState(() => valoresIniciales(veterinario));
  const [errores, setErrores] = useState({});
  const [verPassword, setVerPassword] = useState(false);
  const refs = useRef({});

  const { ejecutar, enviando, error, erroresCampo, limpiar } = useMutation(
    (payload) => (esEdicion ? actualizarVeterinario(veterinario.id, payload) : crearVeterinario(payload)),
    { mensajeExito: esEdicion ? 'Veterinario actualizado.' : 'Veterinario registrado.' },
  );

  const { confirmar, dialogo } = useConfirmacion();

  function cambiar(campo, valor) {
    setValores((previo) => ({ ...previo, [campo]: valor }));
    setErrores((previo) => (previo[campo] ? { ...previo, [campo]: undefined } : previo));
    if (error) limpiar();
  }

  // Un correo repetido (409 EMAIL_DUPLICADO) se muestra bajo el campo email.
  const emailDuplicado = error?.codigo === 'EMAIL_DUPLICADO' ? MENSAJE_EMAIL_DUPLICADO : undefined;
  const errorDe = (campo) => errores[campo] ?? erroresCampo[campo] ?? (campo === 'email' ? emailDuplicado : undefined);

  // Lo que no corresponde a ningún input va a la alerta del formulario.
  const sinCampo = Object.entries(erroresCampo)
    .filter(([campo]) => !CAMPOS.includes(campo))
    .map(([, mensaje]) => mensaje);
  let mensajeGeneral = null;
  if (error && !emailDuplicado) {
    if (error.codigo !== 'VALIDATION_ERROR') mensajeGeneral = error.mensaje;
    else if (sinCampo.length > 0) mensajeGeneral = sinCampo.join(' ');
    else if (Object.keys(erroresCampo).length === 0) mensajeGeneral = error.mensaje;
  }

  async function alEnviar(evento) {
    evento.preventDefault();
    const locales = validar(valores, esEdicion);
    setErrores(locales);
    const primero = CAMPOS.find((c) => locales[c]);
    if (primero) {
      refs.current[primero]?.focus();
      return;
    }
    if (enviando) return;
    const payload = aPayload(valores, esEdicion);
    let textoPassword = 'Sin cambios';
    if (payload.password !== undefined) textoPassword = esEdicion ? 'Se cambiará la contraseña' : 'Contraseña inicial definida';
    const acepta = await confirmar({
      titulo: esEdicion ? 'Guardar cambios del veterinario' : 'Crear la cuenta del veterinario',
      descripcion: esEdicion
        ? 'Se actualizarán los datos de la cuenta de este veterinario.'
        : 'Se creará una cuenta con acceso al panel de tu clínica.',
      resumen: [
        { etiqueta: 'Nombre', valor: payload.nombre },
        { etiqueta: 'Correo electrónico', valor: payload.email },
        { etiqueta: 'Teléfono', valor: payload.telefono ?? 'No indicado' },
        { etiqueta: 'Contraseña', valor: textoPassword },
      ],
      aviso: 'El veterinario usará este correo para iniciar sesión y su nombre aparecerá al reservar citas.',
      textoConfirmar: esEdicion ? 'Guardar cambios' : 'Crear veterinario',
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
    <Modal
      abierto
      titulo={esEdicion ? 'Editar veterinario' : 'Nuevo veterinario'}
      onCerrar={enviando ? undefined : onCerrar}
      cerrarAlClickFuera={false}
      pie={
        <>
          <Button variante="secundario" onClick={onCerrar} disabled={enviando}>
            Cancelar
          </Button>
          <Button type="submit" form={ID_FORM} cargando={enviando}>
            {esEdicion ? 'Guardar cambios' : 'Registrar veterinario'}
          </Button>
        </>
      }
    >
      <form id={ID_FORM} noValidate onSubmit={alEnviar} className="flex flex-col gap-4">
        {mensajeGeneral && <Alert tipo="error">{mensajeGeneral}</Alert>}

        <Field id="veterinario-nombre" etiqueta="Nombre" error={errorDe('nombre')} requerido>
          <Input
            ref={ref('nombre')}
            value={valores.nombre}
            maxLength={100}
            autoComplete="off"
            data-autofocus
            onChange={(e) => cambiar('nombre', e.target.value)}
          />
        </Field>

        <Field id="veterinario-email" etiqueta="Correo electrónico" error={errorDe('email')} requerido>
          <Input
            ref={ref('email')}
            type="email"
            value={valores.email}
            maxLength={254}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => cambiar('email', e.target.value)}
          />
        </Field>

        <Field id="veterinario-telefono" etiqueta="Teléfono" error={errorDe('telefono')} ayuda="Opcional.">
          <Input
            ref={ref('telefono')}
            type="tel"
            value={valores.telefono}
            maxLength={30}
            autoComplete="off"
            onChange={(e) => cambiar('telefono', e.target.value)}
          />
        </Field>

        <div className="flex flex-col gap-2">
          <Field
            id="veterinario-password"
            etiqueta={esEdicion ? 'Nueva contraseña' : 'Contraseña'}
            error={errorDe('password')}
            ayuda={esEdicion ? 'Déjalo vacío para no cambiarla.' : 'Entre 8 y 72 caracteres. El veterinario podrá cambiarla luego.'}
            requerido={!esEdicion}
          >
            <Input
              ref={ref('password')}
              type={verPassword ? 'text' : 'password'}
              value={valores.password}
              maxLength={72}
              autoComplete="new-password"
              onChange={(e) => cambiar('password', e.target.value)}
            />
          </Field>
          <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-gray-700 md:min-h-0">
            <input
              type="checkbox"
              checked={verPassword}
              onChange={(e) => setVerPassword(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 accent-primary"
            />
            Mostrar contraseña
          </label>
        </div>
      </form>
    </Modal>
    {dialogo}
    </>
  );
}

/**
 * Alta y edición de un veterinario en un Modal (solo ADMIN_CLINICA).
 * `veterinario` = null crea; con un veterinario, edita (PUT: siempre nombre, email y telefono; la contraseña
 * solo si se escribe una nueva). Se monta el formulario solo mientras está abierto, así cada apertura
 * empieza limpia y la contraseña nunca se conserva.
 * Props: abierto, veterinario, onCerrar(), onGuardado(veterinario) (tras un éxito; el padre cierra y recarga).
 */
export default function VeterinarioForm({ abierto, veterinario = null, onCerrar, onGuardado }) {
  if (!abierto) return null;
  return <Formulario veterinario={veterinario} onCerrar={onCerrar} onGuardado={onGuardado} />;
}
