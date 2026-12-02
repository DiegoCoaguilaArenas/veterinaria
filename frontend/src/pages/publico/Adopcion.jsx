import CatalogoAdopcion from '../../components/adopcion/CatalogoAdopcion';
import PageHeader from '../../components/ui/PageHeader';

/** Catálogo público de adopción (`/adopcion`): las mascotas de todas las clínicas activas, con filtros y «Cerca de mí». */
export default function Adopcion() {
  return (
    <>
      <PageHeader
        titulo="Adopta una mascota"
        descripcion="Animales de clínicas veterinarias que buscan un hogar. Mira sus fotos y su historia, y envía tu solicitud."
      />
      <CatalogoAdopcion />
    </>
  );
}
