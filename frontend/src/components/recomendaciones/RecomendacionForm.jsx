import { useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import MarcoFormulario from '../ui/MarcoFormulario';
import Select from '../ui/Select';
import Textarea from '../ui/Textarea';
import { useMutation } from '../../hooks/useMutation';
import { actualizarRecomendacion, crearRecomendacion } from '../../services/recomendacionService';
import {
  CATEGORIAS_RECOMENDACION,
  CONTENIDO_MAX,
  ESPECIES,
  TITULO_MAX,
  cambiosDeRecomendacion,
  validarRecomendacion,
} from '../../utils/recomendaciones';

const ID_FORM = 'recomendacion-form';
const VOLVER = { to: '/panel/recomendaciones', texto: 'Volver a las recomendaciones' };
const CAMPOS = ['especie', 'categoria', 'titulo', 'contenido', 'activa'];
const OPCIONES_ESPECIE = ESPECIES.map((e) => ({ valor: e.valor, etiqueta: e.etiqueta }));
const OPCIONES_CATEGORIA = CATEGORIAS_RECOMENDACION.map((c) => ({ valor: c.valor, etiqueta: c.etiqueta }));

function valoresIniciales(r) {
  return {
    especie: r?.especie ?? 'PERRO',
    categoria: r?.categoria ?? 'CUIDADO',
    titulo: r?.titulo ?? '',
    contenido: r?.contenido ?? '',
    activa: r?.activa ?? true,
  };
}

function Formulario({ recomendacion, onCerrar, onGuardado }) {
  const esEdicion = Boolean(recomendacion);
  const [valores, setValores] = useState(() => valoresIniciales(recomendacion));
  const [errores, setErrores] = useState({});

  const { ejecutar, enviando, error, erroresCampo, limpiar } = useMutation(async () => {
    if (!esEdicion) {
      const { titulo, contenido, ...resto } = valores;
      return crearRecomendacion({ ...resto, titulo: titulo.trim(), contenido: contenido.trim() });
    }
    const cambios = cambiosDeRecomendacion(valores, recomendacion);
    // Sin cambios no se llama a la API: se cierra devolviendo la misma recomendación.
    return Object.keys(cambios).length === 0 ? recomendacion : actualizarRecomendacion(recomendacion.id, cambios);
  });

  function cambiar(campo, valor) {
    setValores((previo) => ({ ...previo, [campo]: valor }));
    setErrores((previo) => (previo[campo] ? { ...previo, [campo]: undefined } : previo));
    if (error) limpiar();
  }

  const errorDe = (campo) => errores[campo] ?? erroresCampo[campo];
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
    const locales = validarRecomendacion(valores);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;
    const { ok, data } = await ejecutar();
    if (ok) onGuardado?.(data);
  }

  return (
    <MarcoFormulario
      titulo={esEdicion ? 'Editar recomendación' : 'Nueva recomendación'}
      descripcion="Un consejo para un tipo de animal: tus clientes lo ven en la ficha pública de la clínica."
      tituloTarjeta="Datos de la recomendación"
      volver={VOLVER}
      pie={
        <>
          <Button variante="secundario" onClick={onCerrar} disabled={enviando}>
            Cancelar
          </Button>
          <Button type="submit" form={ID_FORM} cargando={enviando}>
            {esEdicion ? 'Guardar cambios' : 'Crear recomendación'}
          </Button>
        </>
      }
    >
      <form id={ID_FORM} noValidate onSubmit={alEnviar} className="flex flex-col gap-4">
        {mensajeGeneral && <Alert tipo="error">{mensajeGeneral}</Alert>}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="recomendacion-especie" etiqueta="Especie" error={errorDe('especie')} requerido>
            <Select opciones={OPCIONES_ESPECIE} value={valores.especie} onChange={(e) => cambiar('especie', e.target.value)} />
          </Field>
          <Field id="recomendacion-categoria" etiqueta="Categoría" error={errorDe('categoria')} requerido>
            <Select opciones={OPCIONES_CATEGORIA} value={valores.categoria} onChange={(e) => cambiar('categoria', e.target.value)} />
          </Field>
        </div>

        <Field id="recomendacion-titulo" etiqueta="Título" error={errorDe('titulo')} requerido>
          <Input value={valores.titulo} maxLength={TITULO_MAX} autoComplete="off" data-autofocus onChange={(e) => cambiar('titulo', e.target.value)} />
        </Field>

        <Field
          id="recomendacion-contenido"
          etiqueta="Texto"
          error={errorDe('contenido')}
          requerido
          ayuda={`Texto plano, sin formato ni etiquetas HTML. Consejo general: no reemplaza una consulta veterinaria. ${valores.contenido.length}/${CONTENIDO_MAX}`}
        >
          <Textarea value={valores.contenido} maxLength={CONTENIDO_MAX} rows={6} onChange={(e) => cambiar('contenido', e.target.value)} />
        </Field>

        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-gray-800">
          <input
            type="checkbox"
            checked={valores.activa}
            onChange={(e) => cambiar('activa', e.target.checked)}
            className="h-5 w-5 rounded border-gray-300 text-primary focus:ring-primary"
          />
          <span>
            Visible en la ficha pública
            <span className="block text-xs text-gray-600">Si la desmarcas queda oculta (como borrador): solo el personal la ve.</span>
          </span>
        </label>
      </form>
    </MarcoFormulario>
  );
}

/**
 * Alta y edición de una recomendación como PÁGINA. `recomendacion` = null crea; con una, edita (PATCH parcial).
 * Props: recomendacion, onCerrar, onGuardado(recomendacion).
 */
export default function RecomendacionForm({ recomendacion = null, onCerrar, onGuardado }) {
  return <Formulario recomendacion={recomendacion} onCerrar={onCerrar} onGuardado={onGuardado} />;
}
