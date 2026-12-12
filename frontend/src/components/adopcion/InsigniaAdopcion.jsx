import { useEffect, useRef, useState } from 'react';
import { useSolicitudesAdopcion } from '../../context/SolicitudesAdopcionProvider';

/** Texto de la insignia: el número, o «99+» si es muy grande. */
const textoDe = (n) => (n > 99 ? '99+' : String(n));

/** Nombre accesible del enlace «Solicitudes» de adopción: lleva «N sin leer» solo si hay. */
export function etiquetaSolicitudesAdopcion(noLeidas) {
  return noLeidas > 0 ? `Solicitudes de adopción, ${noLeidas} sin leer` : 'Solicitudes de adopción';
}

/** Insignia numérica del enlace (solo visual: el aria-label del enlace ya dice el número). Vacía si no hay. */
export function InsigniaSolicitudesAdopcion({ className = '' }) {
  const { noLeidas } = useSolicitudesAdopcion();
  if (noLeidas <= 0) return null;
  return (
    <span
      data-testid="insignia-adopcion"
      aria-hidden="true"
      className={`ml-auto inline-flex min-w-[1.5rem] items-center justify-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold leading-none text-primary ${className}`}
    >
      {textoDe(noLeidas)}
    </span>
  );
}

/**
 * Región `aria-live="polite"` (visualmente oculta) que anuncia SOLO cuando el número de solicitudes de adopción sin leer SUBE
 * (no la primera lectura, ni cuando baja o se mantiene). Se monta una sola vez (el menú existe dos veces).
 */
export function AnuncioSolicitudesAdopcion() {
  const { noLeidas, cargando } = useSolicitudesAdopcion();
  const [mensaje, setMensaje] = useState('');
  const anterior = useRef(null); // null = aún sin primera lectura

  useEffect(() => {
    if (cargando) return;
    if (anterior.current === null) {
      anterior.current = noLeidas;
      return;
    }
    if (noLeidas > anterior.current) {
      setMensaje(noLeidas === 1 ? 'Tienes 1 solicitud de adopción nueva sin leer.' : `Tienes ${noLeidas} solicitudes de adopción sin leer.`);
    } else {
      setMensaje(''); // al bajar se vacía: así una subida idéntica posterior vuelve a anunciarse
    }
    anterior.current = noLeidas;
  }, [noLeidas, cargando]);

  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid="anuncio-adopcion">
      {mensaje}
    </div>
  );
}
