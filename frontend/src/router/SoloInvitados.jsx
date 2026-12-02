import { Navigate, Outlet, useSearchParams } from 'react-router-dom';
import Spinner from '../components/ui/Spinner';
import { useAuth } from '../context/AuthContext';
import { rutaInicio, volverSeguro } from '../utils/roles';

/**
 * Guard de /login y /registro: si ya hay sesión redirige a `?volver=` (solo rutas internas seguras)
 * o, si no hay, a la pantalla de inicio del rol (rutaInicio).
 * Admite `children` o, como ruta de diseño, `<Outlet />`.
 */
export default function SoloInvitados({ children }) {
  const { usuario, cargando } = useAuth();
  const [params] = useSearchParams();

  if (cargando) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner size="lg" etiqueta="Verificando sesión…" />
      </div>
    );
  }

  if (usuario) return <Navigate to={volverSeguro(params.get('volver')) ?? rutaInicio(usuario)} replace />;

  return children ?? <Outlet />;
}
