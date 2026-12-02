import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { renderConProviders } from '../../test/utils';
import NoEncontrado from './NoEncontrado';

function Rutas() {
  return (
    <Routes>
      <Route path="/" element={<p>Buscador de clínicas</p>} />
      <Route path="*" element={<NoEncontrado />} />
    </Routes>
  );
}

describe('NoEncontrado (404)', () => {
  it('muestra el aviso con un único h1 y título de documento', () => {
    renderConProviders(<Rutas />, { ruta: '/esta/ruta/no/existe' });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Página no encontrada' })).toBeInTheDocument();
    expect(document.title).toBe('Página no encontrada · Clinipet');
  });

  it('«Ir al buscador» vuelve a la página principal', async () => {
    const { user } = renderConProviders(<Rutas />, { ruta: '/esta/ruta/no/existe' });
    await user.click(screen.getByRole('link', { name: 'Ir al buscador' }));
    expect(screen.getByText('Buscador de clínicas')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/');
  });

  it('se ve igual con sesión iniciada y no ofrece cerrar sesión', () => {
    renderConProviders(<Rutas />, { ruta: '/nada', usuario: { id: 'u', rol: 'CLIENTE' } });
    expect(screen.getByRole('link', { name: 'Ir al buscador' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: /Cerrar sesión/ })).not.toBeInTheDocument();
  });
});
