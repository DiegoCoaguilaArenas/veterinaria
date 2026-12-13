import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTenant } from '../../context/TenantProvider';
import { listarEtiquetas } from '../../services/clinicaService';
import { listarProductosPublicos } from '../../services/productoService';
import { listarRecomendacionesPublicas } from '../../services/recomendacionService';
import { listarServiciosPublicos } from '../../services/servicioService';
import { renderConProviders } from '../../test/utils';
import { CLINICA, ETIQUETAS, SERVICIOS, errorApi } from './ficha.fixtures';
import FichaClasica from './FichaClasica';
import FichaEditorial from './FichaEditorial';
import FichaMosaico from './FichaMosaico';

vi.mock('../../services/clinicaService');
vi.mock('../../services/resenaService');
vi.mock('../../services/servicioService');
// La plantilla Consultorio adelanta los consejos y los productos de la clínica: sin datos, pero sin salir a la red.
vi.mock('../../services/productoService');
vi.mock('../../services/recomendacionService');
vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));

const PLANTILLAS = [
  { nombre: 'Consultorio (CLASICA)', Componente: FichaClasica, regionEspecialidades: /^Especialidades$/ },
  { nombre: 'Cercana (EDITORIAL)', Componente: FichaEditorial, regionEspecialidades: /^En qué nos especializamos$/ },
  { nombre: 'Panel (MOSAICO)', Componente: FichaMosaico, regionEspecialidades: /^Especialidades$/ },
];

function montar(Componente, clinica = CLINICA) {
  vi.mocked(useTenant).mockReturnValue({ clinica, loading: false, error: null });
  return renderConProviders(<Componente />, { ruta: '/c/patitas-felices' });
}

beforeEach(() => {
  vi.mocked(listarEtiquetas).mockReset().mockResolvedValue(ETIQUETAS);
  vi.mocked(listarServiciosPublicos).mockReset().mockResolvedValue(SERVICIOS);
  vi.mocked(listarProductosPublicos).mockResolvedValue({ data: [], meta: { total: 0, pagina: 1, limite: 3, paginas: 1 } });
  vi.mocked(listarRecomendacionesPublicas).mockResolvedValue({ data: [], meta: { total: 0, pagina: 1, limite: 3, paginas: 1 } });
});

describe.each(PLANTILLAS)('Ficha $nombre', ({ Componente, regionEspecialidades }) => {
  it('muestra nombre (único h1), dirección, teléfono, cómo llegar y el botón de reserva', async () => {
    montar(Componente);

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Patitas Felices' })).toBeInTheDocument();
    expect(screen.getByText(/Av\. Primavera 123, Lima/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /\+51 987 654 321/ })).toHaveAttribute('href', 'tel:+51987654321');

    const llegar = screen.getByRole('link', { name: /cómo llegar/i });
    expect(llegar).toHaveAttribute('href', expect.stringContaining('google.com/maps/search/?api=1&query=Av.%20Primavera%20123%2C%20Lima'));
    expect(llegar).toHaveAttribute('target', '_blank');
    expect(llegar).toHaveAttribute('rel', expect.stringContaining('noopener'));

    // Un único enlace de reserva, hacia el flujo de reserva de la clínica.
    expect(screen.getAllByRole('link', { name: /reservar cita/i })).toHaveLength(1);
    expect(screen.getByRole('link', { name: /reservar cita/i })).toHaveAttribute('href', '/c/patitas-felices/reservar');
    await screen.findByText('Control anual');
  });

  it('muestra las especialidades con el nombre del catálogo (no la clave)', async () => {
    montar(Componente);
    await screen.findByText('Control anual');

    const seccion = screen.getByRole('region', { name: regionEspecialidades });
    expect(within(seccion).getByText('Dermatología')).toBeInTheDocument();
    expect(within(seccion).getByText('Cirugía')).toBeInTheDocument();
    expect(screen.queryByText('DERMATOLOGIA')).not.toBeInTheDocument();
  });

  it('sin especialidades no pinta la sección', async () => {
    montar(Componente, { ...CLINICA, especialidades: [] });
    await screen.findByText('Control anual');
    expect(screen.queryByRole('region', { name: regionEspecialidades })).not.toBeInTheDocument();
  });

  it('si el catálogo de etiquetas no carga, deduce el nombre de la clave y la ficha sigue funcionando', async () => {
    vi.mocked(listarEtiquetas).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    montar(Componente, { ...CLINICA, especialidades: ['CONSULTA_GENERAL'] });

    expect(await screen.findByText('Control anual')).toBeInTheDocument();
    const seccion = screen.getByRole('region', { name: regionEspecialidades });
    expect(within(seccion).getByText('Consulta general')).toBeInTheDocument();
  });

  it('lista los servicios activos con duración y precio, y «Precio a consultar» si no hay', async () => {
    montar(Componente);

    expect(await screen.findByText('Control anual')).toBeInTheDocument();
    expect(screen.getByText('Revisión completa de salud')).toBeInTheDocument();
    expect(screen.getByText('30 min')).toBeInTheDocument();
    expect(screen.getAllByText(/60\.00/).length).toBeGreaterThan(0);
    expect(screen.getByText('Teleconsulta')).toBeInTheDocument();
    expect(screen.getByText('1 h 30 min')).toBeInTheDocument();
    expect(screen.getByText('Precio a consultar')).toBeInTheDocument();
    expect(screen.getByText('2 h')).toBeInTheDocument();
    expect(screen.queryByText('Servicio oculto')).not.toBeInTheDocument();
    expect(listarServiciosPublicos).toHaveBeenCalledWith('clinica-1', expect.objectContaining({ signal: expect.anything() }));
  });

  it('con logo subido usa su URL absoluta; con URL externa la usa; sin logo muestra las iniciales', async () => {
    const { container, unmount } = montar(Componente, {
      ...CLINICA,
      logoUrl: 'https://cdn.vetsaas.test/externo.png',
      logoArchivoUrl: '/public/clinicas/clinica-1/logo?v=abc12345',
    });
    // El archivo subido tiene prioridad sobre la URL externa.
    expect(container.querySelector('img')).toHaveAttribute('src', expect.stringContaining('/public/clinicas/clinica-1/logo?v=abc12345'));
    expect(container.querySelector('img')).toHaveAttribute('alt', '');
    await screen.findByText('Control anual');
    unmount();

    const segundo = montar(Componente, { ...CLINICA, logoUrl: 'https://cdn.vetsaas.test/externo.png' });
    expect(segundo.container.querySelector('img')).toHaveAttribute('src', 'https://cdn.vetsaas.test/externo.png');
    await screen.findByText('Control anual');
    segundo.unmount();

    const tercero = montar(Componente);
    expect(tercero.container.querySelector('img')).not.toBeInTheDocument();
    expect(screen.getByText('PF')).toBeInTheDocument();
    await screen.findByText('Control anual');
  });

  it('si la imagen del logo falla, vuelve a las iniciales', async () => {
    const { container } = montar(Componente, { ...CLINICA, logoUrl: 'https://cdn.vetsaas.test/roto.png' });
    const imagen = container.querySelector('img');
    imagen.dispatchEvent(new Event('error'));
    await waitFor(() => expect(container.querySelector('img')).not.toBeInTheDocument());
    expect(screen.getByText('PF')).toBeInTheDocument();
    await screen.findByText('Control anual');
  });

  it('catálogo vacío: aviso y el botón de reserva sigue disponible', async () => {
    vi.mocked(listarServiciosPublicos).mockResolvedValue([]);
    montar(Componente);

    expect(await screen.findByText('Aún no hay servicios publicados')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /reservar cita/i })).toBeInTheDocument();
  });

  it('mientras carga el catálogo avisa a lectores de pantalla; si falla, ofrece reintentar', async () => {
    vi.mocked(listarServiciosPublicos).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Servidor caído'));
    vi.mocked(listarServiciosPublicos).mockResolvedValueOnce(SERVICIOS);
    const { user } = montar(Componente);

    expect(screen.getByText('Cargando servicios…')).toBeInTheDocument();
    expect(await screen.findByText('Servidor caído')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));

    expect(await screen.findByText('Control anual')).toBeInTheDocument();
  });

  it('el botón de reserva va fijo abajo en móvil', async () => {
    montar(Componente);
    const contenedor = screen.getByRole('link', { name: /reservar cita/i }).parentElement;
    expect(contenedor.className).toMatch(/\bfixed\b/);
    expect(contenedor.className).toMatch(/inset-x-0/);
    await screen.findByText('Control anual');
  });
});

describe('Consultorio (CLASICA)', () => {
  it('catálogo en cuadrícula de 2 columnas con la etiqueta de cada servicio', async () => {
    montar(FichaClasica);

    const lista = (await screen.findByRole('heading', { name: 'Control anual' })).closest('ul');
    expect(lista.className).toMatch(/sm:grid-cols-2/);
    const tarjeta = within(lista).getByRole('heading', { name: 'Control anual' }).closest('li');
    expect(within(tarjeta).getByText('Consulta general')).toBeInTheDocument();
    const tele = within(lista).getByRole('heading', { name: 'Teleconsulta' }).closest('li');
    expect(within(tele).queryByText('Consulta general')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Contacto y ubicación' })).toBeInTheDocument();
  });
});

describe('Cercana (EDITORIAL)', () => {
  it('titulares en serifa, portada con el color de marca y servicios narrativos con su etiqueta', async () => {
    montar(FichaEditorial);

    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.getAttribute('style')).toMatch(/Georgia|serif/);
    expect(h1.closest('header').className).toMatch(/bg-primary/);
    expect(screen.getByRole('heading', { level: 2, name: 'En qué nos especializamos' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Nuestros servicios' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Dónde encontrarnos' })).toBeInTheDocument();

    const servicio = (await screen.findByRole('heading', { level: 3, name: 'Esterilización' })).closest('li');
    expect(within(servicio).getByText('Cirugía')).toBeInTheDocument(); // etiqueta como línea previa al título
    expect(within(servicio).getByText('Cirugía programada con control posterior').getAttribute('style')).toMatch(/serif/);
  });
});

describe('Panel (MOSAICO)', () => {
  it('agrupa los servicios por etiqueta, con «Otros servicios» al final y cifras en monoespaciado', async () => {
    montar(FichaMosaico);

    const grupos = (await screen.findAllByRole('heading', { level: 3 })).map((h) => h.textContent);
    // Orden del catálogo: Consulta general, Cirugía; los sin etiqueta al final.
    expect(grupos).toEqual(['Consulta general1', 'Cirugía1', 'Otros servicios1']);

    const fila = screen.getByRole('heading', { level: 4, name: 'Control anual' }).closest('li');
    expect(within(fila).getByText(/60\.00/).getAttribute('style')).toMatch(/monospace/);
    expect(screen.getByText('30 min').closest('p').getAttribute('style')).toMatch(/monospace/);
  });

  it('un único grupo se titula «Todos los servicios» y ocupa todo el ancho', async () => {
    vi.mocked(listarServiciosPublicos).mockResolvedValue([SERVICIOS[1]]);
    montar(FichaMosaico);

    const titulo = await screen.findByRole('heading', { level: 3, name: /Todos los servicios/ });
    expect(titulo.parentElement.className).toMatch(/sm:col-span-2/);
  });

  it('columna lateral (landmark) con la identidad y el botón de reserva, y el resumen del catálogo', async () => {
    montar(FichaMosaico);
    await screen.findByText('Control anual');

    const lateral = screen.getByRole('complementary', { name: 'Resumen y reserva' });
    expect(lateral.className).toMatch(/lg:sticky/);
    expect(within(lateral).getByRole('heading', { level: 1, name: 'Patitas Felices' })).toBeInTheDocument();
    expect(within(lateral).getByRole('link', { name: /reservar cita/i })).toBeInTheDocument();

    expect(within(lateral).getByText('Servicios')).toBeInTheDocument();
    expect(within(lateral).getByText('3')).toBeInTheDocument(); // 3 servicios activos (el oculto no cuenta)
    expect(within(lateral).getByText('Desde')).toBeInTheDocument();
    expect(within(lateral).getByText(/60\.00/).getAttribute('style')).toMatch(/monospace/);
    expect(within(lateral).getByText('30 min a 2 h')).toBeInTheDocument();
  });

  it('«Cómo llegar» muestra la dirección', async () => {
    montar(FichaMosaico);
    await screen.findByText('Control anual');
    const tarjeta = screen.getByRole('region', { name: 'Cómo llegar' });
    expect(within(tarjeta).getByText(/Av\. Primavera 123, Lima/)).toBeInTheDocument();
  });

  it('sin teléfono lo indica', async () => {
    montar(FichaMosaico, { ...CLINICA, telefono: null });
    expect(await screen.findByText('Esta clínica no publicó un teléfono.')).toBeInTheDocument();
  });
});
