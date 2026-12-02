import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buscarClinicas, buscarClinicasCercanas, listarEtiquetas } from '../../services/clinicaService';
import { renderConProviders } from '../../test/utils';
import BuscadorClinicas from './BuscadorClinicas';

vi.mock('../../services/clinicaService');

const ETIQUETAS = [
  { clave: 'VACUNACION', nombre: 'Vacunación', icono: 'Syringe' },
  { clave: 'DERMATOLOGIA', nombre: 'Dermatología', icono: 'Bath' },
  { clave: 'ODONTOLOGIA', nombre: 'Odontología', icono: 'Smile' },
  { clave: 'CIRUGIA', nombre: 'Cirugía', icono: 'Bandage' },
  { clave: 'CARDIOLOGIA', nombre: 'Cardiología', icono: 'HeartPulse' },
  { clave: 'EMERGENCIAS', nombre: 'Emergencias', icono: 'Ambulance' },
  { clave: 'CONSULTA_GENERAL', nombre: 'Consulta general', icono: 'Stethoscope' },
  { clave: 'PELUQUERIA', nombre: 'Peluquería y baño', icono: 'Scissors' },
];

const CLINICAS = [
  {
    id: 'c1',
    nombre: 'Patitas Felices',
    slug: 'patitas-felices',
    direccion: 'Av. Primavera 123',
    logoUrl: null,
    distanciaKm: 1.2,
  },
  { id: 'c2', nombre: 'Wasi Mascotas', slug: 'wasi', direccion: 'Jr. Cusco 45', logoUrl: null, distanciaKm: 3.4 },
];

const CLINICAS_NECESIDAD = [
  {
    ...CLINICAS[0],
    distanciaKm: null,
    relevancia: 5,
    coincidencias: [
      { tipo: 'ESPECIALIDAD', etiqueta: 'DERMATOLOGIA', texto: 'Se especializa en Dermatología' },
      {
        tipo: 'SERVICIO',
        etiqueta: 'DERMATOLOGIA',
        servicio: { id: 's1', nombre: 'Consulta dermatológica' },
        texto: 'Ofrece el servicio Consulta dermatológica',
      },
    ],
  },
  { ...CLINICAS[1], distanciaKm: null, relevancia: 2, coincidencias: [] },
];

const respuesta = (data = CLINICAS_NECESIDAD, meta = {}) => ({
  data,
  meta: {
    total: data.length,
    limite: 50,
    interpretacion: [{ clave: 'DERMATOLOGIA', nombre: 'Dermatología' }],
    sinInterpretacion: false,
    ...meta,
  },
});

function simularGeolocalizacion(comportamiento) {
  const getCurrentPosition = vi.fn(comportamiento);
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true });
  return getCurrentPosition;
}

beforeEach(() => {
  vi.mocked(listarEtiquetas).mockReset().mockResolvedValue(ETIQUETAS);
  vi.mocked(buscarClinicas).mockReset().mockResolvedValue(respuesta());
  vi.mocked(buscarClinicasCercanas)
    .mockReset()
    .mockResolvedValue({ data: CLINICAS, meta: { total: 2, radioKm: 10, limite: 20 } });
});

afterEach(() => {
  delete navigator.geolocation;
});

const campo = () => screen.getByRole('searchbox', { name: '¿Qué necesita tu mascota?' });
const ubicacionUrl = () => screen.getByTestId('ubicacion').textContent;

describe('BuscadorClinicas: barra de necesidad y chips', () => {
  it('muestra la barra accesible, la ayuda, los chips y no consulta resultados sin búsqueda', async () => {
    renderConProviders(<BuscadorClinicas />);

    expect(screen.getByRole('heading', { level: 1, name: 'Buscar clínicas' })).toBeInTheDocument();
    const buscador = screen.getByRole('search', { name: 'Buscar por necesidad' });
    expect(within(buscador).getByText('¿Qué necesita tu mascota?')).toBeInTheDocument();
    expect(within(buscador).getByText(/vacunas, mi perro se rasca, limpieza dental/)).toBeInTheDocument();
    expect(campo()).toHaveAttribute('maxlength', '200');
    expect(campo()).toHaveAccessibleDescription(/limpieza dental/);

    expect(await screen.findByRole('button', { name: 'Vacunación' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Cuéntanos qué necesita tu mascota')).toBeInTheDocument();
    expect(buscarClinicas).not.toHaveBeenCalled();
    expect(buscarClinicasCercanas).not.toHaveBeenCalled();
  });

  it('envía el texto con Enter y lo refleja en la URL; los resultados llegan con contador', async () => {
    const { user } = renderConProviders(<BuscadorClinicas />);

    await user.type(campo(), 'mi perro se rasca{Enter}');

    expect(await screen.findByText('Patitas Felices')).toBeInTheDocument();
    expect(buscarClinicas).toHaveBeenCalledWith(
      { q: 'mi perro se rasca', etiquetas: [] },
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(ubicacionUrl()).toBe('/?q=mi+perro+se+rasca');
    expect(screen.getByText('2 clínicas encontradas')).toBeInTheDocument();
    expect(buscarClinicasCercanas).not.toHaveBeenCalled();
  });

  it('también se envía con el botón Buscar', async () => {
    const { user } = renderConProviders(<BuscadorClinicas />);

    await user.type(campo(), 'vacunas');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    await screen.findByText('Patitas Felices');
    expect(buscarClinicas).toHaveBeenCalledWith({ q: 'vacunas', etiquetas: [] }, expect.anything());
  });

  it('no consulta mientras se escribe (solo al enviar) y limita el texto a 200 caracteres', async () => {
    const { user } = renderConProviders(<BuscadorClinicas />);

    await user.type(campo(), 'abc');
    expect(buscarClinicas).not.toHaveBeenCalled();

    await user.clear(campo());
    await user.click(campo());
    await user.paste('x'.repeat(250));
    expect(campo()).toHaveValue('x'.repeat(200));
    expect(screen.getByText('200 de 200 caracteres')).toBeInTheDocument();
  });

  it('enviar el campo vacío sin chips no consulta', async () => {
    const { user } = renderConProviders(<BuscadorClinicas />);

    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(buscarClinicas).not.toHaveBeenCalled();
    expect(ubicacionUrl()).toBe('/');
  });

  it('un chip se marca (aria-pressed), busca por etiquetas y se desmarca', async () => {
    const { user } = renderConProviders(<BuscadorClinicas />);
    const chip = await screen.findByRole('button', { name: 'Odontología' });

    await user.click(chip);

    expect(await screen.findByText('Patitas Felices')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Odontología' })).toHaveAttribute('aria-pressed', 'true');
    expect(buscarClinicas).toHaveBeenLastCalledWith({ etiquetas: ['ODONTOLOGIA'] }, expect.anything());
    expect(ubicacionUrl()).toBe('/?etiquetas=ODONTOLOGIA');

    await user.click(screen.getByRole('button', { name: 'Vacunación' }));
    await waitFor(() =>
      expect(buscarClinicas).toHaveBeenLastCalledWith({ etiquetas: ['ODONTOLOGIA', 'VACUNACION'] }, expect.anything()),
    );

    await user.click(screen.getByRole('button', { name: 'Odontología' }));
    await waitFor(() =>
      expect(buscarClinicas).toHaveBeenLastCalledWith({ etiquetas: ['VACUNACION'] }, expect.anything()),
    );
    expect(screen.getByRole('button', { name: 'Odontología' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('se puede activar un chip con el teclado', async () => {
    const { user } = renderConProviders(<BuscadorClinicas />);
    const chip = await screen.findByRole('button', { name: 'Cirugía' });

    chip.focus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(buscarClinicas).toHaveBeenCalledWith({ etiquetas: ['CIRUGIA'] }, expect.anything()));
  });

  it('permite hasta 5 chips y avisa del límite sin permitir un sexto', async () => {
    const { user } = renderConProviders(<BuscadorClinicas />);
    for (const nombre of ['Vacunación', 'Dermatología', 'Odontología', 'Cirugía']) {
      await user.click(await screen.findByRole('button', { name: nombre }));
    }
    expect(screen.queryByText(/Elegiste el máximo/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cardiología' }));

    expect(screen.getByText(/Elegiste el máximo de 5 necesidades/)).toBeInTheDocument();
    const sexto = screen.getByRole('button', { name: 'Emergencias' });
    expect(sexto).toHaveAttribute('aria-disabled', 'true');
    const llamadas = vi.mocked(buscarClinicas).mock.calls.length;

    await user.click(sexto);

    expect(sexto).toHaveAttribute('aria-pressed', 'false');
    expect(buscarClinicas).toHaveBeenCalledTimes(llamadas);
    expect(ubicacionUrl()).toBe('/?etiquetas=VACUNACION%2CDERMATOLOGIA%2CODONTOLOGIA%2CCIRUGIA%2CCARDIOLOGIA');

    await user.click(screen.getByRole('button', { name: 'Cardiología' }));
    expect(screen.queryByText(/Elegiste el máximo/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Emergencias' })).not.toHaveAttribute('aria-disabled');
  });

  it('al elegir un chip con texto escrito sin enviar, también envía ese texto', async () => {
    const { user } = renderConProviders(<BuscadorClinicas />);
    await user.type(campo(), 'se rasca');

    await user.click(await screen.findByRole('button', { name: 'Cirugía' }));

    await waitFor(() =>
      expect(buscarClinicas).toHaveBeenLastCalledWith({ q: 'se rasca', etiquetas: ['CIRUGIA'] }, expect.anything()),
    );
  });

  it('si no cargan las etiquetas muestra el error con reintento y se recupera', async () => {
    vi.mocked(listarEtiquetas).mockRejectedValueOnce({
      response: { status: 500, data: { success: false, message: 'Catálogo caído', error: { code: 'INTERNAL' } } },
    });
    const { user } = renderConProviders(<BuscadorClinicas />);

    const alerta = await screen.findByRole('alert');
    expect(within(alerta).getByText('Catálogo caído')).toBeInTheDocument();
    // La barra sigue funcionando sin los chips.
    expect(campo()).toBeInTheDocument();

    await user.click(within(alerta).getByRole('button', { name: /reintentar/i }));

    expect(await screen.findByRole('button', { name: 'Vacunación' })).toBeInTheDocument();
  });

  it('restaura la consulta desde la URL (compartir / volver atrás)', async () => {
    renderConProviders(<BuscadorClinicas />, { ruta: '/?q=dientes%20sucios&etiquetas=ODONTOLOGIA,VACUNACION' });

    expect(await screen.findByText('Patitas Felices')).toBeInTheDocument();
    expect(campo()).toHaveValue('dientes sucios');
    expect(buscarClinicas).toHaveBeenCalledWith(
      { q: 'dientes sucios', etiquetas: ['ODONTOLOGIA', 'VACUNACION'] },
      expect.anything(),
    );
    expect(await screen.findByRole('button', { name: 'Odontología' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Vacunación' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('ignora de la URL claves inválidas, repetidas y las que pasan de 5', async () => {
    renderConProviders(<BuscadorClinicas />, {
      ruta: '/?etiquetas=ODONTOLOGIA,odontologia,<script>,A,B,C,D,E,F',
    });

    await screen.findByText('Patitas Felices');
    expect(buscarClinicas).toHaveBeenCalledWith({ etiquetas: ['ODONTOLOGIA', 'A', 'B', 'C', 'D'] }, expect.anything());
  });

  it('«Limpiar búsqueda» vuelve al estado inicial', async () => {
    const { user } = renderConProviders(<BuscadorClinicas />, { ruta: '/?q=vacunas' });
    await screen.findByText('Patitas Felices');

    await user.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));

    expect(ubicacionUrl()).toBe('/');
    expect(campo()).toHaveValue('');
    expect(screen.getByText('Cuéntanos qué necesita tu mascota')).toBeInTheDocument();
  });
});

describe('BuscadorClinicas: resultados por necesidad', () => {
  it('muestra la tarjeta con las dos clases de insignia y el enlace a la ficha', async () => {
    renderConProviders(<BuscadorClinicas />, { ruta: '/?q=se%20rasca' });

    expect(await screen.findByText('Se especializa en Dermatología')).toBeInTheDocument();
    expect(screen.getByText('Ofrece el servicio Consulta dermatológica')).toBeInTheDocument();
    const lista = screen.getByRole('list', { name: 'Por qué aparece Patitas Felices' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: /ver clínica/i })[0]).toHaveAttribute('href', '/c/patitas-felices');
  });

  it('muestra «Entendimos» con el aviso médico y el texto original sigue visible', async () => {
    renderConProviders(<BuscadorClinicas />, { ruta: '/?q=se%20rasca' });

    const grupo = await screen.findByRole('list', { name: 'Entendimos:' });
    expect(within(grupo).getByRole('button', { name: 'Quitar Dermatología' })).toBeInTheDocument();
    expect(
      screen.getByText('Es una sugerencia de especialidad, no un diagnóstico. Si es una urgencia, llama a tu clínica.'),
    ).toBeInTheDocument();
    expect(campo()).toHaveValue('se rasca');
  });

  it('quitar una necesidad entendida busca con las restantes y conserva el texto', async () => {
    vi.mocked(buscarClinicas).mockResolvedValue(
      respuesta(CLINICAS_NECESIDAD, {
        interpretacion: [
          { clave: 'DERMATOLOGIA', nombre: 'Dermatología' },
          { clave: 'CIRUGIA', nombre: 'Cirugía' },
        ],
      }),
    );
    const { user } = renderConProviders(<BuscadorClinicas />, { ruta: '/?q=se%20rasca' });

    await user.click(await screen.findByRole('button', { name: 'Quitar Dermatología' }));

    await waitFor(() => expect(buscarClinicas).toHaveBeenLastCalledWith({ etiquetas: ['CIRUGIA'] }, expect.anything()));
    expect(ubicacionUrl()).toBe('/?q=se+rasca&etiquetas=CIRUGIA&solo=1');
    expect(campo()).toHaveValue('se rasca');
    expect(await screen.findByRole('button', { name: 'Cirugía', pressed: true })).toBeInTheDocument();
  });

  it('al quitar todo lo entendido no consulta y ofrece sugerencias', async () => {
    const { user } = renderConProviders(<BuscadorClinicas />, { ruta: '/?q=se%20rasca' });

    await user.click(await screen.findByRole('button', { name: 'Quitar Dermatología' }));

    expect(await screen.findByText('Quitaste todo lo que entendimos')).toBeInTheDocument();
    expect(buscarClinicas).toHaveBeenCalledTimes(1);
    expect(campo()).toHaveValue('se rasca');

    await user.click(await screen.findByRole('button', { name: 'Buscar Vacunación' }));
    await waitFor(() =>
      expect(buscarClinicas).toHaveBeenLastCalledWith({ etiquetas: ['VACUNACION'] }, expect.anything()),
    );
  });

  it('enviar un texto nuevo vuelve a interpretar todo el texto', async () => {
    const { user } = renderConProviders(<BuscadorClinicas />, { ruta: '/?q=se%20rasca&etiquetas=CIRUGIA&solo=1' });
    await screen.findByText('Patitas Felices');

    await user.clear(campo());
    await user.type(campo(), 'dientes{Enter}');

    await waitFor(() =>
      expect(buscarClinicas).toHaveBeenLastCalledWith({ q: 'dientes', etiquetas: ['CIRUGIA'] }, expect.anything()),
    );
    expect(ubicacionUrl()).toBe('/?q=dientes&etiquetas=CIRUGIA');
  });

  it('sin interpretación explica que no se entendió y sugiere necesidades frecuentes', async () => {
    vi.mocked(buscarClinicas).mockResolvedValue(
      respuesta([], { interpretacion: [], sinInterpretacion: true, total: 0 }),
    );
    const { user } = renderConProviders(<BuscadorClinicas />, { ruta: '/?q=asdfgh' });

    expect(await screen.findByText('No entendimos qué necesita tu mascota')).toBeInTheDocument();
    expect(screen.queryByText('Entendimos:')).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Prueba con una necesidad frecuente' })).toBeInTheDocument();

    vi.mocked(buscarClinicas).mockResolvedValue(respuesta());
    await user.click(screen.getByRole('button', { name: 'Buscar Vacunación' }));

    expect(await screen.findByText('Patitas Felices')).toBeInTheDocument();
    expect(buscarClinicas).toHaveBeenLastCalledWith({ q: 'asdfgh', etiquetas: ['VACUNACION'] }, expect.anything());
  });

  it('con necesidad entendida pero sin clínicas muestra el vacío y sugerencias', async () => {
    vi.mocked(buscarClinicas).mockResolvedValue(respuesta([], { total: 0 }));
    renderConProviders(<BuscadorClinicas />, { ruta: '/?etiquetas=CARDIOLOGIA' });

    expect(await screen.findByText('No encontramos clínicas')).toBeInTheDocument();
    expect(screen.getByText('Ninguna clínica coincide con esa necesidad.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buscar Dermatología' })).toBeInTheDocument();
    expect(screen.queryByText(/clínicas encontradas/)).not.toBeInTheDocument();
  });

  it('muestra esqueletos con aviso para lectores mientras carga', async () => {
    let resolver;
    vi.mocked(buscarClinicas).mockReturnValue(new Promise((r) => (resolver = r)));
    renderConProviders(<BuscadorClinicas />, { ruta: '/?q=vacunas' });

    expect(await screen.findByText('Buscando clínicas…')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Resultados' })).toHaveAttribute('aria-busy', 'true');

    resolver(respuesta());
    expect(await screen.findByText('Patitas Felices')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Resultados' })).toHaveAttribute('aria-busy', 'false');
  });

  it('el contador es una región de estado anunciable', async () => {
    renderConProviders(<BuscadorClinicas />, { ruta: '/?q=vacunas' });

    const contador = await screen.findByText('2 clínicas encontradas');
    expect(contador).toHaveAttribute('role', 'status');
    expect(contador).toHaveAttribute('aria-live', 'polite');
  });

  it('con un solo resultado usa el singular', async () => {
    vi.mocked(buscarClinicas).mockResolvedValue(respuesta([CLINICAS_NECESIDAD[0]]));
    renderConProviders(<BuscadorClinicas />, { ruta: '/?q=vacunas' });

    expect(await screen.findByText('1 clínica encontrada')).toBeInTheDocument();
  });

  it('muestra el error con reintento y se recupera', async () => {
    vi.mocked(buscarClinicas).mockRejectedValueOnce({
      response: { status: 500, data: { success: false, message: 'Error interno', error: { code: 'INTERNAL' } } },
    });
    const { user } = renderConProviders(<BuscadorClinicas />, { ruta: '/?q=vacunas' });

    const alerta = await screen.findByRole('alert');
    expect(within(alerta).getByText('Error interno')).toBeInTheDocument();

    await user.click(within(alerta).getByRole('button', { name: /reintentar/i }));

    expect(await screen.findByText('Patitas Felices')).toBeInTheDocument();
    expect(buscarClinicas).toHaveBeenCalledTimes(2);
  });

  it('ignora la respuesta de una búsqueda anterior que llega tarde', async () => {
    let resolverVieja;
    vi.mocked(buscarClinicas)
      .mockImplementationOnce(() => new Promise((r) => (resolverVieja = r)))
      .mockResolvedValueOnce(respuesta([{ ...CLINICAS[1], coincidencias: [] }]));
    const { user } = renderConProviders(<BuscadorClinicas />);

    await user.type(campo(), 'vacunas{Enter}');
    await waitFor(() => expect(buscarClinicas).toHaveBeenCalledTimes(1));
    await user.clear(campo());
    await user.type(campo(), 'dientes{Enter}');

    expect(await screen.findByText('Wasi Mascotas')).toBeInTheDocument();

    resolverVieja(respuesta([{ ...CLINICAS[0], coincidencias: [] }]));
    await new Promise((r) => setTimeout(r, 20));

    expect(screen.queryByText('Patitas Felices')).not.toBeInTheDocument();
    expect(screen.getByText('Wasi Mascotas')).toBeInTheDocument();
    expect(screen.getByText('1 clínica encontrada')).toBeInTheDocument();
  });
});

describe('BuscadorClinicas: ubicación opcional', () => {
  it('sin ubicación no envía coordenadas ni radio ni muestra el selector de radio', async () => {
    renderConProviders(<BuscadorClinicas />, { ruta: '/?q=vacunas' });

    await screen.findByText('Patitas Felices');
    expect(buscarClinicas).toHaveBeenCalledWith({ q: 'vacunas', etiquetas: [] }, expect.anything());
    expect(screen.queryByLabelText('Radio de búsqueda')).not.toBeInTheDocument();
  });

  it('solo con ubicación (sin texto ni chips) usa el servicio de cercanas', async () => {
    simularGeolocalizacion((ok) => ok({ coords: { latitude: -12.05, longitude: -77.04 } }));
    const { user } = renderConProviders(<BuscadorClinicas />);

    await user.click(screen.getByRole('button', { name: /usar mi ubicación/i }));

    expect(await screen.findByText('Patitas Felices')).toBeInTheDocument();
    expect(screen.getByText('2 clínicas encontradas')).toBeInTheDocument();
    expect(screen.getByText('a 1,2 km')).toBeInTheDocument();
    expect(buscarClinicasCercanas).toHaveBeenCalledWith(
      { lat: -12.05, lng: -77.04, radioKm: 10 },
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(buscarClinicas).not.toHaveBeenCalled();
    expect(screen.getByText('Buscando cerca de tu ubicación.')).toBeInTheDocument();
  });

  it('con texto y ubicación activada envía lat, lng y radio a la búsqueda por necesidad', async () => {
    simularGeolocalizacion((ok) => ok({ coords: { latitude: -12.05, longitude: -77.04 } }));
    const { user } = renderConProviders(<BuscadorClinicas />, { ruta: '/?q=vacunas' });
    await screen.findByText('Patitas Felices');

    await user.click(screen.getByRole('button', { name: /usar mi ubicación/i }));

    await waitFor(() =>
      expect(buscarClinicas).toHaveBeenLastCalledWith(
        { q: 'vacunas', etiquetas: [], lat: -12.05, lng: -77.04, radioKm: 10 },
        expect.anything(),
      ),
    );

    await user.selectOptions(screen.getByLabelText('Radio de búsqueda'), '25');
    await waitFor(() =>
      expect(buscarClinicas).toHaveBeenLastCalledWith(
        { q: 'vacunas', etiquetas: [], lat: -12.05, lng: -77.04, radioKm: 25 },
        expect.anything(),
      ),
    );
    expect(buscarClinicasCercanas).not.toHaveBeenCalled();
  });

  it('si se deniega el permiso explica cómo activarlo y la búsqueda por necesidad sigue funcionando', async () => {
    simularGeolocalizacion((_ok, fallo) => fallo({ code: 1 }));
    const { user } = renderConProviders(<BuscadorClinicas />, { ruta: '/?q=vacunas' });
    await screen.findByText('Patitas Felices');

    await user.click(screen.getByRole('button', { name: /usar mi ubicación/i }));

    expect(await screen.findByText(/No tienes permiso de ubicación activo/)).toBeInTheDocument();
    expect(screen.getByText('Patitas Felices')).toBeInTheDocument();
    expect(buscarClinicas).toHaveBeenCalledTimes(1);

    await user.selectOptions(screen.getByLabelText('Ciudad'), 'lima');

    await waitFor(() =>
      expect(buscarClinicas).toHaveBeenLastCalledWith(
        { q: 'vacunas', etiquetas: [], lat: -12.0464, lng: -77.0428, radioKm: 10 },
        expect.anything(),
      ),
    );
    expect(screen.getByText('Buscando cerca de Lima.')).toBeInTheDocument();
  });

  it('si se deniega el permiso solo para cercanas no consulta y ofrece la ciudad', async () => {
    simularGeolocalizacion((_ok, fallo) => fallo({ code: 1 }));
    const { user } = renderConProviders(<BuscadorClinicas />);

    await user.click(screen.getByRole('button', { name: /usar mi ubicación/i }));

    expect(await screen.findByText(/No tienes permiso de ubicación activo/)).toBeInTheDocument();
    expect(buscarClinicasCercanas).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText('Ciudad'), 'lima');

    expect(await screen.findByText('Patitas Felices')).toBeInTheDocument();
    expect(buscarClinicasCercanas).toHaveBeenCalledWith({ lat: -12.0464, lng: -77.0428, radioKm: 10 }, expect.anything());
  });

  it('si el navegador no tiene geolocalización muestra el plan B', async () => {
    const { user } = renderConProviders(<BuscadorClinicas />);

    await user.click(screen.getByRole('button', { name: /usar mi ubicación/i }));

    expect(await screen.findByText(/no permite obtener la ubicación/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Ciudad')).toBeInTheDocument();
  });

  it('valida las coordenadas manuales y busca cuando son correctas', async () => {
    const { user } = renderConProviders(<BuscadorClinicas />);

    await user.click(screen.getByRole('button', { name: /elegir ciudad o coordenadas/i }));
    await user.type(screen.getByLabelText('Latitud'), '95');
    await user.click(screen.getByRole('button', { name: /buscar con estas coordenadas/i }));

    expect(screen.getByText('Escribe una latitud entre -90 y 90.')).toBeInTheDocument();
    expect(screen.getByText('Escribe una longitud entre -180 y 180.')).toBeInTheDocument();
    expect(screen.getByLabelText('Latitud')).toHaveAttribute('aria-invalid', 'true');
    expect(buscarClinicasCercanas).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Latitud'));
    await user.type(screen.getByLabelText('Latitud'), '-12,05');
    await user.type(screen.getByLabelText('Longitud'), '-77.04');
    await user.click(screen.getByRole('button', { name: /buscar con estas coordenadas/i }));

    expect(await screen.findByText('Patitas Felices')).toBeInTheDocument();
    expect(buscarClinicasCercanas).toHaveBeenCalledWith({ lat: -12.05, lng: -77.04, radioKm: 10 }, expect.anything());
  });

  it('sin resultados cercanos ofrece ampliar el radio y con el máximo ya no', async () => {
    vi.mocked(buscarClinicasCercanas).mockResolvedValue({ data: [], meta: { total: 0, radioKm: 10, limite: 20 } });
    const { user } = renderConProviders(<BuscadorClinicas />);
    await user.click(screen.getByRole('button', { name: /elegir ciudad o coordenadas/i }));
    await user.selectOptions(screen.getByLabelText('Ciudad'), 'lima');

    expect(await screen.findByText('No encontramos clínicas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /ampliar radio/i }));

    await waitFor(() =>
      expect(buscarClinicasCercanas).toHaveBeenLastCalledWith({ lat: -12.0464, lng: -77.0428, radioKm: 25 }, expect.anything()),
    );
    expect(screen.getByLabelText('Radio de búsqueda')).toHaveValue('25');

    await user.selectOptions(screen.getByLabelText('Radio de búsqueda'), '50');
    await screen.findByText('No encontramos clínicas');
    expect(screen.queryByRole('button', { name: /ampliar radio/i })).not.toBeInTheDocument();
  });

  it('en la búsqueda por necesidad sin resultados y con ubicación también ofrece ampliar el radio', async () => {
    vi.mocked(buscarClinicas).mockResolvedValue(respuesta([], { total: 0 }));
    const { user } = renderConProviders(<BuscadorClinicas />, { ruta: '/?etiquetas=CARDIOLOGIA' });
    await screen.findByText('No encontramos clínicas');
    await user.click(screen.getByRole('button', { name: /elegir ciudad o coordenadas/i }));
    await user.selectOptions(screen.getByLabelText('Ciudad'), 'lima');

    await user.click(await screen.findByRole('button', { name: /ampliar radio/i }));

    await waitFor(() =>
      expect(buscarClinicas).toHaveBeenLastCalledWith(
        { etiquetas: ['CARDIOLOGIA'], lat: -12.0464, lng: -77.0428, radioKm: 25 },
        expect.anything(),
      ),
    );
  });

  it('el error de la lista de cercanas muestra reintento', async () => {
    vi.mocked(buscarClinicasCercanas).mockRejectedValueOnce({
      response: { status: 500, data: { success: false, message: 'Error interno', error: { code: 'INTERNAL' } } },
    });
    const { user } = renderConProviders(<BuscadorClinicas />);
    await user.click(screen.getByRole('button', { name: /elegir ciudad o coordenadas/i }));
    await user.selectOptions(screen.getByLabelText('Ciudad'), 'lima');

    const alerta = await screen.findByRole('alert');
    await user.click(within(alerta).getByRole('button', { name: /reintentar/i }));

    expect(await screen.findByText('Patitas Felices')).toBeInTheDocument();
    expect(buscarClinicasCercanas).toHaveBeenCalledTimes(2);
  });
});
