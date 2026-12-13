import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { guardarDestacadas, listarDestacadasAdmin } from '../../services/bannerService';
import { listarClinicasPopulares, listarClinicasPublicas } from '../../services/clinicaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Destacados, { MAX_DESTACADAS } from './Destacados';

vi.mock('../../services/bannerService');
vi.mock('../../services/clinicaService');

const clinica = (id, nombre) => ({ id, nombre, slug: nombre.toLowerCase().replace(/\s+/g, '-'), direccion: 'Lima' });
const NORTE = clinica('c1', 'Clínica Norte');
const SUR = clinica('c2', 'Clínica Sur');
const OESTE = clinica('c3', 'Clínica Oeste');
const fila = (c, orden, estado = 'ACTIVA') => ({ orden, clinica: { id: c.id, nombre: c.nombre, slug: c.slug }, estado });

const montar = (rol = 'SUPER_ADMIN') => renderConProviders(<Destacados />, { usuario: usuarioDePrueba(rol), ruta: '/superadmin/destacados' });
const orden = () => within(screen.getByRole('list', { name: 'Clínicas destacadas en orden' })).getAllByRole('listitem').map((li) => li.textContent);

beforeEach(() => {
  vi.mocked(listarDestacadasAdmin).mockReset().mockResolvedValue([fila(NORTE, 0), fila(SUR, 1)]);
  vi.mocked(listarClinicasPublicas).mockReset().mockResolvedValue({ data: [NORTE, SUR, OESTE], meta: { total: 3 } });
  vi.mocked(listarClinicasPopulares).mockReset().mockResolvedValue([{ clinica: SUR, promedio: 4.5, total: 2 }]);
  vi.mocked(guardarDestacadas).mockReset().mockImplementation(async (ids) => ids.map((id, i) => fila([NORTE, SUR, OESTE].find((c) => c.id === id), i)));
});

describe('Destacados y popularidad', () => {
  it('muestra la lista manual, las cifras y el ranking de popularidad', async () => {
    montar();
    await screen.findByRole('list', { name: 'Clínicas destacadas en orden' });
    expect(orden()[0]).toContain('Clínica Norte');
    const resumen = screen.getByRole('group', { name: 'Resumen de destacados' });
    await within(resumen).findByText('3');
    const ranking = await screen.findByRole('list', { name: 'Clínicas más populares' });
    expect(within(ranking).getByRole('link', { name: 'Clínica Sur' })).toHaveAttribute('href', '/c/clínica-sur');
    expect(within(ranking).getByText('4.5')).toBeInTheDocument();
    expect(within(ranking).getByText('2 reseñas')).toBeInTheDocument();
  });

  it('reordena, quita y añade, y «Guardar orden» envía los ids en el orden nuevo', async () => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Clínicas destacadas en orden' });
    expect(screen.getByRole('button', { name: 'Guardar orden' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Subir Clínica Norte' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Bajar Clínica Sur' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Bajar Clínica Norte' }));
    expect(orden()[0]).toContain('Clínica Sur');
    await user.click(screen.getByRole('button', { name: 'Subir Clínica Norte' }));
    await user.click(screen.getByRole('button', { name: 'Quitar Clínica Sur' }));
    await user.selectOptions(screen.getByLabelText('Añadir una clínica'), 'c3');
    await user.click(screen.getByRole('button', { name: 'Añadir' }));

    await user.click(screen.getByRole('button', { name: 'Guardar orden' }));
    await waitFor(() => expect(guardarDestacadas).toHaveBeenCalledWith(['c1', 'c3']));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar orden' })).toBeDisabled());
  });

  it('«Descartar cambios» vuelve a lo guardado', async () => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Clínicas destacadas en orden' });
    await user.click(screen.getByRole('button', { name: 'Quitar Clínica Norte' }));
    await user.click(screen.getByRole('button', { name: 'Descartar cambios' }));
    expect(orden()).toHaveLength(2);
    expect(guardarDestacadas).not.toHaveBeenCalled();
  });

  it('sin lista manual explica la selección automática; una suspendida se señala', async () => {
    vi.mocked(listarDestacadasAdmin).mockResolvedValue([]);
    const { unmount } = montar('EDITOR_CONTENIDO');
    expect(await screen.findByText('El inicio usa la selección automática.')).toBeInTheDocument();
    unmount();
    vi.mocked(listarDestacadasAdmin).mockResolvedValue([fila(NORTE, 0, 'SUSPENDIDA')]);
    montar();
    expect(await screen.findByText('Suspendida: no aparece')).toBeInTheDocument();
  });

  it(`no deja añadir más de ${MAX_DESTACADAS}`, async () => {
    const ocho = Array.from({ length: MAX_DESTACADAS }, (_, i) => fila(clinica(`x${i}`, `Clínica ${i}`), i));
    vi.mocked(listarDestacadasAdmin).mockResolvedValue(ocho);
    montar();
    await screen.findByText(`${MAX_DESTACADAS} / ${MAX_DESTACADAS}`);
    expect(screen.getByLabelText('Añadir una clínica')).toBeDisabled();
  });

  it('un error al guardar se muestra; un error al cargar permite reintentar', async () => {
    vi.mocked(guardarDestacadas).mockRejectedValue({ response: { status: 422, data: { message: 'Alguna clínica no está activa', error: { code: 'CLINICA_NO_DISPONIBLE' } } } });
    const { user, unmount } = montar();
    await screen.findByRole('list', { name: 'Clínicas destacadas en orden' });
    await user.click(screen.getByRole('button', { name: 'Quitar Clínica Sur' }));
    await user.click(screen.getByRole('button', { name: 'Guardar orden' }));
    expect(await screen.findByText('Alguna clínica no está activa')).toBeInTheDocument();
    unmount();

    vi.mocked(listarDestacadasAdmin).mockReset().mockRejectedValueOnce(new Error('x')).mockResolvedValue([]);
    const otra = montar();
    await screen.findByText('No pudimos cargar las destacadas');
    await otra.user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByText('El inicio usa la selección automática.')).toBeInTheDocument();
  });

  it('el editor solo ve las pestañas del contenido', async () => {
    montar('EDITOR_CONTENIDO');
    const nav = await screen.findByRole('navigation', { name: 'Secciones de la administración' });
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Destacados y popularidad', 'Banners']);
  });
});
