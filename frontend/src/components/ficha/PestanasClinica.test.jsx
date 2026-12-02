import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import PestanasClinica, { pestanasDe } from './PestanasClinica';

const montar = (ruta, slug = 'patitas-felices') =>
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <PestanasClinica slug={slug} />
    </MemoryRouter>,
  );

describe('pestanasDe', () => {
  it('Información, Tienda, Adopción y Consejos con rutas bajo /c/:slug', () => {
    expect(pestanasDe('mi-clinica').map(({ clave, to, etiqueta }) => ({ clave, to, etiqueta }))).toEqual([
      { clave: 'info', to: '/c/mi-clinica', etiqueta: 'Información' },
      { clave: 'tienda', to: '/c/mi-clinica/tienda', etiqueta: 'Tienda' },
      { clave: 'adopcion', to: '/c/mi-clinica/adopcion', etiqueta: 'Adopción' },
      { clave: 'consejos', to: '/c/mi-clinica/consejos', etiqueta: 'Consejos' },
    ]);
  });
});

describe('PestanasClinica', () => {
  it('es una navegación con enlaces (no role=tab)', () => {
    montar('/c/patitas-felices');
    const nav = screen.getByRole('navigation', { name: 'Secciones de la clínica' });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Información' })).toHaveAttribute('href', '/c/patitas-felices');
    expect(screen.getByRole('link', { name: 'Tienda' })).toHaveAttribute('href', '/c/patitas-felices/tienda');
    expect(screen.getByRole('link', { name: 'Adopción' })).toHaveAttribute('href', '/c/patitas-felices/adopcion');
    expect(screen.getByRole('link', { name: 'Consejos' })).toHaveAttribute('href', '/c/patitas-felices/consejos');
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it('en la ficha solo «Información» es la actual', () => {
    montar('/c/patitas-felices');
    expect(screen.getByRole('link', { name: 'Información' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Tienda' })).not.toHaveAttribute('aria-current');
  });

  it('en la tienda solo «Tienda» es la actual (Información usa `end`)', () => {
    montar('/c/patitas-felices/tienda');
    expect(screen.getByRole('link', { name: 'Tienda' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Información' })).not.toHaveAttribute('aria-current');
  });

  it('en los consejos solo «Consejos» es la actual', () => {
    montar('/c/patitas-felices/consejos');
    expect(screen.getByRole('link', { name: 'Consejos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Información' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Adopción' })).not.toHaveAttribute('aria-current');
  });

  it('sin slug no pinta nada', () => {
    const { container } = montar('/', '');
    expect(container).toBeEmptyDOMElement();
  });
});
