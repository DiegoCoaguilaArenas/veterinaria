import { useRef, useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useMutation } from '../../hooks/useMutation';
import { detallesPorCampo } from '../../services/api';
import { cambiarPassword } from '../../services/authService';

const CAMPOS = ['passwordActual', 'passwordNueva', 'confirmacion'];
const VACIO = { passwordActual: '', passwordNueva: '', confirmacion: '' };

/** Validación local (espejo de cambiarPasswordSchema del backend); devuelve { campo: mensaje }. */
function validar(v) {
  const errores = {};
  if (v.passwordActual === '') errores.passwordActual = 'Escribe tu contraseña actual.';
  if (v.passwordNueva.length < 8 || v.passwordNueva.length > 72) {
    errores.passwordNueva = 'La nueva contraseña debe tener entre 8 y 72 caracteres.';
  } else if (v.passwordNueva === v.passwordActual) {
    errores.passwordNueva = 'La nueva contraseña debe ser distinta de la actual.';
  }
  if (v.confirmacion === '') errores.confirmacion = 'Repite la nueva contraseña.';
  else if (v.confirmacion !== v.passwordNueva) errores.confirmacion = 'La confirmación no coincide con la nueva contraseña.';
  return errores;
}

/**
 * Formulario de cambio de contraseña del usuario autenticado (`PATCH /auth/password`, cualquier rol).
 * Pide la contraseña actual, la nueva y su confirmación (solo se valida en el cliente: no viaja al servidor).
 * Los errores por campo del servidor (`passwordActual`, `passwordNueva`) se muestran bajo cada input; al éxito
 * avisa con un toast «Contraseña actualizada» y deja el formulario vacío. Una casilla muestra u oculta los tres campos.
 * Props: onCambiada() (opcional, tras un éxito).
 */
export default function CambiarPasswordForm({ onCambiada }) {
  const [valores, setValores] = useState(VACIO);
  const [errores, setErrores] = useState({});
  const [ver, setVer] = useState(false);
  const refs = useRef({});

  const { ejecutar, enviando, error, erroresCampo, limpiar } = useMutation(cambiarPassword, {
    mensajeExito: 'Contraseña actualizada',
  });

  const { confirmar, dialogo } = useConfirmacion();

  function cambiar(campo, valor) {
    setValores((previo) => ({ ...previo, [campo]: valor }));
    setErrores((previo) => (previo[campo] ? { ...previo, [campo]: undefined } : previo));
    if (error) limpiar();
  }

  const errorDe = (campo) => errores[campo] ?? erroresCampo[campo];

  // Lo que no corresponde a ningún input (red, 401, etc.) va a la alerta del formulario.
  const sinCampo = Object.entries(erroresCampo)
    .filter(([campo]) => !CAMPOS.includes(campo))
    .map(([, mensaje]) => mensaje);
  let mensajeGeneral = null;
  if (error) {
    if (error.codigo !== 'VALIDATION_ERROR') mensajeGeneral = error.mensaje;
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
    const acepta = await confirmar({
      titulo: 'Cambiar tu contraseña',
      descripcion: 'Vas a reemplazar la contraseña de tu cuenta.',
      resumen: [{ etiqueta: 'Contraseña', valor: 'Se cambiará tu contraseña' }],
      aviso: 'Desde ahora iniciarás sesión con la contraseña nueva. Por seguridad, no la mostramos aquí.',
      textoConfirmar: 'Cambiar contraseña',
    });
    if (!acepta) return;

    const { ok, error: fallo } = await ejecutar({ passwordActual: valores.passwordActual, passwordNueva: valores.passwordNueva });
    if (ok) {
      setValores(VACIO);
      setErrores({});
      setVer(false);
      refs.current.passwordActual?.focus();
      onCambiada?.();
    } else {
      // Un error del servidor sobre un campo lleva el foco a ese campo.
      const delServidor = fallo?.codigo === 'VALIDATION_ERROR' ? detallesPorCampo(fallo.detalles) : {};
      const campoServidor = CAMPOS.find((c) => c in delServidor);
      if (campoServidor) refs.current[campoServidor]?.focus();
    }
  }

  const ref = (campo) => (el) => {
    refs.current[campo] = el;
  };
  const tipo = ver ? 'text' : 'password';

  return (
    <>
    <form noValidate onSubmit={alEnviar} aria-label="Cambiar contraseña" className="flex max-w-md flex-col gap-4">
      {mensajeGeneral && <Alert tipo="error">{mensajeGeneral}</Alert>}

      <Field id="password-actual" etiqueta="Contraseña actual" error={errorDe('passwordActual')} requerido>
        <Input
          ref={ref('passwordActual')}
          type={tipo}
          value={valores.passwordActual}
          maxLength={72}
          autoComplete="current-password"
          onChange={(e) => cambiar('passwordActual', e.target.value)}
        />
      </Field>

      <Field
        id="password-nueva"
        etiqueta="Nueva contraseña"
        error={errorDe('passwordNueva')}
        ayuda="Entre 8 y 72 caracteres y distinta de la actual."
        requerido
      >
        <Input
          ref={ref('passwordNueva')}
          type={tipo}
          value={valores.passwordNueva}
          maxLength={72}
          autoComplete="new-password"
          onChange={(e) => cambiar('passwordNueva', e.target.value)}
        />
      </Field>

      <Field id="password-confirmacion" etiqueta="Repite la nueva contraseña" error={errorDe('confirmacion')} requerido>
        <Input
          ref={ref('confirmacion')}
          type={tipo}
          value={valores.confirmacion}
          maxLength={72}
          autoComplete="new-password"
          onChange={(e) => cambiar('confirmacion', e.target.value)}
        />
      </Field>

      <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-gray-700 md:min-h-0">
        <input
          type="checkbox"
          checked={ver}
          onChange={(e) => setVer(e.target.checked)}
          className="h-4 w-4 rounded border-gray-300 accent-primary"
        />
        Mostrar contraseñas
      </label>

      <div>
        <Button type="submit" cargando={enviando}>
          Cambiar contraseña
        </Button>
      </div>
    </form>
    {dialogo}
    </>
  );
}
