import TiendaClinica from '../tienda/TiendaClinica';
import PestanasClinica from './PestanasClinica';
import EncabezadoPestana from './EncabezadoPestana';
import { useIdentidadClinica } from './useIdentidadClinica';
import { normalizarPlantilla } from '../../utils/plantillas';

/** Ficha de la clínica en la pestaña «Tienda» (`/c/:slug/tienda`): encabezado de la plantilla, pestañas y catálogo con carrito. */
export default function FichaTienda() {
  const identidad = useIdentidadClinica();
  const plantilla = normalizarPlantilla(identidad.clinica?.plantilla);

  return (
    <div className={plantilla === 'EDITORIAL' ? 'mx-auto max-w-3xl' : plantilla === 'MOSAICO' ? '' : 'mx-auto max-w-3xl'}>
      <EncabezadoPestana plantilla={plantilla} identidad={identidad} />
      <PestanasClinica slug={identidad.slug} className="mb-5" />
      <TiendaClinica variante={plantilla} />
    </div>
  );
}
