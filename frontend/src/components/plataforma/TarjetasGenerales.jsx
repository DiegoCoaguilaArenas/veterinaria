import { ArrowUpRight, MapPin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ProductoImagen from '../tienda/ProductoImagen';
import { precio } from '../../utils/formato';
import { infoCategoria } from '../../utils/recomendaciones';
import { logoDeClinica } from '../../utils/tema';

// Fondos pastel de los recuadros de imagen sin foto (uno por producto, estable).
const PASTELES = ['bg-[#ecf0df]', 'bg-[#f5e4d2]', 'bg-[#eae5f2]', 'bg-[#e1ece5]'];
const pastelDe = (id = '') => PASTELES[[...String(id)].reduce((suma, c) => suma + c.charCodeAt(0), 0) % PASTELES.length];

// Colores de la etiqueta numérica de cada consejo (alternados, como en el diseño).
const TONOS_CONSEJO = ['bg-[#d9f27a] text-primary', 'bg-[#f4b9ab] text-[#7a2e1c]', 'bg-[#dcd5f2] text-[#4a3c8c]'];

const iniciales = (nombre = '') =>
  nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || 'V';

/** Tarjeta de una clínica del directorio: logo (o iniciales), nombre, dirección y enlace a su ficha. */
export function TarjetaClinicaGeneral({ clinica }) {
  const logo = logoDeClinica(clinica);
  const [roto, setRoto] = useState(false);
  useEffect(() => setRoto(false), [logo]);

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-5">
      <div className="flex items-center gap-3">
        {logo && !roto ? (
          <img src={logo} alt="" onError={() => setRoto(true)} className="h-14 w-14 shrink-0 rounded-xl bg-white object-cover" />
        ) : (
          <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-lg font-bold text-primary">
            {iniciales(clinica.nombre)}
          </span>
        )}
        <h3 className="min-w-0 text-base font-semibold text-gray-900">{clinica.nombre}</h3>
      </div>
      {clinica.direccion && (
        <p className="flex items-start gap-1.5 text-sm text-gray-600">
          <MapPin size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
          {clinica.direccion}
        </p>
      )}
      <Link
        to={`/c/${clinica.slug}`}
        aria-label={`Conocer la clínica ${clinica.nombre}`}
        className="mt-auto inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
      >
        Conoce la clínica
        <ArrowUpRight size={16} aria-hidden="true" />
      </Link>
    </li>
  );
}

/** Tarjeta de un consejo general: tema, título, texto y la clínica que lo recomienda. `indice` alterna el color de la etiqueta. */
export function TarjetaConsejo({ consejo, indice = 0, completo = false }) {
  const categoria = infoCategoria(consejo.categoria);
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-bold uppercase tracking-wide text-primary">
          {categoria?.etiqueta ?? consejo.categoriaNombre}
          {consejo.especieNombre && <span className="text-gray-500"> · {consejo.especieNombre}</span>}
        </p>
        <span aria-hidden="true" className={`rounded-lg px-2.5 py-1 text-xs font-bold ${TONOS_CONSEJO[indice % TONOS_CONSEJO.length]}`}>
          {String(indice + 1).padStart(2, '0')}
        </span>
      </div>
      <h3 className="font-marca text-lg font-semibold text-gray-900">{consejo.titulo}</h3>
      <p className={`whitespace-pre-line text-sm text-gray-700 ${completo ? '' : 'line-clamp-3'}`}>{consejo.contenido}</p>
      {consejo.clinica && (
        <p className="mt-auto text-xs text-gray-600">
          Recomendado por{' '}
          <Link to={`/c/${consejo.clinica.slug}/consejos`} className="font-semibold text-primary hover:underline">
            {consejo.clinica.nombre}
          </Link>
        </p>
      )}
    </li>
  );
}

/** Tarjeta de un producto de la tienda general: imagen, categoría, nombre, clínica, precio y enlace al detalle. */
export function TarjetaProductoGeneral({ producto }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <Link to={`/tienda/${producto.id}`} aria-label={`Ver el detalle de ${producto.nombre}`} className="block">
        <ProductoImagen ruta={producto.imagenUrl} className={`h-44 w-full ${pastelDe(producto.id)}`} />
      </Link>
      <div className="flex flex-1 flex-col gap-1 p-5">
        <p className="text-[11px] font-bold uppercase tracking-wide text-primary">{producto.categoriaNombre}</p>
        <h3 className="text-[17px] font-semibold leading-snug text-gray-900">{producto.nombre}</h3>
        {producto.clinica && <p className="text-xs text-gray-600">Ofrecido por {producto.clinica.nombre}</p>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <p className="text-xl font-bold text-gray-900">{precio(producto.precio)}</p>
          <Link
            to={`/tienda/${producto.id}`}
            aria-label={`Detalle de ${producto.nombre}`}
            className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            Ver detalle
            <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </li>
  );
}
