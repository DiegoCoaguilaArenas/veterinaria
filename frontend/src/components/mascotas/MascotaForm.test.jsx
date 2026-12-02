import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actualizarMascota, crearMascota } from '../../services/mascotaService';
import { renderConProviders } from '../../test/utils';
import MascotaForm from './MascotaForm';

vi.mock('../../services/mascotaService');

const errorApi = (status, code, message, details) => ({
  response: { status, data: { success: false, message, error: { code, details } } },
});

// Acepta la confirmación previa al guardado (el botón de confirmar lleva el mismo texto que el de envío).
async function confirmarGuardado(user, nombre = /registrar mascota/i) {
  const dialogo = await screen.findByRole('dialog');
  await user.click(within(dialogo).getByRole('button', { name: nombre }));
}

beforeEach(() => {
  vi.mocked(crearMascota).mockResolvedValue({ id: 'm1', nombre: 'Firulais', especie: 'Perro', raza: null, fechaNacimiento: null });
});

describe('MascotaForm', () => {
  it('valida los campos obligatorios sin llamar a la API', async () => {
    const { user } = renderConProviders(<MascotaForm onGuardado={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /registrar mascota/i }));

    expect(screen.getByText('Escribe el nombre de tu mascota.')).toBeInTheDocument();
    expect(screen.getByText('Indica la especie (perro, gato...).')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nombre/)).toHaveAttribute('aria-invalid', 'true');
    expect(crearMascota).not.toHaveBeenCalled();
  });

  it('crea la mascota enviando raza y fecha vacías como null', async () => {
    const onGuardado = vi.fn();
    const { user } = renderConProviders(<MascotaForm onGuardado={onGuardado} />);

    await user.type(screen.getByLabelText(/^Nombre/), '  Firulais ');
    await user.type(screen.getByLabelText(/^Especie/), 'Perro');
    await user.click(screen.getByRole('button', { name: /registrar mascota/i }));
    await confirmarGuardado(user);

    expect(crearMascota).toHaveBeenCalledWith({ nombre: 'Firulais', especie: 'Perro', raza: null, fechaNacimiento: null });
    await screen.findByText('Mascota registrada');
    expect(onGuardado).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' }));
  });

  it('edita con PUT completo: los cuatro campos, con null en los vacíos', async () => {
    vi.mocked(actualizarMascota).mockResolvedValue({ id: 'm9' });
    const mascota = { id: 'm9', nombre: 'Luna', especie: 'Gato', raza: 'Siamés', fechaNacimiento: '2020-03-05' };
    const { user } = renderConProviders(<MascotaForm mascota={mascota} onGuardado={vi.fn()} />);

    expect(screen.getByLabelText(/^Nombre/)).toHaveValue('Luna');
    expect(screen.getByLabelText(/^Fecha de nacimiento/)).toHaveValue('2020-03-05');

    await user.clear(screen.getByLabelText(/^Raza/));
    await user.clear(screen.getByLabelText(/^Fecha de nacimiento/));
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }));
    await confirmarGuardado(user, /guardar cambios/i);

    expect(actualizarMascota).toHaveBeenCalledWith('m9', {
      nombre: 'Luna',
      especie: 'Gato',
      raza: null,
      fechaNacimiento: null,
    });
    expect(crearMascota).not.toHaveBeenCalled();
  });

  it('un 400 del servidor se muestra bajo el input con aria-invalid', async () => {
    vi.mocked(crearMascota).mockRejectedValue(
      errorApi(400, 'VALIDATION_ERROR', 'Datos inválidos', [
        { campo: 'fechaNacimiento', mensaje: 'La fecha de nacimiento no puede ser futura' },
        { campo: '(raíz)', mensaje: 'Campo desconocido' },
      ]),
    );
    const { user } = renderConProviders(<MascotaForm onGuardado={vi.fn()} />);

    await user.type(screen.getByLabelText(/^Nombre/), 'Firulais');
    await user.type(screen.getByLabelText(/^Especie/), 'Perro');
    await user.click(screen.getByRole('button', { name: /registrar mascota/i }));
    await confirmarGuardado(user);

    const fecha = await screen.findByLabelText(/^Fecha de nacimiento/);
    expect(fecha).toHaveAttribute('aria-invalid', 'true');
    expect(fecha).toHaveAccessibleDescription('La fecha de nacimiento no puede ser futura');
    // Lo que no corresponde a ningún input va a la alerta del formulario.
    expect(screen.getByText('Campo desconocido')).toBeInTheDocument();
  });

  it('un error no relacionado con campos se muestra como alerta y el formulario sigue abierto', async () => {
    vi.mocked(crearMascota).mockRejectedValue(errorApi(500, 'INTERNAL', 'Error interno del servidor'));
    const onGuardado = vi.fn();
    const { user } = renderConProviders(<MascotaForm onGuardado={onGuardado} />);

    await user.type(screen.getByLabelText(/^Nombre/), 'Firulais');
    await user.type(screen.getByLabelText(/^Especie/), 'Perro');
    await user.click(screen.getByRole('button', { name: /registrar mascota/i }));
    await confirmarGuardado(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno del servidor');
    expect(onGuardado).not.toHaveBeenCalled();
  });

  it('rechaza una fecha de nacimiento futura antes de enviar', async () => {
    const { user } = renderConProviders(<MascotaForm onGuardado={vi.fn()} />);
    await user.type(screen.getByLabelText(/^Nombre/), 'Firulais');
    await user.type(screen.getByLabelText(/^Especie/), 'Perro');
    await user.type(screen.getByLabelText(/^Fecha de nacimiento/), '2999-01-01');
    await user.click(screen.getByRole('button', { name: /registrar mascota/i }));

    expect(screen.getByText('La fecha de nacimiento no puede ser futura.')).toBeInTheDocument();
    expect(crearMascota).not.toHaveBeenCalled();
  });
  describe('confirmación previa al guardado', () => {
    async function rellenar(user) {
      await user.type(screen.getByLabelText(/^Nombre/), 'Firulais');
      await user.type(screen.getByLabelText(/^Especie/), 'Perro');
      await user.type(screen.getByLabelText(/^Raza/), 'Mestizo');
      await user.type(screen.getByLabelText(/^Fecha de nacimiento/), '2020-03-05');
    }

    it('al crear abre un diálogo accesible con el resumen y sin llamar aún a la API', async () => {
      const { user } = renderConProviders(<MascotaForm onGuardado={vi.fn()} />);
      await rellenar(user);
      await user.click(screen.getByRole('button', { name: /registrar mascota/i }));

      const dialogo = await screen.findByRole('dialog', { name: 'Registrar la mascota' });
      expect(dialogo).toHaveAttribute('aria-modal', 'true');
      const d = within(dialogo);
      expect(d.getByText('Firulais')).toBeInTheDocument();
      expect(d.getByText('Perro')).toBeInTheDocument();
      expect(d.getByText('Mestizo')).toBeInTheDocument();
      expect(d.getByText('05/03/2020')).toBeInTheDocument();
      expect(d.getByText(/podrá ver estos datos/)).toBeInTheDocument();
      expect(d.getByRole('button', { name: 'Volver' })).toHaveFocus();
      expect(crearMascota).not.toHaveBeenCalled();
    });

    it('con raza y fecha vacías el resumen dice «No indicada»', async () => {
      const { user } = renderConProviders(<MascotaForm onGuardado={vi.fn()} />);
      await user.type(screen.getByLabelText(/^Nombre/), 'Firulais');
      await user.type(screen.getByLabelText(/^Especie/), 'Perro');
      await user.click(screen.getByRole('button', { name: /registrar mascota/i }));

      expect(within(await screen.findByRole('dialog')).getAllByText('No indicada')).toHaveLength(2);
    });

    it('«Volver» no llama a la API, conserva lo escrito y devuelve el foco al botón de envío', async () => {
      const { user } = renderConProviders(<MascotaForm onGuardado={vi.fn()} />);
      await rellenar(user);
      await user.click(screen.getByRole('button', { name: /registrar mascota/i }));
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Volver' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(crearMascota).not.toHaveBeenCalled();
      expect(screen.getByLabelText(/^Nombre/)).toHaveValue('Firulais');
      expect(screen.getByLabelText(/^Especie/)).toHaveValue('Perro');
      expect(screen.getByLabelText(/^Raza/)).toHaveValue('Mestizo');
      expect(screen.getByLabelText(/^Fecha de nacimiento/)).toHaveValue('2020-03-05');
      expect(screen.getByRole('button', { name: /registrar mascota/i })).toHaveFocus();
    });

    it('al editar el diálogo habla de guardar cambios y confirmar llama a PUT con el payload', async () => {
      vi.mocked(actualizarMascota).mockResolvedValue({ id: 'm9' });
      const mascota = { id: 'm9', nombre: 'Luna', especie: 'Gato', raza: 'Siamés', fechaNacimiento: '2020-03-05' };
      const { user } = renderConProviders(<MascotaForm mascota={mascota} onGuardado={vi.fn()} />);
      await user.clear(screen.getByLabelText(/^Nombre/));
      await user.type(screen.getByLabelText(/^Nombre/), 'Lunita');
      await user.click(screen.getByRole('button', { name: /guardar cambios/i }));

      const dialogo = await screen.findByRole('dialog', { name: 'Guardar cambios de la mascota' });
      expect(within(dialogo).getByText('Lunita')).toBeInTheDocument();
      expect(actualizarMascota).not.toHaveBeenCalled();
      await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));

      expect(actualizarMascota).toHaveBeenCalledWith('m9', {
        nombre: 'Lunita',
        especie: 'Gato',
        raza: 'Siamés',
        fechaNacimiento: '2020-03-05',
      });
    });

    it('los errores de validación no abren el diálogo', async () => {
      const { user } = renderConProviders(<MascotaForm onGuardado={vi.fn()} />);
      await user.click(screen.getByRole('button', { name: /registrar mascota/i }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('un doble clic en «Registrar mascota» del diálogo guarda una sola vez', async () => {
      const { user } = renderConProviders(<MascotaForm onGuardado={vi.fn()} />);
      await rellenar(user);
      await user.click(screen.getByRole('button', { name: /registrar mascota/i }));
      await user.dblClick(within(await screen.findByRole('dialog')).getByRole('button', { name: /registrar mascota/i }));
      await screen.findByText('Mascota registrada');
      expect(crearMascota).toHaveBeenCalledTimes(1);
    });
  });
});
