import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resumenSolicitudes } from '../services/citaService';
import { INTERVALO_SOLICITUDES_MS, SolicitudesProvider, useSolicitudes } from './SolicitudesProvider';

vi.mock('../services/citaService');

let ultimo;
function Sonda() {
  ultimo = useSolicitudes();
  return (
    <p data-testid="sonda">
      {ultimo.pendientes}/{ultimo.noLeidas}/{String(ultimo.cargando)}/{ultimo.error ? 'error' : 'ok'}
    </p>
  );
}

const montar = (props = {}) =>
  render(
    <SolicitudesProvider {...props}>
      <Sonda />
    </SolicitudesProvider>,
  );

const texto = () => screen.getByTestId('sonda').textContent;
const errorApi = (status = 500) => ({ response: { status, data: { message: 'Fallo del servidor', error: { code: 'ERROR_INTERNO' } } } });

let oculto = false;
const fijarOculto = (valor) => {
  oculto = valor;
};
/** Deja que se resuelvan las promesas pendientes (sin avanzar el reloj). */
const vaciar = () => act(async () => {});
const avanzar = (ms) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

beforeEach(() => {
  vi.useFakeTimers();
  oculto = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => oculto });
  vi.mocked(resumenSolicitudes).mockReset().mockResolvedValue({ pendientes: 4, noLeidas: 2 });
});

afterEach(() => {
  vi.useRealTimers();
  delete document.hidden; // vuelve al getter del prototipo
});

describe('SolicitudesProvider', () => {
  it('consulta el resumen al montar y expone pendientes, noLeidas y cargando', async () => {
    montar();
    expect(texto()).toBe('0/0/true/ok');
    await vaciar();
    expect(resumenSolicitudes).toHaveBeenCalledTimes(1);
    expect(texto()).toBe('4/2/false/ok');
    expect(typeof ultimo.refrescar).toBe('function');
  });

  it('sondea cada 60 s (valor por defecto) y refleja los cambios', async () => {
    expect(INTERVALO_SOLICITUDES_MS).toBe(60_000);
    montar();
    await vaciar();
    expect(resumenSolicitudes).toHaveBeenCalledTimes(1);

    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 5, noLeidas: 3 });
    await avanzar(59_000);
    expect(resumenSolicitudes).toHaveBeenCalledTimes(1);
    await avanzar(1_000);
    expect(resumenSolicitudes).toHaveBeenCalledTimes(2);
    expect(texto()).toBe('5/3/false/ok');

    await avanzar(60_000);
    expect(resumenSolicitudes).toHaveBeenCalledTimes(3);
  });

  it('respeta un intervalo personalizado', async () => {
    montar({ intervaloMs: 1_000 });
    await vaciar();
    await avanzar(3_000);
    expect(resumenSolicitudes).toHaveBeenCalledTimes(4);
  });

  it('se pausa mientras la pestaña está oculta y no acumula consultas', async () => {
    montar();
    await vaciar();
    expect(resumenSolicitudes).toHaveBeenCalledTimes(1);

    fijarOculto(true);
    await avanzar(5 * 60_000);
    expect(resumenSolicitudes).toHaveBeenCalledTimes(1);
  });

  it('al volver a ser visible (visibilitychange) refresca de inmediato', async () => {
    montar();
    await vaciar();
    fijarOculto(true);
    await avanzar(2 * 60_000);
    expect(resumenSolicitudes).toHaveBeenCalledTimes(1);

    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 9, noLeidas: 9 });
    fijarOculto(false);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(resumenSolicitudes).toHaveBeenCalledTimes(2);
    expect(texto()).toBe('9/9/false/ok');
  });

  it('visibilitychange hacia «oculta» no consulta', async () => {
    montar();
    await vaciar();
    fijarOculto(true);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(resumenSolicitudes).toHaveBeenCalledTimes(1);
  });

  it('refresca al recuperar el foco de la ventana, pero no con la pestaña oculta', async () => {
    montar();
    await vaciar();

    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(resumenSolicitudes).toHaveBeenCalledTimes(2);

    fijarOculto(true);
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(resumenSolicitudes).toHaveBeenCalledTimes(2);
  });

  it('no lanza una segunda consulta mientras otra sigue en curso', async () => {
    let resolver;
    vi.mocked(resumenSolicitudes).mockReturnValue(new Promise((resolve) => (resolver = resolve)));
    montar();
    await vaciar();
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      ultimo.refrescar();
    });
    expect(resumenSolicitudes).toHaveBeenCalledTimes(1);

    await act(async () => resolver({ pendientes: 1, noLeidas: 1 }));
    expect(texto()).toBe('1/1/false/ok');
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(resumenSolicitudes).toHaveBeenCalledTimes(2);
  });

  it('refrescar() fuerza una consulta y actualiza los números', async () => {
    montar();
    await vaciar();
    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 0, noLeidas: 0 });
    await act(async () => {
      await ultimo.refrescar();
    });
    expect(texto()).toBe('0/0/false/ok');
  });

  it('si falla, no rompe: conserva los últimos números, expone el error y se recupera en el siguiente sondeo', async () => {
    montar();
    await vaciar();
    expect(texto()).toBe('4/2/false/ok');

    vi.mocked(resumenSolicitudes).mockRejectedValue(errorApi());
    await avanzar(60_000);
    expect(texto()).toBe('4/2/false/error');
    expect(ultimo.error.mensaje).toBe('Fallo del servidor');

    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 1, noLeidas: 0 });
    await avanzar(60_000);
    expect(texto()).toBe('1/0/false/ok');
  });

  it('si la primera consulta falla, deja de «cargar» y muestra ceros con error', async () => {
    vi.mocked(resumenSolicitudes).mockRejectedValue(errorApi(503));
    montar();
    await vaciar();
    expect(texto()).toBe('0/0/false/error');
  });

  it.each([undefined, null, {}, { pendientes: 'x', noLeidas: -3 }])('tolera una respuesta inesperada (%j) usando ceros', async (respuesta) => {
    vi.mocked(resumenSolicitudes).mockResolvedValue(respuesta);
    montar();
    await vaciar();
    expect(texto()).toBe('0/0/false/ok');
  });

  it('con habilitado={false} no consulta nada', async () => {
    montar({ habilitado: false });
    await avanzar(3 * 60_000);
    expect(resumenSolicitudes).not.toHaveBeenCalled();
    expect(texto()).toBe('0/0/false/ok');
  });

  it('al desmontar para el sondeo, quita los listeners y cancela la consulta en curso', async () => {
    let senal;
    vi.mocked(resumenSolicitudes).mockImplementation((config) => {
      senal = config.signal;
      return new Promise(() => {});
    });
    const { unmount } = montar();
    await vaciar();
    expect(senal.aborted).toBe(false);

    unmount();
    expect(senal.aborted).toBe(true);
    vi.mocked(resumenSolicitudes).mockClear();
    await avanzar(5 * 60_000);
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(resumenSolicitudes).not.toHaveBeenCalled();
  });

  it('useSolicitudes fuera del proveedor devuelve ceros y un refrescar inofensivo', async () => {
    render(<Sonda />);
    expect(texto()).toBe('0/0/false/ok');
    await expect(ultimo.refrescar()).resolves.toBeUndefined();
    expect(resumenSolicitudes).not.toHaveBeenCalled();
  });
});
