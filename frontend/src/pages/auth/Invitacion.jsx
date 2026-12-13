import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { nombreRol } from '../../components/superadmin/PermisosPorRol';
import Alert from '../../components/ui/Alert';
import Button, { claseBoton } from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Field from '../../components/ui/Field';
import Input from '../../components/ui/Input';
import PageHeader from '../../components/ui/PageHeader';
import Skeleton from '../../components/ui/Skeleton';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { aceptarInvitacion, consultarInvitacion } from '../../services/plataformaService';

const PASSWORD_MIN = 8;

/** Mensaje según por qué no sirve el enlace. */
function textoEnlaceInvalido(error) {
  if (error.codigo === 'INVITACION_EXPIRADA') return 'Esta invitación venció. Pide a quien te invitó que cree una nueva.';
  if (error.codigo === 'INVITACION_NO_ENCONTRADA' || error.codigo === 'VALIDATION_ERROR') {
    return 'Esta invitación no existe o ya se usó.';
  }
  return error.mensaje;
}

function FormularioContrasena({ token, invitacion, onCreada }) {
  const [password, setPassword] = useState('');
  const [repetida, setRepetida] = useState('');
  const [errores, setErrores] = useState({});
  const aceptar = useMutation((clave) => aceptarInvitacion(token, clave), { onExito: onCreada });

  function enviar(e) {
    e.preventDefault();
    const nuevos = {};
    if (password.length < PASSWORD_MIN) nuevos.password = `Usa al menos ${PASSWORD_MIN} caracteres.`;
    if (repetida !== password) nuevos.repetida = 'Las contraseñas no coinciden.';
    setErrores(nuevos);
    if (Object.keys(nuevos).length === 0) aceptar.ejecutar(password);
  }

  return (
    <form noValidate onSubmit={enviar} aria-label="Crear tu cuenta" className="flex flex-col gap-4">
      {aceptar.error && <Alert tipo="error">{textoEnlaceInvalido(aceptar.error)}</Alert>}
      <p className="text-sm text-gray-700">
        <strong>{invitacion.nombre}</strong>, te invitaron como <strong>{nombreRol(invitacion.rol)}</strong>. Vas a entrar con{' '}
        <strong>{invitacion.email}</strong>.
      </p>
      <Field id="invitacion-password" etiqueta="Contraseña" requerido error={errores.password} ayuda={`Al menos ${PASSWORD_MIN} caracteres.`}>
        <Input type="password" value={password} maxLength={72} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field id="invitacion-repetida" etiqueta="Repite la contraseña" requerido error={errores.repetida}>
        <Input type="password" value={repetida} maxLength={72} autoComplete="new-password" onChange={(e) => setRepetida(e.target.value)} />
      </Field>
      <Button type="submit" cargando={aceptar.enviando}>
        Crear mi cuenta
      </Button>
    </form>
  );
}

/** Página pública del enlace de invitación (`/invitacion/:token`): la persona elige su contraseña y se crea su cuenta. */
export default function Invitacion() {
  const { token } = useParams();
  const { data, error } = useFetch((signal) => consultarInvitacion(token, { signal }), [token]);
  const [creada, setCreada] = useState(false);

  let contenido;
  if (creada) {
    contenido = (
      <div className="flex flex-col gap-4">
        <Alert tipo="exito">Tu cuenta está lista.</Alert>
        <Link to="/login" className={claseBoton()}>
          Iniciar sesión
        </Link>
      </div>
    );
  } else if (error) {
    contenido = <Alert tipo="error">{textoEnlaceInvalido(error)}</Alert>;
  } else if (!data) {
    contenido = <Skeleton className="h-40 w-full" />;
  } else {
    contenido = <FormularioContrasena token={token} invitacion={data} onCreada={() => setCreada(true)} />;
  }

  return (
    <>
      <PageHeader titulo="Invitación a Clinipet" descripcion="Crea tu cuenta para administrar la plataforma." />
      <Card>{contenido}</Card>
    </>
  );
}
