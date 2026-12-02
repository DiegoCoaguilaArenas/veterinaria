import ProductoList from '../../components/tienda/ProductoList';
import PageHeader from '../../components/ui/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../utils/roles';

/** Catálogo de la tienda: el administrador lo gestiona (con imagen y stock); el veterinario solo lo consulta. */
export default function Productos() {
  const { usuario } = useAuth();
  const puedeEditar = usuario?.rol === ROLES.ADMIN_CLINICA;

  return (
    <>
      <PageHeader
        titulo="Productos"
        descripcion={
          puedeEditar
            ? 'Administra los productos de tu tienda: precio, stock e imagen. Tus clientes los piden y los recogen en la clínica.'
            : 'Productos de la tienda de la clínica (solo lectura).'
        }
      />
      <ProductoList puedeEditar={puedeEditar} />
    </>
  );
}
