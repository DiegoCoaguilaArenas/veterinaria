import { useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import MarcoFormulario from '../ui/MarcoFormulario';
import Select from '../ui/Select';
import Textarea from '../ui/Textarea';
import GaleriaUploader from './GaleriaUploader';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useMutation } from '../../hooks/useMutation';
import { actualizarAdopcion, crearAdopcion } from '../../services/adopcionService';
import { ESPECIES, ESTADOS_EDITABLES, infoEstadoAdopcion, SEXOS, TAMANOS } from '../../utils/adopcion';

const ID_FORM = 'adopcion-form';
const VOLVER = { to: '/panel/adopciones', texto: 'Volver a las mascotas' };
const CAMPOS = ['nombre', 'especie', 'raza', 'sexo', 'edadMeses', 'tamano', 'descripcion', 'estadoSalud', 'caracter', 'estado', 'vacunado', 'esterilizado'];
const OPCIONES_ESTADO = ESTADOS_EDITABLES.map((valor) => ({ valor, etiqueta: infoEstadoAdopcion(valor).etiqueta }));

function valoresIniciales(m) {
  const meses = m?.edadMeses ?? 0;
  return {
    nombre: m?.nombre ?? '',
    especie: m?.especie ?? 'PERRO',
    raza: m?.raza ?? '',
    sexo: m?.sexo ?? 'MACHO',
    anios: String(Math.floor(meses / 12)),
    meses: String(meses % 12),
    tamano: m?.tamano ?? 'MEDIANO',
    descripcion: m?.descripcion ?? '',
    estadoSalud: m?.estadoSalud ?? '',
    caracter: m?.caracter ?? '',
    vacunado: m?.vacunado ?? false,
    esterilizado: m?.esterilizado ?? false,
    estado: m?.estado === 'EN_PROCESO' ? 'EN_PROCESO' : 'DISPONIBLE',
  };
}

const entero = (texto) => (texto.trim() !== '' && Number.isInteger(Number(texto)) ? Number(texto) : null);

/** Edad total en meses a partir de los campos «años» y «meses» (null si alguno no es válido). */
export function edadEnMeses(anios, meses) {
  const a = entero(anios);
  const m = entero(meses);
  if (a === null || m === null) return null;
  return a * 12 + m;
}

/** Validación local (espejo de adopcion.schema.js del backend); devuelve { campo: mensaje }. */
export function validarAdopcion(v) {
  const errores = {};
  const nombre = v.nombre.trim();
  if (nombre.length < 2) errores.nombre = 'El nombre debe tener al menos 2 caracteres.';
  else if (nombre.length > 80) errores.nombre = 'El nombre no puede superar 80 caracteres.';
  if (v.raza.trim().length > 80) errores.raza = 'La raza no puede superar 80 caracteres.';

  const a = entero(v.anios);
  const m = entero(v.meses);
  if (a === null || m === null || a < 0 || m < 0 || m > 11) errores.edadMeses = 'Indica años (0 a 30) y meses (0 a 11).';
  else if (a * 12 + m > 360) errores.edadMeses = 'La edad máxima es 30 años.';

  const descripcion = v.descripcion.trim();
  if (descripcion.length < 10) errores.descripcion = 'Cuenta su historia en al menos 10 caracteres.';
  else if (descripcion.length > 2000) errores.descripcion = 'La descripción no puede superar 2000 caracteres.';
  if (v.estadoSalud.trim().length > 500) errores.estadoSalud = 'El estado de salud no puede superar 500 caracteres.';
  if (v.caracter.trim().length > 500) errores.caracter = 'El carácter no puede superar 500 caracteres.';
  return errores;
}

/** Payload COMPLETO para crear: los opcionales vacíos no se envían. */
function aPayloadCompleto(v) {
  return {
    nombre: v.nombre.trim(),
    especie: v.especie,
    ...(v.raza.trim() ? { raza: v.raza.trim() } : {}),
    sexo: v.sexo,
    edadMeses: edadEnMeses(v.anios, v.meses),
    tamano: v.tamano,
    descripcion: v.descripcion.trim(),
    ...(v.estadoSalud.trim() ? { estadoSalud: v.estadoSalud.trim() } : {}),
    vacunado: v.vacunado,
    esterilizado: v.esterilizado,
    ...(v.caracter.trim() ? { caracter: v.caracter.trim() } : {}),
  };
}

/** PATCH parcial: solo lo que cambió respecto de la mascota guardada. Un opcional vaciado se manda como null (se borra). */
export function cambiosDeAdopcion(v, m) {
  const nuevo = aPayloadCompleto(v);
  const cambios = {};
  for (const campo of ['nombre', 'especie', 'sexo', 'edadMeses', 'tamano', 'descripcion', 'vacunado', 'esterilizado']) {
    if (nuevo[campo] !== m[campo]) cambios[campo] = nuevo[campo];
  }
  for (const campo of ['raza', 'estadoSalud', 'caracter']) {
    if ((nuevo[campo] ?? null) !== (m[campo] ?? null)) cambios[campo] = nuevo[campo] ?? null;
  }
  // Una mascota ADOPTADA no cambia de estado (el selector queda bloqueado): solo se compara en las abiertas.
  if (m.estado !== 'ADOPTADA' && v.estado !== m.estado) cambios.estado = v.estado;
  return cambios;
}

function Formulario({ mascota, onCerrar, onGuardado }) {
  // `base` es la mascota ya guardada en el servidor. Al crear, pasa a ser la mascota creada: el formulario sigue abierto en modo
  // edición para agregar las fotos (que necesitan el id) y reintentar no crea un duplicado.
  const [base, setBase] = useState(mascota);
  const esEdicion = Boolean(base);
  const adoptada = base?.estado === 'ADOPTADA';
  const [valores, setValores] = useState(() => valoresIniciales(mascota));
  const [errores, setErrores] = useState({});
  const [recienCreada, setRecienCreada] = useState(false);
  const { confirmar, dialogo } = useConfirmacion();

  const { ejecutar, enviando, error, erroresCampo, limpiar } = useMutation(async () => {
    if (!base) return { mascota: await crearAdopcion(aPayloadCompleto(valores)), creada: true };
    const cambios = cambiosDeAdopcion(valores, base);
    if (Object.keys(cambios).length === 0) return { mascota: base, creada: false };
    return { mascota: await actualizarAdopcion(base.id, cambios), creada: false };
  });

  function cambiar(campo, valor) {
    setValores((previo) => ({ ...previo, [campo]: valor }));
    const clave = campo === 'anios' || campo === 'meses' ? 'edadMeses' : campo;
    setErrores((previo) => (previo[clave] ? { ...previo, [clave]: undefined } : previo));
    if (error) limpiar();
  }

  const errorDe = (campo) => errores[campo] ?? erroresCampo[campo];
  const sinCampo = Object.entries(erroresCampo)
    .filter(([campo]) => !CAMPOS.includes(campo))
    .map(([, mensaje]) => mensaje);
  let mensajeGeneral = null;
  if (error) {
    if (error.codigo === 'MASCOTA_NO_DISPONIBLE') mensajeGeneral = 'Esta mascota ya fue adoptada: su estado ya no se puede cambiar.';
    else if (error.codigo !== 'VALIDATION_ERROR') mensajeGeneral = error.mensaje;
    else if (sinCampo.length > 0) mensajeGeneral = sinCampo.join(' ');
    else if (Object.keys(erroresCampo).length === 0) mensajeGeneral = error.mensaje;
  }

  async function alEnviar(evento) {
    evento.preventDefault();
    const locales = validarAdopcion(valores);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;
    const { ok, data } = await ejecutar();
    if (!ok) return;
    setBase(data.mascota);
    if (data.creada) {
      // Se queda abierto para subir las fotos; la lista de fondo ya puede mostrarla.
      setRecienCreada(true);
      onGuardado?.(data.mascota, { cerrar: false });
    } else {
      onGuardado?.(data.mascota, { cerrar: true });
    }
  }

  function alCambiarFotos(actualizada) {
    setBase(actualizada);
    onGuardado?.(actualizada, { cerrar: false });
  }

  return (
    <>
      <MarcoFormulario
        titulo={esEdicion ? `Editar a ${base.nombre}` : 'Publicar una mascota'}
        descripcion={esEdicion ? 'Actualiza su ficha, su estado y sus fotos.' : 'Publica una mascota para que las familias la encuentren y pidan adoptarla.'}
        tituloTarjeta="Datos de la mascota"
        volver={VOLVER}
        pie={
          <>
            <Button variante="secundario" onClick={onCerrar} disabled={enviando}>
              {recienCreada ? 'Listo' : 'Cancelar'}
            </Button>
            <Button type="submit" form={ID_FORM} cargando={enviando}>
              {esEdicion ? 'Guardar cambios' : 'Publicar mascota'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <form id={ID_FORM} noValidate onSubmit={alEnviar} className="flex flex-col gap-4">
            {recienCreada && <Alert tipo="exito">Mascota publicada. Ahora puedes agregar sus fotos aquí abajo.</Alert>}
            {mensajeGeneral && <Alert tipo="error">{mensajeGeneral}</Alert>}

            <Field id="adopcion-nombre" etiqueta="Nombre" requerido error={errorDe('nombre')}>
              <Input value={valores.nombre} maxLength={80} autoComplete="off" data-autofocus onChange={(e) => cambiar('nombre', e.target.value)} />
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field id="adopcion-especie-form" etiqueta="Especie" requerido error={errorDe('especie')}>
                <Select opciones={ESPECIES} value={valores.especie} onChange={(e) => cambiar('especie', e.target.value)} />
              </Field>
              <Field id="adopcion-raza" etiqueta="Raza" error={errorDe('raza')} ayuda="Opcional.">
                <Input value={valores.raza} maxLength={80} onChange={(e) => cambiar('raza', e.target.value)} />
              </Field>
              <Field id="adopcion-sexo-form" etiqueta="Sexo" requerido error={errorDe('sexo')}>
                <Select opciones={SEXOS} value={valores.sexo} onChange={(e) => cambiar('sexo', e.target.value)} />
              </Field>
              <Field id="adopcion-tamano-form" etiqueta="Tamaño" requerido error={errorDe('tamano')}>
                <Select opciones={TAMANOS} value={valores.tamano} onChange={(e) => cambiar('tamano', e.target.value)} />
              </Field>
            </div>

            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-gray-800">
                Edad aproximada <span aria-hidden="true" className="text-red-600">*</span>
              </legend>
              <div className="grid grid-cols-2 gap-4">
                <Field id="adopcion-anios" etiqueta="Años" error={errorDe('edadMeses')}>
                  <Input type="number" inputMode="numeric" min={0} max={30} step={1} value={valores.anios} onChange={(e) => cambiar('anios', e.target.value)} />
                </Field>
                <Field id="adopcion-meses" etiqueta="Meses">
                  <Input type="number" inputMode="numeric" min={0} max={11} step={1} value={valores.meses} onChange={(e) => cambiar('meses', e.target.value)} />
                </Field>
              </div>
            </fieldset>

            <Field id="adopcion-descripcion" etiqueta="Su historia" requerido error={errorDe('descripcion')} ayuda="De 10 a 2000 caracteres. Cuenta cómo llegó y cómo es su día a día.">
              <Textarea rows={4} maxLength={2000} value={valores.descripcion} onChange={(e) => cambiar('descripcion', e.target.value)} />
            </Field>
            <Field id="adopcion-salud" etiqueta="Estado de salud" error={errorDe('estadoSalud')} ayuda="Opcional: tratamientos, controles, condiciones.">
              <Textarea rows={2} maxLength={500} value={valores.estadoSalud} onChange={(e) => cambiar('estadoSalud', e.target.value)} />
            </Field>
            <Field id="adopcion-caracter" etiqueta="Carácter" error={errorDe('caracter')} ayuda="Opcional: cómo se lleva con niños, otros animales, etc.">
              <Textarea rows={2} maxLength={500} value={valores.caracter} onChange={(e) => cambiar('caracter', e.target.value)} />
            </Field>

            <div className="flex flex-col gap-1">
              {[
                ['vacunado', 'Vacunas al día'],
                ['esterilizado', 'Esterilizado'],
              ].map(([campo, texto]) => (
                <label key={campo} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-gray-800">
                  <input type="checkbox" checked={valores[campo]} onChange={(e) => cambiar(campo, e.target.checked)} className="h-5 w-5 rounded border-gray-300 text-primary focus:ring-primary" />
                  {texto}
                </label>
              ))}
            </div>

            {esEdicion && (
              <Field
                id="adopcion-estado"
                etiqueta="Estado"
                error={errorDe('estado')}
                ayuda={adoptada ? 'Ya fue adoptada: su estado no se puede cambiar.' : '«En proceso» indica que hay una visita o trámite en marcha; sigue aceptando solicitudes. Se marca «Adoptada» sola al aprobar una solicitud.'}
              >
                <Select opciones={adoptada ? [{ valor: 'ADOPTADA', etiqueta: 'Adoptada' }] : OPCIONES_ESTADO} value={adoptada ? 'ADOPTADA' : valores.estado} disabled={adoptada} onChange={(e) => cambiar('estado', e.target.value)} />
              </Field>
            )}
          </form>

          {esEdicion ? (
            <GaleriaUploader mascota={base} onCambio={alCambiarFotos} confirmar={confirmar} />
          ) : (
            <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">Primero publica la ficha: luego podrás agregar hasta 4 fotos en este mismo formulario.</p>
          )}
        </div>
      </MarcoFormulario>
      {dialogo}
    </>
  );
}

/**
 * Alta y edición de una mascota en adopción como PÁGINA. `mascota` = null publica (DISPONIBLE); con una mascota, edita con PATCH
 * parcial. Al crear, la página sigue abierta en modo edición para agregar las fotos (necesitan el id de la mascota).
 * Props: mascota, onCerrar, onGuardado(mascota, { cerrar }) — `cerrar: false` indica que se queda en la página (fotos o alta recién hecha).
 */
export default function AdopcionForm({ mascota = null, onCerrar, onGuardado }) {
  return <Formulario mascota={mascota} onCerrar={onCerrar} onGuardado={onGuardado} />;
}
