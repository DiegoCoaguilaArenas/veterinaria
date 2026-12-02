import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Login from './Login';

const errorApi = (status, codigo, mensaje, detalles) => ({
  response: { status, data: { success: false, message: mensaje, error: { code: codigo, details: detalles } } },
});

function Rutas() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/registro" element={<p>Pantalla de registro</p>} />
      <Route path="/cuenta/citas" element={<p>Mis citas</p>} />
      <Route path="/panel/agenda" element={<p>Agenda</p>} />
      <Route path="/superadmin/clinicas" element={<p>Clínicas</p>} />
      <Route path="/c/patitas-felices/reservar" element={<p>Reserva</p>} />
    </Routes>
  );
}

async function completarYEnviar(user, email = 'cliente@vetsaas.test', password = 'Demo1234') {
  await user.type(screen.getByLabelText(/Correo electrónico/), email);
  await user.type(screen.getByLabelText(/Contraseña/), password);
  await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
}

describe('Login', () => {
  it('muestra el formulario con sus etiquetas accesibles', () => {
    renderConProviders(<Rutas />, { ruta: '/login' });
    expect(screen.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Correo electrónico/)).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText(/Contraseña/)).toHaveAttribute('type', 'password');
    expect(screen.getByRole('link', { name: 'Regístrate' })).toHaveAttribute('href', '/registro');
  });

  it('valida en el cliente: campos vacíos -> errores por campo, foco en el primero y sin llamar a la API', async () => {
    const { user, auth } = renderConProviders(<Rutas />, { ruta: '/login' });
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(screen.getByText('Escribe tu correo electrónico.')).toBeInTheDocument();
    expect(screen.getByText('Escribe tu contraseña.')).toBeInTheDocument();
    const email = screen.getByLabelText(/Correo electrónico/);
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveFocus();
    expect(auth.login).not.toHaveBeenCalled();
  });

  it('rechaza un correo con formato inválido', async () => {
    const { user, auth } = renderConProviders(<Rutas />, { ruta: '/login' });
    await completarYEnviar(user, 'no-es-correo', 'x');
    expect(screen.getByText('El correo electrónico no es válido.')).toBeInTheDocument();
    expect(auth.login).not.toHaveBeenCalled();
  });

  it.each([
    ['CLIENTE', '/cuenta/citas', 'Mis citas'],
    ['ADMIN_CLINICA', '/panel/agenda', 'Agenda'],
    ['VETERINARIO', '/panel/agenda', 'Agenda'],
    ['SUPER_ADMIN', '/superadmin/clinicas', 'Clínicas'],
  ])('login correcto como %s redirige a %s', async (rol, ruta, texto) => {
    const login = vi.fn().mockResolvedValue(usuarioDePrueba(rol));
    const { user } = renderConProviders(<Rutas />, { ruta: '/login', auth: { login } });

    await completarYEnviar(user);

    expect(login).toHaveBeenCalledWith('cliente@vetsaas.test', 'Demo1234');
    expect(await screen.findByText(texto)).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent(ruta);
  });

  it('recorta los espacios del correo antes de enviarlo', async () => {
    const login = vi.fn().mockResolvedValue(usuarioDePrueba('CLIENTE'));
    const { user } = renderConProviders(<Rutas />, { ruta: '/login', auth: { login } });
    await completarYEnviar(user, '  cliente@vetsaas.test  ');
    expect(login).toHaveBeenCalledWith('cliente@vetsaas.test', 'Demo1234');
  });

  it('vuelve a ?volver= cuando es una ruta interna segura', async () => {
    const login = vi.fn().mockResolvedValue(usuarioDePrueba('CLIENTE'));
    const { user } = renderConProviders(<Rutas />, {
      ruta: '/login?volver=%2Fc%2Fpatitas-felices%2Freservar',
      auth: { login },
    });
    await completarYEnviar(user);
    expect(await screen.findByText('Reserva')).toBeInTheDocument();
  });

  it('ignora un ?volver= externo y va al inicio del rol', async () => {
    const login = vi.fn().mockResolvedValue(usuarioDePrueba('CLIENTE'));
    const { user } = renderConProviders(<Rutas />, { ruta: '/login?volver=%2F%2Fevil.com', auth: { login } });
    await completarYEnviar(user);
    expect(await screen.findByText('Mis citas')).toBeInTheDocument();
  });

  it('CREDENCIALES_INVALIDAS se muestra como alerta del formulario y se queda en /login', async () => {
    const login = vi
      .fn()
      .mockRejectedValue(errorApi(401, 'CREDENCIALES_INVALIDAS', 'Correo o contraseña incorrectos'));
    const { user } = renderConProviders(<Rutas />, { ruta: '/login', auth: { login } });

    await completarYEnviar(user, 'cliente@vetsaas.test', 'incorrecta');

    expect(await screen.findByRole('alert')).toHaveTextContent('Correo o contraseña incorrectos');
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/login');
    expect(screen.getByLabelText(/Correo electrónico/)).toHaveValue('cliente@vetsaas.test');
    // El error no es de un campo concreto: ningún input queda marcado como inválido.
    expect(screen.getByLabelText(/Correo electrónico/)).not.toHaveAttribute('aria-invalid');
  });

  it('el aviso desaparece al corregir un campo', async () => {
    const login = vi.fn().mockRejectedValue(errorApi(401, 'CREDENCIALES_INVALIDAS', 'Correo o contraseña incorrectos'));
    const { user } = renderConProviders(<Rutas />, { ruta: '/login', auth: { login } });
    await completarYEnviar(user);
    await screen.findByRole('alert');

    await user.type(screen.getByLabelText(/Contraseña/), 'x');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('errores 400 del servidor se muestran bajo cada campo', async () => {
    const login = vi
      .fn()
      .mockRejectedValue(
        errorApi(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
          { campo: 'email', mensaje: 'Correo electrónico inválido' },
          { campo: '(raíz)', mensaje: 'Cuerpo no permitido' },
        ]),
      );
    const { user } = renderConProviders(<Rutas />, { ruta: '/login', auth: { login } });
    await completarYEnviar(user);

    expect(await screen.findByText('Correo electrónico inválido')).toBeInTheDocument();
    expect(screen.getByLabelText(/Correo electrónico/)).toHaveAttribute('aria-invalid', 'true');
    // Lo que no corresponde a ningún input va a la alerta del formulario.
    expect(screen.getByText('Cuerpo no permitido')).toBeInTheDocument();
  });

  it('una clínica suspendida (403) se informa en la alerta', async () => {
    const login = vi
      .fn()
      .mockRejectedValue(errorApi(403, 'CLINICA_SUSPENDIDA', 'La clínica a la que perteneces está suspendida'));
    const { user } = renderConProviders(<Rutas />, { ruta: '/login', auth: { login } });
    await completarYEnviar(user, 'admin.wasi@vetsaas.test');
    expect(await screen.findByRole('alert')).toHaveTextContent('suspendida');
  });

  it('muestra el aviso de sesión (expirada/suspendida) en una región aria-live', () => {
    renderConProviders(<Rutas />, { ruta: '/login', auth: { avisoSesion: 'Tu sesión expiró. Inicia sesión de nuevo.' } });
    const aviso = screen.getByText('Tu sesión expiró. Inicia sesión de nuevo.');
    expect(aviso.closest('[aria-live="polite"]')).not.toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Tu sesión expiró');
  });

  it('deshabilita el botón mientras se envía', async () => {
    let resolver;
    const login = vi.fn(() => new Promise((resolve) => (resolver = resolve)));
    const { user } = renderConProviders(<Rutas />, { ruta: '/login', auth: { login } });
    await completarYEnviar(user);

    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeDisabled();
    resolver(usuarioDePrueba('CLIENTE'));
    await waitFor(() => expect(screen.getByTestId('ubicacion')).toHaveTextContent('/cuenta/citas'));
  });

  it('el enlace de registro conserva ?volver=', () => {
    renderConProviders(<Rutas />, { ruta: '/login?volver=%2Fc%2Fpatitas-felices%2Freservar' });
    expect(screen.getByRole('link', { name: 'Regístrate' })).toHaveAttribute(
      'href',
      '/registro?volver=%2Fc%2Fpatitas-felices%2Freservar',
    );
  });
});
