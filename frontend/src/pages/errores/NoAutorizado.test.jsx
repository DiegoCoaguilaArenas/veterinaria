import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import NoAutorizado from './NoAutorizado';

function Rutas() {
  return (
    <Routes>
      <Route path="/403" element={<NoAutorizado />} />
      <Route path="/" element={<p>Buscador</p>} />
      <Route path="/cuenta/citas" element={<p>Mis citas</p>} />
      <Route path="/panel/agenda" element={<p>Agenda</p>} />
      <Route path="/superadmin/clinicas" element={<p>Clínicas</p>} />
    </Routes>
  );
}

describe('NoAutorizado (403)', () => {
  it('explica el problema con un único h1 y no culpa al usuario', () => {
    renderConProviders(<Rutas />, { ruta: '/403', usuario: usuarioDePrueba('CLIENTE') });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Acceso no autorizado' })).toBeInTheDocument();
    expect(screen.getByText(/No tienes permiso para ver esta página/)).toBeInTheDocument();
    expect(document.title).toBe('Acceso no autorizado · Clinipet');
  });

  it.each([
    ['CLIENTE', '/cuenta/citas', 'Mis citas'],
    ['ADMIN_CLINICA', '/panel/agenda', 'Agenda'],
    ['VETERINARIO', '/panel/agenda', 'Agenda'],
    ['SUPER_ADMIN', '/superadmin/clinicas', 'Clínicas'],
  ])('«Ir a mi inicio» lleva al inicio de %s', async (rol, destino, texto) => {
    const { user } = renderConProviders(<Rutas />, { ruta: '/403', usuario: usuarioDePrueba(rol) });
    expect(screen.getByRole('link', { name: 'Ir a mi inicio' })).toHaveAttribute('href', destino);
    await user.click(screen.getByRole('link', { name: 'Ir a mi inicio' }));
    expect(screen.getByText(texto)).toBeInTheDocument();
  });

  it('«Cerrar sesión» llama a logout del contexto', async () => {
    const { user, auth } = renderConProviders(<Rutas />, { ruta: '/403', usuario: usuarioDePrueba('VETERINARIO') });
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(auth.logout).toHaveBeenCalledTimes(1);
  });

  it('sin sesión solo ofrece volver al buscador (no hay sesión que cerrar)', () => {
    renderConProviders(<Rutas />, { ruta: '/403' });
    expect(screen.getByRole('link', { name: 'Ir a mi inicio' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument();
  });
});
