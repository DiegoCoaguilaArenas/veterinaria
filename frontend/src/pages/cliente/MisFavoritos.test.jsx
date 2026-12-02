import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FavoritosProvider } from '../../context/FavoritosProvider';
import { agregarFavorito, listarFavoritos, quitarFavorito } from '../../services/favoritoService';
import { errorApi } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import MisFavoritos from './MisFavoritos';

vi.mock('../../services/favoritoService');

const clinica = (id, nombre, slug) => ({ id, nombre, slug, direccion: `Dirección de ${nombre}`, telefono: null, logoUrl: null, logoArchivoUrl: null, plantilla: 'CLASICA', colorPrimario: '#0F766E', colorSecundario: '#F59E0B' });
const A = clinica('a', 'Patitas Felices', 'patitas-felices');
const B = clinica('b', 'Wasi Mascotas', 'wasi-mascotas');

const montar = () =>
  renderConProviders(
    <FavoritosProvider>
      <MisFavoritos />
    </FavoritosProvider>,
    { usuario: usuarioDePrueba('CLIENTE'), ruta: '/cuenta/favoritos' },
  );

beforeEach(() => {
  vi.mocked(listarFavoritos).mockReset().mockResolvedValue([B, A]);
  vi.mocked(agregarFavorito).mockReset().mockResolvedValue(A);
  vi.mocked(quitarFavorito).mockReset().mockResolvedValue(undefined);
});

describe('MisFavoritos', () => {
  it('muestra carga y luego las clínicas favoritas (la más reciente primero) con enlace a su ficha', async () => {
    montar();
    expect(screen.getByText('Cargando tus clínicas favoritas…')).toBeInTheDocument();
    const lista = await screen.findByRole('list', { name: 'Mis clínicas favoritas' });
    expect(within(lista).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Wasi Mascotas', 'Patitas Felices']);
    expect(within(lista).getByRole('link', { name: /Ver clínica Wasi Mascotas/ })).toHaveAttribute('href', '/c/wasi-mascotas');
    expect(screen.getByRole('heading', { level: 1, name: 'Mis favoritas' })).toBeInTheDocument();
  });

  it('cada tarjeta trae el corazón marcado', async () => {
    montar();
    await screen.findByRole('list', { name: 'Mis clínicas favoritas' });
    expect(screen.getByRole('button', { name: 'Quitar Wasi Mascotas de mis favoritas' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('quitar una la saca al instante de la lista', async () => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Mis clínicas favoritas' });
    await user.click(screen.getByRole('button', { name: 'Quitar Wasi Mascotas de mis favoritas' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Wasi Mascotas' })).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Patitas Felices' })).toBeInTheDocument();
    expect(quitarFavorito).toHaveBeenCalledWith('b');
  });

  it('si quitar falla la clínica vuelve a la lista', async () => {
    vi.mocked(quitarFavorito).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Se cayó'));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Mis clínicas favoritas' });
    await user.click(screen.getByRole('button', { name: 'Quitar Wasi Mascotas de mis favoritas' }));
    expect(await screen.findByText('Se cayó')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Wasi Mascotas' })).toBeInTheDocument();
  });

  it('sin favoritas invita a buscar una clínica', async () => {
    vi.mocked(listarFavoritos).mockResolvedValue([]);
    montar();
    expect(await screen.findByText('Aún no tienes clínicas favoritas')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Buscar una clínica' })).toHaveAttribute('href', '/');
  });

  it('si falla la carga muestra el error con reintento', async () => {
    vi.mocked(listarFavoritos).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    const { user } = montar();
    expect(await screen.findByText('No pudimos cargar tus favoritas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByRole('list', { name: 'Mis clínicas favoritas' })).toBeInTheDocument();
  });
});
