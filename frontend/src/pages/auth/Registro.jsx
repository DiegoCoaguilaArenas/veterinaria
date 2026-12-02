import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Field from '../../components/ui/Field';
import Input from '../../components/ui/Input';
import PageHeader from '../../components/ui/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useMutation } from '../../hooks/useMutation';
import { rutaInicio, volverSeguro } from '../../utils/roles';

const CAMPOS = ['nombre', 'email', 'password', 'confirmar', 'telefono'];
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Mismos límites que el backend (auth.schema.js).
function validar({ nombre, email, password, confirmar, telefono }) {
  const errores = {};
  const n = nombre.trim();
  if (n.length < 2) errores.nombre = 'Escribe tu nombre (mínimo 2 caracteres).';
  else if (n.length > 100) errores.nombre = 'El nombre admite como máximo 100 caracteres.';

  if (!email.trim()) errores.email = 'Escribe tu correo electrónico.';
  else if (!RE_EMAIL.test(email.trim())) errores.email = 'El correo electrónico no es válido.';

  if (password.length < 8) errores.password = 'La contraseña debe tener al menos 8 caracteres.';
  else if (password.length > 72) errores.password = 'La contraseña admite como máximo 72 caracteres.';

  if (!errores.password && confirmar !== password) errores.confirmar = 'Las contraseñas no coinciden.';

  const t = telefono.trim();
  if (t && (t.length < 6 || t.length > 30)) errores.telefono = 'El teléfono debe tener entre 6 y 30 caracteres.';
  return errores;
}

/** Registro de clientes (dueños de mascotas). Deja la sesión iniciada y redirige como el login. */
export default function Registro() {
  const { registrar } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [valores, setValores] = useState({ nombre: '', email: '', password: '', confirmar: '', telefono: '' });
  const [erroresLocales, setErroresLocales] = useState({});
  const refs = {
    nombre: useRef(null),
    email: useRef(null),
    password: useRef(null),
    confirmar: useRef(null),
    telefono: useRef(null),
  };

  const { ejecutar, enviando, error, erroresCampo, limpiar } = useMutation(registrar, {
    mensajeExito: 'Tu cuenta fue creada. ¡Bienvenido a Clinipet!',
  });
  const { confirmar, dialogo } = useConfirmacion();

  const volver = volverSeguro(params.get('volver'));

  // 409 EMAIL_DUPLICADO se muestra bajo el campo del correo.
  const errorEmailDuplicado = error?.codigo === 'EMAIL_DUPLICADO' ? error.mensaje : undefined;
  const errores = { ...erroresCampo, ...(errorEmailDuplicado ? { email: errorEmailDuplicado } : {}), ...erroresLocales };
  const erroresSueltos = Object.entries(erroresCampo)
    .filter(([campo]) => !CAMPOS.includes(campo))
    .map(([, mensaje]) => mensaje);
  const mensajeAlerta =
    error && error.codigo !== 'VALIDATION_ERROR' && error.codigo !== 'EMAIL_DUPLICADO'
      ? error.mensaje
      : erroresSueltos.join(' ') || null;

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

    if (enviando) return;
    const nombre = valores.nombre.trim();
    const email = valores.email.trim();
    const telefono = valores.telefono.trim();
    const acepta = await confirmar({
      titulo: 'Confirma tus datos',
      descripcion: 'Revisa que tus datos estén bien antes de crear la cuenta.',
      resumen: [
        { etiqueta: 'Nombre', valor: nombre },
        { etiqueta: 'Correo electrónico', valor: email },
        { etiqueta: 'Teléfono', valor: telefono || 'No indicado' },
        { etiqueta: 'Contraseña', valor: 'Contraseña definida' },
      ],
      aviso:
        'Usaremos estos datos para crear tu cuenta. Cuando reserves una cita, la clínica elegida podrá verlos para gestionarla.',
      textoConfirmar: 'Crear cuenta',
    });
    if (!acepta) return;

    const { ok, data: usuario } = await ejecutar({
      nombre,
      email,
      password: valores.password,
      telefono: telefono || undefined,
    });
    if (ok) navigate(volver ?? rutaInicio(usuario), { replace: true });
  }

  return (
    <Card>
      <PageHeader titulo="Crear cuenta" descripcion="Regístrate para reservar citas y gestionar a tus mascotas." />

      {mensajeAlerta && (
        <Alert tipo="error" className="mb-4">
          {mensajeAlerta}
        </Alert>
      )}

      <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
        <Field id="nombre" etiqueta="Nombre completo" error={errores.nombre} requerido>
          <Input ref={refs.nombre} autoComplete="name" value={valores.nombre} onChange={cambiar('nombre')} />
        </Field>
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
        <Field id="password" etiqueta="Contraseña" ayuda="Mínimo 8 caracteres." error={errores.password} requerido>
          <Input
            ref={refs.password}
            type="password"
            autoComplete="new-password"
            value={valores.password}
            onChange={cambiar('password')}
          />
        </Field>
        <Field id="confirmar" etiqueta="Repite la contraseña" error={errores.confirmar} requerido>
          <Input
            ref={refs.confirmar}
            type="password"
            autoComplete="new-password"
            value={valores.confirmar}
            onChange={cambiar('confirmar')}
          />
        </Field>
        <Field id="telefono" etiqueta="Teléfono (opcional)" error={errores.telefono}>
          <Input
            ref={refs.telefono}
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            value={valores.telefono}
            onChange={cambiar('telefono')}
          />
        </Field>
        <Button type="submit" cargando={enviando} className="w-full">
          Crear cuenta
        </Button>
      </form>

      <p className="mt-5 text-center text-sm text-gray-600">
        ¿Ya tienes cuenta?{' '}
        <Link
          to={volver ? `/login?volver=${encodeURIComponent(volver)}` : '/login'}
          className="inline-flex min-h-[44px] items-center font-semibold text-primary underline"
        >
          Inicia sesión
        </Link>
      </p>

      {dialogo}
    </Card>
  );
}
