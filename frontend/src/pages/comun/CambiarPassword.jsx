import CambiarPasswordForm from '../../components/perfil/CambiarPasswordForm';
import Card from '../../components/ui/Card';
import PageHeader from '../../components/ui/PageHeader';

/**
 * Cambio de contraseña del usuario con sesión. La misma página sirve al personal (`/panel/password`, dentro del
 * panel) y al cliente (`/cuenta/password`, dentro de su cuenta): el layout lo pone la ruta. El SUPER_ADMIN no la tiene.
 */
export default function CambiarPassword() {
  return (
    <>
      <PageHeader
        titulo="Contraseña"
        descripcion="Cambia la contraseña con la que inicias sesión. Necesitarás la actual para confirmarlo."
      />
      <Card>
        <CambiarPasswordForm />
      </Card>
    </>
  );
}
