import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { ToastContext } from './ToastProvider';
import { extraerError } from '../services/api';
import { agregarFavorito, listarFavoritos, quitarFavorito } from '../services/favoritoService';
import { ROLES } from '../utils/roles';

const VALOR_POR_DEFECTO = Object.freeze({
  disponible: false, // solo el CLIENTE con sesión tiene favoritos
  lista: [],
  cargando: false,
  error: null,
  esFavorita: () => false,
  enVuelo: () => false,
  alternar: () => Promise.resolve({ ok: false }),
  recargar: () => {},
});

const FavoritosContext = createContext(VALOR_POR_DEFECTO);

/** Lo mínimo de una clínica que hace falta para pintarla como favorita (la respuesta del servidor completa el resto). */
const resumenDe = (clinica) => ({
  id: clinica.id,
  nombre: clinica.nombre,
  slug: clinica.slug,
  direccion: clinica.direccion ?? '',
  telefono: clinica.telefono ?? null,
  logoUrl: clinica.logoUrl ?? null,
  logoArchivoUrl: clinica.logoArchivoUrl ?? null,
  plantilla: clinica.plantilla,
  colorPrimario: clinica.colorPrimario,
  colorSecundario: clinica.colorSecundario,
});

/**
 * Clínicas favoritas del CLIENTE (mejora C4). Con una sesión de cliente carga `GET /favoritos` una sola vez (y al cambiar de
 * usuario); para los demás roles y sin sesión no consulta nada y `disponible` es false (los corazones no se pintan).
 *
 * `useFavoritos()` devuelve:
 *  - `lista` (clínicas favoritas), `cargando`, `error` y `recargar()`;
 *  - `esFavorita(clinicaId)`, `enVuelo(clinicaId)` (hay una petición en curso para esa clínica);
 *  - `alternar(clinica)` → `{ ok, error? }`: marca o quita. Es OPTIMISTA (el corazón cambia al instante) y se revierte si el
 *    servidor falla; ignora un segundo clic mientras la primera petición no termina. Avisa con un toast.
 */
export function FavoritosProvider({ children }) {
  const { usuario } = useAuth();
  const toast = useContext(ToastContext);
  const esCliente = usuario?.rol === ROLES.CLIENTE;
  const usuarioId = esCliente ? usuario.id : null;
  const [estado, setEstado] = useState({ lista: [], cargando: false, error: null });
  const [pendientes, setPendientes] = useState(() => new Set());
  const [intento, setIntento] = useState(0);
  const enCurso = useRef(new Set());
  const avisos = useRef(toast);
  avisos.current = toast;

  useEffect(() => {
    enCurso.current = new Set();
    setPendientes(new Set());
    if (!usuarioId) {
      setEstado({ lista: [], cargando: false, error: null });
      return undefined;
    }
    const controlador = new AbortController();
    setEstado((previo) => ({ ...previo, cargando: true, error: null }));
    listarFavoritos({ signal: controlador.signal })
      .then((lista) => {
        if (!controlador.signal.aborted) setEstado({ lista, cargando: false, error: null });
      })
      .catch((err) => {
        if (!controlador.signal.aborted) setEstado((previo) => ({ ...previo, cargando: false, error: extraerError(err) }));
      });
    return () => controlador.abort();
  }, [usuarioId, intento]);

  const ids = useMemo(() => new Set(estado.lista.map((c) => c.id)), [estado.lista]);
  const esFavorita = useCallback((clinicaId) => ids.has(clinicaId), [ids]);
  const enVuelo = useCallback((clinicaId) => pendientes.has(clinicaId), [pendientes]);
  const recargar = useCallback(() => setIntento((n) => n + 1), []);

  const marcarPendiente = (id, activo) =>
    setPendientes((previo) => {
      const siguiente = new Set(previo);
      if (activo) siguiente.add(id);
      else siguiente.delete(id);
      return siguiente;
    });

  const alternar = useCallback(
    async (clinica) => {
      const id = clinica.id;
      if (!usuarioId || enCurso.current.has(id)) return { ok: false, ocupado: true };
      enCurso.current.add(id);
      marcarPendiente(id, true);

      const eraFavorita = ids.has(id);
      // Optimista: el corazón cambia ya; si el servidor falla se vuelve a la lista de antes.
      setEstado((previo) => ({
        ...previo,
        lista: eraFavorita ? previo.lista.filter((c) => c.id !== id) : [resumenDe(clinica), ...previo.lista.filter((c) => c.id !== id)],
      }));

      try {
        if (eraFavorita) {
          await quitarFavorito(id);
          avisos.current?.exito(`«${clinica.nombre}» se quitó de tus favoritas.`);
        } else {
          const guardada = await agregarFavorito(id);
          setEstado((previo) => ({ ...previo, lista: previo.lista.map((c) => (c.id === id ? { ...c, ...guardada } : c)) }));
          avisos.current?.exito(`«${clinica.nombre}» se guardó en tus favoritas.`);
        }
        return { ok: true };
      } catch (err) {
        const error = extraerError(err);
        setEstado((previo) => ({
          ...previo,
          lista: eraFavorita ? [resumenDe(clinica), ...previo.lista.filter((c) => c.id !== id)] : previo.lista.filter((c) => c.id !== id),
        }));
        avisos.current?.error(error.mensaje);
        return { ok: false, error };
      } finally {
        enCurso.current.delete(id);
        marcarPendiente(id, false);
      }
    },
    [usuarioId, ids],
  );

  const valor = useMemo(
    () => ({ disponible: esCliente, lista: estado.lista, cargando: estado.cargando, error: estado.error, esFavorita, enVuelo, alternar, recargar }),
    [esCliente, estado, esFavorita, enVuelo, alternar, recargar],
  );
  return <FavoritosContext.Provider value={valor}>{children}</FavoritosContext.Provider>;
}

/** Favoritas del cliente. Fuera de un proveedor (o sin sesión de cliente) `disponible` es false y nada falla. */
export function useFavoritos() {
  return useContext(FavoritosContext);
}
