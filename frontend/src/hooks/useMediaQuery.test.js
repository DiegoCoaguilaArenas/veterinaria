import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMediaQuery } from './useMediaQuery';

function simularMatchMedia(inicial) {
  let coincide = inicial;
  const oyentes = new Set();
  window.matchMedia = vi.fn((consulta) => ({
    get matches() {
      return coincide;
    },
    media: consulta,
    addEventListener: (_tipo, fn) => oyentes.add(fn),
    removeEventListener: (_tipo, fn) => oyentes.delete(fn),
  }));
  return (nuevo) => {
    coincide = nuevo;
    oyentes.forEach((fn) => fn());
  };
}

afterEach(() => {
  delete window.matchMedia;
});

describe('useMediaQuery', () => {
  it('refleja si la consulta coincide y se actualiza al cambiar el tamaño', () => {
    const cambiar = simularMatchMedia(false);
    const { result } = renderHook(() => useMediaQuery('(min-width: 768px)'));
    expect(result.current).toBe(false);

    act(() => cambiar(true));
    expect(result.current).toBe(true);
    expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 768px)');
  });

  it('deja de escuchar al desmontar', () => {
    const cambiar = simularMatchMedia(false);
    const { result, unmount } = renderHook(() => useMediaQuery('(min-width: 768px)'));
    unmount();
    expect(() => act(() => cambiar(true))).not.toThrow();
    expect(result.current).toBe(false);
  });
});
