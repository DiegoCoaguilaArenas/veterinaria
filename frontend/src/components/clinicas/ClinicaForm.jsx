import { useEffect, useRef, useState } from 'react';
import { LocateFixed } from 'lucide-react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useGeolocalizacion } from '../../hooks/useGeolocalizacion';
import { useMutation } from '../../hooks/useMutation';
import { crearClinica } from '../../services/clinicaService';

/*
 * Alta de una clínica con su administrador inicial (POST /clinicas, cuerpo PLANO y estricto).
 * Las reglas de abajo reflejan las del backend (clinica.schema.js); el servidor sigue siendo la autoridad
 * y sus errores por campo (400, 409 y 422) se pintan bajo el input correspondiente.
 */

const ID_FORM = 'form-clinica';
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUGS_RESERVADOS = ['cercanas', 'mia', 'admin', 'api', 'public', 'docs'];
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RE_COLOR = /^#[0-9A-Fa-f]{6}$/;

const VALORES_INICIALES = {
  nombre: '',
  slug: '',
  direccion: '',
  telefono: '',
  latitud: '',
  longitud: '',
  logoUrl: '',
  colorPrimario: '',
  colorSecundario: '',
  adminNombre: '',
  adminEmail: '',
  adminPassword: '',
  adminTelefono: '',
};

// Orden visual de los campos: sirve para enfocar el primero con error.
const ORDEN_CAMPOS = [
  'nombre',
  'slug',
  'direccion',
  'telefono',
  'latitud',
  'longitud',
  'logoUrl',
  'colorPrimario',
  'colorSecundario',
  'adminNombre',
  'adminEmail',
  'adminPassword',
  'adminTelefono',
];

const entre = (texto, min, max) => texto.length >= min && texto.length <= max;

function numeroEnRango(texto, min, max) {
  if (texto.trim() === '') return 'obligatorio';
  const n = Number(texto.replace(',', '.'));
  if (!Number.isFinite(n) || n < min || n > max) return 'rango';
  return null;
}

function validar(v) {
  const e = {};
  const nombre = v.nombre.trim();
  if (!entre(nombre, 2, 120)) e.nombre = 'El nombre debe tener entre 2 y 120 caracteres.';

  const slug = v.slug.trim().toLowerCase();
  if (slug) {
    if (!entre(slug, 3, 80) || !SLUG_RE.test(slug)) {
      e.slug = 'Usa de 3 a 80 caracteres: minúsculas, números y guiones (sin espacios).';
    } else if (SLUGS_RESERVADOS.includes(slug)) {
      e.slug = 'Ese identificador está reservado por el sistema. Elige otro.';
    }
  }

  if (!entre(v.direccion.trim(), 5, 255)) e.direccion = 'La dirección debe tener entre 5 y 255 caracteres.';

  const telefono = v.telefono.trim();
  if (telefono && !entre(telefono, 6, 30)) e.telefono = 'El teléfono debe tener entre 6 y 30 caracteres.';

  const lat = numeroEnRango(v.latitud, -90, 90);
  if (lat === 'obligatorio') e.latitud = 'Escribe la latitud o usa tu ubicación.';
  else if (lat) e.latitud = 'La latitud debe ser un número entre -90 y 90.';
  const lng = numeroEnRango(v.longitud, -180, 180);
  if (lng === 'obligatorio') e.longitud = 'Escribe la longitud o usa tu ubicación.';
  else if (lng) e.longitud = 'La longitud debe ser un número entre -180 y 180.';

  const logo = v.logoUrl.trim();
  if (logo && !/^https?:\/\/\S+$/i.test(logo)) e.logoUrl = 'La URL debe empezar por http:// o https://.';

  for (const campo of ['colorPrimario', 'colorSecundario']) {
    const color = v[campo].trim();
    if (color && !RE_COLOR.test(color)) e[campo] = 'Usa el formato #RRGGBB, por ejemplo #0F766E.';
  }

  if (!entre(v.adminNombre.trim(), 2, 100)) e.adminNombre = 'El nombre debe tener entre 2 y 100 caracteres.';
  if (!v.adminEmail.trim()) e.adminEmail = 'Escribe el correo del administrador.';
  else if (!RE_EMAIL.test(v.adminEmail.trim())) e.adminEmail = 'El correo electrónico no es válido.';
  if (!entre(v.adminPassword, 8, 72)) e.adminPassword = 'La contraseña debe tener entre 8 y 72 caracteres.';

  const adminTelefono = v.adminTelefono.trim();
  if (adminTelefono && !entre(adminTelefono, 6, 30)) e.adminTelefono = 'El teléfono debe tener entre 6 y 30 caracteres.';
  return e;
}

/** Cuerpo plano de POST /clinicas: los opcionales vacíos se omiten (no se envían como cadena vacía). */
export function construirPayload(v) {
  const payload = {
    nombre: v.nombre.trim(),
    direccion: v.direccion.trim(),
    latitud: Number(v.latitud.replace(',', '.')),
    longitud: Number(v.longitud.replace(',', '.')),
    adminNombre: v.adminNombre.trim(),
    adminEmail: v.adminEmail.trim(),
    adminPassword: v.adminPassword,
  };
  const opcionales = {
    slug: v.slug.trim().toLowerCase(),
    telefono: v.telefono.trim(),
    logoUrl: v.logoUrl.trim(),
    colorPrimario: v.colorPrimario.trim(),
    colorSecundario: v.colorSecundario.trim(),
    adminTelefono: v.adminTelefono.trim(),
  };
  for (const [campo, valor] of Object.entries(opcionales)) {
    if (valor) payload[campo] = valor;
  }
  return payload;
}

// Redondeo a 6 decimales (~11 cm): suficiente y legible en el campo.
const aTexto = (n) => String(Math.round(n * 1e6) / 1e6);

function CampoColor({ id, etiqueta, valor, onCambio, error }) {
  const valido = RE_COLOR.test(valor.trim());
  return (
    <div className="flex items-start gap-2">
      {/* mt-[1.625rem] alinea el selector con la caja de texto (alto de la etiqueta + separación) */}
      <input
        type="color"
        aria-label={`Elegir ${etiqueta.toLowerCase()}`}
        value={valido ? valor.trim() : '#0f766e'}
        onChange={(evento) => onCambio(evento.target.value.toUpperCase())}
        className="mt-[1.625rem] h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-gray-300 bg-white p-1"
      />
      <Field
        id={id}
        etiqueta={etiqueta}
        error={error}
        ayuda="Opcional. Vacío usa el color por defecto."
        className="min-w-0 flex-1"
      >
        <Input
          value={valor}
          onChange={(evento) => onCambio(evento.target.value)}
          placeholder="#0F766E"
          maxLength={7}
          autoComplete="off"
        />
      </Field>
    </div>
  );
}

/**
 * Modal de alta de clínica. Se desmonta al cerrarse: el formulario (y la contraseña) se descartan siempre.
 * Props: abierto, onCerrar(), onCreada({ clinica, admin }) (tras un alta exitosa; el padre decide qué mostrar).
 */
export default function ClinicaForm({ abierto, onCerrar, onCreada }) {
  if (!abierto) return null;
  return <FormularioClinica onCerrar={onCerrar} onCreada={onCreada} />;
}

function FormularioClinica({ onCerrar, onCreada }) {
  const [valores, setValores] = useState(VALORES_INICIALES);
  const [erroresLocales, setErroresLocales] = useState({});
  const [verPassword, setVerPassword] = useState(false);
  const refs = useRef({});
  const geo = useGeolocalizacion();

  const { ejecutar, enviando, error, erroresCampo, limpiar } = useMutation(crearClinica);
  const { confirmar, dialogo } = useConfirmacion();

  const errores = { ...erroresCampo, ...erroresLocales };
  // Errores de validación del servidor sin input propio (p. ej. "(raíz)") y fallos generales van a la alerta.
  const erroresSueltos = Object.entries(erroresCampo)
    .filter(([campo]) => !ORDEN_CAMPOS.includes(campo))
    .map(([, mensaje]) => mensaje);
  const errorCampoServidor =
    error && ['SLUG_DUPLICADO', 'SLUG_RESERVADO'].includes(error.codigo)
      ? { slug: error.mensaje }
      : error?.codigo === 'EMAIL_DUPLICADO'
        ? { adminEmail: 'Ya existe una cuenta con ese correo. Usa otro.' }
        : {};
  const erroresFinales = { ...errores, ...errorCampoServidor };
  const mensajeAlerta =
    error && error.codigo !== 'VALIDATION_ERROR' && Object.keys(errorCampoServidor).length === 0
      ? error.mensaje
      : erroresSueltos.join(' ') || null;

  function cambiar(campo) {
    return (evento) => {
      const valor = typeof evento === 'string' ? evento : evento.target.value;
      setValores((previos) => ({ ...previos, [campo]: valor }));
      setErroresLocales((previos) => (previos[campo] ? { ...previos, [campo]: undefined } : previos));
      if (error) limpiar();
    };
  }

  // Al obtener la posición se rellenan latitud y longitud (el usuario puede ajustarlas a mano).
  useEffect(() => {
    if (geo.estado !== 'ok' || !geo.coords) return;
    setValores((previos) => ({ ...previos, latitud: aTexto(geo.coords.lat), longitud: aTexto(geo.coords.lng) }));
    setErroresLocales((previos) => ({ ...previos, latitud: undefined, longitud: undefined }));
  }, [geo.estado, geo.coords]);

  async function enviar(evento) {
    evento.preventDefault();
    const locales = validar(valores);
    setErroresLocales(locales);
    const primero = ORDEN_CAMPOS.find((c) => locales[c]);
    if (primero) {
      refs.current[primero]?.focus();
      return;
    }

    if (enviando) return;
    const payload = construirPayload(valores);
    const acepta = await confirmar({
      titulo: 'Crear la clínica y su administrador',
      descripcion: 'Se registrará la clínica y la cuenta de su administrador inicial con estos datos.',
      resumen: [
        { etiqueta: 'Clínica', valor: payload.nombre },
        { etiqueta: 'Identificador en la URL', valor: payload.slug ?? 'Se generará desde el nombre' },
        { etiqueta: 'Dirección', valor: payload.direccion },
        { etiqueta: 'Teléfono de la clínica', valor: payload.telefono ?? 'No indicado' },
        { etiqueta: 'Coordenadas', valor: `${payload.latitud}, ${payload.longitud}` },
        { etiqueta: 'Administrador', valor: payload.adminNombre },
        { etiqueta: 'Correo del administrador', valor: payload.adminEmail },
        { etiqueta: 'Teléfono del administrador', valor: payload.adminTelefono ?? 'No indicado' },
        { etiqueta: 'Contraseña inicial', valor: 'Contraseña inicial definida' },
      ],
      aviso:
        'El administrador entrará al panel con ese correo y la contraseña inicial: compártela por un canal seguro, no se vuelve a mostrar.',
      textoConfirmar: 'Crear clínica',
    });
    if (!acepta) return;

    const { ok, data } = await ejecutar(payload);
    if (ok) {
      setValores(VALORES_INICIALES); // la contraseña no se conserva tras enviar
      onCreada?.(data);
      onCerrar?.();
    }
  }

  const campo = (nombre) => ({
    value: valores[nombre],
    onChange: cambiar(nombre),
    ref: (el) => {
      refs.current[nombre] = el;
    },
  });

  return (
    <>
    <Modal
      abierto
      titulo="Nueva clínica"
      tamano="lg"
      onCerrar={enviando ? undefined : onCerrar}
      cerrarAlClickFuera={false}
      pie={
        <>
          <Button variante="secundario" onClick={onCerrar} disabled={enviando}>
            Cancelar
          </Button>
          <Button type="submit" form={ID_FORM} cargando={enviando}>
            Crear clínica
          </Button>
        </>
      }
    >
      <form id={ID_FORM} onSubmit={enviar} noValidate className="flex flex-col gap-6">
        {mensajeAlerta && <Alert tipo="error">{mensajeAlerta}</Alert>}

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-1 text-base font-semibold text-gray-900">Datos de la clínica</legend>

          <Field id="clinica-nombre" etiqueta="Nombre" error={erroresFinales.nombre} requerido>
            <Input {...campo('nombre')} maxLength={120} autoComplete="off" data-autofocus />
          </Field>

          <Field
            id="clinica-slug"
            etiqueta="Identificador en la URL (slug)"
            error={erroresFinales.slug}
            ayuda="Opcional. Se usa en la dirección pública /c/identificador. Si lo dejas vacío se genera desde el nombre."
          >
            <Input {...campo('slug')} maxLength={80} autoComplete="off" autoCapitalize="none" spellCheck={false} />
          </Field>

          <Field id="clinica-direccion" etiqueta="Dirección" error={erroresFinales.direccion} requerido>
            <Input {...campo('direccion')} maxLength={255} autoComplete="off" />
          </Field>

          <Field id="clinica-telefono" etiqueta="Teléfono" error={erroresFinales.telefono} ayuda="Opcional.">
            <Input {...campo('telefono')} type="tel" maxLength={30} autoComplete="off" />
          </Field>

          <div className="flex flex-col gap-3">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="clinica-latitud" etiqueta="Latitud" error={erroresFinales.latitud} requerido>
                <Input {...campo('latitud')} inputMode="decimal" placeholder="-12.0464" autoComplete="off" />
              </Field>
              <Field id="clinica-longitud" etiqueta="Longitud" error={erroresFinales.longitud} requerido>
                <Input {...campo('longitud')} inputMode="decimal" placeholder="-77.0428" autoComplete="off" />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variante="secundario"
                tamano="sm"
                icono={LocateFixed}
                onClick={geo.solicitar}
                cargando={geo.estado === 'solicitando'}
              >
                Usar mi ubicación
              </Button>
              <span className="text-xs text-gray-600">
                Rellena las coordenadas con la ubicación de este dispositivo. Puedes corregirlas a mano.
              </span>
            </div>
            {(geo.estado === 'denegado' || geo.estado === 'no_disponible' || geo.estado === 'error') && geo.error && (
              <Alert tipo="aviso">{geo.error.mensaje}</Alert>
            )}
            {geo.estado === 'ok' && (
              <Alert tipo="exito">Ubicación obtenida. Revisa que las coordenadas correspondan a la clínica.</Alert>
            )}
          </div>

          <Field
            id="clinica-logo"
            etiqueta="URL del logo"
            error={erroresFinales.logoUrl}
            ayuda="Opcional. Debe empezar por http:// o https://."
          >
            <Input {...campo('logoUrl')} type="url" maxLength={500} autoComplete="off" />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <CampoColor
              id="clinica-color-primario"
              etiqueta="Color primario"
              valor={valores.colorPrimario}
              onCambio={cambiar('colorPrimario')}
              error={erroresFinales.colorPrimario}
            />
            <CampoColor
              id="clinica-color-secundario"
              etiqueta="Color secundario"
              valor={valores.colorSecundario}
              onCambio={cambiar('colorSecundario')}
              error={erroresFinales.colorSecundario}
            />
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-1 text-base font-semibold text-gray-900">Administrador inicial</legend>
          <p className="-mt-1 text-sm text-gray-600">
            Esta persona podrá entrar al panel de la clínica y gestionar sus servicios, citas y marca.
          </p>

          <Field id="clinica-admin-nombre" etiqueta="Nombre del administrador" error={erroresFinales.adminNombre} requerido>
            <Input {...campo('adminNombre')} maxLength={100} autoComplete="off" />
          </Field>

          <Field id="clinica-admin-email" etiqueta="Correo del administrador" error={erroresFinales.adminEmail} requerido>
            <Input {...campo('adminEmail')} type="email" autoComplete="off" />
          </Field>

          <Field
            id="clinica-admin-password"
            etiqueta="Contraseña inicial"
            error={erroresFinales.adminPassword}
            ayuda="De 8 a 72 caracteres. Compártela por un canal seguro: no se vuelve a mostrar."
            requerido
          >
            <Input
              {...campo('adminPassword')}
              type={verPassword ? 'text' : 'password'}
              maxLength={72}
              autoComplete="new-password"
            />
          </Field>
          <label className="-mt-2 inline-flex min-h-[44px] cursor-pointer items-center gap-2 self-start text-sm text-gray-700">
            <input
              type="checkbox"
              checked={verPassword}
              onChange={(evento) => setVerPassword(evento.target.checked)}
              className="h-4 w-4 rounded border-gray-300"
            />
            Mostrar contraseña
          </label>

          <Field id="clinica-admin-telefono" etiqueta="Teléfono del administrador" error={erroresFinales.adminTelefono} ayuda="Opcional.">
            <Input {...campo('adminTelefono')} type="tel" maxLength={30} autoComplete="off" />
          </Field>
        </fieldset>
      </form>
    </Modal>
    {dialogo}
    </>
  );
}
