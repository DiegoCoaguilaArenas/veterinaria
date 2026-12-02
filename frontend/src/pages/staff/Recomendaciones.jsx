import RecomendacionList from '../../components/recomendaciones/RecomendacionList';
import Alert from '../../components/ui/Alert';
import PageHeader from '../../components/ui/PageHeader';
import { AVISO_CONSEJOS } from '../../utils/recomendaciones';

/**
 * Recomendaciones por especie (ADMIN_CLINICA y VETERINARIO): consejos de limpieza, cuidado, alimentación y comportamiento que
 * se muestran en la pestaña «Consejos» de la ficha pública. Todo el personal las ve y escribe; cada veterinario edita las suyas
 * y el administrador, todas.
 */
export default function Recomendaciones() {
  return (
    <>
      <PageHeader
        titulo="Recomendaciones"
        descripcion="Consejos para cada tipo de animal: tus clientes los ven en la ficha pública de la clínica (pestaña «Consejos»). Cada veterinario edita las suyas; el administrador, todas."
      />
      <Alert tipo="info" className="mb-4">
        {AVISO_CONSEJOS} Escribe en texto plano y evita indicar medicamentos o dosis.
      </Alert>
      <RecomendacionList />
    </>
  );
}
