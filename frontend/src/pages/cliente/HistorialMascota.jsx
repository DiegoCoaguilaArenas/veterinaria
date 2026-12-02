import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import HistorialLista from '../../components/historia/HistorialLista';
import { claseBoton } from '../../components/ui/Button';
import ErrorState from '../../components/ui/ErrorState';
import PageHeader from '../../components/ui/PageHeader';
import { useFetch } from '../../hooks/useFetch';
import { obtenerMascota } from '../../services/mascotaService';

const VOLVER = (
  <Link to="/cuenta/mascotas" className={claseBoton({ variante: 'secundario', tamano: 'sm' })}>
    <ArrowLeft size={16} aria-hidden="true" />
    Volver a Mis mascotas
  </Link>
);

/**
 * Historial clínico de una mascota (CLIENTE, `/cuenta/mascotas/:id/historial`): el nombre sale de
 * `GET /mascotas/:id` y la lista, de `GET /mascotas/:id/historial` (el backend solo entrega las historias de citas
 * COMPLETADA). Una mascota que no es suya o no existe responde 404 y se explica con un enlace de vuelta.
 */
export default function HistorialMascota() {
  const { id } = useParams();
  const { data: mascota, error, refetch } = useFetch((signal) => obtenerMascota(id, { signal }), [id]);

  const noExiste = error?.status === 404 || error?.codigo === 'MASCOTA_NO_ENCONTRADA';

  return (
    <>
      <PageHeader
        titulo="Historial clínico"
        descripcion={
          mascota ? `Diagnósticos y recetas de ${mascota.nombre}.` : 'Diagnósticos y recetas de tu mascota.'
        }
        acciones={VOLVER}
      />

      {error ? (
        <ErrorState
          titulo={noExiste ? 'No encontramos a esa mascota' : 'No pudimos cargar a la mascota'}
          error={error}
          mensaje={noExiste ? 'No existe o no es una de tus mascotas.' : undefined}
          onRetry={noExiste ? undefined : refetch}
        />
      ) : (
        <>
          {mascota && (
            <h2 className="mb-3 text-lg font-semibold text-gray-900">
              {mascota.nombre}
              <span className="ml-2 text-sm font-normal text-gray-600">
                {mascota.raza ? `${mascota.especie} · ${mascota.raza}` : mascota.especie}
              </span>
            </h2>
          )}
          <HistorialLista mascotaId={id} />
        </>
      )}
    </>
  );
}
