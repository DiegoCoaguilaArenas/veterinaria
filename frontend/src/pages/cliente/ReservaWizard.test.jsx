import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes, useParams } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantProvider } from '../../context/TenantProvider';
import { crearCita } from '../../services/citaService';
import { listarVeterinariosPublicos, obtenerClinicaPorSlug } from '../../services/clinicaService';
import { crearMascota, listarMascotas } from '../../services/mascotaService';
import { obtenerDisponibilidad } from '../../services/disponibilidadService';
import { listarServiciosPublicos } from '../../services/servicioService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import ReservaWizard from './ReservaWizard';

vi.mock('../../services/citaService');
vi.mock('../../services/clinicaService');
vi.mock('../../services/mascotaService');
vi.mock('../../services/servicioService');
vi.mock('../../services/disponibilidadService');

const AHORA = new Date('2026-11-18T15:00:00Z'); // 10:00 en Lima (UTC-5)

const CLINICA = {
  id: 'clinica-1',
  nombre: 'Patitas Felices',
  slug: 'patitas-felices',
  direccion: 'Av. Primavera 123',
  telefono: null,
  logoUrl: null,
  colorPrimario: '#0F766E',
  colorSecundario: '#F59E0B',
};
const SERVICIOS = [
  { id: 'srv-1', nombre: 'Consulta general', descripcion: 'Revisión completa', nombreIcono: 'Stethoscope', duracionMin: 30, precio: 60, activo: true },
  { id: 'srv-2', nombre: 'Teleconsulta', descripcion: null, nombreIcono: 'Video', duracionMin: 20, precio: 40, activo: true },
];
const VETERINARIOS = [{ id: 'vet-1', nombre: 'Dra. Rosa Quispe' }];
// Disponibilidad pública del veterinario (por defecto sin horario definido: no restringe nada).
const SIN_RESTRICCION = { fecha: '2026-11-20', zonaHoraria: 'America/Lima', restringido: false, bloques: [], ocupados: [] };
const MASCOTAS = [{ id: 'mas-1', nombre: 'Firulais', especie: 'Perro', raza: null, fechaNacimiento: null }];

const errorApi = (status, code, message, details) => ({
  response: { status, data: { success: false, message, error: { code, details } } },
});

function ConTenant() {
  const { slug } = useParams();
  return (
    <TenantProvider slug={slug}>
      <ReservaWizard />
    </TenantProvider>
  );
}

const montar = () =>
  renderConProviders(
    <Routes>
      <Route path="/c/:slug/reservar" element={<ConTenant />} />
      <Route path="/cuenta/citas" element={<p>Pantalla Mis citas</p>} />
    </Routes>,
    { ruta: '/c/patitas-felices/reservar', usuario: usuarioDePrueba('CLIENTE') },
  );

const siguiente = (user) => user.click(screen.getByRole('button', { name: /siguiente/i }));
const pasoActual = () => screen.getByText(/^Paso \d de 6$/).textContent;

async function elegirServicio(user, nombre = /Consulta general/) {
  await user.click(await screen.findByRole('radio', { name: nombre }));
}

/** Recorre los pasos 1 a 5 hasta la confirmación. */
async function llegarAConfirmacion(user, { hora = '10:00', servicio } = {}) {
  await elegirServicio(user, servicio);
  await siguiente(user);
  await user.click(await screen.findByRole('radio', { name: /Rosa Quispe/ }));
  await siguiente(user);
  await user.click(await screen.findByRole('radio', { name: /Firulais/ }));
  await siguiente(user);
  fireEvent.change(await screen.findByLabelText('Fecha*'), { target: { value: '2026-11-20' } });
  await user.click(screen.getByRole('button', { name: hora }));
  await siguiente(user);
  await siguiente(user); // modalidad
  await screen.findByRole('heading', { name: 'Confirmación' });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AHORA);
  vi.mocked(obtenerClinicaPorSlug).mockResolvedValue(CLINICA);
  vi.mocked(listarServiciosPublicos).mockResolvedValue(SERVICIOS);
  vi.mocked(listarVeterinariosPublicos).mockResolvedValue(VETERINARIOS);
  vi.mocked(listarMascotas).mockResolvedValue(MASCOTAS);
  vi.mocked(crearCita).mockResolvedValue({ id: 'cita-1', estado: 'PENDIENTE' });
  vi.mocked(obtenerDisponibilidad).mockResolvedValue(SIN_RESTRICCION);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ReservaWizard', () => {
  it('flujo feliz: recorre los 6 pasos, envía la cita con fecha ISO con offset y navega a Mis citas', async () => {
    const { user } = montar();

    expect(await screen.findByRole('heading', { level: 1, name: 'Reservar cita' })).toBeInTheDocument();
    expect(pasoActual()).toBe('Paso 1 de 6');
    expect(screen.getByRole('heading', { level: 2, name: 'Servicio' })).toBeInTheDocument();

    await elegirServicio(user);
    await siguiente(user);
    expect(pasoActual()).toBe('Paso 2 de 6');
    await user.click(await screen.findByRole('radio', { name: /Rosa Quispe/ }));
    await siguiente(user);
    await user.click(await screen.findByRole('radio', { name: /Firulais/ }));
    await siguiente(user);
    expect(pasoActual()).toBe('Paso 4 de 6');
    fireEvent.change(await screen.findByLabelText('Fecha*'), { target: { value: '2026-11-20' } });
    await user.click(screen.getByRole('button', { name: '10:00' }));
    await siguiente(user);
    expect(pasoActual()).toBe('Paso 5 de 6');
    expect(screen.getByRole('radio', { name: /Presencial/ })).toBeChecked();
    await siguiente(user);

    expect(pasoActual()).toBe('Paso 6 de 6');
    const resumen = screen.getByText('Clínica').closest('dl');
    expect(within(resumen).getByText('Patitas Felices')).toBeInTheDocument();
    expect(within(resumen).getByText(/Consulta general \(30 min · .*60\.00\)/)).toBeInTheDocument();
    expect(within(resumen).getByText('Dra. Rosa Quispe')).toBeInTheDocument();
    expect(within(resumen).getByText('Firulais')).toBeInTheDocument();
    expect(within(resumen).getByText('20 nov 2026, 10:00')).toBeInTheDocument();
    expect(within(resumen).getByText('Presencial')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Motivo de la consulta/), '  Vacuna anual ');
    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));

    expect(crearCita).toHaveBeenCalledWith({
      clinicaId: 'clinica-1',
      servicioId: 'srv-1',
      veterinarioId: 'vet-1',
      mascotaId: 'mas-1',
      fechaHora: '2026-11-20T10:00:00-05:00',
      modalidad: 'PRESENCIAL',
      motivo: 'Vacuna anual',
    });
    expect(await screen.findByText('Pantalla Mis citas')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/cuenta/citas');
    expect(screen.getByText('Solicitud enviada. La clínica confirmará tu cita.')).toBeInTheDocument();
  });

  it('sin motivo no lo envía', async () => {
    const { user } = montar();
    await llegarAConfirmacion(user);

    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));

    expect(crearCita).toHaveBeenCalledTimes(1);
    expect(vi.mocked(crearCita).mock.calls[0][0]).not.toHaveProperty('motivo');
  });

  it('la barra de progreso marca el paso actual con aria-current', async () => {
    const { user } = montar();
    await elegirServicio(user);

    const pasos = within(screen.getByRole('navigation', { name: /progreso/i })).getAllByRole('listitem');
    expect(pasos).toHaveLength(6);
    expect(pasos[0]).toHaveAttribute('aria-current', 'step');

    await siguiente(user);
    expect(within(screen.getByRole('navigation', { name: /progreso/i })).getAllByRole('listitem')[1]).toHaveAttribute(
      'aria-current',
      'step',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Veterinario' })).toHaveFocus();
  });

  it('no avanza sin elegir y explica qué falta; Atrás conserva la selección', async () => {
    const { user } = montar();
    await screen.findByRole('radio', { name: /Consulta general/ });

    await siguiente(user);
    expect(screen.getByRole('alert')).toHaveTextContent('Elige un servicio para continuar.');
    expect(pasoActual()).toBe('Paso 1 de 6');

    await elegirServicio(user);
    await siguiente(user);
    await user.click(await screen.findByRole('button', { name: /atrás/i }));
    expect(await screen.findByRole('radio', { name: /Consulta general/ })).toBeChecked();
  });

  it('un servicio con icono Video preselecciona VIRTUAL y se puede cambiar', async () => {
    const { user } = montar();
    await llegarAConfirmacion(user, { servicio: /Teleconsulta/ });
    expect(screen.getByText('Virtual (videoconsulta)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /atrás/i }));
    expect(screen.getByRole('radio', { name: /Virtual/ })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /Presencial/ }));
    await siguiente(user);
    expect(screen.getByText('Presencial', { selector: 'dd' })).toBeInTheDocument();
  });

  it('fecha y hora: deshabilita las horas sin 15 min de antelación y valida lo que falta', async () => {
    const { user } = montar();
    await elegirServicio(user);
    await siguiente(user);
    await user.click(await screen.findByRole('radio', { name: /Rosa Quispe/ }));
    await siguiente(user);
    await user.click(await screen.findByRole('radio', { name: /Firulais/ }));
    await siguiente(user);

    // Sin fecha, ninguna hora se puede elegir.
    expect(screen.getByRole('button', { name: '12:00' })).toBeDisabled();
    await siguiente(user);
    expect(screen.getByText('Elige una fecha.')).toBeInTheDocument();
    expect(screen.getByLabelText('Fecha*')).toHaveAttribute('aria-invalid', 'true');

    // Hoy son las 10:00: 10:00 y anteriores no; 10:30 sí (falta más de 15 min).
    fireEvent.change(screen.getByLabelText('Fecha*'), { target: { value: '2026-11-18' } });
    expect(screen.getByRole('button', { name: '09:30' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '10:00' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '10:30' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '07:00' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '20:30' })).toBeEnabled();

    await siguiente(user);
    expect(screen.getByText('Elige una hora.')).toBeInTheDocument();

    // Hay 28 horas cada 30 min de 07:00 a 20:30 y el rango del input va de hoy a +90 días.
    expect(screen.getAllByRole('button', { name: /^\d\d:\d\d$/ })).toHaveLength(28);
    expect(screen.getByLabelText('Fecha*')).toHaveAttribute('min', '2026-11-18');
    expect(screen.getByLabelText('Fecha*')).toHaveAttribute('max', '2027-02-16');

    // Al cambiar a otra fecha se conserva la hora si sigue siendo válida.
    await user.click(screen.getByRole('button', { name: '10:30' }));
    fireEvent.change(screen.getByLabelText('Fecha*'), { target: { value: '2026-11-19' } });
    expect(screen.getByRole('button', { name: '10:30' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('409: vuelve al paso de fecha y hora con el aviso y conserva toda la selección', async () => {
    vi.mocked(crearCita).mockRejectedValueOnce(
      errorApi(409, 'HORARIO_NO_DISPONIBLE', 'El veterinario ya tiene una cita en ese horario'),
    );
    const { user } = montar();
    await llegarAConfirmacion(user);

    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));

    expect(await screen.findByText('Ese horario ya está ocupado, elige otro.')).toBeInTheDocument();
    expect(pasoActual()).toBe('Paso 4 de 6');
    expect(screen.getByLabelText('Fecha*')).toHaveValue('2026-11-20');
    expect(screen.getByRole('button', { name: '10:00' })).toHaveAttribute('aria-pressed', 'true');

    // El resto de la selección sigue ahí.
    await user.click(screen.getByRole('button', { name: /atrás/i }));
    expect(screen.getByRole('radio', { name: /Firulais/ })).toBeChecked();
    await user.click(screen.getByRole('button', { name: /atrás/i }));
    expect(screen.getByRole('radio', { name: /Rosa Quispe/ })).toBeChecked();
    await user.click(screen.getByRole('button', { name: /atrás/i }));
    expect(screen.getByRole('radio', { name: /Consulta general/ })).toBeChecked();

    // Se elige otra hora y la reserva sale bien.
    await siguiente(user);
    await siguiente(user);
    await siguiente(user);
    await user.click(screen.getByRole('button', { name: '11:00' }));
    await siguiente(user);
    await siguiente(user);
    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));

    expect(crearCita).toHaveBeenLastCalledWith(expect.objectContaining({ fechaHora: '2026-11-20T11:00:00-05:00' }));
    expect(await screen.findByText('Pantalla Mis citas')).toBeInTheDocument();
  });

  it('409 SOLICITUD_DUPLICADA: vuelve a fecha y hora y explica que la mascota ya tiene una cita o solicitud', async () => {
    vi.mocked(crearCita).mockRejectedValueOnce(errorApi(409, 'SOLICITUD_DUPLICADA', 'La mascota ya tiene una cita vigente en ese horario'));
    const { user } = montar();
    await llegarAConfirmacion(user);

    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));

    expect(await screen.findByText('Tu mascota ya tiene una cita o una solicitud en ese horario. Elige otra hora u otro día.')).toBeInTheDocument();
    expect(screen.queryByText('Ese horario ya está ocupado, elige otro.')).not.toBeInTheDocument();
    expect(pasoActual()).toBe('Paso 4 de 6');
    expect(screen.getByRole('button', { name: '10:00' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('el último paso envía una SOLICITUD: botón «Enviar solicitud», sin «Confirmar reserva», y avisa de que la clínica confirmará', async () => {
    const { user } = montar();
    await llegarAConfirmacion(user);

    expect(screen.getByRole('button', { name: 'Enviar solicitud' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /confirmar reserva/i })).not.toBeInTheDocument();
    expect(screen.getByText(/la cita queda pendiente hasta que la clínica la confirme/i)).toBeInTheDocument();
  });

  it('422 FECHA_INVALIDA: vuelve a fecha y hora con el mensaje del backend', async () => {
    vi.mocked(crearCita).mockRejectedValueOnce(
      errorApi(422, 'FECHA_INVALIDA', 'La cita debe reservarse con más de 15 minutos de antelación'),
    );
    const { user } = montar();
    await llegarAConfirmacion(user);

    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));

    expect(await screen.findByText('La cita debe reservarse con más de 15 minutos de antelación')).toBeInTheDocument();
    expect(pasoActual()).toBe('Paso 4 de 6');
    expect(screen.getByLabelText('Fecha*')).toHaveValue('2026-11-20');
  });

  it('422 SERVICIO_INACTIVO: vuelve al paso del servicio, recarga la lista y limpia la selección', async () => {
    vi.mocked(crearCita).mockRejectedValueOnce(errorApi(422, 'SERVICIO_INACTIVO', 'El servicio no está disponible para reservas'));
    const { user } = montar();
    await llegarAConfirmacion(user);

    vi.mocked(listarServiciosPublicos).mockResolvedValue([SERVICIOS[1]]);
    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));

    expect(await screen.findByText('El servicio no está disponible para reservas')).toBeInTheDocument();
    expect(pasoActual()).toBe('Paso 1 de 6');
    expect(listarServiciosPublicos).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole('radio', { name: /Teleconsulta/ })).not.toBeChecked();
    expect(screen.queryByRole('radio', { name: /Consulta general/ })).not.toBeInTheDocument();
  });

  it('422 VETERINARIO_INVALIDO: vuelve al paso del veterinario y recarga la lista', async () => {
    vi.mocked(crearCita).mockRejectedValueOnce(
      errorApi(422, 'VETERINARIO_INVALIDO', 'El veterinario no existe, no está activo o no pertenece a esta clínica'),
    );
    const { user } = montar();
    await llegarAConfirmacion(user);

    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));

    expect(await screen.findByText(/El veterinario no existe, no está activo/)).toBeInTheDocument();
    expect(pasoActual()).toBe('Paso 2 de 6');
    expect(listarVeterinariosPublicos).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('radio', { name: /Rosa Quispe/ })).not.toBeChecked();
  });

  it('400 en el motivo: se muestra bajo el campo con aria-invalid y se queda en la confirmación', async () => {
    vi.mocked(crearCita).mockRejectedValueOnce(
      errorApi(400, 'VALIDATION_ERROR', 'Datos inválidos', [{ campo: 'motivo', mensaje: 'Máximo 500 caracteres' }]),
    );
    const { user } = montar();
    await llegarAConfirmacion(user);

    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));

    const motivo = await screen.findByLabelText(/Motivo de la consulta/);
    expect(motivo).toHaveAttribute('aria-invalid', 'true');
    expect(motivo).toHaveAccessibleDescription(/Máximo 500 caracteres/);
    expect(pasoActual()).toBe('Paso 6 de 6');
  });

  it('400 en la fecha: vuelve al paso de fecha y hora con el mensaje', async () => {
    vi.mocked(crearCita).mockRejectedValueOnce(
      errorApi(400, 'VALIDATION_ERROR', 'Datos inválidos', [{ campo: 'fechaHora', mensaje: 'Debe ser una fecha ISO 8601 válida' }]),
    );
    const { user } = montar();
    await llegarAConfirmacion(user);

    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));

    expect(await screen.findByText('Debe ser una fecha ISO 8601 válida')).toBeInTheDocument();
    expect(pasoActual()).toBe('Paso 4 de 6');
  });

  it('un error de servidor se muestra sobre la confirmación y permite reintentar', async () => {
    vi.mocked(crearCita).mockRejectedValueOnce(errorApi(500, 'INTERNAL', 'Error interno del servidor'));
    const { user } = montar();
    await llegarAConfirmacion(user);

    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));
    expect(await screen.findByText('Error interno del servidor')).toBeInTheDocument();
    expect(pasoActual()).toBe('Paso 6 de 6');

    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));
    expect(await screen.findByText('Pantalla Mis citas')).toBeInTheDocument();
  });

  it('sin mascotas ofrece crearla en un modal sin perder el asistente y la deja seleccionada', async () => {
    vi.mocked(listarMascotas).mockResolvedValue([]);
    vi.mocked(crearMascota).mockResolvedValue({ id: 'mas-9', nombre: 'Rex', especie: 'Perro', raza: null, fechaNacimiento: null });
    const { user } = montar();

    await elegirServicio(user);
    await siguiente(user);
    await user.click(await screen.findByRole('radio', { name: /Rosa Quispe/ }));
    await siguiente(user);

    expect(await screen.findByText('Aún no tienes mascotas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /registrar mascota/i }));
    const dialogo = screen.getByRole('dialog', { name: 'Nueva mascota' });
    await user.type(within(dialogo).getByLabelText(/^Nombre/), 'Rex');
    await user.type(within(dialogo).getByLabelText(/^Especie/), 'Perro');
    await user.click(within(dialogo).getByRole('button', { name: /registrar mascota/i }));
    // Confirmación previa al guardado de la mascota (la pide el propio MascotaForm).
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Registrar la mascota' })).getByRole('button', { name: /registrar mascota/i }),
    );

    expect(await screen.findByRole('radio', { name: /Rex/ })).toBeChecked();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(pasoActual()).toBe('Paso 3 de 6');

    await siguiente(user);
    fireEvent.change(await screen.findByLabelText('Fecha*'), { target: { value: '2026-11-20' } });
    await user.click(screen.getByRole('button', { name: '10:00' }));
    await siguiente(user);
    await siguiente(user);
    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));
    expect(crearCita).toHaveBeenCalledWith(expect.objectContaining({ mascotaId: 'mas-9', servicioId: 'srv-1', veterinarioId: 'vet-1' }));
  });

  it('error al cargar una lista con reintento', async () => {
    vi.mocked(listarServiciosPublicos).mockRejectedValueOnce(errorApi(500, 'INTERNAL', 'Servidor caído'));
    const { user } = montar();

    expect(await screen.findByText('Servidor caído')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByRole('radio', { name: /Consulta general/ })).toBeInTheDocument();
  });
});

describe('ReservaWizard: horario del veterinario', () => {
  const HORARIO = {
    fecha: '2026-11-20',
    zonaHoraria: 'America/Lima',
    restringido: true,
    bloques: [
      { inicio: '09:00', fin: '13:00' },
      { inicio: '15:00', fin: '19:00' },
    ],
    ocupados: [{ inicio: '10:00', fin: '10:30' }],
  };

  /** Llega al paso 4 con el veterinario y el servicio elegidos y la fecha puesta. */
  async function irAFecha(user, servicio) {
    await elegirServicio(user, servicio);
    await siguiente(user);
    await user.click(await screen.findByRole('radio', { name: /Rosa Quispe/ }));
    await siguiente(user);
    await user.click(await screen.findByRole('radio', { name: /Firulais/ }));
    await siguiente(user);
    fireEvent.change(await screen.findByLabelText('Fecha*'), { target: { value: '2026-11-20' } });
  }

  it('consulta la disponibilidad del veterinario elegido en la fecha elegida', async () => {
    vi.mocked(obtenerDisponibilidad).mockResolvedValue(HORARIO);
    const { user } = montar();
    await irAFecha(user);

    await screen.findByText(/Horario de/);
    expect(obtenerDisponibilidad).toHaveBeenCalledWith('clinica-1', 'vet-1', '2026-11-20', expect.objectContaining({ signal: expect.anything() }));
  });

  it('solo ofrece las horas dentro de su horario y libres', async () => {
    vi.mocked(obtenerDisponibilidad).mockResolvedValue(HORARIO);
    const { user } = montar();
    await irAFecha(user);

    await screen.findByText(/Horario de/);
    expect(screen.getByRole('button', { name: '09:00' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^08:30/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^10:00/ })).toBeDisabled(); // ocupada
    expect(screen.getByRole('button', { name: /^13:00/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: '15:00' })).toBeEnabled();
  });

  it('usa la duración del servicio: la teleconsulta de 20 min cabe al final del bloque', async () => {
    vi.mocked(obtenerDisponibilidad).mockResolvedValue({ ...HORARIO, ocupados: [] });
    const { user } = montar();
    await irAFecha(user, /Teleconsulta/);

    await screen.findByText(/Horario de/);
    expect(screen.getByRole('button', { name: '12:30' })).toBeEnabled(); // 12:30-12:50 cabe antes de las 13:00
  });

  it('un día en que no atiende lo explica y no deja avanzar', async () => {
    vi.mocked(obtenerDisponibilidad).mockResolvedValue({ ...HORARIO, bloques: [], ocupados: [] });
    const { user } = montar();
    await irAFecha(user);

    expect(await screen.findByText(/no atiende ese día/i)).toBeInTheDocument();
    await siguiente(user);
    expect(await screen.findByText('Elige una hora.')).toBeInTheDocument();
    expect(pasoActual()).toBe('Paso 4 de 6');
  });

  it('si el horario llega después de elegir la hora y esta queda fuera, no deja avanzar', async () => {
    let resolver;
    vi.mocked(obtenerDisponibilidad).mockReturnValue(
      new Promise((r) => {
        resolver = r;
      }),
    );
    const { user } = montar();
    await irAFecha(user);

    await user.click(screen.getByRole('button', { name: '08:30' })); // mientras consulta no se bloquea
    resolver(HORARIO);
    await screen.findByText(/Horario de/);
    await siguiente(user);

    expect(await screen.findByText(/fuera del horario del veterinario/i, { selector: 'p' })).toBeInTheDocument();
    expect(pasoActual()).toBe('Paso 4 de 6');
  });

  it('si la consulta falla se puede reservar igual (el servidor valida)', async () => {
    vi.mocked(obtenerDisponibilidad).mockRejectedValue(new Error('sin red'));
    const { user } = montar();
    await irAFecha(user);

    expect(await screen.findByText(/No se pudo consultar el horario/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '08:30' }));
    await siguiente(user);
    expect(pasoActual()).toBe('Paso 5 de 6');
  });

  it('422 FUERA_DE_HORARIO al enviar: vuelve a fecha y hora con el mensaje y vuelve a consultar el horario', async () => {
    vi.mocked(crearCita).mockRejectedValueOnce(
      errorApi(422, 'FUERA_DE_HORARIO', 'El veterinario no atiende en ese día y horario. Elige una hora dentro de su horario'),
    );
    const { user } = montar();
    await llegarAConfirmacion(user);
    const consultas = vi.mocked(obtenerDisponibilidad).mock.calls.length;

    await user.click(screen.getByRole('button', { name: /enviar solicitud/i }));

    expect(await screen.findByText(/no atiende en ese día y horario/)).toBeInTheDocument();
    expect(pasoActual()).toBe('Paso 4 de 6');
    expect(screen.getByLabelText('Fecha*')).toHaveValue('2026-11-20');
    await waitFor(() => expect(vi.mocked(obtenerDisponibilidad).mock.calls.length).toBeGreaterThan(consultas));
  });
});
