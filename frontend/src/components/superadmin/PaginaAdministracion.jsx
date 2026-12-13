import PageHeader from '../ui/PageHeader';
import PestanasSuperadmin from './PestanasSuperadmin';

/** Marco común de las páginas de la administración: «Administración general», título, pestañas y el contenido. */
export default function PaginaAdministracion({ titulo, descripcion, acciones, children }) {
  return (
    <>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">Administración general</p>
      <PageHeader titulo={titulo} descripcion={descripcion} acciones={acciones} />
      <PestanasSuperadmin />
      {children}
    </>
  );
}
