import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTenant } from '../../context/TenantProvider';
import { listarVeterinariosPublicos } from '../../services/clinicaService';
import { guardarHorario, obtenerHorario } from '../../services/disponibilidadService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Horario from './Horario';

vi.mock('../../services/clinicaService');
vi.mock('../../services/disponibilidadService');
vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));

// "Hoy" = 18/11/2026 10:00 en Lima.
const AHORA = new Date('2026-11-18T15:00:00.000Z');

const VACIO = { veterinarioId: 'v1', zonaHoraria: 'America/Lima', definido: false, semana: [], excepciones: [] };
const CON_HORARIO = {
  veterinarioId: 'v1',
  zonaHoraria: 'America/Lima',
  definido: true,
  semana: [
    { diaSemana: 1, inicio: '09:00', fin: '13:00' },
    { diaSemana: 1, inicio: '15:00', fin: '19:00' },
    { diaSemana: 3, inicio: '10:00', fin: '12:00' },
  ],
  excepciones: [
    { fecha: '2026-12-25', libre: true, bloques: [] },
    { fecha: '2026-12-31', libre: false, bloques: [{ inicio: '09:00', fin: '11:00' }] },
  ],
};

const errorApi = (status, code, message, details) => ({
  response: { status, data: { success: false, message, error: { code, details } } },
});

function montar(rol = 'VETERINARIO') {
  return renderConProviders(<Horario />, { usuario: usuarioDePrueba(rol, { id: 'v1', nombre: 'Dra. Ríos' }) });
}

const marcar = (dia) => screen.getByRole('checkbox', { name: dia });
const guardar = () => screen.getByRole('button', { name: 'Guardar horario' });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AHORA);
  vi.mocked(obtenerHorario).mockReset().mockResolvedValue(VACIO);
  vi.mocked(guardarHorario).mockReset().mockImplementation(async (_id, payload) => ({
    veterinarioId: 'v1',
    zonaHoraria: 'America/Lima',
    definido: payload.semana.length > 0 || payload.excepciones.length > 0,
    semana: payload.semana,
    excepciones: payload.excepciones.map((e) => ({ bloques: [], ...e })),
  }));
  vi.mocked(listarVeterinariosPublicos).mockReset().mockResolvedValue([
    { id: 'v1', nombre: 'Dra. Ríos' },
    { id: 'v2', nombre: 'Dr. Paz' },
  ]);
  vi.mocked(useTenant).mockReturnValue({ clinica: { id: 'clinica-1', nombre: 'Patitas Felices' } });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Horario: carga', () => {
  it('el veterinario ve su propio horario: título, días marcados y bloques', async () => {
    vi.mocked(obtenerHorario).mockResolvedValue(CON_HORARIO);
    montar();

    expect(await screen.findByRole('heading', { level: 1, name: 'Horario de atención' })).toBeInTheDocument();
    await waitFor(() => expect(marcar('Lunes')).toBeChecked());
    expect(obtenerHorario).toHaveBeenCalledWith('v1', expect.objectContaining({ signal: expect.anything() }));
    expect(marcar('Miércoles')).toBeChecked();
    expect(marcar('Martes')).not.toBeChecked();
    expect(screen.getByLabelText('Lunes: hora de inicio del bloque 1')).toHaveValue('09:00');
    expect(screen.getByLabelText('Lunes: hora de fin del bloque 2')).toHaveValue('19:00');
    expect(screen.getByLabelText('Miércoles: hora de inicio del bloque 1')).toHaveValue('10:00');
    expect(screen.getByText(/Los clientes solo podrán pedir citas dentro de este horario/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Veterinario')).not.toBeInTheDocument(); // el veterinario no elige
  });

  it('muestra las fechas especiales: un día libre y un horario especial', async () => {
    vi.mocked(obtenerHorario).mockResolvedValue(CON_HORARIO);
    montar();

    await waitFor(() => expect(screen.getAllByLabelText('Fecha')).toHaveLength(2));
    const fechas = screen.getAllByLabelText('Fecha');
    expect(fechas[0]).toHaveValue('2026-12-25');
    expect(fechas[1]).toHaveValue('2026-12-31');
    const modos = screen.getAllByLabelText('Ese día');
    expect(modos[0]).toHaveValue('libre');
    expect(modos[1]).toHaveValue('especial');
    expect(screen.getByLabelText('Fecha 2026-12-31: hora de inicio del bloque 1')).toHaveValue('09:00');
  });

  it('sin horario definido lo explica y no marca ningún día; guardar está deshabilitado', async () => {
    montar();
    expect(await screen.findByText(/no tiene horario definido: se ofrecen todas las horas/)).toBeInTheDocument();
    expect(screen.getAllByText('Sin definir')).toHaveLength(7);
    expect(guardar()).toBeDisabled();
    expect(screen.getByText('No hay fechas especiales.')).toBeInTheDocument();
  });

  it('un error al cargar ofrece reintentar', async () => {
    vi.mocked(obtenerHorario).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Error interno del servidor'));
    const { user } = montar();

    expect(await screen.findByText('No se pudo cargar el horario')).toBeInTheDocument();
    vi.mocked(obtenerHorario).mockResolvedValue(CON_HORARIO);
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(marcar('Lunes')).toBeChecked());
  });
});

describe('Horario: editar y guardar la semana tipo', () => {
  it('marcar un día crea un bloque de 09:00 a 13:00; guardar envía el horario completo', async () => {
    const { user } = montar();
    await screen.findByText(/no tiene horario definido/);

    await user.click(marcar('Lunes'));
    expect(screen.getByLabelText('Lunes: hora de inicio del bloque 1')).toHaveValue('09:00');
    expect(screen.getByLabelText('Lunes: hora de fin del bloque 1')).toHaveValue('13:00');
    expect(guardar()).toBeEnabled();

    await user.selectOptions(screen.getByLabelText('Lunes: hora de fin del bloque 1'), '12:30');
    await user.click(guardar());

    expect(guardarHorario).toHaveBeenCalledWith('v1', { semana: [{ diaSemana: 1, inicio: '09:00', fin: '12:30' }], excepciones: [] });
    expect(await screen.findByText('Horario guardado')).toBeInTheDocument();
    await waitFor(() => expect(guardar()).toBeDisabled()); // ya no hay cambios por guardar
  });

  it('se puede añadir y quitar un segundo bloque (máximo dos por día)', async () => {
    const { user } = montar();
    await screen.findByText(/no tiene horario definido/);
    await user.click(marcar('Martes'));

    await user.click(screen.getByRole('button', { name: 'Añadir un segundo bloque' }));
    expect(screen.getByLabelText('Martes: hora de inicio del bloque 2')).toHaveValue('15:00');
    expect(screen.queryByRole('button', { name: 'Añadir un segundo bloque' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Martes: quitar el bloque 1' }));
    expect(screen.queryByLabelText('Martes: hora de inicio del bloque 2')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Martes: hora de inicio del bloque 1')).toHaveValue('15:00');
  });

  it('desmarcar un día lo quita del horario', async () => {
    vi.mocked(obtenerHorario).mockResolvedValue(CON_HORARIO);
    const { user } = montar();
    await waitFor(() => expect(marcar('Miércoles')).toBeChecked());

    await user.click(marcar('Miércoles'));
    await user.click(guardar());

    const payload = vi.mocked(guardarHorario).mock.calls[0][1];
    expect(payload.semana.map((b) => b.diaSemana)).toEqual([1, 1]);
  });

  it('bloques solapados: muestra el error al guardar y no llama a la API', async () => {
    const { user } = montar();
    await screen.findByText(/no tiene horario definido/);
    await user.click(marcar('Lunes'));
    await user.click(screen.getByRole('button', { name: 'Añadir un segundo bloque' }));
    await user.selectOptions(screen.getByLabelText('Lunes: hora de inicio del bloque 2'), '12:00');

    await user.click(guardar());

    expect(await screen.findByText('Los dos bloques del día no pueden solaparse.')).toBeInTheDocument();
    expect(screen.getByText('Corrige los errores marcados para poder guardar.')).toBeInTheDocument();
    expect(guardarHorario).not.toHaveBeenCalled();
  });

  it('un fin anterior al inicio se rechaza antes de enviar', async () => {
    const { user } = montar();
    await screen.findByText(/no tiene horario definido/);
    await user.click(marcar('Jueves'));
    await user.selectOptions(screen.getByLabelText('Jueves: hora de fin del bloque 1'), '08:00');

    await user.click(guardar());

    expect(await screen.findByText('La hora de fin debe ser posterior a la de inicio.')).toBeInTheDocument();
    expect(guardarHorario).not.toHaveBeenCalled();
  });

  it('descartar cambios vuelve a lo guardado', async () => {
    vi.mocked(obtenerHorario).mockResolvedValue(CON_HORARIO);
    const { user } = montar();
    await waitFor(() => expect(marcar('Lunes')).toBeChecked());

    await user.click(marcar('Viernes'));
    expect(marcar('Viernes')).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Descartar cambios' }));

    expect(marcar('Viernes')).not.toBeChecked();
    expect(guardar()).toBeDisabled();
  });

  it('un error del servidor al guardar se muestra y conserva lo editado', async () => {
    vi.mocked(guardarHorario).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Error interno del servidor'));
    const { user } = montar();
    await screen.findByText(/no tiene horario definido/);
    await user.click(marcar('Lunes'));

    await user.click(guardar());

    expect(await screen.findByText('No se pudo guardar el horario')).toBeInTheDocument();
    expect(marcar('Lunes')).toBeChecked();
    expect(guardar()).toBeEnabled();
  });
});

describe('Horario: fechas especiales', () => {
  it('añadir un día libre y guardar', async () => {
    const { user } = montar();
    await screen.findByText(/no tiene horario definido/);

    await user.click(screen.getByRole('button', { name: 'Añadir fecha especial' }));
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-12-24' } });
    await user.click(guardar());

    expect(guardarHorario).toHaveBeenCalledWith('v1', { semana: [], excepciones: [{ fecha: '2026-12-24', libre: true }] });
  });

  it('un horario especial lleva bloques y se envía con ellos', async () => {
    const { user } = montar();
    await screen.findByText(/no tiene horario definido/);
    await user.click(screen.getByRole('button', { name: 'Añadir fecha especial' }));
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-12-24' } });

    await user.selectOptions(screen.getByLabelText('Ese día'), 'especial');
    await user.selectOptions(screen.getByLabelText('Fecha 2026-12-24: hora de fin del bloque 1'), '11:00');
    await user.click(guardar());

    expect(guardarHorario).toHaveBeenCalledWith('v1', {
      semana: [],
      excepciones: [{ fecha: '2026-12-24', libre: false, bloques: [{ inicio: '09:00', fin: '11:00' }] }],
    });
  });

  it('exige la fecha, rechaza fechas pasadas y repetidas', async () => {
    const { user } = montar();
    await screen.findByText(/no tiene horario definido/);
    await user.click(screen.getByRole('button', { name: 'Añadir fecha especial' }));

    await user.click(guardar());
    expect(await screen.findByText('Elige la fecha.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-11-10' } });
    expect(await screen.findByText('La fecha no puede ser anterior a hoy.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-12-24' } });
    await user.click(screen.getByRole('button', { name: 'Añadir fecha especial' }));
    fireEvent.change(screen.getAllByLabelText('Fecha')[1], { target: { value: '2026-12-24' } });
    expect(await screen.findByText('Esa fecha ya está en la lista.')).toBeInTheDocument();
    expect(guardarHorario).not.toHaveBeenCalled();
  });

  it('quitar una fecha especial', async () => {
    vi.mocked(obtenerHorario).mockResolvedValue(CON_HORARIO);
    const { user } = montar();
    await waitFor(() => expect(screen.getAllByLabelText('Fecha')).toHaveLength(2));

    await user.click(screen.getByRole('button', { name: 'Quitar Fecha 2026-12-25' }));

    expect(screen.getAllByLabelText('Fecha')).toHaveLength(1);
    await user.click(guardar());
    expect(vi.mocked(guardarHorario).mock.calls[0][1].excepciones.map((e) => e.fecha)).toEqual(['2026-12-31']);
  });
});

describe('Horario: quitar todo', () => {
  it('pide confirmación y deja el editor vacío (se aplica al guardar)', async () => {
    vi.mocked(obtenerHorario).mockResolvedValue(CON_HORARIO);
    const { user } = montar();
    await waitFor(() => expect(marcar('Lunes')).toBeChecked());

    await user.click(screen.getByRole('button', { name: 'Quitar todo el horario' }));
    const dialogo = await screen.findByRole('alertdialog', { name: 'Quitar todo el horario' });
    expect(within(dialogo).getByText(/dejará de tener restricciones/)).toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Quitar horario' }));

    await waitFor(() => expect(marcar('Lunes')).not.toBeChecked());
    expect(screen.getByText('No hay fechas especiales.')).toBeInTheDocument();
    await user.click(guardar());
    expect(guardarHorario).toHaveBeenCalledWith('v1', { semana: [], excepciones: [] });
  });

  it('si se cancela la confirmación no cambia nada', async () => {
    vi.mocked(obtenerHorario).mockResolvedValue(CON_HORARIO);
    const { user } = montar();
    await waitFor(() => expect(marcar('Lunes')).toBeChecked());

    await user.click(screen.getByRole('button', { name: 'Quitar todo el horario' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Volver' }));

    expect(marcar('Lunes')).toBeChecked();
  });

  it('con el editor vacío el botón está deshabilitado', async () => {
    montar();
    await screen.findByText(/no tiene horario definido/);
    expect(screen.getByRole('button', { name: 'Quitar todo el horario' })).toBeDisabled();
  });
});

describe('Horario: ADMIN_CLINICA', () => {
  it('elige veterinario (por defecto el primero) y carga su horario', async () => {
    montar('ADMIN_CLINICA');

    const selector = await screen.findByLabelText('Veterinario');
    await waitFor(() => expect(selector).toHaveValue('v1'));
    await waitFor(() => expect(obtenerHorario).toHaveBeenCalledWith('v1', expect.anything()));
    expect(within(selector).queryByRole('option', { name: 'Todos' })).not.toBeInTheDocument();
    expect(within(selector).getAllByRole('option').map((o) => o.textContent)).toEqual(['Dra. Ríos', 'Dr. Paz']);
    expect(await screen.findByText(/Dra\. Ríos no tiene horario definido/)).toBeInTheDocument();
  });

  it('cambiar de veterinario carga otro horario y guarda en su nombre', async () => {
    vi.mocked(obtenerHorario).mockImplementation(async (id) => (id === 'v2' ? { ...CON_HORARIO, veterinarioId: 'v2' } : VACIO));
    const { user } = montar('ADMIN_CLINICA');
    const selector = await screen.findByLabelText('Veterinario');
    await waitFor(() => expect(selector).toHaveValue('v1'));

    await user.selectOptions(selector, 'v2');

    await waitFor(() => expect(marcar('Lunes')).toBeChecked());
    expect(obtenerHorario).toHaveBeenCalledWith('v2', expect.anything());
    await user.click(marcar('Viernes'));
    await user.click(guardar());
    expect(guardarHorario).toHaveBeenCalledWith('v2', expect.objectContaining({ semana: expect.any(Array) }));
  });

  it('el resumen de la semana muestra a todo el equipo y su nombre lleva al editor', async () => {
    vi.mocked(obtenerHorario).mockImplementation(async (id) => (id === 'v2' ? { ...CON_HORARIO, veterinarioId: 'v2' } : VACIO));
    const { user } = montar('ADMIN_CLINICA');

    // «Hoy» es miércoles 18/11/2026: la semana va del 16 al 22.
    expect(await screen.findByRole('heading', { name: 'Semana del 16 al 22 de noviembre' })).toBeInTheDocument();
    const tabla = await screen.findByRole('table', { name: 'Horario de la semana por veterinario' });
    const filaPaz = within(tabla).getByRole('row', { name: /Dr\. Paz/ });
    expect(within(filaPaz).getByText('09:00–13:00')).toBeInTheDocument();
    expect(within(filaPaz).getByText('15:00–19:00')).toBeInTheDocument();
    expect(within(filaPaz).getByText('10:00–12:00')).toBeInTheDocument();
    expect(within(within(tabla).getByRole('row', { name: /Dra\. Ríos/ })).getByText(/Sin horario definido/)).toBeInTheDocument();

    await user.click(within(tabla).getByRole('button', { name: 'Editar el horario de Dr. Paz' }));
    await waitFor(() => expect(screen.getByLabelText('Veterinario')).toHaveValue('v2'));
  });

  it('el resumen cambia de semana y vuelve a «Esta semana»', async () => {
    const { user } = montar('ADMIN_CLINICA');
    await screen.findByRole('heading', { name: 'Semana del 16 al 22 de noviembre' });

    await user.click(screen.getByRole('button', { name: /Semana siguiente/ }));
    expect(screen.getByRole('heading', { name: 'Semana del 23 al 29 de noviembre' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Semana anterior/ }));
    await user.click(screen.getByRole('button', { name: /Semana anterior/ }));
    expect(screen.getByRole('heading', { name: 'Semana del 9 al 15 de noviembre' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Esta semana' }));
    expect(screen.getByRole('heading', { name: 'Semana del 16 al 22 de noviembre' })).toBeInTheDocument();
  });

  it('el veterinario no ve el resumen del equipo', async () => {
    montar('VETERINARIO');
    await screen.findByRole('heading', { level: 1, name: 'Horario de atención' });
    expect(screen.queryByRole('table', { name: 'Horario de la semana por veterinario' })).not.toBeInTheDocument();
  });

  it('sin veterinarios activos lo dice', async () => {
    vi.mocked(listarVeterinariosPublicos).mockResolvedValue([]);
    montar('ADMIN_CLINICA');
    expect(await screen.findByText('No hay veterinarios activos en tu clínica.')).toBeInTheDocument();
    expect(obtenerHorario).not.toHaveBeenCalled();
  });
});
