import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useGeolocalizacion } from './useGeolocalizacion';

function simularGeolocalizacion(getCurrentPosition) {
  Object.defineProperty(window.navigator, 'geolocation', {
    value: getCurrentPosition ? { getCurrentPosition } : undefined,
    configurable: true,
  });
}

afterEach(() => {
  // Elimina la propiedad simulada para no contaminar otras pruebas.
  delete window.navigator.geolocation;
});

describe('useGeolocalizacion', () => {
  it('empieza inactivo y NO pide permiso hasta llamar a solicitar()', () => {
    const getCurrentPosition = vi.fn();
    simularGeolocalizacion(getCurrentPosition);
    const { result } = renderHook(() => useGeolocalizacion());

    expect(result.current.estado).toBe('inactivo');
    expect(result.current.coords).toBeNull();
    expect(result.current.error).toBeNull();
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('solicitar(): pasa por "solicitando" y termina "ok" con { lat, lng }', () => {
    let alExito;
    const getCurrentPosition = vi.fn((exito) => {
      alExito = exito;
    });
    simularGeolocalizacion(getCurrentPosition);
    const { result } = renderHook(() => useGeolocalizacion());

    act(() => result.current.solicitar());
    expect(result.current.estado).toBe('solicitando');
    expect(getCurrentPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), {
      enableHighAccuracy: false,
      timeout: 10000,
      maximumAge: 300000,
    });

    act(() => alExito({ coords: { latitude: -12.0464, longitude: -77.0428 } }));
    expect(result.current.estado).toBe('ok');
    expect(result.current.coords).toEqual({ lat: -12.0464, lng: -77.0428 });
    expect(result.current.error).toBeNull();
  });

  it('permiso denegado -> estado "denegado" con un mensaje que explica cómo activarlo', () => {
    simularGeolocalizacion((_exito, fallo) => fallo({ code: 1 }));
    const { result } = renderHook(() => useGeolocalizacion());

    act(() => result.current.solicitar());
    expect(result.current.estado).toBe('denegado');
    expect(result.current.coords).toBeNull();
    expect(result.current.error.codigo).toBe('DENEGADO');
    expect(result.current.error.mensaje).toMatch(/permiso/i);
  });

  it.each([
    [2, 'POSICION'],
    [3, 'TIMEOUT'],
  ])('error %i del navegador -> estado "error" (%s)', (code, codigo) => {
    simularGeolocalizacion((_exito, fallo) => fallo({ code }));
    const { result } = renderHook(() => useGeolocalizacion());

    act(() => result.current.solicitar());
    expect(result.current.estado).toBe('error');
    expect(result.current.error.codigo).toBe(codigo);
  });

  it('sin API de geolocalización -> "no_disponible"', () => {
    simularGeolocalizacion(undefined);
    const { result } = renderHook(() => useGeolocalizacion());

    act(() => result.current.solicitar());
    expect(result.current.estado).toBe('no_disponible');
    expect(result.current.error.codigo).toBe('NO_DISPONIBLE');
  });

  it('un reintento tras un fallo vuelve a solicitar y puede terminar bien', () => {
    const respuestas = [
      (_ok, fallo) => fallo({ code: 3 }),
      (ok) => ok({ coords: { latitude: -13.5, longitude: -71.9 } }),
    ];
    simularGeolocalizacion((ok, fallo) => respuestas.shift()(ok, fallo));
    const { result } = renderHook(() => useGeolocalizacion());

    act(() => result.current.solicitar());
    expect(result.current.estado).toBe('error');

    act(() => result.current.solicitar());
    expect(result.current.estado).toBe('ok');
    expect(result.current.error).toBeNull();
  });

  it('ignora la respuesta si el componente ya se desmontó', () => {
    let alExito;
    simularGeolocalizacion((ok) => {
      alExito = ok;
    });
    const { result, unmount } = renderHook(() => useGeolocalizacion());
    act(() => result.current.solicitar());
    unmount();
    expect(() => alExito({ coords: { latitude: 1, longitude: 2 } })).not.toThrow();
  });
});
