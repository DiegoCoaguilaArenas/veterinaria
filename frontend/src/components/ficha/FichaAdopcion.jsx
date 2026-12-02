import CatalogoAdopcion from '../adopcion/CatalogoAdopcion';
import EncabezadoPestana from './EncabezadoPestana';
import PestanasClinica from './PestanasClinica';
import { FUENTE_SERIF } from './piezas';
import { useIdentidadClinica } from './useIdentidadClinica';
import { normalizarPlantilla } from '../../utils/plantillas';

/**
 * Ficha de la clínica en la pestaña «Adopción» (`/c/:slug/adopcion`): encabezado de la plantilla, pestañas y el catálogo de
 * mascotas de ESA clínica (el id sale de la clínica del tenant, no de la URL). El detalle de cada mascota está en `/adopcion/:id`.
 */
export default function FichaAdopcion() {
  const identidad = useIdentidadClinica();
  const plantilla = normalizarPlantilla(identidad.clinica?.plantilla);
  const serif = plantilla === 'EDITORIAL' ? { fontFamily: FUENTE_SERIF } : undefined;

  return (
    <div className={plantilla === 'MOSAICO' ? '' : 'mx-auto max-w-3xl'}>
      <EncabezadoPestana plantilla={plantilla} identidad={identidad} />
      <PestanasClinica slug={identidad.slug} className="mb-5" />
      <section aria-labelledby="titulo-adopcion">
        <h2 id="titulo-adopcion" style={serif} className="mb-1 text-xl font-semibold text-gray-900 sm:text-2xl">
          Mascotas en adopción de {identidad.nombre}
        </h2>
        <p className="mb-4 text-sm text-gray-700">Animales que esperan un hogar. Elige uno y envía tu solicitud: la clínica te contactará.</p>
        <CatalogoAdopcion clinicaId={identidad.clinica?.id} variante={plantilla} />
      </section>
    </div>
  );
}
