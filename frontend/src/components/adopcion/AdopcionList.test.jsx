import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actualizarAdopcion, crearAdopcion, eliminarAdopcion, listarAdopciones, subirFotoAdopcion } from '../../services/adopcionService';
import { foto, mascotaPersonal } from '../../test/adopcion';
import { errorApi, pagina } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import { cambiosDeAdopcion, edadEnMeses, validarAdopcion } from './AdopcionForm';
import AdopcionList from './AdopcionList';

vi.mock('../../services/adopcionService');

const montar = (rol = 'VETERINARIO') => renderConProviders(<AdopcionList />, { usuario: usuarioDePrueba(rol), ruta: '/panel/adopciones' });

beforeEach(() => {
  window.URL.createObjectURL = vi.fn(() => 'blob:vista-previa');
  window.URL.revokeObjectURL = vi.fn();
  vi.mocked(listarAdopciones).mockReset().mockResolvedValue(pagina([mascotaPersonal('a', { nombre: 'Rocky', solicitudesPendientes: 2 }), mascotaPersonal('b', { nombre: 'Michi', especie: 'GATO', especieNombre: 'Gato', estado: 'EN_PROCESO' })]));
  // El servidor devuelve la mascota con lo enviado (así el formulario no ve diferencias que no existen).
  vi.mocked(crearAdopcion).mockReset().mockImplementation(async (p) => ({ ...mascotaPersonal('nueva', { raza: null, vacunado: false }), ...p, fotos: [], portadaUrl: null }));
  vi.mocked(actualizarAdopcion).mockReset().mockImplementation(async (id, cambios) => ({ ...mascotaPersonal(id), ...cambios }));
  vi.mocked(eliminarAdopcion).mockReset().mockResolvedValue(undefined);
  vi.mocked(subirFotoAdopcion).mockReset().mockImplementation(async () => ({ ...mascotaPersonal('nueva'), fotos: [foto('nueva', 1)] }));
});

describe('validación y payload', () => {
  const base = { nombre: 'Rocky', raza: '', anios: '2', meses: '6', descripcion: 'Muy cariñoso con todos', estadoSalud: '', caracter: '' };

  it('edadEnMeses combina años y meses o devuelve null si no son enteros', () => {
    expect(edadEnMeses('2', '6')).toBe(30);
    expect(edadEnMeses('0', '0')).toBe(0);
    expect(edadEnMeses('', '1')).toBeNull();
    expect(edadEnMeses('1.5', '0')).toBeNull();
  });

  it('valida nombre, edad y descripción', () => {
    expect(validarAdopcion(base)).toEqual({});
    expect(validarAdopcion({ ...base, nombre: 'a' }).nombre).toBeTruthy();
    expect(validarAdopcion({ ...base, anios: '', meses: '' }).edadMeses).toBeTruthy();
    expect(validarAdopcion({ ...base, meses: '12' }).edadMeses).toBeTruthy();
    expect(validarAdopcion({ ...base, anios: '31', meses: '0' }).edadMeses).toMatch(/30 años/);
    expect(validarAdopcion({ ...base, descripcion: 'corta' }).descripcion).toBeTruthy();
    expect(validarAdopcion({ ...base, estadoSalud: 'x'.repeat(501) }).estadoSalud).toBeTruthy();
    expect(validarAdopcion({ ...base, raza: 'x'.repeat(81) }).raza).toBeTruthy();
  });

  it('cambiosDeAdopcion manda solo lo cambiado, null para vaciar opcionales y no toca el estado de una adoptada', () => {
    const m = mascotaPersonal('a', { raza: 'Mestizo', estadoSalud: 'Bien' });
    const v = { nombre: 'Rocky', especie: 'PERRO', raza: '', sexo: 'MACHO', anios: '2', meses: '6', tamano: 'MEDIANO', descripcion: m.descripcion, estadoSalud: 'Bien', caracter: '', vacunado: true, esterilizado: true, estado: 'EN_PROCESO' };
    expect(cambiosDeAdopcion({ ...v, nombre: m.nombre }, m)).toEqual({ raza: null, esterilizado: true, estado: 'EN_PROCESO' });
    const adoptada = { ...m, estado: 'ADOPTADA' };
    expect(cambiosDeAdopcion({ ...v, nombre: m.nombre, raza: 'Mestizo', esterilizado: false, estado: 'DISPONIBLE' }, adoptada)).toEqual({});
  });
});

describe('AdopcionList: lista y filtros', () => {
  it('muestra carga y luego las mascotas con estado, fotos y solicitudes pendientes', async () => {
    montar();
    expect(screen.getByText('Cargando mascotas…')).toBeInTheDocument();
    const lista = await screen.findByRole('list', { name: 'Mascotas en adopción de la clínica' });
    expect(within(lista).getByText('Rocky')).toBeInTheDocument();
    expect(within(lista).getByText('En proceso de adopción')).toBeInTheDocument();
    expect(within(lista).getByRole('link', { name: '2 solicitudes pendientes' })).toHaveAttribute('href', '/panel/solicitudes-adopcion');
    expect(listarAdopciones).toHaveBeenCalledWith({ limite: 10, pagina: 1 }, expect.objectContaining({ signal: expect.anything() }));
  });

  it('sin mascotas invita a publicar la primera', async () => {
    vi.mocked(listarAdopciones).mockResolvedValue(pagina([]));
    montar();
    expect(await screen.findByText('Aún no publicas mascotas')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Publicar mi primera mascota' })).toBeInTheDocument();
  });

  it('si falla muestra el error con reintento', async () => {
    vi.mocked(listarAdopciones).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    const { user } = montar();
    expect(await screen.findByText('No pudimos cargar las mascotas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByRole('list', { name: 'Mascotas en adopción de la clínica' })).toBeInTheDocument();
  });

  it('filtra por estado y especie; sin resultados ofrece quitar los filtros', async () => {
    vi.mocked(listarAdopciones).mockResolvedValueOnce(pagina([mascotaPersonal('a')])).mockResolvedValue(pagina([]));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Mascotas en adopción de la clínica' });
    await user.selectOptions(screen.getByLabelText('Estado'), 'ADOPTADA');
    await waitFor(() => expect(listarAdopciones).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, estado: 'ADOPTADA' }, expect.anything()));
    expect(await screen.findByText('Sin resultados')).toBeInTheDocument();
    vi.mocked(listarAdopciones).mockResolvedValue(pagina([mascotaPersonal('a')]));
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await screen.findByRole('list', { name: 'Mascotas en adopción de la clínica' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Especie'), 'GATO');
    await waitFor(() => expect(listarAdopciones).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, especie: 'GATO' }, expect.anything()));
  });

  it('pagina los resultados', async () => {
    vi.mocked(listarAdopciones).mockResolvedValue(pagina([mascotaPersonal('a')], { total: 25, paginas: 3 }));
    const { user } = montar();
    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(listarAdopciones).toHaveBeenLastCalledWith({ limite: 10, pagina: 2 }, expect.anything()));
  });
});

describe('AdopcionList: estado y eliminación', () => {
  it('«Marcar en proceso» y «Marcar disponible» alternan con PATCH { estado }', async () => {
    const { user } = montar();
    await screen.findByText('Rocky');
    await user.click(screen.getByRole('button', { name: 'Marcar a Rocky en proceso' }));
    await waitFor(() => expect(actualizarAdopcion).toHaveBeenCalledWith('a', { estado: 'EN_PROCESO' }));
    expect(await screen.findByText(/«Rocky» ahora está en proceso de adopción/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Marcar a Michi como disponible' }));
    await waitFor(() => expect(actualizarAdopcion).toHaveBeenCalledWith('b', { estado: 'DISPONIBLE' }));
  });

  it('una mascota adoptada no ofrece alternar el estado', async () => {
    vi.mocked(listarAdopciones).mockResolvedValue(pagina([mascotaPersonal('a', { nombre: 'Rocky', estado: 'ADOPTADA' })]));
    montar();
    await screen.findByText('Rocky');
    expect(screen.queryByRole('button', { name: /Marcar a Rocky/ })).not.toBeInTheDocument();
  });

  it('si alternar falla (ya fue adoptada) avisa y recarga', async () => {
    vi.mocked(actualizarAdopcion).mockRejectedValue(errorApi(409, 'MASCOTA_NO_DISPONIBLE', 'Adoptada'));
    const { user } = montar();
    await screen.findByText('Rocky');
    await user.click(screen.getByRole('button', { name: 'Marcar a Rocky en proceso' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/ya fue adoptada/);
    await waitFor(() => expect(listarAdopciones).toHaveBeenCalledTimes(2));
  });

  it('eliminar pide confirmación y, si se acepta, elimina y recarga', async () => {
    const { user } = montar();
    await screen.findByText('Rocky');
    await user.click(screen.getByRole('button', { name: 'Eliminar Rocky' }));
    const dialogo = screen.getByRole('alertdialog', { name: 'Eliminar la mascota' });
    expect(within(dialogo).getByText('Rocky')).toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Eliminar mascota' }));
    await waitFor(() => expect(eliminarAdopcion).toHaveBeenCalledWith('a'));
    expect(await screen.findByText('«Rocky» eliminada.')).toBeInTheDocument();
    await waitFor(() => expect(listarAdopciones).toHaveBeenCalledTimes(2));
  });

  it('«Volver» no elimina', async () => {
    const { user } = montar();
    await screen.findByText('Rocky');
    await user.click(screen.getByRole('button', { name: 'Eliminar Rocky' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Volver' }));
    expect(eliminarAdopcion).not.toHaveBeenCalled();
  });

  it('una mascota con solicitudes no se elimina: se explica que se conserva su historial', async () => {
    vi.mocked(eliminarAdopcion).mockRejectedValue(errorApi(409, 'MASCOTA_CON_SOLICITUDES', 'Tiene solicitudes'));
    const { user } = montar();
    await screen.findByText('Rocky');
    await user.click(screen.getByRole('button', { name: 'Eliminar Rocky' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar mascota' }));
    expect(await screen.findByText(/se conserva su historial/)).toBeInTheDocument();
  });
});

describe('AdopcionList: enlaces al formulario', () => {
  it('«Publicar mascota» y «Editar» son enlaces a las páginas del formulario', async () => {
    montar();
    await screen.findByText('Rocky');
    expect(screen.getByRole('link', { name: 'Publicar mascota' })).toHaveAttribute('href', '/panel/adopciones/nueva');
    expect(screen.getByRole('link', { name: 'Editar Rocky' })).toHaveAttribute('href', '/panel/adopciones/a/editar');
  });
});
