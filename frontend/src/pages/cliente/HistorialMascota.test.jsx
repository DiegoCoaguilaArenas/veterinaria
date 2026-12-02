import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { historialMascota } from '../../services/historiaService';
import { obtenerMascota } from '../../services/mascotaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import HistorialMascota from './HistorialMascota';

vi.mock('../../services/mascotaService');
vi.mock('../../services/historiaService');

const errorApi = (status, code, message) => ({
  response: { status, data: { success: false, message, error: { code } } },
});

const MASCOTA = { id: 'm1', nombre: 'Firulais', especie: 'Perro', raza: 'Labrador', fechaNacimiento: null };

const entrada = {
  id: 'h1',
  citaId: 'c1',
  diagnostico: 'Otitis leve en el oído derecho',
  receta: 'Gotas óticas cada 12 horas',
  observaciones: null,
  createdAt: '2026-11-01T15:00:00.000Z',
  updatedAt: '2026-11-01T15:00:00.000Z',
  editableHasta: '2026-11-04T15:00:00.000Z',
  cita: {
    id: 'c1',
    fechaHora: '2026-11-01T15:00:00.000Z',
    estado: 'COMPLETADA',
    clinica: { id: 'cl1', nombre: 'Patitas Felices' },
    servicio: { id: 's1', nombre: 'Consulta general', nombreIcono: 'Stethoscope' },
    veterinario: { id: 'v1', nombre: 'Ana Vet' },
  },
};

function montar(ruta = '/cuenta/mascotas/m1/historial') {
  return renderConProviders(
    <Routes>
      <Route path="/cuenta/mascotas/:id/historial" element={<HistorialMascota />} />
    </Routes>,
    { usuario: usuarioDePrueba('CLIENTE'), ruta },
  );
}

beforeEach(() => {
  vi.mocked(obtenerMascota).mockResolvedValue(MASCOTA);
  vi.mocked(historialMascota).mockResolvedValue({ data: [entrada], meta: { total: 1 } });
});

describe('HistorialMascota', () => {
  it('muestra el título, el nombre de la mascota y sus diagnósticos', async () => {
    montar();

    expect(screen.getByRole('heading', { level: 1, name: 'Historial clínico' })).toBeInTheDocument();
    expect(await screen.findByText('Diagnósticos y recetas de Firulais.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Firulais/ })).toHaveTextContent('Perro · Labrador');
    expect(await screen.findByText('Otitis leve en el oído derecho')).toBeInTheDocument();
    expect(screen.getByText('Gotas óticas cada 12 horas')).toBeInTheDocument();
    expect(obtenerMascota).toHaveBeenCalledWith('m1', expect.objectContaining({ signal: expect.anything() }));
    expect(historialMascota).toHaveBeenCalledWith('m1', expect.objectContaining({ signal: expect.anything() }));
  });

  it('mientras carga muestra el estado de carga del historial', () => {
    vi.mocked(historialMascota).mockReturnValue(new Promise(() => {}));
    montar();
    expect(screen.getByRole('status', { name: 'Cargando historial' })).toBeInTheDocument();
  });

  it('sin diagnósticos muestra el estado vacío', async () => {
    vi.mocked(historialMascota).mockResolvedValue({ data: [], meta: { total: 0 } });
    montar();
    expect(await screen.findByText('Sin consultas anteriores')).toBeInTheDocument();
  });

  it('un error al cargar el historial se muestra con reintento', async () => {
    vi.mocked(historialMascota).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Servidor caído'));
    const { user } = montar();

    expect(await screen.findByText('Servidor caído')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByText('Otitis leve en el oído derecho')).toBeInTheDocument();
  });

  it('una mascota que no existe o no es suya (404) explica el problema y no pide el historial', async () => {
    vi.mocked(obtenerMascota).mockRejectedValue(errorApi(404, 'MASCOTA_NO_ENCONTRADA', 'La mascota no existe'));
    montar();

    expect(await screen.findByText('No encontramos a esa mascota')).toBeInTheDocument();
    expect(screen.getByText('No existe o no es una de tus mascotas.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /reintentar/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Otitis leve en el oído derecho')).not.toBeInTheDocument();
  });

  it('otro error al cargar la mascota permite reintentar', async () => {
    vi.mocked(obtenerMascota).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Servidor caído'));
    const { user } = montar();

    expect(await screen.findByText('No pudimos cargar a la mascota')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByText('Diagnósticos y recetas de Firulais.')).toBeInTheDocument();
  });

  it('tiene un enlace de vuelta a Mis mascotas', () => {
    montar();
    expect(screen.getByRole('link', { name: 'Volver a Mis mascotas' })).toHaveAttribute('href', '/cuenta/mascotas');
  });
});
