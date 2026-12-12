import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  actualizarServicio,
  cambiarEstadoServicio,
  crearServicio,
  eliminarServicio,
  listarIconos,
  listarServicios,
} from '../../services/servicioService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import ServicioList from './ServicioList';

vi.mock('../../services/servicioService');
vi.mock('../../services/clinicaService');

const CONSULTA = {
  id: 's1',
  nombre: 'Consulta general',
  descripcion: 'Revisión completa',
  nombreIcono: 'Stethoscope',
  duracionMin: 30,
  precio: 60,
  activo: true,
};
const BANO = { id: 's2', nombre: 'Baño', descripcion: null, nombreIcono: 'Bath', duracionMin: 90, precio: null, activo: false };

const errorApi = (status, code, message) => ({ response: { status, data: { message, error: { code } } } });

function montar(puedeEditar = true) {
  return renderConProviders(<ServicioList puedeEditar={puedeEditar} />, {
    usuario: usuarioDePrueba(puedeEditar ? 'ADMIN_CLINICA' : 'VETERINARIO'),
  });
}

beforeEach(() => {
  vi.mocked(listarServicios).mockReset().mockResolvedValue([CONSULTA, BANO]);
  vi.mocked(cambiarEstadoServicio).mockReset();
  vi.mocked(eliminarServicio).mockReset();
  vi.mocked(crearServicio).mockReset();
  vi.mocked(actualizarServicio).mockReset();
  vi.mocked(listarIconos).mockReset().mockRejectedValue(new Error('sin red'));
});

describe('ServicioList', () => {
  it('muestra esqueletos mientras carga', () => {
    vi.mocked(listarServicios).mockReturnValue(new Promise(() => {}));
    montar();
    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });

  it('el resumen cuenta los servicios del listado, los activos y los ocultos', async () => {
    montar();
    const resumen = await screen.findByRole('group', { name: 'Resumen de servicios' });
    expect(within(resumen).getByText('En el listado').nextSibling).toHaveTextContent('2');
    expect(within(resumen).getByText('Activos').nextSibling).toHaveTextContent('1');
    expect(within(resumen).getByText('Ocultos').nextSibling).toHaveTextContent('1');
  });

  it('lista los servicios con icono, duración y precio', async () => {
    montar();

    expect(await screen.findByText('Consulta general')).toBeInTheDocument();
    expect(screen.getByText(/30 min · S\/\s?60\.00/)).toBeInTheDocument();
    expect(screen.getByText('1 h 30 min')).toBeInTheDocument();
    expect(screen.getByText('Revisión completa')).toBeInTheDocument();
    expect(document.querySelector('svg.lucide-stethoscope')).toBeInTheDocument();
    expect(document.querySelector('svg.lucide-bath')).toBeInTheDocument();
  });

  it('ante un error muestra el mensaje y permite reintentar', async () => {
    vi.mocked(listarServicios).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Fallo del servidor'));
    const { user } = montar();

    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo del servidor');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Consulta general')).toBeInTheDocument();
  });

  it('vacío: el administrador ve «Crear primer servicio» y el veterinario no', async () => {
    vi.mocked(listarServicios).mockResolvedValue([]);
    const { unmount } = montar(true);
    expect(await screen.findByText('Sin servicios')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crear primer servicio' })).toBeInTheDocument();
    unmount();

    montar(false);
    expect(await screen.findByText('Sin servicios')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Crear primer servicio' })).not.toBeInTheDocument();
  });

  it('solo lectura para el veterinario: sin switch, editar, eliminar ni nuevo; con etiquetas de estado', async () => {
    montar(false);
    await screen.findByText('Consulta general');

    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Eliminar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nuevo servicio' })).not.toBeInTheDocument();
    expect(screen.getByText('Activo')).toBeInTheDocument();
    expect(screen.getByText('Inactivo')).toBeInTheDocument();
  });

  it('el filtro pide solo activos o inactivos al backend', async () => {
    const { user } = montar();
    await screen.findByText('Consulta general');
    expect(listarServicios).toHaveBeenLastCalledWith({}, expect.anything());

    vi.mocked(listarServicios).mockResolvedValue([BANO]);
    await user.selectOptions(screen.getByLabelText('Mostrar'), 'inactivos');

    await waitFor(() => expect(listarServicios).toHaveBeenLastCalledWith({ activo: false }, expect.anything()));
    expect(await screen.findByText('Baño')).toBeInTheDocument();
  });

  it('activar y desactivar con el switch (PATCH) y anuncia el resultado', async () => {
    vi.mocked(cambiarEstadoServicio).mockResolvedValue({ ...CONSULTA, activo: false });
    const { user } = montar();

    const interruptor = await screen.findByRole('switch', { name: 'Servicio Consulta general activo' });
    expect(interruptor).toHaveAttribute('aria-checked', 'true');
    await user.click(interruptor);

    expect(cambiarEstadoServicio).toHaveBeenCalledWith('s1', false);
    expect(await screen.findByText('Servicio «Consulta general» desactivado.')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Servicio Consulta general activo' })).toHaveAttribute('aria-checked', 'false');

    vi.mocked(cambiarEstadoServicio).mockResolvedValue({ ...BANO, activo: true });
    await user.click(screen.getByRole('switch', { name: 'Servicio Baño activo' }));
    expect(cambiarEstadoServicio).toHaveBeenLastCalledWith('s2', true);
    expect(await screen.findByText('Servicio «Baño» activado.')).toBeInTheDocument();
  });

  it('un error al cambiar el estado se anuncia como alerta', async () => {
    vi.mocked(cambiarEstadoServicio).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'No se pudo cambiar'));
    const { user } = montar();

    await user.click(await screen.findByRole('switch', { name: 'Servicio Consulta general activo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cambiar');
  });

  it('crear: «Nuevo servicio» abre el formulario y al guardar recarga la lista', async () => {
    vi.mocked(crearServicio).mockResolvedValue({ ...CONSULTA, id: 's3', nombre: 'Vacuna' });
    const { user } = montar();
    await screen.findByText('Consulta general');

    await user.click(screen.getByRole('button', { name: 'Nuevo servicio' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nuevo servicio' });
    fireEvent.change(within(dialogo).getByLabelText(/^Nombre/), { target: { value: 'Vacuna' } });
    const llamadasAntes = vi.mocked(listarServicios).mock.calls.length;
    await user.click(within(dialogo).getByRole('button', { name: 'Crear servicio' }));

    await waitFor(() => expect(crearServicio).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(vi.mocked(listarServicios).mock.calls.length).toBeGreaterThan(llamadasAntes);
  });

  it('editar: abre el formulario con el servicio y envía el PUT completo', async () => {
    vi.mocked(actualizarServicio).mockResolvedValue({ ...CONSULTA, precio: 70 });
    const { user } = montar();

    await user.click(await screen.findByRole('button', { name: 'Editar Consulta general' }));
    const dialogo = screen.getByRole('dialog', { name: 'Editar servicio' });
    expect(within(dialogo).getByLabelText(/^Nombre/)).toHaveValue('Consulta general');
    fireEvent.change(within(dialogo).getByLabelText(/^Precio/), { target: { value: '70' } });
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() =>
      expect(actualizarServicio).toHaveBeenCalledWith('s1', {
        nombre: 'Consulta general',
        descripcion: 'Revisión completa',
        nombreIcono: 'Stethoscope',
        etiqueta: null,
        duracionMin: 30,
        precio: 70,
      }),
    );
  });

  it('eliminar: pide confirmación, llama a la API y recarga la lista', async () => {
    vi.mocked(eliminarServicio).mockResolvedValue(undefined);
    const { user } = montar();

    await user.click(await screen.findByRole('button', { name: 'Eliminar Baño' }));
    const dialogo = screen.getByRole('dialog', { name: 'Eliminar servicio' });
    expect(eliminarServicio).not.toHaveBeenCalled();
    vi.mocked(listarServicios).mockResolvedValue([CONSULTA]);
    await user.click(within(dialogo).getByRole('button', { name: 'Eliminar' }));

    await waitFor(() => expect(eliminarServicio).toHaveBeenCalledWith('s2'));
    expect(await screen.findByText('Servicio «Baño» eliminado.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Baño', { selector: 'p' })).not.toBeInTheDocument());
  });

  it('eliminar un servicio con citas (409 SERVICIO_CON_CITAS) sugiere desactivarlo', async () => {
    vi.mocked(eliminarServicio).mockRejectedValue(errorApi(409, 'SERVICIO_CON_CITAS', 'El servicio tiene citas'));
    const { user } = montar();

    await user.click(await screen.findByRole('button', { name: 'Eliminar Consulta general' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Eliminar servicio' })).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Desactívalo en su lugar');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Consulta general')).toBeInTheDocument();
  });

  it('cancelar la eliminación no llama a la API', async () => {
    const { user } = montar();
    await user.click(await screen.findByRole('button', { name: 'Eliminar Baño' }));
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    expect(eliminarServicio).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
