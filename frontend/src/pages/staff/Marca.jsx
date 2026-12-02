import MarcaForm from '../../components/marca/MarcaForm';
import ErrorState from '../../components/ui/ErrorState';
import PageHeader from '../../components/ui/PageHeader';
import Spinner from '../../components/ui/Spinner';
import { useTenant } from '../../context/TenantProvider';

/** Marca blanca de la clínica (solo administrador): nombre, contacto, logo, colores, plantilla de la ficha y especialidades, con vista previa. */
export default function Marca() {
  const { clinica, loading, error, recargar } = useTenant();

  let contenido;
  if (clinica) {
    // La clave reinicia el formulario si se cambia de clínica.
    contenido = <MarcaForm key={clinica.id} clinica={clinica} />;
  } else if (error) {
    contenido = <ErrorState titulo="No pudimos cargar tu clínica" error={error} onRetry={recargar} />;
  } else {
    contenido = (
      <div className="flex justify-center py-12">
        <Spinner size="lg" etiqueta={loading ? 'Cargando clínica…' : 'Cargando…'} />
      </div>
    );
  }

  return (
    <>
      <PageHeader titulo="Marca de la clínica" descripcion="Nombre, logo, colores y plantilla de tu clínica. Se aplican a todo el panel y a tu página pública." />
      {contenido}
    </>
  );
}
