import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cambiarEstadoClinica, crearClinica, listarClinicas } from '../../services/clinicaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Clinicas from './Clinicas';

vi.mock('../../services/clinicaService');

const errorApi = (status, codigo, mensaje) => ({
  response: { status, data: { success: false, message: mensaje, error: { code: codigo } } },
});

const PATITAS = {
  id: 'c-1',
  nombre: 'Veterinaria Patitas Felices',
  slug: 'patitas-felices',
  direccion: 'Av. Larco 1150, Miraflores, Lima',
  telefono: '01 555 1111',
  latitud: -12.12,
  longitud: -77.03,
  logoUrl: null,
  colorPrimario: '#0F766E',
  colorSecundario: '#F59E0B',
  estado: 'ACTIVA',
};
const WASI = {
  id: 'c-2',
  nombre: 'Clínica Veterinaria Wasi Mascotas',
  slug: 'wasi-mascotas',
  direccion: 'Jr. Ayacucho 450, Cusco',
  telefono: null,
  latitud: -13.5,
  longitud: -71.9,
  logoUrl: null,
  colorPrimario: '#1D4ED8',
  colorSecundario: '#F97316',
  estado: 'SUSPENDIDA',
};

const respuesta = (clinicas) => ({ data: clinicas, meta: { total: clinicas.length } });

function simularPantalla(esEscritorio) {
  window.matchMedia = (consulta) => ({
    matches: esEscritorio,
    media: consulta,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
}

function montar(opciones = {}) {
  return renderConProviders(<Clinicas />, { ruta: '/superadmin/clinicas', usuario: usuarioDePrueba('SUPER_ADMIN'), ...opciones });
}

beforeEach(() => {
  simularPantalla(true);
  vi.mocked(listarClinicas).mockResolvedValue(respuesta([PATITAS, WASI]));
  vi.mocked(cambiarEstadoClinica).mockResolvedValue({ ...PATITAS, estado: 'SUSPENDIDA' });
});

describe('Clinicas: estados de la lista', () => {
  it('el resumen cuenta clínicas registradas, activas y suspendidas (solo sin filtro)', async () => {
    montar();
    const resumen = await screen.findByRole('group', { name: 'Resumen de la plataforma' });
    expect(within(resumen).getByText('Clínicas registradas').nextSibling).toHaveTextContent('2');
    expect(within(resumen).getByText('Activas').nextSibling).toHaveTextContent('1');
    expect(within(resumen).getByText('Suspendidas').nextSibling).toHaveTextContent('1');
  });

  it('muestra un indicador de carga y luego la tabla con el total', async () => {
    let resolver;
    vi.mocked(listarClinicas).mockReturnValue(new Promise((resolve) => (resolver = resolve)));
    montar();

    expect(screen.getByRole('heading', { level: 1, name: 'Clínicas' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Cargando clínicas' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    resolver(respuesta([PATITAS, WASI]));
    expect(await screen.findByRole('table', { name: 'Clínicas de la plataforma' })).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Cargando clínicas' })).not.toBeInTheDocument();
    expect(screen.getByText('2 clínicas')).toBeInTheDocument();
  });

  it('la tabla muestra nombre, slug, dirección, estado, colores y acciones de cada clínica', async () => {
    montar();
    const tabla = await screen.findByRole('table');
    const filaPatitas = within(tabla).getByRole('row', { name: /Veterinaria Patitas Felices/ });
    expect(within(filaPatitas).getByText('patitas-felices')).toBeInTheDocument();
    expect(within(filaPatitas).getByText('Av. Larco 1150, Miraflores, Lima')).toBeInTheDocument();
    expect(within(filaPatitas).getByText('Activa')).toBeInTheDocument();
    expect(within(filaPatitas).getByRole('img', { name: 'Color primario #0F766E' })).toBeInTheDocument();
    expect(within(filaPatitas).getByRole('img', { name: 'Color secundario #F59E0B' })).toBeInTheDocument();
    expect(within(filaPatitas).getByRole('button', { name: 'Suspender Veterinaria Patitas Felices' })).toBeEnabled();
    expect(within(filaPatitas).getByRole('link', { name: /Ver ficha pública/ })).toHaveAttribute('href', '/c/patitas-felices');

    const filaWasi = within(tabla).getByRole('row', { name: /Wasi Mascotas/ });
    expect(within(filaWasi).getByText('Suspendida')).toBeInTheDocument();
    expect(within(filaWasi).getByRole('button', { name: /Reactivar Clínica Veterinaria Wasi/ })).toBeInTheDocument();
    // Una clínica suspendida no tiene ficha pública a la que enlazar.
    expect(within(filaWasi).queryByRole('link')).not.toBeInTheDocument();
  });

  it('en pantallas estrechas usa tarjetas en lugar de tabla', async () => {
    simularPantalla(false);
    montar();
    expect(await screen.findByText('Jr. Ayacucho 450, Cusco')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    const tarjetas = screen.getAllByRole('listitem');
    expect(tarjetas).toHaveLength(2);
    expect(within(tarjetas[0]).getByRole('heading', { name: 'Veterinaria Patitas Felices' })).toBeInTheDocument();
    expect(within(tarjetas[0]).getByText('/patitas-felices')).toBeInTheDocument();
    expect(within(tarjetas[0]).getByText('Activa')).toBeInTheDocument();
    expect(within(tarjetas[1]).getByText('Suspendida')).toBeInTheDocument();
    expect(within(tarjetas[1]).getByRole('button', { name: /Reactivar/ })).toBeInTheDocument();
  });

  it('sin clínicas muestra el estado vacío con «Crear la primera clínica», que abre el formulario', async () => {
    vi.mocked(listarClinicas).mockResolvedValue(respuesta([]));
    const { user } = montar();

    expect(await screen.findByText('Aún no hay clínicas')).toBeInTheDocument();
    expect(screen.getByText('0 clínicas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Crear la primera clínica' }));
    expect(screen.getByRole('dialog', { name: 'Nueva clínica' })).toBeInTheDocument();
  });

  it('si la carga falla muestra el error con «Reintentar», que vuelve a pedir la lista', async () => {
    vi.mocked(listarClinicas).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Error interno del servidor'));
    const { user } = montar();

    expect(await screen.findByText('Error interno del servidor')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(/clínicas$/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(listarClinicas).toHaveBeenCalledTimes(2);
  });
});

describe('Clinicas: filtro por estado', () => {
  it('pide todas al inicio y vuelve a pedir con el estado elegido', async () => {
    const { user } = montar();
    await screen.findByRole('table');
    expect(listarClinicas).toHaveBeenLastCalledWith({}, expect.objectContaining({ signal: expect.anything() }));

    vi.mocked(listarClinicas).mockResolvedValue(respuesta([WASI]));
    await user.selectOptions(screen.getByLabelText('Filtrar por estado'), 'SUSPENDIDA');

    await waitFor(() =>
      expect(listarClinicas).toHaveBeenLastCalledWith({ estado: 'SUSPENDIDA' }, expect.objectContaining({ signal: expect.anything() })),
    );
    expect(await screen.findByText('1 clínica')).toBeInTheDocument();
    expect(screen.queryByText('Veterinaria Patitas Felices')).not.toBeInTheDocument();
    expect(screen.getByText('Clínica Veterinaria Wasi Mascotas')).toBeInTheDocument();

    vi.mocked(listarClinicas).mockResolvedValue(respuesta([PATITAS]));
    await user.selectOptions(screen.getByLabelText('Filtrar por estado'), 'ACTIVA');
    await waitFor(() =>
      expect(listarClinicas).toHaveBeenLastCalledWith({ estado: 'ACTIVA' }, expect.objectContaining({ signal: expect.anything() })),
    );
    expect(await screen.findByText('Veterinaria Patitas Felices')).toBeInTheDocument();
  });

  it('un filtro sin resultados ofrece «Ver todas»', async () => {
    const { user } = montar();
    await screen.findByRole('table');

    vi.mocked(listarClinicas).mockResolvedValue(respuesta([]));
    await user.selectOptions(screen.getByLabelText('Filtrar por estado'), 'SUSPENDIDA');
    expect(await screen.findByText('No hay clínicas suspendidas')).toBeInTheDocument();

    vi.mocked(listarClinicas).mockResolvedValue(respuesta([PATITAS, WASI]));
    await user.click(screen.getByRole('button', { name: 'Ver todas' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.getByLabelText('Filtrar por estado')).toHaveValue('');
  });
});

describe('Clinicas: suspender y reactivar', () => {
  it('suspender pide confirmación (peligro), explica el efecto y no llama a la API hasta confirmar', async () => {
    const { user } = montar();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Suspender Veterinaria Patitas Felices' }));
    const dialogo = screen.getByRole('dialog', { name: 'Suspender clínica' });
    expect(within(dialogo).getByText(/su personal perderá el acceso/)).toBeInTheDocument();
    expect(within(dialogo).getByText(/desaparecerá del buscador público/)).toBeInTheDocument();
    expect(cambiarEstadoClinica).not.toHaveBeenCalled();

    // Cancelar no cambia nada.
    await user.click(within(dialogo).getByRole('button', { name: 'Volver' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(cambiarEstadoClinica).not.toHaveBeenCalled();
  });

  it('al confirmar la suspensión llama al PATCH, avisa con un toast y recarga la lista actualizada', async () => {
    const { user } = montar();
    await screen.findByRole('table');
    vi.mocked(listarClinicas).mockResolvedValue(respuesta([{ ...PATITAS, estado: 'SUSPENDIDA' }, WASI]));

    await user.click(screen.getByRole('button', { name: 'Suspender Veterinaria Patitas Felices' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Suspender' }));

    await waitFor(() => expect(cambiarEstadoClinica).toHaveBeenCalledWith('c-1', 'SUSPENDIDA'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Clínica «Veterinaria Patitas Felices» suspendida.')).toBeInTheDocument();
    expect(listarClinicas).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole('button', { name: 'Reactivar Veterinaria Patitas Felices' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Suspender Veterinaria Patitas Felices' })).not.toBeInTheDocument();
  });

  it('reactivar usa un diálogo no destructivo y envía ACTIVA', async () => {
    vi.mocked(cambiarEstadoClinica).mockResolvedValue({ ...WASI, estado: 'ACTIVA' });
    const { user } = montar();
    await screen.findByRole('table');
    vi.mocked(listarClinicas).mockResolvedValue(respuesta([PATITAS, { ...WASI, estado: 'ACTIVA' }]));

    await user.click(screen.getByRole('button', { name: /Reactivar Clínica Veterinaria Wasi/ }));
    const dialogo = screen.getByRole('dialog', { name: 'Reactivar clínica' });
    expect(within(dialogo).getByText(/reaparecerá en el buscador público/)).toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Reactivar' }));

    await waitFor(() => expect(cambiarEstadoClinica).toHaveBeenCalledWith('c-2', 'ACTIVA'));
    expect(await screen.findByText('Clínica «Clínica Veterinaria Wasi Mascotas» reactivada.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText('Activa')).toHaveLength(2));
  });

  it('si el PATCH falla deja el diálogo abierto con el error y no recarga la lista', async () => {
    vi.mocked(cambiarEstadoClinica).mockRejectedValue(errorApi(404, 'CLINICA_NO_ENCONTRADA', 'Clínica no encontrada'));
    const { user } = montar();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Suspender Veterinaria Patitas Felices' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Suspender' }));

    expect(await within(screen.getByRole('dialog')).findByText('Clínica no encontrada')).toBeInTheDocument();
    expect(listarClinicas).toHaveBeenCalledTimes(1);

    // Cancelar limpia el error: al reabrir no aparece el mensaje anterior.
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Volver' }));
    await user.click(screen.getByRole('button', { name: 'Suspender Veterinaria Patitas Felices' }));
    expect(within(screen.getByRole('dialog')).queryByText('Clínica no encontrada')).not.toBeInTheDocument();
  });

  it('funciona igual desde las tarjetas del móvil', async () => {
    simularPantalla(false);
    const { user } = montar();
    await screen.findByText('Jr. Ayacucho 450, Cusco');

    await user.click(screen.getByRole('button', { name: 'Suspender Veterinaria Patitas Felices' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Suspender' }));
    await waitFor(() => expect(cambiarEstadoClinica).toHaveBeenCalledWith('c-1', 'SUSPENDIDA'));
  });
});

describe('Clinicas: alta de clínica', () => {
  it('«Nueva clínica» abre el formulario; al crear muestra toast y resumen con slug y correo, y recarga la lista', async () => {
    vi.mocked(crearClinica).mockResolvedValue({
      clinica: { ...PATITAS, id: 'c-3', nombre: 'Clínica Nueva', slug: 'clinica-nueva' },
      admin: { id: 'u-3', nombre: 'Ana Admin', email: 'ana@nueva.test', rol: 'ADMIN_CLINICA' },
    });
    const { user } = montar();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Nueva clínica' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nueva clínica' });
    await user.type(within(dialogo).getByLabelText(/^Nombre\*?$/), 'Clínica Nueva');
    await user.type(within(dialogo).getByLabelText(/^Dirección/), 'Av. Siempre Viva 742');
    await user.type(within(dialogo).getByLabelText(/^Latitud/), '-12.05');
    await user.type(within(dialogo).getByLabelText(/^Longitud/), '-77.04');
    await user.type(within(dialogo).getByLabelText(/Nombre del administrador/), 'Ana Admin');
    await user.type(within(dialogo).getByLabelText(/Correo del administrador/), 'ana@nueva.test');
    await user.type(within(dialogo).getByLabelText(/Contraseña inicial/), 'Secreta123');
    await user.click(within(dialogo).getByRole('button', { name: 'Crear clínica' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Crear la clínica y su administrador' })).getByRole('button', { name: 'Crear clínica' }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(crearClinica).toHaveBeenCalledWith(
      expect.objectContaining({ nombre: 'Clínica Nueva', adminEmail: 'ana@nueva.test', latitud: -12.05, longitud: -77.04 }),
    );
    expect(screen.getByText('Clínica «Clínica Nueva» creada.')).toBeInTheDocument();
    const resumen = screen.getByText('Clínica creada').closest('[role="status"]');
    expect(resumen).toHaveTextContent('/c/clinica-nueva');
    expect(resumen).toHaveTextContent('ana@nueva.test');
    // La contraseña nunca aparece en pantalla.
    expect(document.body).not.toHaveTextContent('Secreta123');
    expect(listarClinicas).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole('button', { name: 'Cerrar resumen' }));
    expect(screen.queryByText('Clínica creada')).not.toBeInTheDocument();
  });

  it('cancelar el formulario no crea nada ni recarga', async () => {
    const { user } = montar();
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Nueva clínica' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(crearClinica).not.toHaveBeenCalled();
    expect(listarClinicas).toHaveBeenCalledTimes(1);
  });
});
