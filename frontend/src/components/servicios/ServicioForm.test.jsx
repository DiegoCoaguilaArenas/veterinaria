import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarEtiquetas } from '../../services/clinicaService';
import { actualizarServicio, crearServicio, listarIconos } from '../../services/servicioService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import ServicioForm from './ServicioForm';

vi.mock('../../services/servicioService');
vi.mock('../../services/clinicaService');

const SERVICIO = {
  id: 's1',
  nombre: 'Consulta general',
  descripcion: 'Revisión completa',
  nombreIcono: 'Stethoscope',
  duracionMin: 30,
  precio: 60,
  activo: true,
};

const ETIQUETAS = [
  { clave: 'VACUNACION', nombre: 'Vacunación', icono: 'Syringe' },
  { clave: 'CIRUGIA', nombre: 'Cirugía', icono: 'Scissors' },
];

const errorApi = (status, code, message, details) => ({
  response: { status, data: { message, error: { code, details } } },
});

function montar(props = {}) {
  const onCerrar = vi.fn();
  const onGuardado = vi.fn();
  const utils = renderConProviders(<ServicioForm abierto onCerrar={onCerrar} onGuardado={onGuardado} {...props} />, {
    usuario: usuarioDePrueba('ADMIN_CLINICA'),
  });
  return { ...utils, onCerrar, onGuardado };
}

const escribir = (etiqueta, valor) => fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const guardar = (user, nombre = 'Crear servicio') => user.click(screen.getByRole('button', { name: nombre }));

beforeEach(() => {
  vi.mocked(listarIconos).mockReset().mockRejectedValue(new Error('sin red'));
  vi.mocked(listarEtiquetas).mockReset().mockResolvedValue(ETIQUETAS);
  vi.mocked(crearServicio).mockReset();
  vi.mocked(actualizarServicio).mockReset();
});

describe('ServicioForm', () => {
  it('cerrado no pinta nada', () => {
    montar({ abierto: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('crea un servicio: envía números, null en lo opcional vacío y cierra con aviso', async () => {
    vi.mocked(crearServicio).mockResolvedValue({ ...SERVICIO, id: 's9' });
    const { user, onGuardado } = montar();
    expect(screen.getByRole('dialog', { name: 'Nuevo servicio' })).toBeInTheDocument();

    escribir(/^Nombre/, '  Peluquería canina ');
    await user.click(screen.getByRole('radio', { name: 'Scissors' }));
    escribir(/^Duración/, '45');
    await guardar(user);

    await waitFor(() => expect(crearServicio).toHaveBeenCalledTimes(1));
    expect(crearServicio).toHaveBeenCalledWith({
      nombre: 'Peluquería canina',
      descripcion: null,
      nombreIcono: 'Scissors',
      etiqueta: null,
      duracionMin: 45,
      precio: null,
    });
    expect(await screen.findByText('Servicio creado.')).toBeInTheDocument();
    expect(onGuardado).toHaveBeenCalledWith({ ...SERVICIO, id: 's9' });
  });

  it('el precio con decimales se envía como número', async () => {
    vi.mocked(crearServicio).mockResolvedValue(SERVICIO);
    const { user } = montar();

    escribir(/^Nombre/, 'Vacuna');
    escribir(/^Precio/, '49.90');
    escribir(/^Descripción/, 'Vacuna anual');
    await guardar(user);

    await waitFor(() =>
      expect(crearServicio).toHaveBeenCalledWith({
        nombre: 'Vacuna',
        descripcion: 'Vacuna anual',
        nombreIcono: 'Stethoscope',
        etiqueta: null,
        duracionMin: 30,
        precio: 49.9,
      }),
    );
  });

  it('los campos de duración y precio usan paso 5 y 0,01', () => {
    montar();
    expect(screen.getByLabelText(/^Duración/)).toHaveAttribute('step', '5');
    expect(screen.getByLabelText(/^Precio/)).toHaveAttribute('step', '0.01');
  });

  it('valida en el cliente: nombre corto, duración no múltiplo de 5 y precio negativo', async () => {
    const { user } = montar();

    escribir(/^Nombre/, 'A');
    escribir(/^Duración/, '33');
    escribir(/^Precio/, '-1');
    await guardar(user);

    expect(await screen.findByText('El nombre debe tener al menos 2 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('La duración debe ser un múltiplo de 5 entre 5 y 480 minutos.')).toBeInTheDocument();
    expect(screen.getByText('El precio debe ser un número mayor o igual a 0.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nombre/)).toHaveAttribute('aria-invalid', 'true');
    expect(crearServicio).not.toHaveBeenCalled();
  });

  it('editar: precarga los valores y el PUT lleva TODOS los campos', async () => {
    vi.mocked(actualizarServicio).mockResolvedValue({ ...SERVICIO, nombre: 'Consulta completa' });
    const { user, onGuardado } = montar({ servicio: SERVICIO });
    expect(screen.getByRole('dialog', { name: 'Editar servicio' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue('Consulta general');
    expect(screen.getByRole('radio', { name: 'Stethoscope' })).toHaveAttribute('aria-checked', 'true');

    escribir(/^Nombre/, 'Consulta completa');
    await guardar(user, 'Guardar cambios');

    await waitFor(() =>
      expect(actualizarServicio).toHaveBeenCalledWith('s1', {
        nombre: 'Consulta completa',
        descripcion: 'Revisión completa',
        nombreIcono: 'Stethoscope',
        etiqueta: null,
        duracionMin: 30,
        precio: 60,
      }),
    );
    expect(crearServicio).not.toHaveBeenCalled();
    expect(await screen.findByText('Servicio actualizado.')).toBeInTheDocument();
    expect(onGuardado).toHaveBeenCalled();
  });

  it('editar y vaciar lo opcional envía null (el PUT es un reemplazo)', async () => {
    vi.mocked(actualizarServicio).mockResolvedValue(SERVICIO);
    const { user } = montar({ servicio: SERVICIO });

    escribir(/^Descripción/, '');
    escribir(/^Precio/, '');
    await guardar(user, 'Guardar cambios');

    await waitFor(() =>
      expect(actualizarServicio).toHaveBeenCalledWith('s1', expect.objectContaining({ descripcion: null, precio: null })),
    );
  });

  it('409 SERVICIO_DUPLICADO se muestra en el campo nombre', async () => {
    vi.mocked(crearServicio).mockRejectedValue(errorApi(409, 'SERVICIO_DUPLICADO', 'Ya existe un servicio con ese nombre'));
    const { user, onGuardado } = montar();

    escribir(/^Nombre/, 'Consulta general');
    await guardar(user);

    const campo = await screen.findByLabelText(/^Nombre/);
    await waitFor(() => expect(campo).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByText('Ya existe un servicio con ese nombre.')).toBeInTheDocument();
    expect(onGuardado).not.toHaveBeenCalled();
    // Al corregir el nombre el error desaparece.
    escribir(/^Nombre/, 'Consulta general 2');
    expect(screen.queryByText('Ya existe un servicio con ese nombre.')).not.toBeInTheDocument();
  });

  it('un 400 con detalles por campo se pinta bajo cada input', async () => {
    vi.mocked(crearServicio).mockRejectedValue(
      errorApi(400, 'VALIDATION_ERROR', 'Datos no válidos', [
        { campo: 'precio', mensaje: 'Debe ser mayor o igual a 0' },
        { campo: 'nombreIcono', mensaje: 'Icono no permitido' },
      ]),
    );
    const { user } = montar();

    escribir(/^Nombre/, 'Vacuna');
    await guardar(user);

    expect(await screen.findByText('Debe ser mayor o igual a 0')).toBeInTheDocument();
    expect(screen.getByText('Icono no permitido')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Precio/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('un error sin campo (500) va a la alerta del formulario', async () => {
    vi.mocked(crearServicio).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Error interno del servidor'));
    const { user } = montar();

    escribir(/^Nombre/, 'Vacuna');
    await guardar(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno del servidor');
  });

  it('usa la lista de iconos del endpoint y, si falla, el registro local de 22', async () => {
    vi.mocked(listarIconos).mockResolvedValue(['Stethoscope', 'Bath', 'Cat']);
    const { unmount } = montar();
    await waitFor(() => expect(screen.getAllByRole('radio')).toHaveLength(3));
    unmount();

    vi.mocked(listarIconos).mockRejectedValue(new Error('403'));
    montar();
    await waitFor(() => expect(listarIconos).toHaveBeenCalledTimes(2));
    expect(screen.getAllByRole('radio')).toHaveLength(22);
  });

  describe('etiqueta', () => {
    const selectorEtiqueta = () => screen.getByLabelText(/^Etiqueta/);

    it('ofrece «Sin etiqueta» (por defecto) y las etiquetas del catálogo', async () => {
      montar();

      await waitFor(() => expect(screen.getByRole('option', { name: 'Vacunación' })).toBeInTheDocument());
      const opciones = screen.getAllByRole('option').map((o) => o.textContent);
      expect(opciones).toEqual(['Sin etiqueta', 'Vacunación', 'Cirugía']);
      expect(selectorEtiqueta()).toHaveValue('');
    });

    it('crear con etiqueta envía su clave', async () => {
      vi.mocked(crearServicio).mockResolvedValue(SERVICIO);
      const { user } = montar();

      await waitFor(() => expect(screen.getByRole('option', { name: 'Cirugía' })).toBeInTheDocument());
      escribir(/^Nombre/, 'Esterilización');
      await user.selectOptions(selectorEtiqueta(), 'CIRUGIA');
      await guardar(user);

      await waitFor(() => expect(crearServicio).toHaveBeenCalledWith(expect.objectContaining({ nombre: 'Esterilización', etiqueta: 'CIRUGIA' })));
    });

    it('crear sin elegir etiqueta envía null (nunca la omite)', async () => {
      vi.mocked(crearServicio).mockResolvedValue(SERVICIO);
      const { user } = montar();

      escribir(/^Nombre/, 'Vacuna');
      await guardar(user);

      await waitFor(() => expect(crearServicio).toHaveBeenCalledTimes(1));
      expect(vi.mocked(crearServicio).mock.calls[0][0]).toHaveProperty('etiqueta', null);
    });

    it('editar precarga la etiqueta actual y el PUT la envía aunque no se toque', async () => {
      vi.mocked(actualizarServicio).mockResolvedValue(SERVICIO);
      const { user } = montar({ servicio: { ...SERVICIO, etiqueta: 'VACUNACION' } });

      await waitFor(() => expect(screen.getByRole('option', { name: 'Vacunación' })).toBeInTheDocument());
      expect(selectorEtiqueta()).toHaveValue('VACUNACION');

      escribir(/^Nombre/, 'Vacuna anual');
      await guardar(user, 'Guardar cambios');

      await waitFor(() =>
        expect(actualizarServicio).toHaveBeenCalledWith('s1', expect.objectContaining({ nombre: 'Vacuna anual', etiqueta: 'VACUNACION' })),
      );
    });

    it('editar y volver a «Sin etiqueta» envía null para quitarla', async () => {
      vi.mocked(actualizarServicio).mockResolvedValue(SERVICIO);
      const { user } = montar({ servicio: { ...SERVICIO, etiqueta: 'CIRUGIA' } });

      await waitFor(() => expect(selectorEtiqueta()).toHaveValue('CIRUGIA'));
      await user.selectOptions(selectorEtiqueta(), '');
      await guardar(user, 'Guardar cambios');

      await waitFor(() => expect(actualizarServicio).toHaveBeenCalledWith('s1', expect.objectContaining({ etiqueta: null })));
    });

    it('si el catálogo no carga conserva la etiqueta actual del servicio para no borrarla por accidente', async () => {
      vi.mocked(listarEtiquetas).mockRejectedValue(new Error('sin red'));
      vi.mocked(actualizarServicio).mockResolvedValue(SERVICIO);
      const { user } = montar({ servicio: { ...SERVICIO, etiqueta: 'CIRUGIA' } });

      expect(selectorEtiqueta()).toHaveValue('CIRUGIA');
      await guardar(user, 'Guardar cambios');

      await waitFor(() => expect(actualizarServicio).toHaveBeenCalledWith('s1', expect.objectContaining({ etiqueta: 'CIRUGIA' })));
    });

    it('un error 400 sobre la etiqueta se pinta bajo el select', async () => {
      vi.mocked(crearServicio).mockRejectedValue(
        errorApi(400, 'VALIDATION_ERROR', 'Datos no válidos', [{ campo: 'etiqueta', mensaje: 'Etiqueta no permitida' }]),
      );
      const { user } = montar();

      escribir(/^Nombre/, 'Vacuna');
      await guardar(user);

      expect(await screen.findByText('Etiqueta no permitida')).toBeInTheDocument();
      expect(selectorEtiqueta()).toHaveAttribute('aria-invalid', 'true');
    });
  });

  it('Cancelar cierra sin enviar', async () => {
    const { user, onCerrar } = montar();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCerrar).toHaveBeenCalled();
    expect(crearServicio).not.toHaveBeenCalled();
  });
});
