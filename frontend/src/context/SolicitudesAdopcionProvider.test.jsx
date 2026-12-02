import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resumenSolicitudesAdopcion } from '../services/solicitudAdopcionService';
import { INTERVALO_ADOPCION_MS, SolicitudesAdopcionProvider, useSolicitudesAdopcion } from './SolicitudesAdopcionProvider';

vi.mock('../services/solicitudAdopcionService');

let ultimo;
function Sonda() {
  ultimo = useSolicitudesAdopcion();
  return (
    <p data-testid="sonda">
      {ultimo.pendientes}/{ultimo.noLeidas}/{String(ultimo.cargando)}/{ultimo.error ? 'error' : 'ok'}
    </p>
  );
}

const montar = (props = {}) =>
  render(
    <SolicitudesAdopcionProvider {...props}>
      <Sonda />
    </SolicitudesAdopcionProvider>,
  );

const texto = () => screen.getByTestId('sonda').textContent;
const errorApi = () => ({ response: { status: 500, data: { message: 'Fallo del servidor', error: { code: 'ERROR_INTERNO' } } } });
const vaciar = () => act(async () => {});
const avanzar = (ms) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

let oculto = false;
beforeEach(() => {
  vi.useFakeTimers();
  oculto = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => oculto });
  // El backend responde `noLeidas`.
  vi.mocked(resumenSolicitudesAdopcion).mockReset().mockResolvedValue({ pendientes: 4, noLeidas: 2 });
});
afterEach(() => {
  vi.useRealTimers();
  delete document.hidden;
});

describe('SolicitudesAdopcionProvider', () => {
  it('consulta el resumen al montar y expone pendientes, noLeidas y cargando', async () => {
    montar();
    expect(texto()).toBe('0/0/true/ok');
    await vaciar();
    expect(resumenSolicitudesAdopcion).toHaveBeenCalledTimes(1);
    expect(texto()).toBe('4/2/false/ok');
    expect(typeof ultimo.refrescar).toBe('function');
  });

  it('sondea cada 60 s y refleja los cambios', async () => {
    expect(INTERVALO_ADOPCION_MS).toBe(60_000);
    montar();
    await vaciar();
    vi.mocked(resumenSolicitudesAdopcion).mockResolvedValue({ pendientes: 5, noLeidas: 3 });
    await avanzar(59_000);
    expect(resumenSolicitudesAdopcion).toHaveBeenCalledTimes(1);
    await avanzar(1_000);
    expect(resumenSolicitudesAdopcion).toHaveBeenCalledTimes(2);
    expect(texto()).toBe('5/3/false/ok');
  });

  it('pasa la señal de cancelación a la consulta', async () => {
    montar();
    await vaciar();
    expect(resumenSolicitudesAdopcion).toHaveBeenCalledWith({ signal: expect.any(AbortSignal) });
  });

  it('con habilitado={false} (sin bandeja) no consulta nada', async () => {
    montar({ habilitado: false });
    await avanzar(180_000);
    expect(resumenSolicitudesAdopcion).not.toHaveBeenCalled();
    expect(texto()).toBe('0/0/false/ok');
  });

  it('un fallo conserva los últimos números y expone el error', async () => {
    montar({ intervaloMs: 1_000 });
    await vaciar();
    vi.mocked(resumenSolicitudesAdopcion).mockRejectedValue(errorApi());
    await avanzar(1_000);
    expect(texto()).toBe('4/2/false/error');
  });

  it('en pestaña oculta no sondea y al volver refresca', async () => {
    montar({ intervaloMs: 1_000 });
    await vaciar();
    oculto = true;
    await avanzar(5_000);
    expect(resumenSolicitudesAdopcion).toHaveBeenCalledTimes(1);
    oculto = false;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(resumenSolicitudesAdopcion).toHaveBeenCalledTimes(2);
  });

  it('refrescar() consulta en el momento (p. ej. tras aprobar una solicitud)', async () => {
    montar();
    await vaciar();
    vi.mocked(resumenSolicitudesAdopcion).mockResolvedValue({ pendientes: 0, noLeidas: 0 });
    await act(async () => {
      await ultimo.refrescar();
    });
    expect(texto()).toBe('0/0/false/ok');
  });

  it('valores no numéricos o negativos cuentan como 0', async () => {
    vi.mocked(resumenSolicitudesAdopcion).mockResolvedValue({ pendientes: -3, noLeidas: 'x' });
    montar();
    await vaciar();
    expect(texto()).toBe('0/0/false/ok');
  });

  it('fuera de un proveedor devuelve ceros y un refrescar inofensivo (no lanza)', async () => {
    render(<Sonda />);
    expect(texto()).toBe('0/0/false/ok');
    await expect(ultimo.refrescar()).resolves.toBeUndefined();
    expect(resumenSolicitudesAdopcion).not.toHaveBeenCalled();
  });

  it('al desmontar cancela la consulta en curso y deja de sondear', async () => {
    let senal;
    vi.mocked(resumenSolicitudesAdopcion).mockImplementation(({ signal }) => {
      senal = signal;
      return new Promise(() => {});
    });
    const { unmount } = montar({ intervaloMs: 1_000 });
    await vaciar();
    unmount();
    expect(senal.aborted).toBe(true);
    await avanzar(5_000);
    expect(resumenSolicitudesAdopcion).toHaveBeenCalledTimes(1);
  });
});

describe('SolicitudesAdopcionProvider: vencidas (mejora C2)', () => {
  it('expone cuántas solicitudes están vencidas (el servidor manda «vencidas»)', async () => {
    vi.mocked(resumenSolicitudesAdopcion).mockResolvedValue({ pendientes: 4, noLeidas: 2, vencidas: 3 });
    render(
      <SolicitudesAdopcionProvider>
        <SondaVencidas />
      </SolicitudesAdopcionProvider>,
    );
    await vaciar();
    expect(screen.getByTestId('vencidas').textContent).toBe('3');
  });

  it('fuera de un proveedor devuelve 0 vencidas', () => {
    render(<SondaVencidas />);
    expect(screen.getByTestId('vencidas').textContent).toBe('0');
  });
});

function SondaVencidas() {
  const { vencidas } = useSolicitudesAdopcion();
  return <p data-testid="vencidas">{vencidas}</p>;
}
