import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import PestanasClinica, { pestanasDe } from './PestanasClinica';

const montar = (ruta, { slug = 'patitas-felices', usuario = null } = {}) =>
  renderConProviders(<PestanasClinica slug={slug} />, { ruta, usuario });

describe('pestanasDe', () => {
  it('Inicio, Recomendaciones, Productos, Adopción y Solicitar cita con rutas bajo /c/:slug', () => {
    expect(pestanasDe('mi-clinica').map(({ clave, to, etiqueta }) => ({ clave, to, etiqueta }))).toEqual([
      { clave: 'info', to: '/c/mi-clinica', etiqueta: 'Inicio' },
      { clave: 'consejos', to: '/c/mi-clinica/consejos', etiqueta: 'Recomendaciones' },
      { clave: 'tienda', to: '/c/mi-clinica/tienda', etiqueta: 'Productos' },
      { clave: 'adopcion', to: '/c/mi-clinica/adopcion', etiqueta: 'Adopción' },
      { clave: 'reservar', to: '/c/mi-clinica/reservar', etiqueta: 'Solicitar cita' },
    ]);
  });

  it('para un cliente suma «Mis citas» y «Mis mascotas» (su cuenta)', () => {
    expect(pestanasDe('mi-clinica', { cliente: true }).slice(5).map(({ to, etiqueta }) => ({ to, etiqueta }))).toEqual([
      { to: '/cuenta/citas', etiqueta: 'Mis citas' },
      { to: '/cuenta/mascotas', etiqueta: 'Mis mascotas' },
    ]);
  });
});

describe('PestanasClinica', () => {
  it('es una navegación con enlaces (no role=tab)', () => {
    montar('/c/patitas-felices');
    expect(screen.getByRole('navigation', { name: 'Secciones de la clínica' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Inicio' })).toHaveAttribute('href', '/c/patitas-felices');
    expect(screen.getByRole('link', { name: 'Recomendaciones' })).toHaveAttribute('href', '/c/patitas-felices/consejos');
    expect(screen.getByRole('link', { name: 'Productos' })).toHaveAttribute('href', '/c/patitas-felices/tienda');
    expect(screen.getByRole('link', { name: 'Adopción' })).toHaveAttribute('href', '/c/patitas-felices/adopcion');
    expect(screen.getByRole('link', { name: 'Solicitar cita' })).toHaveAttribute('href', '/c/patitas-felices/reservar');
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it('«Mis citas» y «Mis mascotas» solo aparecen para un cliente con sesión', () => {
    const { unmount } = montar('/c/patitas-felices');
    expect(screen.queryByRole('link', { name: 'Mis citas' })).not.toBeInTheDocument();
    unmount();

    montar('/c/patitas-felices', { usuario: usuarioDePrueba('CLIENTE') });
    expect(screen.getByRole('link', { name: 'Mis citas' })).toHaveAttribute('href', '/cuenta/citas');
    expect(screen.getByRole('link', { name: 'Mis mascotas' })).toHaveAttribute('href', '/cuenta/mascotas');
  });

  it('en la ficha solo «Inicio» es la actual', () => {
    montar('/c/patitas-felices');
    expect(screen.getByRole('link', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Productos' })).not.toHaveAttribute('aria-current');
  });

  it('en la tienda solo «Productos» es la actual (Inicio usa `end`)', () => {
    montar('/c/patitas-felices/tienda');
    expect(screen.getByRole('link', { name: 'Productos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Inicio' })).not.toHaveAttribute('aria-current');
  });

  it('en los consejos solo «Recomendaciones» es la actual', () => {
    montar('/c/patitas-felices/consejos');
    expect(screen.getByRole('link', { name: 'Recomendaciones' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Inicio' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Adopción' })).not.toHaveAttribute('aria-current');
  });

  it('sin slug no pinta nada', () => {
    const { container } = montar('/', { slug: '' });
    expect(container.querySelector('nav')).toBeNull();
  });
});
