import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSolicitudesAdopcion } from '../../context/SolicitudesAdopcionProvider';
import { AnuncioSolicitudesAdopcion, InsigniaSolicitudesAdopcion, etiquetaSolicitudesAdopcion } from './InsigniaAdopcion';

vi.mock('../../context/SolicitudesAdopcionProvider', () => ({ useSolicitudesAdopcion: vi.fn() }));

const fijar = (noLeidas, cargando = false) => vi.mocked(useSolicitudesAdopcion).mockReturnValue({ noLeidas, cargando, pendientes: noLeidas });

beforeEach(() => vi.mocked(useSolicitudesAdopcion).mockReset());

describe('etiquetaSolicitudesAdopcion', () => {
  it('añade «N sin leer» solo si hay', () => {
    expect(etiquetaSolicitudesAdopcion(0)).toBe('Solicitudes de adopción');
    expect(etiquetaSolicitudesAdopcion(3)).toBe('Solicitudes de adopción, 3 sin leer');
  });
});

describe('InsigniaSolicitudesAdopcion', () => {
  it('no se pinta sin pedidos sin leer', () => {
    fijar(0);
    render(<InsigniaSolicitudesAdopcion />);
    expect(screen.queryByTestId('insignia-adopcion')).not.toBeInTheDocument();
  });

  it('muestra el número (oculto para lectores: el aria-label del enlace ya lo dice) y «99+» si es grande', () => {
    fijar(7);
    const { rerender } = render(<InsigniaSolicitudesAdopcion />);
    expect(screen.getByTestId('insignia-adopcion')).toHaveTextContent('7');
    expect(screen.getByTestId('insignia-adopcion')).toHaveAttribute('aria-hidden', 'true');
    fijar(150);
    rerender(<InsigniaSolicitudesAdopcion />);
    expect(screen.getByTestId('insignia-adopcion')).toHaveTextContent('99+');
  });
});

describe('AnuncioSolicitudesAdopcion', () => {
  const anuncio = () => screen.getByTestId('anuncio-adopcion');

  it('no anuncia la primera lectura', () => {
    fijar(3);
    render(<AnuncioSolicitudesAdopcion />);
    expect(anuncio()).toBeEmptyDOMElement();
  });

  it('anuncia solo cuando el número SUBE (singular y plural) y se vacía al bajar', () => {
    fijar(0);
    const { rerender } = render(<AnuncioSolicitudesAdopcion />);
    fijar(1);
    rerender(<AnuncioSolicitudesAdopcion />);
    expect(anuncio()).toHaveTextContent('Tienes 1 solicitud de adopción nueva sin leer.');
    fijar(4);
    rerender(<AnuncioSolicitudesAdopcion />);
    expect(anuncio()).toHaveTextContent('Tienes 4 solicitudes de adopción sin leer.');
    fijar(2);
    rerender(<AnuncioSolicitudesAdopcion />);
    expect(anuncio()).toBeEmptyDOMElement();
    fijar(5);
    rerender(<AnuncioSolicitudesAdopcion />);
    expect(anuncio()).toHaveTextContent('Tienes 5 solicitudes de adopción sin leer.');
  });

  it('mientras carga no anuncia nada ni toma la primera lectura', () => {
    fijar(0, true);
    const { rerender } = render(<AnuncioSolicitudesAdopcion />);
    fijar(2, false); // primera lectura real: no se anuncia
    rerender(<AnuncioSolicitudesAdopcion />);
    expect(anuncio()).toBeEmptyDOMElement();
  });

  it('es una región viva educada', () => {
    fijar(0);
    render(<AnuncioSolicitudesAdopcion />);
    expect(anuncio()).toHaveAttribute('aria-live', 'polite');
    expect(anuncio()).toHaveAttribute('role', 'status');
  });
});
