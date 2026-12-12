import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { io } from 'socket.io-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderConProviders, usuarioDePrueba } from '../test/utils';
import ClienteLayout from './ClienteLayout';

vi.mock('socket.io-client', async () => {
  const { crearIoFalso } = await import('../test/socketFalso');
  return { io: crearIoFalso() };
});

beforeEach(() => io.reiniciar());

function montar(ruta = '/cuenta/citas') {
  return renderConProviders(
    <Routes>
      <Route path="/cuenta" element={<ClienteLayout />}>
        <Route path="citas" element={<h1>Mis citas (página)</h1>} />
        <Route path="password" element={<h1>Contraseña (página)</h1>} />
      </Route>
    </Routes>,
    { usuario: usuarioDePrueba('CLIENTE', { nombre: 'Rosa Cliente' }), ruta },
  );
}

const hrefs = (nav) => Array.from(nav.querySelectorAll('a')).map((a) => a.getAttribute('href'));

describe('ClienteLayout', () => {
  it('las pestañas de la cuenta (desde lg) incluyen Resumen, Mis citas, Mis mascotas, Mis pedidos, Mis adopciones, Favoritas y Contraseña', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Mis citas (página)' });
    const nav = screen.getByRole('navigation', { name: 'Mi cuenta' });
    expect(hrefs(nav)).toEqual(['/cuenta', '/cuenta/citas', '/cuenta/mascotas', '/cuenta/pedidos', '/cuenta/adopciones', '/cuenta/favoritos', '/cuenta/password']);
    expect(within(nav).getByRole('link', { name: 'Contraseña' })).toBeInTheDocument();
    expect(screen.getByText('Rosa Cliente')).toBeInTheDocument();
  });

  it('la barra móvil tiene 6 elementos (Buscar, Mis citas, Mascotas, Pedidos, Adopción, Salir) y no lleva Contraseña', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Mis citas (página)' });
    const barra = screen.getByRole('navigation', { name: 'Navegación móvil' });
    expect(barra.querySelectorAll('a, button')).toHaveLength(6);
    expect(hrefs(barra)).toEqual(['/clinicas', '/cuenta/citas', '/cuenta/mascotas', '/cuenta/pedidos', '/cuenta/adopciones']);
    expect(within(barra).getByRole('button', { name: 'Salir' })).toBeInTheDocument();
  });

  it('en móvil «Favoritas» es un enlace solo con icono en la cabecera (nombre accesible, 44 px), fuera de las dos barras', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Mis citas (página)' });
    const enlaces = screen.getAllByRole('link', { name: 'Favoritas' });
    expect(enlaces).toHaveLength(2); // la barra superior (md+) y la cabecera móvil
    const enCabecera = within(screen.getByRole('navigation', { name: 'Cuenta' })).getByRole('link', { name: 'Favoritas' });
    expect(enCabecera).toHaveAttribute('href', '/cuenta/favoritos');
    expect(enCabecera.closest('header')).not.toBeNull();
    expect(enCabecera.className).toContain('lg:hidden');
    expect(enCabecera.className).toContain('min-h-[44px]');
    expect(enCabecera).toHaveTextContent(''); // solo icono
    // No ocupa un sitio de la barra inferior (se queda en 6 elementos).
    expect(within(screen.getByRole('navigation', { name: 'Navegación móvil' })).queryByRole('link', { name: 'Favoritas' })).not.toBeInTheDocument();
  });

  it('en móvil «Contraseña» es un enlace de la cabecera, fuera de las dos barras', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Mis citas (página)' });
    const enlaces = screen.getAllByRole('link', { name: 'Contraseña' });
    expect(enlaces).toHaveLength(2); // el de la barra superior (md+) y el de la cabecera móvil
    const enCabecera = within(screen.getByRole('navigation', { name: 'Cuenta' })).getByRole('link', { name: 'Contraseña' });
    expect(enCabecera).toHaveAttribute('href', '/cuenta/password');
    expect(enCabecera.closest('header')).not.toBeNull();
    expect(enCabecera.className).toContain('lg:hidden');
    expect(enCabecera.className).toContain('min-h-[44px]');
  });

  it('el enlace «Contraseña» lleva a /cuenta/password y se marca como activo', async () => {
    const { user } = montar();
    await screen.findByRole('heading', { name: 'Mis citas (página)' });

    await user.click(screen.getAllByRole('link', { name: 'Contraseña' })[0]);

    expect(await screen.findByRole('heading', { name: 'Contraseña (página)' })).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/cuenta/password');
    for (const enlace of screen.getAllByRole('link', { name: 'Contraseña' })) {
      expect(enlace).toHaveAttribute('aria-current', 'page');
    }
  });

  it('«Salir» (barra superior o móvil) cierra la sesión', async () => {
    const { user, auth } = montar();
    await screen.findByRole('heading', { name: 'Mis citas (página)' });
    const botones = screen.getAllByRole('button', { name: 'Salir' });
    expect(botones).toHaveLength(2);
    await user.click(botones[1]);
    expect(auth.logout).toHaveBeenCalledTimes(1);
  });

  it('monta el asistente (sin clínica) y no abre el socket hasta abrirlo', async () => {
    const { user } = montar();
    const boton = await screen.findByRole('button', { name: 'Abrir asistente' });
    expect(io).not.toHaveBeenCalled();

    await user.click(boton);
    expect(io).toHaveBeenCalledTimes(1);
    expect(io.ultimoSocket().opciones.auth.clinicaSlug).toBeUndefined();
  });

  it('el botón del asistente va después de la barra inferior y por encima de ella (bottom-20)', async () => {
    montar();
    const boton = await screen.findByRole('button', { name: 'Abrir asistente' });
    const barra = screen.getByRole('navigation', { name: 'Navegación móvil' });
    expect(barra.compareDocumentPosition(boton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(boton.className).toContain('bottom-20');
    expect(boton.className).toContain('lg:bottom-6');
    expect(barra.contains(boton)).toBe(false);
  });
});
