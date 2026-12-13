import { screen, within } from '@testing-library/react';
import { Route, Routes, useParams } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLINICA as CLINICA_BASE, ETIQUETAS, SERVICIOS, errorApi } from '../../components/ficha/ficha.fixtures';
import { TenantProvider, useTenant } from '../../context/TenantProvider';
import { listarEtiquetas, obtenerClinicaPorSlug } from '../../services/clinicaService';
import { listarProductosPublicos } from '../../services/productoService';
import { listarRecomendacionesPublicas } from '../../services/recomendacionService';
import { listarServiciosPublicos } from '../../services/servicioService';
import { renderConProviders } from '../../test/utils';
import FichaClinica from './FichaClinica';

vi.mock('../../services/clinicaService');
vi.mock('../../services/resenaService');
vi.mock('../../services/servicioService');
// La plantilla Consultorio adelanta los consejos y los productos de la clínica: sin datos, pero sin salir a la red.
vi.mock('../../services/productoService');
vi.mock('../../services/recomendacionService');
// Con el TenantProvider real salvo en las pruebas que necesitan fijar el estado del tenant (ver `conTenantFalso`).
vi.mock('../../context/TenantProvider', async (importar) => {
  const real = await importar();
  return { ...real, useTenant: vi.fn(real.useTenant) };
});

const CLINICA = { ...CLINICA_BASE, plantilla: undefined, especialidades: [] };

function ConTenant() {
  const { slug } = useParams();
  return (
    <TenantProvider slug={slug}>
      <FichaClinica />
    </TenantProvider>
  );
}

const montar = () =>
  renderConProviders(
    <Routes>
      <Route path="/c/:slug" element={<ConTenant />} />
    </Routes>,
    { ruta: '/c/patitas-felices' },
  );

/** Marcas de cada plantilla (un encabezado o landmark que solo existe en ella). */
const marca = {
  CLASICA: () => screen.getByRole('heading', { level: 2, name: 'Contacto y ubicación' }),
  EDITORIAL: () => screen.getByRole('heading', { level: 2, name: 'Dónde encontrarnos' }),
  MOSAICO: () => screen.getByRole('complementary', { name: 'Resumen y reserva' }),
};

let useTenantReal;
beforeEach(async () => {
  useTenantReal = (await vi.importActual('../../context/TenantProvider')).useTenant;
  vi.mocked(useTenant).mockImplementation(useTenantReal);
  vi.mocked(obtenerClinicaPorSlug).mockReset().mockResolvedValue(CLINICA);
  vi.mocked(listarServiciosPublicos).mockReset().mockResolvedValue(SERVICIOS);
  vi.mocked(listarProductosPublicos).mockResolvedValue({ data: [], meta: { total: 0, pagina: 1, limite: 3, paginas: 1 } });
  vi.mocked(listarRecomendacionesPublicas).mockResolvedValue({ data: [], meta: { total: 0, pagina: 1, limite: 3, paginas: 1 } });
  vi.mocked(listarEtiquetas).mockReset().mockResolvedValue(ETIQUETAS);
});

describe('FichaClinica: elección de plantilla', () => {
  it('carga cada plantilla en diferido: primero un esqueleto accesible y luego la ficha', async () => {
    vi.mocked(obtenerClinicaPorSlug).mockResolvedValue({ ...CLINICA, plantilla: 'MOSAICO', especialidades: ['CIRUGIA'] });
    montar();

    // Mientras llega la clínica y el chunk de la plantilla: región de estado con texto para lectores de pantalla.
    expect(screen.getByRole('status')).toHaveTextContent('Cargando la ficha de la clínica…');
    expect(await screen.findByRole('complementary', { name: 'Resumen y reserva' })).toBeInTheDocument();
    expect(screen.queryByText('Cargando la ficha de la clínica…')).not.toBeInTheDocument();
  });

  it.each(['CLASICA', 'EDITORIAL', 'MOSAICO'])('las tres plantillas renderizan los mismos datos: %s', async (plantilla) => {
    vi.mocked(obtenerClinicaPorSlug).mockResolvedValue({ ...CLINICA_BASE, plantilla });
    montar();

    expect(await screen.findByRole('heading', { level: 1, name: 'Patitas Felices' })).toBeInTheDocument();
    marca[plantilla]();
    for (const otra of Object.keys(marca).filter((p) => p !== plantilla)) expect(() => marca[otra]()).toThrow();

    expect(await screen.findByText('Control anual')).toBeInTheDocument();
    expect(screen.getByText('Teleconsulta')).toBeInTheDocument();
    expect(screen.getByText(/Av\. Primavera 123, Lima/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /\+51 987 654 321/ })).toHaveAttribute('href', 'tel:+51987654321');
    expect(screen.getByRole('link', { name: /reservar cita/i })).toHaveAttribute('href', '/c/patitas-felices/reservar');
    expect(screen.getAllByText('Dermatología').length).toBeGreaterThan(0);
  });

  it.each([[undefined], [null], ['FUTURA'], ['clasica']])('una plantilla desconocida (%s) usa CLASICA', async (plantilla) => {
    vi.mocked(obtenerClinicaPorSlug).mockResolvedValue({ ...CLINICA, plantilla });
    montar();

    expect(await screen.findByRole('heading', { level: 2, name: 'Contacto y ubicación' })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Resumen y reserva' })).not.toBeInTheDocument();
  });
});

describe('FichaClinica (CLASICA, por defecto)', () => {
  it('muestra los datos de la clínica, el teléfono como enlace tel: y el CTA de reserva', async () => {
    montar();

    expect(await screen.findByRole('heading', { level: 1, name: 'Patitas Felices' })).toBeInTheDocument();
    expect(screen.getByText(/Av\. Primavera 123, Lima/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /\+51 987 654 321/ })).toHaveAttribute('href', 'tel:+51987654321');
    expect(screen.getByRole('link', { name: /reservar cita/i })).toHaveAttribute('href', '/c/patitas-felices/reservar');
  });

  it('lista el catálogo con duración y precio (y precio a consultar si no hay)', async () => {
    montar();

    const lista = await screen.findByRole('list');
    const consulta = within(lista).getByRole('heading', { name: 'Control anual' }).closest('li');
    expect(within(consulta).getByText('Revisión completa de salud')).toBeInTheDocument();
    expect(within(consulta).getByText('30 min')).toBeInTheDocument();
    expect(within(consulta).getByText(/60\.00/)).toBeInTheDocument();
    expect(within(consulta).getByText('Consulta general')).toBeInTheDocument(); // etiqueta del servicio

    const tele = within(lista).getByRole('heading', { name: 'Teleconsulta' }).closest('li');
    expect(within(tele).getByText('1 h 30 min')).toBeInTheDocument();
    expect(within(tele).getByText('Precio a consultar')).toBeInTheDocument();
    expect(listarServiciosPublicos).toHaveBeenCalledWith('clinica-1', expect.objectContaining({ signal: expect.anything() }));
  });

  it('catálogo vacío', async () => {
    vi.mocked(listarServiciosPublicos).mockResolvedValue([]);
    montar();

    expect(await screen.findByText('Aún no hay servicios publicados')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /reservar cita/i })).toBeInTheDocument();
  });

  it('error del catálogo con reintento', async () => {
    vi.mocked(listarServiciosPublicos).mockRejectedValueOnce(errorApi(500, 'INTERNAL', 'Servidor caído'));
    const { user } = montar();

    expect(await screen.findByText('Servidor caído')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));

    expect(await screen.findByRole('heading', { name: 'Control anual' })).toBeInTheDocument();
  });
});

describe('FichaClinica: estados de la clínica', () => {
  const conTenantFalso = (estado) => vi.mocked(useTenant).mockReturnValue({ clinica: null, loading: false, error: null, ...estado });
  const montarFalso = () => renderConProviders(<FichaClinica />, { ruta: '/c/patitas-felices' });

  it('cargando: esqueleto accesible', () => {
    conTenantFalso({ loading: true });
    montarFalso();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando la ficha de la clínica…');
  });

  it('404: «Clínica no encontrada» sin reintento', () => {
    conTenantFalso({ error: { status: 404, codigo: 'CLINICA_NO_ENCONTRADA', mensaje: 'No existe' } });
    montarFalso();
    expect(screen.getByRole('alert')).toHaveTextContent('Clínica no encontrada');
    expect(screen.queryByRole('button', { name: /reintentar/i })).not.toBeInTheDocument();
  });

  it('error de red: ofrece reintentar y llama a recargar', async () => {
    const recargar = vi.fn();
    conTenantFalso({ error: { status: null, codigo: 'SIN_RED', mensaje: 'Sin conexión' }, recargar });
    const { user } = montarFalso();
    expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión');
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it('sin clínica ni error no pinta nada', () => {
    conTenantFalso({});
    const { container } = montarFalso();
    expect(container.querySelector('h1')).not.toBeInTheDocument();
  });
});
