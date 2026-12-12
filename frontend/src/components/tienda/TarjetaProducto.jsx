import { Plus } from 'lucide-react';
import { FUENTE_MONO, FUENTE_SERIF } from '../ficha/piezas';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { precio } from '../../utils/formato';
import { tope } from '../../utils/carrito';
import ProductoImagen from './ProductoImagen';

/** Stock a partir del cual se avisa «Últimas unidades». */
const POCO_STOCK = 5;

/** Disponibilidad de un producto público: { agotado, pocas, texto }. */
export function disponibilidad(stock) {
  const n = Number(stock) || 0;
  if (n <= 0) return { agotado: true, pocas: false, texto: 'Agotado' };
  if (n <= POCO_STOCK) return { agotado: false, pocas: true, texto: n === 1 ? 'Última unidad' : `Últimas ${n} unidades` };
  return { agotado: false, pocas: false, texto: '' };
}

// Fondos pastel del recuadro de imagen cuando el producto no tiene foto (uno por producto, estable).
const PASTELES = ['bg-[#ecf0df]', 'bg-[#f5e4d2]', 'bg-[#eae5f2]', 'bg-[#e1ece5]'];
const pastelDe = (id = '') => PASTELES[[...String(id)].reduce((suma, c) => suma + c.charCodeAt(0), 0) % PASTELES.length];

// Tres variantes visuales, una por plantilla de la ficha (CLASICA «Consultorio», EDITORIAL «Cercana», MOSAICO «Panel»).
const VARIANTES = {
  CLASICA: {
    tarjeta: 'flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white',
    imagen: 'h-40 w-full shrink-0 sm:h-44',
    cuerpo: 'flex min-w-0 flex-1 flex-col p-4 sm:p-5',
    titulo: 'text-base font-semibold leading-snug text-gray-900 sm:text-[17px]',
    precio: 'text-xl font-bold text-gray-900',
    pastel: true,
    estilo: undefined,
    estiloPrecio: undefined,
  },
  EDITORIAL: {
    tarjeta: 'flex flex-col gap-4 border-t border-gray-200 pt-6',
    imagen: 'aspect-[4/3] w-full rounded-3xl',
    cuerpo: 'flex min-w-0 flex-1 flex-col',
    titulo: 'text-2xl font-semibold leading-snug text-gray-900',
    precio: 'text-lg font-semibold text-gray-900',
    estilo: { fontFamily: FUENTE_SERIF },
    estiloPrecio: undefined,
  },
  MOSAICO: {
    tarjeta: 'flex gap-3 rounded-xl border border-gray-300 bg-white p-3 sm:flex-col',
    imagen: 'h-20 w-20 shrink-0 rounded-lg sm:h-32 sm:w-full',
    cuerpo: 'flex min-w-0 flex-1 flex-col',
    titulo: 'text-sm font-semibold text-gray-900',
    precio: 'text-sm font-semibold tabular-nums text-gray-900',
    estilo: undefined,
    estiloPrecio: { fontFamily: FUENTE_MONO },
  },
};

/**
 * Tarjeta de un producto de la tienda pública. `variante` es la plantilla de la clínica. `enCarrito` son las unidades que ya
 * hay en el pedido: el botón «Agregar» se deshabilita al llegar al tope (20 o el stock). Un producto agotado no se agrega.
 */
export default function TarjetaProducto({ producto, variante = 'CLASICA', enCarrito = 0, onAgregar }) {
  const v = VARIANTES[variante] ?? VARIANTES.CLASICA;
  const { agotado, pocas, texto } = disponibilidad(producto.stock);
  const alTope = enCarrito >= tope({ stock: producto.stock });

  return (
    <li className={v.tarjeta}>
      <ProductoImagen ruta={producto.imagenUrl} className={`${v.imagen} ${v.pastel ? pastelDe(producto.id) : ''}`} />
      <div className={v.cuerpo}>
        <h3 style={v.estilo} className={v.titulo}>
          {producto.nombre}
        </h3>
        {producto.categoriaNombre && <p className="order-first mb-1 text-[11px] font-bold uppercase tracking-wide text-primary">{producto.categoriaNombre}</p>}
        {producto.descripcion && <p className="mt-1 line-clamp-2 text-sm text-gray-700">{producto.descripcion}</p>}

        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-3">
          <div className="flex flex-col items-start gap-1">
            <p style={v.estiloPrecio} className={v.precio}>
              {precio(producto.precio)}
            </p>
            {agotado && <Badge tono="neutro">{texto}</Badge>}
            {pocas && <Badge tono="aviso">{texto}</Badge>}
          </div>
          <Button
            tamano="sm"
            icono={Plus}
            disabled={agotado || alTope}
            onClick={() => onAgregar?.(producto)}
            aria-label={
              agotado
                ? `${producto.nombre}: agotado`
                : alTope
                  ? `${producto.nombre}: ya agregaste el máximo`
                  : `Agregar ${producto.nombre} al pedido`
            }
          >
            {alTope && !agotado ? 'En tu pedido' : 'Agregar'}
          </Button>
        </div>
        {enCarrito > 0 && <p className="mt-1 text-xs font-medium text-primary">En tu pedido: {enCarrito}</p>}
      </div>
    </li>
  );
}
