import { useEffect, useRef, useState } from 'react';
import { usePedidos } from '../../context/PedidosProvider';

/** Texto de la insignia: el número, o «99+» si es muy grande. */
const textoDe = (n) => (n > 99 ? '99+' : String(n));

/**
 * Nombre accesible del enlace «Pedidos»: el número de pedidos nuevos sin leer va en el `aria-label`
 * («Pedidos, 3 sin leer»); sin ninguno, solo «Pedidos».
 */
export function etiquetaPedidos(noLeidas) {
  return noLeidas > 0 ? `Pedidos, ${noLeidas} sin leer` : 'Pedidos';
}

/** Insignia numérica del enlace «Pedidos» (solo visual: el aria-label del enlace ya dice el número). Vacía si no hay. */
export function InsigniaPedidos({ className = '' }) {
  const { noLeidas } = usePedidos();
  if (noLeidas <= 0) return null;
  return (
    <span
      data-testid="insignia-pedidos"
      aria-hidden="true"
      className={`ml-auto inline-flex min-w-[1.5rem] items-center justify-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold leading-none text-primary ${className}`}
    >
      {textoDe(noLeidas)}
    </span>
  );
}

/**
 * Región `aria-live="polite"` (visualmente oculta) que anuncia SOLO cuando el número de pedidos sin leer SUBE (no la primera
 * lectura, ya consta en el nombre del enlace; ni cuando baja o se mantiene). Se monta una sola vez (el menú existe dos veces).
 */
export function AnuncioPedidos() {
  const { noLeidas, cargando } = usePedidos();
  const [mensaje, setMensaje] = useState('');
  const anterior = useRef(null); // null = aún sin primera lectura

  useEffect(() => {
    if (cargando) return;
    if (anterior.current === null) {
      anterior.current = noLeidas;
      return;
    }
    if (noLeidas > anterior.current) {
      setMensaje(noLeidas === 1 ? 'Tienes 1 pedido nuevo sin leer.' : `Tienes ${noLeidas} pedidos sin leer.`);
    } else {
      setMensaje(''); // al bajar se vacía: así una subida idéntica posterior vuelve a anunciarse
    }
    anterior.current = noLeidas;
  }, [noLeidas, cargando]);

  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid="anuncio-pedidos">
      {mensaje}
    </div>
  );
}
