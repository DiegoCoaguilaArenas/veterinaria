import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Field from '../../components/ui/Field';
import Input from '../../components/ui/Input';
import PageHeader from '../../components/ui/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { useMutation } from '../../hooks/useMutation';
import { rutaInicio, volverSeguro } from '../../utils/roles';

const CAMPOS = ['email', 'password'];
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validar({ email, password }) {
  const errores = {};
  if (!email.trim()) errores.email = 'Escribe tu correo electrónico.';
  else if (!RE_EMAIL.test(email.trim())) errores.email = 'El correo electrónico no es válido.';
  if (!password) errores.password = 'Escribe tu contraseña.';
  return errores;
}

/** Inicio de sesión. Tras entrar vuelve a `?volver=` (si es una ruta interna segura) o va al inicio del rol. */
export default function Login() {
  const { login, avisoSesion } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();

  const [valores, setValores] = useState({ email: '', password: '' });
  const [erroresLocales, setErroresLocales] = useState({});
  const refs = { email: useRef(null), password: useRef(null) };

  const { ejecutar, enviando, error, erroresCampo, limpiar } = useMutation((email, password) => login(email, password));

  const volver = volverSeguro(params.get('volver'));
  const errores = { ...erroresCampo, ...erroresLocales };
  // Errores de validación del servidor que no corresponden a ningún input (p. ej. "(raíz)") van a la alerta.
  const erroresSueltos = Object.entries(erroresCampo)
    .filter(([campo]) => !CAMPOS.includes(campo))
    .map(([, mensaje]) => mensaje);
  const mensajeAlerta = error && error.codigo !== 'VALIDATION_ERROR' ? error.mensaje : erroresSueltos.join(' ') || null;
  const aviso = avisoSesion ?? location.state?.aviso ?? null;

  function cambiar(campo) {
    return (evento) => {
      setValores((previos) => ({ ...previos, [campo]: evento.target.value }));
      setErroresLocales((previos) => (previos[campo] ? { ...previos, [campo]: undefined } : previos));
      if (error) limpiar();
    };
  }

  async function enviar(evento) {
    evento.preventDefault();
    const locales = validar(valores);
    setErroresLocales(locales);
    const primero = CAMPOS.find((c) => locales[c]);
    if (primero) {
      refs[primero].current?.focus();
      return;
    }

    const { ok, data: usuario } = await ejecutar(valores.email.trim(), valores.password);
    if (ok) navigate(volver ?? rutaInicio(usuario), { replace: true });
  }

  return (
    <Card>
      <PageHeader titulo="Iniciar sesión" descripcion="Accede a tus citas y a tus mascotas." />

      <div aria-live="polite">{aviso && <Alert tipo="aviso" className="mb-4">{aviso}</Alert>}</div>
      {mensajeAlerta && (
        <Alert tipo="error" className="mb-4">
          {mensajeAlerta}
        </Alert>
      )}

      <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
        <Field id="email" etiqueta="Correo electrónico" error={errores.email} requerido>
          <Input
            ref={refs.email}
            type="email"
            autoComplete="email"
            inputMode="email"
            value={valores.email}
            onChange={cambiar('email')}
          />
        </Field>
        <Field id="password" etiqueta="Contraseña" error={errores.password} requerido>
          <Input
            ref={refs.password}
            type="password"
            autoComplete="current-password"
            value={valores.password}
            onChange={cambiar('password')}
          />
        </Field>
        <Button type="submit" cargando={enviando} className="w-full">
          Iniciar sesión
        </Button>
      </form>

      <p className="mt-5 text-center text-sm text-gray-600">
        ¿Aún no tienes cuenta?{' '}
        <Link
          to={volver ? `/registro?volver=${encodeURIComponent(volver)}` : '/registro'}
          className="inline-flex min-h-[44px] items-center font-semibold text-primary underline"
        >
          Regístrate
        </Link>
      </p>
    </Card>
  );
}
