import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { guardarFichaInformativa, listarClinicas, obtenerFichaInformativaAdmin } from '../../services/clinicaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import FichaInformativa from './FichaInformativa';

vi.mock('../../services/clinicaService');

const VACIA = { descripcion: null, sitioWeb: null, facebook: null, instagram: null, horarioTexto: null };
const montar = () => renderConProviders(<FichaInformativa />, { usuario: usuarioDePrueba('SUPER_ADMIN'), ruta: '/superadmin/ficha' });

beforeEach(() => {
  vi.mocked(listarClinicas).mockReset().mockResolvedValue({ data: [{ id: 'c1', nombre: 'Patitas', estado: 'ACTIVA' }, { id: 'c2', nombre: 'Wasi', estado: 'SUSPENDIDA' }], meta: { total: 2 } });
  vi.mocked(obtenerFichaInformativaAdmin).mockReset().mockImplementation(async (id) => (id === 'c1' ? { ...VACIA, descripcion: 'De Patitas' } : VACIA));
  vi.mocked(guardarFichaInformativa).mockReset().mockImplementation(async (_id, v) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x || null])));
});

describe('Ficha informativa', () => {
  it('carga la primera clínica y cambia de ficha al elegir otra (también suspendida)', async () => {
    const { user } = montar();
    expect(await screen.findByLabelText('Descripción')).toHaveValue('De Patitas');
    expect(screen.getByRole('option', { name: 'Wasi (suspendida)' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Clínica'), 'c2');
    await waitFor(() => expect(screen.getByLabelText('Descripción')).toHaveValue(''));
    expect(obtenerFichaInformativaAdmin).toHaveBeenCalledWith('c2', expect.anything());
  });

  it('guarda la ficha completa de la clínica elegida', async () => {
    const { user } = montar();
    const descripcion = await screen.findByLabelText('Descripción');
    expect(screen.getByRole('button', { name: 'Guardar ficha' })).toBeDisabled();
    await user.clear(descripcion);
    await user.type(descripcion, 'Nueva descripción');
    await user.type(screen.getByLabelText('Sitio web'), 'https://patitas.example.pe');
    await user.click(screen.getByRole('button', { name: 'Guardar ficha' }));
    await waitFor(() =>
      expect(guardarFichaInformativa).toHaveBeenCalledWith('c1', { descripcion: 'Nueva descripción', sitioWeb: 'https://patitas.example.pe', facebook: '', instagram: '', horarioTexto: '' }),
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar ficha' })).toBeDisabled());
  });

  it('«Descartar cambios» recupera lo guardado y los errores del servidor salen bajo su campo', async () => {
    vi.mocked(guardarFichaInformativa).mockRejectedValue({
      response: { status: 400, data: { message: 'x', error: { code: 'VALIDATION_ERROR', details: [{ campo: 'facebook', mensaje: 'La URL debe empezar por http://' }] } } },
    });
    const { user } = montar();
    const form = await screen.findByRole('form', { name: 'Ficha informativa de Patitas' });
    await user.type(within(form).getByLabelText('Facebook'), 'ftp://x');
    await user.click(within(form).getByRole('button', { name: 'Guardar ficha' }));
    expect(await within(form).findByText('La URL debe empezar por http://')).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Descartar cambios' }));
    expect(within(form).getByLabelText('Facebook')).toHaveValue('');
  });

  it('un error general se muestra arriba del formulario', async () => {
    vi.mocked(guardarFichaInformativa).mockRejectedValue({ response: { status: 500, data: { message: 'Se cayó', error: { code: 'ERROR_INTERNO' } } } });
    const { user } = montar();
    await user.type(await screen.findByLabelText('Horario general'), 'Lunes');
    await user.click(screen.getByRole('button', { name: 'Guardar ficha' }));
    expect(await screen.findByText('Se cayó')).toBeInTheDocument();
  });

  it('sin clínicas lo explica; un error de carga permite reintentar', async () => {
    vi.mocked(listarClinicas).mockReset().mockRejectedValueOnce(new Error('x')).mockResolvedValue({ data: [], meta: { total: 0 } });
    const { user } = montar();
    await screen.findByText('No pudimos cargar las clínicas');
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByText(/Todavía no hay clínicas/)).toBeInTheDocument();
  });

  it('un error al cargar la ficha se muestra', async () => {
    vi.mocked(obtenerFichaInformativaAdmin).mockRejectedValue(new Error('x'));
    montar();
    expect(await screen.findByText('No pudimos cargar la ficha')).toBeInTheDocument();
  });
});
