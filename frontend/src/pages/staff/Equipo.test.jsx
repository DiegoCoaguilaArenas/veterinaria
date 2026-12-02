import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  actualizarVeterinario,
  cambiarEstadoVeterinario,
  crearVeterinario,
  listarVeterinarios,
} from '../../services/veterinarioService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Equipo from './Equipo';

vi.mock('../../services/veterinarioService');

const errorApi = (status, code, message, details) => ({
  response: { status, data: { success: false, message, error: { code, details } } },
});

const ANA = {
  id: 'v1',
  nombre: 'Ana Vet',
  email: 'ana@vet.test',
  telefono: '999111222',
  rol: 'VETERINARIO',
  clinicaId: 'clinica-1',
  activo: true,
};
const LUIS = {
  id: 'v2',
  nombre: 'Luis Vet',
  email: 'luis@vet.test',
  telefono: null,
  rol: 'VETERINARIO',
  clinicaId: 'clinica-1',
  activo: false,
};

const respuesta = (lista) => ({ data: lista, meta: { total: lista.length } });

function simularPantalla(esEscritorio) {
  window.matchMedia = (consulta) => ({
    matches: esEscritorio,
    media: consulta,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
}

function montar() {
  return renderConProviders(<Equipo />, { ruta: '/panel/equipo', usuario: usuarioDePrueba('ADMIN_CLINICA') });
}

beforeEach(() => {
  simularPantalla(true);
  vi.mocked(listarVeterinarios).mockResolvedValue(respuesta([ANA, LUIS]));
  vi.mocked(cambiarEstadoVeterinario).mockResolvedValue({ ...ANA, activo: false });
  vi.mocked(crearVeterinario).mockResolvedValue({ ...ANA, id: 'nuevo' });
  vi.mocked(actualizarVeterinario).mockResolvedValue(ANA);
});

describe('Equipo: estados de la lista', () => {
  it('muestra el encabezado y un estado de carga mientras llega la lista', async () => {
    vi.mocked(listarVeterinarios).mockReturnValue(new Promise(() => {}));
    montar();

    expect(screen.getByRole('heading', { level: 1, name: 'Equipo' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Cargando veterinarios' })).toBeInTheDocument();
  });

  it('lista vacía: invita a registrar al primer veterinario', async () => {
    vi.mocked(listarVeterinarios).mockResolvedValue(respuesta([]));
    const { user } = montar();

    expect(await screen.findByText('Registra al primer veterinario')).toBeInTheDocument();
    const [, botonVacio] = screen.getAllByRole('button', { name: 'Nuevo veterinario' });
    await user.click(botonVacio);
    expect(screen.getByRole('dialog', { name: 'Nuevo veterinario' })).toBeInTheDocument();
  });

  it('error: muestra el mensaje y permite reintentar', async () => {
    vi.mocked(listarVeterinarios)
      .mockRejectedValueOnce(errorApi(500, 'INTERNAL', 'Error interno del servidor'))
      .mockResolvedValueOnce(respuesta([ANA]));
    const { user } = montar();

    expect(await screen.findByText('No pudimos cargar el equipo')).toBeInTheDocument();
    expect(screen.getByText('Error interno del servidor')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /reintentar/i }));

    expect(await screen.findByText('ana@vet.test')).toBeInTheDocument();
    expect(listarVeterinarios).toHaveBeenCalledTimes(2);
  });

  it('éxito en escritorio: tabla con activos e inactivos, su badge y el total', async () => {
    montar();

    const tabla = await screen.findByRole('table', { name: 'Veterinarios de la clínica' });
    const filas = within(tabla).getAllByRole('row');
    expect(filas).toHaveLength(3); // cabecera + 2
    expect(within(filas[1]).getByText('Ana Vet')).toBeInTheDocument();
    expect(within(filas[1]).getByText('Activo')).toBeInTheDocument();
    expect(within(filas[1]).getByText('999111222')).toBeInTheDocument();
    expect(within(filas[2]).getByText('Inactivo')).toBeInTheDocument();
    expect(within(filas[2]).getByText('—')).toBeInTheDocument();
    expect(screen.getByText('2 veterinarios')).toBeInTheDocument();
    // Activo -> «Desactivar»; inactivo -> «Activar».
    expect(screen.getByRole('button', { name: 'Desactivar Ana Vet' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activar Luis Vet' })).toBeInTheDocument();
  });

  it('en móvil usa tarjetas en lugar de tabla', async () => {
    simularPantalla(false);
    montar();

    expect(await screen.findByRole('heading', { level: 2, name: 'Ana Vet' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Editar Luis Vet' })).toBeInTheDocument();
  });
});

describe('Equipo: acciones', () => {
  it('crea un veterinario desde el formulario y refresca la lista', async () => {
    const { user } = montar();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Nuevo veterinario' }));
    await user.type(screen.getByLabelText(/^Nombre/), 'Rosa Vet');
    await user.type(screen.getByLabelText(/^Correo/), 'rosa@vet.test');
    await user.type(screen.getByLabelText(/^Contraseña/), 'Demo1234');
    await user.click(screen.getByRole('button', { name: 'Registrar veterinario' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Crear la cuenta del veterinario' })).getByRole('button', { name: 'Crear veterinario' }),
    );

    await waitFor(() =>
      expect(crearVeterinario).toHaveBeenCalledWith({ nombre: 'Rosa Vet', email: 'rosa@vet.test', password: 'Demo1234' }),
    );
    expect(await screen.findByText('Veterinario registrado.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(listarVeterinarios).toHaveBeenCalledTimes(2);
  });

  it('edita un veterinario con el PUT completo y refresca la lista', async () => {
    const { user } = montar();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Editar Ana Vet' }));
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue('Ana Vet');
    await user.clear(screen.getByLabelText(/^Nombre/));
    await user.type(screen.getByLabelText(/^Nombre/), 'Ana María');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Guardar cambios del veterinario' })).getByRole('button', { name: 'Guardar cambios' }),
    );

    await waitFor(() =>
      expect(actualizarVeterinario).toHaveBeenCalledWith('v1', {
        nombre: 'Ana María',
        email: 'ana@vet.test',
        telefono: '999111222',
      }),
    );
    expect(await screen.findByText('Veterinario actualizado.')).toBeInTheDocument();
    await waitFor(() => expect(listarVeterinarios).toHaveBeenCalledTimes(2));
  });

  it('desactivar pide confirmación; al confirmar llama a la API, avisa y refresca', async () => {
    const { user } = montar();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Desactivar Ana Vet' }));
    const dialogo = screen.getByRole('dialog', { name: 'Desactivar veterinario' });
    expect(dialogo).toHaveTextContent('Ana Vet');
    expect(cambiarEstadoVeterinario).not.toHaveBeenCalled();

    await user.click(within(dialogo).getByRole('button', { name: 'Desactivar' }));

    await waitFor(() => expect(cambiarEstadoVeterinario).toHaveBeenCalledWith('v1', false));
    expect(await screen.findByText('Veterinario «Ana Vet» desactivado.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(listarVeterinarios).toHaveBeenCalledTimes(2);
  });

  it('cancelar la confirmación no llama a la API', async () => {
    const { user } = montar();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Desactivar Ana Vet' }));
    await user.click(screen.getByRole('button', { name: 'Volver' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(cambiarEstadoVeterinario).not.toHaveBeenCalled();
  });

  it('reactivar pide confirmación con nombre y correo enmascarado; al confirmar llama a la API, avisa y refresca', async () => {
    vi.mocked(cambiarEstadoVeterinario).mockResolvedValue({ ...LUIS, activo: true });
    const { user } = montar();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Activar Luis Vet' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Reactivar veterinario' });
    expect(dialogo).toHaveAttribute('aria-modal', 'true');
    expect(dialogo).not.toHaveAttribute('role', 'alertdialog');
    expect(within(dialogo).getAllByText('Luis Vet').length).toBeGreaterThan(0);
    expect(within(dialogo).getByText('l***@vet.test')).toBeInTheDocument();
    expect(dialogo).not.toHaveTextContent('luis@vet.test');
    expect(within(dialogo).getByRole('button', { name: 'Volver' })).toHaveFocus();
    expect(cambiarEstadoVeterinario).not.toHaveBeenCalled();

    await user.click(within(dialogo).getByRole('button', { name: 'Reactivar' }));

    await waitFor(() => expect(cambiarEstadoVeterinario).toHaveBeenCalledWith('v2', true));
    expect(await screen.findByText('Veterinario «Luis Vet» activado.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(listarVeterinarios).toHaveBeenCalledTimes(2));
  });

  it('cancelar la reactivación no llama a la API y devuelve el foco al botón «Activar»', async () => {
    const { user } = montar();
    await screen.findByRole('table');

    const boton = screen.getByRole('button', { name: 'Activar Luis Vet' });
    await user.click(boton);
    await user.click(within(await screen.findByRole('dialog', { name: 'Reactivar veterinario' })).getByRole('button', { name: 'Volver' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(cambiarEstadoVeterinario).not.toHaveBeenCalled();
    expect(boton).toHaveFocus();
    expect(listarVeterinarios).toHaveBeenCalledTimes(1);
  });

  it('Escape cancela la reactivación sin llamar a la API', async () => {
    const { user } = montar();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Activar Luis Vet' }));
    await screen.findByRole('dialog', { name: 'Reactivar veterinario' });
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(cambiarEstadoVeterinario).not.toHaveBeenCalled();
  });

  it('desactivar sigue usando su propio diálogo (no se duplica con el de reactivar)', async () => {
    const { user } = montar();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Desactivar Ana Vet' }));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: 'Desactivar veterinario' })).toBeInTheDocument();
  });

  it('desactivar con citas pendientes (409) muestra una alerta legible y no refresca', async () => {
    vi.mocked(cambiarEstadoVeterinario).mockRejectedValue(
      errorApi(409, 'VETERINARIO_CON_CITAS_PENDIENTES', 'El veterinario tiene citas pendientes', { citasPendientes: 3 }),
    );
    const { user } = montar();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Desactivar Ana Vet' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar' }));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('No se puede desactivar a «Ana Vet»');
    expect(alerta).toHaveTextContent('3 citas pendientes, confirmadas o en curso');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(listarVeterinarios).toHaveBeenCalledTimes(1);
    // El aviso se puede cerrar.
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('el 409 con una sola cita usa el singular y, sin el número, el mensaje del servidor', async () => {
    vi.mocked(cambiarEstadoVeterinario)
      .mockRejectedValueOnce(
        errorApi(409, 'VETERINARIO_CON_CITAS_PENDIENTES', 'Tiene citas', { citasPendientes: 1 }),
      )
      .mockRejectedValueOnce(errorApi(409, 'VETERINARIO_CON_CITAS_PENDIENTES', 'Mensaje del servidor'));
    const { user } = montar();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Desactivar Ana Vet' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('1 cita pendiente, confirmada o en curso');

    await user.click(screen.getByRole('button', { name: 'Desactivar Ana Vet' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Mensaje del servidor'));
  });

  it('otro error al cambiar el estado se muestra en la alerta de la página', async () => {
    vi.mocked(cambiarEstadoVeterinario).mockRejectedValue(
      errorApi(404, 'VETERINARIO_NO_ENCONTRADO', 'Veterinario no encontrado'),
    );
    const { user } = montar();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Activar Luis Vet' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Reactivar veterinario' })).getByRole('button', { name: 'Reactivar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Veterinario no encontrado');
  });
});
