import { Heart } from 'lucide-react';
import { Link } from 'react-router-dom';
import ClinicaCard from '../../components/clinicas/ClinicaCard';
import { claseBoton } from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import PageHeader from '../../components/ui/PageHeader';
import Skeleton from '../../components/ui/Skeleton';
import { useFavoritos } from '../../context/FavoritosProvider';

/**
 * Mis clínicas favoritas (CLIENTE, mejora C4): las guardadas con el corazón, la más reciente primero, con acceso rápido a su ficha.
 * Quitar una (el corazón de su tarjeta) la saca al instante de la lista. Estados: cargando, error (con reintento), vacío y lista.
 */
export default function MisFavoritos() {
  const { lista, cargando, error, recargar } = useFavoritos();

  let contenido;
  if (error && lista.length === 0) {
    contenido = <ErrorState titulo="No pudimos cargar tus favoritas" error={error} onRetry={recargar} />;
  } else if (cargando && lista.length === 0) {
    contenido = (
      <div aria-busy="true" className="flex flex-col gap-3">
        <p role="status" className="sr-only">
          Cargando tus clínicas favoritas…
        </p>
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  } else if (lista.length === 0) {
    contenido = (
      <EmptyState
        icono={Heart}
        titulo="Aún no tienes clínicas favoritas"
        descripcion="Toca el corazón de una clínica para guardarla aquí y volver a ella más rápido."
        accion={
          <Link to="/" className={claseBoton()}>
            Buscar una clínica
          </Link>
        }
      />
    );
  } else {
    contenido = (
      <ul aria-label="Mis clínicas favoritas" className="flex flex-col gap-3">
        {lista.map((clinica) => (
          <ClinicaCard key={clinica.id} clinica={clinica} />
        ))}
      </ul>
    );
  }

  return (
    <>
      <PageHeader titulo="Mis favoritas" descripcion="Las clínicas que guardaste para volver a ellas más rápido." />
      {contenido}
    </>
  );
}
