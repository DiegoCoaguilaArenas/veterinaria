import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ToastRegion } from '../components/ui/Toast';

/** Contexto de avisos. Se exporta para que `useMutation` pueda leerlo sin exigir el proveedor. */
export const ToastContext = createContext(null);

const DURACION_MS = 5000;
const MAXIMO_VISIBLES = 4;

/**
 * Avisos (toasts) globales: `useToast()` -> { exito(msg), error(msg), info(msg), cerrar(id) }.
 * Se cierran solos a los 5 s; los errores se anuncian en una región `assertive`.
 */
export function ToastProvider({ children, duracion = DURACION_MS }) {
  const [toasts, setToasts] = useState([]);
  const temporizadores = useRef(new Map());
  const contador = useRef(0);

  const cerrar = useCallback((id) => {
    clearTimeout(temporizadores.current.get(id));
    temporizadores.current.delete(id);
    setToasts((previos) => previos.filter((t) => t.id !== id));
  }, []);

  const agregar = useCallback(
    (tipo, mensaje) => {
      if (!mensaje) return null;
      contador.current += 1;
      const id = contador.current;
      setToasts((previos) => [...previos, { id, tipo, mensaje }].slice(-MAXIMO_VISIBLES));
      temporizadores.current.set(
        id,
        setTimeout(() => cerrar(id), duracion),
      );
      return id;
    },
    [cerrar, duracion],
  );

  // Al desmontar se cancelan todos los temporizadores pendientes.
  useEffect(() => {
    const activos = temporizadores.current;
    return () => {
      activos.forEach((t) => clearTimeout(t));
      activos.clear();
    };
  }, []);

  const api = useMemo(
    () => ({
      exito: (mensaje) => agregar('exito', mensaje),
      error: (mensaje) => agregar('error', mensaje),
      info: (mensaje) => agregar('info', mensaje),
      cerrar,
    }),
    [agregar, cerrar],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastRegion toasts={toasts} onCerrar={cerrar} />
    </ToastContext.Provider>
  );
}

/** { exito, error, info, cerrar }: cada función recibe el texto y devuelve el id del aviso. */
export function useToast() {
  const contexto = useContext(ToastContext);
  if (!contexto) throw new Error('useToast debe usarse dentro de <ToastProvider>.');
  return contexto;
}
