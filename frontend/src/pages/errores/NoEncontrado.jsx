import { SearchX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { claseBoton } from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import PageHeader from '../../components/ui/PageHeader';

/** 404: ninguna ruta coincide. */
export default function NoEncontrado() {
  return (
    <>
      <PageHeader titulo="Página no encontrada" />
      <EmptyState
        icono={SearchX}
        titulo="No encontramos lo que buscas"
        descripcion="La dirección no existe o la página fue movida. Revisa el enlace o vuelve al buscador."
        accion={
          <Link to="/" className={claseBoton({ variante: 'primario' })}>
            Ir al buscador
          </Link>
        }
      />
    </>
  );
}
