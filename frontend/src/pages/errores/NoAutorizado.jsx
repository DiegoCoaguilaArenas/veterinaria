import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import Button, { claseBoton } from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import PageHeader from '../../components/ui/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { rutaInicio } from '../../utils/roles';

/** 403: el rol del usuario no puede ver la ruta pedida. */
export default function NoAutorizado() {
  const { usuario, logout } = useAuth();

  return (
    <>
      <PageHeader titulo="Acceso no autorizado" />
      <EmptyState
        icono={ShieldAlert}
        titulo="No tienes permiso para ver esta página"
        descripcion="Tu cuenta no tiene acceso a esta sección. Si crees que es un error, contacta al administrador."
        accion={
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Link to={rutaInicio(usuario)} className={claseBoton({ variante: 'primario' })}>
              Ir a mi inicio
            </Link>
            {usuario && (
              <Button variante="secundario" onClick={() => logout()}>
                Cerrar sesión
              </Button>
            )}
          </div>
        }
      />
    </>
  );
}
