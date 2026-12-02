import AdopcionList from '../../components/adopcion/AdopcionList';
import PageHeader from '../../components/ui/PageHeader';

/** Mascotas en adopción de la clínica: el administrador y el veterinario las publican y las editan (con sus fotos). */
export default function Adopciones() {
  return (
    <>
      <PageHeader titulo="Mascotas en adopción" descripcion="Publica a los animales que buscan hogar, con fotos y su historia. Las solicitudes llegan a la bandeja de adopción." />
      <AdopcionList />
    </>
  );
}
