import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ToastContext } from '../context/ToastProvider';
import { detallesPorCampo, extraerError } from '../services/api';

/**
 * Envío de formularios y acciones (POST/PUT/PATCH/DELETE) con estado y errores normalizados.
 *
 *   const { ejecutar, enviando, error, erroresCampo, limpiar } =
 *     useMutation(crearMascota, { onExito: cerrarModal, mensajeExito: 'Mascota creada' });
 *   const { ok, data, error } = await ejecutar(payload);
 *
 * - `ejecutar(...args)` llama a `fn(...args)` y NUNCA lanza: devuelve `{ ok, data, error }`
 *   (`error` es el objeto de `extraerError`: { mensaje, codigo, detalles, status }).
 * - `enviando`: hay una petición en curso (para deshabilitar el botón).
 * - `error`: último error (o null); `erroresCampo`: `{ campo: mensaje }` solo si el código es
 *   VALIDATION_ERROR (400), para pintarlos bajo cada input.
 * - `limpiar()`: borra el error (p. ej. al reabrir un modal).
 * - `onExito(data)` se ejecuta tras un éxito; `mensajeExito` (texto o `(data) => texto`) lanza un toast.
 */
export function useMutation(fn, { onExito, mensajeExito } = {}) {
  const [estado, setEstado] = useState({ enviando: false, error: null });
  const toast = useContext(ToastContext);

  // Referencias a la última versión de las funciones: `ejecutar` queda estable aunque cambien.
  const ultimo = useRef({ fn, onExito, mensajeExito, toast });
  useEffect(() => {
    ultimo.current = { fn, onExito, mensajeExito, toast };
  });

  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  const ejecutar = useCallback(async (...args) => {
    if (montado.current) setEstado({ enviando: true, error: null });

    let data;
    try {
      data = await ultimo.current.fn(...args);
    } catch (err) {
      const error = extraerError(err);
      if (montado.current) setEstado({ enviando: false, error });
      return { ok: false, data: null, error };
    }

    if (montado.current) setEstado({ enviando: false, error: null });

    const { onExito: alExito, mensajeExito: mensaje, toast: avisos } = ultimo.current;
    const texto = typeof mensaje === 'function' ? mensaje(data) : mensaje;
    if (texto && avisos) avisos.exito(texto);
    try {
      await alExito?.(data);
    } catch (err) {
      // Un fallo del callback del llamador no es un error de la API: no debe mostrarse como tal.
      console.error('[useMutation] onExito lanzó un error:', err);
    }
    return { ok: true, data, error: null };
  }, []);

  const limpiar = useCallback(() => setEstado((previo) => (previo.error ? { ...previo, error: null } : previo)), []);

  const erroresCampo = useMemo(
    () => (estado.error?.codigo === 'VALIDATION_ERROR' ? detallesPorCampo(estado.error.detalles) : {}),
    [estado.error],
  );

  return { ejecutar, enviando: estado.enviando, error: estado.error, erroresCampo, limpiar };
}
