import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cambiarPassword } from '../../services/authService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import CambiarPasswordForm from './CambiarPasswordForm';

vi.mock('../../services/authService');

const errorApi = (status, code, message, details) => ({
  response: { status, data: { success: false, message, error: { code, details } } },
});

const campo = (etiqueta) => screen.getByLabelText(etiqueta);
const actual = () => campo(/^Contraseña actual/);
const nueva = () => campo(/^Nueva contraseña/);
const confirmacion = () => campo(/^Repite la nueva contraseña/);

function montar(props = {}) {
  const onCambiada = vi.fn();
  const resultado = renderConProviders(<CambiarPasswordForm onCambiada={onCambiada} {...props} />, {
    usuario: usuarioDePrueba('VETERINARIO'),
  });
  return { ...resultado, onCambiada };
}

async function rellenar(user, a = 'Demo1234', n = 'Nueva1234', c = n) {
  if (a) await user.type(actual(), a);
  if (n) await user.type(nueva(), n);
  if (c) await user.type(confirmacion(), c);
}

const TITULO = 'Cambiar tu contraseña';

// Acepta la confirmación previa al cambio.
async function confirmarCambio(user) {
  const dialogo = await screen.findByRole('dialog', { name: TITULO });
  await user.click(within(dialogo).getByRole('button', { name: 'Cambiar contraseña' }));
}

beforeEach(() => {
  vi.mocked(cambiarPassword).mockResolvedValue(usuarioDePrueba('VETERINARIO'));
});

describe('CambiarPasswordForm', () => {
  it('los tres campos son contraseñas con autocompletado correcto y parten ocultos', () => {
    montar();
    for (const el of [actual(), nueva(), confirmacion()]) expect(el).toHaveAttribute('type', 'password');
    expect(actual()).toHaveAttribute('autocomplete', 'current-password');
    expect(nueva()).toHaveAttribute('autocomplete', 'new-password');
    expect(confirmacion()).toHaveAttribute('autocomplete', 'new-password');
  });

  it('la casilla «Mostrar contraseñas» alterna los tres campos', async () => {
    const { user } = montar();
    await user.click(screen.getByRole('checkbox', { name: 'Mostrar contraseñas' }));
    for (const el of [actual(), nueva(), confirmacion()]) expect(el).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('checkbox', { name: 'Mostrar contraseñas' }));
    for (const el of [actual(), nueva(), confirmacion()]) expect(el).toHaveAttribute('type', 'password');
  });

  it('con el formulario vacío valida, enfoca el primer error y no llama a la API', async () => {
    const { user } = montar();
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

    expect(screen.getByText('Escribe tu contraseña actual.')).toBeInTheDocument();
    expect(screen.getByText('La nueva contraseña debe tener entre 8 y 72 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('Repite la nueva contraseña.')).toBeInTheDocument();
    expect(actual()).toHaveAttribute('aria-invalid', 'true');
    expect(actual()).toHaveFocus();
    expect(cambiarPassword).not.toHaveBeenCalled();
  });

  it('rechaza una nueva de menos de 8 caracteres', async () => {
    const { user } = montar();
    await rellenar(user, 'Demo1234', '1234567');
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    expect(screen.getByText('La nueva contraseña debe tener entre 8 y 72 caracteres.')).toBeInTheDocument();
    expect(cambiarPassword).not.toHaveBeenCalled();
  });

  it('rechaza una nueva igual a la actual', async () => {
    const { user } = montar();
    await rellenar(user, 'Demo1234', 'Demo1234');
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    expect(screen.getByText('La nueva contraseña debe ser distinta de la actual.')).toBeInTheDocument();
    expect(cambiarPassword).not.toHaveBeenCalled();
  });

  it('la confirmación debe coincidir con la nueva (solo se valida en el cliente)', async () => {
    const { user } = montar();
    await rellenar(user, 'Demo1234', 'Nueva1234', 'Nueva12345');
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

    expect(screen.getByText('La confirmación no coincide con la nueva contraseña.')).toBeInTheDocument();
    expect(confirmacion()).toHaveFocus();
    expect(cambiarPassword).not.toHaveBeenCalled();
  });

  it('al éxito envía solo actual y nueva, avisa con un toast, vacía el formulario y avisa al padre', async () => {
    const { user, onCambiada } = montar();
    await rellenar(user);
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    await confirmarCambio(user);

    expect(cambiarPassword).toHaveBeenCalledWith({ passwordActual: 'Demo1234', passwordNueva: 'Nueva1234' });
    expect(await screen.findByText('Contraseña actualizada')).toBeInTheDocument();
    expect(actual()).toHaveValue('');
    expect(nueva()).toHaveValue('');
    expect(confirmacion()).toHaveValue('');
    expect(actual()).toHaveFocus();
    expect(onCambiada).toHaveBeenCalledTimes(1);
  });

  it('400 con passwordActual: el error sale bajo ese campo, lo enfoca y conserva lo escrito', async () => {
    vi.mocked(cambiarPassword).mockRejectedValue(
      errorApi(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
        { campo: 'passwordActual', mensaje: 'La contraseña actual no es correcta' },
      ]),
    );
    const { user, onCambiada } = montar();
    await rellenar(user, 'Equivocada1');
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    await confirmarCambio(user);

    expect(await screen.findByText('La contraseña actual no es correcta')).toBeInTheDocument();
    expect(actual()).toHaveAttribute('aria-invalid', 'true');
    expect(actual()).toHaveFocus();
    expect(actual()).toHaveValue('Equivocada1');
    expect(nueva()).toHaveValue('Nueva1234');
    expect(onCambiada).not.toHaveBeenCalled();
  });

  it('400 con passwordNueva: el error sale bajo el campo de la nueva contraseña', async () => {
    vi.mocked(cambiarPassword).mockRejectedValue(
      errorApi(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
        { campo: 'passwordNueva', mensaje: 'La nueva contraseña debe ser distinta de la actual' },
      ]),
    );
    const { user } = montar();
    await rellenar(user);
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    await confirmarCambio(user);

    expect(await screen.findByText('La nueva contraseña debe ser distinta de la actual')).toBeInTheDocument();
    expect(nueva()).toHaveAttribute('aria-invalid', 'true');
    expect(nueva()).toHaveFocus();
  });

  it('un error sin campo (p. ej. 500) va a la alerta del formulario y se limpia al seguir escribiendo', async () => {
    vi.mocked(cambiarPassword).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Ocurrió un error interno del servidor'));
    const { user } = montar();
    await rellenar(user);
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    await confirmarCambio(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Ocurrió un error interno del servidor');
    await user.type(actual(), 'x');
    expect(screen.queryByText('Ocurrió un error interno del servidor')).not.toBeInTheDocument();
  });

  it('un VALIDATION_ERROR con un campo desconocido va a la alerta del formulario', async () => {
    vi.mocked(cambiarPassword).mockRejectedValue(
      errorApi(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [{ campo: '(raíz)', mensaje: 'Cuerpo no válido' }]),
    );
    const { user } = montar();
    await rellenar(user);
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    await confirmarCambio(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Cuerpo no válido');
  });

  it('escribir en un campo limpia su error local', async () => {
    const { user } = montar();
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    expect(screen.getByText('Escribe tu contraseña actual.')).toBeInTheDocument();
    await user.type(actual(), 'a');
    expect(screen.queryByText('Escribe tu contraseña actual.')).not.toBeInTheDocument();
  });
  describe('confirmación previa al cambio', () => {
    it('al enviar abre un diálogo accesible con texto neutro y ninguna contraseña en el DOM', async () => {
      const { user } = montar();
      await rellenar(user, 'Vieja98765', 'Nueva43210');
      await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

      const dialogo = await screen.findByRole('dialog', { name: TITULO });
      expect(dialogo).toHaveAttribute('aria-modal', 'true');
      expect(dialogo).toHaveAccessibleDescription(/reemplazar la contraseña/);
      expect(within(dialogo).getByText('Se cambiará tu contraseña')).toBeInTheDocument();
      expect(within(dialogo).getByRole('button', { name: 'Volver' })).toHaveFocus();
      expect(dialogo).not.toHaveTextContent('Vieja98765');
      expect(dialogo).not.toHaveTextContent('Nueva43210');
      expect(cambiarPassword).not.toHaveBeenCalled();
    });

    it('con «Mostrar contraseñas» activado el diálogo tampoco muestra las contraseñas', async () => {
      const { user } = montar();
      await user.click(screen.getByRole('checkbox', { name: 'Mostrar contraseñas' }));
      await rellenar(user, 'Vieja98765', 'Nueva43210');
      await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

      const dialogo = await screen.findByRole('dialog', { name: TITULO });
      expect(dialogo).not.toHaveTextContent('Vieja98765');
      expect(dialogo).not.toHaveTextContent('Nueva43210');
    });

    it('«Volver» no llama a la API, conserva lo escrito y devuelve el foco al botón de envío', async () => {
      const { user, onCambiada } = montar();
      await rellenar(user);
      await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
      await user.click(within(await screen.findByRole('dialog', { name: TITULO })).getByRole('button', { name: 'Volver' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(cambiarPassword).not.toHaveBeenCalled();
      expect(onCambiada).not.toHaveBeenCalled();
      expect(actual()).toHaveValue('Demo1234');
      expect(nueva()).toHaveValue('Nueva1234');
      expect(confirmacion()).toHaveValue('Nueva1234');
      expect(screen.getByRole('button', { name: 'Cambiar contraseña' })).toHaveFocus();
    });

    it('Escape cancela sin llamar a la API', async () => {
      const { user } = montar();
      await rellenar(user);
      await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
      await screen.findByRole('dialog', { name: TITULO });
      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(cambiarPassword).not.toHaveBeenCalled();
    });

    it('los errores de validación no abren el diálogo', async () => {
      const { user } = montar();
      await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('un doble clic en «Cambiar contraseña» del diálogo llama al servicio una sola vez', async () => {
      const { user, onCambiada } = montar();
      await rellenar(user);
      await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
      await user.dblClick(
        within(await screen.findByRole('dialog', { name: TITULO })).getByRole('button', { name: 'Cambiar contraseña' }),
      );
      await screen.findByText('Contraseña actualizada');
      expect(cambiarPassword).toHaveBeenCalledTimes(1);
      expect(onCambiada).toHaveBeenCalledTimes(1);
    });
  });
});
