import { describe, expect, it } from 'vitest';
import { fechaMaxima, fechaMinima, horaDisponible, validarFechaHora } from './reservaUtils';

const AHORA = new Date('2026-11-18T15:00:00Z'); // 2026-11-18 10:00 en Lima

describe('reservaUtils', () => {
  it('fechaMinima y fechaMaxima: hoy y hoy + 90 días (zona local)', () => {
    expect(fechaMinima(AHORA)).toBe('2026-11-18');
    expect(fechaMaxima(AHORA)).toBe('2027-02-16');
  });

  describe('horaDisponible', () => {
    it('exige más de 15 minutos de antelación', () => {
      expect(horaDisponible('2026-11-18', '10:00', AHORA)).toBe(false);
      expect(horaDisponible('2026-11-18', '10:15', AHORA)).toBe(false); // justo 15 min: no basta
      expect(horaDisponible('2026-11-18', '10:30', AHORA)).toBe(true);
      expect(horaDisponible('2026-11-19', '07:00', AHORA)).toBe(true);
    });

    it('no permite pasar de 90 días', () => {
      expect(horaDisponible('2027-02-16', '10:00', AHORA)).toBe(true);
      expect(horaDisponible('2027-02-16', '10:30', AHORA)).toBe(false);
    });

    it('sin fecha o con valores inválidos devuelve false', () => {
      expect(horaDisponible('', '10:00', AHORA)).toBe(false);
      expect(horaDisponible('2026-02-31', '10:00', AHORA)).toBe(false);
    });
  });

  describe('validarFechaHora', () => {
    it('sin errores cuando todo es válido', () => {
      expect(validarFechaHora('2026-11-20', '10:00', AHORA)).toEqual({});
    });

    it('pide fecha, luego hora', () => {
      expect(validarFechaHora('', '', AHORA)).toEqual({ fecha: 'Elige una fecha.' });
      expect(validarFechaHora('2026-11-20', '', AHORA)).toEqual({ hora: 'Elige una hora.' });
    });

    it('rechaza fechas fuera del rango', () => {
      expect(validarFechaHora('2026-11-17', '10:00', AHORA).fecha).toMatch(/entre hoy y los próximos 90 días/);
      expect(validarFechaHora('2027-02-17', '10:00', AHORA).fecha).toMatch(/entre hoy y los próximos 90 días/);
    });

    it('rechaza horas sin antelación suficiente', () => {
      expect(validarFechaHora('2026-11-18', '10:00', AHORA).hora).toMatch(/más de 15 minutos de antelación/);
    });
  });
});
