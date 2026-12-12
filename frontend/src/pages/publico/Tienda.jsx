import { Search, ShoppingBag } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import PaginacionSimple from '../../components/plataforma/PaginacionSimple';
import { TarjetaProductoGeneral } from '../../components/plataforma/TarjetasGenerales';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import Input from '../../components/ui/Input';
import Skeleton from '../../components/ui/Skeleton';
import { useFetch } from '../../hooks/useFetch';
import { useTituloDocumento } from '../../hooks/useTituloDocumento';
import { listarProductosGenerales } from '../../services/productoService';
import { CATEGORIAS } from '../../utils/pedidos';

const LIMITE = 12;
const RETARDO_BUSQUEDA_MS = 350;

/**
 * Tienda general (`/tienda`, diseño «Tienda de mascotas»): los productos de todas las clínicas activas, con búsqueda y categorías.
 * Cada producto lleva al detalle, desde donde se pide en la clínica que lo vende.
 */
export default function Tienda() {
  const idBusqueda = useId();
  const [texto, setTexto] = useState('');
  const [q, setQ] = useState('');
  const [categoria, setCategoria] = useState('');
  const [pagina, setPagina] = useState(1);
  useTituloDocumento('Tienda de productos');

  // Búsqueda con retardo: no se consulta en cada tecla.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(texto.trim());
      setPagina(1);
    }, RETARDO_BUSQUEDA_MS);
    return () => clearTimeout(t);
  }, [texto]);

  const { data, loading, error, refetch } = useFetch(
    (signal) => listarProductosGenerales({ limite: LIMITE, pagina, ...(q ? { q } : {}), ...(categoria ? { categoria } : {}) }, { signal }),
    [q, categoria, pagina],
  );
  const productos = data?.data ?? [];
  const filtrando = Boolean(q || categoria);

  return (
    <>
      <section className="mb-8 rounded-3xl bg-primary px-6 py-12 text-primary-foreground sm:px-12">
        <p className="mb-3 inline-flex rounded-full bg-secondary px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-secondary-foreground">Clinipet shop · hecho para ellos</p>
        <h1 className="max-w-2xl font-marca text-4xl font-semibold leading-tight sm:text-5xl">Tienda de productos</h1>
        <p className="mt-4 max-w-xl text-base opacity-90">Comida, juguetes y pequeños mimos de las veterinarias de Clinipet. Elige un producto y pídelo en la clínica que lo ofrece.</p>
      </section>

      <form role="search" aria-label="Buscar en la tienda" onSubmit={(e) => e.preventDefault()} className="mb-3">
        <label htmlFor={idBusqueda} className="sr-only">
          Buscar productos
        </label>
        <div className="relative">
          <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <Input id={idBusqueda} type="search" value={texto} maxLength={100} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar alimentos, juguetes, accesorios…" className="pl-10" />
        </div>
      </form>

      <div role="group" aria-label="Categorías" className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {[{ valor: '', etiqueta: 'Todos' }, ...CATEGORIAS].map(({ valor, etiqueta }) => (
          <button
            key={valor || 'todos'}
            type="button"
            aria-pressed={categoria === valor}
            onClick={() => {
              setCategoria(valor);
              setPagina(1);
            }}
            className={`inline-flex min-h-[44px] shrink-0 items-center rounded-full px-5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
              categoria === valor ? 'bg-primary text-primary-foreground' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {etiqueta}
          </button>
        ))}
      </div>

      <section aria-label="Productos" aria-busy={loading}>
        {error && <ErrorState titulo="No pudimos cargar la tienda" error={error} onRetry={refetch} />}
        {!error && loading && !data && (
          <>
            <p role="status" className="sr-only">
              Cargando productos…
            </p>
            <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-72 w-full rounded-2xl" />
              ))}
            </div>
          </>
        )}
        {!error && data && productos.length === 0 && (
          <EmptyState
            icono={ShoppingBag}
            titulo={filtrando ? 'No encontramos productos' : 'Aún no hay productos'}
            descripcion={filtrando ? 'Prueba con otra búsqueda o quita la categoría elegida.' : 'Las clínicas todavía no publicaron productos. Vuelve pronto.'}
            accion={
              filtrando ? (
                <Button
                  variante="secundario"
                  onClick={() => {
                    setTexto('');
                    setQ('');
                    setCategoria('');
                    setPagina(1);
                  }}
                >
                  Quitar filtros
                </Button>
              ) : null
            }
          />
        )}
        {productos.length > 0 && (
          <>
            <p role="status" aria-live="polite" className="mb-3 text-sm text-gray-600">
              {data.meta.total === 1 ? '1 producto' : `${data.meta.total} productos`}
            </p>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {productos.map((p) => (
                <TarjetaProductoGeneral key={p.id} producto={p} />
              ))}
            </ul>
          </>
        )}
        <PaginacionSimple meta={data?.meta} onCambiar={setPagina} etiqueta="Páginas de la tienda" />
      </section>
    </>
  );
}
