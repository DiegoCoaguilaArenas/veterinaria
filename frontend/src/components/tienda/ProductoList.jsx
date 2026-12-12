import { Package, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import ErrorState from '../ui/ErrorState';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Skeleton from '../ui/Skeleton';
import ResumenPanel from '../panel/ResumenPanel';
import ProductoForm from './ProductoForm';
import ProductoImagen from './ProductoImagen';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { extraerError } from '../../services/api';
import { actualizarProducto, eliminarProducto, listarProductos } from '../../services/productoService';
import { precio } from '../../utils/formato';
import { CATEGORIAS, etiquetaCategoria } from '../../utils/pedidos';

const LIMITE = 10;
const RETARDO_BUSQUEDA_MS = 350;

const FILTROS_ESTADO = {
  todos: { etiqueta: 'Todos', params: {} },
  activos: { etiqueta: 'Visibles en la tienda', params: { activo: true } },
  inactivos: { etiqueta: 'Ocultos', params: { activo: false } },
  bajoStock: { etiqueta: 'Con poco stock', params: { bajoStock: true } },
};
const OPCIONES_ESTADO = Object.entries(FILTROS_ESTADO).map(([valor, { etiqueta }]) => ({ valor, etiqueta }));
const OPCIONES_CATEGORIA = [{ valor: '', etiqueta: 'Todas' }, ...CATEGORIAS.map((c) => ({ valor: c.valor, etiqueta: c.etiqueta }))];

const MENSAJE_CON_PEDIDOS = 'Este producto tiene pedidos y no se puede eliminar. Ocúltalo de la tienda en su lugar.';

/**
 * Catálogo de productos de la tienda de la clínica.
 * Estados: cargando (esqueletos), error (reintento), vacío (con «Crear primer producto» para el admin) y lista paginada.
 * `puedeEditar` (ADMIN_CLINICA) habilita nuevo, editar, eliminar y el interruptor visible/oculto; el veterinario solo consulta.
 */
export default function ProductoList({ puedeEditar = false }) {
  const { confirmar, dialogo } = useConfirmacion();
  const [texto, setTexto] = useState('');
  const [q, setQ] = useState('');
  const [categoria, setCategoria] = useState('');
  const [estado, setEstado] = useState('todos');
  const [pagina, setPagina] = useState(1);
  const [enVuelo, setEnVuelo] = useState(() => new Set()); // ids con PATCH en curso
  const [aviso, setAviso] = useState(null); // { tipo: 'ok' | 'error', texto }
  const [formulario, setFormulario] = useState({ abierto: false, producto: null });

  // Búsqueda con retardo: no se consulta en cada tecla.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(texto.trim());
      setPagina(1);
    }, RETARDO_BUSQUEDA_MS);
    return () => clearTimeout(t);
  }, [texto]);

  const { data, loading, error, refetch, setData } = useFetch(
    (signal) =>
      listarProductos(
        { limite: LIMITE, pagina, ...(q ? { q } : {}), ...(categoria ? { categoria } : {}), ...FILTROS_ESTADO[estado].params },
        { signal },
      ),
    [q, categoria, estado, pagina],
  );
  const eliminacion = useMutation(eliminarProducto);

  const productos = data?.data ?? [];
  const meta = data?.meta;
  const hayFiltros = Boolean(q || categoria || estado !== 'todos');

  async function alternar(producto) {
    const activo = !producto.activo;
    setAviso(null);
    setEnVuelo((previo) => new Set(previo).add(producto.id));
    try {
      const actualizado = await actualizarProducto(producto.id, { activo });
      setData((previo) =>
        previo ? { ...previo, data: previo.data.map((p) => (p.id === producto.id ? { ...p, ...actualizado, activo } : p)) } : previo,
      );
      setAviso({ tipo: 'ok', texto: `«${producto.nombre}» ${activo ? 'ahora es visible en la tienda' : 'quedó oculto de la tienda'}.` });
      // Con un filtro de visibilidad el producto ya no pertenece a la lista actual.
      if (estado === 'activos' || estado === 'inactivos') refetch();
    } catch (err) {
      setAviso({ tipo: 'error', texto: extraerError(err).mensaje });
    } finally {
      setEnVuelo((previo) => {
        const siguiente = new Set(previo);
        siguiente.delete(producto.id);
        return siguiente;
      });
    }
  }

  async function pedirEliminar(producto) {
    setAviso(null);
    const ok = await confirmar({
      titulo: 'Eliminar el producto',
      descripcion: 'Se borrará el producto y su imagen. Esta acción no se puede deshacer.',
      resumen: [
        { etiqueta: 'Producto', valor: producto.nombre },
        { etiqueta: 'Precio', valor: precio(producto.precio) },
      ],
      textoConfirmar: 'Eliminar producto',
      variante: 'peligro',
    });
    if (!ok) return;
    const { ok: eliminado, error: fallo } = await eliminacion.ejecutar(producto.id);
    if (eliminado) {
      setAviso({ tipo: 'ok', texto: `Producto «${producto.nombre}» eliminado.` });
      // Si era el último de la página, se retrocede una para no quedar en una página vacía.
      if (productos.length === 1 && pagina > 1) setPagina((p) => p - 1);
      else refetch();
    } else {
      setAviso({ tipo: 'error', texto: fallo.codigo === 'PRODUCTO_CON_PEDIDOS' ? MENSAJE_CON_PEDIDOS : fallo.mensaje });
    }
  }

  const abrirNuevo = () => setFormulario({ abierto: true, producto: null });
  const abrirEdicion = (producto) => setFormulario({ abierto: true, producto });
  const cerrarFormulario = () => setFormulario((previo) => ({ ...previo, abierto: false }));
  function alGuardar(guardado, { cerrar }) {
    setAviso(null);
    if (cerrar) cerrarFormulario();
    refetch();
  }

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar los productos" error={error} onRetry={refetch} />;
  } else if (loading && !data) {
    contenido = (
      <div className="flex flex-col gap-3" aria-busy="true">
        <p role="status" className="sr-only">
          Cargando productos…
        </p>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  } else if (productos.length === 0) {
    contenido = (
      <EmptyState
        icono={Package}
        titulo={hayFiltros ? 'Sin resultados' : 'Aún no tienes productos'}
        descripcion={
          hayFiltros
            ? 'Ningún producto coincide con esos filtros.'
            : puedeEditar
              ? 'Agrega tu primer producto para que tus clientes puedan pedirlo y recogerlo en la clínica.'
              : 'La clínica todavía no cargó productos.'
        }
        accion={
          hayFiltros ? (
            <Button
              variante="secundario"
              onClick={() => {
                setTexto('');
                setQ('');
                setCategoria('');
                setEstado('todos');
                setPagina(1);
              }}
            >
              Quitar filtros
            </Button>
          ) : puedeEditar ? (
            <Button icono={Plus} onClick={abrirNuevo}>
              Crear primer producto
            </Button>
          ) : null
        }
      />
    );
  } else {
    contenido = (
      <>
        <ul aria-label="Productos de la tienda" aria-busy={loading} className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {productos.map((producto) => (
            <li key={producto.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:px-5">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <ProductoImagen ruta={producto.imagenUrl} className="h-16 w-16 shrink-0 rounded-lg" iconoSize={22} />
                <div className="min-w-0 flex-1">
                  <p className={`break-words font-medium ${producto.activo ? 'text-gray-900' : 'text-gray-500'}`}>{producto.nombre}</p>
                  <p className="text-sm text-gray-600">
                    {etiquetaCategoria(producto.categoria)} · <span className="font-semibold tabular-nums text-gray-900">{precio(producto.precio)}</span>
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-gray-700">
                    <span className="tabular-nums">
                      {producto.stock} {producto.stock === 1 ? 'unidad' : 'unidades'}
                    </span>
                    {producto.stock === 0 ? (
                      <Badge tono="peligro">Agotado</Badge>
                    ) : producto.stockBajo ? (
                      <Badge tono="aviso">Poco stock</Badge>
                    ) : null}
                    {!producto.activo && <Badge tono="neutro">Oculto</Badge>}
                  </p>
                </div>
              </div>

              {puedeEditar ? (
                <div className="flex items-center justify-between gap-2 sm:justify-end">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={producto.activo}
                    aria-label={`Producto ${producto.nombre} visible en la tienda`}
                    title={producto.activo ? 'Ocultar de la tienda' : 'Mostrar en la tienda'}
                    disabled={enVuelo.has(producto.id)}
                    onClick={() => alternar(producto)}
                    className="inline-flex h-11 w-14 shrink-0 items-center justify-center rounded-full disabled:cursor-wait disabled:opacity-50"
                  >
                    <span aria-hidden="true" className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${producto.activo ? 'bg-primary' : 'bg-gray-300'}`}>
                      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${producto.activo ? 'translate-x-5' : 'translate-x-0.5'}`} />
                    </span>
                  </button>
                  <Button variante="secundario" tamano="sm" icono={Pencil} aria-label={`Editar ${producto.nombre}`} onClick={() => abrirEdicion(producto)}>
                    Editar
                  </Button>
                  <Button
                    variante="fantasma"
                    tamano="sm"
                    icono={Trash2}
                    aria-label={`Eliminar ${producto.nombre}`}
                    disabled={eliminacion.enviando}
                    onClick={() => pedirEliminar(producto)}
                    className="text-red-700 hover:bg-red-50"
                  >
                    Eliminar
                  </Button>
                </div>
              ) : (
                <Badge tono={producto.activo ? 'primario' : 'neutro'} className="self-start sm:self-center">
                  {producto.activo ? 'Visible' : 'Oculto'}
                </Badge>
              )}
            </li>
          ))}
        </ul>

        {meta && meta.paginas > 1 && (
          <nav aria-label="Páginas de productos" className="mt-2 flex items-center justify-between gap-3">
            <Button variante="secundario" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>
              Anterior
            </Button>
            <p className="text-sm text-gray-700">
              Página {meta.pagina} de {meta.paginas}
            </p>
            <Button variante="secundario" disabled={pagina >= meta.paginas} onClick={() => setPagina((p) => p + 1)}>
              Siguiente
            </Button>
          </nav>
        )}
      </>
    );
  }

  return (
    <section aria-label="Productos de la clínica" className="flex flex-col gap-4">
      {data && (
        <ResumenPanel
          etiqueta="Resumen de productos"
          items={[
            { titulo: 'En el listado', valor: meta?.total ?? productos.length, nota: hayFiltros ? 'Con los filtros elegidos' : 'Productos del catálogo' },
            { titulo: 'Visibles', valor: productos.filter((p) => p.activo).length, nota: 'En la tienda (esta página)' },
            { titulo: 'Con poco stock', valor: productos.filter((p) => p.stockBajo).length, nota: 'Pocas unidades (esta página)' },
          ]}
        />
      )}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="buscar-producto" className="text-sm font-medium text-gray-800">
              Buscar
            </label>
            <div className="relative">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <Input id="buscar-producto" type="search" value={texto} placeholder="Nombre del producto" maxLength={100} onChange={(e) => setTexto(e.target.value)} className="pl-9" />
            </div>
          </div>
          <Field id="categoria-producto" etiqueta="Categoría">
            <Select
              opciones={OPCIONES_CATEGORIA}
              value={categoria}
              onChange={(e) => {
                setCategoria(e.target.value);
                setPagina(1);
              }}
            />
          </Field>
          <Field id="estado-producto" etiqueta="Mostrar">
            <Select
              opciones={OPCIONES_ESTADO}
              value={estado}
              onChange={(e) => {
                setEstado(e.target.value);
                setPagina(1);
              }}
            />
          </Field>
        </div>
        {puedeEditar && (
          <Button icono={Plus} onClick={abrirNuevo}>
            Nuevo producto
          </Button>
        )}
      </div>

      {/* Región viva: los lectores de pantalla anuncian el resultado de las acciones. */}
      <p role={aviso?.tipo === 'error' ? 'alert' : 'status'} className={`min-h-5 text-sm ${aviso?.tipo === 'error' ? 'text-red-700' : 'text-primary'}`}>
        {aviso?.texto}
      </p>

      {contenido}

      {puedeEditar && <ProductoForm abierto={formulario.abierto} producto={formulario.producto} onCerrar={cerrarFormulario} onGuardado={alGuardar} />}
      {dialogo}
    </section>
  );
}
