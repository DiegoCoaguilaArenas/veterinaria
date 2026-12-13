import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import PageHeader from './PageHeader';

/**
 * Marco de una página de formulario del panel (diseño «Nuevo producto» del Figma): enlace «Volver a…», encabezado, una
 * tarjeta con el contenido y los botones de acción debajo, a la derecha. La sección se anuncia con el nombre del título.
 *
 * Props: titulo, descripcion, volver ({ to, texto }), tituloTarjeta, pie (botones; los de envío usan `form="id-del-form"`),
 * children (el formulario). Cada formulario fija su propio `volver`.
 */
export default function MarcoFormulario({ titulo, descripcion, volver, tituloTarjeta, pie, children }) {
  return (
    <section aria-label={titulo} className="max-w-3xl pb-24">
      <Link
        to={volver.to}
        className="mb-3 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline md:min-h-0"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        {volver.texto}
      </Link>
      <PageHeader titulo={titulo} descripcion={descripcion} />
      <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
        {tituloTarjeta && <h2 className="font-marca text-lg font-semibold text-gray-900">{tituloTarjeta}</h2>}
        <p className="mb-5 mt-0.5 text-sm text-gray-600">Los campos marcados con * son obligatorios.</p>
        {children}
      </div>
      <div className="mt-4 flex flex-wrap justify-end gap-3">{pie}</div>
    </section>
  );
}
