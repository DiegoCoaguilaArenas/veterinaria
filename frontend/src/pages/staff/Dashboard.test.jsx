import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SolicitudesProvider } from '../../context/SolicitudesProvider';
import { useTenant } from '../../context/TenantProvider';
import { listarCitas, resumenSolicitudes } from '../../services/citaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Dashboard from './Dashboard';

vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));
vi.mock('../../services/citaService');

beforeEach(() => {
  vi.mocked(resumenSolicitudes).mockReset().mockResolvedValue({ pendientes: 0, noLeidas: 0 });
  vi.mocked(listarCitas).mockReset().mockResolvedValue([]);
  vi.mocked(useTenant).mockReturnValue({ clinica: { id: 'clinica-1', nombre: 'Patitas Felices' } });
});

describe('Dashboard', () => {
  it('saluda al usuario con el nombre de la clínica', () => {
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('ADMIN_CLINICA', { nombre: 'Ana Admin' }) });
    expect(screen.getByRole('heading', { level: 1, name: 'Inicio' })).toBeInTheDocument();
    expect(screen.getByText('Hola, Ana Admin. Este es el panel de Patitas Felices.')).toBeInTheDocument();
  });

  it('el administrador ve los accesos agrupados (Solicitudes primero, incluidos Equipo y Citas de la clínica)', () => {
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('ADMIN_CLINICA') });
    const accesos = screen.getByRole('navigation', { name: 'Accesos rápidos' });
    const enlaces = Array.from(accesos.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual([
      '/panel/solicitudes',
      '/panel/agenda',
      '/panel/horario',
      '/panel/citas',
      '/panel/servicios',
      '/panel/equipo',
      '/panel/productos',
      '/panel/pedidos',
      '/panel/recomendaciones',
      '/panel/adopciones',
      '/panel/solicitudes-adopcion',
    ]);
  });

  it('el veterinario ve sus accesos (no ve Equipo ni Citas de la clínica)', () => {
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('VETERINARIO', { nombre: 'Luis Vet' }) });
    const accesos = screen.getByRole('navigation', { name: 'Accesos rápidos' });
    const enlaces = Array.from(accesos.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual([
      '/panel/solicitudes',
      '/panel/agenda',
      '/panel/horario',
      '/panel/servicios',
      '/panel/productos',
      '/panel/pedidos',
      '/panel/recomendaciones',
      '/panel/adopciones',
      '/panel/solicitudes-adopcion',
    ]);
  });

  it('el acceso «Equipo» apunta a /panel/equipo y solo lo ve el administrador', () => {
    const { unmount } = renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('ADMIN_CLINICA') });
    expect(screen.getByRole('link', { name: /^Equipo/ })).toHaveAttribute('href', '/panel/equipo');
    unmount();

    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('VETERINARIO') });
    expect(screen.queryByRole('link', { name: /^Equipo/ })).not.toBeInTheDocument();
  });

  it('ya no anuncia módulos «próximos»: equipo, historia clínica y chat existen y no se inventan datos', () => {
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('VETERINARIO') });
    expect(screen.queryByText(/próximamente/i)).not.toBeInTheDocument();
  });

  it.each(['ADMIN_CLINICA', 'VETERINARIO'])('%s ve el acceso «Solicitudes» apuntando a /panel/solicitudes', (rol) => {
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba(rol) });
    expect(within(screen.getByRole('navigation', { name: 'Accesos rápidos' })).getByRole('link', { name: /^Solicitudes\s+Responde/ })).toHaveAttribute('href', '/panel/solicitudes');
  });

  it('sin SolicitudesProvider no muestra contador (no rompe)', () => {
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('VETERINARIO') });
    expect(within(screen.getByRole('navigation', { name: 'Accesos rápidos' })).getByRole('link', { name: /^Solicitudes\s+Responde/ })).not.toHaveTextContent('por responder');
  });

  it('el acceso «Solicitudes» muestra cuántas hay por responder y cuántas sin leer', async () => {
    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 3, noLeidas: 2 });
    renderConProviders(
      <SolicitudesProvider>
        <Dashboard />
      </SolicitudesProvider>,
      { usuario: usuarioDePrueba('VETERINARIO') },
    );
    await waitFor(() => expect(within(screen.getByRole('navigation', { name: 'Accesos rápidos' })).getByRole('link', { name: /^Solicitudes\s+Responde/ })).toHaveTextContent('3 por responder · 2 sin leer'));
  });

  it('con una sola solicitud y ninguna sin leer lo dice en singular', async () => {
    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 1, noLeidas: 0 });
    renderConProviders(
      <SolicitudesProvider>
        <Dashboard />
      </SolicitudesProvider>,
      { usuario: usuarioDePrueba('ADMIN_CLINICA') },
    );
    const enlace = within(screen.getByRole('navigation', { name: 'Accesos rápidos' })).getByRole('link', { name: /^Solicitudes\s+Responde/ });
    await waitFor(() => expect(enlace).toHaveTextContent('1 por responder'));
    expect(enlace).not.toHaveTextContent('sin leer');
  });

  it('«Pendientes por atender» enlaza a cada bandeja y el veterinario no ve los pedidos', () => {
    const { unmount } = renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('ADMIN_CLINICA') });
    expect(screen.getByRole('link', { name: 'Revisar solicitudes' })).toHaveAttribute('href', '/panel/solicitudes');
    expect(screen.getByRole('link', { name: 'Gestionar pedidos' })).toHaveAttribute('href', '/panel/pedidos');
    expect(screen.getByRole('link', { name: 'Revisar adopciones' })).toHaveAttribute('href', '/panel/solicitudes-adopcion');
    unmount();

    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('VETERINARIO') });
    expect(screen.queryByRole('link', { name: 'Gestionar pedidos' })).not.toBeInTheDocument();
  });

  it('solo el administrador ve el aviso para configurar el estilo de la clínica', () => {
    const { unmount } = renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('ADMIN_CLINICA') });
    expect(screen.getByRole('link', { name: /Configurar estilo/ })).toHaveAttribute('href', '/panel/marca');
    unmount();

    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('VETERINARIO') });
    expect(screen.queryByRole('link', { name: /Configurar estilo/ })).not.toBeInTheDocument();
  });

  it('«Agenda de hoy» lista las citas del día en orden y deja fuera las canceladas', async () => {
    const hoy = new Date();
    hoy.setHours(10, 0, 0, 0);
    const antes = new Date(hoy.getTime() - 60 * 60 * 1000);
    vi.mocked(listarCitas).mockResolvedValue([
      { id: 'c2', estado: 'CONFIRMADA', fechaHora: hoy.toISOString(), mascota: { nombre: 'Milo', especie: 'Felino' }, servicio: { nombre: 'Vacunación' }, veterinario: { nombre: 'Dr. Ruiz' } },
      { id: 'c1', estado: 'CONFIRMADA', fechaHora: antes.toISOString(), mascota: { nombre: 'Luna', especie: 'Canino' }, servicio: { nombre: 'Consulta general' }, veterinario: { nombre: 'Dra. López' } },
      { id: 'c3', estado: 'CANCELADA', fechaHora: hoy.toISOString(), mascota: { nombre: 'Toby', especie: 'Canino' }, servicio: { nombre: 'Control' }, veterinario: { nombre: 'Dr. Ruiz' } },
    ]);
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('ADMIN_CLINICA') });

    expect(await screen.findByText('2 citas para hoy')).toBeInTheDocument();
    const filas = screen.getAllByRole('row').slice(1);
    expect(filas).toHaveLength(2);
    expect(filas[0]).toHaveTextContent('Luna');
    expect(filas[1]).toHaveTextContent('Milo');
    expect(screen.queryByText(/Toby/)).not.toBeInTheDocument();
  });

  it('«Agenda de hoy» avisa cuando no hay citas y cuando falla la consulta', async () => {
    const { unmount } = renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('ADMIN_CLINICA') });
    expect(await screen.findByText('No hay citas programadas para hoy.')).toBeInTheDocument();
    unmount();

    vi.mocked(listarCitas).mockRejectedValue(new Error('falla'));
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('ADMIN_CLINICA') });
    expect(await screen.findByText('No pudimos cargar la agenda de hoy.')).toBeInTheDocument();
  });

  it('sin clínica cargada usa un texto genérico', () => {
    vi.mocked(useTenant).mockReturnValue({ clinica: null });
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('ADMIN_CLINICA', { nombre: 'Ana' }) });
    expect(screen.getByText('Hola, Ana. Este es el panel de tu clínica.')).toBeInTheDocument();
  });
});
