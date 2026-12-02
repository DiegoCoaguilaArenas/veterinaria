import { Heart } from 'lucide-react';
import { useFavoritos } from '../../context/FavoritosProvider';

/**
 * Corazón para marcar o quitar una clínica de las favoritas (mejora C4). Solo se pinta para un CLIENTE con sesión; para los demás no
 * ocupa sitio. Es un interruptor accesible (`aria-pressed`, nombre con la clínica) de 44 px; el estado no depende solo del color
 * (corazón relleno o vacío). `sobreMarca`: para la cabecera con el color de la clínica (texto claro sobre fondo de marca).
 */
export default function BotonFavorito({ clinica, sobreMarca = false, className = '' }) {
  const { disponible, esFavorita, enVuelo, alternar } = useFavoritos();
  if (!disponible || !clinica?.id) return null;

  const activa = esFavorita(clinica.id);
  const colores = sobreMarca
    ? 'text-primary-foreground hover:bg-primary-foreground/10 focus-visible:outline-primary-foreground'
    : 'text-gray-600 hover:bg-gray-100 focus-visible:outline-primary';

  return (
    <button
      type="button"
      aria-pressed={activa}
      aria-label={activa ? `Quitar ${clinica.nombre} de mis favoritas` : `Guardar ${clinica.nombre} en mis favoritas`}
      title={activa ? 'Quitar de favoritas' : 'Guardar como favorita'}
      disabled={enVuelo(clinica.id)}
      onClick={() => alternar(clinica)}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-wait disabled:opacity-60 ${colores} ${className}`}
    >
      <Heart size={22} aria-hidden="true" fill={activa ? 'currentColor' : 'none'} className={activa && !sobreMarca ? 'text-red-600' : ''} />
    </button>
  );
}
