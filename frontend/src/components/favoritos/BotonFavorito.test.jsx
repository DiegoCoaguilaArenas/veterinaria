import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FavoritosProvider } from '../../context/FavoritosProvider';
import { agregarFavorito, listarFavoritos, quitarFavorito } from '../../services/favoritoService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import BotonFavorito from './BotonFavorito';

vi.mock('../../services/favoritoService');

const CLINICA = { id: 'a', nombre: 'Patitas Felices', slug: 'patitas-felices', direccion: 'Av. Larco 1' };

const montar = (usuario = usuarioDePrueba('CLIENTE'), props = {}) =>
  renderConProviders(
    <FavoritosProvider>
      <BotonFavorito clinica={CLINICA} {...props} />
    </FavoritosProvider>,
    { usuario },
  );

beforeEach(() => {
  vi.mocked(listarFavoritos).mockReset().mockResolvedValue([]);
  vi.mocked(agregarFavorito).mockReset().mockResolvedValue(CLINICA);
  vi.mocked(quitarFavorito).mockReset().mockResolvedValue(undefined);
});

describe('BotonFavorito', () => {
  it('un cliente ve un interruptor con el nombre de la clínica, sin marcar', async () => {
    montar();
    const boton = await screen.findByRole('button', { name: 'Guardar Patitas Felices en mis favoritas' });
    expect(boton).toHaveAttribute('aria-pressed', 'false');
    expect(boton.className).toContain('h-11');
    expect(boton.className).toContain('w-11');
  });

  it('al pulsarlo se marca (aria-pressed y nombre cambian) y vuelve a pulsarse para quitarla', async () => {
    const { user } = montar();
    await user.click(await screen.findByRole('button', { name: 'Guardar Patitas Felices en mis favoritas' }));
    const marcado = await screen.findByRole('button', { name: 'Quitar Patitas Felices de mis favoritas' });
    expect(marcado).toHaveAttribute('aria-pressed', 'true');
    expect(agregarFavorito).toHaveBeenCalledWith('a');

    await user.click(marcado);
    expect(await screen.findByRole('button', { name: 'Guardar Patitas Felices en mis favoritas' })).toHaveAttribute('aria-pressed', 'false');
    expect(quitarFavorito).toHaveBeenCalledWith('a');
  });

  it('una clínica que ya es favorita sale marcada', async () => {
    vi.mocked(listarFavoritos).mockResolvedValue([CLINICA]);
    montar();
    expect(await screen.findByRole('button', { name: 'Quitar Patitas Felices de mis favoritas' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('mientras la petición está en curso el botón se deshabilita (no se doble-pulsa)', async () => {
    let terminar;
    vi.mocked(agregarFavorito).mockImplementationOnce(() => new Promise((r) => (terminar = () => r(CLINICA))));
    const { user } = montar();
    await user.click(await screen.findByRole('button', { name: 'Guardar Patitas Felices en mis favoritas' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /mis favoritas/ })).toBeDisabled());
    terminar();
    await waitFor(() => expect(screen.getByRole('button', { name: /mis favoritas/ })).toBeEnabled());
  });

  it.each(['ADMIN_CLINICA', 'VETERINARIO', 'SUPER_ADMIN', null])('para %s no se pinta nada', (rol) => {
    const { container } = montar(rol ? usuarioDePrueba(rol) : null);
    expect(container.querySelector('button')).toBeNull();
  });

  it('sin clínica (aún cargando) no se pinta', async () => {
    const { container } = renderConProviders(
      <FavoritosProvider>
        <BotonFavorito clinica={null} />
      </FavoritosProvider>,
      { usuario: usuarioDePrueba('CLIENTE') },
    );
    await waitFor(() => expect(listarFavoritos).toHaveBeenCalled());
    expect(container.querySelector('button')).toBeNull();
  });

  it('sobre la marca usa los colores de la cabecera', async () => {
    montar(usuarioDePrueba('CLIENTE'), { sobreMarca: true });
    expect((await screen.findByRole('button')).className).toContain('text-primary-foreground');
  });

  it('fuera de un proveedor no se pinta ni falla', () => {
    const { container } = renderConProviders(<BotonFavorito clinica={CLINICA} />, { usuario: usuarioDePrueba('CLIENTE') });
    expect(container.querySelector('button')).toBeNull();
  });
});
