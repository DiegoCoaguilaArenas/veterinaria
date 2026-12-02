import { describe, expect, it } from 'vitest';
import {
  accionesDisponibles,
  ESTADOS_CITA_FINALES,
  esEstadoFinal,
  esSolicitudVencida,
  INICIAR_VIRTUAL,
} from './accionesCita';

const HORA_CITA = new Date('2026-11-20T15:00:00.000Z');
const ANTES = new Date(HORA_CITA.getTime() - 60 * 60_000); // 1 h antes
const DESPUES = new Date(HORA_CITA.getTime() + 10 * 60_000); // 10 min después

const cita = (estado, modalidad = 'PRESENCIAL') => ({
  id: 'c1',
  estado,
  modalidad,
  fechaHora: HORA_CITA.toISOString(),
});

const claves = (c, rol, ahora) => accionesDisponibles(c, rol, ahora).map((a) => a.clave);

// [estado, modalidad, rol, ahora, claves esperadas] — espejo de la tabla de transiciones de cita.rules.js
const TABLA = [
  // PENDIENTE: el personal acepta o rechaza (ya NO cancela); solo el cliente cancela su solicitud
  ['PENDIENTE', 'PRESENCIAL', 'ADMIN_CLINICA', ANTES, ['aceptar', 'rechazar']],
  ['PENDIENTE', 'PRESENCIAL', 'VETERINARIO', ANTES, ['aceptar', 'rechazar']],
  ['PENDIENTE', 'PRESENCIAL', 'CLIENTE', ANTES, ['cancelar']],
  ['PENDIENTE', 'PRESENCIAL', 'SUPER_ADMIN', ANTES, []],
  ['PENDIENTE', 'PRESENCIAL', 'ADMIN_CLINICA', DESPUES, ['rechazar']], // vencida: no se acepta (422 SOLICITUD_VENCIDA), sí se rechaza
  ['PENDIENTE', 'PRESENCIAL', 'VETERINARIO', DESPUES, ['rechazar']],
  ['PENDIENTE', 'PRESENCIAL', 'CLIENTE', DESPUES, []],
  ['PENDIENTE', 'VIRTUAL', 'ADMIN_CLINICA', ANTES, ['aceptar', 'rechazar']],
  // CONFIRMADA presencial
  ['CONFIRMADA', 'PRESENCIAL', 'VETERINARIO', ANTES, ['iniciar', 'cancelar']],
  ['CONFIRMADA', 'PRESENCIAL', 'VETERINARIO', DESPUES, ['iniciar', 'noAsistio']],
  ['CONFIRMADA', 'PRESENCIAL', 'ADMIN_CLINICA', ANTES, ['cancelar']],
  ['CONFIRMADA', 'PRESENCIAL', 'ADMIN_CLINICA', DESPUES, ['noAsistio']],
  ['CONFIRMADA', 'PRESENCIAL', 'CLIENTE', ANTES, ['cancelar']],
  ['CONFIRMADA', 'PRESENCIAL', 'CLIENTE', DESPUES, []],
  ['CONFIRMADA', 'PRESENCIAL', 'SUPER_ADMIN', DESPUES, []],
  // CONFIRMADA virtual: el veterinario usa iniciar-virtual, nunca EN_CURSO directo
  ['CONFIRMADA', 'VIRTUAL', 'VETERINARIO', ANTES, ['iniciarVirtual', 'cancelar']],
  ['CONFIRMADA', 'VIRTUAL', 'VETERINARIO', DESPUES, ['iniciarVirtual', 'noAsistio']],
  ['CONFIRMADA', 'VIRTUAL', 'ADMIN_CLINICA', ANTES, ['cancelar']],
  ['CONFIRMADA', 'VIRTUAL', 'CLIENTE', ANTES, ['cancelar']],
  // EN_CURSO
  ['EN_CURSO', 'PRESENCIAL', 'VETERINARIO', DESPUES, ['completar']],
  ['EN_CURSO', 'VIRTUAL', 'VETERINARIO', DESPUES, ['completar']],
  ['EN_CURSO', 'PRESENCIAL', 'ADMIN_CLINICA', DESPUES, []],
  ['EN_CURSO', 'PRESENCIAL', 'CLIENTE', DESPUES, []],
  // Estados finales: sin salida
  ['COMPLETADA', 'PRESENCIAL', 'VETERINARIO', DESPUES, []],
  ['COMPLETADA', 'PRESENCIAL', 'ADMIN_CLINICA', DESPUES, []],
  ['CANCELADA', 'PRESENCIAL', 'ADMIN_CLINICA', ANTES, []],
  ['CANCELADA', 'VIRTUAL', 'CLIENTE', ANTES, []],
  ['NO_ASISTIO', 'PRESENCIAL', 'VETERINARIO', DESPUES, []],
  ['RECHAZADA', 'PRESENCIAL', 'ADMIN_CLINICA', ANTES, []],
  ['RECHAZADA', 'PRESENCIAL', 'VETERINARIO', ANTES, []],
  ['RECHAZADA', 'PRESENCIAL', 'CLIENTE', ANTES, []],
];

describe('accionesDisponibles', () => {
  it.each(TABLA)('%s (%s) · %s -> %j', (estado, modalidad, rol, ahora, esperado) => {
    expect(claves(cita(estado, modalidad), rol, ahora)).toEqual(esperado);
  });

  it('en el instante exacto de la cita ya no se cancela y sí se puede marcar no asistió', () => {
    expect(claves(cita('CONFIRMADA'), 'ADMIN_CLINICA', HORA_CITA)).toEqual(['noAsistio']);
  });

  it('cada acción trae etiqueta, destino y marca de peligro', () => {
    const acciones = accionesDisponibles(cita('CONFIRMADA', 'VIRTUAL'), 'VETERINARIO', ANTES);
    expect(acciones).toEqual([
      { clave: 'iniciarVirtual', etiqueta: 'Iniciar videoconsulta', estadoDestino: INICIAR_VIRTUAL, peligro: false },
      { clave: 'cancelar', etiqueta: 'Cancelar cita', estadoDestino: 'CANCELADA', peligro: true },
    ]);
    expect(INICIAR_VIRTUAL).toBe('INICIAR_VIRTUAL');
  });

  it('sobre una PENDIENTE: etiquetas y peligro de aceptar, rechazar y cancelar solicitud', () => {
    expect(accionesDisponibles(cita('PENDIENTE'), 'VETERINARIO', ANTES)).toEqual([
      { clave: 'aceptar', etiqueta: 'Aceptar', estadoDestino: 'CONFIRMADA', peligro: false },
      { clave: 'rechazar', etiqueta: 'Rechazar', estadoDestino: 'RECHAZADA', peligro: true },
    ]);
    expect(accionesDisponibles(cita('PENDIENTE'), 'CLIENTE', ANTES)).toEqual([
      { clave: 'cancelar', etiqueta: 'Cancelar solicitud', estadoDestino: 'CANCELADA', peligro: true },
    ]);
  });

  it('el personal ya no cancela una PENDIENTE y el cliente nunca acepta ni rechaza', () => {
    for (const rol of ['ADMIN_CLINICA', 'VETERINARIO']) {
      expect(claves(cita('PENDIENTE'), rol, ANTES)).not.toContain('cancelar');
    }
    expect(claves(cita('PENDIENTE'), 'CLIENTE', ANTES)).not.toEqual(expect.arrayContaining(['aceptar']));
    expect(claves(cita('PENDIENTE'), 'CLIENTE', ANTES)).not.toEqual(expect.arrayContaining(['rechazar']));
  });

  it('los destinos de estado son los del backend', () => {
    const destinos = [
      ...accionesDisponibles(cita('PENDIENTE'), 'ADMIN_CLINICA', ANTES),
      ...accionesDisponibles(cita('PENDIENTE'), 'CLIENTE', ANTES),
      ...accionesDisponibles(cita('CONFIRMADA'), 'VETERINARIO', DESPUES),
      ...accionesDisponibles(cita('EN_CURSO'), 'VETERINARIO', DESPUES),
    ].map((a) => a.estadoDestino);
    expect(destinos).toEqual(['CONFIRMADA', 'RECHAZADA', 'CANCELADA', 'EN_CURSO', 'NO_ASISTIO', 'COMPLETADA']);
  });

  it('acepta `ahora` como Date o como milisegundos y por defecto usa el reloj actual', () => {
    expect(claves(cita('PENDIENTE'), 'CLIENTE', ANTES.getTime())).toEqual(['cancelar']);
    const futura = { ...cita('PENDIENTE'), fechaHora: new Date(Date.now() + 3600_000).toISOString() };
    expect(claves(futura, 'CLIENTE')).toEqual(['cancelar']);
  });

  it('una cita nula o un estado desconocido no ofrecen acciones', () => {
    expect(accionesDisponibles(null, 'ADMIN_CLINICA')).toEqual([]);
    expect(claves(cita('RARO'), 'ADMIN_CLINICA', ANTES)).toEqual([]);
  });
});

describe('esEstadoFinal / esSolicitudVencida', () => {
  it('los estados finales son los de la máquina de estados del backend', () => {
    expect([...ESTADOS_CITA_FINALES].sort()).toEqual(['CANCELADA', 'COMPLETADA', 'NO_ASISTIO', 'RECHAZADA']);
    for (const e of ESTADOS_CITA_FINALES) expect(esEstadoFinal(e)).toBe(true);
    for (const e of ['PENDIENTE', 'CONFIRMADA', 'EN_CURSO', 'RARO', undefined]) expect(esEstadoFinal(e)).toBe(false);
  });

  it('una solicitud está vencida desde la hora de la cita (inclusive); solo si es PENDIENTE', () => {
    expect(esSolicitudVencida(cita('PENDIENTE'), ANTES)).toBe(false);
    expect(esSolicitudVencida(cita('PENDIENTE'), HORA_CITA)).toBe(true);
    expect(esSolicitudVencida(cita('PENDIENTE'), DESPUES)).toBe(true);
    expect(esSolicitudVencida(cita('CONFIRMADA'), DESPUES)).toBe(false);
    expect(esSolicitudVencida(null, DESPUES)).toBe(false);
  });

  it('por defecto usa el reloj actual', () => {
    const pasada = { ...cita('PENDIENTE'), fechaHora: new Date(Date.now() - 3600_000).toISOString() };
    expect(esSolicitudVencida(pasada)).toBe(true);
  });
});
