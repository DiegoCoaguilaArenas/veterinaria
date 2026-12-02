import { describe, expect, it } from 'vitest';
import {
  ESTADOS_CON_HISTORIA,
  puedeEditarHistoria,
  puedeRegistrarHistoria,
  puedeVerSeccionHistoria,
} from './historia';

const ESTADOS = ['PENDIENTE', 'CONFIRMADA', 'EN_CURSO', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO'];
const cita = (estado, vetId = 'vet-1') => ({ id: 'c1', estado, veterinario: { id: vetId } });
const usuario = (rol, id = 'vet-1') => ({ id, rol });

describe('ESTADOS_CON_HISTORIA', () => {
  it('son EN_CURSO y COMPLETADA', () => {
    expect([...ESTADOS_CON_HISTORIA]).toEqual(['EN_CURSO', 'COMPLETADA']);
  });
});

describe('puedeVerSeccionHistoria', () => {
  const casos = [];
  for (const estado of ESTADOS) {
    for (const rol of ['ADMIN_CLINICA', 'VETERINARIO', 'CLIENTE', 'SUPER_ADMIN', undefined]) {
      const personal = rol === 'ADMIN_CLINICA' || rol === 'VETERINARIO';
      casos.push([estado, rol, personal && ['EN_CURSO', 'COMPLETADA'].includes(estado)]);
    }
  }

  it.each(casos)('cita %s, rol %s -> %s', (estado, rol, esperado) => {
    expect(puedeVerSeccionHistoria(cita(estado), rol)).toBe(esperado);
  });

  it('sin cita no se muestra', () => {
    expect(puedeVerSeccionHistoria(null, 'VETERINARIO')).toBe(false);
  });
});

describe('puedeRegistrarHistoria', () => {
  it.each([
    ['veterinario asignado, EN_CURSO', cita('EN_CURSO'), usuario('VETERINARIO'), true],
    ['veterinario asignado, COMPLETADA', cita('COMPLETADA'), usuario('VETERINARIO'), true],
    ['veterinario asignado, CONFIRMADA', cita('CONFIRMADA'), usuario('VETERINARIO'), false],
    ['veterinario asignado, PENDIENTE', cita('PENDIENTE'), usuario('VETERINARIO'), false],
    ['veterinario asignado, CANCELADA', cita('CANCELADA'), usuario('VETERINARIO'), false],
    ['veterinario asignado, NO_ASISTIO', cita('NO_ASISTIO'), usuario('VETERINARIO'), false],
    ['otro veterinario', cita('EN_CURSO', 'vet-2'), usuario('VETERINARIO'), false],
    ['admin de la clínica', cita('EN_CURSO'), usuario('ADMIN_CLINICA'), false],
    ['cliente', cita('COMPLETADA'), usuario('CLIENTE'), false],
    ['cita sin veterinario', { id: 'c1', estado: 'EN_CURSO' }, usuario('VETERINARIO'), false],
    ['sin usuario', cita('EN_CURSO'), null, false],
    ['sin cita', null, usuario('VETERINARIO'), false],
    ['usuario sin id', cita('EN_CURSO', undefined), { rol: 'VETERINARIO' }, false],
  ])('%s -> %s', (_nombre, laCita, elUsuario, esperado) => {
    expect(puedeRegistrarHistoria(laCita, elUsuario)).toBe(esperado);
  });
});

describe('puedeEditarHistoria', () => {
  const editableHasta = '2026-11-21T15:00:00.000Z';
  const historia = { id: 'h1', editableHasta };
  const antes = new Date('2026-11-21T14:59:59.999Z');
  const justo = new Date('2026-11-21T15:00:00.000Z');

  it.each([
    ['dentro del plazo', historia, cita('EN_CURSO'), usuario('VETERINARIO'), antes, true],
    ['dentro del plazo (cita COMPLETADA)', historia, cita('COMPLETADA'), usuario('VETERINARIO'), antes, true],
    ['en el instante límite', historia, cita('EN_CURSO'), usuario('VETERINARIO'), justo, false],
    ['pasado el plazo', historia, cita('EN_CURSO'), usuario('VETERINARIO'), new Date('2026-11-22T00:00:00Z'), false],
    ['otro veterinario', historia, cita('EN_CURSO', 'vet-2'), usuario('VETERINARIO'), antes, false],
    ['admin', historia, cita('EN_CURSO'), usuario('ADMIN_CLINICA'), antes, false],
    ['cita en estado no válido', historia, cita('CANCELADA'), usuario('VETERINARIO'), antes, false],
    ['sin historia', null, cita('EN_CURSO'), usuario('VETERINARIO'), antes, false],
    ['historia sin editableHasta', { id: 'h1' }, cita('EN_CURSO'), usuario('VETERINARIO'), antes, false],
    [
      'editableHasta inválida',
      { id: 'h1', editableHasta: 'no-es-fecha' },
      cita('EN_CURSO'),
      usuario('VETERINARIO'),
      antes,
      false,
    ],
  ])('%s -> %s', (_nombre, laHistoria, laCita, elUsuario, ahora, esperado) => {
    expect(puedeEditarHistoria(laHistoria, laCita, elUsuario, ahora)).toBe(esperado);
  });

  it('acepta `ahora` como número o texto ISO', () => {
    expect(puedeEditarHistoria(historia, cita('EN_CURSO'), usuario('VETERINARIO'), antes.getTime())).toBe(true);
    expect(puedeEditarHistoria(historia, cita('EN_CURSO'), usuario('VETERINARIO'), justo.toISOString())).toBe(false);
  });

  it('sin `ahora` usa la hora actual', () => {
    const futura = { id: 'h1', editableHasta: new Date(Date.now() + 3600_000).toISOString() };
    expect(puedeEditarHistoria(futura, cita('EN_CURSO'), usuario('VETERINARIO'))).toBe(true);
  });
});
