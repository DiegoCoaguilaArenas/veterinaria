import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agregarFavorito, listarFavoritos, quitarFavorito } from '../services/favoritoService';
import { errorApi } from '../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../test/utils';
import { FavoritosProvider, useFavoritos } from './FavoritosProvider';

vi.mock('../services/favoritoService');

const A = { id: 'a', nombre: 'Patitas Felices', slug: 'patitas-felices', direccion: 'Av. Larco 1', telefono: null, logoUrl: null, logoArchivoUrl: null, plantilla: 'CLASICA', colorPrimario: '#0F766E', colorSecundario: '#F59E0B' };
const B = { ...A, id: 'b', nombre: 'Wasi Mascotas', slug: 'wasi-mascotas' };

let ultimo;
function Sonda() {
  ultimo = useFavoritos();
  return (
    <p data-testid="sonda">
      {String(ultimo.disponible)}/{ultimo.lista.map((c) => c.id).join(',')}/{String(ultimo.cargando)}/{ultimo.error ? 'error' : 'ok'}
    </p>
  );
}

const montar = (usuario = usuarioDePrueba('CLIENTE')) =>
  renderConProviders(
    <FavoritosProvider>
      <Sonda />
    </FavoritosProvider>,
    { usuario },
  );
const texto = () => screen.getByTestId('sonda').textContent;

beforeEach(() => {
  vi.mocked(listarFavoritos).mockReset().mockResolvedValue([A]);
  vi.mocked(agregarFavorito).mockReset().mockImplementation(async (id) => ({ ...B, id, direccion: 'Dirección del servidor' }));
  vi.mocked(quitarFavorito).mockReset().mockResolvedValue(undefined);
});

describe('FavoritosProvider: quién tiene favoritas', () => {
  it('un CLIENTE carga la lista una sola vez', async () => {
    montar();
    expect(texto()).toBe('true//true/ok');
    await waitFor(() => expect(texto()).toBe('true/a/false/ok'));
    expect(listarFavoritos).toHaveBeenCalledTimes(1);
    expect(listarFavoritos).toHaveBeenCalledWith({ signal: expect.any(AbortSignal) });
    expect(ultimo.esFavorita('a')).toBe(true);
    expect(ultimo.esFavorita('zzz')).toBe(false);
  });

  it.each(['ADMIN_CLINICA', 'VETERINARIO', 'SUPER_ADMIN'])('%s no consulta nada y no está disponible', async (rol) => {
    montar(usuarioDePrueba(rol));
    expect(texto()).toBe('false//false/ok');
    expect(listarFavoritos).not.toHaveBeenCalled();
    expect(await ultimo.alternar(A)).toEqual({ ok: false, ocupado: true });
    expect(agregarFavorito).not.toHaveBeenCalled();
  });

  it('sin sesión tampoco consulta', () => {
    montar(null);
    expect(texto()).toBe('false//false/ok');
    expect(listarFavoritos).not.toHaveBeenCalled();
  });

  it('si la carga falla expone el error y recargar() lo reintenta', async () => {
    vi.mocked(listarFavoritos).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    montar();
    await waitFor(() => expect(texto()).toBe('true//false/error'));
    act(() => ultimo.recargar());
    await waitFor(() => expect(texto()).toBe('true/a/false/ok'));
    expect(listarFavoritos).toHaveBeenCalledTimes(2);
  });

  it('fuera de un proveedor, useFavoritos devuelve un valor inofensivo', async () => {
    renderConProviders(<Sonda />);
    expect(texto()).toBe('false//false/ok');
    expect(ultimo.esFavorita('a')).toBe(false);
    expect(ultimo.enVuelo('a')).toBe(false);
    expect(await ultimo.alternar(A)).toEqual({ ok: false });
    expect(() => ultimo.recargar()).not.toThrow();
  });
});

describe('FavoritosProvider: alternar', () => {
  it('marcar una clínica: aparece al instante (optimista) al frente de la lista y se completa con la respuesta del servidor', async () => {
    montar();
    await waitFor(() => expect(texto()).toBe('true/a/false/ok'));
    let pendiente;
    vi.mocked(agregarFavorito).mockImplementationOnce(() => new Promise((r) => (pendiente = () => r({ ...B, direccion: 'Dirección del servidor' }))));

    let promesa;
    act(() => {
      promesa = ultimo.alternar(B);
    });
    expect(texto()).toBe('true/b,a/false/ok'); // optimista, antes de que responda el servidor
    expect(ultimo.enVuelo('b')).toBe(true);
    pendiente();
    expect(await act(async () => promesa)).toEqual({ ok: true });
    expect(ultimo.enVuelo('b')).toBe(false);
    expect(ultimo.lista[0].direccion).toBe('Dirección del servidor');
    expect(agregarFavorito).toHaveBeenCalledWith('b');
    expect(await screen.findByText('«Wasi Mascotas» se guardó en tus favoritas.')).toBeInTheDocument();
  });

  it('quitar una favorita: sale al instante y se avisa', async () => {
    montar();
    await waitFor(() => expect(texto()).toBe('true/a/false/ok'));
    await act(async () => {
      expect(await ultimo.alternar(A)).toEqual({ ok: true });
    });
    expect(texto()).toBe('true//false/ok');
    expect(quitarFavorito).toHaveBeenCalledWith('a');
    expect(await screen.findByText('«Patitas Felices» se quitó de tus favoritas.')).toBeInTheDocument();
  });

  it('si marcar falla vuelve a la lista de antes y avisa del error', async () => {
    vi.mocked(agregarFavorito).mockRejectedValue(errorApi(404, 'CLINICA_NO_ENCONTRADA', 'La clínica no existe o no está disponible'));
    montar();
    await waitFor(() => expect(texto()).toBe('true/a/false/ok'));
    let resultado;
    await act(async () => {
      resultado = await ultimo.alternar(B);
    });
    expect(resultado).toMatchObject({ ok: false, error: { codigo: 'CLINICA_NO_ENCONTRADA' } });
    expect(texto()).toBe('true/a/false/ok');
    expect(await screen.findByText('La clínica no existe o no está disponible')).toBeInTheDocument();
  });

  it('si quitar falla la clínica vuelve a la lista', async () => {
    vi.mocked(quitarFavorito).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Se cayó'));
    montar();
    await waitFor(() => expect(texto()).toBe('true/a/false/ok'));
    await act(async () => {
      expect((await ultimo.alternar(A)).ok).toBe(false);
    });
    expect(texto()).toBe('true/a/false/ok');
  });

  it('ignora un segundo clic mientras la primera petición no termina', async () => {
    montar();
    await waitFor(() => expect(texto()).toBe('true/a/false/ok'));
    let terminar;
    vi.mocked(agregarFavorito).mockImplementationOnce(() => new Promise((r) => (terminar = () => r(B))));
    let primera;
    act(() => {
      primera = ultimo.alternar(B);
    });
    let segunda;
    await act(async () => {
      segunda = await ultimo.alternar(B);
    });
    expect(segunda).toEqual({ ok: false, ocupado: true });
    terminar();
    await act(async () => primera);
    expect(agregarFavorito).toHaveBeenCalledTimes(1);
  });
});
