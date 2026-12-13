import { useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import Select from '../ui/Select';
import Textarea from '../ui/Textarea';
import { useMutation } from '../../hooks/useMutation';
import { actualizarBanner, crearBanner } from '../../services/bannerService';

const ID_FORM = 'banner-form';
export const ESTILOS_BANNER = [
  { valor: 'PRIMARIO', etiqueta: 'Color principal' },
  { valor: 'ACENTO', etiqueta: 'Color de acento' },
  { valor: 'NEUTRO', etiqueta: 'Neutro' },
];

const valoresDe = (b) => ({
  titulo: b?.titulo ?? '',
  texto: b?.texto ?? '',
  etiquetaBoton: b?.etiquetaBoton ?? '',
  enlace: b?.enlace ?? '',
  estilo: b?.estilo ?? 'PRIMARIO',
  orden: b ? String(b.orden) : '',
  activo: b?.activo ?? true,
});

/** Cuerpo para la API: el orden vacío no se envía (al crear va al final; al editar se conserva). */
export function aPayload(v) {
  const { orden, ...resto } = v;
  return { ...resto, ...(orden.trim() === '' ? {} : { orden: Number(orden) }) };
}

function Formulario({ banner, onCerrar, onGuardado }) {
  const [valores, setValores] = useState(() => valoresDe(banner));
  const guardar = useMutation((payload) => (banner ? actualizarBanner(banner.id, payload) : crearBanner(payload)), {
    mensajeExito: banner ? 'Banner actualizado' : 'Banner creado',
    onExito: onGuardado,
  });
  const cambiar = (campo) => (e) => {
    const valor = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setValores((previo) => ({ ...previo, [campo]: valor }));
    if (guardar.error) guardar.limpiar();
  };
  const error = (campo) => guardar.erroresCampo[campo];
  const generico = guardar.error && guardar.error.codigo !== 'VALIDATION_ERROR' ? guardar.error.mensaje : null;

  return (
    <Modal
      abierto
      titulo={banner ? 'Editar banner' : 'Nuevo banner'}
      onCerrar={guardar.enviando ? undefined : onCerrar}
      cerrarAlClickFuera={false}
      tamano="lg"
      pie={
        <>
          <Button variante="secundario" onClick={onCerrar} disabled={guardar.enviando}>
            Cancelar
          </Button>
          <Button type="submit" form={ID_FORM} cargando={guardar.enviando}>
            {banner ? 'Guardar cambios' : 'Crear banner'}
          </Button>
        </>
      }
    >
      <form
        id={ID_FORM}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          guardar.ejecutar(aPayload(valores));
        }}
        className="flex flex-col gap-4"
      >
        {generico && <Alert tipo="error">{generico}</Alert>}
        <Field id="banner-titulo" etiqueta="Título" requerido error={error('titulo')}>
          <Input value={valores.titulo} maxLength={80} onChange={cambiar('titulo')} data-autofocus autoComplete="off" />
        </Field>
        <Field id="banner-texto" etiqueta="Texto" error={error('texto')} ayuda="Opcional.">
          <Textarea rows={2} maxLength={200} value={valores.texto} onChange={cambiar('texto')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="banner-boton" etiqueta="Texto del botón" error={error('etiquetaBoton')} ayuda="Opcional.">
            <Input value={valores.etiquetaBoton} maxLength={30} onChange={cambiar('etiquetaBoton')} autoComplete="off" />
          </Field>
          <Field id="banner-enlace" etiqueta="Enlace" error={error('enlace')} ayuda="Una ruta interna (/clinicas) o una URL http(s).">
            <Input value={valores.enlace} maxLength={255} onChange={cambiar('enlace')} autoComplete="off" />
          </Field>
          <Field id="banner-estilo" etiqueta="Color" error={error('estilo')}>
            <Select opciones={ESTILOS_BANNER} value={valores.estilo} onChange={cambiar('estilo')} />
          </Field>
          <Field id="banner-orden" etiqueta="Orden" error={error('orden')} ayuda="El menor va primero. Vacío: al final.">
            <Input type="number" min={0} max={999} step={1} value={valores.orden} onChange={cambiar('orden')} />
          </Field>
        </div>
        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-gray-800">
          <input type="checkbox" checked={valores.activo} onChange={cambiar('activo')} className="h-5 w-5" />
          Visible en el inicio
        </label>
      </form>
    </Modal>
  );
}

/** Alta y edición de un banner en un diálogo. `banner` = null crea. */
export default function BannerForm({ abierto, banner = null, onCerrar, onGuardado }) {
  if (!abierto) return null;
  return <Formulario banner={banner} onCerrar={onCerrar} onGuardado={onGuardado} />;
}
