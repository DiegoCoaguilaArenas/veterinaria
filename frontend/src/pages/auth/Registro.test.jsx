import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Registro from './Registro';

const errorApi = (status, codigo, mensaje, detalles) => ({
  response: { status, data: { success: false, message: mensaje, error: { code: codigo, details: detalles } } },
});

function Rutas() {
  return (
    <Routes>
      <Route path="/registro" element={<Registro />} />
      <Route path="/login" element={<p>Pantalla de login</p>} />
      <Route path="/cuenta/citas" element={<p>Mis citas</p>} />
      <Route path="/c/patitas-felices/reservar" element={<p>Reserva</p>} />
    </Routes>
  );
}

async function completar(user, { nombre = 'María Quispe', email = 'maria@correo.com', password = 'Demo1234', confirmar = password, telefono = '' } = {}) {
  await user.type(screen.getByLabelText(/Nombre completo/), nombre);
  await user.type(screen.getByLabelText(/Correo electrónico/), email);
  await user.type(screen.getByLabelText(/^Contraseña/), password);
  await user.type(screen.getByLabelText(/Repite la contraseña/), confirmar);
  if (telefono) await user.type(screen.getByLabelText(/Teléfono/), telefono);
}

const enviar = (user) => user.click(screen.getByRole('button', { name: 'Crear cuenta' }));
const dialogoConfirmacion = () => screen.findByRole('dialog', { name: 'Confirma tus datos' });
// Envía el formulario y acepta la confirmación previa.
async function enviarYConfirmar(user) {
  await enviar(user);
  const dialogo = await dialogoConfirmacion();
  await user.click(within(dialogo).getByRole('button', { name: 'Crear cuenta' }));
}

describe('Registro', () => {
  it('muestra todos los campos con su etiqueta', () => {
    renderConProviders(<Rutas />, { ruta: '/registro' });
    expect(screen.getByRole('heading', { level: 1, name: 'Crear cuenta' })).toBeInTheDocument();
    for (const etiqueta of [/Nombre completo/, /Correo electrónico/, /^Contraseña/, /Repite la contraseña/, /Teléfono/]) {
      expect(screen.getByLabelText(etiqueta)).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Inicia sesión' })).toHaveAttribute('href', '/login');
  });

  it('valida en el cliente con los mismos límites del backend', async () => {
    const { user, auth } = renderConProviders(<Rutas />, { ruta: '/registro' });
    await enviar(user);

    expect(screen.getByText(/Escribe tu nombre/)).toBeInTheDocument();
    expect(screen.getByText('Escribe tu correo electrónico.')).toBeInTheDocument();
    expect(screen.getByText('La contraseña debe tener al menos 8 caracteres.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Nombre completo/)).toHaveFocus();
    expect(auth.registrar).not.toHaveBeenCalled();
  });

  it('exige que las contraseñas coincidan y que el teléfono tenga longitud válida', async () => {
    const { user, auth } = renderConProviders(<Rutas />, { ruta: '/registro' });
    await completar(user, { password: 'Demo1234', confirmar: 'Demo9999', telefono: '123' });
    await enviar(user);

    expect(screen.getByText('Las contraseñas no coinciden.')).toBeInTheDocument();
    expect(screen.getByText(/entre 6 y 30 caracteres/)).toBeInTheDocument();
    expect(auth.registrar).not.toHaveBeenCalled();
  });

  it('registro correcto: envía el payload sin teléfono vacío, avisa con un toast y redirige al inicio del cliente', async () => {
    const registrar = vi.fn().mockResolvedValue(usuarioDePrueba('CLIENTE'));
    const { user } = renderConProviders(<Rutas />, { ruta: '/registro', auth: { registrar } });

    await completar(user);
    await enviarYConfirmar(user);

    expect(registrar).toHaveBeenCalledWith({
      nombre: 'María Quispe',
      email: 'maria@correo.com',
      password: 'Demo1234',
      telefono: undefined,
    });
    expect(await screen.findByText('Mis citas')).toBeInTheDocument();
    expect(screen.getByText(/Tu cuenta fue creada/)).toBeInTheDocument();
  });

  it('envía el teléfono cuando se escribe y respeta ?volver=', async () => {
    const registrar = vi.fn().mockResolvedValue(usuarioDePrueba('CLIENTE'));
    const { user } = renderConProviders(<Rutas />, {
      ruta: '/registro?volver=%2Fc%2Fpatitas-felices%2Freservar',
      auth: { registrar },
    });

    await completar(user, { telefono: '999111222' });
    await enviarYConfirmar(user);

    expect(registrar).toHaveBeenCalledWith(expect.objectContaining({ telefono: '999111222' }));
    expect(await screen.findByText('Reserva')).toBeInTheDocument();
  });

  it('EMAIL_DUPLICADO (409) se asigna al campo del correo', async () => {
    const registrar = vi
      .fn()
      .mockRejectedValue(errorApi(409, 'EMAIL_DUPLICADO', 'Ya existe una cuenta con ese correo'));
    const { user } = renderConProviders(<Rutas />, { ruta: '/registro', auth: { registrar } });

    await completar(user);
    await enviarYConfirmar(user);

    const email = screen.getByLabelText(/Correo electrónico/);
    expect(await screen.findByText('Ya existe una cuenta con ese correo')).toBeInTheDocument();
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription('Ya existe una cuenta con ese correo');
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/registro');
  });

  it('los errores 400 del servidor se muestran bajo su campo (erroresCampo)', async () => {
    const registrar = vi
      .fn()
      .mockRejectedValue(
        errorApi(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
          { campo: 'telefono', mensaje: 'Formato inválido' },
          { campo: 'nombre', mensaje: 'Debe tener al menos 2 caracteres' },
        ]),
      );
    const { user } = renderConProviders(<Rutas />, { ruta: '/registro', auth: { registrar } });
    await completar(user, { telefono: '999111222' });
    await enviarYConfirmar(user);

    expect(await screen.findByText('Formato inválido')).toBeInTheDocument();
    expect(screen.getByLabelText(/Teléfono/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/Nombre completo/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('un error inesperado (sin red) se muestra como alerta del formulario', async () => {
    const registrar = vi.fn().mockRejectedValue({ request: {} });
    const { user } = renderConProviders(<Rutas />, { ruta: '/registro', auth: { registrar } });
    await completar(user);
    await enviarYConfirmar(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(/No se pudo conectar/);
  });
  describe('confirmación previa al crear la cuenta', () => {
    it('al enviar abre un diálogo con nombre, correo y teléfono tal cual y sin la contraseña', async () => {
      const registrar = vi.fn();
      const { user } = renderConProviders(<Rutas />, { ruta: '/registro', auth: { registrar } });
      await completar(user, { password: 'Secreta9876', telefono: '999111222' });
      await enviar(user);

      const dialogo = await dialogoConfirmacion();
      expect(dialogo).toHaveAttribute('aria-modal', 'true');
      expect(dialogo).toHaveAccessibleDescription(/María Quispe/);
      const d = within(dialogo);
      expect(d.getByText('María Quispe')).toBeInTheDocument();
      expect(d.getByText('maria@correo.com')).toBeInTheDocument();
      expect(d.getByText('999111222')).toBeInTheDocument();
      expect(d.getByText('Contraseña definida')).toBeInTheDocument();
      expect(d.getByText(/la clínica elegida podrá verlos/)).toBeInTheDocument();
      expect(dialogo).not.toHaveTextContent('Secreta9876');
      expect(d.getByRole('button', { name: 'Volver' })).toHaveFocus();
      expect(registrar).not.toHaveBeenCalled();
    });

    it('sin teléfono el resumen dice «No indicado»', async () => {
      const { user } = renderConProviders(<Rutas />, { ruta: '/registro' });
      await completar(user);
      await enviar(user);
      expect(within(await dialogoConfirmacion()).getByText('No indicado')).toBeInTheDocument();
    });

    it('«Volver» no registra, cierra el diálogo, conserva lo escrito y devuelve el foco al botón', async () => {
      const registrar = vi.fn();
      const { user } = renderConProviders(<Rutas />, { ruta: '/registro', auth: { registrar } });
      await completar(user, { telefono: '999111222' });
      await enviar(user);
      await user.click(within(await dialogoConfirmacion()).getByRole('button', { name: 'Volver' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(registrar).not.toHaveBeenCalled();
      expect(screen.getByLabelText(/Nombre completo/)).toHaveValue('María Quispe');
      expect(screen.getByLabelText(/Correo electrónico/)).toHaveValue('maria@correo.com');
      expect(screen.getByLabelText(/^Contraseña/)).toHaveValue('Demo1234');
      expect(screen.getByLabelText(/Teléfono/)).toHaveValue('999111222');
      expect(screen.getByRole('button', { name: 'Crear cuenta' })).toHaveFocus();
    });

    it('Escape cancela sin registrar', async () => {
      const registrar = vi.fn();
      const { user } = renderConProviders(<Rutas />, { ruta: '/registro', auth: { registrar } });
      await completar(user);
      await enviar(user);
      await dialogoConfirmacion();
      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(registrar).not.toHaveBeenCalled();
    });

    it('los errores de validación no abren el diálogo', async () => {
      const { user } = renderConProviders(<Rutas />, { ruta: '/registro' });
      await enviar(user);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('confirmar registra una sola vez aunque se pulse el botón dos veces', async () => {
      const registrar = vi.fn().mockResolvedValue(usuarioDePrueba('CLIENTE'));
      const { user } = renderConProviders(<Rutas />, { ruta: '/registro', auth: { registrar } });
      await completar(user);
      await enviar(user);
      const boton = within(await dialogoConfirmacion()).getByRole('button', { name: 'Crear cuenta' });
      await user.dblClick(boton);

      expect(await screen.findByText('Mis citas')).toBeInTheDocument();
      expect(registrar).toHaveBeenCalledTimes(1);
    });
  });
});
