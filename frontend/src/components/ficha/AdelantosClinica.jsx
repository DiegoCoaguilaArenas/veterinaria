import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import ProductoImagen from '../tienda/ProductoImagen';
import { useFetch } from '../../hooks/useFetch';
import { listarProductosPublicos } from '../../services/productoService';
import { listarRecomendacionesPublicas } from '../../services/recomendacionService';
import { precio } from '../../utils/formato';
import { infoCategoria } from '../../utils/recomendaciones';
import { FUENTE_MONO, FUENTE_SERIF } from './piezas';

// Un aspecto por plantilla de la ficha: CLASICA «Consultorio» (tarjetas), EDITORIAL «Cercana» (lectura en una columna, serifa)
// y MOSAICO «Panel» (baldosas densas, cifras en monoespaciado).
const ESTILOS = {
  CLASICA: {
    seccion: 'mt-10',
    titulo: 'font-marca text-2xl font-semibold text-primary',
    estiloTitulo: undefined,
    lista: 'grid gap-4 md:grid-cols-3',
    consejo: 'flex flex-col gap-2 rounded-2xl border border-gray-200 bg-white p-5',
    producto: 'flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white',
    imagen: 'h-36 w-full bg-gray-100',
    cuerpoProducto: 'flex flex-1 flex-col gap-1 p-4',
    precio: 'mt-auto pt-2 text-lg font-bold text-gray-900',
    estiloPrecio: undefined,
  },
  EDITORIAL: {
    seccion: 'mt-16',
    titulo: 'text-3xl font-semibold leading-tight text-gray-900',
    estiloTitulo: { fontFamily: FUENTE_SERIF },
    lista: 'grid grid-cols-1 lg:grid-cols-3 lg:gap-x-12',
    consejo: 'flex flex-col gap-2 border-t border-gray-200 py-6 first:border-t-0 first:pt-0 lg:border-t-2 lg:border-primary/30 lg:pt-5 lg:first:border-t-2 lg:first:pt-5',
    producto: 'flex gap-4 border-t border-gray-200 py-6 first:border-t-0 first:pt-0 lg:border-t-2 lg:border-primary/30 lg:pt-5 lg:first:border-t-2 lg:first:pt-5',
    imagen: 'h-24 w-24 shrink-0 rounded-2xl bg-gray-100',
    cuerpoProducto: 'flex min-w-0 flex-1 flex-col gap-1',
    precio: 'pt-1 text-lg font-semibold text-gray-900',
    estiloPrecio: undefined,
  },
  MOSAICO: {
    seccion: 'sm:col-span-6',
    titulo: 'text-base font-semibold text-gray-900',
    estiloTitulo: undefined,
    lista: 'grid grid-cols-1 gap-3 sm:grid-cols-3',
    consejo: 'flex flex-col gap-1 rounded-xl border border-gray-300 bg-white p-4',
    producto: 'flex flex-col overflow-hidden rounded-xl border border-gray-300 bg-white',
    imagen: 'h-28 w-full bg-gray-100',
    cuerpoProducto: 'flex flex-1 flex-col gap-0.5 p-3',
    precio: 'mt-auto pt-1 text-sm font-semibold tabular-nums text-gray-900',
    estiloPrecio: { fontFamily: FUENTE_MONO },
  },
};
const estilo = (variante) => ESTILOS[variante] ?? ESTILOS.CLASICA;

function Seccion({ id, titulo, enlace, variante, children }) {
  const e = estilo(variante);
  return (
    <section aria-labelledby={id} className={e.seccion}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h2 id={id} style={e.estiloTitulo} className={e.titulo}>
          {titulo}
        </h2>
        <Link to={enlace.to} className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          {enlace.texto}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      {children}
    </section>
  );
}

/** Adelanto de los consejos de la clínica (tres) con enlace a la sección completa. Se oculta si no hay ninguno. */
export function ConsejosDeLaClinica({ clinicaId, slug, variante = 'CLASICA' }) {
  const e = estilo(variante);
  const { data } = useFetch((signal) => listarRecomendacionesPublicas(clinicaId, { limite: 3 }, { signal }), [clinicaId], { enabled: Boolean(clinicaId) });
  const consejos = Array.isArray(data?.data) ? data.data : [];
  if (consejos.length === 0) return null;
  return (
    <Seccion id="titulo-consejos" titulo="Pequeños consejos, grandes cuidados" enlace={{ to: `/c/${slug}/consejos`, texto: 'Ver todas las recomendaciones' }} variante={variante}>
      <ul className={e.lista}>
        {consejos.map((c) => (
          <li key={c.id} className={e.consejo}>
            <p className="text-[11px] font-bold uppercase tracking-wide text-primary">
              {infoCategoria(c.categoria).etiqueta} · {c.especieNombre}
            </p>
            <h3 style={e.estiloTitulo} className="text-lg font-semibold text-gray-900">
              {c.titulo}
            </h3>
            <p className="line-clamp-3 whitespace-pre-line text-sm text-gray-700">{c.contenido}</p>
          </li>
        ))}
      </ul>
    </Seccion>
  );
}

/** Adelanto de la tienda de la clínica (tres productos) con enlace a la sección completa. Se oculta si no hay ninguno. */
export function ProductosDeLaClinica({ clinicaId, slug, variante = 'CLASICA' }) {
  const e = estilo(variante);
  const { data } = useFetch((signal) => listarProductosPublicos(clinicaId, { limite: 3 }, { signal }), [clinicaId], { enabled: Boolean(clinicaId) });
  const productos = Array.isArray(data?.data) ? data.data : [];
  if (productos.length === 0) return null;
  return (
    <Seccion id="titulo-productos" titulo="Todo para seguir cuidándolos en casa" enlace={{ to: `/c/${slug}/tienda`, texto: 'Ver todos los productos' }} variante={variante}>
      <ul className={e.lista}>
        {productos.map((p) => (
          <li key={p.id} className={e.producto}>
            <ProductoImagen ruta={p.imagenUrl} className={e.imagen} />
            <div className={e.cuerpoProducto}>
              <p className="text-[11px] font-bold uppercase tracking-wide text-primary">{p.categoriaNombre}</p>
              <h3 style={e.estiloTitulo} className="font-semibold text-gray-900">
                {p.nombre}
              </h3>
              <p style={e.estiloPrecio} className={e.precio}>
                {precio(p.precio)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Seccion>
  );
}
