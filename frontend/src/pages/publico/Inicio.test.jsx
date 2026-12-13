import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarAdopcionesPublicas } from '../../services/adopcionService';
import { listarBannersPublicos } from '../../services/bannerService';
import { listarClinicasDestacadas, listarClinicasPopulares } from '../../services/clinicaService';
import { listarProductosGenerales } from '../../services/productoService';
import { listarRecomendacionesGenerales } from '../../services/recomendacionService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Inicio from './Inicio';

vi.mock('../../services/adopcionService');
vi.mock('../../services/bannerService');
vi.mock('../../services/clinicaService');
vi.mock('../../services/productoService');
vi.mock('../../services/recomendacionService');

const meta = { total: 1, pagina: 1, limite: 3, paginas: 1 };
const CLINICA = { id: 'c1', nombre: 'Patitas Felices', slug: 'patitas-felices', direccion: 'Av. Larco 1150', logoUrl: null };
const CONSEJO = {
  id: 'r1', especie: 'PERRO', especieNombre: 'Perro', categoria: 'CUIDADO', categoriaNombre: 'Cuidado',
  titulo: 'Paseos diarios', contenido: 'Dos paseos al día para gastar energía.', updatedAt: '2026-12-01T00:00:00Z',
  clinica: { id: 'c1', nombre: 'Patitas Felices', slug: 'patitas-felices' },
};
const PRODUCTO = {
  id: 'p1', nombre: 'Collar antipulgas', descripcion: null, precio: 38, stock: 5, categoria: 'ACCESORIO', categoriaNombre: 'Accesorios',
  imagenUrl: null, clinica: { id: 'c1', nombre: 'Patitas Felices', slug: 'patitas-felices' },
};
const MASCOTA = { id: 'a1', nombre: 'Rocky', especie: 'perro', especieNombre: 'Perro', raza: 'Mestizo', edadMeses: 24, portadaUrl: null, clinica: { id: 'c1', nombre: 'Patitas Felices', slug: 'patitas-felices', direccion: 'Av. Larco' } };

function montar(opciones = {}) {
  return renderConProviders(
    <Routes>
      <Route path="/" element={<Inicio />} />
      <Route path="*" element={<p>Otra ruta</p>} />
    </Routes>,
    { ruta: '/', ...opciones },
  );
}

beforeEach(() => {
  vi.mocked(listarClinicasDestacadas).mockResolvedValue([CLINICA]);
  vi.mocked(listarClinicasPopulares).mockResolvedValue([]);
  vi.mocked(listarBannersPublicos).mockResolvedValue([]);
  vi.mocked(listarRecomendacionesGenerales).mockResolvedValue({ data: [CONSEJO], meta });
  vi.mocked(listarProductosGenerales).mockResolvedValue({ data: [PRODUCTO], meta });
  vi.mocked(listarAdopcionesPublicas).mockResolvedValue({ data: [MASCOTA], meta });
});

describe('Inicio de la plataforma', () => {
  it('presenta el titular y los atajos a las secciones generales', async () => {
    montar();
    expect(screen.getByRole('heading', { level: 1, name: 'El mejor cuidado para quien más te quiere.' })).toBeInTheDocument();
    const atajos = within(screen.getByRole('region', { name: '¿Qué necesita tu mejor amigo?' }));
    expect(atajos.getByRole('link', { name: /Veterinarias/ })).toHaveAttribute('href', '/clinicas');
    expect(atajos.getByRole('link', { name: /Consejos de cuidado/ })).toHaveAttribute('href', '/consejos');
    expect(atajos.getByRole('link', { name: /Tienda de productos/ })).toHaveAttribute('href', '/tienda');
    expect(atajos.getByRole('link', { name: /Adopción/ })).toHaveAttribute('href', '/adopcion');
  });

  it('el buscador lleva a /clinicas con la consulta en la URL (o sin ella si está vacío)', async () => {
    const { user } = montar();
    await user.type(screen.getByLabelText('¿Qué necesita tu mascota?'), 'vacunas para cachorro');
    await user.click(screen.getByRole('button', { name: /Buscar veterinaria/ }));
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/clinicas?q=vacunas%20para%20cachorro');
  });

  it('muestra lo último de todas las clínicas: veterinarias, consejos, productos y una mascota en adopción', async () => {
    montar();
    expect(await screen.findByRole('heading', { name: 'Su salud empieza con una buena elección' })).toBeInTheDocument();
    expect(await screen.findByText('Paseos diarios')).toBeInTheDocument();
    expect(await screen.findByText('Collar antipulgas')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Rocky te está esperando.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Conocer la clínica Patitas Felices' })).toHaveAttribute('href', '/c/patitas-felices');
    expect(screen.getByRole('link', { name: 'Ver el detalle de Collar antipulgas' })).toHaveAttribute('href', '/tienda/p1');
  });

  it('oculta las secciones sin datos o con error (el inicio nunca queda roto)', async () => {
    vi.mocked(listarClinicasDestacadas).mockResolvedValue([]);
    vi.mocked(listarRecomendacionesGenerales).mockRejectedValue(new Error('falla'));
    montar();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Sus próximos favoritos están aquí' })).toBeInTheDocument());
    expect(screen.queryByRole('heading', { name: 'Su salud empieza con una buena elección' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Pequeños consejos, grandes cuidados' })).not.toBeInTheDocument();
  });

  it('pide las destacadas del inicio y no muestra anuncios ni ranking si no hay', async () => {
    montar();
    await screen.findByRole('heading', { name: 'Su salud empieza con una buena elección' });
    expect(listarClinicasDestacadas).toHaveBeenCalledWith({ limite: 3 }, expect.anything());
    expect(screen.queryByRole('region', { name: 'Anuncios' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Las veterinarias mejor valoradas' })).not.toBeInTheDocument();
  });

  it('muestra los banners (con su enlace interno o externo) y las veterinarias mejor valoradas', async () => {
    const base = { texto: null, estilo: 'PRIMARIO', activo: true, orden: 0 };
    vi.mocked(listarBannersPublicos).mockResolvedValue([
      { ...base, id: 'b1', titulo: 'Vacunación a domicilio', texto: 'Esta semana', etiquetaBoton: 'Ver clínicas', enlace: '/clinicas' },
      { ...base, id: 'b2', titulo: 'Campaña externa', etiquetaBoton: null, enlace: 'https://campana.example.pe', estilo: 'ACENTO' },
      { ...base, id: 'b3', titulo: 'Enlace peligroso', etiquetaBoton: 'No', enlace: 'javascript:alert(1)', estilo: 'NEUTRO' },
    ]);
    vi.mocked(listarClinicasPopulares).mockResolvedValue([{ clinica: CLINICA, promedio: 4.5, total: 2 }]);
    montar();

    const anuncios = within(await screen.findByRole('region', { name: 'Anuncios' }));
    expect(anuncios.getByText('Vacunación a domicilio')).toBeInTheDocument();
    expect(anuncios.getByRole('link', { name: 'Ver clínicas' })).toHaveAttribute('href', '/clinicas');
    expect(anuncios.getByRole('link', { name: 'Ver más' })).toHaveAttribute('href', 'https://campana.example.pe/');
    expect(anuncios.queryByRole('link', { name: 'No' })).not.toBeInTheDocument();

    const ranking = (await screen.findByRole('heading', { name: 'Las veterinarias mejor valoradas' })).closest('section');
    expect(within(ranking).getByText('4.5')).toBeInTheDocument();
    expect(within(ranking).getByText('(2 reseñas)')).toBeInTheDocument();
  });

  it('la invitación a crear cuenta solo aparece sin sesión', async () => {
    const { unmount } = montar();
    expect(screen.getByRole('link', { name: 'Crear mi cuenta gratis' })).toHaveAttribute('href', '/registro');
    unmount();

    montar({ usuario: usuarioDePrueba('CLIENTE') });
    expect(screen.queryByRole('link', { name: 'Crear mi cuenta gratis' })).not.toBeInTheDocument();
  });
});
