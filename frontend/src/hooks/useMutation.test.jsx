import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../context/ToastProvider';
import { useMutation } from './useMutation';

const wrapper = ({ children }) => <ToastProvider>{children}</ToastProvider>;

const errorApi = (status, codigo, mensaje, detalles) => ({
  response: { status, data: { success: false, message: mensaje, error: { code: codigo, details: detalles } } },
});

describe('useMutation', () => {
  it('éxito: devuelve { ok, data }, llama a onExito y no deja error', async () => {
    const fn = vi.fn().mockResolvedValue({ id: 7 });
    const onExito = vi.fn();
    const { result } = renderHook(() => useMutation(fn, { onExito }), { wrapper });

    let respuesta;
    await act(async () => {
      respuesta = await result.current.ejecutar('a', 'b');
    });

    expect(fn).toHaveBeenCalledWith('a', 'b');
    expect(respuesta).toEqual({ ok: true, data: { id: 7 }, error: null });
    expect(onExito).toHaveBeenCalledWith({ id: 7 });
    expect(result.current.enviando).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('marca `enviando` mientras la petición está en curso', async () => {
    let resolver;
    const fn = vi.fn(() => new Promise((resolve) => (resolver = resolve)));
    const { result } = renderHook(() => useMutation(fn), { wrapper });

    let promesa;
    act(() => {
      promesa = result.current.ejecutar();
    });
    expect(result.current.enviando).toBe(true);

    await act(async () => {
      resolver('listo');
      await promesa;
    });
    expect(result.current.enviando).toBe(false);
  });

  it('error: NO lanza, devuelve { ok: false, error } normalizado', async () => {
    const fn = vi.fn().mockRejectedValue(errorApi(409, 'HORARIO_NO_DISPONIBLE', 'Horario ocupado'));
    const onExito = vi.fn();
    const { result } = renderHook(() => useMutation(fn, { onExito }), { wrapper });

    let respuesta;
    await act(async () => {
      respuesta = await result.current.ejecutar();
    });

    expect(respuesta.ok).toBe(false);
    expect(respuesta.data).toBeNull();
    expect(respuesta.error).toMatchObject({ codigo: 'HORARIO_NO_DISPONIBLE', mensaje: 'Horario ocupado', status: 409 });
    expect(result.current.error).toEqual(respuesta.error);
    expect(result.current.erroresCampo).toEqual({});
    expect(onExito).not.toHaveBeenCalled();
  });

  it('VALIDATION_ERROR: erroresCampo trae { campo: mensaje }', async () => {
    const fn = vi
      .fn()
      .mockRejectedValue(
        errorApi(400, 'VALIDATION_ERROR', 'Datos inválidos', [
          { campo: 'nombre', mensaje: 'No puede estar vacío' },
          { campo: 'fechaNacimiento', mensaje: 'No puede ser futura' },
        ]),
      );
    const { result } = renderHook(() => useMutation(fn), { wrapper });

    await act(async () => {
      await result.current.ejecutar();
    });

    expect(result.current.erroresCampo).toEqual({
      nombre: 'No puede estar vacío',
      fechaNacimiento: 'No puede ser futura',
    });
  });

  it('limpiar() borra el error y los errores por campo', async () => {
    const fn = vi.fn().mockRejectedValue(errorApi(400, 'VALIDATION_ERROR', 'x', [{ campo: 'a', mensaje: 'mal' }]));
    const { result } = renderHook(() => useMutation(fn), { wrapper });
    await act(async () => {
      await result.current.ejecutar();
    });
    expect(result.current.error).not.toBeNull();

    act(() => result.current.limpiar());
    expect(result.current.error).toBeNull();
    expect(result.current.erroresCampo).toEqual({});
  });

  it('un nuevo intento borra el error anterior', async () => {
    const fn = vi.fn().mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'falló')).mockResolvedValueOnce('ok');
    const { result } = renderHook(() => useMutation(fn), { wrapper });

    await act(async () => {
      await result.current.ejecutar();
    });
    expect(result.current.error).not.toBeNull();

    await act(async () => {
      await result.current.ejecutar();
    });
    expect(result.current.error).toBeNull();
  });

  it('mensajeExito lanza un toast de éxito (texto o función de los datos)', async () => {
    const fn = vi.fn().mockResolvedValue({ nombre: 'Firulais' });
    const { result } = renderHook(() => useMutation(fn, { mensajeExito: (d) => `Guardado: ${d.nombre}` }), { wrapper });

    await act(async () => {
      await result.current.ejecutar();
    });
    expect(await screen.findByText('Guardado: Firulais')).toBeInTheDocument();
  });

  it('no muestra toast si falla', async () => {
    const fn = vi.fn().mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'falló'));
    const { result } = renderHook(() => useMutation(fn, { mensajeExito: 'Hecho' }), { wrapper });
    await act(async () => {
      await result.current.ejecutar();
    });
    expect(screen.queryByText('Hecho')).not.toBeInTheDocument();
  });

  it('un fallo dentro de onExito no convierte el éxito en error', async () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fn = vi.fn().mockResolvedValue('dato');
    const { result } = renderHook(
      () =>
        useMutation(fn, {
          onExito: () => {
            throw new Error('bug del llamador');
          },
        }),
      { wrapper },
    );

    let respuesta;
    await act(async () => {
      respuesta = await result.current.ejecutar();
    });
    expect(respuesta.ok).toBe(true);
    expect(result.current.error).toBeNull();
    expect(consola).toHaveBeenCalled();
    consola.mockRestore();
  });

  it('`ejecutar` conserva su identidad entre renders y usa siempre la última `fn`', async () => {
    const primera = vi.fn().mockResolvedValue(1);
    const segunda = vi.fn().mockResolvedValue(2);
    const { result, rerender } = renderHook(({ fn }) => useMutation(fn), { wrapper, initialProps: { fn: primera } });
    const ejecutarInicial = result.current.ejecutar;

    rerender({ fn: segunda });
    expect(result.current.ejecutar).toBe(ejecutarInicial);

    await act(async () => {
      await result.current.ejecutar();
    });
    expect(primera).not.toHaveBeenCalled();
    expect(segunda).toHaveBeenCalledTimes(1);
  });

  it('funciona sin ToastProvider cuando no hay mensajeExito', async () => {
    const fn = vi.fn().mockResolvedValue('x');
    const { result } = renderHook(() => useMutation(fn));
    await act(async () => {
      await result.current.ejecutar();
    });
    await waitFor(() => expect(result.current.enviando).toBe(false));
  });
});
