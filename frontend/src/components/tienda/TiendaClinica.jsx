import { Search, ShoppingBag } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { FUENTE_SERIF } from '../ficha/piezas';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import ErrorState from '../ui/ErrorState';
import Input from '../ui/Input';
import Skeleton from '../ui/Skeleton';
import CarritoPanel from './CarritoPanel';
import TarjetaProducto from './TarjetaProducto';
import { useTenant } from '../../context/TenantProvider';
import { useCarrito } from '../../context/CarritoProvider';
import { useFetch } from '../../hooks/useFetch';
import { listarProductosPublicos } from '../../services/productoService';
import { textoAviso } from '../../utils/carrito';
import { precio } from '../../utils/formato';
import { CATEGORIAS } from '../../utils/pedidos';

const LIMITE = 12;
const RETARDO_BUSQUEDA_MS = 350;

// Cuadrícula según la plantilla: una columna a 375 px y más columnas al crecer (la densidad cambia con la plantilla).
const REJILLAS = {
  CLASICA: 'grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5',
  EDITORIAL: 'grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
  MOSAICO: 'grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5',
};

function Esqueleto({ variante }) {
  return (
    <div aria-hidden="true" className={REJILLAS[variante] ?? REJILLAS.CLASICA}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="flex gap-3 rounded-2xl border border-gray-200 bg-white p-3 sm:flex-col">
          <Skeleton className="h-24 w-24 shrink-0 rounded-lg sm:h-40 sm:w-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-8 w-24" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Pestaña «Tienda» de la ficha pública: buscador, categorías, catálogo paginado (solo productos activos de la clínica) y el
 * carrito. `variante` es la plantilla de la clínica (CLASICA, EDITORIAL o MOSAICO) y solo cambia el aspecto.
 * Estados: cargando (esqueleto), error (con reintento), vacío (sin productos o sin coincidencias) y lista.
 * Al llegar el catálogo se sincroniza el carrito (precios, stock y agotados) y se avisa de lo que cambió.
 */
export default function TiendaClinica({ variante = 'CLASICA' }) {
  const { clinica } = useTenant();
  const carrito = useCarrito();
  const idBusqueda = useId();
  const [texto, setTexto] = useState('');
  const [q, setQ] = useState('');
  const [categoria, setCategoria] = useState('');
  const [pagina, setPagina] = useState(1);
  const [panelAbierto, setPanelAbierto] = useState(false);
  const [avisos, setAvisos] = useState([]);
  const [aviso, setAviso] = useState('');
  const clinicaId = clinica?.id;

  // Búsqueda con retardo: no se consulta en cada tecla.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(texto.trim());
      setPagina(1);
    }, RETARDO_BUSQUEDA_MS);
    return () => clearTimeout(t);
  }, [texto]);

  const { data, loading, error, refetch } = useFetch(
    (signal) =>
      listarProductosPublicos(
        clinicaId,
        { limite: LIMITE, pagina, ...(q ? { q } : {}), ...(categoria ? { categoria } : {}) },
        { signal },
      ),
    [clinicaId, q, categoria, pagina],
    { enabled: Boolean(clinicaId) },
  );

  const productos = data?.data ?? [];
  const meta = data?.meta;

  // El catálogo vigente corrige el carrito (stock, precio, agotados): se hace una vez por respuesta.
  const sincronizadoCon = useRef(null);
  useEffect(() => {
    if (!data || sincronizadoCon.current === data) return;
    sincronizadoCon.current = data;
    const cambios = carrito.sincronizar(data.data);
    if (cambios.length > 0) setAvisos(cambios);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  function agregar(producto) {
    const { limitado } = carrito.agregar(producto, 1);
    setAviso(
      limitado
        ? `Ya tienes el máximo de «${producto.nombre}» que se puede pedir.`
        : `«${producto.nombre}» se agregó a tu pedido.`,
    );
  }

  const enCarrito = (id) => carrito.lineas.find((l) => l.productoId === id)?.cantidad ?? 0;
  const filtrando = Boolean(q || categoria);
  const serif = variante === 'EDITORIAL' ? { fontFamily: FUENTE_SERIF } : undefined;

  let catalogo;
  if (error) {
    catalogo = <ErrorState titulo="No pudimos cargar la tienda" error={error} onRetry={refetch} />;
  } else if (loading && !data) {
    catalogo = (
      <>
        <p role="status" className="sr-only">
          Cargando productos…
        </p>
        <Esqueleto variante={variante} />
      </>
    );
  } else if (productos.length === 0) {
    catalogo = (
      <EmptyState
        icono={ShoppingBag}
        titulo={filtrando ? 'No encontramos productos' : 'Aún no hay productos'}
        descripcion={
          filtrando
            ? 'Prueba con otra búsqueda o quita la categoría elegida.'
            : 'Esta clínica todavía no publicó su tienda. Vuelve a consultarla pronto.'
        }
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
    );
  } else {
    catalogo = (
      <>
        <ul aria-label="Productos" aria-busy={loading} className={REJILLAS[variante] ?? REJILLAS.CLASICA}>
          {productos.map((p) => (
            <TarjetaProducto key={p.id} producto={p} variante={variante} enCarrito={enCarrito(p.id)} onAgregar={agregar} />
          ))}
        </ul>
        {meta && meta.paginas > 1 && (
          <nav aria-label="Páginas de la tienda" className="mt-6 flex items-center justify-between gap-3">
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
    <section aria-labelledby="titulo-tienda" className={carrito.unidades > 0 ? 'pb-24' : ''}>
      <h2 id="titulo-tienda" style={serif} className="mb-1 text-xl font-semibold text-gray-900 sm:text-2xl">
        Tienda de {clinica?.nombre}
      </h2>
      <p className="mb-4 text-sm text-gray-700">Haz tu pedido aquí y recógelo en la clínica: el pago se hace al recoger.</p>

      <form role="search" aria-label="Buscar en la tienda" onSubmit={(e) => e.preventDefault()} className="mb-3">
        <label htmlFor={idBusqueda} className="sr-only">
          Buscar productos
        </label>
        <div className="relative">
          <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <Input
            id={idBusqueda}
            type="search"
            value={texto}
            maxLength={100}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Buscar productos"
            className="pl-10"
          />
        </div>
      </form>

      <div role="group" aria-label="Categorías" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {[{ valor: '', etiqueta: 'Todos' }, ...CATEGORIAS].map(({ valor, etiqueta }) => (
          <button
            key={valor || 'todos'}
            type="button"
            aria-pressed={categoria === valor}
            onClick={() => {
              setCategoria(valor);
              setPagina(1);
            }}
            className={`inline-flex min-h-[44px] shrink-0 items-center rounded-full border px-5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
              categoria === valor ? 'border-primary bg-primary text-primary-foreground' : 'border-transparent bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {etiqueta}
          </button>
        ))}
      </div>

      {avisos.length > 0 && (
        <Alert tipo="aviso" titulo="Actualizamos tu pedido" className="mb-4">
          <ul className="list-disc pl-4">
            {avisos.map((a) => (
              <li key={`${a.productoId}-${a.motivo}`}>{textoAviso(a)}</li>
            ))}
          </ul>
          <button type="button" onClick={() => setAvisos([])} className="mt-2 text-sm font-medium underline">
            Entendido
          </button>
        </Alert>
      )}

      {/* Región viva: anuncia «se agregó a tu pedido» a los lectores de pantalla. */}
      <p role="status" aria-live="polite" className="sr-only">
        {aviso}
      </p>

      {catalogo}

      {carrito.unidades > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-screen-2xl items-center justify-between gap-3 lg:px-7">
            <p className="text-sm text-gray-800">
              <span className="font-semibold">
                {carrito.unidades} {carrito.unidades === 1 ? 'producto' : 'productos'}
              </span>{' '}
              · <span className="tabular-nums">{precio(carrito.total)}</span>
            </p>
            <Button icono={ShoppingBag} onClick={() => setPanelAbierto(true)}>
              Ver pedido
            </Button>
          </div>
        </div>
      )}

      <CarritoPanel abierto={panelAbierto} onCerrar={() => setPanelAbierto(false)} clinica={clinica} onDesactualizado={refetch} />
    </section>
  );
}
