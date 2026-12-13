import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarClinicasPublicas } from '../../services/clinicaService';
import { listarProductosGenerales } from '../../services/productoService';
import { listarRecomendacionesGenerales } from '../../services/recomendacionService';
import { consejo } from '../../test/recomendaciones';
import { errorApi } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Destacados from './Destacados';

vi.mock('../../services/clinicaService');
vi.mock('../../services/productoService');
vi.mock('../../services/recomendacionService');

const CLINICA = { id: 'c1', nombre: 'Patitas Felices', slug: 'patitas-felices', direccion: 'Av. Larco 1150, Lima' };
const montar = () => renderConProviders(<Destacados />, { usuario: usuarioDePrueba('SUPER_ADMIN'), ruta: '/superadmin/destacados' });

beforeEach(() => {
  vi.mocked(listarClinicasPublicas).mockReset().mockResolvedValue({ data: [CLINICA, { ...CLINICA, id: 'c2', nombre: 'Wasi', slug: 'wasi' }], meta: { total: 7, pagina: 1, limite: 3, paginas: 3 } });
  vi.mocked(listarRecomendacionesGenerales).mockReset().mockResolvedValue({ data: [{ ...consejo('a', { titulo: 'Paseos diarios' }), clinica: CLINICA }], meta: { total: 4, pagina: 1, limite: 3, paginas: 2 } });
  vi.mocked(listarProductosGenerales).mockReset().mockResolvedValue({ data: [{ id: 'p1', nombre: 'Collar', precio: 25.5, clinica: CLINICA }], meta: { total: 12, pagina: 1, limite: 3, paginas: 4 } });
});

describe('Destacados del inicio (superadmin)', () => {
  it('muestra las cifras reales y lo que aparece hoy en el inicio, con las pestañas de la administración', async () => {
    montar();
    expect(await screen.findByRole('heading', { level: 1, name: 'Destacados del inicio' })).toBeInTheDocument();
    const resumen = await screen.findByRole('group', { name: 'Resumen de lo publicado' });
    await within(resumen).findByText('7');
    expect(within(resumen).getByText('4')).toBeInTheDocument();
    expect(within(resumen).getByText('12')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Veterinarias' })).toHaveAttribute('href', '/superadmin/clinicas');
    expect(screen.getByRole('link', { name: 'Destacados del inicio' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Roles y permisos' })).toHaveAttribute('href', '/superadmin/roles');

    const clinicas = (await screen.findByRole('heading', { name: 'Veterinarias del inicio' })).closest('section');
    expect(await within(clinicas).findByText('Patitas Felices')).toBeInTheDocument();
    expect(within(clinicas).getAllByRole('link', { name: 'Ver ficha' })[0]).toHaveAttribute('href', '/c/patitas-felices');
    expect(await screen.findByText('Paseos diarios')).toBeInTheDocument();
    expect(await screen.findByText('Collar')).toBeInTheDocument();
    expect(screen.getByText('S/ 25.50')).toBeInTheDocument();
  });

  it('pide solo tres de cada cosa, igual que el inicio', async () => {
    montar();
    await screen.findByText('Collar');
    expect(listarClinicasPublicas).toHaveBeenCalledWith({ limite: 3 }, expect.anything());
    expect(listarRecomendacionesGenerales).toHaveBeenCalledWith({ limite: 3 }, expect.anything());
    expect(listarProductosGenerales).toHaveBeenCalledWith({ limite: 3 }, expect.anything());
  });

  it('una lista vacía lo dice y un error de una lista no tumba las otras', async () => {
    vi.mocked(listarRecomendacionesGenerales).mockResolvedValue({ data: [], meta: { total: 0, pagina: 1, limite: 3, paginas: 0 } });
    vi.mocked(listarProductosGenerales).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    montar();
    expect(await screen.findByText('Todavía ninguna clínica publicó consejos.')).toBeInTheDocument();
    expect(await screen.findByText('Patitas Felices')).toBeInTheDocument();
    expect(await screen.findByText('No pudimos cargar esta lista')).toBeInTheDocument();
  });
});
