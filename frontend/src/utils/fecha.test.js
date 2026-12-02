import { afterEach, describe, expect, it } from 'vitest';
import {
  aDateLocal,
  aFechaLocal,
  conAntelacionSuficiente,
  generarHoras,
  hoyLocal,
  isoConOffset,
  offsetDe,
  rangoPasado,
  rangoProximo,
  sumarDias,
} from './fecha';

const TZ_ORIGINAL = process.env.TZ;

// Node recalcula la zona al cambiar process.env.TZ: permite probar offsets distintos al del equipo.
function conZona(zona, fn) {
  process.env.TZ = zona;
  try {
    return fn();
  } finally {
    process.env.TZ = TZ_ORIGINAL;
  }
}

afterEach(() => {
  process.env.TZ = TZ_ORIGINAL;
});

describe('isoConOffset', () => {
  it('Lima (UTC-5, sin horario de verano)', () => {
    conZona('America/Lima', () => {
      expect(isoConOffset('2026-11-20', '10:00')).toBe('2026-11-20T10:00:00-05:00');
      expect(isoConOffset('2026-07-01', '07:30')).toBe('2026-07-01T07:30:00-05:00');
    });
  });

  it('respeta offsets con media hora y el horario de verano', () => {
    conZona('Asia/Kolkata', () => {
      expect(isoConOffset('2026-11-20', '10:00')).toBe('2026-11-20T10:00:00+05:30');
    });
    conZona('Europe/Madrid', () => {
      expect(isoConOffset('2026-07-15', '10:00')).toBe('2026-07-15T10:00:00+02:00');
      expect(isoConOffset('2026-12-15', '10:00')).toBe('2026-12-15T10:00:00+01:00');
    });
  });

  it('el ISO generado representa exactamente el instante local elegido', () => {
    conZona('America/Lima', () => {
      const iso = isoConOffset('2026-11-20', '10:00');
      expect(new Date(iso).getTime()).toBe(aDateLocal('2026-11-20', '10:00').getTime());
      expect(new Date(iso).toISOString()).toBe('2026-11-20T15:00:00.000Z');
    });
  });

  it('lanza RangeError con fechas u horas inválidas o inexistentes', () => {
    expect(() => isoConOffset('2026-02-31', '10:00')).toThrow(RangeError);
    expect(() => isoConOffset('20-11-2026', '10:00')).toThrow(RangeError);
    expect(() => isoConOffset('2026-11-20', '25:00')).toThrow(RangeError);
    expect(() => isoConOffset('2026-11-20', '9:00')).toThrow(RangeError);
    expect(() => isoConOffset(undefined, undefined)).toThrow(RangeError);
  });
});

describe('offsetDe', () => {
  it('formatea +hh:mm / -hh:mm', () => {
    conZona('America/Lima', () => expect(offsetDe(new Date(2026, 0, 1))).toBe('-05:00'));
    conZona('UTC', () => expect(offsetDe(new Date(2026, 0, 1))).toBe('+00:00'));
  });
});

describe('fechas locales', () => {
  it('aFechaLocal usa la zona local, no UTC', () => {
    conZona('America/Lima', () => {
      // 23:30 en Lima ya es el día siguiente en UTC.
      expect(aFechaLocal(new Date(2026, 10, 20, 23, 30))).toBe('2026-11-20');
      expect(hoyLocal(new Date(2026, 0, 5))).toBe('2026-01-05');
    });
  });

  it('sumarDias cruza meses y años', () => {
    expect(sumarDias('2026-11-20', 90)).toBe('2027-02-18');
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
    expect(() => sumarDias('basura', 1)).toThrow(RangeError);
  });
});

describe('conAntelacionSuficiente', () => {
  const ahora = aDateLocal('2026-11-20', '10:00');

  it('exige más de 15 minutos (estricto)', () => {
    expect(conAntelacionSuficiente('2026-11-20', '10:30', { ahora })).toBe(true);
    expect(conAntelacionSuficiente('2026-11-20', '10:15', { ahora })).toBe(false);
    expect(conAntelacionSuficiente('2026-11-20', '09:00', { ahora })).toBe(false);
  });

  it('el umbral es configurable', () => {
    expect(conAntelacionSuficiente('2026-11-20', '10:30', { ahora, minutos: 60 })).toBe(false);
  });
});

describe('generarHoras', () => {
  it('por defecto: cada 30 min de 07:00 a 20:30', () => {
    const horas = generarHoras();
    expect(horas[0]).toBe('07:00');
    expect(horas[1]).toBe('07:30');
    expect(horas.at(-1)).toBe('20:30');
    expect(horas).toHaveLength(28);
  });

  it('acepta otro rango y paso', () => {
    expect(generarHoras({ desde: '09:00', hasta: '10:00', pasoMin: 20 })).toEqual(['09:00', '09:20', '09:40', '10:00']);
  });
});

describe('rangos de consulta', () => {
  const ahora = new Date('2026-11-20T15:00:00.000Z');

  it('rangoProximo: de ahora a +90 días (ISO UTC)', () => {
    const { desde, hasta } = rangoProximo(90, ahora);
    expect(desde).toBe('2026-11-20T15:00:00.000Z');
    expect(new Date(hasta).getTime() - ahora.getTime()).toBeGreaterThanOrEqual(89 * 24 * 3600 * 1000);
    expect(new Date(hasta).getTime() - ahora.getTime()).toBeLessThanOrEqual(91 * 24 * 3600 * 1000);
  });

  it('rangoPasado: de -180 días a ahora, y nunca supera el máximo del backend (366 días)', () => {
    const { desde, hasta } = rangoPasado(180, ahora);
    expect(hasta).toBe('2026-11-20T15:00:00.000Z');
    const dias = (new Date(hasta) - new Date(desde)) / (24 * 3600 * 1000);
    expect(dias).toBeGreaterThan(179);
    expect(dias).toBeLessThan(181);
    expect(dias).toBeLessThanOrEqual(366);
  });
});
