import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderConProviders } from '../../test/utils';
import TarjetaCita from './TarjetaCita';

const AHORA = new Date('2026-11-18T15:00:00Z'); // 10:00 en Lima

const cita = (extras = {}) => ({
  id: 'ct1',
  fechaHora: '2026-11-20T15:00:00.000Z',
  modalidad: 'PRESENCIAL',
  estado: 'PENDIENTE',
  linkReunion: null,
  servicio: { id: 's1', nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30 },
  mascota: { id: 'm1', nombre: 'Firulais', especie: 'Perro' },
  clinica: { id: 'c1', nombre: 'Patitas Felices', slug: 'patitas-felices' },
  veterinario: { id: 'v1', nombre: 'Dra. Rosa Quispe' },
  ...extras,
});

const montar = (c, props = {}) =>
  renderConProviders(
    <ul>
      <TarjetaCita cita={c} ahora={AHORA} onCancelar={vi.fn()} onActualizar={vi.fn()} {...props} />
    </ul>,
  );

describe('TarjetaCita', () => {
  it('muestra servicio, mascota, clínica enlazada, veterinario, fecha y estado', () => {
    montar(cita());

    expect(screen.getByRole('heading', { name: 'Consulta general' })).toBeInTheDocument();
    expect(screen.getByText('Firulais')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Patitas Felices' })).toHaveAttribute('href', '/c/patitas-felices');
    expect(screen.getByText('Dra. Rosa Quispe')).toBeInTheDocument();
    expect(screen.getByText('20 nov 2026, 10:00')).toBeInTheDocument();
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
  });

  it('permite cancelar una cita CONFIRMADA futura', async () => {
    const onCancelar = vi.fn();
    const c = cita({ estado: 'CONFIRMADA' });
    const { user } = montar(c, { onCancelar });

    const boton = screen.getByRole('button', { name: 'Cancelar cita de Firulais' });
    expect(boton).toHaveTextContent('Cancelar');
    await user.click(boton);
    expect(onCancelar).toHaveBeenCalledWith(c);
  });

  it('una solicitud PENDIENTE futura se retira con «Cancelar solicitud»', async () => {
    const onCancelar = vi.fn();
    const c = cita({ estado: 'PENDIENTE' });
    const { user } = montar(c, { onCancelar });

    const boton = screen.getByRole('button', { name: 'Cancelar solicitud de Firulais' });
    expect(boton).toHaveTextContent('Cancelar solicitud');
    await user.click(boton);
    expect(onCancelar).toHaveBeenCalledWith(c);
    expect(screen.queryByRole('button', { name: /cancelar cita/i })).not.toBeInTheDocument();
  });

  it.each(['EN_CURSO', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO', 'RECHAZADA'])('no permite cancelar una cita %s', (estado) => {
    montar(cita({ estado }));
    expect(screen.queryByRole('button', { name: /cancelar/i })).not.toBeInTheDocument();
  });

  it('no permite cancelar una cita que ya pasó', () => {
    montar(cita({ fechaHora: '2026-11-18T14:00:00.000Z' }));
    expect(screen.queryByRole('button', { name: /cancelar/i })).not.toBeInTheDocument();
  });

  it('EN_CURSO con enlace http(s) muestra "Unirse a la videoconsulta" en una pestaña nueva y segura', () => {
    montar(cita({ estado: 'EN_CURSO', modalidad: 'VIRTUAL', linkReunion: 'https://meet.test/sala-1' }));

    const enlace = screen.getByRole('link', { name: /unirse a la videoconsulta/i });
    expect(enlace).toHaveAttribute('href', 'https://meet.test/sala-1');
    expect(enlace).toHaveAttribute('target', '_blank');
    expect(enlace).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('un enlace con esquema inseguro no se muestra', () => {
    montar(cita({ estado: 'EN_CURSO', modalidad: 'VIRTUAL', linkReunion: 'javascript:alert(1)' }));

    expect(screen.queryByRole('link', { name: /unirse/i })).not.toBeInTheDocument();
    expect(screen.getByText(/aún no hay enlace disponible/i)).toBeInTheDocument();
  });

  it('el enlace solo se muestra si la cita está EN_CURSO', () => {
    montar(cita({ estado: 'CONFIRMADA', modalidad: 'VIRTUAL', linkReunion: 'https://meet.test/sala-1' }));

    expect(screen.queryByRole('link', { name: /unirse/i })).not.toBeInTheDocument();
    expect(screen.queryByText('https://meet.test/sala-1')).not.toBeInTheDocument();
  });

  it('VIRTUAL CONFIRMADA explica que el enlace aparecerá y permite actualizar', async () => {
    const onActualizar = vi.fn();
    const { user } = montar(cita({ estado: 'CONFIRMADA', modalidad: 'VIRTUAL' }), { onActualizar });

    expect(screen.getByText(/El enlace aparecerá cuando el veterinario inicie/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Actualizar' }));
    expect(onActualizar).toHaveBeenCalledTimes(1);
  });

  it('COMPLETADA con onVerHistoria muestra «Ver diagnóstico» y lo llama con la cita', async () => {
    const onVerHistoria = vi.fn();
    const c = cita({ estado: 'COMPLETADA', fechaHora: '2026-11-10T15:00:00.000Z' });
    const { user } = montar(c, { onVerHistoria });

    const boton = screen.getByRole('button', { name: 'Ver diagnóstico de Firulais' });
    expect(boton).toHaveTextContent('Ver diagnóstico');
    await user.click(boton);
    expect(onVerHistoria).toHaveBeenCalledWith(c);
  });

  it.each(['PENDIENTE', 'CONFIRMADA', 'EN_CURSO', 'CANCELADA', 'NO_ASISTIO', 'RECHAZADA'])(
    'una cita %s no ofrece «Ver diagnóstico» (el cliente solo ve la historia con la cita COMPLETADA)',
    (estado) => {
      montar(cita({ estado }), { onVerHistoria: vi.fn() });
      expect(screen.queryByRole('button', { name: /ver diagnóstico/i })).not.toBeInTheDocument();
    },
  );

  it('sin onVerHistoria no hay botón aunque la cita esté COMPLETADA', () => {
    montar(cita({ estado: 'COMPLETADA' }));
    expect(screen.queryByRole('button', { name: /ver diagnóstico/i })).not.toBeInTheDocument();
  });

  it('una cita presencial no muestra textos de videoconsulta', () => {
    montar(cita({ estado: 'CONFIRMADA' }));
    expect(screen.queryByText(/enlace aparecerá/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Actualizar' })).not.toBeInTheDocument();
  });

  describe('solicitudes (PENDIENTE) y rechazos', () => {
    it('PENDIENTE futura sin leer: «Esperando confirmación»', () => {
      montar(cita({ estado: 'PENDIENTE', leidaEn: null }));
      expect(screen.getByText('Esperando confirmación')).toBeInTheDocument();
      expect(screen.queryByText('Vista por la clínica')).not.toBeInTheDocument();
      expect(screen.queryByText('Sin respuesta')).not.toBeInTheDocument();
    });

    it('PENDIENTE futura con leidaEn: «Vista por la clínica»', () => {
      montar(cita({ estado: 'PENDIENTE', leidaEn: '2026-11-18T14:00:00.000Z' }));
      expect(screen.getByText('Vista por la clínica')).toBeInTheDocument();
      expect(screen.queryByText('Esperando confirmación')).not.toBeInTheDocument();
    });

    it('PENDIENTE cuya hora ya pasó: «Sin respuesta», sin cancelar y con enlace para volver a reservar', () => {
      montar(cita({ estado: 'PENDIENTE', fechaHora: '2026-11-18T14:00:00.000Z', leidaEn: '2026-11-18T13:00:00.000Z' }));
      expect(screen.getByText('Sin respuesta')).toBeInTheDocument();
      expect(screen.queryByText('Vista por la clínica')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /cancelar/i })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Volver a reservar en Patitas Felices' })).toHaveAttribute(
        'href',
        '/c/patitas-felices/reservar',
      );
    });

    it('RECHAZADA muestra el motivo, el estado y el enlace «Volver a reservar» (a /c/:slug/reservar)', () => {
      montar(cita({ estado: 'RECHAZADA', motivoRechazo: 'Ese día no atendemos' }));
      expect(screen.getByText('Rechazada')).toBeInTheDocument();
      expect(screen.getByText('Ese día no atendemos')).toBeInTheDocument();
      const enlace = screen.getByRole('link', { name: /Volver a reservar/ });
      expect(enlace).toHaveTextContent('Volver a reservar');
      expect(enlace).toHaveAttribute('href', '/c/patitas-felices/reservar');
    });

    it('RECHAZADA sin slug de clínica no ofrece el enlace (no se inventa una ruta)', () => {
      montar(cita({ estado: 'RECHAZADA', motivoRechazo: 'No', clinica: { id: 'c1', nombre: 'Patitas Felices' } }));
      expect(screen.queryByRole('link', { name: /volver a reservar/i })).not.toBeInTheDocument();
    });

    it('las citas confirmadas no hablan de solicitudes ni ofrecen volver a reservar', () => {
      montar(cita({ estado: 'CONFIRMADA' }));
      expect(screen.queryByText(/Esperando confirmación|Vista por la clínica|Sin respuesta/)).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /volver a reservar/i })).not.toBeInTheDocument();
    });
  });

  describe('origen de la cita', () => {
    it('origen CLINICA muestra la insignia «Programada por la clínica»', () => {
      montar(cita({ estado: 'CONFIRMADA', origen: 'CLINICA' }));
      expect(screen.getByText('Programada por la clínica')).toBeInTheDocument();
    });

    it.each([undefined, 'CLIENTE'])('origen %s no muestra la insignia', (origen) => {
      montar(cita({ estado: 'CONFIRMADA', origen }));
      expect(screen.queryByText('Programada por la clínica')).not.toBeInTheDocument();
    });
  });
});
