import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import { AuthContext } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastProvider';

/**
 * Usuarios de prueba por rol (con la forma de GET /auth/me).
 *   usuarioDePrueba('CLIENTE')            -> cliente
 *   usuarioDePrueba('VETERINARIO', { id })-> veterinario con campos sobrescritos
 */
export function usuarioDePrueba(rol = 'CLIENTE', extras = {}) {
  const base = {
    id: `usuario-${rol.toLowerCase()}`,
    nombre: `Usuario ${rol}`,
    email: `${rol.toLowerCase()}@vetsaas.test`,
    telefono: null,
    rol,
    clinicaId: rol === 'ADMIN_CLINICA' || rol === 'VETERINARIO' ? 'clinica-1' : null,
    activo: true,
    clinica: null,
  };
  return { ...base, ...extras };
}

/** Muestra la ruta actual (`pathname + search`) para comprobar redirecciones: `screen.getByTestId('ubicacion')`. */
export function UbicacionActual() {
  const { pathname, search } = useLocation();
  return <div data-testid="ubicacion">{pathname + search}</div>;
}

/**
 * Monta `ui` con los proveedores de la app, sin red:
 *   MemoryRouter (en `ruta`) > ToastProvider > AuthContext simulado.
 *
 * Opciones:
 *  - ruta:     ubicación inicial (por defecto '/'); puede incluir query ('/login?volver=%2Fpanel').
 *  - usuario:  usuario autenticado o null (sin sesión). Usa `usuarioDePrueba(rol)`.
 *  - auth:     sobrescribe cualquier campo/acción del contexto ({ cargando: true, avisoSesion: '...', login: vi.fn() }).
 *
 * Devuelve lo de `render` más:
 *  - user:  instancia de userEvent (`await user.click(...)`).
 *  - auth:  el valor del contexto usado (acciones `vi.fn()`: `auth.login`, `auth.logout`...).
 * Dentro de `ui` puedes usar <Routes> para probar navegación; el elemento
 * `data-testid="ubicacion"` refleja siempre la ruta actual.
 */
export function renderConProviders(ui, { ruta = '/', usuario = null, auth = {}, ...opcionesRender } = {}) {
  const valorAuth = {
    usuario,
    token: usuario ? 'token-de-prueba' : null,
    cargando: false,
    avisoSesion: null,
    login: vi.fn(),
    registrar: vi.fn(),
    logout: vi.fn(),
    refrescarPerfil: vi.fn(),
    limpiarAviso: vi.fn(),
    ...auth,
  };

  const user = userEvent.setup();
  const resultado = render(
    <MemoryRouter initialEntries={[ruta]} future={{ v7_startTransition: false, v7_relativeSplatPath: true }}>
      <ToastProvider>
        <AuthContext.Provider value={valorAuth}>
          {ui}
          <UbicacionActual />
        </AuthContext.Provider>
      </ToastProvider>
    </MemoryRouter>,
    opcionesRender,
  );

  return { ...resultado, user, auth: valorAuth };
}
