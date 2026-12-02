import { createContext, useContext, useMemo } from 'react';
import { useResumenSondeado } from '../hooks/useResumenSondeado';
import { resumenSolicitudesAdopcion } from '../services/solicitudAdopcionService';

/** Intervalo de sondeo del contador de solicitudes de adopción: igual que el resto (≤ 60 s, sin estado en el servidor). */
export const INTERVALO_ADOPCION_MS = 60_000;

const VALOR_POR_DEFECTO = Object.freeze({
  pendientes: 0,
  noLeidas: 0,
  vencidas: 0,
  refrescar: () => Promise.resolve(),
  cargando: false,
  error: null,
});

const SolicitudesAdopcionContext = createContext(VALOR_POR_DEFECTO);

const consultar = (signal) => resumenSolicitudesAdopcion({ signal });

/**
 * Contador de solicitudes de adopción para el PERSONAL (ADMIN_CLINICA y VETERINARIO atienden la bandeja). Sondea
 * `GET /solicitudes-adopcion/resumen` cada 60 s con las mismas reglas que los demás contadores (pausa con la pestaña oculta,
 * una consulta a la vez, conserva los números si falla). Expone (`useSolicitudesAdopcion()`):
 * `{ pendientes, noLeidas, vencidas, refrescar, cargando, error }`. Con `habilitado={false}` no consulta.
 */
export function SolicitudesAdopcionProvider({ children, habilitado = true, intervaloMs = INTERVALO_ADOPCION_MS }) {
  const { pendientes, noLeidas, vencidos, cargando, error, refrescar } = useResumenSondeado(consultar, { habilitado, intervaloMs });
  const valor = useMemo(
    () => ({ pendientes, noLeidas, vencidas: vencidos, refrescar, cargando, error }),
    [pendientes, noLeidas, vencidos, refrescar, cargando, error],
  );
  return <SolicitudesAdopcionContext.Provider value={valor}>{children}</SolicitudesAdopcionContext.Provider>;
}

/** Contador de solicitudes de adopción. Fuera de un proveedor devuelve ceros (no lanza). */
export function useSolicitudesAdopcion() {
  return useContext(SolicitudesAdopcionContext);
}
