import { useLocation, useNavigate, useParams } from 'react-router-dom';
import ProductoForm from '../../components/tienda/ProductoForm';
import ErrorState from '../../components/ui/ErrorState';
import Skeleton from '../../components/ui/Skeleton';
import { useFetch } from '../../hooks/useFetch';
import { obtenerProducto } from '../../services/productoService';

const LISTA = '/panel/productos';

/**
 * Página «Nuevo producto» (`/panel/productos/nuevo`) y «Editar producto» (`/panel/productos/:id/editar`), solo ADMIN_CLINICA.
 * Al editar usa el producto que trae la lista (estado de la navegación); si se abre el enlace directo, lo pide al servidor.
 * Al guardar (o cancelar) vuelve a la lista, que se carga de nuevo.
 */
export default function ProductoFormulario() {
  const { id } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const volver = () => navigate(LISTA);

  const conocido = id && state?.producto?.id === id ? state.producto : null;
  const carga = useFetch((signal) => obtenerProducto(id, { signal }), [id], { enabled: Boolean(id) && !conocido });

  if (id && !conocido) {
    if (carga.error) return <ErrorState titulo="No pudimos cargar el producto" error={carga.error} onRetry={carga.refetch} />;
    if (!carga.data) return <Skeleton className="h-96 w-full max-w-3xl" />;
  }

  return (
    <ProductoForm
      key={id ?? 'nuevo'}
      producto={conocido ?? carga.data ?? null}
      onCerrar={volver}
      onGuardado={(_producto, { cerrar }) => {
        if (cerrar) volver();
      }}
    />
  );
}
