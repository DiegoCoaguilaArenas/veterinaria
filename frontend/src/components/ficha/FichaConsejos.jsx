import ConsejosClinica from '../consejos/ConsejosClinica';
import EncabezadoPestana from './EncabezadoPestana';
import PestanasClinica from './PestanasClinica';
import { FUENTE_SERIF } from './piezas';
import { useIdentidadClinica } from './useIdentidadClinica';
import { normalizarPlantilla } from '../../utils/plantillas';

/**
 * Ficha de la clínica en la pestaña «Consejos» (`/c/:slug/consejos`): encabezado de la plantilla, pestañas y las recomendaciones
 * por especie de ESA clínica (el id sale de la clínica del tenant, no de la URL). Funciona igual en las tres plantillas.
 */
export default function FichaConsejos() {
  const identidad = useIdentidadClinica();
  const plantilla = normalizarPlantilla(identidad.clinica?.plantilla);
  const serif = plantilla === 'EDITORIAL' ? { fontFamily: FUENTE_SERIF } : undefined;

  return (
    <div className={plantilla === 'MOSAICO' ? '' : 'mx-auto max-w-3xl'}>
      <EncabezadoPestana plantilla={plantilla} identidad={identidad} />
      <PestanasClinica slug={identidad.slug} className="mb-5" />
      <section aria-labelledby="titulo-consejos">
        <h2 id="titulo-consejos" style={serif} className="mb-1 text-xl font-semibold text-gray-900 sm:text-2xl">
          Consejos de {identidad.nombre}
        </h2>
        <p className="mb-4 text-sm text-gray-700">
          Limpieza, cuidado, alimentación y comportamiento para cada tipo de animal, escritos por el equipo veterinario de la clínica.
        </p>
        <ConsejosClinica clinicaId={identidad.clinica?.id} variante={plantilla} />
      </section>
    </div>
  );
}
