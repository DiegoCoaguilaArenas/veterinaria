import { act, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CarritoProvider, useCarrito } from './CarritoProvider';

const producto = (id, extras = {}) => ({ id, nombre: `Producto ${id}`, precio: 10, stock: 5, imagenUrl: null, ...extras });
const CLAVE = (c) => `vetsaas_carrito_${c}`;

function montar(clinicaId = 'c1') {
  return renderHook(() => useCarrito(), {
    wrapper: ({ children }) => <CarritoProvider clinicaId={clinicaId}>{children}</CarritoProvider>,
  });
}

beforeEach(() => window.sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('CarritoProvider', () => {
  it('empieza vacío y agrega, cambia cantidades y quita', () => {
    const { result } = montar();
    expect(result.current.lineas).toEqual([]);
    expect(result.current.unidades).toBe(0);

    act(() => {
      result.current.agregar(producto('a'), 2);
      result.current.agregar(producto('b', { precio: 2.5 }));
    });
    expect(result.current.unidades).toBe(3);
    expect(result.current.total).toBe(22.5);

    act(() => result.current.cambiarCantidad('a', 4));
    expect(result.current.lineas.find((l) => l.productoId === 'a').cantidad).toBe(4);

    act(() => result.current.quitar('b'));
    expect(result.current.lineas.map((l) => l.productoId)).toEqual(['a']);

    act(() => result.current.vaciar());
    expect(result.current.lineas).toEqual([]);
  });

  it('agregar informa si la cantidad se recortó por el tope', () => {
    const { result } = montar();
    let respuesta;
    act(() => {
      respuesta = result.current.agregar(producto('a', { stock: 2 }), 5);
    });
    expect(respuesta).toEqual({ limitado: true });
    expect(result.current.lineas[0].cantidad).toBe(2);
  });

  it('se respalda en sessionStorage por clínica y se vacía de allí al quedar sin líneas', () => {
    const { result } = montar('c1');
    act(() => result.current.agregar(producto('a')));
    expect(JSON.parse(window.sessionStorage.getItem(CLAVE('c1')))).toHaveLength(1);
    expect(window.sessionStorage.getItem(CLAVE('c2'))).toBeNull();

    act(() => result.current.vaciar());
    expect(window.sessionStorage.getItem(CLAVE('c1'))).toBeNull();
  });

  it('recupera el carrito guardado al montar (sobrevive a recargar la pestaña)', () => {
    window.sessionStorage.setItem(
      CLAVE('c1'),
      JSON.stringify([{ productoId: 'a', nombre: 'Collar', precio: 9.9, stock: 4, cantidad: 2, imagenUrl: '/img' }]),
    );
    const { result } = montar('c1');
    expect(result.current.lineas).toEqual([{ productoId: 'a', nombre: 'Collar', precio: 9.9, stock: 4, cantidad: 2, imagenUrl: '/img' }]);
    expect(result.current.unidades).toBe(2);
  });

  it('ignora contenido guardado manipulado o dañado', () => {
    window.sessionStorage.setItem(
      CLAVE('c1'),
      JSON.stringify([
        { productoId: 'ok', nombre: 'Bueno', precio: 1, cantidad: 1 },
        { productoId: 5, nombre: 'Mal id', precio: 1, cantidad: 1 },
        { productoId: 'x', nombre: 'Precio raro', precio: 'abc', cantidad: 1 },
        { productoId: 'y', nombre: 'Cantidad 0', precio: 1, cantidad: 0 },
        { productoId: 'z', nombre: 'Cantidad decimal', precio: 1, cantidad: 1.5 },
        null,
      ]),
    );
    expect(montar('c1').result.current.lineas.map((l) => l.productoId)).toEqual(['ok']);

    window.sessionStorage.setItem(CLAVE('c2'), '{no es json');
    expect(montar('c2').result.current.lineas).toEqual([]);

    window.sessionStorage.setItem(CLAVE('c3'), JSON.stringify({ no: 'array' }));
    expect(montar('c3').result.current.lineas).toEqual([]);
  });

  it('cada clínica tiene su propio carrito y al cambiar de clínica se carga el de esa', () => {
    window.sessionStorage.setItem(CLAVE('c2'), JSON.stringify([{ productoId: 'otra', nombre: 'De c2', precio: 3, cantidad: 1 }]));
    let clinica = 'c1';
    const { result, rerender } = renderHook(() => useCarrito(), {
      wrapper: ({ children }) => <CarritoProvider clinicaId={clinica}>{children}</CarritoProvider>,
    });
    act(() => result.current.agregar(producto('a')));
    clinica = 'c2';
    rerender();
    expect(result.current.lineas.map((l) => l.productoId)).toEqual(['otra']);
    clinica = 'c1';
    rerender();
    expect(result.current.lineas.map((l) => l.productoId)).toEqual(['a']);
  });

  it('sigue funcionando si sessionStorage lanza (modo privado)', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    const { result } = montar();
    act(() => result.current.agregar(producto('a')));
    expect(result.current.lineas).toHaveLength(1);
  });

  it('sincronizar corrige el carrito con el catálogo y devuelve los avisos', () => {
    const { result } = montar();
    act(() => {
      result.current.agregar(producto('a'), 4);
      result.current.agregar(producto('b'), 1);
    });
    let avisos;
    act(() => {
      avisos = result.current.sincronizar([producto('a', { stock: 2 }), producto('b', { stock: 0 })]);
    });
    expect(avisos.map((a) => a.motivo).sort()).toEqual(['agotado', 'stock']);
    expect(result.current.lineas.map((l) => [l.productoId, l.cantidad])).toEqual([['a', 2]]);
  });

  it('sincronizar sin cambios no modifica el carrito', () => {
    const { result } = montar();
    act(() => result.current.agregar(producto('a')));
    const antes = result.current.lineas;
    act(() => {
      result.current.sincronizar([producto('a')]);
    });
    expect(result.current.lineas).toBe(antes);
  });

  it('sin clinicaId no guarda nada', () => {
    const { result } = montar(null);
    act(() => result.current.agregar(producto('a')));
    expect(window.sessionStorage.length).toBe(0);
  });

  it('useCarrito fuera del proveedor lanza un error claro', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    function Sonda() {
      useCarrito();
      return null;
    }
    expect(() => render(<Sonda />)).toThrow(/CarritoProvider/);
  });
});
