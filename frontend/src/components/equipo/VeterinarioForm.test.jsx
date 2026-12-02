import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actualizarVeterinario, crearVeterinario } from '../../services/veterinarioService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import VeterinarioForm from './VeterinarioForm';

vi.mock('../../services/veterinarioService');

const errorApi = (status, code, message, details) => ({
  response: { status, data: { success: false, message, error: { code, details } } },
});

const VET = {
  id: 'v1',
  nombre: 'Ana Vet',
  email: 'ana@vet.test',
  telefono: '999111222',
  rol: 'VETERINARIO',
  activo: true,
};

function montar(props = {}) {
  const onGuardado = vi.fn();
  const onCerrar = vi.fn();
  const resultado = renderConProviders(
    <VeterinarioForm abierto onCerrar={onCerrar} onGuardado={onGuardado} {...props} />,
    { usuario: usuarioDePrueba('ADMIN_CLINICA') },
  );
  return { ...resultado, onGuardado, onCerrar };
}

const campo = (etiqueta) => screen.getByLabelText(etiqueta);

const TITULO_CREAR = 'Crear la cuenta del veterinario';
const TITULO_EDITAR = 'Guardar cambios del veterinario';

// Acepta la confirmación previa al guardado.
async function confirmarGuardado(user, edicion = false) {
  const dialogo = await screen.findByRole('dialog', { name: edicion ? TITULO_EDITAR : TITULO_CREAR });
  await user.click(within(dialogo).getByRole('button', { name: edicion ? 'Guardar cambios' : 'Crear veterinario' }));
}

beforeEach(() => {
  vi.mocked(crearVeterinario).mockResolvedValue({ ...VET, id: 'nuevo' });
  vi.mocked(actualizarVeterinario).mockResolvedValue(VET);
});

describe('VeterinarioForm', () => {
  it('no pinta nada si está cerrado', () => {
    renderConProviders(<VeterinarioForm abierto={false} onCerrar={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('al crear valida los campos obligatorios sin llamar a la API y enfoca el primero con error', async () => {
    const { user } = montar();
    expect(screen.getByRole('dialog', { name: 'Nuevo veterinario' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Registrar veterinario' }));

    expect(screen.getByText('El nombre debe tener al menos 2 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('Escribe el correo electrónico.')).toBeInTheDocument();
    expect(screen.getByText('La contraseña debe tener entre 8 y 72 caracteres.')).toBeInTheDocument();
    expect(campo(/^Nombre/)).toHaveAttribute('aria-invalid', 'true');
    expect(campo(/^Nombre/)).toHaveFocus();
    expect(crearVeterinario).not.toHaveBeenCalled();
  });

  it('valida el formato del correo, el teléfono y la longitud de la contraseña', async () => {
    const { user } = montar();
    await user.type(campo(/^Nombre/), 'Ana');
    await user.type(campo(/^Correo/), 'no-es-correo');
    await user.type(campo(/^Teléfono/), '123');
    await user.type(campo(/^Contraseña/), '1234567');
    await user.click(screen.getByRole('button', { name: 'Registrar veterinario' }));

    expect(screen.getByText('El correo electrónico no es válido.')).toBeInTheDocument();
    expect(screen.getByText('El teléfono debe tener entre 6 y 30 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('La contraseña debe tener entre 8 y 72 caracteres.')).toBeInTheDocument();
    expect(crearVeterinario).not.toHaveBeenCalled();
  });

  it('crea el veterinario con la contraseña y sin teléfono si está vacío', async () => {
    const { user, onGuardado } = montar();
    await user.type(campo(/^Nombre/), '  Ana Vet ');
    await user.type(campo(/^Correo/), ' ana@vet.test ');
    await user.type(campo(/^Contraseña/), 'Demo1234');
    await user.click(screen.getByRole('button', { name: 'Registrar veterinario' }));
    await confirmarGuardado(user);

    expect(crearVeterinario).toHaveBeenCalledWith({ nombre: 'Ana Vet', email: 'ana@vet.test', password: 'Demo1234' });
    await screen.findByText('Veterinario registrado.');
    expect(onGuardado).toHaveBeenCalledWith(expect.objectContaining({ id: 'nuevo' }));
  });

  it('al crear envía el teléfono cuando se escribe', async () => {
    const { user } = montar();
    await user.type(campo(/^Nombre/), 'Ana Vet');
    await user.type(campo(/^Correo/), 'ana@vet.test');
    await user.type(campo(/^Teléfono/), '999111222');
    await user.type(campo(/^Contraseña/), 'Demo1234');
    await user.click(screen.getByRole('button', { name: 'Registrar veterinario' }));
    await confirmarGuardado(user);

    expect(crearVeterinario).toHaveBeenCalledWith({
      nombre: 'Ana Vet',
      email: 'ana@vet.test',
      telefono: '999111222',
      password: 'Demo1234',
    });
  });

  it('la casilla «Mostrar contraseña» alterna el tipo del campo', async () => {
    const { user } = montar();
    const password = campo(/^Contraseña/);
    expect(password).toHaveAttribute('type', 'password');

    await user.click(screen.getByLabelText('Mostrar contraseña'));
    expect(password).toHaveAttribute('type', 'text');

    await user.click(screen.getByLabelText('Mostrar contraseña'));
    expect(password).toHaveAttribute('type', 'password');
  });

  it('al editar precarga los datos, la contraseña es opcional y no se envía si está vacía', async () => {
    const { user, onGuardado } = montar({ veterinario: VET });
    expect(screen.getByRole('dialog', { name: 'Editar veterinario' })).toBeInTheDocument();
    expect(campo(/^Nombre/)).toHaveValue('Ana Vet');
    expect(campo(/^Correo/)).toHaveValue('ana@vet.test');
    expect(campo(/^Teléfono/)).toHaveValue('999111222');
    expect(campo(/^Nueva contraseña/)).toHaveValue('');
    expect(campo(/^Nueva contraseña/)).toHaveAccessibleDescription('Déjalo vacío para no cambiarla.');

    await user.clear(campo(/^Nombre/));
    await user.type(campo(/^Nombre/), 'Ana María');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await confirmarGuardado(user, true);

    expect(actualizarVeterinario).toHaveBeenCalledWith('v1', {
      nombre: 'Ana María',
      email: 'ana@vet.test',
      telefono: '999111222',
    });
    expect(vi.mocked(actualizarVeterinario).mock.calls[0][1]).not.toHaveProperty('password');
    expect(crearVeterinario).not.toHaveBeenCalled();
    await screen.findByText('Veterinario actualizado.');
    expect(onGuardado).toHaveBeenCalled();
  });

  it('al editar envía telefono null si se vacía y la nueva contraseña si se escribe', async () => {
    const { user } = montar({ veterinario: VET });
    await user.clear(campo(/^Teléfono/));
    await user.type(campo(/^Nueva contraseña/), 'Otra12345');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await confirmarGuardado(user, true);

    expect(actualizarVeterinario).toHaveBeenCalledWith('v1', {
      nombre: 'Ana Vet',
      email: 'ana@vet.test',
      telefono: null,
      password: 'Otra12345',
    });
  });

  it('al editar, una contraseña escrita demasiado corta se rechaza', async () => {
    const { user } = montar({ veterinario: VET });
    await user.type(campo(/^Nueva contraseña/), 'corta');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(screen.getByText('La contraseña debe tener entre 8 y 72 caracteres.')).toBeInTheDocument();
    expect(actualizarVeterinario).not.toHaveBeenCalled();
  });

  it('un 400 del servidor se muestra bajo el input con aria-invalid y lo suelto en la alerta', async () => {
    vi.mocked(crearVeterinario).mockRejectedValue(
      errorApi(400, 'VALIDATION_ERROR', 'Datos inválidos', [
        { campo: 'telefono', mensaje: 'Teléfono no válido en el servidor' },
        { campo: '(raíz)', mensaje: 'Campo desconocido' },
      ]),
    );
    const { user } = montar();
    await user.type(campo(/^Nombre/), 'Ana Vet');
    await user.type(campo(/^Correo/), 'ana@vet.test');
    await user.type(campo(/^Contraseña/), 'Demo1234');
    await user.click(screen.getByRole('button', { name: 'Registrar veterinario' }));
    await confirmarGuardado(user);

    const telefono = await screen.findByLabelText(/^Teléfono/);
    expect(telefono).toHaveAttribute('aria-invalid', 'true');
    expect(telefono).toHaveAccessibleDescription(/Teléfono no válido en el servidor/);
    expect(screen.getByText('Campo desconocido')).toBeInTheDocument();
  });

  it('un 409 EMAIL_DUPLICADO se muestra en el campo correo y no cierra el formulario', async () => {
    vi.mocked(crearVeterinario).mockRejectedValue(errorApi(409, 'EMAIL_DUPLICADO', 'El correo ya está registrado'));
    const { user, onGuardado } = montar();
    await user.type(campo(/^Nombre/), 'Ana Vet');
    await user.type(campo(/^Correo/), 'ana@vet.test');
    await user.type(campo(/^Contraseña/), 'Demo1234');
    await user.click(screen.getByRole('button', { name: 'Registrar veterinario' }));
    await confirmarGuardado(user);

    const email = await screen.findByLabelText(/^Correo/);
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription('Ya existe una cuenta con ese correo. Usa otro.');
    expect(onGuardado).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('un error no relacionado con campos se muestra como alerta del formulario', async () => {
    vi.mocked(actualizarVeterinario).mockRejectedValue(errorApi(404, 'VETERINARIO_NO_ENCONTRADO', 'Veterinario no encontrado'));
    const { user } = montar({ veterinario: VET });
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await confirmarGuardado(user, true);

    expect(await screen.findByRole('alert')).toHaveTextContent('Veterinario no encontrado');
  });

  it('el botón Cancelar llama a onCerrar', async () => {
    const { user, onCerrar } = montar();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCerrar).toHaveBeenCalled();
  });
  describe('confirmación previa al guardado', () => {
    async function rellenarNuevo(user) {
      await user.type(campo(/^Nombre/), 'Ana Vet');
      await user.type(campo(/^Correo/), 'ana@vet.test');
      await user.type(campo(/^Teléfono/), '999111222');
      await user.type(campo(/^Contraseña/), 'Secreta9876');
    }

    it('al crear abre un diálogo con los datos y la contraseña NUNCA visible', async () => {
      const { user } = montar();
      await rellenarNuevo(user);
      await user.click(screen.getByRole('button', { name: 'Registrar veterinario' }));

      const dialogo = await screen.findByRole('dialog', { name: TITULO_CREAR });
      expect(dialogo).toHaveAttribute('aria-modal', 'true');
      const d = within(dialogo);
      expect(d.getByText('Ana Vet')).toBeInTheDocument();
      expect(d.getByText('ana@vet.test')).toBeInTheDocument();
      expect(d.getByText('999111222')).toBeInTheDocument();
      expect(d.getByText('Contraseña inicial definida')).toBeInTheDocument();
      expect(d.getByText(/usará este correo para iniciar sesión/)).toBeInTheDocument();
      expect(dialogo).not.toHaveTextContent('Secreta9876');
      expect(document.body).not.toHaveTextContent('Secreta9876');
      expect(d.getByRole('button', { name: 'Volver' })).toHaveFocus();
      expect(crearVeterinario).not.toHaveBeenCalled();
    });

    it('«Volver» no llama a la API, deja el formulario abierto con lo escrito y devuelve el foco', async () => {
      const { user, onGuardado } = montar();
      await rellenarNuevo(user);
      await user.click(screen.getByRole('button', { name: 'Registrar veterinario' }));
      await user.click(within(await screen.findByRole('dialog', { name: TITULO_CREAR })).getByRole('button', { name: 'Volver' }));

      expect(screen.queryByRole('dialog', { name: TITULO_CREAR })).not.toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Nuevo veterinario' })).toBeInTheDocument();
      expect(crearVeterinario).not.toHaveBeenCalled();
      expect(onGuardado).not.toHaveBeenCalled();
      expect(campo(/^Nombre/)).toHaveValue('Ana Vet');
      expect(campo(/^Correo/)).toHaveValue('ana@vet.test');
      expect(campo(/^Teléfono/)).toHaveValue('999111222');
      expect(campo(/^Contraseña/)).toHaveValue('Secreta9876');
      expect(screen.getByRole('button', { name: 'Registrar veterinario' })).toHaveFocus();
    });

    it('Escape cierra solo la confirmación, no el formulario', async () => {
      const { user, onCerrar } = montar();
      await rellenarNuevo(user);
      await user.click(screen.getByRole('button', { name: 'Registrar veterinario' }));
      await screen.findByRole('dialog', { name: TITULO_CREAR });
      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog', { name: TITULO_CREAR })).not.toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Nuevo veterinario' })).toBeInTheDocument();
      expect(onCerrar).not.toHaveBeenCalled();
      expect(crearVeterinario).not.toHaveBeenCalled();
    });

    it('al editar con contraseña nueva el resumen dice que se cambiará, sin mostrarla', async () => {
      const { user } = montar({ veterinario: VET });
      await user.type(campo(/^Nueva contraseña/), 'Otra12345');
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      const dialogo = await screen.findByRole('dialog', { name: TITULO_EDITAR });
      expect(within(dialogo).getByText('Se cambiará la contraseña')).toBeInTheDocument();
      expect(document.body).not.toHaveTextContent('Otra12345');
      expect(actualizarVeterinario).not.toHaveBeenCalled();
    });

    it('al editar sin contraseña nueva el resumen dice «Sin cambios»', async () => {
      const { user } = montar({ veterinario: VET });
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      expect(within(await screen.findByRole('dialog', { name: TITULO_EDITAR })).getByText('Sin cambios')).toBeInTheDocument();
    });

    it('los errores de validación no abren el diálogo de confirmación', async () => {
      const { user } = montar();
      await user.click(screen.getByRole('button', { name: 'Registrar veterinario' }));
      expect(screen.queryByRole('dialog', { name: TITULO_CREAR })).not.toBeInTheDocument();
    });

    it('un doble clic en «Crear veterinario» guarda una sola vez', async () => {
      const { user } = montar();
      await rellenarNuevo(user);
      await user.click(screen.getByRole('button', { name: 'Registrar veterinario' }));
      await user.dblClick(
        within(await screen.findByRole('dialog', { name: TITULO_CREAR })).getByRole('button', { name: 'Crear veterinario' }),
      );
      await screen.findByText('Veterinario registrado.');
      expect(crearVeterinario).toHaveBeenCalledTimes(1);
    });
  });
});
