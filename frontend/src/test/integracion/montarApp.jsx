import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../../context/ToastProvider';
import { AuthProvider } from '../../context/AuthContext';
import AppRouter from '../../router/AppRouter';
import { setToken } from '../../services/api';
import { UbicacionActual, usuarioDePrueba } from '../utils';

/*
 * Ayudas de las pruebas de integración: la aplicación REAL (AppRouter + AuthProvider + servicios + cliente HTTP)
 * con la red simulada con axios-mock-adapter. Solo se simulan las páginas de las otras fases (vi.mock en cada archivo).
 */

const b64url = (obj) => btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** JWT de mentira con `exp` en segundos desde ahora (negativo = ya expirado). Solo se lee `exp`; la firma no importa. */
export function crearTokenJwt(segundosDesdeAhora = 3600) {
  const exp = Math.floor(Date.now() / 1000) + segundosDesdeAhora;
  return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: 'u1', exp })}.firma`;
}

export const envelope = (data, extra = {}) => ({ success: true, data, ...extra });
export const envelopeError = (codigo, mensaje = 'Error') => ({ success: false, message: mensaje, error: { code: codigo } });

export const CLINICA = {
  id: 'clinica-1',
  nombre: 'Veterinaria Patitas Felices',
  slug: 'patitas-felices',
  direccion: 'Av. Larco 1150, Miraflores, Lima',
  telefono: null,
  logoUrl: null,
  colorPrimario: '#0F766E',
  colorSecundario: '#F59E0B',
};

/** Respuestas por defecto de los endpoints que usan los layouts (tenant de clínica) y el listado del super admin. */
export function simularApiBase(mock) {
  mock.onGet('/clinicas/mia').reply(200, envelope(CLINICA));
  mock.onGet(/\/public\/clinicas\/[\w-]+$/).reply(200, envelope(CLINICA));
  mock.onGet('/clinicas').reply(200, envelope([{ ...CLINICA, estado: 'ACTIVA' }], { meta: { total: 1 } }));
}

/** Deja una sesión guardada: token vigente en localStorage y GET /auth/me respondiendo con `usuario`. */
export function iniciarSesionGuardada(mock, usuario, segundos = 3600) {
  setToken(crearTokenJwt(segundos));
  mock.onGet('/auth/me').reply(200, envelope(usuario));
}

/** Monta la app completa en `ruta` (BrowserRouter simulado + Toast + AuthProvider real + AppRouter). */
export function montarApp(ruta) {
  const user = userEvent.setup();
  const resultado = render(
    <MemoryRouter initialEntries={[ruta]} future={{ v7_startTransition: false, v7_relativeSplatPath: true }}>
      <ToastProvider>
        <AuthProvider>
          <AppRouter />
          <UbicacionActual />
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
  return { ...resultado, user };
}

export { usuarioDePrueba };
