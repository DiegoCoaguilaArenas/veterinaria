import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resumenPedidos } from '../services/pedidoService';
import { INTERVALO_PEDIDOS_MS, PedidosProvider, usePedidos } from './PedidosProvider';

vi.mock('../services/pedidoService');

let ultimo;
function Sonda() {
  ultimo = usePedidos();
  return (
    <p data-testid="sonda">
      {ultimo.pendientes}/{ultimo.noLeidas}/{String(ultimo.cargando)}/{ultimo.error ? 'error' : 'ok'}
    </p>
  );
}

const montar = (props = {}) =>
  render(
    <PedidosProvider {...props}>
      <Sonda />
    </PedidosProvider>,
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
  // El backend responde `noLeidos` (masculino): el contador lo admite.
  vi.mocked(resumenPedidos).mockReset().mockResolvedValue({ pendientes: 4, noLeidos: 2 });
});
afterEach(() => {
  vi.useRealTimers();
  delete document.hidden;
});

describe('PedidosProvider', () => {
  it('consulta el resumen al montar y expone pendientes, noLeidas y cargando', async () => {
    montar();
    expect(texto()).toBe('0/0/true/ok');
    await vaciar();
    expect(resumenPedidos).toHaveBeenCalledTimes(1);
    expect(texto()).toBe('4/2/false/ok');
    expect(typeof ultimo.refrescar).toBe('function');
  });

  it('sondea cada 60 s y refleja los cambios', async () => {
    expect(INTERVALO_PEDIDOS_MS).toBe(60_000);
    montar();
    await vaciar();
    vi.mocked(resumenPedidos).mockResolvedValue({ pendientes: 5, noLeidos: 3 });
    await avanzar(59_000);
    expect(resumenPedidos).toHaveBeenCalledTimes(1);
    await avanzar(1_000);
    expect(resumenPedidos).toHaveBeenCalledTimes(2);
    expect(texto()).toBe('5/3/false/ok');
  });

  it('pasa la señal de cancelación a la consulta', async () => {
    montar();
    await vaciar();
    expect(resumenPedidos).toHaveBeenCalledWith({ signal: expect.any(AbortSignal) });
  });

  it('con habilitado={false} (veterinario) no consulta nada', async () => {
    montar({ habilitado: false });
    await avanzar(180_000);
    expect(resumenPedidos).not.toHaveBeenCalled();
    expect(texto()).toBe('0/0/false/ok');
  });

  it('un fallo conserva los últimos números y expone el error', async () => {
    montar({ intervaloMs: 1_000 });
    await vaciar();
    vi.mocked(resumenPedidos).mockRejectedValue(errorApi());
    await avanzar(1_000);
    expect(texto()).toBe('4/2/false/error');
  });

  it('en pestaña oculta no sondea y al volver refresca', async () => {
    montar({ intervaloMs: 1_000 });
    await vaciar();
    oculto = true;
    await avanzar(5_000);
    expect(resumenPedidos).toHaveBeenCalledTimes(1);
    oculto = false;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(resumenPedidos).toHaveBeenCalledTimes(2);
  });

  it('refrescar() consulta en el momento (p. ej. tras confirmar un pedido)', async () => {
    montar();
    await vaciar();
    vi.mocked(resumenPedidos).mockResolvedValue({ pendientes: 0, noLeidos: 0 });
    await act(async () => {
      await ultimo.refrescar();
    });
    expect(texto()).toBe('0/0/false/ok');
  });

  it('valores no numéricos o negativos cuentan como 0', async () => {
    vi.mocked(resumenPedidos).mockResolvedValue({ pendientes: -3, noLeidos: 'x' });
    montar();
    await vaciar();
    expect(texto()).toBe('0/0/false/ok');
  });

  it('fuera de un proveedor devuelve ceros y un refrescar inofensivo (no lanza)', async () => {
    render(<Sonda />);
    expect(texto()).toBe('0/0/false/ok');
    await expect(ultimo.refrescar()).resolves.toBeUndefined();
    expect(resumenPedidos).not.toHaveBeenCalled();
  });

  it('al desmontar cancela la consulta en curso y deja de sondear', async () => {
    let senal;
    vi.mocked(resumenPedidos).mockImplementation(({ signal }) => {
      senal = signal;
      return new Promise(() => {});
    });
    const { unmount } = montar({ intervaloMs: 1_000 });
    await vaciar();
    unmount();
    expect(senal.aborted).toBe(true);
    await avanzar(5_000);
    expect(resumenPedidos).toHaveBeenCalledTimes(1);
  });
});

describe('PedidosProvider: vencidos (mejora C2)', () => {
  it('expone cuántos pedidos están vencidos (0 si el servidor no lo manda o manda algo inválido)', async () => {
    vi.mocked(resumenPedidos).mockResolvedValue({ pendientes: 4, noLeidos: 2, vencidos: 3 });
    const { unmount } = render(
      <PedidosProvider>
        <Sonda2 />
      </PedidosProvider>,
    );
    await vaciar();
    expect(screen.getByTestId('vencidos').textContent).toBe('3');
    unmount();

    vi.mocked(resumenPedidos).mockResolvedValue({ pendientes: 4, noLeidos: 2 });
    render(
      <PedidosProvider>
        <Sonda2 />
      </PedidosProvider>,
    );
    await vaciar();
    expect(screen.getByTestId('vencidos').textContent).toBe('0');
  });

  it('fuera de un proveedor devuelve 0 vencidos', () => {
    render(<Sonda2 />);
    expect(screen.getByTestId('vencidos').textContent).toBe('0');
  });
});

function Sonda2() {
  const { vencidos } = usePedidos();
  return <p data-testid="vencidos">{vencidos}</p>;
}
