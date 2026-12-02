import { useCallback, useEffect, useRef, useState } from 'react';
import { extraerError } from '../services/api';

const aEntero = (valor) => {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

/**
 * Sondeo de un contador de bandeja («solicitudes», «pedidos»...): consulta `consultar(signal)` al montar y cada `intervaloMs`,
 * se pausa mientras la pestaña está oculta (`document.hidden`) y refresca al recuperar la visibilidad o el foco. Hay una sola
 * consulta a la vez. Si el servidor falla conserva los últimos números y expone `error`; nunca lanza ni rompe la interfaz.
 *
 * `consultar` devuelve `{ pendientes, noLeidas, vencidos? }` (también se admiten `noLeidos` y `vencidas`; los vencidos son los pendientes sin
 * respuesta pasado el plazo, mejora C2). Con `habilitado: false` no consulta nada.
 * Devuelve `{ pendientes, noLeidas, vencidos, cargando, error, refrescar }` (`refrescar()` consulta ahora, p. ej. tras una acción).
 */
export function useResumenSondeado(consultar, { habilitado = true, intervaloMs }) {
  const [estado, setEstado] = useState({ pendientes: 0, noLeidas: 0, vencidos: 0, cargando: habilitado, error: null });
  const enVuelo = useRef(null); // AbortController de la consulta en curso
  const montado = useRef(true);
  const ultimaConsulta = useRef(consultar);
  ultimaConsulta.current = consultar;

  const refrescar = useCallback(async () => {
    if (!habilitado || !montado.current) return;
    if (enVuelo.current) return; // una sola consulta a la vez
    const controlador = new AbortController();
    enVuelo.current = controlador;
    try {
      const resumen = await ultimaConsulta.current(controlador.signal);
      if (controlador.signal.aborted || !montado.current) return;
      setEstado({
        pendientes: aEntero(resumen?.pendientes),
        noLeidas: aEntero(resumen?.noLeidas ?? resumen?.noLeidos),
        vencidos: aEntero(resumen?.vencidos ?? resumen?.vencidas),
        cargando: false,
        error: null,
      });
    } catch (err) {
      if (controlador.signal.aborted || !montado.current) return;
      // Se conservan los últimos números: un fallo puntual de red no debe borrar la insignia.
      setEstado((previo) => ({ ...previo, cargando: false, error: extraerError(err) }));
    } finally {
      if (enVuelo.current === controlador) enVuelo.current = null;
    }
  }, [habilitado]);

  useEffect(() => {
    montado.current = true;
    if (!habilitado) return undefined;

    refrescar();

    const alVolver = () => {
      if (!document.hidden) refrescar();
    };
    const temporizador = setInterval(alVolver, intervaloMs);
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('focus', alVolver);

    return () => {
      montado.current = false;
      clearInterval(temporizador);
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('focus', alVolver);
      enVuelo.current?.abort();
      enVuelo.current = null;
    };
  }, [habilitado, intervaloMs, refrescar]);

  return { ...estado, refrescar };
}
