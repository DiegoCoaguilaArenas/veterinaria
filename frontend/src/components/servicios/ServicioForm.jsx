import { useMemo, useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import Select from '../ui/Select';
import Textarea from '../ui/Textarea';
import IconPicker from './IconPicker';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { listarEtiquetas } from '../../services/clinicaService';
import { actualizarServicio, crearServicio, listarIconos } from '../../services/servicioService';
import { NOMBRES_ICONO } from '../../icons/iconRegistry';

const ID_FORM = 'servicio-form';
const CAMPOS = ['nombre', 'descripcion', 'nombreIcono', 'etiqueta', 'duracionMin', 'precio'];
const ICONO_POR_DEFECTO = 'Stethoscope';

function valoresIniciales(servicio) {
  return {
    nombre: servicio?.nombre ?? '',
    descripcion: servicio?.descripcion ?? '',
    nombreIcono: servicio?.nombreIcono ?? ICONO_POR_DEFECTO,
    etiqueta: servicio?.etiqueta ?? '',
    duracionMin: String(servicio?.duracionMin ?? 30),
    precio: servicio?.precio === null || servicio?.precio === undefined ? '' : String(servicio.precio),
  };
}

/** Validación local (espejo de servicio.schema.js del backend); devuelve { campo: mensaje }. */
function validar(v) {
  const errores = {};
  const nombre = v.nombre.trim();
  if (nombre.length < 2) errores.nombre = 'El nombre debe tener al menos 2 caracteres.';
  else if (nombre.length > 80) errores.nombre = 'El nombre no puede superar 80 caracteres.';

  if (v.descripcion.trim().length > 500) errores.descripcion = 'La descripción no puede superar 500 caracteres.';
  if (!v.nombreIcono) errores.nombreIcono = 'Elige un icono.';

  const duracion = Number(v.duracionMin);
  if (v.duracionMin.trim() === '' || !Number.isInteger(duracion)) {
    errores.duracionMin = 'Indica la duración en minutos.';
  } else if (duracion < 5 || duracion > 480 || duracion % 5 !== 0) {
    errores.duracionMin = 'La duración debe ser un múltiplo de 5 entre 5 y 480 minutos.';
  }

  if (v.precio.trim() !== '') {
    const precio = Number(v.precio);
    if (!Number.isFinite(precio) || precio < 0) errores.precio = 'El precio debe ser un número mayor o igual a 0.';
    else if (Math.abs(precio * 100 - Math.round(precio * 100)) > 1e-6) errores.precio = 'Usa como máximo 2 decimales.';
  }
  return errores;
}

/** Payload COMPLETO (el PUT del backend es un reemplazo): los opcionales vacíos van como null, también la etiqueta. */
function aPayload(v) {
  return {
    nombre: v.nombre.trim(),
    descripcion: v.descripcion.trim() || null,
    nombreIcono: v.nombreIcono,
    etiqueta: v.etiqueta || null,
    duracionMin: Number(v.duracionMin),
    precio: v.precio.trim() === '' ? null : Number(v.precio),
  };
}

function Formulario({ servicio, onCerrar, onGuardado }) {
  const esEdicion = Boolean(servicio);
  const [valores, setValores] = useState(() => valoresIniciales(servicio));
  const [errores, setErrores] = useState({});

  // Lista de iconos del endpoint (requiere token); si falla o viene vacía se usa el registro local.
  const { data: iconosApi } = useFetch((signal) => listarIconos({ signal }), []);
  const iconos = useMemo(() => {
    const lista = Array.isArray(iconosApi) && iconosApi.length > 0 ? iconosApi : NOMBRES_ICONO;
    const actual = servicio?.nombreIcono;
    return actual && !lista.includes(actual) ? [actual, ...lista] : lista;
  }, [iconosApi, servicio]);

  // Etiquetas del catálogo público; si falla, el select ofrece «Sin etiqueta» y la que ya tuviera el servicio.
  const { data: etiquetasApi } = useFetch((signal) => listarEtiquetas({ signal }), []);
  const opcionesEtiqueta = useMemo(() => {
    const catalogo = Array.isArray(etiquetasApi) ? etiquetasApi : [];
    const opciones = catalogo.map((e) => ({ valor: e.clave, etiqueta: e.nombre }));
    const actual = servicio?.etiqueta;
    if (actual && !opciones.some((o) => o.valor === actual)) opciones.push({ valor: actual, etiqueta: actual });
    return [{ valor: '', etiqueta: 'Sin etiqueta' }, ...opciones];
  }, [etiquetasApi, servicio]);

  const { ejecutar, enviando, error, erroresCampo, limpiar } = useMutation(
    (payload) => (esEdicion ? actualizarServicio(servicio.id, payload) : crearServicio(payload)),
    {
      mensajeExito: esEdicion ? 'Servicio actualizado.' : 'Servicio creado.',
      onExito: (guardado) => onGuardado?.(guardado),
    },
  );

  function cambiar(campo, valor) {
    setValores((previo) => ({ ...previo, [campo]: valor }));
    setErrores((previo) => (previo[campo] ? { ...previo, [campo]: undefined } : previo));
    if (error) limpiar();
  }

  // Un nombre repetido (409 SERVICIO_DUPLICADO) se muestra bajo el campo nombre.
  const duplicado = error?.codigo === 'SERVICIO_DUPLICADO' ? 'Ya existe un servicio con ese nombre.' : undefined;
  const errorDe = (campo) => errores[campo] ?? erroresCampo[campo] ?? (campo === 'nombre' ? duplicado : undefined);

  // Lo que no corresponde a ningún input va a la alerta del formulario.
  const sinCampo = Object.entries(erroresCampo)
    .filter(([campo]) => !CAMPOS.includes(campo))
    .map(([, mensaje]) => mensaje);
  let mensajeGeneral = null;
  if (error && !duplicado) {
    if (error.codigo !== 'VALIDATION_ERROR') mensajeGeneral = error.mensaje;
    else if (sinCampo.length > 0) mensajeGeneral = sinCampo.join(' ');
    else if (Object.keys(erroresCampo).length === 0) mensajeGeneral = error.mensaje;
  }

  async function alEnviar(evento) {
    evento.preventDefault();
    const locales = validar(valores);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;
    await ejecutar(aPayload(valores));
  }

  return (
    <Modal
      abierto
      titulo={esEdicion ? 'Editar servicio' : 'Nuevo servicio'}
      onCerrar={enviando ? undefined : onCerrar}
      cerrarAlClickFuera={false}
      tamano="lg"
      pie={
        <>
          <Button variante="secundario" onClick={onCerrar} disabled={enviando}>
            Cancelar
          </Button>
          <Button type="submit" form={ID_FORM} cargando={enviando}>
            {esEdicion ? 'Guardar cambios' : 'Crear servicio'}
          </Button>
        </>
      }
    >
      <form id={ID_FORM} noValidate onSubmit={alEnviar} className="flex flex-col gap-4">
        {mensajeGeneral && <Alert tipo="error">{mensajeGeneral}</Alert>}

        <Field id="servicio-nombre" etiqueta="Nombre" error={errorDe('nombre')} requerido>
          <Input
            value={valores.nombre}
            maxLength={80}
            autoComplete="off"
            data-autofocus
            onChange={(e) => cambiar('nombre', e.target.value)}
          />
        </Field>

        <Field id="servicio-descripcion" etiqueta="Descripción" error={errorDe('descripcion')} ayuda="Opcional.">
          <Textarea value={valores.descripcion} maxLength={500} onChange={(e) => cambiar('descripcion', e.target.value)} />
        </Field>

        <Field id="servicio-icono" etiqueta="Icono" error={errorDe('nombreIcono')} requerido>
          <IconPicker iconos={iconos} valor={valores.nombreIcono} onChange={(n) => cambiar('nombreIcono', n)} />
        </Field>

        <Field
          id="servicio-etiqueta"
          etiqueta="Etiqueta"
          error={errorDe('etiqueta')}
          ayuda="Opcional. Agrupa el servicio en tu página pública y ayuda a que te encuentren en el buscador."
        >
          <Select opciones={opcionesEtiqueta} value={valores.etiqueta} onChange={(e) => cambiar('etiqueta', e.target.value)} />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="servicio-duracion" etiqueta="Duración (minutos)" error={errorDe('duracionMin')} ayuda="Múltiplo de 5." requerido>
            <Input
              type="number"
              inputMode="numeric"
              min={5}
              max={480}
              step={5}
              value={valores.duracionMin}
              onChange={(e) => cambiar('duracionMin', e.target.value)}
            />
          </Field>

          <Field id="servicio-precio" etiqueta="Precio (S/)" error={errorDe('precio')} ayuda="Opcional.">
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step={0.01}
              value={valores.precio}
              onChange={(e) => cambiar('precio', e.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Alta y edición de un servicio en un Modal. `servicio` = null crea; con un servicio, edita.
 * Se monta el formulario solo mientras está abierto, así cada apertura empieza con valores frescos.
 * Props: abierto, servicio, onCerrar, onGuardado(servicio).
 */
export default function ServicioForm({ abierto, servicio = null, onCerrar, onGuardado }) {
  if (!abierto) return null;
  return <Formulario servicio={servicio} onCerrar={onCerrar} onGuardado={onGuardado} />;
}
