import { createContext, useContext, useMemo } from 'react';
import { useResumenSondeado } from '../hooks/useResumenSondeado';
import { resumenSolicitudes } from '../services/citaService';

/** Intervalo de sondeo del contador de solicitudes (RNF-16: notificaciones por sondeo ≤ 60 s, sin estado en el servidor). */
export const INTERVALO_SOLICITUDES_MS = 60_000;

const VALOR_POR_DEFECTO = Object.freeze({
  pendientes: 0,
  noLeidas: 0,
  refrescar: () => Promise.resolve(),
  cargando: false,
  error: null,
});

const SolicitudesContext = createContext(VALOR_POR_DEFECTO);

const consultar = (signal) => resumenSolicitudes({ signal });

/**
 * Contador de solicitudes de reserva para el personal (ADMIN_CLINICA y VETERINARIO).
 *
 * Sondea `GET /citas/solicitudes/resumen` cada 60 s, se pausa mientras la pestaña está oculta
 * (`document.hidden`) y refresca al recuperar la visibilidad o el foco de la ventana (ver `useResumenSondeado`). Si el servidor
 * falla conserva los últimos números y expone `error`; nunca lanza ni rompe la interfaz.
 *
 * Expone (`useSolicitudes()`): `{ pendientes, noLeidas, refrescar, cargando, error }`.
 *  - `pendientes`: solicitudes por responder (no vencidas); `noLeidas`: las que el veterinario aún no abrió.
 *  - `refrescar()`: vuelve a consultar ahora (úsalo tras aceptar, rechazar o abrir una solicitud).
 * Con `habilitado={false}` no consulta nada (rol sin bandeja).
 */
export function SolicitudesProvider({ children, habilitado = true, intervaloMs = INTERVALO_SOLICITUDES_MS }) {
  const { pendientes, noLeidas, cargando, error, refrescar } = useResumenSondeado(consultar, { habilitado, intervaloMs });
  const valor = useMemo(() => ({ pendientes, noLeidas, refrescar, cargando, error }), [pendientes, noLeidas, refrescar, cargando, error]);
  return <SolicitudesContext.Provider value={valor}>{children}</SolicitudesContext.Provider>;
}

/** Contador de solicitudes. Fuera de un `SolicitudesProvider` devuelve ceros (no lanza). */
export function useSolicitudes() {
  return useContext(SolicitudesContext);
}
