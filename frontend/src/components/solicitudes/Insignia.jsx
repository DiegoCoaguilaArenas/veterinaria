import { useEffect, useRef, useState } from 'react';
import { useSolicitudes } from '../../context/SolicitudesProvider';

/** Texto de la insignia: el número, o «99+» si es muy grande. */
const textoDe = (n) => (n > 99 ? '99+' : String(n));

/**
 * Nombre accesible del enlace «Solicitudes»: el número de solicitudes sin leer va en el `aria-label`
 * («Solicitudes, 3 sin leer»); sin ninguna, solo «Solicitudes».
 */
export function etiquetaSolicitudes(noLeidas) {
  return noLeidas > 0 ? `Solicitudes, ${noLeidas} sin leer` : 'Solicitudes';
}

/**
 * Insignia numérica del enlace «Solicitudes» (solo visual: el aria-label del enlace ya dice el número).
 * No se pinta si no hay solicitudes sin leer.
 */
export function InsigniaSolicitudes({ className = '' }) {
  const { noLeidas } = useSolicitudes();
  if (noLeidas <= 0) return null;
  return (
    <span
      data-testid="insignia-solicitudes"
      aria-hidden="true"
      className={`ml-auto inline-flex min-w-[1.5rem] items-center justify-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold leading-none text-primary ${className}`}
    >
      {textoDe(noLeidas)}
    </span>
  );
}

/**
 * Región `aria-live="polite"` (visualmente oculta) que anuncia SOLO cuando el número de solicitudes sin leer
 * SUBE. No anuncia la primera lectura (ya consta en el nombre del enlace) ni cuando baja o se mantiene.
 * Debe montarse una sola vez (el menú existe dos veces: barra lateral y drawer).
 */
export function AnuncioSolicitudes() {
  const { noLeidas, cargando } = useSolicitudes();
  const [mensaje, setMensaje] = useState('');
  const anterior = useRef(null); // null = aún sin primera lectura

  useEffect(() => {
    if (cargando) return;
    if (anterior.current === null) {
      anterior.current = noLeidas;
      return;
    }
    if (noLeidas > anterior.current) {
      setMensaje(
        noLeidas === 1
          ? 'Tienes 1 solicitud nueva sin leer.'
          : `Tienes ${noLeidas} solicitudes sin leer.`,
      );
    } else {
      setMensaje(''); // al bajar se vacía: así una subida idéntica posterior vuelve a anunciarse
    }
    anterior.current = noLeidas;
  }, [noLeidas, cargando]);

  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid="anuncio-solicitudes">
      {mensaje}
    </div>
  );
}
