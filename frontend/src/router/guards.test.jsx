import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { renderConProviders, usuarioDePrueba } from '../test/utils';
import ProtectedRoute from './ProtectedRoute';
import SoloInvitados from './SoloInvitados';

function RutasPrivadas() {
  return (
    <Routes>
      <Route path="/login" element={<p>Pantalla de login</p>} />
      <Route path="/403" element={<p>Pantalla 403</p>} />
      <Route
        path="/cuenta/citas"
        element={
          <ProtectedRoute roles={['CLIENTE']}>
            <p>Mis citas</p>
          </ProtectedRoute>
        }
      />
      <Route
        path="/panel"
        element={
          <ProtectedRoute roles={['ADMIN_CLINICA', 'VETERINARIO']}>
            <p>Panel</p>
          </ProtectedRoute>
        }
      />
      <Route
        path="/cualquiera"
        element={
          <ProtectedRoute>
            <p>Solo con sesión</p>
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

describe('ProtectedRoute', () => {
  it('sin sesión redirige a /login?volver=<ruta> (con su query)', () => {
    renderConProviders(<RutasPrivadas />, { ruta: '/cuenta/citas?tab=historial' });
    expect(screen.getByText('Pantalla de login')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/login?volver=%2Fcuenta%2Fcitas%3Ftab%3Dhistorial');
  });

  it('mientras se verifica la sesión muestra un Spinner y no redirige', () => {
    renderConProviders(<RutasPrivadas />, { ruta: '/cuenta/citas', auth: { cargando: true } });
    expect(screen.getByRole('status')).toHaveTextContent(/verificando sesión/i);
    expect(screen.queryByText('Mis citas')).not.toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/cuenta/citas');
  });

  it('con el rol permitido muestra el contenido', () => {
    renderConProviders(<RutasPrivadas />, { ruta: '/cuenta/citas', usuario: usuarioDePrueba('CLIENTE') });
    expect(screen.getByText('Mis citas')).toBeInTheDocument();
  });

  it('con un rol ajeno redirige a /403', () => {
    renderConProviders(<RutasPrivadas />, { ruta: '/cuenta/citas', usuario: usuarioDePrueba('VETERINARIO') });
    expect(screen.getByText('Pantalla 403')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/403');
  });

  it.each(['ADMIN_CLINICA', 'VETERINARIO'])('el panel admite a %s y rechaza al cliente', (rol) => {
    const { unmount } = renderConProviders(<RutasPrivadas />, { ruta: '/panel', usuario: usuarioDePrueba(rol) });
    expect(screen.getByText('Panel')).toBeInTheDocument();
    unmount();

    renderConProviders(<RutasPrivadas />, { ruta: '/panel', usuario: usuarioDePrueba('CLIENTE') });
    expect(screen.getByText('Pantalla 403')).toBeInTheDocument();
  });

  it('sin `roles` basta con tener sesión', () => {
    renderConProviders(<RutasPrivadas />, { ruta: '/cualquiera', usuario: usuarioDePrueba('SUPER_ADMIN') });
    expect(screen.getByText('Solo con sesión')).toBeInTheDocument();
  });

  it('también funciona como ruta de diseño con <Outlet />', () => {
    renderConProviders(
      <Routes>
        <Route path="/login" element={<p>Pantalla de login</p>} />
        <Route element={<ProtectedRoute roles={['CLIENTE']} />}>
          <Route path="/cuenta/mascotas" element={<p>Mis mascotas</p>} />
        </Route>
      </Routes>,
      { ruta: '/cuenta/mascotas', usuario: usuarioDePrueba('CLIENTE') },
    );
    expect(screen.getByText('Mis mascotas')).toBeInTheDocument();
  });
});

function RutasInvitados() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <SoloInvitados>
            <p>Formulario de login</p>
          </SoloInvitados>
        }
      />
      <Route path="/cuenta/citas" element={<p>Inicio del cliente</p>} />
      <Route path="/panel/agenda" element={<p>Inicio del personal</p>} />
      <Route path="/superadmin/clinicas" element={<p>Inicio del super admin</p>} />
      <Route path="/c/patitas/reservar" element={<p>Reserva</p>} />
      <Route path="/" element={<p>Buscador</p>} />
    </Routes>
  );
}

describe('SoloInvitados', () => {
  it('sin sesión muestra el contenido (login)', () => {
    renderConProviders(<RutasInvitados />, { ruta: '/login' });
    expect(screen.getByText('Formulario de login')).toBeInTheDocument();
  });

  it.each([
    ['CLIENTE', 'Inicio del cliente'],
    ['ADMIN_CLINICA', 'Inicio del personal'],
    ['VETERINARIO', 'Inicio del personal'],
    ['SUPER_ADMIN', 'Inicio del super admin'],
  ])('con sesión de %s redirige a su inicio', (rol, texto) => {
    renderConProviders(<RutasInvitados />, { ruta: '/login', usuario: usuarioDePrueba(rol) });
    expect(screen.getByText(texto)).toBeInTheDocument();
  });

  it('con sesión respeta ?volver= si es una ruta interna segura', () => {
    renderConProviders(<RutasInvitados />, {
      ruta: '/login?volver=%2Fc%2Fpatitas%2Freservar',
      usuario: usuarioDePrueba('CLIENTE'),
    });
    expect(screen.getByText('Reserva')).toBeInTheDocument();
  });

  it('con sesión ignora un ?volver= externo', () => {
    renderConProviders(<RutasInvitados />, {
      ruta: '/login?volver=%2F%2Fevil.com',
      usuario: usuarioDePrueba('CLIENTE'),
    });
    expect(screen.getByText('Inicio del cliente')).toBeInTheDocument();
  });

  it('mientras se verifica la sesión muestra un Spinner', () => {
    renderConProviders(<RutasInvitados />, { ruta: '/login', auth: { cargando: true } });
    expect(screen.getByRole('status')).toHaveTextContent(/verificando sesión/i);
    expect(screen.queryByText('Formulario de login')).not.toBeInTheDocument();
  });
});
