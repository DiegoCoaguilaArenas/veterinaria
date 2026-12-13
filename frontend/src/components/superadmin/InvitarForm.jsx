import { useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import Select from '../ui/Select';
import { useMutation } from '../../hooks/useMutation';
import { crearInvitacion } from '../../services/plataformaService';

const ID_FORM = 'invitar-form';
const OPCIONES_ROL = [
  { valor: 'EDITOR_CONTENIDO', etiqueta: 'Editor de contenido (banners y destacados)' },
  { valor: 'SUPER_ADMIN', etiqueta: 'Administrador de la plataforma' },
];

/** Diálogo para invitar a una persona a la plataforma. Devuelve a `onCreada` { invitacion, token }. */
export default function InvitarForm({ onCerrar, onCreada }) {
  const [valores, setValores] = useState({ nombre: '', email: '', rol: 'EDITOR_CONTENIDO' });
  const invitar = useMutation(crearInvitacion, { onExito: onCreada });
  const cambiar = (campo) => (e) => {
    setValores((previo) => ({ ...previo, [campo]: e.target.value }));
    if (invitar.error) invitar.limpiar();
  };
  const error = (campo) => invitar.erroresCampo[campo];
  const generico = invitar.error && invitar.error.codigo !== 'VALIDATION_ERROR' ? invitar.error.mensaje : null;

  return (
    <Modal
      abierto
      titulo="Invitar usuario"
      onCerrar={invitar.enviando ? undefined : onCerrar}
      cerrarAlClickFuera={false}
      pie={
        <>
          <Button variante="secundario" onClick={onCerrar} disabled={invitar.enviando}>
            Cancelar
          </Button>
          <Button type="submit" form={ID_FORM} cargando={invitar.enviando}>
            Crear invitación
          </Button>
        </>
      }
    >
      <form
        id={ID_FORM}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          invitar.ejecutar(valores);
        }}
        className="flex flex-col gap-4"
      >
        {generico && <Alert tipo="error">{generico}</Alert>}
        <Field id="invitar-nombre" etiqueta="Nombre" requerido error={error('nombre')}>
          <Input value={valores.nombre} maxLength={100} onChange={cambiar('nombre')} data-autofocus autoComplete="off" />
        </Field>
        <Field id="invitar-email" etiqueta="Correo" requerido error={error('email')}>
          <Input type="email" value={valores.email} maxLength={254} onChange={cambiar('email')} autoComplete="off" />
        </Field>
        <Field id="invitar-rol" etiqueta="Rol" error={error('rol')}>
          <Select opciones={OPCIONES_ROL} value={valores.rol} onChange={cambiar('rol')} />
        </Field>
        <p className="text-sm text-gray-600">No se envía ningún correo: al crearla verás un enlace para compartirlo tú.</p>
      </form>
    </Modal>
  );
}
