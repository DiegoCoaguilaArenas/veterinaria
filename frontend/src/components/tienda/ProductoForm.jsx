import { useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import MarcoFormulario from '../ui/MarcoFormulario';
import Select from '../ui/Select';
import Textarea from '../ui/Textarea';
import ImagenSelector from './ImagenSelector';
import { useMutation } from '../../hooks/useMutation';
import { actualizarProducto, crearProducto, eliminarImagenProducto, subirImagenProducto } from '../../services/productoService';
import { extraerError } from '../../services/api';
import { mensajeErrorImagen } from '../../utils/imagenes';
import { CATEGORIAS } from '../../utils/pedidos';

const ID_FORM = 'producto-form';
const VOLVER = { to: '/panel/productos', texto: 'Volver a productos' };
const CAMPOS = ['nombre', 'descripcion', 'precio', 'stock', 'categoria', 'activo'];
const OPCIONES_CATEGORIA = CATEGORIAS.map((c) => ({ valor: c.valor, etiqueta: c.etiqueta }));

function valoresIniciales(producto) {
  return {
    nombre: producto?.nombre ?? '',
    descripcion: producto?.descripcion ?? '',
    precio: producto ? String(producto.precio) : '',
    stock: producto ? String(producto.stock) : '0',
    categoria: producto?.categoria ?? 'OTRO',
    activo: producto?.activo ?? true,
  };
}

/** Validación local (espejo de producto.schema.js del backend); devuelve { campo: mensaje }. */
export function validarProducto(v) {
  const errores = {};
  const nombre = v.nombre.trim();
  if (nombre.length < 2) errores.nombre = 'El nombre debe tener al menos 2 caracteres.';
  else if (nombre.length > 100) errores.nombre = 'El nombre no puede superar 100 caracteres.';

  if (v.descripcion.trim().length > 1000) errores.descripcion = 'La descripción no puede superar 1000 caracteres.';

  if (v.precio.trim() === '') errores.precio = 'Indica el precio.';
  else {
    const precio = Number(v.precio);
    if (!Number.isFinite(precio) || precio < 0) errores.precio = 'El precio debe ser un número mayor o igual a 0.';
    else if (precio > 99999999.99) errores.precio = 'El precio es demasiado alto.';
    else if (Math.abs(precio * 100 - Math.round(precio * 100)) > 1e-6) errores.precio = 'Usa como máximo 2 decimales.';
  }

  const stock = Number(v.stock);
  if (v.stock.trim() === '' || !Number.isInteger(stock)) errores.stock = 'Indica el stock como un número entero.';
  else if (stock < 0 || stock > 1000000) errores.stock = 'El stock debe estar entre 0 y 1 000 000.';
  return errores;
}

/** Payload COMPLETO para crear. */
function aPayloadCompleto(v) {
  return {
    nombre: v.nombre.trim(),
    ...(v.descripcion.trim() ? { descripcion: v.descripcion.trim() } : {}),
    precio: Number(v.precio),
    stock: Number(v.stock),
    categoria: v.categoria,
    activo: v.activo,
  };
}

/** PATCH parcial: solo lo que cambió respecto del producto guardado. `descripcion` vacía la borra (null). */
export function cambiosDe(v, producto) {
  const nuevo = aPayloadCompleto(v);
  const cambios = {};
  if (nuevo.nombre !== producto.nombre) cambios.nombre = nuevo.nombre;
  if ((nuevo.descripcion ?? null) !== (producto.descripcion ?? null)) cambios.descripcion = nuevo.descripcion ?? null;
  if (nuevo.precio !== Number(producto.precio)) cambios.precio = nuevo.precio;
  if (nuevo.stock !== producto.stock) cambios.stock = nuevo.stock;
  if (nuevo.categoria !== producto.categoria) cambios.categoria = nuevo.categoria;
  if (nuevo.activo !== producto.activo) cambios.activo = nuevo.activo;
  return cambios;
}

function Formulario({ producto, onCerrar, onGuardado }) {
  // `base` es el producto ya guardado en el servidor. Si crear funciona pero la imagen falla, pasa a ser el producto
  // creado: el siguiente envío solo reintenta la imagen (no crea un duplicado).
  const [base, setBase] = useState(producto);
  const esEdicion = Boolean(base);
  const [valores, setValores] = useState(() => valoresIniciales(producto));
  const [errores, setErrores] = useState({});
  const [archivo, setArchivo] = useState(null);
  const [quitarImagen, setQuitarImagen] = useState(false);
  const [errorImagen, setErrorImagen] = useState(null);

  const { ejecutar, enviando, error, erroresCampo, limpiar } = useMutation(async () => {
    // 1) Datos del producto.
    let actual = base;
    if (!actual) {
      actual = await crearProducto(aPayloadCompleto(valores));
      setBase(actual);
    } else {
      const cambios = cambiosDe(valores, actual);
      if (Object.keys(cambios).length > 0) {
        actual = await actualizarProducto(actual.id, cambios);
        setBase(actual);
      }
    }
    // 2) Imagen (si falla, el producto YA quedó guardado: se informa sin perderlo).
    let fallo = null;
    try {
      if (archivo) actual = await subirImagenProducto(actual.id, archivo);
      else if (quitarImagen && actual.imagenUrl) actual = await eliminarImagenProducto(actual.id);
      if (archivo || quitarImagen) {
        setBase(actual);
        setArchivo(null);
        setQuitarImagen(false);
      }
    } catch (err) {
      fallo = extraerError(err);
    }
    return { producto: actual, fallo };
  });

  function cambiar(campo, valor) {
    setValores((previo) => ({ ...previo, [campo]: valor }));
    setErrores((previo) => (previo[campo] ? { ...previo, [campo]: undefined } : previo));
    if (error) limpiar();
  }

  const duplicado = error?.codigo === 'PRODUCTO_DUPLICADO' ? 'Ya existe un producto con ese nombre.' : undefined;
  const errorDe = (campo) => errores[campo] ?? erroresCampo[campo] ?? (campo === 'nombre' ? duplicado : undefined);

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
    const locales = validarProducto(valores);
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;
    setErrorImagen(null);
    const { ok, data } = await ejecutar();
    if (!ok) return;
    if (data.fallo) {
      // El producto se guardó, la imagen no: la lista de fondo se actualiza y el formulario sigue abierto para reintentar.
      setErrorImagen(`El producto se guardó, pero la imagen no: ${mensajeErrorImagen(data.fallo)}`);
      onGuardado?.(data.producto, { cerrar: false });
      return;
    }
    onGuardado?.(data.producto, { cerrar: true });
  }

  return (
    <MarcoFormulario
      titulo={esEdicion ? 'Editar producto' : 'Nuevo producto'}
      descripcion={esEdicion ? 'Actualiza los datos, el stock o la imagen del producto.' : 'Agrega un artículo al catálogo de la tienda.'}
      tituloTarjeta="Datos del producto"
      volver={VOLVER}
      pie={
        <>
          <Button variante="secundario" onClick={onCerrar} disabled={enviando}>
            {errorImagen ? 'Cerrar' : 'Cancelar'}
          </Button>
          <Button type="submit" form={ID_FORM} cargando={enviando}>
            {esEdicion ? 'Guardar cambios' : 'Crear producto'}
          </Button>
        </>
      }
    >
      <form id={ID_FORM} noValidate onSubmit={alEnviar} className="flex flex-col gap-4">
        {mensajeGeneral && <Alert tipo="error">{mensajeGeneral}</Alert>}

        <Field id="producto-nombre" etiqueta="Nombre" error={errorDe('nombre')} requerido>
          <Input value={valores.nombre} maxLength={100} autoComplete="off" data-autofocus onChange={(e) => cambiar('nombre', e.target.value)} />
        </Field>

        <Field id="producto-descripcion" etiqueta="Descripción" error={errorDe('descripcion')} ayuda="Opcional.">
          <Textarea value={valores.descripcion} maxLength={1000} rows={3} onChange={(e) => cambiar('descripcion', e.target.value)} />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="producto-precio" etiqueta="Precio (S/)" error={errorDe('precio')} requerido>
            <Input type="number" inputMode="decimal" min={0} step={0.01} value={valores.precio} onChange={(e) => cambiar('precio', e.target.value)} />
          </Field>
          <Field id="producto-stock" etiqueta="Stock (unidades)" error={errorDe('stock')} requerido ayuda="Se descuenta al confirmar un pedido.">
            <Input type="number" inputMode="numeric" min={0} step={1} value={valores.stock} onChange={(e) => cambiar('stock', e.target.value)} />
          </Field>
        </div>

        <Field id="producto-categoria" etiqueta="Categoría" error={errorDe('categoria')} requerido>
          <Select opciones={OPCIONES_CATEGORIA} value={valores.categoria} onChange={(e) => cambiar('categoria', e.target.value)} />
        </Field>

        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-gray-800">
          <input
            type="checkbox"
            checked={valores.activo}
            onChange={(e) => cambiar('activo', e.target.checked)}
            className="h-5 w-5 rounded border-gray-300 text-primary focus:ring-primary"
          />
          <span>
            Visible en la tienda
            <span className="block text-xs text-gray-600">Si lo desmarcas, los clientes no lo ven ni lo pueden pedir.</span>
          </span>
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-gray-800">Imagen</legend>
          <ImagenSelector
            actual={base?.imagenUrl ?? null}
            archivo={archivo}
            onElegir={setArchivo}
            quitar={quitarImagen}
            onQuitar={setQuitarImagen}
            disabled={enviando}
            error={errorImagen}
          />
        </fieldset>
      </form>
    </MarcoFormulario>
  );
}

/**
 * Alta y edición de un producto como PÁGINA (con su imagen). `producto` = null crea; con un producto, edita (PATCH parcial).
 * Props: producto, onCerrar, onGuardado(producto, { cerrar }) — `cerrar: false` indica que el producto se guardó pero la
 * imagen falló (se queda en la página para reintentar; no hay que salir).
 */
export default function ProductoForm({ producto = null, onCerrar, onGuardado }) {
  return <Formulario producto={producto} onCerrar={onCerrar} onGuardado={onGuardado} />;
}
