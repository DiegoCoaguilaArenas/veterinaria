import { CalendarPlus, Navigation } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import EmptyState from '../ui/EmptyState';
import ErrorState from '../ui/ErrorState';
import { claseBoton } from '../ui/Button';

/*
 * Piezas compartidas por las tres plantillas de la ficha. Solo pilas de fuentes del sistema (sin CDN):
 * la serifa de «Cercana» busca primero Iowan Old Style / Palatino (Apple, Windows) y cae a Georgia.
 */
export const FUENTE_SERIF = "ui-serif, 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif";
export const FUENTE_MONO = "ui-monospace, SFMono-Regular, 'Cascadia Mono', Menlo, Consolas, 'Liberation Mono', monospace";

/**
 * Logo de la clínica (decorativo: el nombre ya está en el <h1>) o, sin logo o si la imagen falla, sus iniciales.
 * `className` da tamaño y forma; el respaldo siempre es texto oscuro sobre blanco (contraste con cualquier marca).
 */
export function LogoClinica({ ficha, className = '', textoClase = 'text-xl' }) {
  const { logo, iniciales } = ficha;
  const [roto, setRoto] = useState(false);
  useEffect(() => setRoto(false), [logo]);

  if (logo && !roto) {
    return <img src={logo} alt="" onError={() => setRoto(true)} className={`shrink-0 bg-white object-cover ${className}`} />;
  }
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center bg-white font-bold text-gray-900 ${textoClase} ${className}`}
    >
      {iniciales}
    </span>
  );
}

/** «Reservar cita»: enlace con aspecto de botón que lleva al flujo de reserva de la clínica. */
export function EnlaceReserva({ ficha, className = '', variante = 'primario' }) {
  return (
    <Link to={ficha.urlReserva} className={claseBoton({ variante, className })}>
      <CalendarPlus size={18} aria-hidden="true" />
      Reservar cita
    </Link>
  );
}

const ENLACE_SUBRAYADO =
  'inline-flex min-h-[44px] items-center gap-2 font-medium text-gray-900 underline decoration-gray-400 underline-offset-4 hover:decoration-gray-900';

/** Enlace externo a un mapa con la dirección (la ficha pública no trae coordenadas). */
export function EnlaceComoLlegar({ ficha, className = '' }) {
  if (!ficha.urlMapa) return null;
  return (
    <a href={ficha.urlMapa} target="_blank" rel="noopener noreferrer" className={`${ENLACE_SUBRAYADO} ${className}`}>
      <Navigation size={16} aria-hidden="true" />
      Cómo llegar
      <span className="sr-only"> a {ficha.nombre} (se abre en una pestaña nueva)</span>
    </a>
  );
}

/** Enlace `tel:` accesible. */
export function EnlaceTelefono({ ficha, className = '' }) {
  if (!ficha.telefono) return null;
  return (
    <a href={ficha.telefonoHref} className={`${ENLACE_SUBRAYADO} ${className}`}>
      <span className="sr-only">Llamar al </span>
      {ficha.telefono}
    </a>
  );
}

/**
 * Estados del catálogo de servicios, iguales en las tres plantillas: error con reintento, cargando (esqueleto propio
 * de la plantilla, con aviso para lectores de pantalla), vacío y, si hay servicios, `children`.
 */
export function EstadoCatalogo({ ficha, esqueleto, children }) {
  if (ficha.estado === 'error') return <ErrorState error={ficha.error} onRetry={ficha.refetch} />;
  if (ficha.estado === 'cargando') {
    return (
      <>
        <p role="status" className="sr-only">
          Cargando servicios…
        </p>
        {esqueleto}
      </>
    );
  }
  if (ficha.estado === 'vacio') {
    return (
      <EmptyState
        titulo="Aún no hay servicios publicados"
        descripcion="Esta clínica todavía no publicó su catálogo. Vuelve a consultarlo pronto."
      />
    );
  }
  return children;
}
