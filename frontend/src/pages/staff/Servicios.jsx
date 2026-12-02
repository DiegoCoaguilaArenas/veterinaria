import ServicioList from '../../components/servicios/ServicioList';
import PageHeader from '../../components/ui/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../utils/roles';

/** Catálogo de servicios: el administrador lo gestiona; el veterinario solo lo consulta. */
export default function Servicios() {
  const { usuario } = useAuth();
  const puedeEditar = usuario?.rol === ROLES.ADMIN_CLINICA;

  return (
    <>
      <PageHeader
        titulo="Servicios"
        descripcion={
          puedeEditar
            ? 'Administra el catálogo de servicios que tus clientes pueden reservar.'
            : 'Catálogo de servicios de la clínica.'
        }
      />
      <ServicioList puedeEditar={puedeEditar} />
    </>
  );
}
