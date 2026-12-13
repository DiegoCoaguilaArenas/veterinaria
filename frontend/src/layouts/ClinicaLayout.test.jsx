import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { io } from 'socket.io-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FavoritosProvider } from '../context/FavoritosProvider';
import { obtenerClinicaPorSlug } from '../services/clinicaService';
import { agregarFavorito, listarFavoritos } from '../services/favoritoService';
import { renderConProviders, usuarioDePrueba } from '../test/utils';
import ClinicaLayout from './ClinicaLayout';

vi.mock('../services/clinicaService');
vi.mock('../services/resenaService');
vi.mock('../services/favoritoService');
vi.mock('socket.io-client', async () => {
  const { crearIoFalso } = await import('../test/socketFalso');
  return { io: crearIoFalso() };
});

const CLINICA = {
  id: 'clinica-1',
  nombre: 'Patitas Felices',
  slug: 'patitas-felices',
  logoUrl: null,
  colorPrimario: '#0F766E',
  colorSecundario: '#F59E0B',
  plantilla: 'MOSAICO', // con la marca de la clínica en la cabecera (la plantilla Consultorio usa la de la plataforma)
};

function montar({ usuario = usuarioDePrueba('CLIENTE'), ruta = '/c/patitas-felices' } = {}) {
  return renderConProviders(
    <FavoritosProvider>
      <Routes>
        <Route path="/c/:slug" element={<ClinicaLayout />}>
          <Route index element={<h1>Ficha (página)</h1>} />
        </Route>
      </Routes>
    </FavoritosProvider>,
    { usuario, ruta },
  );
}

beforeEach(() => {
  io.reiniciar();
  vi.mocked(obtenerClinicaPorSlug).mockResolvedValue(CLINICA);
  vi.mocked(listarFavoritos).mockReset().mockResolvedValue([]);
  vi.mocked(agregarFavorito).mockReset().mockResolvedValue(CLINICA);
});

describe('ClinicaLayout: cabecera según la plantilla', () => {
  it('la plantilla Consultorio (CLASICA) usa la cabecera de la plataforma y el pie; las otras, la de marca de la clínica', async () => {
    vi.mocked(obtenerClinicaPorSlug).mockResolvedValue({ ...CLINICA, plantilla: 'CLASICA' });
    const { unmount } = montar({ usuario: null });
    await screen.findByRole('heading', { name: 'Ficha (página)' });
    expect(screen.getByRole('navigation', { name: 'Secciones' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Explora' })).toBeInTheDocument();
    unmount();

    vi.mocked(obtenerClinicaPorSlug).mockResolvedValue(CLINICA);
    montar({ usuario: null });
    await screen.findByRole('heading', { name: 'Ficha (página)' });
    expect(screen.queryByRole('navigation', { name: 'Secciones' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Explora' })).not.toBeInTheDocument();
  });
});

describe('ClinicaLayout: corazón de favoritas (mejora C4)', () => {
  it('un cliente ve el corazón en la cabecera y guarda la clínica', async () => {
    const { user } = montar();
    await screen.findByRole('heading', { name: 'Ficha (página)' });
    await user.click(await screen.findByRole('button', { name: 'Guardar Patitas Felices en mis favoritas' }));
    await waitFor(() => expect(agregarFavorito).toHaveBeenCalledWith('clinica-1'));
    expect(await screen.findByRole('button', { name: 'Quitar Patitas Felices de mis favoritas' })).toHaveAttribute('aria-pressed', 'true');
  });

  it.each(['ADMIN_CLINICA', null])('para %s la cabecera no tiene corazón', async (rol) => {
    montar({ usuario: rol ? usuarioDePrueba(rol) : null });
    await screen.findByRole('heading', { name: 'Ficha (página)' });
    expect(screen.queryByRole('button', { name: /favoritas/ })).not.toBeInTheDocument();
  });
});

describe('ClinicaLayout: asistente de chat', () => {
  it('monta el asistente con el slug de la URL y no conecta hasta abrirlo', async () => {
    const { user } = montar();
    await screen.findByRole('heading', { name: 'Ficha (página)' });
    const boton = await screen.findByRole('button', { name: 'Abrir asistente' });
    expect(io).not.toHaveBeenCalled();

    await user.click(boton);
    expect(io).toHaveBeenCalledTimes(1);
    expect(io.ultimoSocket().opciones.auth.clinicaSlug).toBe('patitas-felices');
  });

  it('otra clínica en la URL → otro slug en el chat', async () => {
    vi.mocked(obtenerClinicaPorSlug).mockResolvedValue({ ...CLINICA, slug: 'huellitas', nombre: 'Huellitas' });
    const { user } = montar({ ruta: '/c/huellitas' });
    await user.click(await screen.findByRole('button', { name: 'Abrir asistente' }));
    expect(io.ultimoSocket().opciones.auth.clinicaSlug).toBe('huellitas');
  });

  it('un visitante sin sesión no ve el asistente', async () => {
    montar({ usuario: null });
    await screen.findByRole('heading', { name: 'Ficha (página)' });
    expect(screen.queryByRole('button', { name: 'Abrir asistente' })).not.toBeInTheDocument();
    expect(io).not.toHaveBeenCalled();
  });
});
