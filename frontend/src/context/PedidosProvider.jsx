import { createContext, useContext, useMemo } from 'react';
import { useResumenSondeado } from '../hooks/useResumenSondeado';
import { resumenPedidos } from '../services/pedidoService';

/** Intervalo de sondeo del contador de pedidos: igual que el de solicitudes (≤ 60 s, sin estado en el servidor). */
export const INTERVALO_PEDIDOS_MS = 60_000;

const VALOR_POR_DEFECTO = Object.freeze({
  pendientes: 0,
  noLeidas: 0,
  vencidos: 0,
  refrescar: () => Promise.resolve(),
  cargando: false,
  error: null,
});

const PedidosContext = createContext(VALOR_POR_DEFECTO);

const consultar = (signal) => resumenPedidos({ signal });

/**
 * Contador de pedidos de la tienda para el ADMIN_CLINICA (el veterinario solo consulta y no tiene insignia: no puede
 * marcarlos como leídos). Sondea `GET /pedidos/resumen` cada 60 s con las mismas reglas que el de solicitudes.
 * Expone (`usePedidos()`): `{ pendientes, noLeidas, vencidos, refrescar, cargando, error }`. Con `habilitado={false}` no consulta.
 */
export function PedidosProvider({ children, habilitado = true, intervaloMs = INTERVALO_PEDIDOS_MS }) {
  const { pendientes, noLeidas, vencidos, cargando, error, refrescar } = useResumenSondeado(consultar, { habilitado, intervaloMs });
  const valor = useMemo(() => ({ pendientes, noLeidas, vencidos, refrescar, cargando, error }), [pendientes, noLeidas, vencidos, refrescar, cargando, error]);
  return <PedidosContext.Provider value={valor}>{children}</PedidosContext.Provider>;
}

/** Contador de pedidos. Fuera de un `PedidosProvider` devuelve ceros (no lanza). */
export function usePedidos() {
  return useContext(PedidosContext);
}
