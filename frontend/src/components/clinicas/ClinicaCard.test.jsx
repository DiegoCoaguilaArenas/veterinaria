import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FavoritosProvider } from '../../context/FavoritosProvider';
import { agregarFavorito, listarFavoritos } from '../../services/favoritoService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import ClinicaCard from './ClinicaCard';

vi.mock('../../services/favoritoService');

const clinica = {
  id: 'c1',
  nombre: 'Patitas Felices',
  slug: 'patitas-felices',
  direccion: 'Av. Primavera 123, Lima',
  logoUrl: null,
  distanciaKm: 1.23,
};

describe('ClinicaCard', () => {
  it('muestra nombre, dirección, distancia y enlace a la ficha', () => {
    renderConProviders(<ul><ClinicaCard clinica={clinica} /></ul>);

    expect(screen.getByRole('heading', { name: 'Patitas Felices' })).toBeInTheDocument();
    expect(screen.getByText('Av. Primavera 123, Lima')).toBeInTheDocument();
    expect(screen.getByText('a 1,2 km')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ver clínica patitas felices/i })).toHaveAttribute(
      'href',
      '/c/patitas-felices',
    );
  });

  it('sin logo muestra las iniciales (decorativas)', () => {
    renderConProviders(<ul><ClinicaCard clinica={clinica} /></ul>);
    expect(screen.getByText('PF')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('con logo http(s) lo muestra y, si falla la carga, vuelve a las iniciales', () => {
    renderConProviders(<ul><ClinicaCard clinica={{ ...clinica, logoUrl: 'https://cdn.test/logo.png' }} /></ul>);
    const logo = screen.getByRole('img', { name: 'Logo de Patitas Felices' });
    expect(logo).toHaveAttribute('src', 'https://cdn.test/logo.png');

    fireEvent.error(logo);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('PF')).toBeInTheDocument();
  });

  it('no usa logos con esquemas peligrosos', () => {
    renderConProviders(<ul><ClinicaCard clinica={{ ...clinica, logoUrl: 'javascript:alert(1)' }} /></ul>);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('PF')).toBeInTheDocument();
  });

  it('sin distancia no pinta el texto de distancia', () => {
    renderConProviders(<ul><ClinicaCard clinica={{ ...clinica, distanciaKm: undefined }} /></ul>);
    expect(screen.queryByText(/ km$/)).not.toBeInTheDocument();
  });

  it('el logo subido (logoArchivoUrl) tiene prioridad sobre logoUrl y se resuelve a URL absoluta', () => {
    renderConProviders(
      <ul>
        <ClinicaCard
          clinica={{
            ...clinica,
            logoUrl: 'https://cdn.test/viejo.png',
            logoArchivoUrl: '/public/clinicas/c1/logo?v=abcd1234',
          }}
        />
      </ul>,
    );
    const logo = screen.getByRole('img', { name: 'Logo de Patitas Felices' });
    expect(logo.getAttribute('src')).toMatch(/^https?:\/\/.+\/public\/clinicas\/c1\/logo\?v=abcd1234$/);
  });

  it('sin coincidencias no pinta la lista de insignias', () => {
    renderConProviders(<ul><ClinicaCard clinica={{ ...clinica, coincidencias: [] }} /></ul>);
    expect(screen.queryByRole('list', { name: /por qué aparece/i })).not.toBeInTheDocument();
  });

  it('muestra las coincidencias como insignias de especialidad (rellena) y de servicio (contorno)', () => {
    renderConProviders(
      <ul>
        <ClinicaCard
          clinica={{
            ...clinica,
            coincidencias: [
              { tipo: 'ESPECIALIDAD', etiqueta: 'DERMATOLOGIA', texto: 'Se especializa en Dermatología' },
              {
                tipo: 'SERVICIO',
                etiqueta: 'DERMATOLOGIA',
                servicio: { id: 's1', nombre: 'Consulta dermatológica' },
                texto: 'Ofrece el servicio Consulta dermatológica',
              },
              { tipo: 'SERVICIO', etiqueta: 'X', texto: '' },
            ],
          }}
        />
      </ul>,
    );

    const lista = screen.getByRole('list', { name: 'Por qué aparece Patitas Felices' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(2);
    const especialidad = screen.getByText('Se especializa en Dermatología').parentElement;
    const servicio = screen.getByText('Ofrece el servicio Consulta dermatológica').parentElement;
    expect(especialidad).toHaveClass('bg-primary');
    expect(servicio).not.toHaveClass('bg-primary');
    expect(servicio).toHaveClass('border');
  });
});

describe('ClinicaCard: corazón de favoritas (mejora C4)', () => {
  beforeEach(() => {
    vi.mocked(listarFavoritos).mockReset().mockResolvedValue([]);
    vi.mocked(agregarFavorito).mockReset().mockResolvedValue(clinica);
  });

  const conFavoritas = (usuario) =>
    renderConProviders(
      <FavoritosProvider>
        <ul>
          <ClinicaCard clinica={clinica} />
        </ul>
      </FavoritosProvider>,
      { usuario },
    );

  it('un cliente ve el corazón y puede guardar la clínica; el nombre deja sitio al botón', async () => {
    const { user } = conFavoritas(usuarioDePrueba('CLIENTE'));
    const boton = await screen.findByRole('button', { name: 'Guardar Patitas Felices en mis favoritas' });
    expect(screen.getByRole('heading', { name: 'Patitas Felices' }).parentElement.className).toContain('pr-9');
    await user.click(boton);
    await waitFor(() => expect(agregarFavorito).toHaveBeenCalledWith('c1'));
    expect(await screen.findByRole('button', { name: 'Quitar Patitas Felices de mis favoritas' })).toHaveAttribute('aria-pressed', 'true');
  });

  it.each(['ADMIN_CLINICA', null])('para %s no hay corazón ni relleno extra', (rol) => {
    conFavoritas(rol ? usuarioDePrueba(rol) : null);
    expect(screen.queryByRole('button', { name: /favoritas/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Patitas Felices' }).parentElement.className).not.toContain('pr-9');
  });
});
