import { useCallback, useSyncExternalStore } from 'react';

/** true mientras la media query coincida (p. ej. '(min-width: 768px)'); se actualiza al redimensionar. */
export function useMediaQuery(consulta) {
  const suscribir = useCallback(
    (alCambiar) => {
      const mql = window.matchMedia(consulta);
      mql.addEventListener('change', alCambiar);
      return () => mql.removeEventListener('change', alCambiar);
    },
    [consulta],
  );

  return useSyncExternalStore(
    suscribir,
    () => window.matchMedia(consulta).matches,
    () => false, // render en servidor: mobile-first
  );
}
