import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGeolocalizacion } from '../../hooks/useGeolocalizacion';
import { listarAdopcionesPublicas } from '../../services/adopcionService';
import { tarjeta } from '../../test/adopcion';
import { errorApi, pagina } from '../../test/tienda';
import { renderConProviders } from '../../test/utils';
import CatalogoAdopcion from './CatalogoAdopcion';

vi.mock('../../services/adopcionService');
vi.mock('../../hooks/useGeolocalizacion', () => ({ useGeolocalizacion: vi.fn() }));

const solicitar = vi.fn();
const geo = (estado = 'inactivo', extras = {}) => vi.mocked(useGeolocalizacion).mockReturnValue({ estado, coords: null, error: null, solicitar, ...extras });
const montar = (props = {}) => renderConProviders(<CatalogoAdopcion {...props} />);
const llamada = (esperada) => expect(listarAdopcionesPublicas).toHaveBeenLastCalledWith(esperada, expect.anything());

beforeEach(() => {
  solicitar.mockReset();
  geo();
  vi.mocked(listarAdopcionesPublicas).mockReset().mockResolvedValue(pagina([tarjeta('a', { nombre: 'Rocky' }), tarjeta('b', { nombre: 'Michi', especie: 'GATO', especieNombre: 'Gato' })]));
});

describe('CatalogoAdopcion: lista', () => {
  it('muestra carga y luego las mascotas con su clínica', async () => {
    montar();
    expect(screen.getByText('Cargando mascotas…')).toBeInTheDocument();
    const lista = await screen.findByRole('list', { name: 'Mascotas en adopción' });
    expect(within(lista).getByRole('link', { name: 'Rocky' })).toBeInTheDocument();
    expect(within(lista).getByRole('link', { name: 'Michi' })).toBeInTheDocument();
    expect(within(lista).getAllByText(/Patitas Felices/)).toHaveLength(2);
    llamada({ limite: 12, pagina: 1 });
  });

  it('sin mascotas muestra el estado vacío', async () => {
    vi.mocked(listarAdopcionesPublicas).mockResolvedValue(pagina([]));
    montar();
    expect(await screen.findByText('Por ahora no hay mascotas en adopción')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quitar filtros' })).not.toBeInTheDocument();
  });

  it('si falla muestra el error con reintento', async () => {
    vi.mocked(listarAdopcionesPublicas).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    const { user } = montar();
    expect(await screen.findByText('No pudimos cargar las mascotas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByRole('list', { name: 'Mascotas en adopción' })).toBeInTheDocument();
  });

  it('pagina el catálogo', async () => {
    vi.mocked(listarAdopcionesPublicas).mockResolvedValue(pagina([tarjeta('a')], { total: 30, paginas: 3, limite: 12 }));
    const { user } = montar();
    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => llamada({ limite: 12, pagina: 2 }));
  });

  it.each(['CLASICA', 'EDITORIAL', 'MOSAICO'])('se pinta con la variante %s', async (variante) => {
    montar({ variante });
    expect(await screen.findByRole('list', { name: 'Mascotas en adopción' })).toBeInTheDocument();
  });
});

describe('CatalogoAdopcion: filtros', () => {
  it('filtra por especie, tamaño y sexo y vuelve a la página 1', async () => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Mascotas en adopción' });
    await user.selectOptions(screen.getByLabelText('Especie'), 'GATO');
    await waitFor(() => llamada({ limite: 12, pagina: 1, especie: 'GATO' }));
    await user.selectOptions(screen.getByLabelText('Tamaño'), 'GRANDE');
    await user.selectOptions(screen.getByLabelText('Sexo'), 'HEMBRA');
    await waitFor(() => llamada({ limite: 12, pagina: 1, especie: 'GATO', tamano: 'GRANDE', sexo: 'HEMBRA' }));
  });

  it('sin resultados con filtros ofrece quitarlos', async () => {
    vi.mocked(listarAdopcionesPublicas).mockResolvedValueOnce(pagina([tarjeta('a')])).mockResolvedValue(pagina([]));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Mascotas en adopción' });
    await user.selectOptions(screen.getByLabelText('Especie'), 'AVE');
    expect(await screen.findByText('No encontramos mascotas con esos filtros')).toBeInTheDocument();
    vi.mocked(listarAdopcionesPublicas).mockResolvedValue(pagina([tarjeta('a')]));
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await screen.findByRole('list', { name: 'Mascotas en adopción' })).toBeInTheDocument();
    expect(screen.getByLabelText('Especie')).toHaveValue('');
  });

  it('con clinicaId limita a esa clínica, oculta «Cerca de mí» y el nombre de la clínica', async () => {
    montar({ clinicaId: 'clinica-1' });
    await screen.findByRole('list', { name: 'Mascotas en adopción' });
    llamada({ limite: 12, pagina: 1, clinicaId: 'clinica-1' });
    expect(screen.queryByRole('button', { name: 'Cerca de mí' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Patitas Felices/)).not.toBeInTheDocument();
  });

  it('el vacío de una clínica explica que no tiene mascotas ahora', async () => {
    vi.mocked(listarAdopcionesPublicas).mockResolvedValue(pagina([]));
    montar({ clinicaId: 'clinica-1' });
    expect(await screen.findByText(/no tiene mascotas esperando un hogar/)).toBeInTheDocument();
  });
});

describe('CatalogoAdopcion: cerca de mí', () => {
  it('no pide la ubicación hasta que se pulsa el botón', async () => {
    montar();
    await screen.findByRole('list', { name: 'Mascotas en adopción' });
    expect(solicitar).not.toHaveBeenCalled();
  });

  it('al pulsar pide la ubicación; con coordenadas ordena por cercanía (lat y lng juntos)', async () => {
    geo('ok', { coords: { lat: -12.12, lng: -77.03 } });
    const { user } = montar();
    await screen.findByRole('list', { name: 'Mascotas en adopción' });
    await user.click(screen.getByRole('button', { name: 'Cerca de mí' }));
    expect(solicitar).toHaveBeenCalledTimes(1);
    await waitFor(() => llamada({ limite: 12, pagina: 1, lat: -12.12, lng: -77.03 }));
    expect(screen.getByRole('button', { name: 'Ordenadas por cercanía' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/no se guarda/)).toBeInTheDocument();
  });

  it('pulsarlo otra vez quita el orden por cercanía', async () => {
    geo('ok', { coords: { lat: -12.12, lng: -77.03 } });
    const { user } = montar();
    await screen.findByRole('list', { name: 'Mascotas en adopción' });
    await user.click(screen.getByRole('button', { name: 'Cerca de mí' }));
    await user.click(await screen.findByRole('button', { name: 'Ordenadas por cercanía' }));
    await waitFor(() => llamada({ limite: 12, pagina: 1 }));
  });

  it('si el permiso se deniega avisa y sigue mostrando el catálogo', async () => {
    geo('denegado', { error: { codigo: 'DENEGADO', mensaje: 'No tienes permiso de ubicación activo.' } });
    const { user } = montar();
    await screen.findByRole('list', { name: 'Mascotas en adopción' });
    await user.click(screen.getByRole('button', { name: 'Cerca de mí' }));
    expect(await screen.findByText('No tienes permiso de ubicación activo.')).toBeInTheDocument();
    llamada({ limite: 12, pagina: 1 });
  });
});
