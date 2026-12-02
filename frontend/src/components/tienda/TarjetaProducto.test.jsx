import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import TarjetaProducto, { disponibilidad } from './TarjetaProducto';

const PRODUCTO = {
  id: 'p1',
  nombre: 'Collar reflectante',
  descripcion: 'Ajustable, para perros medianos.',
  precio: 19.9,
  stock: 12,
  categoria: 'ACCESORIO',
  categoriaNombre: 'Accesorios',
  imagenUrl: '/public/clinicas/c1/productos/p1/imagen?v=1',
};

const montar = (props = {}) => render(<ul><TarjetaProducto producto={PRODUCTO} {...props} /></ul>);

describe('disponibilidad', () => {
  it.each([
    [0, { agotado: true, pocas: false, texto: 'Agotado' }],
    [-3, { agotado: true, pocas: false, texto: 'Agotado' }],
    [undefined, { agotado: true, pocas: false, texto: 'Agotado' }],
    [1, { agotado: false, pocas: true, texto: 'Última unidad' }],
    [3, { agotado: false, pocas: true, texto: 'Últimas 3 unidades' }],
    [5, { agotado: false, pocas: true, texto: 'Últimas 5 unidades' }],
    [6, { agotado: false, pocas: false, texto: '' }],
  ])('stock %s', (stock, esperado) => {
    expect(disponibilidad(stock)).toEqual(esperado);
  });
});

describe('TarjetaProducto', () => {
  it('muestra nombre, categoría, descripción y precio, y agrega el producto al pulsar', async () => {
    const onAgregar = vi.fn();
    montar({ onAgregar });
    expect(screen.getByRole('heading', { name: 'Collar reflectante' })).toBeInTheDocument();
    expect(screen.getByText('Accesorios')).toBeInTheDocument();
    expect(screen.getByText(/Ajustable, para perros medianos/)).toBeInTheDocument();
    expect(screen.getByText(/19[,.]90/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Agregar Collar reflectante al pedido' }));
    expect(onAgregar).toHaveBeenCalledWith(PRODUCTO);
  });

  it('un producto agotado no se puede agregar y lo dice con texto', () => {
    montar({ producto: { ...PRODUCTO, stock: 0 } });
    expect(screen.getByText('Agotado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Collar reflectante: agotado' })).toBeDisabled();
  });

  it('avisa «Últimas unidades» con poco stock pero deja agregar', () => {
    montar({ producto: { ...PRODUCTO, stock: 3 } });
    expect(screen.getByText('Últimas 3 unidades')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Agregar Collar reflectante/ })).toBeEnabled();
  });

  it('indica cuántas unidades hay en el pedido y deshabilita al llegar al stock', () => {
    montar({ producto: { ...PRODUCTO, stock: 3 }, enCarrito: 3 });
    expect(screen.getByText('En tu pedido: 3')).toBeInTheDocument();
    const boton = screen.getByRole('button', { name: 'Collar reflectante: ya agregaste el máximo' });
    expect(boton).toBeDisabled();
    expect(boton).toHaveTextContent('En tu pedido');
  });

  it('el tope de 20 también aplica con mucho stock', () => {
    montar({ producto: { ...PRODUCTO, stock: 100 }, enCarrito: 20 });
    expect(screen.getByRole('button', { name: /ya agregaste el máximo/ })).toBeDisabled();
  });

  it.each(['CLASICA', 'EDITORIAL', 'MOSAICO', 'DESCONOCIDA'])('se pinta con la variante %s', (variante) => {
    montar({ variante });
    expect(screen.getByRole('heading', { name: 'Collar reflectante' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Agregar/ })).toBeInTheDocument();
  });

  it('sin imagen o con una ruta no admitida muestra el recuadro de respaldo (sin <img>)', () => {
    const { container } = montar({ producto: { ...PRODUCTO, imagenUrl: 'https://malo.test/x.png' } });
    expect(container.querySelector('img')).toBeNull();
  });

  it('si la imagen falla al cargar cae al recuadro de respaldo', () => {
    const { container } = montar();
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    img.dispatchEvent(new Event('error'));
    return vi.waitFor(() => expect(container.querySelector('img')).toBeNull());
  });
});
