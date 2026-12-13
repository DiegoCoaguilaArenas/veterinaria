import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cambiarEstadoUsuarioPlataforma,
  crearInvitacion,
  enlaceInvitacion,
  listarUsuariosPlataforma,
  revocarInvitacion,
} from '../../services/plataformaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Usuarios from './Usuarios';

vi.mock('../../services/plataformaService');

const YO = { id: 'u1', nombre: 'Super Administrador', email: 'superadmin@vetsaas.test', rol: 'SUPER_ADMIN', activo: true };
const EDITORA = { id: 'u2', nombre: 'Sofía Torres', email: 'sofia@clinipet.test', rol: 'EDITOR_CONTENIDO', activo: true };
const INVITACION = { id: 'i1', nombre: 'Luis Herrera', email: 'luis@clinipet.test', rol: 'EDITOR_CONTENIDO', expiraEn: '2026-12-20T10:00:00.000Z' };

const montar = () => renderConProviders(<Usuarios />, { usuario: usuarioDePrueba('SUPER_ADMIN', { id: 'u1' }), ruta: '/superadmin/usuarios' });
const error = (status, codigo, mensaje) => ({ response: { status, data: { message: mensaje, error: { code: codigo } } } });

beforeEach(() => {
  vi.mocked(listarUsuariosPlataforma).mockReset().mockResolvedValue({ usuarios: [YO, EDITORA], invitaciones: [INVITACION] });
  vi.mocked(cambiarEstadoUsuarioPlataforma).mockReset().mockResolvedValue(EDITORA);
  vi.mocked(revocarInvitacion).mockReset().mockResolvedValue(undefined);
  vi.mocked(crearInvitacion).mockReset().mockResolvedValue({ invitacion: INVITACION, token: 'TOKEN-DE-PRUEBA-000000000000' });
  vi.mocked(enlaceInvitacion).mockReset().mockImplementation((t) => `http://localhost/invitacion/${t}`);
});

describe('Usuarios y permisos', () => {
  it('muestra las cuentas, las invitaciones, las cifras y los permisos de cada rol', async () => {
    montar();
    const cuentas = await screen.findByRole('list', { name: 'Cuentas de la plataforma' });
    expect(within(cuentas).getByText('sofia@clinipet.test')).toBeInTheDocument();
    expect(within(cuentas).getByText('Tu cuenta')).toBeInTheDocument();
    expect(within(cuentas).queryByRole('button', { name: /a Super Administrador/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Invitaciones pendientes' })).getByText('Luis Herrera')).toBeInTheDocument();
    const permisos = screen.getByRole('heading', { name: 'Permisos por rol' }).closest('section');
    for (const nombre of ['Administrador de la plataforma', 'Editor de contenido', 'Administrador de clínica', 'Veterinario', 'Cliente']) {
      expect(within(permisos).getByText(nombre)).toBeInTheDocument();
    }
  });

  it('desactiva una cuenta tras confirmar y la reactiva sin preguntar', async () => {
    const { user } = montar();
    await user.click(await screen.findByRole('button', { name: 'Desactivar a Sofía Torres' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Volver' }));
    expect(cambiarEstadoUsuarioPlataforma).not.toHaveBeenCalled();

    vi.mocked(listarUsuariosPlataforma).mockResolvedValue({ usuarios: [YO, { ...EDITORA, activo: false }], invitaciones: [] });
    await user.click(screen.getByRole('button', { name: 'Desactivar a Sofía Torres' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(cambiarEstadoUsuarioPlataforma).toHaveBeenCalledWith('u2', false));
    await user.click(await screen.findByRole('button', { name: 'Activar a Sofía Torres' }));
    await waitFor(() => expect(cambiarEstadoUsuarioPlataforma).toHaveBeenCalledWith('u2', true));
  });

  it('revoca una invitación tras confirmar y muestra el error si falla', async () => {
    vi.mocked(revocarInvitacion).mockRejectedValue(error(404, 'INVITACION_NO_ENCONTRADA', 'La invitación no existe'));
    const { user } = montar();
    await user.click(await screen.findByRole('button', { name: 'Revocar la invitación de Luis Herrera' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Revocar' }));
    await waitFor(() => expect(revocarInvitacion).toHaveBeenCalledWith('i1'));
    expect(await screen.findByText('La invitación no existe')).toBeInTheDocument();
  });

  it('invita a una persona y muestra el enlace una sola vez, con copia', async () => {
    const { user } = montar();
    const escribir = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    await user.click(await screen.findByRole('button', { name: 'Invitar usuario' }));
    const dialogo = screen.getByRole('dialog', { name: 'Invitar usuario' });
    await user.type(within(dialogo).getByLabelText(/^Nombre/), 'Luis Herrera');
    await user.type(within(dialogo).getByLabelText(/^Correo/), 'luis@clinipet.test');
    await user.click(within(dialogo).getByRole('button', { name: 'Crear invitación' }));

    expect(crearInvitacion).toHaveBeenCalledWith({ nombre: 'Luis Herrera', email: 'luis@clinipet.test', rol: 'EDITOR_CONTENIDO' });
    const creada = await screen.findByRole('dialog', { name: 'Invitación creada' });
    expect(within(creada).getByLabelText('Enlace de la invitación')).toHaveValue('http://localhost/invitacion/TOKEN-DE-PRUEBA-000000000000');
    await user.click(within(creada).getByRole('button', { name: 'Copiar' }));
    expect(escribir).toHaveBeenCalledWith('http://localhost/invitacion/TOKEN-DE-PRUEBA-000000000000');
    escribir.mockRejectedValueOnce(new Error('sin permiso'));
    await user.click(within(creada).getByRole('button', { name: 'Copiar' }));
    expect(await screen.findByText(/No se pudo copiar/)).toBeInTheDocument();
    await user.click(within(creada).getByRole('button', { name: 'Ya la guardé' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('muestra los errores al invitar (campo y generales) y permite cancelar', async () => {
    vi.mocked(crearInvitacion)
      .mockRejectedValueOnce({ response: { status: 400, data: { message: 'x', error: { code: 'VALIDATION_ERROR', details: [{ campo: 'email', mensaje: 'Correo inválido' }] } } } })
      .mockRejectedValueOnce(error(409, 'EMAIL_DUPLICADO', 'Ya existe una cuenta con ese correo'));
    const { user } = montar();
    await user.click(await screen.findByRole('button', { name: 'Invitar usuario' }));
    const dialogo = screen.getByRole('dialog', { name: 'Invitar usuario' });
    await user.click(within(dialogo).getByRole('button', { name: 'Crear invitación' }));
    expect(await within(dialogo).findByText('Correo inválido')).toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Crear invitación' }));
    expect(await within(dialogo).findByText('Ya existe una cuenta con ese correo')).toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sin invitaciones lo dice; un error de carga permite reintentar', async () => {
    vi.mocked(listarUsuariosPlataforma).mockReset().mockRejectedValueOnce(new Error('x')).mockResolvedValue({ usuarios: [YO], invitaciones: [] });
    const { user } = montar();
    await screen.findByText('No pudimos cargar las cuentas');
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByText('No hay invitaciones pendientes.')).toBeInTheDocument();
  });
});
