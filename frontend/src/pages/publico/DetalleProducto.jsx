import { Plus, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { TarjetaProductoGeneral } from '../../components/plataforma/TarjetasGenerales';
import CarritoPanel from '../../components/tienda/CarritoPanel';
import { disponibilidad } from '../../components/tienda/TarjetaProducto';
import ProductoImagen from '../../components/tienda/ProductoImagen';
import Badge from '../../components/ui/Badge';
import Button, { claseBoton } from '../../components/ui/Button';
import ErrorState from '../../components/ui/ErrorState';
import Skeleton from '../../components/ui/Skeleton';
import { CarritoProvider, useCarrito } from '../../context/CarritoProvider';
import { useFetch } from '../../hooks/useFetch';
import { useTituloDocumento } from '../../hooks/useTituloDocumento';
import { listarProductosGenerales, obtenerProductoPublico } from '../../services/productoService';
import { tope } from '../../utils/carrito';
import { precio } from '../../utils/formato';

/** Botones de pedido: el carrito es de la clínica que vende el producto (se crea aquí con su id). */
function AccionesPedido({ producto }) {
  const carrito = useCarrito();
  const [panelAbierto, setPanelAbierto] = useState(false);
  const [aviso, setAviso] = useState('');
  const { agotado } = disponibilidad(producto.stock);
  const enCarrito = carrito.lineas.find((l) => l.productoId === producto.id)?.cantidad ?? 0;
  const alTope = enCarrito >= tope({ stock: producto.stock });

  function agregar() {
    const { limitado } = carrito.agregar(producto, 1);
    setAviso(limitado ? 'Ya tienes el máximo de este producto que se puede pedir.' : 'Se agregó a tu pedido.');
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <Button icono={Plus} disabled={agotado || alTope} onClick={agregar}>
          {agotado ? 'Agotado' : alTope ? 'En tu pedido' : 'Agregar al pedido'}
        </Button>
        {carrito.unidades > 0 && (
          <Button variante="secundario" icono={ShoppingBag} onClick={() => setPanelAbierto(true)}>
            Ver pedido ({carrito.unidades})
          </Button>
        )}
      </div>
      <p role="status" aria-live="polite" className="text-sm text-gray-600">
        {aviso}
      </p>
      <CarritoPanel abierto={panelAbierto} onCerrar={() => setPanelAbierto(false)} clinica={producto.clinica} onDesactualizado={() => {}} />
    </div>
  );
}

function OtrosProductos({ actualId }) {
  const { data } = useFetch((signal) => listarProductosGenerales({ limite: 4 }, { signal }), []);
  const otros = (data?.data ?? []).filter((p) => p.id !== actualId).slice(0, 3);
  if (otros.length === 0) return null;
  return (
    <section aria-labelledby="otros-titulo" className="mt-12">
      <div className="mb-4 flex items-end justify-between gap-3">
        <h2 id="otros-titulo" className="font-marca text-2xl font-semibold text-primary">
          También podría interesarte
        </h2>
        <Link to="/tienda" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-primary hover:underline">
          Volver a la tienda
        </Link>
      </div>
      <ul className="grid gap-4 md:grid-cols-3">
        {otros.map((p) => (
          <TarjetaProductoGeneral key={p.id} producto={p} />
        ))}
      </ul>
    </section>
  );
}

/** Detalle de un producto de la tienda general (`/tienda/:id`): foto, precio, pedido y la clínica que lo vende. */
export default function DetalleProducto() {
  const { id } = useParams();
  const { data: producto, loading, error, refetch } = useFetch((signal) => obtenerProductoPublico(id, { signal }), [id]);
  useTituloDocumento(producto?.nombre ?? 'Producto');

  if (error) {
    const noExiste = error.status === 404 || error.status === 400;
    return (
      <ErrorState
        titulo={noExiste ? 'Producto no encontrado' : 'No pudimos cargar el producto'}
        mensaje={noExiste ? 'Puede que ya no esté a la venta. Revisa la tienda.' : undefined}
        error={error}
        onRetry={noExiste ? undefined : refetch}
      />
    );
  }
  if (loading || !producto) {
    return (
      <div role="status" aria-busy="true">
        <span className="sr-only">Cargando el producto…</span>
        <div aria-hidden="true" className="grid gap-8 md:grid-cols-2">
          <Skeleton className="h-96 w-full rounded-2xl" />
          <div className="flex flex-col gap-4">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      </div>
    );
  }

  const { agotado, pocas, texto } = disponibilidad(producto.stock);
  const clinica = producto.clinica;

  return (
    <>
      <nav aria-label="Ruta" className="mb-6 flex flex-wrap items-center gap-2 text-xs text-gray-600">
        <Link to="/" className="hover:underline">Inicio</Link>
        <span aria-hidden="true">/</span>
        <Link to="/tienda" className="hover:underline">Tienda de productos</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="font-semibold text-gray-900">{producto.nombre}</span>
      </nav>

      <div className="grid gap-8 md:grid-cols-2">
        <ProductoImagen ruta={producto.imagenUrl} alt={producto.nombre} iconoSize={64} className="aspect-square w-full rounded-2xl bg-gray-100" />
        <div className="flex flex-col items-start gap-4">
          <Badge tono="primario">{producto.categoriaNombre}</Badge>
          <h1 className="font-marca text-3xl font-semibold text-primary sm:text-4xl">{producto.nombre}</h1>
          {producto.descripcion && <p className="text-base text-gray-600">{producto.descripcion}</p>}
          <p className="text-3xl font-bold text-gray-900">{precio(producto.precio)}</p>
          {agotado && <Badge tono="neutro">{texto}</Badge>}
          {pocas && <Badge tono="aviso">{texto}</Badge>}
          <p className="text-xs text-gray-600">Confirma el precio y la disponibilidad con la clínica. El pago se hace al recoger el pedido.</p>
          <CarritoProvider clinicaId={clinica.id}>
            <AccionesPedido producto={producto} />
          </CarritoProvider>
        </div>
      </div>

      <div className="mt-10 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section aria-labelledby="acerca-titulo" className="rounded-2xl border border-gray-200 bg-white p-6">
          <h2 id="acerca-titulo" className="font-marca text-xl font-semibold text-primary">
            Acerca de este producto
          </h2>
          <dl className="mt-4 flex flex-col gap-2 text-sm">
            {[
              ['Categoría', producto.categoriaNombre],
              ['Precio', precio(producto.precio)],
              ['Disponibilidad', agotado ? 'Agotado' : pocas ? texto : 'Disponible'],
              ['Ofrecido por', clinica.nombre],
            ].map(([k, v]) => (
              <div key={k} className="grid grid-cols-[8rem_1fr] gap-3 rounded-lg bg-gray-50 px-4 py-3">
                <dt className="font-semibold text-primary">{k}</dt>
                <dd className="text-gray-800">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-gray-600">Revisa la etiqueta y las indicaciones del fabricante antes de ofrecerlo a tu mascota.</p>
        </section>

        <aside aria-labelledby="clinica-titulo" className="rounded-2xl bg-gray-100 p-6">
          <p className="text-[11px] font-bold uppercase tracking-wide text-primary/80">Conoce a quién te acompaña</p>
          <p className="mt-2 text-sm text-gray-600">Ofrecido por</p>
          <h2 id="clinica-titulo" className="font-marca text-2xl font-semibold text-primary">
            {clinica.nombre}
          </h2>
          <p className="mt-2 text-sm text-gray-600">Conoce los servicios, horarios y consejos de la clínica antes de elegir.</p>
          <div className="mt-4 flex flex-col items-start gap-2">
            <Link to={`/c/${clinica.slug}`} className={claseBoton()}>
              Visitar la veterinaria
            </Link>
            <Link to={`/c/${clinica.slug}/tienda`} className={claseBoton({ variante: 'secundario' })}>
              Ver su tienda
            </Link>
          </div>
        </aside>
      </div>

      <OtrosProductos actualId={producto.id} />
    </>
  );
}
