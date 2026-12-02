import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aceptarSolicitud, cambiarEstadoCita, cancelarCita, iniciarVirtual, rechazarSolicitud } from '../../services/citaService';
import { obtenerHistoria } from '../../services/historiaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import CitaDetalle from './CitaDetalle';

vi.mock('../../services/citaService');
vi.mock('../../services/historiaService');

// "Ahora" = 18/11/2026 10:00 en Lima.
const AHORA = new Date('2026-11-18T15:00:00.000Z');
const FUTURA = '2026-11-18T20:00:00.000Z'; // 15:00 Lima
const PASADA = '2026-11-18T13:00:00.000Z'; // 08:00 Lima

const crearCita = (extras = {}) => ({
  id: 'c1',
  estado: 'PENDIENTE',
  modalidad: 'PRESENCIAL',
  fechaHora: FUTURA,
  fechaFin: '2026-11-18T20:30:00.000Z',
  motivo: 'Vacuna anual',
  linkReunion: null,
  servicio: { id: 's1', nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30 },
  mascota: { id: 'm1', nombre: 'Firulais', especie: 'Perro' },
  veterinario: { id: 'v1', nombre: 'Dra. Ríos' },
  ...extras,
});

const errorApi = (status, code, message) => ({ response: { status, data: { message, error: { code } } } });

function montar(cita, rol = 'VETERINARIO', props = {}, usuarioExtras = {}) {
  const onCerrar = vi.fn();
  const onActualizada = vi.fn();
  const utils = renderConProviders(<CitaDetalle cita={cita} onCerrar={onCerrar} onActualizada={onActualizada} {...props} />, {
    usuario: usuarioDePrueba(rol, usuarioExtras),
  });
  return { ...utils, onCerrar, onActualizada };
}

// Botones del pie (con texto); se excluye la «X» de cerrar del encabezado, que solo tiene icono.
const botones = () =>
  screen
    .getAllByRole('button')
    .map((b) => b.textContent)
    .filter(Boolean);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AHORA);
  vi.mocked(cambiarEstadoCita).mockReset();
  vi.mocked(aceptarSolicitud).mockReset();
  vi.mocked(rechazarSolicitud).mockReset();
  vi.mocked(cancelarCita).mockReset();
  vi.mocked(iniciarVirtual).mockReset();
  // Por defecto, la cita aún no tiene historia (404 HISTORIA_NO_ENCONTRADA).
  vi.mocked(obtenerHistoria).mockReset();
  vi.mocked(obtenerHistoria).mockRejectedValue(errorApi(404, 'HISTORIA_NO_ENCONTRADA', 'La cita no tiene historia clínica registrada'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('CitaDetalle', () => {
  it('no pinta nada sin cita', () => {
    montar(null);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('muestra servicio, mascota, veterinario, fecha, modalidad, motivo y estado', () => {
    montar(crearCita());
    const dialogo = screen.getByRole('dialog', { name: 'Detalle de la cita' });
    expect(within(dialogo).getByText('Consulta general')).toBeInTheDocument();
    expect(within(dialogo).getByText('Pendiente')).toBeInTheDocument();
    expect(within(dialogo).getByText(/Firulais/)).toBeInTheDocument();
    expect(within(dialogo).getByText('Dra. Ríos')).toBeInTheDocument();
    expect(within(dialogo).getByText(/15:00 – 15:30/)).toBeInTheDocument();
    expect(within(dialogo).getByText('Presencial')).toBeInTheDocument();
    expect(within(dialogo).getByText('Vacuna anual')).toBeInTheDocument();
  });

  it('PENDIENTE: el veterinario puede aceptar y rechazar (ya no cancela)', () => {
    montar(crearCita({ estado: 'PENDIENTE' }));
    expect(botones()).toEqual(['Cerrar', 'Aceptar', 'Rechazar']);
  });

  it('CONFIRMADA presencial futura: el veterinario puede iniciar la consulta; el admin, solo cancelar', () => {
    const cita = crearCita({ estado: 'CONFIRMADA' });
    const { unmount } = montar(cita, 'VETERINARIO');
    expect(botones()).toEqual(['Cerrar', 'Iniciar consulta', 'Cancelar cita']);
    unmount();

    montar(cita, 'ADMIN_CLINICA');
    expect(botones()).toEqual(['Cerrar', 'Cancelar cita']);
  });

  it('CONFIRMADA ya pasada de hora: se ofrece «No asistió» y no cancelar', () => {
    montar(crearCita({ estado: 'CONFIRMADA', fechaHora: PASADA }), 'ADMIN_CLINICA');
    expect(botones()).toEqual(['Cerrar', 'Marcar como no asistió']);
  });

  it('CONFIRMADA virtual: el veterinario ve «Iniciar videoconsulta» y no «Iniciar consulta»', () => {
    montar(crearCita({ estado: 'CONFIRMADA', modalidad: 'VIRTUAL' }));
    expect(screen.getByRole('button', { name: 'Iniciar videoconsulta' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Iniciar consulta' })).not.toBeInTheDocument();
  });

  it('EN_CURSO: el veterinario completa; el admin no tiene acciones; COMPLETADA no tiene ninguna', () => {
    const { unmount } = montar(crearCita({ estado: 'EN_CURSO' }), 'VETERINARIO');
    expect(botones()).toEqual(['Cerrar', 'Completar consulta']);
    unmount();

    const { unmount: unmount2 } = montar(crearCita({ estado: 'EN_CURSO' }), 'ADMIN_CLINICA');
    expect(botones()).toEqual(['Cerrar']);
    unmount2();

    montar(crearCita({ estado: 'COMPLETADA' }), 'VETERINARIO');
    expect(botones()).toEqual(['Cerrar']);
  });

  it('aceptar pide confirmación con el resumen de la cita y, al confirmar, llama a aceptarSolicitud, avisa y notifica', async () => {
    const actualizada = crearCita({ estado: 'CONFIRMADA' });
    vi.mocked(aceptarSolicitud).mockResolvedValue(actualizada);
    const { user, onActualizada } = montar(crearCita());

    await user.click(screen.getByRole('button', { name: 'Aceptar' }));

    const confirmacion = screen.getByRole('dialog', { name: 'Aceptar solicitud' });
    expect(aceptarSolicitud).not.toHaveBeenCalled();
    expect(within(confirmacion).getByText('Firulais · Perro')).toBeInTheDocument();
    expect(within(confirmacion).getByText('Consulta general')).toBeInTheDocument();
    expect(within(confirmacion).getByText('Dra. Ríos')).toBeInTheDocument();

    await user.click(within(confirmacion).getByRole('button', { name: 'Aceptar solicitud' }));

    expect(aceptarSolicitud).toHaveBeenCalledWith('c1');
    expect(cambiarEstadoCita).not.toHaveBeenCalled();
    expect(await screen.findByText('Cita confirmada.')).toBeInTheDocument();
    expect(onActualizada).toHaveBeenCalledWith(actualizada);
  });

  it('aceptar: «Volver» en la confirmación no envía nada', async () => {
    const { user, onActualizada } = montar(crearCita());
    await user.click(screen.getByRole('button', { name: 'Aceptar' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Aceptar solicitud' })).getByRole('button', { name: 'Volver' }));

    expect(aceptarSolicitud).not.toHaveBeenCalled();
    expect(onActualizada).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Aceptar solicitud' })).not.toBeInTheDocument();
  });

  async function aceptarConError(error) {
    vi.mocked(aceptarSolicitud).mockRejectedValue(error);
    const utils = montar(crearCita({ estado: 'PENDIENTE' }));
    await utils.user.click(screen.getByRole('button', { name: 'Aceptar' }));
    await utils.user.click(
      within(screen.getByRole('dialog', { name: 'Aceptar solicitud' })).getByRole('button', { name: 'Aceptar solicitud' }),
    );
    return utils;
  }

  it('cancelar pide confirmación y envía el motivo opcional', async () => {
    vi.mocked(cancelarCita).mockResolvedValue(crearCita({ estado: 'CANCELADA' }));
    const { user, onActualizada } = montar(crearCita({ estado: 'CONFIRMADA' }));

    await user.click(screen.getByRole('button', { name: 'Cancelar cita' }));
    const confirmacion = screen.getByRole('dialog', { name: 'Cancelar cita' });
    expect(cancelarCita).not.toHaveBeenCalled();

    await user.type(within(confirmacion).getByLabelText('Motivo (opcional)'), 'El dueño no puede venir');
    await user.click(within(confirmacion).getByRole('button', { name: 'Sí, cancelar cita' }));

    expect(cancelarCita).toHaveBeenCalledWith('c1', 'El dueño no puede venir');
    expect(await screen.findByText('Cita cancelada.')).toBeInTheDocument();
    expect(onActualizada).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Cancelar cita' })).not.toBeInTheDocument();
  });

  it('cancelar sin motivo envía undefined y «Volver» no cancela nada', async () => {
    vi.mocked(cancelarCita).mockResolvedValue(crearCita({ estado: 'CANCELADA' }));
    const { user } = montar(crearCita({ estado: 'CONFIRMADA' }));

    await user.click(screen.getByRole('button', { name: 'Cancelar cita' }));
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    expect(cancelarCita).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Cancelar cita' }));
    await user.click(screen.getByRole('button', { name: 'Sí, cancelar cita' }));
    expect(cancelarCita).toHaveBeenCalledWith('c1', undefined);
  });

  it('«No asistió» pide confirmación y envía NO_ASISTIO', async () => {
    vi.mocked(cambiarEstadoCita).mockResolvedValue(crearCita({ estado: 'NO_ASISTIO', fechaHora: PASADA }));
    const { user } = montar(crearCita({ estado: 'CONFIRMADA', fechaHora: PASADA }), 'ADMIN_CLINICA');

    await user.click(screen.getByRole('button', { name: 'Marcar como no asistió' }));
    await user.click(screen.getByRole('button', { name: 'Sí, no asistió' }));

    expect(cambiarEstadoCita).toHaveBeenCalledWith('c1', 'NO_ASISTIO');
  });

  it('iniciar videoconsulta: llama a iniciarVirtual, abre el enlace de forma segura y deja un enlace de respaldo', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    const link = 'https://meet.vetsaas.test/sala-123';
    vi.mocked(iniciarVirtual).mockResolvedValue(crearCita({ estado: 'EN_CURSO', modalidad: 'VIRTUAL', linkReunion: link }));
    const { user, onActualizada } = montar(crearCita({ estado: 'CONFIRMADA', modalidad: 'VIRTUAL' }));

    await user.click(screen.getByRole('button', { name: 'Iniciar videoconsulta' }));

    expect(iniciarVirtual).toHaveBeenCalledWith('c1');
    expect(abrir).toHaveBeenCalledWith(link, '_blank', 'noopener,noreferrer');
    expect(onActualizada).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Videoconsulta iniciada.')).toBeInTheDocument();
    expect(screen.getByText('Si no se abrió una pestaña nueva, usa este enlace.')).toBeInTheDocument();
    abrir.mockRestore();
  });

  it('iniciar videoconsulta fuera de ventana (422 FUERA_DE_VENTANA) muestra el mensaje legible', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    vi.mocked(iniciarVirtual).mockRejectedValue(
      errorApi(422, 'FUERA_DE_VENTANA', 'Solo puedes iniciar la videoconsulta desde 15 minutos antes de la hora'),
    );
    const { user, onActualizada } = montar(crearCita({ estado: 'CONFIRMADA', modalidad: 'VIRTUAL' }));

    await user.click(screen.getByRole('button', { name: 'Iniciar videoconsulta' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Solo puedes iniciar la videoconsulta desde 15 minutos antes');
    expect(abrir).not.toHaveBeenCalled();
    expect(onActualizada).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Iniciar videoconsulta' })).toBeEnabled();
    abrir.mockRestore();
  });

  it('403 NO_ES_VETERINARIO_ASIGNADO se muestra en el detalle', async () => {
    await aceptarConError(errorApi(403, 'NO_ES_VETERINARIO_ASIGNADO', 'Solo el veterinario asignado puede realizar esta acción'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Solo el veterinario asignado puede realizar esta acción');
  });

  it('409 CONFLICTO_ESTADO avisa de que la solicitud cambió y pide recargar la cita (onActualizada sin argumento)', async () => {
    const { onActualizada } = await aceptarConError(errorApi(409, 'CONFLICTO_ESTADO', 'La cita cambió de estado'));

    expect(await screen.findByText(/La solicitud cambió mientras la revisabas/)).toBeInTheDocument();
    expect(onActualizada).toHaveBeenCalledWith();
  });

  it('409 HORARIO_NO_DISPONIBLE explica que el horario está ocupado y recarga', async () => {
    const { onActualizada } = await aceptarConError(
      errorApi(409, 'HORARIO_NO_DISPONIBLE', 'El veterinario ya tiene una cita en ese horario'),
    );

    expect(await screen.findByText(/ese horario ya está ocupado por otra cita confirmada/)).toBeInTheDocument();
    expect(onActualizada).toHaveBeenCalledWith();
  });

  it('422 SOLICITUD_VENCIDA explica que ya pasó la hora y que solo se puede rechazar', async () => {
    const { onActualizada } = await aceptarConError(errorApi(422, 'SOLICITUD_VENCIDA', 'La solicitud venció'));

    expect(await screen.findByText(/La hora de esta solicitud ya pasó/)).toBeInTheDocument();
    expect(onActualizada).toHaveBeenCalledWith();
  });

  it('el enlace de la videoconsulta solo se muestra si es http(s) y abre en pestaña nueva sin referrer', () => {
    const { unmount } = montar(crearCita({ estado: 'EN_CURSO', modalidad: 'VIRTUAL', linkReunion: 'javascript:alert(1)' }));
    expect(screen.queryByRole('link', { name: /videoconsulta/i })).not.toBeInTheDocument();
    unmount();

    montar(crearCita({ estado: 'EN_CURSO', modalidad: 'VIRTUAL', linkReunion: 'https://meet.vetsaas.test/abc' }));
    const enlace = screen.getByRole('link', { name: 'Abrir la videoconsulta' });
    expect(enlace).toHaveAttribute('href', 'https://meet.vetsaas.test/abc');
    expect(enlace).toHaveAttribute('target', '_blank');
    expect(enlace).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('Cerrar llama a onCerrar', async () => {
    const { user, onCerrar } = montar(crearCita());
    await user.click(screen.getByText('Cerrar', { selector: 'button' }));
    expect(onCerrar).toHaveBeenCalled();
  });
});

describe('CitaDetalle: sección «Historia clínica»', () => {
  const HISTORIA = {
    id: 'h1',
    citaId: 'c1',
    diagnostico: 'Otitis leve en el oído derecho',
    receta: 'Gotas óticas cada 12 horas',
    observaciones: null,
    createdAt: '2026-11-18T14:00:00.000Z',
    updatedAt: '2026-11-18T14:00:00.000Z',
    editableHasta: '2026-11-21T14:00:00.000Z', // dentro de la ventana de 72 h (AHORA = 15:00Z del 18/11)
  };
  const seccion = () => screen.queryByRole('heading', { level: 3, name: 'Historia clínica' });

  it.each(['PENDIENTE', 'CONFIRMADA', 'CANCELADA', 'NO_ASISTIO'])(
    'con la cita %s no aparece (ni se pide la historia)',
    (estado) => {
      montar(crearCita({ estado }), 'VETERINARIO', {}, { id: 'v1' });
      expect(seccion()).not.toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Historia clínica' })).not.toBeInTheDocument();
      expect(obtenerHistoria).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['EN_CURSO', 'VETERINARIO'],
    ['COMPLETADA', 'VETERINARIO'],
    ['EN_CURSO', 'ADMIN_CLINICA'],
    ['COMPLETADA', 'ADMIN_CLINICA'],
  ])('con la cita %s aparece para el %s y carga la historia de esa cita', async (estado, rol) => {
    montar(crearCita({ estado }), rol);
    expect(seccion()).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Historia clínica' })).toBeInTheDocument();
    expect(obtenerHistoria).toHaveBeenCalledWith('c1', expect.objectContaining({ signal: expect.anything() }));
    expect(await screen.findByText('Aún no hay historia clínica registrada para esta cita.')).toBeInTheDocument();
  });

  it.each(['CLIENTE', 'SUPER_ADMIN'])('un %s nunca ve la sección', (rol) => {
    montar(crearCita({ estado: 'COMPLETADA' }), rol);
    expect(seccion()).not.toBeInTheDocument();
    expect(obtenerHistoria).not.toHaveBeenCalled();
  });

  it('el veterinario asignado puede registrar la historia (EN_CURSO, sin historia)', async () => {
    montar(crearCita({ estado: 'EN_CURSO' }), 'VETERINARIO', {}, { id: 'v1' });
    expect(await screen.findByRole('button', { name: 'Registrar historia' })).toBeInTheDocument();
  });

  it('un veterinario que no es el asignado no ve «Registrar historia»', async () => {
    montar(crearCita({ estado: 'EN_CURSO' }), 'VETERINARIO', {}, { id: 'otro-vet' });
    await screen.findByText('Aún no hay historia clínica registrada para esta cita.');
    expect(screen.queryByRole('button', { name: 'Registrar historia' })).not.toBeInTheDocument();
  });

  it('el veterinario asignado ve la historia y puede editarla dentro del plazo', async () => {
    vi.mocked(obtenerHistoria).mockResolvedValue(HISTORIA);
    montar(crearCita({ estado: 'COMPLETADA' }), 'VETERINARIO', {}, { id: 'v1' });

    expect(await screen.findByText('Otitis leve en el oído derecho')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar historia' })).toBeInTheDocument();
  });

  it('el ADMIN la ve en solo lectura: ni registrar ni editar, aunque coincida el id con el veterinario', async () => {
    vi.mocked(obtenerHistoria).mockResolvedValue(HISTORIA);
    const { unmount } = montar(crearCita({ estado: 'COMPLETADA' }), 'ADMIN_CLINICA', {}, { id: 'v1' });
    expect(await screen.findByText('Otitis leve en el oído derecho')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /editar historia/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Editable hasta/)).not.toBeInTheDocument();
    unmount();

    vi.mocked(obtenerHistoria).mockRejectedValue(errorApi(404, 'HISTORIA_NO_ENCONTRADA', 'Sin historia'));
    montar(crearCita({ estado: 'EN_CURSO' }), 'ADMIN_CLINICA', {}, { id: 'v1' });
    await screen.findByText('Aún no hay historia clínica registrada para esta cita.');
    expect(screen.queryByRole('button', { name: 'Registrar historia' })).not.toBeInTheDocument();
  });

  it('la sección aparece cuando una acción deja la cita EN_CURSO (sin recargar el detalle)', async () => {
    vi.mocked(cambiarEstadoCita).mockResolvedValue(crearCita({ estado: 'EN_CURSO' }));
    const { user } = montar(crearCita({ estado: 'CONFIRMADA' }), 'VETERINARIO', {}, { id: 'v1' });
    expect(seccion()).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Iniciar consulta' }));

    expect(await screen.findByRole('heading', { level: 3, name: 'Historia clínica' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Registrar historia' })).toBeInTheDocument();
  });
});

describe('CitaDetalle: rechazar una solicitud', () => {
  const abrirRechazo = async (utils) => {
    await utils.user.click(screen.getByRole('button', { name: 'Rechazar' }));
    return screen.getByRole('dialog', { name: 'Rechazar solicitud' });
  };

  it('«Rechazar» abre el diálogo de motivo y NO llama a cambiarEstadoCita', async () => {
    const utils = montar(crearCita());
    const dialogo = await abrirRechazo(utils);

    expect(within(dialogo).getByLabelText(/Motivo del rechazo/)).toBeInTheDocument();
    expect(cambiarEstadoCita).not.toHaveBeenCalled();
    expect(rechazarSolicitud).not.toHaveBeenCalled();
  });

  it('el motivo es obligatorio: vacío o de menos de 5 caracteres muestra el error en línea y no envía', async () => {
    const utils = montar(crearCita());
    const dialogo = await abrirRechazo(utils);

    await utils.user.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));
    expect(within(dialogo).getByText('Escribe el motivo del rechazo: el cliente lo verá.')).toBeInTheDocument();

    await utils.user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), 'No');
    await utils.user.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));
    expect(within(dialogo).getByText('El motivo debe tener al menos 5 caracteres.')).toBeInTheDocument();
    expect(rechazarSolicitud).not.toHaveBeenCalled();
  });

  it('con un motivo válido llama a rechazarSolicitud, avisa y notifica la cita rechazada', async () => {
    const rechazada = crearCita({ estado: 'RECHAZADA', motivoRechazo: 'Ese día no atendemos' });
    vi.mocked(rechazarSolicitud).mockResolvedValue(rechazada);
    const utils = montar(crearCita());
    const dialogo = await abrirRechazo(utils);

    await utils.user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), '  Ese día no atendemos  ');
    expect(within(dialogo).getByText('24/500')).toBeInTheDocument();
    await utils.user.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));

    expect(rechazarSolicitud).toHaveBeenCalledWith('c1', 'Ese día no atendemos');
    expect(cambiarEstadoCita).not.toHaveBeenCalled();
    expect(await screen.findByText('Solicitud rechazada. El cliente verá el motivo.')).toBeInTheDocument();
    expect(utils.onActualizada).toHaveBeenCalledWith(rechazada);
    expect(screen.queryByRole('dialog', { name: 'Rechazar solicitud' })).not.toBeInTheDocument();
    // La cita mostrada pasa a RECHAZADA con su motivo y sin acciones.
    expect(screen.getByText('Rechazada')).toBeInTheDocument();
    expect(screen.getByText('Ese día no atendemos')).toBeInTheDocument();
    expect(botones()).toEqual(['Cerrar']);
  });

  it('un 409 al rechazar se explica dentro del diálogo y pide recargar', async () => {
    vi.mocked(rechazarSolicitud).mockRejectedValue(errorApi(409, 'CONFLICTO_ESTADO', 'La cita cambió de estado'));
    const utils = montar(crearCita());
    const dialogo = await abrirRechazo(utils);

    await utils.user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), 'Sin disponibilidad');
    await utils.user.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));

    expect(await within(dialogo).findByText(/ya fue respondida o el cliente la canceló/)).toBeInTheDocument();
    expect(utils.onActualizada).toHaveBeenCalledWith();
    expect(screen.getByRole('dialog', { name: 'Rechazar solicitud' })).toBeInTheDocument();
  });

  it('un 400 sobre el motivo se muestra bajo el campo', async () => {
    vi.mocked(rechazarSolicitud).mockRejectedValue({
      response: {
        status: 400,
        data: {
          message: 'Datos inválidos',
          error: { code: 'VALIDATION_ERROR', details: [{ campo: 'motivoRechazo', mensaje: 'Máximo 500 caracteres' }] },
        },
      },
    });
    const utils = montar(crearCita());
    const dialogo = await abrirRechazo(utils);

    await utils.user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), 'Sin disponibilidad');
    await utils.user.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));

    expect(await within(dialogo).findByText('Máximo 500 caracteres')).toBeInTheDocument();
    expect(within(dialogo).getByLabelText(/Motivo del rechazo/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('«Volver» cierra el diálogo sin enviar y la cita sigue pendiente', async () => {
    const utils = montar(crearCita());
    const dialogo = await abrirRechazo(utils);
    await utils.user.click(within(dialogo).getByRole('button', { name: 'Volver' }));

    expect(screen.queryByRole('dialog', { name: 'Rechazar solicitud' })).not.toBeInTheDocument();
    expect(rechazarSolicitud).not.toHaveBeenCalled();
    expect(botones()).toEqual(['Cerrar', 'Aceptar', 'Rechazar']);
  });
});

describe('CitaDetalle: origen y rechazo', () => {
  it('muestra «Programada por la clínica» cuando la creó el personal', () => {
    montar(crearCita({ estado: 'CONFIRMADA', origen: 'CLINICA' }));
    expect(screen.getByText('Programada por la clínica')).toBeInTheDocument();
  });

  it('una solicitud del cliente indica «Solicitada por el cliente»', () => {
    montar(crearCita({ origen: 'CLIENTE' }));
    expect(screen.getByText('Solicitada por el cliente')).toBeInTheDocument();
  });

  it('RECHAZADA muestra el motivo y la fecha de respuesta, y no ofrece acciones', () => {
    montar(
      crearCita({
        estado: 'RECHAZADA',
        motivoRechazo: 'No atendemos exóticos',
        respondidaEn: '2026-11-18T14:00:00.000Z',
      }),
      'ADMIN_CLINICA',
    );
    const dialogo = screen.getByRole('dialog', { name: 'Detalle de la cita' });
    expect(within(dialogo).getByText('Motivo del rechazo')).toBeInTheDocument();
    expect(within(dialogo).getByText('No atendemos exóticos')).toBeInTheDocument();
    expect(within(dialogo).getByText('Rechazada el')).toBeInTheDocument();
    expect(within(dialogo).getByText('18 nov 2026, 09:00')).toBeInTheDocument();
    expect(botones()).toEqual(['Cerrar']);
  });

  it('el administrador no puede cancelar una PENDIENTE (solo aceptar o rechazar)', () => {
    montar(crearCita({ estado: 'PENDIENTE' }), 'ADMIN_CLINICA');
    expect(botones()).toEqual(['Cerrar', 'Aceptar', 'Rechazar']);
  });
});
