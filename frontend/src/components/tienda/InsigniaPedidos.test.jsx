import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePedidos } from '../../context/PedidosProvider';
import { AnuncioPedidos, InsigniaPedidos, etiquetaPedidos } from './InsigniaPedidos';

vi.mock('../../context/PedidosProvider', () => ({ usePedidos: vi.fn() }));

const fijar = (noLeidas, cargando = false) => vi.mocked(usePedidos).mockReturnValue({ noLeidas, cargando, pendientes: noLeidas });

beforeEach(() => vi.mocked(usePedidos).mockReset());

describe('etiquetaPedidos', () => {
  it('añade «N sin leer» solo si hay', () => {
    expect(etiquetaPedidos(0)).toBe('Pedidos');
    expect(etiquetaPedidos(3)).toBe('Pedidos, 3 sin leer');
  });
});

describe('InsigniaPedidos', () => {
  it('no se pinta sin pedidos sin leer', () => {
    fijar(0);
    render(<InsigniaPedidos />);
    expect(screen.queryByTestId('insignia-pedidos')).not.toBeInTheDocument();
  });

  it('muestra el número (oculto para lectores: el aria-label del enlace ya lo dice) y «99+» si es grande', () => {
    fijar(7);
    const { rerender } = render(<InsigniaPedidos />);
    expect(screen.getByTestId('insignia-pedidos')).toHaveTextContent('7');
    expect(screen.getByTestId('insignia-pedidos')).toHaveAttribute('aria-hidden', 'true');
    fijar(150);
    rerender(<InsigniaPedidos />);
    expect(screen.getByTestId('insignia-pedidos')).toHaveTextContent('99+');
  });
});

describe('AnuncioPedidos', () => {
  const anuncio = () => screen.getByTestId('anuncio-pedidos');

  it('no anuncia la primera lectura', () => {
    fijar(3);
    render(<AnuncioPedidos />);
    expect(anuncio()).toBeEmptyDOMElement();
  });

  it('anuncia solo cuando el número SUBE (singular y plural) y se vacía al bajar', () => {
    fijar(0);
    const { rerender } = render(<AnuncioPedidos />);
    fijar(1);
    rerender(<AnuncioPedidos />);
    expect(anuncio()).toHaveTextContent('Tienes 1 pedido nuevo sin leer.');
    fijar(4);
    rerender(<AnuncioPedidos />);
    expect(anuncio()).toHaveTextContent('Tienes 4 pedidos sin leer.');
    fijar(2);
    rerender(<AnuncioPedidos />);
    expect(anuncio()).toBeEmptyDOMElement();
    fijar(5);
    rerender(<AnuncioPedidos />);
    expect(anuncio()).toHaveTextContent('Tienes 5 pedidos sin leer.');
  });

  it('mientras carga no anuncia nada ni toma la primera lectura', () => {
    fijar(0, true);
    const { rerender } = render(<AnuncioPedidos />);
    fijar(2, false); // primera lectura real: no se anuncia
    rerender(<AnuncioPedidos />);
    expect(anuncio()).toBeEmptyDOMElement();
  });

  it('es una región viva educada', () => {
    fijar(0);
    render(<AnuncioPedidos />);
    expect(anuncio()).toHaveAttribute('aria-live', 'polite');
    expect(anuncio()).toHaveAttribute('role', 'status');
  });
});
