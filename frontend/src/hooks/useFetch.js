import { useCallback, useEffect, useRef, useState } from 'react';
import { extraerError } from '../services/api';

/**
 * Carga de datos con estados explícitos y cancelación.
 *
 *   const { data, loading, error, refetch, setData } =
 *     useFetch((signal) => listarServicios({ activo }, { signal }), [activo]);
 *
 * - `fetcher(signal)` debe devolver una promesa; pasa `signal` a axios para cancelar de verdad.
 * - `deps` son las dependencias que disparan una nueva carga (como en useEffect).
 * - Al cambiar `deps` se descartan los datos anteriores (son de otra consulta);
 *   con `refetch()` se conservan mientras se recarga (sin parpadeo).
 * - Al desmontar o relanzar, la petición en curso se aborta y su resultado se ignora.
 * - `error` es { mensaje, codigo, detalles, status } (ver extraerError).
 * - `{ enabled: false }` pospone la carga (p. ej. hasta conocer el rango del calendario).
 */
export function useFetch(fetcher, deps = [], { enabled = true } = {}) {
  const [estado, setEstado] = useState({ data: null, loading: enabled, error: null });
  const [version, setVersion] = useState(0);
  const conservarDatos = useRef(false);

  useEffect(() => {
    if (!enabled) {
      setEstado({ data: null, loading: false, error: null });
      return undefined;
    }

    const controller = new AbortController();
    const conservar = conservarDatos.current;
    conservarDatos.current = false;

    setEstado((previo) =>
      previo.loading && !previo.error && (conservar || previo.data === null)
        ? previo
        : { data: conservar ? previo.data : null, loading: true, error: null },
    );

    // `new Promise` captura también los errores síncronos del fetcher.
    new Promise((resolve) => resolve(fetcher(controller.signal)))
      .then((data) => {
        if (!controller.signal.aborted) setEstado({ data, loading: false, error: null });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setEstado((previo) => ({ data: previo.data, loading: false, error: extraerError(err) }));
      });

    return () => controller.abort();
    // `deps` lo define quien llama (patrón de useQuery); `fetcher` se toma del render que cambió las deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version, enabled]);

  const refetch = useCallback(() => {
    conservarDatos.current = true;
    setVersion((v) => v + 1);
  }, []);

  // Para actualizaciones locales tras una mutación (acepta valor o función, como useState).
  const setData = useCallback((actualizar) => {
    setEstado((previo) => ({
      ...previo,
      data: typeof actualizar === 'function' ? actualizar(previo.data) : actualizar,
    }));
  }, []);

  return { data: estado.data, loading: estado.loading, error: estado.error, refetch, setData };
}
