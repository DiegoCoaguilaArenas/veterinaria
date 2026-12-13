import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aceptarInvitacion, consultarInvitacion } from '../../services/plataformaService';
import { renderConProviders } from '../../test/utils';
import Invitacion from './Invitacion';

vi.mock('../../services/plataformaService');

const DATOS = { nombre: 'Luis Herrera', email: 'luis@clinipet.test', rol: 'EDITOR_CONTENIDO', expiraEn: '2026-12-20T10:00:00.000Z' };
const error = (status, codigo, mensaje) => ({ response: { status, data: { message: mensaje, error: { code: codigo } } } });
const montar = () =>
  renderConProviders(
    <Routes>
      <Route path="/invitacion/:token" element={<Invitacion />} />
    </Routes>,
    { ruta: '/invitacion/abc123' },
  );

beforeEach(() => {
  vi.mocked(consultarInvitacion).mockReset().mockResolvedValue(DATOS);
  vi.mocked(aceptarInvitacion).mockReset().mockResolvedValue({ usuario: {} });
});

describe('Invitación a la plataforma', () => {
  it('saluda, crea la cuenta con la contraseña elegida y lleva al inicio de sesión', async () => {
    const { user } = montar();
    expect(await screen.findByText('Editor de contenido')).toBeInTheDocument();
    expect(consultarInvitacion).toHaveBeenCalledWith('abc123', expect.anything());
    await user.type(screen.getByLabelText(/^Contraseña/), 'ClaveSegura1');
    await user.type(screen.getByLabelText(/^Repite la contraseña/), 'ClaveSegura1');
    await user.click(screen.getByRole('button', { name: 'Crear mi cuenta' }));
    await waitFor(() => expect(aceptarInvitacion).toHaveBeenCalledWith('abc123', 'ClaveSegura1'));
    expect(await screen.findByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', '/login');
  });

  it('valida la longitud y que las contraseñas coincidan, sin llamar al servidor', async () => {
    const { user } = montar();
    await user.type(await screen.findByLabelText(/^Contraseña/), 'corta');
    await user.type(screen.getByLabelText(/^Repite la contraseña/), 'otra');
    await user.click(screen.getByRole('button', { name: 'Crear mi cuenta' }));
    expect(screen.getByText('Usa al menos 8 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('Las contraseñas no coinciden.')).toBeInTheDocument();
    expect(aceptarInvitacion).not.toHaveBeenCalled();
  });

  it.each([
    [error(404, 'INVITACION_NO_ENCONTRADA', 'x'), 'Esta invitación no existe o ya se usó.'],
    [error(400, 'VALIDATION_ERROR', 'x'), 'Esta invitación no existe o ya se usó.'],
    [error(410, 'INVITACION_EXPIRADA', 'x'), 'Esta invitación venció. Pide a quien te invitó que cree una nueva.'],
    [error(500, 'ERROR_INTERNO', 'Se cayó el servidor'), 'Se cayó el servidor'],
  ])('un enlace que no sirve muestra su motivo', async (fallo, texto) => {
    vi.mocked(consultarInvitacion).mockRejectedValue(fallo);
    montar();
    expect(await screen.findByText(texto)).toBeInTheDocument();
  });

  it('si al aceptar el correo ya tiene cuenta, lo dice', async () => {
    vi.mocked(aceptarInvitacion).mockRejectedValue(error(409, 'EMAIL_DUPLICADO', 'Ya existe una cuenta con ese correo'));
    const { user } = montar();
    await user.type(await screen.findByLabelText(/^Contraseña/), 'ClaveSegura1');
    await user.type(screen.getByLabelText(/^Repite la contraseña/), 'ClaveSegura1');
    await user.click(screen.getByRole('button', { name: 'Crear mi cuenta' }));
    expect(await screen.findByText('Ya existe una cuenta con ese correo')).toBeInTheDocument();
  });
});
