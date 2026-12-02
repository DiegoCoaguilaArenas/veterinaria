import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SolicitudesProvider } from '../../context/SolicitudesProvider';
import { useTenant } from '../../context/TenantProvider';
import { resumenSolicitudes } from '../../services/citaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Dashboard from './Dashboard';

vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));
vi.mock('../../services/citaService');

beforeEach(() => {
  vi.mocked(resumenSolicitudes).mockReset().mockResolvedValue({ pendientes: 0, noLeidas: 0 });
  vi.mocked(useTenant).mockReturnValue({ clinica: { id: 'clinica-1', nombre: 'Patitas Felices' } });
});

describe('Dashboard', () => {
  it('saluda al usuario con el nombre de la clínica', () => {
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('ADMIN_CLINICA', { nombre: 'Ana Admin' }) });
    expect(screen.getByRole('heading', { level: 1, name: 'Inicio' })).toBeInTheDocument();
    expect(screen.getByText('Hola, Ana Admin. Este es el panel de Patitas Felices.')).toBeInTheDocument();
  });

  it('el administrador ve los seis accesos rápidos (Solicitudes primero, incluido Equipo)', () => {
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('ADMIN_CLINICA') });
    const accesos = screen.getByRole('navigation', { name: 'Accesos rápidos' });
    const enlaces = Array.from(accesos.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual([
      '/panel/solicitudes',
      '/panel/agenda',
      '/panel/citas',
      '/panel/servicios',
      '/panel/equipo',
      '/panel/marca',
    ]);
  });

  it('el veterinario ve solicitudes, agenda y servicios (no ve Equipo)', () => {
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('VETERINARIO', { nombre: 'Luis Vet' }) });
    const accesos = screen.getByRole('navigation', { name: 'Accesos rápidos' });
    const enlaces = Array.from(accesos.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(enlaces).toEqual(['/panel/solicitudes', '/panel/agenda', '/panel/servicios']);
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
    expect(screen.getByRole('link', { name: /^Solicitudes/ })).toHaveAttribute('href', '/panel/solicitudes');
  });

  it('sin SolicitudesProvider no muestra contador (no rompe)', () => {
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('VETERINARIO') });
    expect(screen.getByRole('link', { name: /^Solicitudes/ })).not.toHaveTextContent('por responder');
  });

  it('el acceso «Solicitudes» muestra cuántas hay por responder y cuántas sin leer', async () => {
    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 3, noLeidas: 2 });
    renderConProviders(
      <SolicitudesProvider>
        <Dashboard />
      </SolicitudesProvider>,
      { usuario: usuarioDePrueba('VETERINARIO') },
    );
    await waitFor(() => expect(screen.getByRole('link', { name: /^Solicitudes/ })).toHaveTextContent('3 por responder · 2 sin leer'));
  });

  it('con una sola solicitud y ninguna sin leer lo dice en singular', async () => {
    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 1, noLeidas: 0 });
    renderConProviders(
      <SolicitudesProvider>
        <Dashboard />
      </SolicitudesProvider>,
      { usuario: usuarioDePrueba('ADMIN_CLINICA') },
    );
    const enlace = screen.getByRole('link', { name: /^Solicitudes/ });
    await waitFor(() => expect(enlace).toHaveTextContent('1 por responder'));
    expect(enlace).not.toHaveTextContent('sin leer');
  });

  it('sin clínica cargada usa un texto genérico', () => {
    vi.mocked(useTenant).mockReturnValue({ clinica: null });
    renderConProviders(<Dashboard />, { usuario: usuarioDePrueba('ADMIN_CLINICA', { nombre: 'Ana' }) });
    expect(screen.getByText('Hola, Ana. Este es el panel de tu clínica.')).toBeInTheDocument();
  });
});
