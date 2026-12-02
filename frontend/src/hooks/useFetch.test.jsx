import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFetch } from './useFetch';

describe('useFetch', () => {
  it('pasa de loading a datos', async () => {
    const fetcher = vi.fn().mockResolvedValue(['a', 'b']);
    const { result } = renderHook(() => useFetch(fetcher, []));

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual(['a', 'b']);
    expect(result.current.error).toBeNull();
  });

  it('normaliza el error con extraerError y permite reintentar con refetch', async () => {
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce({ response: { status: 500, data: { message: 'Fallo', error: { code: 'ERROR_INTERNO' } } } })
      .mockResolvedValueOnce('ok');
    const { result } = renderHook(() => useFetch(fetcher, []));

    await waitFor(() => expect(result.current.error).toMatchObject({ codigo: 'ERROR_INTERNO', status: 500 }));

    act(() => result.current.refetch());
    await waitFor(() => expect(result.current.data).toBe('ok'));
    expect(result.current.error).toBeNull();
  });

  it('descarta los datos al cambiar las dependencias y aborta la petición anterior', async () => {
    const señales = [];
    const fetcher = vi.fn((signal) => {
      señales.push(signal);
      return Promise.resolve(señales.length);
    });
    const { result, rerender } = renderHook(({ filtro }) => useFetch(fetcher, [filtro]), { initialProps: { filtro: 'a' } });
    await waitFor(() => expect(result.current.data).toBe(1));

    rerender({ filtro: 'b' });
    expect(señales[0].aborted).toBe(true);
    await waitFor(() => expect(result.current.data).toBe(2));
  });

  it('con enabled=false no pide nada', async () => {
    const fetcher = vi.fn();
    const { result } = renderHook(() => useFetch(fetcher, [], { enabled: false }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(fetcher).not.toHaveBeenCalled();
  });
});
