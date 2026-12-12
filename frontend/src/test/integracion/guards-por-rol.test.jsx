import { screen, waitFor } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import api, { clearSession, getToken } from '../../services/api';
import { crearTokenJwt, iniciarSesionGuardada, montarApp, simularApiBase, usuarioDePrueba } from './montarApp';

/*
 * Guards por rol con el enrutado REAL (AppRouter) y la sesión REAL (AuthProvider + GET /auth/me simulado).
 * Las páginas de las fases 1-A y 1-B se sustituyen por un encabezado fijo para no depender de su contenido.
 */

const pagina = (titulo) => ({ default: () => <h1>{titulo}</h1> });
vi.mock('../../pages/publico/Inicio', () => pagina('Inicio (simulado)'));
vi.mock('../../pages/publico/BuscadorClinicas', () => pagina('Buscador (simulado)'));
vi.mock('../../pages/publico/FichaClinica', () => pagina('Ficha (simulada)'));
vi.mock('../../pages/cliente/ReservaWizard', () => pagina('Reserva (simulada)'));
vi.mock('../../pages/cliente/MisCitas', () => pagina('Mis citas (simulada)'));
vi.mock('../../pages/cliente/MisMascotas', () => pagina('Mis mascotas (simulada)'));
vi.mock('../../pages/cliente/HistorialMascota', () => pagina('Historial de la mascota (simulado)'));
vi.mock('../../pages/comun/CambiarPassword', () => pagina('Contraseña (simulada)'));
vi.mock('../../pages/staff/Dashboard', () => pagina('Inicio del panel (simulado)'));
vi.mock('../../pages/staff/Agenda', () => pagina('Agenda (simulada)'));
vi.mock('../../pages/staff/CitasClinica', () => pagina('Citas de la clínica (simulado)'));
vi.mock('../../pages/staff/Servicios', () => pagina('Servicios (simulado)'));
vi.mock('../../pages/staff/Equipo', () => pagina('Equipo (simulado)'));
vi.mock('../../pages/staff/Marca', () => pagina('Marca (simulada)'));

const mock = new MockAdapter(api);

beforeEach(() => {
  mock.reset();
  clearSession();
  simularApiBase(mock);
});

afterAll(() => mock.restore());

const h1 = (nombre) => screen.findByRole('heading', { level: 1, name: nombre });

// Rutas privadas del mapa (docs/PLAN_FRONTEND.md, sección 2 y docs/PLAN_VETERINARIOS_HISTORIA.md, sección 7) con su
// encabezado y los roles que las admiten. El SUPER_ADMIN no tiene cambio de contraseña (límite documentado).
const RUTAS = [
  ['/c/patitas-felices/reservar', 'Reserva (simulada)', ['CLIENTE']],
  ['/cuenta/citas', 'Mis citas (simulada)', ['CLIENTE']],
  ['/cuenta/mascotas', 'Mis mascotas (simulada)', ['CLIENTE']],
  ['/cuenta/mascotas/m1/historial', 'Historial de la mascota (simulado)', ['CLIENTE']],
  ['/cuenta/password', 'Contraseña (simulada)', ['CLIENTE']],
  ['/panel', 'Inicio del panel (simulado)', ['ADMIN_CLINICA', 'VETERINARIO']],
  ['/panel/agenda', 'Agenda (simulada)', ['ADMIN_CLINICA', 'VETERINARIO']],
  ['/panel/citas', 'Citas de la clínica (simulado)', ['ADMIN_CLINICA']],
  ['/panel/servicios', 'Servicios (simulado)', ['ADMIN_CLINICA', 'VETERINARIO']],
  ['/panel/equipo', 'Equipo (simulado)', ['ADMIN_CLINICA']],
  ['/panel/marca', 'Marca (simulada)', ['ADMIN_CLINICA']],
  ['/panel/password', 'Contraseña (simulada)', ['ADMIN_CLINICA', 'VETERINARIO']],
  ['/superadmin/clinicas', 'Clínicas', ['SUPER_ADMIN']],
];
const ROLES = ['CLIENTE', 'VETERINARIO', 'ADMIN_CLINICA', 'SUPER_ADMIN'];

// Una fila por (rol, ruta): o se ve la página, o se termina en /403.
const MATRIZ = ROLES.flatMap((rol) => RUTAS.map(([ruta, titulo, roles]) => [rol, ruta, titulo, roles.includes(rol)]));

describe('guards por rol con sesión real', () => {
  it.each(MATRIZ)('%s en %s -> permitido: %s', async (rol, ruta, titulo, permitido) => {
    iniciarSesionGuardada(mock, usuarioDePrueba(rol));
    montarApp(ruta);

    if (permitido) {
      expect(await h1(titulo)).toBeInTheDocument();
      expect(screen.getByTestId('ubicacion')).toHaveTextContent(ruta);
    } else {
      expect(await h1('Acceso no autorizado')).toBeInTheDocument();
      expect(screen.getByTestId('ubicacion')).toHaveTextContent('/403');
    }
    // Un rol ajeno NO cierra la sesión: solo se le niega la página.
    expect(getToken()).not.toBeNull();
  });

  it('el veterinario en /panel/equipo va a /403 (sin cerrar sesión) y el admin entra', async () => {
    iniciarSesionGuardada(mock, usuarioDePrueba('VETERINARIO'));
    const { unmount } = montarApp('/panel/equipo');
    expect(await h1('Acceso no autorizado')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/403');
    expect(getToken()).not.toBeNull();
    unmount();

    iniciarSesionGuardada(mock, usuarioDePrueba('ADMIN_CLINICA'));
    montarApp('/panel/equipo');
    expect(await h1('Equipo (simulado)')).toBeInTheDocument();
  });

  it('el cliente en /panel/password va a /403 y en /cuenta/password entra; el personal, al revés', async () => {
    iniciarSesionGuardada(mock, usuarioDePrueba('CLIENTE'));
    const a = montarApp('/panel/password');
    expect(await h1('Acceso no autorizado')).toBeInTheDocument();
    a.unmount();

    const b = montarApp('/cuenta/password');
    expect(await h1('Contraseña (simulada)')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/cuenta/password');
    b.unmount();

    iniciarSesionGuardada(mock, usuarioDePrueba('VETERINARIO'));
    const c = montarApp('/cuenta/password');
    expect(await h1('Acceso no autorizado')).toBeInTheDocument();
    c.unmount();

    montarApp('/panel/password');
    expect(await h1('Contraseña (simulada)')).toBeInTheDocument();
  });

  it('mientras GET /auth/me responde se muestra «Verificando sesión» y no se redirige todavía', async () => {
    iniciarSesionGuardada(mock, usuarioDePrueba('CLIENTE'));
    let resolver;
    mock.onGet('/auth/me').reply(() => new Promise((resolve) => (resolver = resolve)));
    montarApp('/cuenta/citas');

    expect(screen.getByRole('status')).toHaveTextContent(/verificando sesión/i);
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/cuenta/citas');

    await waitFor(() => expect(resolver).toBeTypeOf('function')); // la petición sale de forma asíncrona
    resolver([200, { success: true, data: usuarioDePrueba('CLIENTE') }]);
    expect(await h1('Mis citas (simulada)')).toBeInTheDocument();
  });

  it('el rol sale de GET /auth/me, no de lo guardado en el navegador (la caché no concede acceso)', async () => {
    // La caché local dice SUPER_ADMIN, pero el servidor responde CLIENTE: manda el servidor.
    window.localStorage.setItem('vetsaas_usuario', JSON.stringify(usuarioDePrueba('SUPER_ADMIN')));
    iniciarSesionGuardada(mock, usuarioDePrueba('CLIENTE'));
    montarApp('/superadmin/clinicas');

    expect(await h1('Acceso no autorizado')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/403');
  });
});

describe('sin sesión', () => {
  it.each(RUTAS.map(([ruta]) => [ruta]))('%s lleva a /login?volver=<ruta> sin llamar a la API', async (ruta) => {
    montarApp(ruta);
    expect(await h1('Iniciar sesión')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent(`/login?volver=${encodeURIComponent(ruta)}`);
    expect(mock.history.get.filter((p) => p.url === '/auth/me')).toHaveLength(0);
  });

  it('conserva la query de la ruta pedida dentro de ?volver=', async () => {
    montarApp('/panel/agenda?veterinario=v-1');
    expect(await h1('Iniciar sesión')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent(
      `/login?volver=${encodeURIComponent('/panel/agenda?veterinario=v-1')}`,
    );
  });

  it.each([
    ['/', 'Inicio (simulado)'],
    ['/clinicas', 'Buscador (simulado)'],
    ['/c/patitas-felices', 'Ficha (simulada)'],
    ['/403', 'Acceso no autorizado'],
    ['/login', 'Iniciar sesión'],
    ['/registro', 'Crear cuenta'],
    ['/no-existe', 'Página no encontrada'],
  ])('la ruta pública %s no exige sesión', async (ruta, titulo) => {
    montarApp(ruta);
    expect(await h1(titulo)).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent(ruta);
  });
});

describe('/login y /registro solo para invitados', () => {
  it.each([
    ['CLIENTE', '/cuenta/citas'],
    ['VETERINARIO', '/panel/agenda'],
    ['ADMIN_CLINICA', '/panel/agenda'],
    ['SUPER_ADMIN', '/superadmin/clinicas'],
  ])('un %s con sesión que abre /login es llevado a %s', async (rol, inicio) => {
    iniciarSesionGuardada(mock, usuarioDePrueba(rol));
    montarApp('/login');
    await waitFor(() => expect(screen.getByTestId('ubicacion')).toHaveTextContent(inicio));
  });

  it('con sesión, /registro?volver=<ruta interna> respeta la ruta; una externa se ignora', async () => {
    iniciarSesionGuardada(mock, usuarioDePrueba('CLIENTE'));
    const { unmount } = montarApp('/registro?volver=%2Fc%2Fpatitas-felices%2Freservar');
    expect(await h1('Reserva (simulada)')).toBeInTheDocument();
    unmount();

    montarApp('/registro?volver=https%3A%2F%2Fevil.example');
    await waitFor(() => expect(screen.getByTestId('ubicacion')).toHaveTextContent('/cuenta/citas'));
  });
});

describe('el token expirado no concede acceso aunque el usuario esté en caché', () => {
  it('limpia la sesión y manda al login con el aviso, sin pedir el perfil', async () => {
    window.localStorage.setItem('vetsaas_usuario', JSON.stringify(usuarioDePrueba('SUPER_ADMIN')));
    window.localStorage.setItem('vetsaas_token', crearTokenJwt(-30));
    montarApp('/superadmin/clinicas');

    expect(await h1('Iniciar sesión')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/login?volver=%2Fsuperadmin%2Fclinicas');
    expect(mock.history.get.filter((p) => p.url === '/auth/me')).toHaveLength(0);
    expect(getToken()).toBeNull();
  });
});
