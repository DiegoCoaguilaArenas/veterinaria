import { useLocation, useNavigate, useParams } from 'react-router-dom';
import AdopcionForm from '../../components/adopcion/AdopcionForm';
import ErrorState from '../../components/ui/ErrorState';
import Skeleton from '../../components/ui/Skeleton';
import { useFetch } from '../../hooks/useFetch';
import { obtenerAdopcion } from '../../services/adopcionService';

const LISTA = '/panel/adopciones';

/**
 * Página «Publicar una mascota» (`/panel/adopciones/nueva`) y «Editar» (`/panel/adopciones/:id/editar`), ADMIN_CLINICA y
 * VETERINARIO. Al editar usa la mascota que trae la lista (estado de la navegación); con el enlace directo la pide al servidor.
 * Al publicar se queda para subir las fotos; al guardar cambios de una existente (o cancelar) vuelve a la lista.
 */
export default function AdopcionFormulario() {
  const { id } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const volver = () => navigate(LISTA);

  const conocida = id && state?.mascota?.id === id ? state.mascota : null;
  const carga = useFetch((signal) => obtenerAdopcion(id, { signal }), [id], { enabled: Boolean(id) && !conocida });

  if (id && !conocida) {
    if (carga.error) return <ErrorState titulo="No pudimos cargar la mascota" error={carga.error} onRetry={carga.refetch} />;
    if (!carga.data) return <Skeleton className="h-96 w-full max-w-3xl" />;
  }

  return (
    <AdopcionForm
      key={id ?? 'nueva'}
      mascota={conocida ?? carga.data ?? null}
      onCerrar={volver}
      onGuardado={(_mascota, { cerrar }) => {
        if (cerrar) volver();
      }}
    />
  );
}
