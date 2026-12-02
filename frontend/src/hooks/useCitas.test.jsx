import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarCitas } from '../services/citaService';
import { useCitas } from './useCitas';

vi.mock('../services/citaService');

beforeEach(() => {
  vi.mocked(listarCitas).mockReset();
});

describe('useCitas', () => {
  it('no pide nada hasta conocer el rango del calendario (loading = true)', () => {
    const { result } = renderHook(() => useCitas());
    expect(result.current.loading).toBe(true);
    expect(result.current.citas).toEqual([]);
    expect(listarCitas).not.toHaveBeenCalled();
  });

  it('al informar el rango pide las citas con el rango y los filtros', async () => {
    vi.mocked(listarCitas).mockResolvedValue([{ id: 'c1' }]);
    const { result } = renderHook(() => useCitas({ veterinarioId: 'v1', estado: 'PENDIENTE' }));

    act(() => result.current.setRango({ desde: '2026-11-16T00:00:00.000Z', hasta: '2026-11-23T00:00:00.000Z' }));
    await waitFor(() => expect(result.current.citas).toEqual([{ id: 'c1' }]));

    expect(listarCitas).toHaveBeenCalledWith(
      { desde: '2026-11-16T00:00:00.000Z', hasta: '2026-11-23T00:00:00.000Z', veterinarioId: 'v1', estado: 'PENDIENTE' },
      { signal: expect.any(AbortSignal) },
    );
    expect(result.current.loading).toBe(false);
  });

  it('expone el error normalizado y permite reintentar', async () => {
    vi.mocked(listarCitas)
      .mockRejectedValueOnce({ response: { status: 500, data: { message: 'Fallo', error: { code: 'ERROR_INTERNO' } } } })
      .mockResolvedValueOnce([]);
    const { result } = renderHook(() => useCitas());

    act(() => result.current.setRango({ desde: 'a', hasta: 'b' }));
    await waitFor(() => expect(result.current.error).toMatchObject({ codigo: 'ERROR_INTERNO' }));

    act(() => result.current.refetch());
    await waitFor(() => expect(result.current.error).toBeNull());
  });
});
