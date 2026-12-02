import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTenant } from '../../context/TenantProvider';
import { crearCita } from '../../services/citaService';
import { listarVeterinariosPublicos } from '../../services/clinicaService';
import { buscarPacientePorEmail, listarPacientes } from '../../services/pacienteService';
import { obtenerDisponibilidad } from '../../services/disponibilidadService';
import { listarServicios } from '../../services/servicioService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import NuevaCitaStaff from './NuevaCitaStaff';

vi.mock('../../services/citaService');
vi.mock('../../services/clinicaService');
vi.mock('../../services/pacienteService');
vi.mock('../../services/servicioService');
vi.mock('../../services/disponibilidadService');
vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));

// "Ahora" = 18/11/2026 10:00 en Lima.
const AHORA = new Date('2026-11-18T15:00:00.000Z');

const PACIENTES = [
  {
    id: 'p1',
    nombre: 'María Quispe',
    emailEnmascarado: 'm***@vetsaas.test',
    mascotas: [
      { id: 'mas-1', nombre: 'Firulais', especie: 'Perro' },
      { id: 'mas-2', nombre: 'Michi', especie: 'Gato' },
    ],
  },
  { id: 'p2', nombre: 'Juan Pérez', emailEnmascarado: 'j***@vetsaas.test', mascotas: [] },
];
const SERVICIOS = [
  { id: 'srv-1', nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30, precio: 60, activo: true },
  { id: 'srv-2', nombre: 'Teleconsulta', nombreIcono: 'Video', duracionMin: 30, precio: 40, activo: true },
];
const VETERINARIOS = [
  { id: 'vet-1', nombre: 'Dra. Rosa Quispe' },
  { id: 'vet-2', nombre: 'Dr. Luis Paz' },
];

const errorApi = (status, code, message) => ({ response: { status, data: { message, error: { code } } } });

function montar(rol = 'ADMIN_CLINICA', props = {}) {
  const onCerrar = vi.fn();
  const onCreada = vi.fn();
  const utils = renderConProviders(<NuevaCitaStaff abierto onCerrar={onCerrar} onCreada={onCreada} {...props} />, {
    usuario: usuarioDePrueba(rol, { id: 'vet-1', nombre: 'Dra. Rosa Quispe' }),
  });
  return { ...utils, onCerrar, onCreada };
}

const dialogo = () => screen.getByRole('dialog', { name: 'Nueva cita' });
const paso = () => within(dialogo()).getByText(/^Paso \d de 7$/).textContent;
const titulo = () => within(dialogo()).getByRole('heading', { level: 3 }).textContent;
const siguiente = (user) => user.click(within(dialogo()).getByRole('button', { name: /siguiente/i }));
const atras = (user) => user.click(within(dialogo()).getByRole('button', { name: /atrás/i }));

/** Elige un paciente de la lista. */
async function elegirPaciente(user, nombre = 'María Quispe') {
  await user.click(await within(dialogo()).findByRole('radio', { name: new RegExp(nombre) }));
}

/** Avanza el asistente hasta el paso indicado (0..6) con datos por defecto. */
async function avanzarHasta(user, destino, { rol = 'ADMIN_CLINICA', servicio = /Consulta general/ } = {}) {
  if (destino >= 1) {
    await elegirPaciente(user);
    await siguiente(user);
  }
  if (destino >= 2) {
    await user.click(within(dialogo()).getByRole('radio', { name: /Firulais/ }));
    await siguiente(user);
  }
  if (destino >= 3) {
    await user.click(await within(dialogo()).findByRole('radio', { name: servicio }));
    await siguiente(user);
  }
  if (destino >= 4) {
    if (rol === 'ADMIN_CLINICA') await user.click(await within(dialogo()).findByRole('radio', { name: /Rosa Quispe/ }));
    await siguiente(user);
  }
  if (destino >= 5) {
    fireEvent.change(within(dialogo()).getByLabelText('Fecha*'), { target: { value: '2026-11-20' } });
    await user.click(within(dialogo()).getByRole('button', { name: '10:00' }));
    await siguiente(user);
  }
  if (destino >= 6) await siguiente(user);
}

async function programar(user) {
  await user.click(within(dialogo()).getByRole('button', { name: 'Programar cita' }));
  return screen.getByRole('dialog', { name: 'Programar la cita' });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AHORA);
  vi.mocked(listarPacientes).mockReset().mockResolvedValue({ data: PACIENTES, meta: { total: 2, limite: 100 } });
  vi.mocked(buscarPacientePorEmail).mockReset();
  vi.mocked(listarServicios).mockReset().mockResolvedValue(SERVICIOS);
  vi.mocked(listarVeterinariosPublicos).mockReset().mockResolvedValue(VETERINARIOS);
  vi.mocked(crearCita).mockReset().mockResolvedValue({ id: 'cita-nueva', estado: 'CONFIRMADA', origen: 'CLINICA' });
  vi.mocked(obtenerDisponibilidad)
    .mockReset()
    .mockResolvedValue({ fecha: '2026-11-20', zonaHoraria: 'America/Lima', restringido: false, bloques: [], ocupados: [] });
  vi.mocked(useTenant).mockReturnValue({ clinica: { id: 'clinica-1', nombre: 'Patitas Felices' } });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('NuevaCitaStaff: apertura y estructura', () => {
  it('cerrado no pinta nada y no pide datos', () => {
    renderConProviders(<NuevaCitaStaff abierto={false} onCerrar={vi.fn()} />, { usuario: usuarioDePrueba('ADMIN_CLINICA') });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(listarPacientes).not.toHaveBeenCalled();
  });

  it('es un diálogo con 7 pasos, empieza por «Paciente» y marca el paso actual', async () => {
    montar();
    expect(dialogo()).toHaveAttribute('aria-modal', 'true');
    expect(paso()).toBe('Paso 1 de 7');
    expect(titulo()).toBe('Paciente');
    const progreso = within(dialogo()).getByRole('navigation', { name: 'Progreso de la cita' });
    expect(within(progreso).getAllByRole('listitem')).toHaveLength(7);
    expect(progreso.querySelector('[aria-current="step"]')).toHaveTextContent('Paciente');
  });

  it('«Cancelar» (primer paso) y la X cierran el diálogo', async () => {
    const { user, onCerrar } = montar();
    await user.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));
    await user.click(within(dialogo()).getByRole('button', { name: 'Cerrar' }));
    expect(onCerrar).toHaveBeenCalledTimes(2);
  });

  it('no avanza sin elegir y explica qué falta en cada paso', async () => {
    const { user } = montar();

    await siguiente(user);
    expect(within(dialogo()).getByText('Elige un paciente para continuar.')).toBeInTheDocument();
    expect(paso()).toBe('Paso 1 de 7');

    await avanzarHasta(user, 1);
    await siguiente(user);
    expect(within(dialogo()).getByText('Elige la mascota que será atendida.')).toBeInTheDocument();

    await user.click(within(dialogo()).getByRole('radio', { name: /Firulais/ }));
    await siguiente(user);
    await siguiente(user);
    expect(within(dialogo()).getByText('Elige un servicio para continuar.')).toBeInTheDocument();

    await user.click(await within(dialogo()).findByRole('radio', { name: /Consulta general/ }));
    await siguiente(user);
    await siguiente(user);
    expect(within(dialogo()).getByText('Elige un veterinario para continuar.')).toBeInTheDocument();

    await user.click(await within(dialogo()).findByRole('radio', { name: /Rosa Quispe/ }));
    await siguiente(user);
    await siguiente(user);
    expect(within(dialogo()).getByText('Elige una fecha.')).toBeInTheDocument();
  });

  it('Atrás conserva lo elegido', async () => {
    const { user } = montar();
    await avanzarHasta(user, 3);
    expect(titulo()).toBe('Veterinario');

    await atras(user);
    expect(within(dialogo()).getByRole('radio', { name: /Consulta general/ })).toBeChecked();
    await atras(user);
    expect(within(dialogo()).getByRole('radio', { name: /Firulais/ })).toBeChecked();
    await atras(user);
    expect(within(dialogo()).getByRole('radio', { name: /María Quispe/ })).toBeChecked();
  });
});

describe('NuevaCitaStaff: paso Paciente (lista)', () => {
  it('muestra el estado de carga mientras llegan los pacientes', async () => {
    vi.mocked(listarPacientes).mockReturnValue(new Promise(() => {}));
    montar();
    expect(within(dialogo()).getByText('Cargando pacientes…')).toBeInTheDocument();
  });

  it('lista los pacientes de la clínica (sin teléfono ni correo completo)', async () => {
    montar();
    const radio = await within(dialogo()).findByRole('radio', { name: /María Quispe/ });
    expect(radio).toBeInTheDocument();
    expect(within(dialogo()).getByText('m***@vetsaas.test')).toBeInTheDocument();
    expect(within(dialogo()).getByText('2 mascotas: Firulais, Michi')).toBeInTheDocument();
    expect(within(dialogo()).getByText('Sin mascotas registradas')).toBeInTheDocument();
    expect(listarPacientes).toHaveBeenCalledWith({ q: '' }, expect.objectContaining({ signal: expect.anything() }));
  });

  it('filtra por nombre con un pequeño retraso (no pide en cada tecla)', async () => {
    const { user } = montar();
    await within(dialogo()).findByRole('radio', { name: /María Quispe/ });
    vi.mocked(listarPacientes).mockClear();
    vi.mocked(listarPacientes).mockResolvedValue({ data: [PACIENTES[1]], meta: { total: 1, limite: 100 } });

    await user.type(within(dialogo()).getByLabelText('Buscar por nombre'), 'Juan');

    await waitFor(() => expect(listarPacientes).toHaveBeenLastCalledWith({ q: 'Juan' }, expect.anything()));
    expect(vi.mocked(listarPacientes).mock.calls.length).toBeLessThanOrEqual(2);
    expect(await within(dialogo()).findByRole('radio', { name: /Juan Pérez/ })).toBeInTheDocument();
    expect(within(dialogo()).queryByRole('radio', { name: /María Quispe/ })).not.toBeInTheDocument();
  });

  it('sin coincidencias sugiere buscar por email exacto', async () => {
    vi.mocked(listarPacientes).mockResolvedValue({ data: [], meta: { total: 0, limite: 100 } });
    const { user } = montar();
    await user.type(within(dialogo()).getByLabelText('Buscar por nombre'), 'Zzz');
    expect(await within(dialogo()).findByText('Ningún paciente coincide')).toBeInTheDocument();
    expect(within(dialogo()).getByText(/busca al cliente por su email exacto/)).toBeInTheDocument();
  });

  it('un error al cargar permite reintentar', async () => {
    vi.mocked(listarPacientes).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Fallo del servidor'));
    const { user } = montar();
    expect(await within(dialogo()).findByRole('alert')).toHaveTextContent('Fallo del servidor');
    await user.click(within(dialogo()).getByRole('button', { name: 'Reintentar' }));
    expect(await within(dialogo()).findByRole('radio', { name: /María Quispe/ })).toBeInTheDocument();
  });

  it('avisa si el servidor recortó la lista (más de 100)', async () => {
    vi.mocked(listarPacientes).mockResolvedValue({ data: PACIENTES, meta: { total: 140, limite: 100 } });
    montar();
    expect(await within(dialogo()).findByText(/de 140: afina la búsqueda/)).toBeInTheDocument();
  });

  it('elegir un paciente lo anuncia y cambiar de paciente descarta la mascota ya elegida', async () => {
    const { user } = montar();
    await avanzarHasta(user, 2);
    await atras(user); // vuelve a Mascota
    await atras(user); // vuelve a Paciente
    expect(within(dialogo()).getByText('María Quispe', { selector: 'strong' })).toBeInTheDocument();

    await elegirPaciente(user, 'Juan Pérez');
    await siguiente(user);
    // Juan no tiene mascotas.
    expect(await within(dialogo()).findByText('Este paciente no tiene mascotas')).toBeInTheDocument();
    await siguiente(user);
    expect(within(dialogo()).getByText('Elige la mascota que será atendida.')).toBeInTheDocument();
    expect(paso()).toBe('Paso 2 de 7');
  });
});

describe('NuevaCitaStaff: paso Paciente (buscar por email exacto)', () => {
  const irAPestanaEmail = async (user) => {
    await user.click(within(dialogo()).getByRole('tab', { name: 'Buscar por email exacto' }));
  };
  const buscar = async (user, correo = 'cliente@vetsaas.test') => {
    await user.type(within(dialogo()).getByLabelText('Correo exacto del cliente'), correo);
    await user.click(within(dialogo()).getByRole('button', { name: 'Buscar cliente' }));
  };
  const confirmarBusqueda = (user) =>
    user.click(within(screen.getByRole('dialog', { name: 'Buscar cliente por correo' })).getByRole('button', { name: 'Buscar cliente' }));

  it('las pestañas se manejan con teclado (flechas)', async () => {
    const { user } = montar();
    const lista = within(dialogo()).getByRole('tab', { name: 'Pacientes de la clínica' });
    expect(lista).toHaveAttribute('aria-selected', 'true');
    lista.focus();
    await user.keyboard('{ArrowRight}');
    expect(within(dialogo()).getByRole('tab', { name: 'Buscar por email exacto' })).toHaveAttribute('aria-selected', 'true');
    expect(within(dialogo()).getByLabelText('Correo exacto del cliente')).toBeInTheDocument();
  });

  it('pide confirmación (con el correo enmascarado) ANTES de consultar', async () => {
    const { user } = montar();
    await irAPestanaEmail(user);
    await buscar(user);

    const confirmacion = screen.getByRole('dialog', { name: 'Buscar cliente por correo' });
    expect(within(confirmacion).getByText('c***@vetsaas.test')).toBeInTheDocument();
    expect(within(confirmacion).getByText(/nunca su teléfono ni su correo completo/)).toBeInTheDocument();
    expect(buscarPacientePorEmail).not.toHaveBeenCalled();

    await user.click(within(confirmacion).getByRole('button', { name: 'Volver' }));
    expect(buscarPacientePorEmail).not.toHaveBeenCalled();
  });

  it('muestra nombre y mascotas del resultado y exige confirmar que es el paciente correcto', async () => {
    vi.mocked(buscarPacientePorEmail).mockResolvedValue({
      id: 'p9',
      nombre: 'Lucía Torres',
      mascotas: [{ id: 'mas-9', nombre: 'Toby', especie: 'Perro' }],
    });
    const { user } = montar();
    await irAPestanaEmail(user);
    await buscar(user);
    await confirmarBusqueda(user);

    expect(buscarPacientePorEmail).toHaveBeenCalledWith('cliente@vetsaas.test');
    const resultado = await within(dialogo()).findByRole('region', { name: 'Cliente encontrado' });
    expect(within(resultado).getByText('Lucía Torres')).toBeInTheDocument();
    expect(within(resultado).getByText('1 mascota: Toby')).toBeInTheDocument();
    expect(within(resultado).getByText(/¿Es el paciente correcto\?/)).toBeInTheDocument();
    expect(within(resultado).queryByText(/@/)).not.toBeInTheDocument();

    // Todavía NO está elegido: no se puede avanzar.
    await siguiente(user);
    expect(within(dialogo()).getByText('Elige un paciente para continuar.')).toBeInTheDocument();

    await user.click(within(resultado).getByRole('button', { name: 'Sí, es este paciente' }));
    expect(within(resultado).getByText('Paciente elegido: Lucía Torres')).toBeInTheDocument();

    await siguiente(user);
    expect(titulo()).toBe('Mascota');
    expect(within(dialogo()).getByRole('radio', { name: /Toby/ })).toBeInTheDocument();
  });

  it('«No, buscar otro» descarta el resultado sin elegir', async () => {
    vi.mocked(buscarPacientePorEmail).mockResolvedValue({ id: 'p9', nombre: 'Lucía Torres', mascotas: [] });
    const { user } = montar();
    await irAPestanaEmail(user);
    await buscar(user);
    await confirmarBusqueda(user);

    await user.click(await within(dialogo()).findByRole('button', { name: 'No, buscar otro' }));
    expect(within(dialogo()).queryByRole('region', { name: 'Cliente encontrado' })).not.toBeInTheDocument();
    await siguiente(user);
    expect(within(dialogo()).getByText('Elige un paciente para continuar.')).toBeInTheDocument();
  });

  it('un correo sin formato válido se corrige en línea y no consulta', async () => {
    const { user } = montar();
    await irAPestanaEmail(user);
    await buscar(user, 'no-es-correo');

    expect(within(dialogo()).getByText(/Escribe un correo completo/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Buscar cliente por correo' })).not.toBeInTheDocument();
    expect(buscarPacientePorEmail).not.toHaveBeenCalled();
  });

  it('404 PACIENTE_NO_ENCONTRADO explica que no hay un cliente activo con ese correo', async () => {
    vi.mocked(buscarPacientePorEmail).mockRejectedValue(errorApi(404, 'PACIENTE_NO_ENCONTRADO', 'No hay un cliente con ese correo'));
    const { user } = montar();
    await irAPestanaEmail(user);
    await buscar(user);
    await confirmarBusqueda(user);

    expect(await within(dialogo()).findByText(/No hay un cliente activo con ese correo/)).toBeInTheDocument();
    expect(within(dialogo()).queryByRole('region', { name: 'Cliente encontrado' })).not.toBeInTheDocument();
  });

  it('otros errores se muestran como error', async () => {
    vi.mocked(buscarPacientePorEmail).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Fallo del servidor'));
    const { user } = montar();
    await irAPestanaEmail(user);
    await buscar(user);
    await confirmarBusqueda(user);

    expect(await within(dialogo()).findByRole('alert')).toHaveTextContent('Fallo del servidor');
  });
});

describe('NuevaCitaStaff: flujo completo y envío', () => {
  it('ADMIN: recorre los 7 pasos, confirma con el resumen y llama a crearCita (sin clinicaId, con veterinarioId)', async () => {
    const { user, onCreada } = montar('ADMIN_CLINICA');
    await avanzarHasta(user, 5);
    expect(titulo()).toBe('Modalidad y motivo');
    await user.type(within(dialogo()).getByLabelText(/Motivo de la consulta/), '  Vacuna anual ');
    await siguiente(user);

    expect(paso()).toBe('Paso 7 de 7');
    expect(titulo()).toBe('Resumen');
    expect(within(dialogo()).getByText('María Quispe')).toBeInTheDocument();
    expect(within(dialogo()).getByText('Firulais · Perro')).toBeInTheDocument();
    expect(within(dialogo()).getByText('Vacuna anual')).toBeInTheDocument();

    const confirmacion = await programar(user);
    expect(crearCita).not.toHaveBeenCalled();
    expect(within(confirmacion).getByText('María Quispe')).toBeInTheDocument();
    expect(within(confirmacion).getByText('m***@vetsaas.test')).toBeInTheDocument();
    expect(within(confirmacion).getByText('Firulais · Perro')).toBeInTheDocument();
    expect(within(confirmacion).getByText('Dra. Rosa Quispe')).toBeInTheDocument();
    expect(within(confirmacion).getByText(/20 nov 2026, 10:00/)).toBeInTheDocument();
    expect(within(confirmacion).getByText('Presencial')).toBeInTheDocument();
    expect(within(confirmacion).getByText('Vacuna anual')).toBeInTheDocument();

    await user.click(within(confirmacion).getByRole('button', { name: 'Programar cita' }));

    expect(crearCita).toHaveBeenCalledTimes(1);
    expect(crearCita).toHaveBeenCalledWith({
      servicioId: 'srv-1',
      mascotaId: 'mas-1',
      fechaHora: '2026-11-20T10:00:00-05:00',
      modalidad: 'PRESENCIAL',
      veterinarioId: 'vet-1',
      motivo: 'Vacuna anual',
    });
    expect(await screen.findByText('Cita programada y confirmada')).toBeInTheDocument();
    expect(onCreada).toHaveBeenCalledWith({ id: 'cita-nueva', estado: 'CONFIRMADA', origen: 'CLINICA' });
  });

  it('VETERINARIO: el veterinario va fijo y deshabilitado, no pide la lista y no envía veterinarioId', async () => {
    const { user } = montar('VETERINARIO');
    await avanzarHasta(user, 3, { rol: 'VETERINARIO' });

    expect(titulo()).toBe('Veterinario');
    const select = within(dialogo()).getByRole('combobox', { name: 'Veterinario' });
    expect(select).toBeDisabled();
    expect(select).toHaveDisplayValue('Dra. Rosa Quispe');
    expect(within(dialogo()).getByText('Las citas que programas quedan a tu nombre.')).toBeInTheDocument();
    expect(listarVeterinariosPublicos).not.toHaveBeenCalled();

    await siguiente(user); // el paso de veterinario no exige elegir nada
    fireEvent.change(within(dialogo()).getByLabelText('Fecha*'), { target: { value: '2026-11-20' } });
    await user.click(within(dialogo()).getByRole('button', { name: '10:00' }));
    await siguiente(user);
    await siguiente(user);
    const confirmacion = await programar(user);
    expect(within(confirmacion).getByText('Dra. Rosa Quispe')).toBeInTheDocument();
    await user.click(within(confirmacion).getByRole('button', { name: 'Programar cita' }));

    await waitFor(() => expect(crearCita).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(crearCita).mock.calls[0][0];
    expect(payload).not.toHaveProperty('veterinarioId');
    expect(payload).not.toHaveProperty('clinicaId');
    expect(payload).toMatchObject({ servicioId: 'srv-1', mascotaId: 'mas-1', modalidad: 'PRESENCIAL' });
    expect(payload).not.toHaveProperty('motivo');
  });

  it('un servicio con icono Video preselecciona VIRTUAL y se puede cambiar', async () => {
    const { user } = montar('ADMIN_CLINICA');
    await avanzarHasta(user, 5, { servicio: /Teleconsulta/ });
    expect(within(dialogo()).getByRole('radio', { name: /Virtual/ })).toBeChecked();
    await user.click(within(dialogo()).getByRole('radio', { name: /Presencial/ }));
    await siguiente(user);
    expect(within(dialogo()).getByText('Presencial', { selector: 'dd' })).toBeInTheDocument();
  });

  it('«Volver» en la confirmación no crea la cita', async () => {
    const { user } = montar('ADMIN_CLINICA');
    await avanzarHasta(user, 6);
    const confirmacion = await programar(user);
    await user.click(within(confirmacion).getByRole('button', { name: 'Volver' }));

    expect(crearCita).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Programar la cita' })).not.toBeInTheDocument();
    expect(paso()).toBe('Paso 7 de 7');
  });

  it('solo muestra servicios activos y sus datos', async () => {
    const { user } = montar('ADMIN_CLINICA');
    vi.mocked(listarServicios).mockResolvedValue([...SERVICIOS, { id: 'srv-3', nombre: 'Baño', nombreIcono: 'Bath', activo: false }]);
    await avanzarHasta(user, 2);
    expect(titulo()).toBe('Servicio');
    expect(await within(dialogo()).findByRole('radio', { name: /Consulta general/ })).toBeInTheDocument();
    expect(within(dialogo()).queryByRole('radio', { name: /Baño/ })).not.toBeInTheDocument();
    expect(listarServicios).toHaveBeenCalledWith({ activo: true }, expect.anything());
  });
});

describe('NuevaCitaStaff: errores al programar', () => {
  async function programarConError(error, opciones) {
    vi.mocked(crearCita).mockRejectedValue(error);
    const utils = montar(opciones?.rol ?? 'ADMIN_CLINICA');
    await avanzarHasta(utils.user, 6, { rol: opciones?.rol ?? 'ADMIN_CLINICA' });
    const confirmacion = await programar(utils.user);
    await utils.user.click(within(confirmacion).getByRole('button', { name: 'Programar cita' }));
    await waitFor(() => expect(crearCita).toHaveBeenCalled());
    return utils;
  }

  it('409 HORARIO_NO_DISPONIBLE: vuelve al paso de fecha con un texto claro y conserva la selección', async () => {
    const { onCreada } = await programarConError(errorApi(409, 'HORARIO_NO_DISPONIBLE', 'El veterinario ya tiene una cita en ese horario'));

    expect(await within(dialogo()).findByText(/Ese horario ya está ocupado por otra cita confirmada del veterinario/)).toBeInTheDocument();
    expect(paso()).toBe('Paso 5 de 7');
    expect(titulo()).toBe('Fecha y hora');
    expect(within(dialogo()).getByLabelText('Fecha*')).toHaveValue('2026-11-20');
    expect(within(dialogo()).getByRole('button', { name: '10:00' })).toHaveAttribute('aria-pressed', 'true');
    expect(onCreada).not.toHaveBeenCalled();
    expect(screen.queryByText('Cita programada y confirmada')).not.toBeInTheDocument();
  });

  it('tras un 409 se puede elegir otra hora y programar de nuevo', async () => {
    vi.mocked(crearCita).mockRejectedValueOnce(errorApi(409, 'HORARIO_NO_DISPONIBLE', 'Ocupado'));
    const { user, onCreada } = montar('ADMIN_CLINICA');
    await avanzarHasta(user, 6);
    await user.click(within(await programar(user)).getByRole('button', { name: 'Programar cita' }));
    await within(dialogo()).findByText(/Ese horario ya está ocupado/);

    await user.click(within(dialogo()).getByRole('button', { name: '11:00' }));
    expect(within(dialogo()).queryByText(/Ese horario ya está ocupado/)).not.toBeInTheDocument();
    await siguiente(user);
    await siguiente(user);
    await user.click(within(await programar(user)).getByRole('button', { name: 'Programar cita' }));

    await waitFor(() => expect(onCreada).toHaveBeenCalled());
    expect(crearCita).toHaveBeenLastCalledWith(expect.objectContaining({ fechaHora: '2026-11-20T11:00:00-05:00' }));
  });

  it('409 SOLICITUD_DUPLICADA: en el paso de fecha, explica que la mascota ya tiene una cita o solicitud', async () => {
    await programarConError(errorApi(409, 'SOLICITUD_DUPLICADA', 'La mascota ya tiene una cita'));
    expect(await within(dialogo()).findByText(/Esta mascota ya tiene una cita o una solicitud en un horario que se solapa/)).toBeInTheDocument();
    expect(titulo()).toBe('Fecha y hora');
  });

  it('403 NO_ES_VETERINARIO_ASIGNADO: avisa y se queda en el resumen', async () => {
    await programarConError(errorApi(403, 'NO_ES_VETERINARIO_ASIGNADO', 'No eres el veterinario'), { rol: 'VETERINARIO' });
    expect(await within(dialogo()).findByText(/solo puedes programar citas a tu nombre/)).toBeInTheDocument();
    expect(titulo()).toBe('Resumen');
  });

  it('422 SERVICIO_INACTIVO: vuelve al paso de servicio, recarga la lista y limpia la elección', async () => {
    await programarConError(errorApi(422, 'SERVICIO_INACTIVO', 'El servicio ya no está disponible'));
    expect(await within(dialogo()).findByText('El servicio ya no está disponible')).toBeInTheDocument();
    expect(titulo()).toBe('Servicio');
    expect(listarServicios).toHaveBeenCalledTimes(2);
    expect(await within(dialogo()).findByRole('radio', { name: /Consulta general/ })).not.toBeChecked();
  });

  it('un error inesperado se muestra en el resumen y permite reintentar', async () => {
    await programarConError(errorApi(500, 'ERROR_INTERNO', 'Fallo del servidor'));
    expect(await within(dialogo()).findByRole('alert')).toHaveTextContent('Fallo del servidor');
    expect(within(dialogo()).getByRole('button', { name: 'Programar cita' })).toBeEnabled();
  });
});

describe('NuevaCitaStaff: horario del veterinario (aviso «fuera de horario»)', () => {
  const HORARIO = {
    fecha: '2026-11-20',
    zonaHoraria: 'America/Lima',
    restringido: true,
    bloques: [{ inicio: '13:00', fin: '18:00' }], // las 10:00 de los asistentes quedan FUERA
    ocupados: [],
  };

  /** Llega al paso de fecha y elige las 10:00 sin pulsar «Siguiente». */
  async function elegirHoraEnFecha(user, rol = 'ADMIN_CLINICA') {
    await avanzarHasta(user, 4, { rol });
    fireEvent.change(within(dialogo()).getByLabelText('Fecha*'), { target: { value: '2026-11-20' } });
    await user.click(within(dialogo()).getByRole('button', { name: '10:00' }));
  }

  it('sin restricción no aparece ningún aviso y avanza', async () => {
    const { user } = montar();
    await elegirHoraEnFecha(user);
    await siguiente(user);
    expect(titulo()).toBe('Modalidad y motivo');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('una hora fuera de horario SÍ se puede elegir y al avanzar sale una ventana de aviso que hay que confirmar', async () => {
    vi.mocked(obtenerDisponibilidad).mockResolvedValue(HORARIO);
    const { user } = montar();
    await elegirHoraEnFecha(user);
    await within(dialogo()).findByText(/Horario de/);

    await siguiente(user);

    const aviso = await screen.findByRole('alertdialog', { name: 'Fuera de horario' });
    expect(within(aviso).getByText(/fuera del horario de atención de Dra\. Rosa Quispe/)).toBeInTheDocument();
    expect(within(aviso).getByText('Dra. Rosa Quispe')).toBeInTheDocument();
    expect(within(aviso).getByText(/20 nov 2026, 10:00/)).toBeInTheDocument();
    expect(within(aviso).getByText('13:00–18:00')).toBeInTheDocument();
    expect(titulo()).toBe('Fecha y hora'); // todavía no avanzó

    await user.click(within(aviso).getByRole('button', { name: 'Programar de todos modos' }));
    await waitFor(() => expect(titulo()).toBe('Modalidad y motivo'));
  });

  it('«Elegir otra hora» cancela el aviso y se queda en el paso de fecha con la hora elegida', async () => {
    vi.mocked(obtenerDisponibilidad).mockResolvedValue(HORARIO);
    const { user } = montar();
    await elegirHoraEnFecha(user);
    await within(dialogo()).findByText(/Horario de/);
    await siguiente(user);

    await user.click(within(await screen.findByRole('alertdialog', { name: 'Fuera de horario' })).getByRole('button', { name: 'Elegir otra hora' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(titulo()).toBe('Fecha y hora');
    expect(within(dialogo()).getByRole('button', { name: /^10:00/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('tras confirmar el aviso, el resumen recuerda que la cita queda fuera de horario y la cita se crea', async () => {
    vi.mocked(obtenerDisponibilidad).mockResolvedValue(HORARIO);
    const { user } = montar();
    await elegirHoraEnFecha(user);
    await within(dialogo()).findByText(/Horario de/);
    await siguiente(user);
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Programar de todos modos' }));
    await waitFor(() => expect(titulo()).toBe('Modalidad y motivo'));
    await siguiente(user);

    expect(within(dialogo()).getByText(/queda fuera del horario de atención/)).toBeInTheDocument();
    const confirmacion = await programar(user);
    await user.click(within(confirmacion).getByRole('button', { name: 'Programar cita' }));
    expect(crearCita).toHaveBeenCalledTimes(1);
  });

  it('un horario ocupado no se puede elegir (ni con aviso)', async () => {
    vi.mocked(obtenerDisponibilidad).mockResolvedValue({ ...HORARIO, restringido: false, bloques: [], ocupados: [{ inicio: '10:00', fin: '10:30' }] });
    const { user } = montar();
    await avanzarHasta(user, 4);
    fireEvent.change(within(dialogo()).getByLabelText('Fecha*'), { target: { value: '2026-11-20' } });
    await waitFor(() => expect(within(dialogo()).getByRole('button', { name: /^10:00/ })).toBeDisabled());
  });

  it('el veterinario consulta su propio horario (usa su id, no pide la lista)', async () => {
    vi.mocked(obtenerDisponibilidad).mockResolvedValue(HORARIO);
    const { user } = montar('VETERINARIO');
    await elegirHoraEnFecha(user, 'VETERINARIO');

    await within(dialogo()).findByText(/Horario de/);
    expect(obtenerDisponibilidad).toHaveBeenCalledWith('clinica-1', 'vet-1', '2026-11-20', expect.anything());
    await siguiente(user);
    expect(await screen.findByRole('alertdialog', { name: 'Fuera de horario' })).toBeInTheDocument();
  });

  it('si la hora elegida resulta ocupada al avanzar, lo explica y no avanza', async () => {
    let resolver;
    vi.mocked(obtenerDisponibilidad).mockReturnValue(
      new Promise((r) => {
        resolver = r;
      }),
    );
    const { user } = montar();
    await elegirHoraEnFecha(user); // mientras consulta no se bloquea
    resolver({ ...HORARIO, restringido: false, bloques: [], ocupados: [{ inicio: '10:00', fin: '10:30' }] });
    await waitFor(() => expect(within(dialogo()).getByRole('button', { name: /^10:00/ })).toBeDisabled());
    await siguiente(user);
    expect(await within(dialogo()).findByText(/ya está ocupado por otra cita confirmada/)).toBeInTheDocument();
    expect(titulo()).toBe('Fecha y hora');
  });
});
