import { act, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { io } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resumenSolicitudes } from '../services/citaService';
import { obtenerMiClinica } from '../services/clinicaService';
import { resumenPedidos } from '../services/pedidoService';
import { resumenSolicitudesAdopcion } from '../services/solicitudAdopcionService';
import { renderConProviders, usuarioDePrueba } from '../test/utils';
import StaffLayout from './StaffLayout';

vi.mock('../services/clinicaService');
vi.mock('../services/citaService');
vi.mock('../services/pedidoService');
vi.mock('../services/solicitudAdopcionService');

vi.mock('socket.io-client', async () => {
  const { crearIoFalso } = await import('../test/socketFalso');
  return { io: crearIoFalso() };
});

const CLINICA = {
  id: 'clinica-1',
  nombre: 'Patitas Felices',
  slug: 'patitas-felices',
  logoUrl: null,
  colorPrimario: '#0F766E',
  colorSecundario: '#F59E0B',
};

function montar(rol, ruta = '/panel/agenda') {
  return renderConProviders(
    <Routes>
      <Route path="/panel" element={<StaffLayout />}>
        <Route index element={<h1>Inicio (página)</h1>} />
        <Route path="agenda" element={<h1>Agenda (página)</h1>} />
        <Route path="solicitudes" element={<h1>Solicitudes (página)</h1>} />
        <Route path="equipo" element={<h1>Equipo (página)</h1>} />
        <Route path="password" element={<h1>Contraseña (página)</h1>} />
      </Route>
    </Routes>,
    { usuario: usuarioDePrueba(rol, { nombre: 'Ana Pérez' }), ruta },
  );
}

const hrefs = (nav) => Array.from(nav.querySelectorAll('a')).map((a) => a.getAttribute('href'));
const menuLateral = () => screen.getAllByRole('navigation', { name: 'Panel de la clínica' })[0];

beforeEach(() => {
  io.reiniciar();
  vi.mocked(obtenerMiClinica).mockResolvedValue(CLINICA);
  vi.mocked(resumenSolicitudes).mockReset().mockResolvedValue({ pendientes: 0, noLeidas: 0 });
  vi.mocked(resumenPedidos).mockReset().mockResolvedValue({ pendientes: 0, noLeidas: 0 });
  vi.mocked(resumenSolicitudesAdopcion).mockReset().mockResolvedValue({ pendientes: 0, noLeidas: 0 });
});

describe('StaffLayout: menú por rol', () => {
  it('el administrador ve el menú por secciones (Reservas, Tienda, Adopción, Clínica) y Contraseña al final', async () => {
    montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Agenda (página)' });

    const nav = menuLateral();
    expect(hrefs(nav)).toEqual([
      '/panel',
      '/panel/solicitudes',
      '/panel/agenda',
      '/panel/horario',
      '/panel/citas',
      '/panel/productos',
      '/panel/pedidos',
      '/panel/adopciones',
      '/panel/solicitudes-adopcion',
      '/panel/servicios',
      '/panel/recomendaciones',
      '/panel/equipo',
      '/panel/marca',
      '/panel/password',
    ]);
    expect(within(nav).getByRole('link', { name: 'Equipo' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Contraseña' })).toBeInTheDocument();
    expect(screen.getByText('Administrador')).toBeInTheDocument();
  });

  it('el veterinario no ve Equipo (ni Citas ni Marca) pero sí Contraseña', async () => {
    montar('VETERINARIO');
    await screen.findByRole('heading', { name: 'Agenda (página)' });

    const nav = menuLateral();
    expect(hrefs(nav)).toEqual([
      '/panel',
      '/panel/solicitudes',
      '/panel/agenda',
      '/panel/horario',
      '/panel/productos',
      '/panel/pedidos',
      '/panel/adopciones',
      '/panel/solicitudes-adopcion',
      '/panel/servicios',
      '/panel/recomendaciones',
      '/panel/password',
    ]);
    expect(within(nav).queryByRole('link', { name: 'Equipo' })).not.toBeInTheDocument();
    expect(screen.getByText('Veterinario')).toBeInTheDocument();
  });

  it('marca como activo el enlace de la página actual', async () => {
    montar('ADMIN_CLINICA', '/panel/equipo');
    await screen.findByRole('heading', { name: 'Equipo (página)' });
    expect(within(menuLateral()).getByRole('link', { name: 'Equipo' })).toHaveAttribute('aria-current', 'page');
    expect(within(menuLateral()).getByRole('link', { name: 'Contraseña' })).not.toHaveAttribute('aria-current');
  });

  it('«Salir» cierra la sesión', async () => {
    const { user, auth } = montar('VETERINARIO');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await user.click(screen.getAllByRole('button', { name: 'Salir' })[0]);
    expect(auth.logout).toHaveBeenCalled();
  });
});

describe('StaffLayout: menú deslizante (móvil y tablet)', () => {
  it('se abre con el botón de la cabecera y lista los mismos enlaces del rol', async () => {
    const { user } = montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    expect(screen.queryByRole('dialog', { name: 'Menú del panel' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));

    const dialogo = screen.getByRole('dialog', { name: 'Menú del panel' });
    expect(within(dialogo).getByRole('link', { name: 'Equipo' })).toHaveAttribute('href', '/panel/equipo');
    expect(within(dialogo).getByRole('link', { name: 'Contraseña' })).toHaveAttribute('href', '/panel/password');
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('el veterinario no ve Equipo en el menú deslizante', async () => {
    const { user } = montar('VETERINARIO');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));

    const dialogo = screen.getByRole('dialog', { name: 'Menú del panel' });
    expect(within(dialogo).queryByRole('link', { name: 'Equipo' })).not.toBeInTheDocument();
    expect(within(dialogo).getByRole('link', { name: 'Contraseña' })).toBeInTheDocument();
  });

  it('elegir «Contraseña» navega y cierra el menú', async () => {
    const { user } = montar('VETERINARIO');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));

    await user.click(within(screen.getByRole('dialog', { name: 'Menú del panel' })).getByRole('link', { name: 'Contraseña' }));

    expect(await screen.findByRole('heading', { name: 'Contraseña (página)' })).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/panel/password');
    expect(screen.queryByRole('dialog', { name: 'Menú del panel' })).not.toBeInTheDocument();
  });

  it('Esc y «Cerrar menú» lo cierran', async () => {
    const { user } = montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Agenda (página)' });

    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Menú del panel' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));
    await user.click(screen.getByRole('button', { name: 'Cerrar menú' }));
    expect(screen.queryByRole('dialog', { name: 'Menú del panel' })).not.toBeInTheDocument();
  });
});

describe('StaffLayout: asistente de chat', () => {
  it.each(['ADMIN_CLINICA', 'VETERINARIO'])('monta el asistente para %s (sin slug) y no conecta hasta abrirlo', async (rol) => {
    const { user } = montar(rol);
    const boton = await screen.findByRole('button', { name: 'Abrir asistente' });
    expect(io).not.toHaveBeenCalled();

    await user.click(boton);
    expect(io).toHaveBeenCalledTimes(1);
    expect(io.ultimoSocket().opciones.auth.clinicaSlug).toBeUndefined();
  });

  it('el asistente y el menú deslizante conviven: el drawer (z-50) queda por encima del botón (z-40)', async () => {
    const { user } = montar('ADMIN_CLINICA');
    const boton = await screen.findByRole('button', { name: 'Abrir asistente' });
    expect(boton.className).toContain('z-40');
    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));
    expect(screen.getByRole('dialog', { name: 'Menú del panel' }).parentElement.className).toContain('z-50');
  });
});

describe('StaffLayout: solicitudes (insignia, aria-live, sondeo)', () => {
  const enlaceSolicitudes = (contenedor = menuLateral()) => within(contenedor).getByRole('link', { name: /^Solicitudes(,|$)/ });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(['ADMIN_CLINICA', 'VETERINARIO'])('%s ve el enlace «Solicitudes» sin insignia cuando no hay nada sin leer', async (rol) => {
    montar(rol);
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(resumenSolicitudes).toHaveBeenCalled());
    expect(enlaceSolicitudes()).toHaveAccessibleName('Solicitudes');
    expect(screen.queryByTestId('insignia-solicitudes')).not.toBeInTheDocument();
  });

  it('con solicitudes sin leer, el enlace muestra la insignia y su aria-label dice cuántas', async () => {
    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 5, noLeidas: 3 });
    montar('VETERINARIO');
    await screen.findByRole('heading', { name: 'Agenda (página)' });

    await waitFor(() => expect(enlaceSolicitudes()).toHaveAccessibleName('Solicitudes, 3 sin leer'));
    expect(enlaceSolicitudes()).toHaveAttribute('aria-label', 'Solicitudes, 3 sin leer');
    expect(within(enlaceSolicitudes()).getByTestId('insignia-solicitudes')).toHaveTextContent('3');
  });

  it('la insignia también aparece en el menú deslizante (móvil)', async () => {
    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 2, noLeidas: 2 });
    const { user } = montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(enlaceSolicitudes()).toHaveAccessibleName('Solicitudes, 2 sin leer'));

    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));
    const dialogo = screen.getByRole('dialog', { name: 'Menú del panel' });
    expect(enlaceSolicitudes(dialogo)).toHaveAccessibleName('Solicitudes, 2 sin leer');
    expect(within(dialogo).getByTestId('insignia-solicitudes')).toHaveTextContent('2');
  });

  it('con más de 99 muestra «99+» y el aria-label conserva el número real', async () => {
    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 120, noLeidas: 120 });
    montar('ADMIN_CLINICA');
    await waitFor(() => expect(screen.getAllByTestId('insignia-solicitudes')[0]).toHaveTextContent('99+'));
    expect(enlaceSolicitudes()).toHaveAccessibleName('Solicitudes, 120 sin leer');
  });

  it('hay una sola región aria-live y solo anuncia cuando el número SUBE (no al primer dato, ni al bajar)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 1, noLeidas: 1 });
    const { user } = montar('VETERINARIO');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(enlaceSolicitudes()).toHaveAccessibleName('Solicitudes, 1 sin leer'));

    const region = screen.getByTestId('anuncio-solicitudes');
    expect(region).toHaveAttribute('aria-live', 'polite');
    await user.click(screen.getByRole('button', { name: 'Abrir menú' })); // el menú duplica los enlaces, no la región
    expect(screen.getAllByTestId('anuncio-solicitudes')).toHaveLength(1);
    expect(region).toBeEmptyDOMElement(); // la primera lectura no se anuncia

    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 3, noLeidas: 3 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    await waitFor(() => expect(region).toHaveTextContent('Tienes 3 solicitudes sin leer.'));

    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 2, noLeidas: 2 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    const dialogo = screen.getByRole('dialog', { name: 'Menú del panel' });
    await waitFor(() => expect(enlaceSolicitudes(dialogo)).toHaveAccessibleName('Solicitudes, 2 sin leer'));
    expect(region).toBeEmptyDOMElement(); // al bajar no se anuncia nada
  });

  it('si el resumen falla, el menú sigue funcionando sin insignia', async () => {
    vi.mocked(resumenSolicitudes).mockRejectedValue({ response: { status: 500, data: { message: 'Fallo', error: { code: 'ERROR_INTERNO' } } } });
    montar('VETERINARIO');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(resumenSolicitudes).toHaveBeenCalled());
    expect(enlaceSolicitudes()).toHaveAccessibleName('Solicitudes');
    expect(screen.queryByTestId('insignia-solicitudes')).not.toBeInTheDocument();
  });

  it('navegar a «Solicitudes» marca el enlace como activo', async () => {
    montar('ADMIN_CLINICA', '/panel/solicitudes');
    await screen.findByRole('heading', { name: 'Solicitudes (página)' });
    expect(enlaceSolicitudes()).toHaveAttribute('aria-current', 'page');
  });
});

describe('StaffLayout: pedidos de la tienda (insignia solo para el administrador)', () => {
  const enlacePedidos = (contenedor = menuLateral()) => within(contenedor).getByRole('link', { name: /^Pedidos/ });

  it('el menú agrupa las secciones Reservas, Tienda y Clínica', async () => {
    montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    const nav = menuLateral();
    for (const titulo of ['Reservas', 'Tienda', 'Adopción', 'Clínica']) {
      expect(within(nav).getByRole('group', { name: titulo })).toBeInTheDocument();
    }
    expect(hrefs(within(nav).getByRole('group', { name: 'Tienda' }))).toEqual(['/panel/productos', '/panel/pedidos']);
  });

  it('el administrador sondea el resumen y ve la insignia con el aria-label del enlace', async () => {
    vi.mocked(resumenPedidos).mockResolvedValue({ pendientes: 4, noLeidos: 2 });
    montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(enlacePedidos()).toHaveAccessibleName('Pedidos, 2 sin leer'));
    expect(within(enlacePedidos()).getByTestId('insignia-pedidos')).toHaveTextContent('2');
  });

  it('sin pedidos sin leer el enlace no lleva insignia', async () => {
    montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(resumenPedidos).toHaveBeenCalled());
    expect(enlacePedidos()).toHaveAccessibleName('Pedidos');
    expect(screen.queryByTestId('insignia-pedidos')).not.toBeInTheDocument();
  });

  it('el veterinario ve «Pedidos» pero sin insignia y sin sondear el resumen (solo lectura)', async () => {
    vi.mocked(resumenPedidos).mockResolvedValue({ pendientes: 4, noLeidos: 2 });
    montar('VETERINARIO');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(resumenSolicitudes).toHaveBeenCalled());
    expect(resumenPedidos).not.toHaveBeenCalled();
    expect(enlacePedidos()).toHaveAccessibleName('Pedidos');
    expect(screen.queryByTestId('insignia-pedidos')).not.toBeInTheDocument();
  });

  it('la insignia también aparece en el menú deslizante y hay una sola región aria-live de pedidos', async () => {
    vi.mocked(resumenPedidos).mockResolvedValue({ pendientes: 1, noLeidos: 1 });
    const { user } = montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(enlacePedidos()).toHaveAccessibleName('Pedidos, 1 sin leer'));
    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));
    const dialogo = screen.getByRole('dialog', { name: 'Menú del panel' });
    expect(enlacePedidos(dialogo)).toHaveAccessibleName('Pedidos, 1 sin leer');
    expect(screen.getAllByTestId('anuncio-pedidos')).toHaveLength(1);
  });

  it('si el resumen falla el menú sigue funcionando sin insignia', async () => {
    vi.mocked(resumenPedidos).mockRejectedValue({ response: { status: 500, data: { message: 'Fallo', error: { code: 'ERROR_INTERNO' } } } });
    montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(resumenPedidos).toHaveBeenCalled());
    expect(enlacePedidos()).toHaveAccessibleName('Pedidos');
  });
});

describe('StaffLayout: solicitudes de adopción (insignia para ADMIN y VETERINARIO)', () => {
  const enlaceAdopcion = (contenedor = menuLateral()) => within(contenedor).getByRole('link', { name: /^Solicitudes de adopción/ });

  it('el grupo «Adopción» tiene Mascotas y Solicitudes de adopción', async () => {
    montar('VETERINARIO');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    expect(hrefs(within(menuLateral()).getByRole('group', { name: 'Adopción' }))).toEqual(['/panel/adopciones', '/panel/solicitudes-adopcion']);
  });

  it.each(['ADMIN_CLINICA', 'VETERINARIO'])('%s sondea el resumen y ve la insignia con el aria-label del enlace', async (rol) => {
    vi.mocked(resumenSolicitudesAdopcion).mockResolvedValue({ pendientes: 4, noLeidas: 2 });
    montar(rol);
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(enlaceAdopcion()).toHaveAccessibleName('Solicitudes de adopción, 2 sin leer'));
    expect(within(enlaceAdopcion()).getByTestId('insignia-adopcion')).toHaveTextContent('2');
  });

  it('sin solicitudes sin leer no hay insignia', async () => {
    montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(resumenSolicitudesAdopcion).toHaveBeenCalled());
    expect(enlaceAdopcion()).toHaveAccessibleName('Solicitudes de adopción');
    expect(screen.queryByTestId('insignia-adopcion')).not.toBeInTheDocument();
  });

  it('la insignia también aparece en el menú deslizante y hay una sola región aria-live de adopción', async () => {
    vi.mocked(resumenSolicitudesAdopcion).mockResolvedValue({ pendientes: 1, noLeidas: 1 });
    const { user } = montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(enlaceAdopcion()).toHaveAccessibleName('Solicitudes de adopción, 1 sin leer'));
    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));
    expect(enlaceAdopcion(screen.getByRole('dialog', { name: 'Menú del panel' }))).toHaveAccessibleName('Solicitudes de adopción, 1 sin leer');
    expect(screen.getAllByTestId('anuncio-adopcion')).toHaveLength(1);
  });

  it('si el resumen falla el menú sigue funcionando sin insignia', async () => {
    vi.mocked(resumenSolicitudesAdopcion).mockRejectedValue({ response: { status: 500, data: { message: 'Fallo', error: { code: 'ERROR_INTERNO' } } } });
    montar('VETERINARIO');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(resumenSolicitudesAdopcion).toHaveBeenCalled());
    expect(enlaceAdopcion()).toHaveAccessibleName('Solicitudes de adopción');
  });
});

describe('StaffLayout: logo de la clínica', () => {
  it('usa logoDeClinica: el logo subido (logoArchivoUrl) tiene prioridad sobre logoUrl', async () => {
    vi.mocked(obtenerMiClinica).mockResolvedValue({
      ...CLINICA,
      logoUrl: 'https://cdn.ejemplo.com/viejo.png',
      logoArchivoUrl: '/public/clinicas/clinica-1/logo?v=abc12345',
    });
    const { container } = montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(container.querySelector('img')).not.toBeNull());
    expect(container.querySelector('img').getAttribute('src')).toMatch(/^https?:\/\/.+\/public\/clinicas\/clinica-1\/logo\?v=abc12345$/);
  });

  it('sin logo muestra las iniciales de la clínica', async () => {
    const { container } = montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Agenda (página)' });
    await waitFor(() => expect(screen.getAllByText('PF').length).toBeGreaterThan(0));
    expect(container.querySelector('img')).toBeNull();
  });
});
