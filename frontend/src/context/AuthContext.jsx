import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { clearSession, extraerError, getToken, onErrorSesion, setToken } from '../services/api';
import * as authService from '../services/authService';
import { expiracionMs, tokenExpirado } from '../utils/jwt';

/*
 * Sesión del usuario.
 *  - El token vive en localStorage (vía api.js); el usuario en `vetsaas_usuario` es solo una caché
 *    para pintar si el servidor no responde: el rol y la clínica se recargan siempre con GET /auth/me.
 *  - Mientras se verifica el token guardado, `cargando` es true (ProtectedRoute muestra un Spinner).
 */

export const AuthContext = createContext(null);

const CLAVE_USUARIO = 'vetsaas_usuario';
const MSG_EXPIRADA = 'Tu sesión expiró. Inicia sesión de nuevo.';
const MSG_SUSPENDIDA = 'Tu clínica está suspendida. Contacta al administrador de la plataforma.';
const MAX_TIMEOUT_MS = 2 ** 31 - 1; // setTimeout desborda por encima de ~24,8 días

function leerUsuarioCache() {
  try {
    const crudo = window.localStorage.getItem(CLAVE_USUARIO);
    return crudo ? JSON.parse(crudo) : null;
  } catch {
    return null;
  }
}

function guardarUsuarioCache(usuario) {
  try {
    if (usuario) window.localStorage.setItem(CLAVE_USUARIO, JSON.stringify(usuario));
    else window.localStorage.removeItem(CLAVE_USUARIO);
  } catch {
    /* sin almacenamiento: la caché es opcional */
  }
}

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const location = useLocation();

  const [sesion, setSesion] = useState(() => ({
    token: getToken(),
    usuario: getToken() ? leerUsuarioCache() : null,
    cargando: Boolean(getToken()),
    avisoSesion: null,
  }));

  // `navigate` cambia de identidad en cada ruta: se guarda en una ref para que `logout` y el gestor
  // global sean estables y los consumidores del contexto no se re-rendericen al navegar.
  const navegacion = useRef({ navigate, location });
  useEffect(() => {
    navegacion.current = { navigate, location };
  }, [navigate, location]);

  /** Limpia token y usuario; `aviso` (opcional) se muestra en el login. No navega. */
  const cerrarLocalmente = useCallback((aviso = null) => {
    clearSession();
    guardarUsuarioCache(null);
    setSesion({ token: null, usuario: null, cargando: false, avisoSesion: aviso });
  }, []);

  /** Cierra la sesión (acción del usuario o motivo del sistema) y lleva al login. */
  const logout = useCallback(
    (motivo) => {
      cerrarLocalmente(typeof motivo === 'string' ? motivo : null);
      navegacion.current.navigate('/login', { replace: true });
    },
    [cerrarLocalmente],
  );

  // 1) Gestor global de errores de sesión (401 / CLINICA_SUSPENDIDA) del cliente HTTP.
  useEffect(
    () =>
      onErrorSesion(({ motivo }) => {
        const aviso = motivo === 'SUSPENDIDA' ? MSG_SUSPENDIDA : MSG_EXPIRADA;
        cerrarLocalmente(aviso);
        const { navigate: ir, location: ubicacion } = navegacion.current;
        const { pathname, search } = ubicacion;
        if (pathname !== '/login' && pathname !== '/registro') {
          ir(`/login?volver=${encodeURIComponent(pathname + search)}`, { replace: true });
        }
      }),
    [cerrarLocalmente],
  );

  // 2) Arranque: verifica el token guardado (expiración local y GET /auth/me).
  useEffect(() => {
    const token = getToken();
    if (!token) {
      setSesion((previa) => (previa.cargando ? { ...previa, cargando: false } : previa));
      return undefined;
    }
    if (tokenExpirado(token)) {
      cerrarLocalmente('Tu sesión expiró');
      return undefined;
    }

    const controller = new AbortController();
    authService
      .obtenerPerfil({ signal: controller.signal })
      .then((usuario) => {
        if (controller.signal.aborted) return;
        guardarUsuarioCache(usuario);
        setSesion((previa) => ({ ...previa, token, usuario, cargando: false }));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        const error = extraerError(err);
        if (error.status === 401) {
          cerrarLocalmente(MSG_EXPIRADA);
        } else if (error.codigo === 'CLINICA_SUSPENDIDA') {
          cerrarLocalmente(MSG_SUSPENDIDA);
        } else {
          // Sin conexión u otro fallo del servidor: se conserva la sesión con la caché de pintado.
          setSesion((previa) => ({ ...previa, cargando: false }));
        }
      });

    return () => controller.abort();
  }, [cerrarLocalmente]);

  // 3) Cierre automático cuando el token llega a su `exp` (8 h por defecto).
  useEffect(() => {
    if (!sesion.token) return undefined;
    const exp = expiracionMs(sesion.token);
    if (exp === null) return undefined;
    const espera = Math.min(Math.max(exp - Date.now(), 0), MAX_TIMEOUT_MS);
    const temporizador = setTimeout(() => logout('Tu sesión expiró. Inicia sesión de nuevo.'), espera);
    return () => clearTimeout(temporizador);
  }, [sesion.token, logout]);

  const iniciarSesion = useCallback(({ token, usuario }) => {
    setToken(token);
    guardarUsuarioCache(usuario);
    setSesion({ token, usuario, cargando: false, avisoSesion: null });
    return usuario;
  }, []);

  /** Inicia sesión. Devuelve el usuario; lanza el error de axios si falla (usar con `useMutation`). */
  const login = useCallback(
    async (email, password) => iniciarSesion(await authService.login({ email, password })),
    [iniciarSesion],
  );

  /** Registra un CLIENTE y deja la sesión iniciada. Lanza el error de axios si falla. */
  const registrar = useCallback(async (datos) => iniciarSesion(await authService.registrar(datos)), [iniciarSesion]);

  /** Recarga el perfil desde GET /auth/me y lo guarda. */
  const refrescarPerfil = useCallback(async () => {
    const usuario = await authService.obtenerPerfil();
    guardarUsuarioCache(usuario);
    setSesion((previa) => ({ ...previa, usuario }));
    return usuario;
  }, []);

  const limpiarAviso = useCallback(() => setSesion((previa) => (previa.avisoSesion ? { ...previa, avisoSesion: null } : previa)), []);

  const valor = useMemo(
    () => ({
      usuario: sesion.usuario,
      token: sesion.token,
      cargando: sesion.cargando,
      avisoSesion: sesion.avisoSesion,
      login,
      registrar,
      logout,
      refrescarPerfil,
      limpiarAviso,
    }),
    [sesion, login, registrar, logout, refrescarPerfil, limpiarAviso],
  );

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

/**
 * { usuario, token, cargando, avisoSesion, login(email, password), registrar(datos), logout(motivo?),
 *   refrescarPerfil(), limpiarAviso() }
 */
export function useAuth() {
  const contexto = useContext(AuthContext);
  if (!contexto) throw new Error('useAuth debe usarse dentro de <AuthProvider>.');
  return contexto;
}
