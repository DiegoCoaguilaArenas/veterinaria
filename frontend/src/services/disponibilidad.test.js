import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from './api';
import { guardarHorario, obtenerDisponibilidad, obtenerHorario } from './disponibilidadService';

vi.mock('./api', async () => {
  const real = await vi.importActual('./api');
  return { ...real, default: { get: vi.fn(), put: vi.fn() } };
});

const sobre = (data) => ({ data: { success: true, data, message: 'ok' } });

beforeEach(() => {
  vi.mocked(api.get).mockReset();
  vi.mocked(api.put).mockReset();
});

describe('disponibilidadService', () => {
  it('obtenerHorario pide el horario del veterinario y devuelve data', async () => {
    const horario = { veterinarioId: 'v1', definido: false, semana: [], excepciones: [] };
    vi.mocked(api.get).mockResolvedValue(sobre(horario));
    const signal = new AbortController().signal;

    await expect(obtenerHorario('v1', { signal })).resolves.toEqual(horario);
    expect(api.get).toHaveBeenCalledWith('/disponibilidad/veterinarios/v1', { signal });
  });

  it('guardarHorario envía el horario completo con PUT y devuelve data', async () => {
    const payload = { semana: [{ diaSemana: 1, inicio: '09:00', fin: '13:00' }], excepciones: [] };
    vi.mocked(api.put).mockResolvedValue(sobre({ veterinarioId: 'v1', definido: true, ...payload }));

    const data = await guardarHorario('v1', payload);

    expect(api.put).toHaveBeenCalledWith('/disponibilidad/veterinarios/v1', payload);
    expect(data.definido).toBe(true);
  });

  it('obtenerDisponibilidad usa la ruta pública con la fecha como parámetro de consulta', async () => {
    const disp = { fecha: '2030-01-15', restringido: true, bloques: [], ocupados: [] };
    vi.mocked(api.get).mockResolvedValue(sobre(disp));
    const signal = new AbortController().signal;

    await expect(obtenerDisponibilidad('c1', 'v1', '2030-01-15', { signal })).resolves.toEqual(disp);
    expect(api.get).toHaveBeenCalledWith('/public/clinicas/c1/veterinarios/v1/disponibilidad', { signal, params: { fecha: '2030-01-15' } });
  });
});
