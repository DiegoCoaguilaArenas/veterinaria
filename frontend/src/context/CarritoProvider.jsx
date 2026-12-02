import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { agregar as agregarLinea, cambiarCantidad as cambiarLinea, quitar as quitarLinea, sincronizar as sincronizarLineas, total, unidades } from '../utils/carrito';

const CarritoContext = createContext(null);

const CLAVE = (clinicaId) => `vetsaas_carrito_${clinicaId}`;

/** Acceso defensivo: sessionStorage puede lanzar (modo privado, datos bloqueados). */
const almacen = () => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

/** Solo se aceptan líneas con la forma esperada y números sanos (el contenido guardado puede estar manipulado o ser viejo). */
function leer(clinicaId) {
  if (!clinicaId) return [];
  try {
    const crudo = JSON.parse(almacen()?.getItem(CLAVE(clinicaId)) ?? '[]');
    if (!Array.isArray(crudo)) return [];
    return crudo
      .filter(
        (l) =>
          l &&
          typeof l.productoId === 'string' &&
          typeof l.nombre === 'string' &&
          Number.isFinite(Number(l.precio)) &&
          Number.isInteger(l.cantidad) &&
          l.cantidad > 0,
      )
      .map((l) => ({
        productoId: l.productoId,
        nombre: l.nombre,
        precio: Number(l.precio),
        imagenUrl: typeof l.imagenUrl === 'string' ? l.imagenUrl : null,
        stock: Math.max(0, Number(l.stock) || 0),
        cantidad: l.cantidad,
      }));
  } catch {
    return [];
  }
}

function guardar(clinicaId, lineas) {
  if (!clinicaId) return;
  try {
    if (lineas.length === 0) almacen()?.removeItem(CLAVE(clinicaId));
    else almacen()?.setItem(CLAVE(clinicaId), JSON.stringify(lineas));
  } catch {
    /* sin almacenamiento: el carrito sigue funcionando mientras no se recargue la página */
  }
}

/**
 * Carrito de la tienda de UNA clínica. Vive en el estado de React y se respalda en `sessionStorage` por clínica (sobrevive a
 * recargar la pestaña, no al cerrarla); nada se guarda en el servidor. Cambiar de clínica (`clinicaId`) carga el carrito de esa.
 *
 * `useCarrito()` devuelve:
 *  - `lineas`, `unidades`, `total` (vista previa en soles; el servidor recalcula al pedir);
 *  - `agregar(producto, cantidad = 1)` -> `{ limitado }`, `cambiarCantidad(productoId, n)`, `quitar(productoId)`, `vaciar()`;
 *  - `sincronizar(catalogo, idsConsultados?)` -> avisos (productos agotados, sin stock o con otro precio).
 */
export function CarritoProvider({ clinicaId, children }) {
  const [lineas, setLineas] = useState(() => leer(clinicaId));
  const clinicaActual = useRef(clinicaId);

  // Al cambiar de clínica se carga su carrito (el de la anterior ya quedó guardado).
  useEffect(() => {
    if (clinicaActual.current !== clinicaId) {
      clinicaActual.current = clinicaId;
      setLineas(leer(clinicaId));
    }
  }, [clinicaId]);

  const aplicar = useCallback(
    (siguiente) => {
      guardar(clinicaId, siguiente);
      setLineas(siguiente);
    },
    [clinicaId],
  );

  // `lineasRef` evita cierres obsoletos: las acciones siempre parten del carrito más reciente.
  const lineasRef = useRef(lineas);
  lineasRef.current = lineas;

  const agregar = useCallback(
    (producto, cantidad = 1) => {
      const { lineas: siguiente, limitado } = agregarLinea(lineasRef.current, producto, cantidad);
      lineasRef.current = siguiente;
      aplicar(siguiente);
      return { limitado };
    },
    [aplicar],
  );

  const cambiarCantidad = useCallback(
    (productoId, cantidad) => {
      const siguiente = cambiarLinea(lineasRef.current, productoId, cantidad);
      lineasRef.current = siguiente;
      aplicar(siguiente);
    },
    [aplicar],
  );

  const quitar = useCallback(
    (productoId) => {
      const siguiente = quitarLinea(lineasRef.current, productoId);
      lineasRef.current = siguiente;
      aplicar(siguiente);
    },
    [aplicar],
  );

  const vaciar = useCallback(() => {
    lineasRef.current = [];
    aplicar([]);
  }, [aplicar]);

  const sincronizar = useCallback(
    (catalogo, idsConsultados) => {
      const { lineas: siguiente, avisos } = sincronizarLineas(lineasRef.current, catalogo, idsConsultados);
      if (avisos.length > 0 || JSON.stringify(siguiente) !== JSON.stringify(lineasRef.current)) {
        lineasRef.current = siguiente;
        aplicar(siguiente);
      }
      return avisos;
    },
    [aplicar],
  );

  const valor = useMemo(
    () => ({ lineas, unidades: unidades(lineas), total: total(lineas), agregar, cambiarCantidad, quitar, vaciar, sincronizar }),
    [lineas, agregar, cambiarCantidad, quitar, vaciar, sincronizar],
  );

  return <CarritoContext.Provider value={valor}>{children}</CarritoContext.Provider>;
}

/** Carrito de la clínica actual. Debe usarse dentro de `<CarritoProvider>`. */
export function useCarrito() {
  const contexto = useContext(CarritoContext);
  if (!contexto) throw new Error('useCarrito debe usarse dentro de <CarritoProvider>.');
  return contexto;
}
