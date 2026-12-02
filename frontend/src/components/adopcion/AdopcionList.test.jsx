import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actualizarAdopcion, crearAdopcion, eliminarAdopcion, listarAdopciones, subirFotoAdopcion } from '../../services/adopcionService';
import { foto, mascotaPersonal } from '../../test/adopcion';
import { errorApi, pagina } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import { cambiosDeAdopcion, edadEnMeses, validarAdopcion } from './AdopcionForm';
import AdopcionList from './AdopcionList';

vi.mock('../../services/adopcionService');

const montar = (rol = 'VETERINARIO') => renderConProviders(<AdopcionList />, { usuario: usuarioDePrueba(rol), ruta: '/panel/adopciones' });
const formulario = () => screen.getByRole('dialog', { name: /Publicar una mascota|Editar a/ });
const archivo = (nombre = 'foto.png') => new File([new Uint8Array(100)], nombre, { type: 'image/png' });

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
    expect(screen.getByRole('button', { name: 'Publicar mi primera mascota' })).toBeInTheDocument();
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

describe('AdopcionForm: publicar', () => {
  async function abrirNueva(user) {
    await screen.findByText('Rocky');
    await user.click(screen.getByRole('button', { name: 'Publicar mascota' }));
    return formulario();
  }
  const llenar = async (user, d) => {
    await user.type(within(d).getByLabelText(/^Nombre/), 'Luna');
    await user.clear(within(d).getByLabelText('Años'));
    await user.type(within(d).getByLabelText('Años'), '1');
    await user.clear(within(d).getByLabelText('Meses'));
    await user.type(within(d).getByLabelText('Meses'), '3');
    await user.type(within(d).getByLabelText(/^Su historia/), 'Rescatada de la calle, muy juguetona.');
  };

  it('valida los campos antes de enviar', async () => {
    const { user } = montar();
    const d = await abrirNueva(user);
    await user.click(within(d).getByRole('button', { name: 'Publicar mascota' }));
    expect(within(d).getByText('El nombre debe tener al menos 2 caracteres.')).toBeInTheDocument();
    expect(within(d).getByText('Cuenta su historia en al menos 10 caracteres.')).toBeInTheDocument();
    expect(crearAdopcion).not.toHaveBeenCalled();
  });

  it('antes de publicar explica que las fotos se agregan después', async () => {
    const { user } = montar();
    const d = await abrirNueva(user);
    expect(within(d).getByText(/Primero publica la ficha/)).toBeInTheDocument();
    expect(within(d).queryByLabelText('Agregar fotos')).not.toBeInTheDocument();
  });

  it('publica con el payload correcto (sin clinicaId ni estado) y queda abierto para agregar fotos', async () => {
    const { user } = montar();
    const d = await abrirNueva(user);
    await llenar(user, d);
    await user.selectOptions(within(d).getByLabelText(/^Especie/), 'GATO');
    await user.selectOptions(within(d).getByLabelText(/^Sexo/), 'HEMBRA');
    await user.selectOptions(within(d).getByLabelText(/^Tamaño/), 'PEQUENO');
    await user.click(within(d).getByLabelText('Vacunas al día'));
    await user.click(within(d).getByRole('button', { name: 'Publicar mascota' }));

    await waitFor(() => expect(crearAdopcion).toHaveBeenCalledTimes(1));
    expect(crearAdopcion).toHaveBeenCalledWith({
      nombre: 'Luna',
      especie: 'GATO',
      sexo: 'HEMBRA',
      edadMeses: 15,
      tamano: 'PEQUENO',
      descripcion: 'Rescatada de la calle, muy juguetona.',
      vacunado: true,
      esterilizado: false,
    });
    expect(await screen.findByText(/Mascota publicada\. Ahora puedes agregar sus fotos/)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Editar a Luna' })).toBeInTheDocument();
    expect(within(formulario()).getByLabelText('Agregar fotos')).toBeEnabled();
    await waitFor(() => expect(listarAdopciones).toHaveBeenCalledTimes(2)); // la lista de fondo se refrescó
  });

  it('tras publicar, un segundo envío edita (no crea un duplicado) y «Listo» cierra', async () => {
    const { user } = montar();
    const d = await abrirNueva(user);
    await llenar(user, d);
    await user.click(within(d).getByRole('button', { name: 'Publicar mascota' }));
    await screen.findByText(/Mascota publicada/);
    await user.click(within(formulario()).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(crearAdopcion).toHaveBeenCalledTimes(1);
    expect(actualizarAdopcion).not.toHaveBeenCalled(); // sin cambios no hay PATCH
  });

  it('puede agregar fotos en el mismo formulario una vez publicada', async () => {
    const { user } = montar();
    const d = await abrirNueva(user);
    await llenar(user, d);
    await user.click(within(d).getByRole('button', { name: 'Publicar mascota' }));
    await screen.findByText(/Mascota publicada/);
    const f = archivo('luna.png');
    fireEvent.change(within(formulario()).getByLabelText('Agregar fotos'), { target: { files: [f] } });
    await waitFor(() => expect(subirFotoAdopcion).toHaveBeenCalledWith('nueva', f, expect.anything()));
    expect(await within(formulario()).findByText('(1 de 4)')).toBeInTheDocument();
  });

  it('un error del servidor se muestra como alerta del formulario', async () => {
    vi.mocked(crearAdopcion).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Se cayó el servidor'));
    const { user } = montar();
    const d = await abrirNueva(user);
    await llenar(user, d);
    await user.click(within(d).getByRole('button', { name: 'Publicar mascota' }));
    expect(await within(d).findByText('Se cayó el servidor')).toBeInTheDocument();
  });

  it('«Cancelar» cierra sin crear nada', async () => {
    const { user } = montar();
    const d = await abrirNueva(user);
    await user.click(within(d).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(crearAdopcion).not.toHaveBeenCalled();
  });
});

describe('AdopcionForm: editar', () => {
  async function abrirEdicion(user, nombre = 'Rocky') {
    await screen.findByText(nombre);
    await user.click(screen.getByRole('button', { name: `Editar ${nombre}` }));
    return screen.getByRole('dialog', { name: `Editar a ${nombre}` });
  }

  it('precarga los valores y envía solo lo que cambió (PATCH parcial)', async () => {
    const { user } = montar();
    const d = await abrirEdicion(user);
    expect(within(d).getByLabelText(/^Nombre/)).toHaveValue('Rocky');
    expect(within(d).getByLabelText('Años')).toHaveValue(2);
    expect(within(d).getByLabelText('Meses')).toHaveValue(6);
    await user.click(within(d).getByLabelText('Esterilizado'));
    await user.click(within(d).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(actualizarAdopcion).toHaveBeenCalledWith('a', { esterilizado: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('vaciar la raza manda raza: null; sin cambios no se llama al servidor', async () => {
    const { user } = montar();
    let d = await abrirEdicion(user);
    await user.click(within(d).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(actualizarAdopcion).not.toHaveBeenCalled();

    d = await abrirEdicion(user);
    await user.clear(within(d).getByLabelText(/^Raza/));
    await user.click(within(d).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(actualizarAdopcion).toHaveBeenCalledWith('a', { raza: null }));
  });

  it('el selector de estado solo ofrece Disponible y En proceso', async () => {
    const { user } = montar();
    const d = await abrirEdicion(user);
    const opciones = within(within(d).getByLabelText('Estado')).getAllByRole('option').map((o) => o.value);
    expect(opciones).toEqual(['DISPONIBLE', 'EN_PROCESO']);
  });

  it('una mascota adoptada tiene el estado bloqueado y se explica', async () => {
    vi.mocked(listarAdopciones).mockResolvedValue(pagina([mascotaPersonal('a', { nombre: 'Rocky', estado: 'ADOPTADA' })]));
    const { user } = montar();
    const d = await abrirEdicion(user);
    expect(within(d).getByLabelText('Estado')).toBeDisabled();
    expect(within(d).getByText(/Ya fue adoptada: su estado no se puede cambiar/)).toBeInTheDocument();
  });

  it('muestra la galería con sus fotos y permite eliminar con confirmación fuera del formulario', async () => {
    const { user } = montar();
    const d = await abrirEdicion(user);
    expect(within(d).getByText('(1 de 4)')).toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: 'Eliminar la foto 1' }));
    expect(screen.getByRole('alertdialog', { name: 'Eliminar la foto' })).toBeInTheDocument();
  });
});
