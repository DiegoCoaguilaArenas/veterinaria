import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  actualizarMascota,
  crearMascota,
  eliminarMascota,
  listarMascotas,
} from '../../services/mascotaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import MisMascotas from './MisMascotas';

vi.mock('../../services/mascotaService');

const MASCOTAS = [
  { id: 'm1', nombre: 'Firulais', especie: 'Perro', raza: 'Labrador', fechaNacimiento: '2020-03-05' },
  { id: 'm2', nombre: 'Michi', especie: 'Gato', raza: null, fechaNacimiento: null },
];

const errorApi = (status, code, message) => ({
  response: { status, data: { success: false, message, error: { code } } },
});

const montar = () => renderConProviders(<MisMascotas />, { usuario: usuarioDePrueba('CLIENTE'), ruta: '/cuenta/mascotas' });

beforeEach(() => {
  vi.mocked(listarMascotas).mockResolvedValue(MASCOTAS);
});

describe('MisMascotas', () => {
  it('lista las mascotas con su raza y fecha de nacimiento (sin desfase de zona horaria)', async () => {
    montar();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando mascotas');
    expect(await screen.findByRole('heading', { name: 'Firulais' })).toBeInTheDocument();
    expect(screen.getByText('Perro · Labrador')).toBeInTheDocument();
    expect(screen.getByText(/Nació el .*5 mar 2020/)).toBeInTheDocument();
    expect(screen.getByText('Gato')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Mis mascotas' })).toBeInTheDocument();
  });

  it('cada mascota tiene un enlace «Historial» a su historial clínico', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Firulais' });

    expect(screen.getByRole('link', { name: 'Historial de Firulais' })).toHaveAttribute('href', '/cuenta/mascotas/m1/historial');
    expect(screen.getByRole('link', { name: 'Historial de Michi' })).toHaveAttribute('href', '/cuenta/mascotas/m2/historial');
    expect(screen.getByRole('link', { name: 'Historial de Firulais' })).toHaveTextContent('Historial');
  });

  it('sin mascotas muestra el estado vacío con la acción de registrar', async () => {
    vi.mocked(listarMascotas).mockResolvedValue([]);
    const { user } = montar();

    expect(await screen.findByText('Aún no registraste mascotas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /nueva mascota/i }));
    expect(screen.getByRole('dialog', { name: 'Nueva mascota' })).toBeInTheDocument();
  });

  it('error de carga con reintento', async () => {
    vi.mocked(listarMascotas).mockRejectedValueOnce(errorApi(500, 'INTERNAL', 'Servidor caído'));
    const { user } = montar();

    expect(await screen.findByText('Servidor caído')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));

    expect(await screen.findByRole('heading', { name: 'Firulais' })).toBeInTheDocument();
  });

  it('crea una mascota en el modal y la agrega a la lista', async () => {
    vi.mocked(crearMascota).mockResolvedValue({ id: 'm3', nombre: 'Rex', especie: 'Perro', raza: null, fechaNacimiento: null });
    const { user } = montar();
    await screen.findByRole('heading', { name: 'Firulais' });

    await user.click(screen.getByRole('button', { name: /nueva mascota/i }));
    const dialogo = screen.getByRole('dialog', { name: 'Nueva mascota' });
    await user.type(within(dialogo).getByLabelText(/^Nombre/), 'Rex');
    await user.type(within(dialogo).getByLabelText(/^Especie/), 'Perro');
    await user.click(within(dialogo).getByRole('button', { name: /registrar mascota/i }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Registrar la mascota' })).getByRole('button', { name: /registrar mascota/i }),
    );

    expect(crearMascota).toHaveBeenCalledWith({ nombre: 'Rex', especie: 'Perro', raza: null, fechaNacimiento: null });
    expect(await screen.findByRole('heading', { name: 'Rex' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('edita con PUT completo y actualiza la tarjeta', async () => {
    vi.mocked(actualizarMascota).mockResolvedValue({ ...MASCOTAS[1], nombre: 'Michi Gato', raza: null });
    const { user } = montar();
    await screen.findByRole('heading', { name: 'Michi' });

    await user.click(screen.getByRole('button', { name: 'Editar Michi' }));
    const dialogo = screen.getByRole('dialog', { name: 'Editar a Michi' });
    const nombre = within(dialogo).getByLabelText(/^Nombre/);
    await user.clear(nombre);
    await user.type(nombre, 'Michi Gato');
    await user.click(within(dialogo).getByRole('button', { name: /guardar cambios/i }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Guardar cambios de la mascota' })).getByRole('button', { name: /guardar cambios/i }),
    );

    expect(actualizarMascota).toHaveBeenCalledWith('m2', {
      nombre: 'Michi Gato',
      especie: 'Gato',
      raza: null,
      fechaNacimiento: null,
    });
    expect(await screen.findByRole('heading', { name: 'Michi Gato' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('elimina tras confirmar', async () => {
    vi.mocked(eliminarMascota).mockResolvedValue(undefined);
    const { user } = montar();
    await screen.findByRole('heading', { name: 'Firulais' });

    await user.click(screen.getByRole('button', { name: 'Eliminar Firulais' }));
    const dialogo = screen.getByRole('dialog', { name: 'Eliminar mascota' });
    expect(dialogo).toHaveTextContent('¿Seguro que quieres eliminar a Firulais?');
    await user.click(within(dialogo).getByRole('button', { name: 'Eliminar' }));

    expect(eliminarMascota).toHaveBeenCalledWith('m1');
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Firulais' })).not.toBeInTheDocument());
    expect(screen.getByText('Firulais se eliminó de tus mascotas')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Michi' })).toBeInTheDocument();
  });

  it('409 MASCOTA_CON_CITAS: avisa con un toast y conserva la mascota', async () => {
    vi.mocked(eliminarMascota).mockRejectedValue(errorApi(409, 'MASCOTA_CON_CITAS', 'La mascota tiene citas'));
    const { user } = montar();
    await screen.findByRole('heading', { name: 'Firulais' });

    await user.click(screen.getByRole('button', { name: 'Eliminar Firulais' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText('Tiene citas registradas; no se puede eliminar')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Firulais' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('cancelar la confirmación no elimina nada', async () => {
    const { user } = montar();
    await screen.findByRole('heading', { name: 'Firulais' });

    await user.click(screen.getByRole('button', { name: 'Eliminar Firulais' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Volver' }));

    expect(eliminarMascota).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
