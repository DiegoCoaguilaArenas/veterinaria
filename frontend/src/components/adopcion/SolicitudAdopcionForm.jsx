import { CheckCircle2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../ui/Alert';
import Button, { claseBoton } from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import Textarea from '../ui/Textarea';
import { useAuth } from '../../context/AuthContext';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useMutation } from '../../hooks/useMutation';
import { crearSolicitudAdopcion } from '../../services/solicitudAdopcionService';
import { describirErrorAdopcion, MENSAJE_MAX, MENSAJE_MIN } from '../../utils/adopcion';

const TELEFONO_RE = /^[0-9+()\s-]+$/;

/** Validación local (espejo de solicitudAdopcion.schema.js del backend); devuelve { campo: mensaje }. */
export function validarSolicitud({ mensaje, telefono }) {
  const errores = {};
  const largo = mensaje.trim().length;
  if (largo === 0) errores.mensaje = 'Cuéntale a la clínica por qué quieres adoptar.';
  else if (largo < MENSAJE_MIN) errores.mensaje = `Escribe al menos ${MENSAJE_MIN} caracteres para que la clínica te conozca.`;
  else if (largo > MENSAJE_MAX) errores.mensaje = `El mensaje no puede superar ${MENSAJE_MAX} caracteres.`;

  const tel = telefono.trim();
  if (tel !== '') {
    if (tel.length < 6 || tel.length > 30 || !TELEFONO_RE.test(tel)) {
      errores.telefonoContacto = 'Usa de 6 a 30 caracteres: dígitos, espacios, +, guiones y paréntesis.';
    }
  }
  return errores;
}

function Formulario({ mascota, onCerrar, onEnviada }) {
  const idMensaje = useId();
  const idTelefono = useId();
  const { usuario } = useAuth();
  const { confirmar, dialogo } = useConfirmacion();
  const [valores, setValores] = useState({ mensaje: '', telefono: '' });
  const [errores, setErrores] = useState({});
  const [enviada, setEnviada] = useState(null);

  const envio = useMutation((payload) => crearSolicitudAdopcion(mascota.id, payload));

  function cambiar(campo, valor) {
    setValores((previo) => ({ ...previo, [campo]: valor }));
    setErrores((previo) => (previo[campo] ? { ...previo, [campo]: undefined } : previo));
    if (envio.error) envio.limpiar();
  }

  async function alEnviar(evento) {
    evento?.preventDefault();
    if (envio.enviando) return;
    const locales = validarSolicitud(valores);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;

    const telefono = valores.telefono.trim();
    const ok = await confirmar({
      titulo: `Enviar tu solicitud por ${mascota.nombre}`,
      descripcion: 'La clínica revisará tu solicitud y decidirá. Enviarla no garantiza la adopción.',
      resumen: [
        { etiqueta: 'Mascota', valor: mascota.nombre },
        { etiqueta: 'Tu nombre', valor: usuario?.nombre },
        { etiqueta: 'Tu correo', valor: usuario?.email, sensible: true },
        { etiqueta: 'Teléfono de contacto', valor: telefono || usuario?.telefono || 'No registrado', sensible: Boolean(telefono || usuario?.telefono) },
      ],
      aviso: 'Compartimos tu nombre, tu correo y tu teléfono con la clínica solo para contactarte sobre esta adopción.',
      textoConfirmar: 'Enviar solicitud',
    });
    if (!ok) return;

    const { ok: creada, data } = await envio.ejecutar({ mensaje: valores.mensaje.trim(), ...(telefono ? { telefonoContacto: telefono } : {}) });
    if (creada) {
      setEnviada(data);
      onEnviada?.(data);
    }
  }

  const detalleCampo = envio.erroresCampo;
  const mensajeServidor = envio.error && envio.error.codigo !== 'VALIDATION_ERROR' ? describirErrorAdopcion(envio.error) : null;
  const sinCampo =
    envio.error?.codigo === 'VALIDATION_ERROR' && !detalleCampo.mensaje && !detalleCampo.telefonoContacto ? envio.error.mensaje : null;

  return (
    <>
      <Modal
        abierto
        titulo={enviada ? 'Solicitud enviada' : `Quiero adoptar a ${mascota.nombre}`}
        tamano="md"
        onCerrar={envio.enviando ? undefined : onCerrar}
        cerrarAlClickFuera={false}
        pie={
          enviada ? null : (
            <>
              <Button variante="secundario" onClick={onCerrar} disabled={envio.enviando}>
                Cancelar
              </Button>
              <Button onClick={alEnviar} cargando={envio.enviando}>
                Continuar
              </Button>
            </>
          )
        }
      >
        {enviada ? (
          <div role="status" className="flex flex-col items-center gap-3 py-4 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-green-700">
              <CheckCircle2 size={30} aria-hidden="true" />
            </span>
            <h3 className="text-lg font-semibold text-gray-900">¡Solicitud enviada!</h3>
            <p className="text-sm text-gray-700">
              La clínica revisará tu solicitud por {mascota.nombre} y verás su respuesta en «Mis solicitudes de adopción».
            </p>
            <div className="mt-2 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
              <Link to="/cuenta/adopciones" className={claseBoton({ className: 'w-full sm:w-auto' })}>
                Ver mis solicitudes
              </Link>
              <Button variante="secundario" onClick={onCerrar} className="w-full sm:w-auto">
                Cerrar
              </Button>
            </div>
          </div>
        ) : (
          <form noValidate onSubmit={alEnviar} className="flex flex-col gap-4">
            {mensajeServidor && <Alert tipo="error">{mensajeServidor}</Alert>}
            {sinCampo && <Alert tipo="error">{sinCampo}</Alert>}

            <div>
              <Field id={idMensaje} etiqueta="¿Por qué quieres adoptar?" requerido error={errores.mensaje ?? detalleCampo.mensaje} ayuda={`Cuenta cómo vives y si tienes experiencia con mascotas (${MENSAJE_MIN} a ${MENSAJE_MAX} caracteres).`}>
                <Textarea rows={5} maxLength={MENSAJE_MAX} data-autofocus value={valores.mensaje} onChange={(e) => cambiar('mensaje', e.target.value)} />
              </Field>
              <p aria-hidden="true" className="mt-1 text-right text-xs text-gray-600">
                {valores.mensaje.length}/{MENSAJE_MAX}
              </p>
            </div>

            <Field
              id={idTelefono}
              etiqueta="Teléfono de contacto"
              error={errores.telefonoContacto ?? detalleCampo.telefonoContacto}
              ayuda="Opcional. Si lo dejas vacío usaremos el teléfono de tu cuenta."
            >
              <Input type="tel" inputMode="tel" autoComplete="tel" maxLength={30} value={valores.telefono} onChange={(e) => cambiar('telefono', e.target.value)} />
            </Field>

            <p className="text-xs text-gray-600">
              Usaremos tus datos solo para que la clínica te contacte sobre esta adopción. Antes de enviar verás un resumen para confirmar.
            </p>
          </form>
        )}
      </Modal>
      {dialogo}
    </>
  );
}

/**
 * Formulario «Quiero adoptar» (Modal): mensaje (10–1000) y teléfono opcional → resumen para confirmar → envío. Al terminar muestra
 * el éxito con un enlace a «Mis solicitudes de adopción». Se monta solo mientras está abierto (cada apertura empieza limpia).
 * Props: abierto, mascota ({ id, nombre }), onCerrar, onEnviada(solicitud).
 */
export default function SolicitudAdopcionForm({ abierto, mascota, onCerrar, onEnviada }) {
  if (!abierto) return null;
  return <Formulario mascota={mascota} onCerrar={onCerrar} onEnviada={onEnviada} />;
}
