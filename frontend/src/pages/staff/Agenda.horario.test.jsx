import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTenant } from '../../context/TenantProvider';
import { SolicitudesProvider } from '../../context/SolicitudesProvider';
import { listarCitas, resumenSolicitudes } from '../../services/citaService';
import { listarVeterinariosPublicos } from '../../services/clinicaService';
import { obtenerHorario } from '../../services/disponibilidadService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Agenda from './Agenda';

// El calendario real no pinta el horario laboral en jsdom (no hay maquetación): se sustituye por un doble que
// captura las propiedades para comprobar qué `businessHours` le entrega la agenda.
const propsCalendario = vi.hoisted(() => ({ ultimas: null }));
vi.mock('../../components/CitaCalendar', () => ({
  default: (props) => {
    propsCalendario.ultimas = props;
    return <div data-testid="calendario" />;
  },
}));
vi.mock('../../services/citaService');
vi.mock('../../services/clinicaService');
vi.mock('../../services/disponibilidadService');
vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));
vi.mock('../../components/citas/NuevaCitaStaff', () => ({ default: () => null }));

const HORARIO = {
  veterinarioId: 'v1',
  zonaHoraria: 'America/Lima',
  definido: true,
  semana: [
    { diaSemana: 1, inicio: '09:00', fin: '13:00' },
    { diaSemana: 1, inicio: '15:00', fin: '19:00' },
    { diaSemana: 3, inicio: '10:00', fin: '12:00' },
  ],
  excepciones: [],
};

const montar = (rol) => renderConProviders(<SolicitudesProvider><Agenda /></SolicitudesProvider>, { usuario: usuarioDePrueba(rol, { id: 'v1' }) });

beforeEach(() => {
  propsCalendario.ultimas = null;
  vi.mocked(listarCitas).mockReset().mockResolvedValue([]);
  vi.mocked(resumenSolicitudes).mockReset().mockResolvedValue({ pendientes: 0, noLeidas: 0 });
  vi.mocked(listarVeterinariosPublicos).mockReset().mockResolvedValue([
    { id: 'v1', nombre: 'Dra. Ríos' },
    { id: 'v2', nombre: 'Dr. Paz' },
  ]);
  vi.mocked(obtenerHorario).mockReset().mockResolvedValue(HORARIO);
  vi.mocked(useTenant).mockReturnValue({ clinica: { id: 'clinica-1', nombre: 'Patitas Felices' } });
});

describe('Agenda: horario laboral en el calendario', () => {
  it('el veterinario con horario: el calendario recibe sus bloques como businessHours', async () => {
    montar('VETERINARIO');

    await waitFor(() => expect(propsCalendario.ultimas.businessHours).toHaveLength(3));
    expect(propsCalendario.ultimas.businessHours).toEqual([
      { daysOfWeek: [1], startTime: '09:00', endTime: '13:00' },
      { daysOfWeek: [1], startTime: '15:00', endTime: '19:00' },
      { daysOfWeek: [3], startTime: '10:00', endTime: '12:00' },
    ]);
  });

  it('sin horario definido no se entrega ningún bloque (no se sombrea nada)', async () => {
    vi.mocked(obtenerHorario).mockResolvedValue({ ...HORARIO, definido: false, semana: [] });
    montar('VETERINARIO');

    await waitFor(() => expect(obtenerHorario).toHaveBeenCalled());
    expect(propsCalendario.ultimas.businessHours).toEqual([]);
  });

  it('el administrador con «Todos» no consulta horarios; al filtrar por un veterinario sí, con el horario de ese veterinario', async () => {
    const { user } = montar('ADMIN_CLINICA');
    await waitFor(() => expect(propsCalendario.ultimas).not.toBeNull());
    expect(obtenerHorario).not.toHaveBeenCalled();
    expect(propsCalendario.ultimas.businessHours).toEqual([]);

    await user.selectOptions(await screen.findByLabelText('Veterinario'), 'v2');

    await waitFor(() => expect(obtenerHorario).toHaveBeenCalledWith('v2', expect.anything()));
    await waitFor(() => expect(propsCalendario.ultimas.businessHours).toHaveLength(3));
  });
});
