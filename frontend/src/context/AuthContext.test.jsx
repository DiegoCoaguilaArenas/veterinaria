import { act, render, screen, waitFor } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api, { getToken, setToken } from '../services/api';
import * as authService from '../services/authService';
import { UbicacionActual, usuarioDePrueba } from '../test/utils';
import ProtectedRoute from '../router/ProtectedRoute';
import { AuthProvider, useAuth } from './AuthContext';

vi.mock('../services/authService');

const b64url = (obj) =>
  btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const crearToken = (expEnSegundos) => `${b64url({ alg: 'HS256' })}.${b64url({ sub: 'u1', exp: expEnSegundos })}.firma`;
const tokenVigente = () => crearToken(Math.floor(Date.now() / 1000) + 3600);
const tokenVencido = () => crearToken(Math.floor(Date.now() / 1000) - 60);

const errorApi = (status, codigo, mensaje = 'x') => ({
  response: { status, data: { success: false, message: mensaje, error: { code: codigo } } },
});

let contexto;
function Sonda() {
  contexto = useAuth();
  return (
    <div>
      <span data-testid="cargando">{String(contexto.cargando)}</span>
      <span data-testid="usuario">{contexto.usuario?.nombre ?? 'nadie'}</span>
      <span data-testid="aviso">{contexto.avisoSesion ?? ''}</span>
    </div>
  );
}

function montar(ruta = '/panel/agenda') {
  return render(
    <MemoryRouter initialEntries={[ruta]} future={{ v7_startTransition: false, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <Sonda />
        <UbicacionActual />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const cliente = usuarioDePrueba('CLIENTE', { nombre: 'María Quispe' });

beforeEach(() => {
  vi.mocked(authService.obtenerPerfil).mockReset();
  vi.mocked(authService.login).mockReset();
  vi.mocked(authService.registrar).mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('arranque', () => {
  it('sin token: no pide el perfil y termina de cargar sin usuario', async () => {
    montar();
    await waitFor(() => expect(screen.getByTestId('cargando')).toHaveTextContent('false'));
    expect(screen.getByTestId('usuario')).toHaveTextContent('nadie');
    expect(authService.obtenerPerfil).not.toHaveBeenCalled();
  });

  it('con token válido: está cargando y luego carga el perfil con GET /auth/me', async () => {
    setToken(tokenVigente());
    let resolver;
    vi.mocked(authService.obtenerPerfil).mockReturnValue(new Promise((resolve) => (resolver = resolve)));
    montar();

    expect(screen.getByTestId('cargando')).toHaveTextContent('true');
    await act(async () => resolver(cliente));
    expect(screen.getByTestId('cargando')).toHaveTextContent('false');
    expect(screen.getByTestId('usuario')).toHaveTextContent('María Quispe');
    expect(JSON.parse(window.localStorage.getItem('vetsaas_usuario')).rol).toBe('CLIENTE');
  });

  it('token expirado: limpia la sesión con aviso y NO llama a la API', async () => {
    setToken(tokenVencido());
    montar();
    await waitFor(() => expect(screen.getByTestId('aviso')).toHaveTextContent('Tu sesión expiró'));
    expect(getToken()).toBeNull();
    expect(authService.obtenerPerfil).not.toHaveBeenCalled();
    expect(screen.getByTestId('usuario')).toHaveTextContent('nadie');
  });

  it('/auth/me responde 401: limpia la sesión con aviso', async () => {
    setToken(tokenVigente());
    vi.mocked(authService.obtenerPerfil).mockRejectedValue(errorApi(401, 'TOKEN_INVALIDO'));
    montar();
    await waitFor(() => expect(screen.getByTestId('aviso')).toHaveTextContent(/sesión expiró/i));
    expect(getToken()).toBeNull();
    expect(screen.getByTestId('cargando')).toHaveTextContent('false');
  });

  it('/auth/me responde 403 CLINICA_SUSPENDIDA: cierra la sesión con el aviso de clínica suspendida', async () => {
    setToken(tokenVigente());
    vi.mocked(authService.obtenerPerfil).mockRejectedValue(errorApi(403, 'CLINICA_SUSPENDIDA'));
    montar();
    await waitFor(() => expect(screen.getByTestId('aviso')).toHaveTextContent(/clínica está suspendida/i));
    expect(getToken()).toBeNull();
  });

  it('sin conexión conserva el token y pinta con el usuario en caché', async () => {
    setToken(tokenVigente());
    window.localStorage.setItem('vetsaas_usuario', JSON.stringify(cliente));
    vi.mocked(authService.obtenerPerfil).mockRejectedValue({ request: {} });
    montar();
    await waitFor(() => expect(screen.getByTestId('cargando')).toHaveTextContent('false'));
    expect(screen.getByTestId('usuario')).toHaveTextContent('María Quispe');
    expect(getToken()).not.toBeNull();
  });
});

describe('acciones', () => {
  it('login: guarda token y usuario y devuelve el usuario', async () => {
    montar();
    await waitFor(() => expect(screen.getByTestId('cargando')).toHaveTextContent('false'));
    const token = tokenVigente();
    vi.mocked(authService.login).mockResolvedValue({ token, usuario: cliente });

    let resultado;
    await act(async () => {
      resultado = await contexto.login('cliente@vetsaas.test', 'Demo1234');
    });

    expect(authService.login).toHaveBeenCalledWith({ email: 'cliente@vetsaas.test', password: 'Demo1234' });
    expect(resultado).toEqual(cliente);
    expect(getToken()).toBe(token);
    expect(screen.getByTestId('usuario')).toHaveTextContent('María Quispe');
    expect(contexto.token).toBe(token);
  });

  it('login con credenciales inválidas lanza el error y no deja sesión', async () => {
    montar();
    await waitFor(() => expect(screen.getByTestId('cargando')).toHaveTextContent('false'));
    vi.mocked(authService.login).mockRejectedValue(errorApi(401, 'CREDENCIALES_INVALIDAS'));

    await act(async () => {
      await expect(contexto.login('a@a.com', 'mal')).rejects.toBeTruthy();
    });
    expect(getToken()).toBeNull();
    expect(screen.getByTestId('usuario')).toHaveTextContent('nadie');
  });

  it('registrar deja la sesión iniciada', async () => {
    montar();
    await waitFor(() => expect(screen.getByTestId('cargando')).toHaveTextContent('false'));
    const token = tokenVigente();
    vi.mocked(authService.registrar).mockResolvedValue({ token, usuario: cliente });

    await act(async () => {
      await contexto.registrar({ nombre: 'María Quispe', email: 'm@m.com', password: 'Demo1234' });
    });
    expect(authService.registrar).toHaveBeenCalledWith({ nombre: 'María Quispe', email: 'm@m.com', password: 'Demo1234' });
    expect(getToken()).toBe(token);
    expect(screen.getByTestId('usuario')).toHaveTextContent('María Quispe');
  });

  it('logout: limpia token, usuario y caché, guarda el motivo y navega a /login', async () => {
    setToken(tokenVigente());
    vi.mocked(authService.obtenerPerfil).mockResolvedValue(cliente);
    montar('/cuenta/citas');
    await waitFor(() => expect(screen.getByTestId('usuario')).toHaveTextContent('María Quispe'));

    act(() => contexto.logout('Hasta pronto'));

    expect(getToken()).toBeNull();
    expect(window.localStorage.getItem('vetsaas_usuario')).toBeNull();
    expect(screen.getByTestId('usuario')).toHaveTextContent('nadie');
    expect(screen.getByTestId('aviso')).toHaveTextContent('Hasta pronto');
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/login');
  });

  it('logout desde una ruta protegida termina en /login limpio (sin ?volver= de la página que se abandonó)', async () => {
    setToken(tokenVigente());
    vi.mocked(authService.obtenerPerfil).mockResolvedValue(cliente);
    render(
      <MemoryRouter initialEntries={['/cuenta/citas']} future={{ v7_startTransition: false, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <Sonda />
          <Routes>
            <Route path="/login" element={<p>Pantalla de login</p>} />
            <Route
              path="/cuenta/citas"
              element={
                <ProtectedRoute roles={['CLIENTE']}>
                  <p>Mis citas</p>
                </ProtectedRoute>
              }
            />
          </Routes>
          <UbicacionActual />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Mis citas')).toBeInTheDocument();

    act(() => contexto.logout());

    expect(screen.getByText('Pantalla de login')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion').textContent).toBe('/login');
  });

  it('logout sin motivo no deja aviso', async () => {
    setToken(tokenVigente());
    vi.mocked(authService.obtenerPerfil).mockResolvedValue(cliente);
    montar();
    await waitFor(() => expect(screen.getByTestId('usuario')).toHaveTextContent('María Quispe'));
    act(() => contexto.logout());
    expect(screen.getByTestId('aviso')).toHaveTextContent('');
  });

  it('refrescarPerfil actualiza el usuario', async () => {
    setToken(tokenVigente());
    vi.mocked(authService.obtenerPerfil).mockResolvedValueOnce(cliente).mockResolvedValueOnce({ ...cliente, nombre: 'María Q.' });
    montar();
    await waitFor(() => expect(screen.getByTestId('usuario')).toHaveTextContent('María Quispe'));

    await act(async () => {
      await contexto.refrescarPerfil();
    });
    expect(screen.getByTestId('usuario')).toHaveTextContent('María Q.');
  });
});

describe('invalidación desde el cliente HTTP', () => {
  it('un 401 en cualquier petición cierra la sesión y lleva a /login?volver=<ruta actual>', async () => {
    const mock = new MockAdapter(api);
    setToken(tokenVigente());
    vi.mocked(authService.obtenerPerfil).mockResolvedValue(cliente);
    montar('/cuenta/citas');
    await waitFor(() => expect(screen.getByTestId('usuario')).toHaveTextContent('María Quispe'));

    mock.onGet('/citas').reply(401, { success: false, error: { code: 'TOKEN_INVALIDO' } });
    await act(async () => {
      await api.get('/citas').catch(() => {});
    });

    expect(screen.getByTestId('usuario')).toHaveTextContent('nadie');
    expect(screen.getByTestId('aviso')).toHaveTextContent(/sesión expiró/i);
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/login?volver=%2Fcuenta%2Fcitas');
    mock.restore();
  });

  it('un 403 CLINICA_SUSPENDIDA cierra la sesión con el aviso de clínica suspendida', async () => {
    const mock = new MockAdapter(api);
    setToken(tokenVigente());
    vi.mocked(authService.obtenerPerfil).mockResolvedValue(usuarioDePrueba('ADMIN_CLINICA', { nombre: 'Admin Wasi' }));
    montar('/panel/agenda');
    await waitFor(() => expect(screen.getByTestId('usuario')).toHaveTextContent('Admin Wasi'));

    mock.onGet('/citas').reply(403, { success: false, error: { code: 'CLINICA_SUSPENDIDA' } });
    await act(async () => {
      await api.get('/citas').catch(() => {});
    });

    expect(screen.getByTestId('aviso')).toHaveTextContent(/clínica está suspendida/i);
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/login?volver=%2Fpanel%2Fagenda');
    mock.restore();
  });
});

describe('expiración durante el uso', () => {
  it('al llegar el `exp` del token cierra la sesión automáticamente', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    setToken(crearToken(Math.floor(Date.now() / 1000) + 60));
    vi.mocked(authService.obtenerPerfil).mockResolvedValue(cliente);
    montar('/cuenta/citas');
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId('usuario')).toHaveTextContent('María Quispe');

    await act(async () => {
      vi.advanceTimersByTime(61_000);
    });

    expect(getToken()).toBeNull();
    expect(screen.getByTestId('usuario')).toHaveTextContent('nadie');
    expect(screen.getByTestId('aviso')).toHaveTextContent(/sesión expiró/i);
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/login');
  });
});

describe('useAuth', () => {
  it('lanza un error claro fuera de <AuthProvider>', () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Sonda />)).toThrow(/AuthProvider/);
    consola.mockRestore();
  });
});
