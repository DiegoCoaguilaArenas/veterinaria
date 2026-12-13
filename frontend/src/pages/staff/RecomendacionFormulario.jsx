import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import RecomendacionForm from '../../components/recomendaciones/RecomendacionForm';

const LISTA = '/panel/recomendaciones';

/**
 * Página «Nueva recomendación» (`/panel/recomendaciones/nueva`) y «Editar recomendación» (`/panel/recomendaciones/:id/editar`),
 * todo el personal. Al editar usa la recomendación que trae la lista (estado de la navegación): no hay un endpoint para pedir
 * una sola, así que un enlace directo sin ese estado vuelve a la lista. Al guardar vuelve a la lista con un aviso.
 */
export default function RecomendacionFormulario() {
  const { id } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();

  const conocida = id && state?.recomendacion?.id === id ? state.recomendacion : null;
  if (id && !conocida) return <Navigate to={LISTA} replace />;

  return (
    <RecomendacionForm
      key={id ?? 'nueva'}
      recomendacion={conocida}
      onCerrar={() => navigate(LISTA)}
      onGuardado={(guardada) =>
        navigate(LISTA, {
          state: { aviso: conocida ? `Recomendación «${guardada.titulo}» actualizada.` : `Recomendación «${guardada.titulo}» creada.` },
        })
      }
    />
  );
}
