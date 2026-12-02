import { describe, expect, it } from 'vitest';
import {
  MAX_CANTIDAD_ITEM,
  MAX_ITEMS_PEDIDO,
  agregar,
  aPayloadDePedido,
  cambiarCantidad,
  lineaDe,
  quitar,
  sincronizar,
  textoAviso,
  tope,
  total,
  totalEnCentimos,
  unidades,
  validarPedido,
} from './carrito';

const producto = (id, extras = {}) => ({ id, nombre: `Producto ${id}`, precio: 10, stock: 5, imagenUrl: null, ...extras });

describe('carrito: agregar', () => {
  it('agrega una línea nueva con los datos del producto', () => {
    const { lineas, limitado } = agregar([], producto('a', { precio: '12.50', imagenUrl: '/img' }));
    expect(limitado).toBe(false);
    expect(lineas).toEqual([{ productoId: 'a', nombre: 'Producto a', precio: 12.5, imagenUrl: '/img', stock: 5, cantidad: 1 }]);
  });

  it('suma a una línea existente y respeta el stock', () => {
    let r = agregar([], producto('a', { stock: 3 }), 2);
    r = agregar(r.lineas, producto('a', { stock: 3 }), 2);
    expect(r.lineas[0].cantidad).toBe(3);
    expect(r.limitado).toBe(true);
  });

  it('nunca supera el tope de 20 unidades aunque haya más stock', () => {
    const { lineas, limitado } = agregar([], producto('a', { stock: 500 }), 99);
    expect(lineas[0].cantidad).toBe(MAX_CANTIDAD_ITEM);
    expect(limitado).toBe(true);
  });

  it('no agrega un producto agotado y avisa con limitado', () => {
    const previo = [lineaDe(producto('b'), 1)];
    const r = agregar(previo, producto('a', { stock: 0 }));
    expect(r.lineas).toBe(previo);
    expect(r.limitado).toBe(true);
  });

  it('no admite más de 20 productos distintos, pero sí seguir sumando a uno existente', () => {
    const lleno = Array.from({ length: MAX_ITEMS_PEDIDO }, (_, i) => lineaDe(producto(`p${i}`), 1));
    expect(agregar(lleno, producto('nuevo'))).toEqual({ lineas: lleno, limitado: true });
    expect(agregar(lleno, producto('p0')).lineas.find((l) => l.productoId === 'p0').cantidad).toBe(2);
  });

  it('una cantidad inválida o menor que 1 se toma como 1', () => {
    expect(agregar([], producto('a'), 0).lineas[0].cantidad).toBe(1);
    expect(agregar([], producto('a'), 'x').lineas[0].cantidad).toBe(1);
    expect(agregar([], producto('a'), 2.9).lineas[0].cantidad).toBe(2);
  });
});

describe('carrito: cambiarCantidad y quitar', () => {
  const base = [lineaDe(producto('a', { stock: 4 }), 2), lineaDe(producto('b'), 1)];

  it('fija la cantidad dentro del tope de la línea', () => {
    expect(cambiarCantidad(base, 'a', 3)[0].cantidad).toBe(3);
    expect(cambiarCantidad(base, 'a', 10)[0].cantidad).toBe(4);
  });

  it('una cantidad menor que 1 quita la línea', () => {
    expect(cambiarCantidad(base, 'a', 0).map((l) => l.productoId)).toEqual(['b']);
    expect(cambiarCantidad(base, 'a', -3).map((l) => l.productoId)).toEqual(['b']);
  });

  it('quitar elimina solo esa línea', () => {
    expect(quitar(base, 'b').map((l) => l.productoId)).toEqual(['a']);
  });

  it('tope: el menor entre 20 y el stock (nunca negativo)', () => {
    expect(tope({ stock: 7 })).toBe(7);
    expect(tope({ stock: 100 })).toBe(20);
    expect(tope({ stock: -2 })).toBe(0);
    expect(tope({ stock: 'x' })).toBe(0);
  });
});

describe('carrito: totales', () => {
  it('suma en céntimos enteros sin errores de coma flotante', () => {
    const lineas = [lineaDe(producto('a', { precio: 0.1 }), 3), lineaDe(producto('b', { precio: 0.2 }), 1)];
    expect(totalEnCentimos(lineas)).toBe(50);
    expect(total(lineas)).toBe(0.5);
  });

  it('cuenta las unidades', () => {
    expect(unidades([lineaDe(producto('a'), 2), lineaDe(producto('b'), 3)])).toBe(5);
    expect(unidades([])).toBe(0);
  });
});

describe('carrito: sincronizar con el catálogo vigente', () => {
  it('actualiza nombre, precio y stock y avisa del cambio de precio', () => {
    const { lineas, avisos } = sincronizar([lineaDe(producto('a'), 2)], [producto('a', { nombre: 'Nuevo', precio: 15 })]);
    expect(lineas[0]).toMatchObject({ nombre: 'Nuevo', precio: 15, cantidad: 2 });
    expect(avisos).toEqual([{ productoId: 'a', nombre: 'Nuevo', motivo: 'precio' }]);
  });

  it('recorta la cantidad al stock vigente', () => {
    const { lineas, avisos } = sincronizar([lineaDe(producto('a'), 5)], [producto('a', { stock: 2 })]);
    expect(lineas[0].cantidad).toBe(2);
    expect(avisos).toEqual([{ productoId: 'a', nombre: 'Producto a', motivo: 'stock', disponible: 2 }]);
  });

  it('quita lo agotado', () => {
    const { lineas, avisos } = sincronizar([lineaDe(producto('a'), 1)], [producto('a', { stock: 0 })]);
    expect(lineas).toEqual([]);
    expect(avisos[0].motivo).toBe('agotado');
  });

  it('conserva las líneas que el catálogo cargado (otra página) no contiene', () => {
    const linea = lineaDe(producto('z'), 1);
    expect(sincronizar([linea], [producto('a')]).lineas).toEqual([linea]);
  });

  it('quita las que se sabe que ya no existen (idsConsultados)', () => {
    const { lineas, avisos } = sincronizar([lineaDe(producto('z'), 1)], [], ['z']);
    expect(lineas).toEqual([]);
    expect(avisos).toEqual([{ productoId: 'z', nombre: 'Producto z', motivo: 'no-disponible' }]);
  });

  it('sin cambios no genera avisos', () => {
    const l = lineaDe(producto('a'), 2);
    expect(sincronizar([l], [producto('a')]).avisos).toEqual([]);
  });
});

describe('carrito: textoAviso', () => {
  it.each([
    [{ motivo: 'agotado', nombre: 'X' }, 'se agotó'],
    [{ motivo: 'no-disponible', nombre: 'X' }, 'ya no está disponible'],
    [{ motivo: 'stock', nombre: 'X', disponible: 2 }, 'solo quedan 2'],
    [{ motivo: 'precio', nombre: 'X' }, 'cambió: revisa el total'],
    [{ motivo: 'otro', nombre: 'X' }, '«X» cambió.'],
  ])('%j', (aviso, fragmento) => {
    expect(textoAviso(aviso)).toContain(fragmento);
  });
});

describe('carrito: payload y validación', () => {
  const lineas = [lineaDe(producto('a'), 2), lineaDe(producto('b'), 1)];

  it('el payload solo lleva producto y cantidad (nunca precio ni total ni clinicaId)', () => {
    expect(aPayloadDePedido(lineas)).toEqual({
      items: [
        { productoId: 'a', cantidad: 2 },
        { productoId: 'b', cantidad: 1 },
      ],
    });
  });

  it('incluye nota (recortada) y método de pago solo si vienen', () => {
    const p = aPayloadDePedido(lineas, { nota: '  paso a las 5  ', metodoPago: 'YAPE_PLIN' });
    expect(p.notaCliente).toBe('paso a las 5');
    expect(p.metodoPago).toBe('YAPE_PLIN');
    expect(aPayloadDePedido(lineas, { nota: '   ' })).not.toHaveProperty('notaCliente');
  });

  it('validarPedido detecta carrito vacío, cantidades fuera de stock y nota demasiado larga', () => {
    expect(validarPedido([])).toMatch(/al menos un producto/);
    expect(validarPedido([{ ...lineas[0], cantidad: 9 }])).toMatch(/cantidades/);
    expect(validarPedido([{ ...lineas[0], cantidad: 0 }])).toMatch(/cantidades/);
    expect(validarPedido(lineas, { nota: 'x'.repeat(501) })).toMatch(/500/);
    expect(validarPedido(Array.from({ length: 21 }, (_, i) => lineaDe(producto(`p${i}`), 1)))).toMatch(/20 productos/);
    expect(validarPedido(lineas, { nota: 'ok' })).toBeNull();
  });
});
