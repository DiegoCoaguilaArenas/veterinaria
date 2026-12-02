import { screen, waitFor, within } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import api, { clearSession, getToken } from '../../services/api';
import {
  crearTokenJwt,
  envelope,
  envelopeError,
  iniciarSesionGuardada,
  montarApp,
  simularApiBase,
  usuarioDePrueba,
} from './montarApp';

/*
 * Sesión de punta a punta: AppRouter + AuthProvider + authService + cliente HTTP reales, con la red simulada.
 * Complementa a context/AuthContext.test.jsx (que prueba el contexto aislado) y a services/api.test.js
 * (interceptores aislados): aquí se comprueba que el conjunto reacciona como espera el usuario.
 */

const pagina = (titulo) => ({ default: () => <h1>{titulo}</h1> });
// Páginas que hacen una petición real al pulsar el botón, para provocar 401/403 "durante el uso".
vi.mock('../../pages/cliente/MisCitas', async () => {
  const { default: cliente } = await import('../../services/api');
  return {
    default: () => (
      <>
        <h1>Mis citas (simulada)</h1>
        <button type="button" onClick={() => cliente.get('/citas').catch(() => {})}>
          Recargar citas
        </button>
      </>
    ),
  };
});
vi.mock('../../pages/staff/Agenda', async () => {
  const { default: cliente } = await import('../../services/api');
  return {
    default: () => (
      <>
        <h1>Agenda (simulada)</h1>
        <button type="button" onClick={() => cliente.get('/citas').catch(() => {})}>
          Recargar agenda
        </button>
      </>
    ),
  };
});
vi.mock('../../pages/publico/BuscadorClinicas', () => pagina('Buscador (simulado)'));
vi.mock('../../pages/publico/FichaClinica', () => pagina('Ficha (simulada)'));
vi.mock('../../pages/cliente/ReservaWizard', () => pagina('Reserva (simulada)'));
vi.mock('../../pages/cliente/MisMascotas', () => pagina('Mis mascotas (simulada)'));
vi.mock('../../pages/staff/Dashboard', () => pagina('Inicio del panel (simulado)'));
vi.mock('../../pages/staff/CitasClinica', () => pagina('Citas de la clínica (simulado)'));
vi.mock('../../pages/staff/Servicios', () => pagina('Servicios (simulado)'));
vi.mock('../../pages/staff/Marca', () => pagina('Marca (simulada)'));

const mock = new MockAdapter(api);

const MSG_EXPIRADA = 'Tu sesión expiró. Inicia sesión de nuevo.';
const MSG_SUSPENDIDA = 'Tu clínica está suspendida. Contacta al administrador de la plataforma.';

beforeEach(() => {
  mock.reset();
  clearSession();
  simularApiBase(mock);
});

afterAll(() => mock.restore());

const h1 = (nombre) => screen.findByRole('heading', { level: 1, name: nombre });
const cliente = usuarioDePrueba('CLIENTE', { nombre: 'María Quispe', email: 'cliente@vetsaas.test' });
const solicitudesAMe = () => mock.history.get.filter((p) => p.url === '/auth/me');

async function iniciarSesionEnFormulario(user, email = 'cliente@vetsaas.test', password = 'Demo1234') {
  await user.type(screen.getByLabelText(/Correo electrónico/), email);
  await user.type(screen.getByLabelText(/^Contraseña/), password);
  await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
}

describe('arranque de la aplicación con una sesión guardada', () => {
  it('con token vigente pide GET /auth/me con el Bearer y muestra la página', async () => {
    iniciarSesionGuardada(mock, cliente);
    montarApp('/cuenta/citas');

    expect(await h1('Mis citas (simulada)')).toBeInTheDocument();
    expect(solicitudesAMe()).toHaveLength(1);
    expect(solicitudesAMe()[0].headers.Authorization).toBe(`Bearer ${getToken()}`);
    expect(screen.getAllByText('María Quispe').length).toBeGreaterThan(0);
  });

  it('token expirado: limpia la sesión y el login muestra «Tu sesión expiró» en una región en vivo', async () => {
    window.localStorage.setItem('vetsaas_token', crearTokenJwt(-60));
    montarApp('/cuenta/citas');

    expect(await h1('Iniciar sesión')).toBeInTheDocument();
    expect(screen.getByText('Tu sesión expiró')).toBeInTheDocument();
    expect(getToken()).toBeNull();
    expect(solicitudesAMe()).toHaveLength(0);
  });

  it('GET /auth/me responde 401: vuelve al login con el aviso y borra token y caché', async () => {
    iniciarSesionGuardada(mock, cliente);
    window.localStorage.setItem('vetsaas_usuario', JSON.stringify(cliente));
    mock.onGet('/auth/me').reply(401, envelopeError('TOKEN_INVALIDO', 'Token inválido'));
    montarApp('/cuenta/citas');

    expect(await h1('Iniciar sesión')).toBeInTheDocument();
    expect(await screen.findByText(MSG_EXPIRADA)).toBeInTheDocument();
    expect(getToken()).toBeNull();
    expect(window.localStorage.getItem('vetsaas_usuario')).toBeNull();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/login?volver=%2Fcuenta%2Fcitas');
  });

  it('GET /auth/me responde 403 CLINICA_SUSPENDIDA: login con el mensaje de clínica suspendida', async () => {
    iniciarSesionGuardada(mock, usuarioDePrueba('ADMIN_CLINICA'));
    mock.onGet('/auth/me').reply(403, envelopeError('CLINICA_SUSPENDIDA', 'Clínica suspendida'));
    montarApp('/panel/agenda');

    expect(await h1('Iniciar sesión')).toBeInTheDocument();
    expect(await screen.findByText(MSG_SUSPENDIDA)).toBeInTheDocument();
    expect(getToken()).toBeNull();
  });

  it('sin conexión conserva la sesión y pinta con el usuario en caché', async () => {
    iniciarSesionGuardada(mock, cliente);
    window.localStorage.setItem('vetsaas_usuario', JSON.stringify(cliente));
    mock.onGet('/auth/me').networkError();
    montarApp('/cuenta/citas');

    expect(await h1('Mis citas (simulada)')).toBeInTheDocument();
    expect(getToken()).not.toBeNull();
  });
});

describe('errores de sesión DURANTE el uso', () => {
  it('un 401 en cualquier petición cierra la sesión y lleva a /login?volver=<ruta> con aviso', async () => {
    iniciarSesionGuardada(mock, cliente);
    mock.onGet('/citas').reply(401, envelopeError('TOKEN_EXPIRADO', 'Token expirado'));
    const { user } = montarApp('/cuenta/citas');
    await h1('Mis citas (simulada)');

    await user.click(screen.getByRole('button', { name: 'Recargar citas' }));

    expect(await h1('Iniciar sesión')).toBeInTheDocument();
    expect(await screen.findByText(MSG_EXPIRADA)).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/login?volver=%2Fcuenta%2Fcitas');
    expect(getToken()).toBeNull();
    expect(window.localStorage.getItem('vetsaas_usuario')).toBeNull();
  });

  it('tras el 401, volver a entrar devuelve a la página donde se estaba', async () => {
    iniciarSesionGuardada(mock, cliente);
    mock.onGet('/citas').reply(401, envelopeError('TOKEN_EXPIRADO'));
    const { user } = montarApp('/cuenta/citas');
    await h1('Mis citas (simulada)');
    await user.click(screen.getByRole('button', { name: 'Recargar citas' }));
    await h1('Iniciar sesión');

    mock.onPost('/auth/login').reply(200, envelope({ token: crearTokenJwt(3600), usuario: cliente }));
    await iniciarSesionEnFormulario(user);

    expect(await h1('Mis citas (simulada)')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/cuenta/citas');
    expect(screen.queryByText(MSG_EXPIRADA)).not.toBeInTheDocument();
  });

  it('un 403 CLINICA_SUSPENDIDA cierra la sesión del personal con el mensaje de clínica suspendida', async () => {
    iniciarSesionGuardada(mock, usuarioDePrueba('VETERINARIO'));
    mock.onGet('/citas').reply(403, envelopeError('CLINICA_SUSPENDIDA', 'Clínica suspendida'));
    const { user } = montarApp('/panel/agenda');
    await h1('Agenda (simulada)');

    await user.click(screen.getByRole('button', { name: 'Recargar agenda' }));

    expect(await h1('Iniciar sesión')).toBeInTheDocument();
    expect(await screen.findByText(MSG_SUSPENDIDA)).toBeInTheDocument();
    expect(getToken()).toBeNull();
  });

  it('un 403 por rol (otro código) NO cierra la sesión', async () => {
    iniciarSesionGuardada(mock, cliente);
    mock.onGet('/citas').reply(403, envelopeError('ROL_NO_PERMITIDO', 'No tienes permiso'));
    const { user } = montarApp('/cuenta/citas');
    await h1('Mis citas (simulada)');

    await user.click(screen.getByRole('button', { name: 'Recargar citas' }));
    await waitFor(() => expect(mock.history.get.filter((p) => p.url === '/citas')).toHaveLength(1));

    expect(screen.getByRole('heading', { level: 1, name: 'Mis citas (simulada)' })).toBeInTheDocument();
    expect(getToken()).not.toBeNull();
  });
});

describe('inicio de sesión', () => {
  it('credenciales inválidas: alerta en el formulario, sin sesión y sin el aviso de «sesión expiró»', async () => {
    mock.onPost('/auth/login').reply(401, envelopeError('CREDENCIALES_INVALIDAS', 'Correo o contraseña incorrectos'));
    const { user } = montarApp('/login');
    await h1('Iniciar sesión');

    await iniciarSesionEnFormulario(user, 'cliente@vetsaas.test', 'incorrecta');

    expect(await screen.findByText('Correo o contraseña incorrectos')).toBeInTheDocument();
    expect(getToken()).toBeNull();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/login');
    expect(screen.queryByText(MSG_EXPIRADA)).not.toBeInTheDocument();
  });

  it('clínica suspendida al iniciar sesión: muestra el mensaje del servidor y no deja sesión', async () => {
    mock.onPost('/auth/login').reply(403, envelopeError('CLINICA_SUSPENDIDA', 'La clínica está suspendida'));
    const { user } = montarApp('/login');
    await h1('Iniciar sesión');

    await iniciarSesionEnFormulario(user, 'admin.wasi@vetsaas.test');

    expect(await screen.findByText('La clínica está suspendida')).toBeInTheDocument();
    expect(getToken()).toBeNull();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/login');
  });

  it.each([
    ['CLIENTE', '/cuenta/citas', 'Mis citas (simulada)'],
    ['VETERINARIO', '/panel/agenda', 'Agenda (simulada)'],
    ['ADMIN_CLINICA', '/panel/agenda', 'Agenda (simulada)'],
    ['SUPER_ADMIN', '/superadmin/clinicas', 'Clínicas'],
  ])('login correcto como %s: guarda la sesión y redirige a %s', async (rol, destino, titulo) => {
    const usuario = usuarioDePrueba(rol);
    const token = crearTokenJwt(3600);
    mock.onPost('/auth/login').reply(200, envelope({ token, usuario }));
    const { user } = montarApp('/login');
    await h1('Iniciar sesión');

    await iniciarSesionEnFormulario(user, usuario.email, 'Demo1234');

    expect(await h1(titulo)).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent(destino);
    expect(getToken()).toBe(token);
    expect(JSON.parse(mock.history.post[0].data)).toEqual({ email: usuario.email, password: 'Demo1234' });
    // La contraseña no se guarda en ninguna parte del navegador.
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('Demo1234');
  });

  it('sin sesión, una ruta protegida lleva al login y, tras entrar, vuelve a ella (?volver=)', async () => {
    mock.onPost('/auth/login').reply(200, envelope({ token: crearTokenJwt(3600), usuario: cliente }));
    const { user } = montarApp('/c/patitas-felices/reservar');

    expect(await h1('Iniciar sesión')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/login?volver=%2Fc%2Fpatitas-felices%2Freservar');
    await iniciarSesionEnFormulario(user);

    expect(await h1('Reserva (simulada)')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/c/patitas-felices/reservar');
  });

  it('las peticiones posteriores al login llevan el Authorization: Bearer del nuevo token', async () => {
    const token = crearTokenJwt(3600);
    mock.onPost('/auth/login').reply(200, envelope({ token, usuario: cliente }));
    mock.onGet('/citas').reply(200, envelope([]));
    const { user } = montarApp('/login');
    await h1('Iniciar sesión');
    await iniciarSesionEnFormulario(user);
    await h1('Mis citas (simulada)');

    await user.click(screen.getByRole('button', { name: 'Recargar citas' }));
    await waitFor(() => expect(mock.history.get.filter((p) => p.url === '/citas')).toHaveLength(1));
    expect(mock.history.get.find((p) => p.url === '/citas').headers.Authorization).toBe(`Bearer ${token}`);
    // El propio login (sin sesión previa) no llevaba Authorization.
    expect(mock.history.post[0].headers.Authorization).toBeUndefined();
  });
});

describe('registro', () => {
  it('un registro correcto deja la sesión iniciada y lleva a Mis citas', async () => {
    const token = crearTokenJwt(3600);
    mock.onPost('/auth/register').reply(201, envelope({ token, usuario: cliente }));
    const { user } = montarApp('/registro');
    await h1('Crear cuenta');

    await user.type(screen.getByLabelText(/Nombre completo/), 'María Quispe');
    await user.type(screen.getByLabelText(/Correo electrónico/), 'maria@correo.com');
    await user.type(screen.getByLabelText(/^Contraseña/), 'Demo1234');
    await user.type(screen.getByLabelText(/Repite la contraseña/), 'Demo1234');
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    // Confirmación previa a crear la cuenta.
    await user.click(within(await screen.findByRole('dialog', { name: 'Confirma tus datos' })).getByRole('button', { name: 'Crear cuenta' }));

    expect(await h1('Mis citas (simulada)')).toBeInTheDocument();
    expect(getToken()).toBe(token);
    expect(JSON.parse(mock.history.post[0].data)).toEqual({ nombre: 'María Quispe', email: 'maria@correo.com', password: 'Demo1234' });
  });

  it('EMAIL_DUPLICADO (409) se queda en el formulario, bajo el correo, sin cerrar ninguna sesión previa', async () => {
    mock.onPost('/auth/register').reply(409, envelopeError('EMAIL_DUPLICADO', 'Ya existe una cuenta con ese correo'));
    const { user } = montarApp('/registro');
    await h1('Crear cuenta');

    await user.type(screen.getByLabelText(/Nombre completo/), 'María Quispe');
    await user.type(screen.getByLabelText(/Correo electrónico/), 'cliente@vetsaas.test');
    await user.type(screen.getByLabelText(/^Contraseña/), 'Demo1234');
    await user.type(screen.getByLabelText(/Repite la contraseña/), 'Demo1234');
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    // Confirmación previa a crear la cuenta.
    await user.click(within(await screen.findByRole('dialog', { name: 'Confirma tus datos' })).getByRole('button', { name: 'Crear cuenta' }));

    expect(await screen.findByLabelText(/Correo electrónico/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/registro');
    expect(getToken()).toBeNull();
  });
});

describe('cerrar sesión', () => {
  it.each([
    ['CLIENTE', '/cuenta/citas', 'Mis citas (simulada)'],
    ['VETERINARIO', '/panel/agenda', 'Agenda (simulada)'],
    ['ADMIN_CLINICA', '/panel/agenda', 'Agenda (simulada)'],
    ['SUPER_ADMIN', '/superadmin/clinicas', 'Clínicas'],
  ])('«Salir» como %s limpia token y caché y deja el login limpio (sin ?volver= ni aviso)', async (rol, ruta, titulo) => {
    iniciarSesionGuardada(mock, usuarioDePrueba(rol));
    window.localStorage.setItem('vetsaas_usuario', JSON.stringify(usuarioDePrueba(rol)));
    const { user } = montarApp(ruta);
    await h1(titulo);

    await user.click(screen.getAllByRole('button', { name: 'Salir' })[0]);

    expect(await h1('Iniciar sesión')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion').textContent).toBe('/login');
    expect(getToken()).toBeNull();
    expect(window.localStorage.getItem('vetsaas_usuario')).toBeNull();
    expect(screen.queryByText(MSG_EXPIRADA)).not.toBeInTheDocument();
  });

  it('desde la página 403, «Cerrar sesión» cierra la sesión y va al login', async () => {
    iniciarSesionGuardada(mock, cliente);
    const { user } = montarApp('/panel/agenda');
    await h1('Acceso no autorizado');

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(await h1('Iniciar sesión')).toBeInTheDocument();
    expect(getToken()).toBeNull();
  });

  it('después de salir, la sesión anterior no reaparece y las rutas de invitado siguen accesibles', async () => {
    iniciarSesionGuardada(mock, cliente);
    const { user } = montarApp('/cuenta/citas');
    await h1('Mis citas (simulada)');
    await user.click(screen.getAllByRole('button', { name: 'Salir' })[0]);
    await h1('Iniciar sesión');

    // Enlace público "Regístrate" -> /registro (invitado): sigue siendo accesible sin sesión.
    await user.click(screen.getByRole('link', { name: 'Regístrate' }));
    expect(await h1('Crear cuenta')).toBeInTheDocument();
    expect(within(document.body).queryByText('Mis citas (simulada)')).not.toBeInTheDocument();
  });
});

describe('el panel del super admin dentro de la app real', () => {
  it('lista las clínicas desde GET /clinicas con el token del super admin', async () => {
    iniciarSesionGuardada(mock, usuarioDePrueba('SUPER_ADMIN'));
    montarApp('/superadmin/clinicas');

    expect(await h1('Clínicas')).toBeInTheDocument();
    expect(await screen.findByText('Veterinaria Patitas Felices')).toBeInTheDocument();
    const peticion = mock.history.get.find((p) => p.url === '/clinicas');
    expect(peticion.headers.Authorization).toBe(`Bearer ${getToken()}`);
    expect(screen.getByRole('button', { name: 'Nueva clínica' })).toBeInTheDocument();
  });

  it('suspender una clínica envía PATCH /clinicas/:id/estado y refresca la tabla', async () => {
    iniciarSesionGuardada(mock, usuarioDePrueba('SUPER_ADMIN'));
    mock.onPatch(/\/clinicas\/clinica-1\/estado$/).reply(200, envelope({ id: 'clinica-1', estado: 'SUSPENDIDA' }));
    const { user } = montarApp('/superadmin/clinicas');
    await screen.findByText('Veterinaria Patitas Felices');
    mock.onGet('/clinicas').reply(
      200,
      envelope([{ id: 'clinica-1', nombre: 'Veterinaria Patitas Felices', slug: 'patitas-felices', direccion: 'Av. Larco 1150', colorPrimario: '#0F766E', colorSecundario: '#F59E0B', estado: 'SUSPENDIDA' }], {
        meta: { total: 1 },
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Suspender Veterinaria Patitas Felices' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Suspender' }));

    expect(await screen.findByRole('button', { name: 'Reactivar Veterinaria Patitas Felices' })).toBeInTheDocument();
    expect(JSON.parse(mock.history.patch[0].data)).toEqual({ estado: 'SUSPENDIDA' });
  });
});
