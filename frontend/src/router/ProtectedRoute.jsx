import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Spinner from '../components/ui/Spinner';
import { useAuth } from '../context/AuthContext';

/**
 * Guard de rutas privadas.
 *  - Verificando la sesión (`cargando`): Spinner a pantalla completa.
 *  - Sin sesión: /login?volver=<ruta actual> (el login vuelve a ella tras autenticarse).
 *  - Rol no permitido (`roles`): /403.
 * Admite `children` o, como ruta de diseño, `<Outlet />`.
 */
export default function ProtectedRoute({ roles, children }) {
  const { usuario, cargando } = useAuth();
  const { pathname, search } = useLocation();

  if (cargando) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner size="lg" etiqueta="Verificando sesión…" />
      </div>
    );
  }

  if (!usuario) {
    return <Navigate to={`/login?volver=${encodeURIComponent(pathname + search)}`} replace />;
  }

  if (roles && !roles.includes(usuario.rol)) {
    return <Navigate to="/403" replace />;
  }

  return children ?? <Outlet />;
}
