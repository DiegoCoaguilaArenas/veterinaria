import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarCitas } from '../../services/citaService';
import { actualizarResena, crearResena, eliminarResena, listarMisResenas } from '../../services/resenaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import MisCitas from './MisCitas';

vi.mock('../../services/citaService');
vi.mock('../../services/resenaService');

const CITA = {
  id: 'ct1',
  fechaHora: '2026-10-01T15:00:00.000Z',
  modalidad: 'PRESENCIAL',
  estado: 'COMPLETADA',
  servicio: { nombre: 'Consulta general', nombreIcono: 'Stethoscope' },
  mascota: { nombre: 'Firulais' },
  clinica: { id: 'c1', nombre: 'Patitas Felices', slug: 'patitas-felices' },
};
const RESENA = { id: 'r1', citaId: 'ct1', calificacion: 4, comentario: 'Bien', clinica: CITA.clinica };

async function irAlHistorial() {
  const utilidades = renderConProviders(<MisCitas />, { usuario: usuarioDePrueba('CLIENTE'), ruta: '/cuenta/citas' });
  await utilidades.user.click(screen.getByRole('tab', { name: 'Historial' }));
  await screen.findByRole('heading', { level: 3, name: 'Consulta general' });
  return utilidades;
}

beforeEach(() => {
  vi.mocked(listarCitas).mockReset().mockResolvedValue([CITA]);
  vi.mocked(listarMisResenas).mockReset().mockResolvedValue([]);
  vi.mocked(crearResena).mockReset().mockResolvedValue(RESENA);
  vi.mocked(actualizarResena).mockReset().mockResolvedValue(RESENA);
  vi.mocked(eliminarResena).mockReset().mockResolvedValue(undefined);
});

describe('Mis citas: reseñas', () => {
  it('en una cita completada sin reseña ofrece «Calificar»: exige estrellas y publica', async () => {
    const { user } = await irAlHistorial();
    await user.click(await screen.findByRole('button', { name: 'Calificar la cita de Firulais' }));
    const dialogo = screen.getByRole('dialog', { name: 'Califica a Patitas Felices' });
    await user.click(within(dialogo).getByRole('button', { name: 'Publicar reseña' }));
    expect(within(dialogo).getByText('Elige de 1 a 5 estrellas.')).toBeInTheDocument();
    expect(crearResena).not.toHaveBeenCalled();

    await user.click(within(dialogo).getByRole('radio', { name: '5 estrellas' }));
    await user.type(within(dialogo).getByLabelText('Comentario'), '  Muy atentos  ');
    await user.click(within(dialogo).getByRole('button', { name: 'Publicar reseña' }));
    await waitFor(() => expect(crearResena).toHaveBeenCalledWith({ citaId: 'ct1', calificacion: 5, comentario: 'Muy atentos' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(listarMisResenas).toHaveBeenCalledTimes(2);
  });

  it('con reseña muestra la calificación y permite editarla o borrarla', async () => {
    vi.mocked(listarMisResenas).mockResolvedValue([RESENA]);
    const { user } = await irAlHistorial();
    expect(await screen.findByRole('img', { name: '4 de 5 estrellas' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Editar tu reseña de Consulta general' }));
    let dialogo = screen.getByRole('dialog', { name: 'Editar tu reseña' });
    expect(within(dialogo).getByRole('radio', { name: '4 estrellas' })).toBeChecked();
    await user.clear(within(dialogo).getByLabelText('Comentario'));
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(actualizarResena).toHaveBeenCalledWith('r1', { calificacion: 4, comentario: null }));

    await user.click(await screen.findByRole('button', { name: 'Editar tu reseña de Consulta general' }));
    dialogo = screen.getByRole('dialog', { name: 'Editar tu reseña' });
    await user.click(within(dialogo).getByRole('button', { name: 'Borrar reseña' }));
    await waitFor(() => expect(eliminarResena).toHaveBeenCalledWith('r1'));
  });

  it('muestra el error del servidor y permite cancelar', async () => {
    vi.mocked(crearResena).mockRejectedValue({ response: { status: 409, data: { message: 'Ya calificaste esta cita', error: { code: 'RESENA_DUPLICADA' } } } });
    const { user } = await irAlHistorial();
    await user.click(await screen.findByRole('button', { name: 'Calificar la cita de Firulais' }));
    const dialogo = screen.getByRole('dialog');
    await user.click(within(dialogo).getByRole('radio', { name: '1 estrella' }));
    await user.click(within(dialogo).getByRole('button', { name: 'Publicar reseña' }));
    expect(await within(dialogo).findByText('Ya calificaste esta cita')).toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('si las reseñas no cargan no ofrece calificar; en «Próximas» ni se piden', async () => {
    vi.mocked(listarMisResenas).mockRejectedValue(new Error('x'));
    const { user } = renderConProviders(<MisCitas />, { usuario: usuarioDePrueba('CLIENTE'), ruta: '/cuenta/citas' });
    await screen.findByRole('tab', { name: 'Historial' });
    expect(listarMisResenas).not.toHaveBeenCalled();
    await user.click(screen.getByRole('tab', { name: 'Historial' }));
    await screen.findByRole('heading', { level: 3, name: 'Consulta general' });
    await waitFor(() => expect(listarMisResenas).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /Calificar/ })).not.toBeInTheDocument();
  });
});
