import { describe, expect, it } from 'vitest';
import { distanciaKm, duracion, fechaHora, fechaLarga, hora, precio } from './formato';

describe('precio', () => {
  it('formatea en soles (es-PE)', () => {
    const texto = precio(60).replace(/\s/g, ' ');
    expect(texto).toMatch(/^S\/ ?60[.,]00$/);
    expect(precio(1234.5).replace(/\s/g, ' ')).toMatch(/1[,. ]?234[.,]50$/);
  });

  it('acepta números en texto (Decimal serializado) y cero', () => {
    expect(precio('45.5')).toMatch(/45[.,]50/);
    expect(precio(0)).toMatch(/0[.,]00/);
  });

  it('sin precio devuelve cadena vacía', () => {
    expect(precio(null)).toBe('');
    expect(precio(undefined)).toBe('');
    expect(precio('')).toBe('');
    expect(precio('abc')).toBe('');
  });
});

describe('fechas', () => {
  // Se construye con componentes locales para que la prueba no dependa de la zona del equipo.
  const local = new Date(2026, 10, 20, 9, 5);

  it('fechaHora muestra día, mes, año y hora de 24 h', () => {
    const texto = fechaHora(local.toISOString());
    expect(texto).toMatch(/20/);
    expect(texto).toMatch(/nov/i);
    expect(texto).toMatch(/2026/);
    expect(texto).toMatch(/09:05/);
    expect(texto).not.toMatch(/\./);
  });

  it('hora devuelve HH:mm local y fechaLarga no incluye la hora', () => {
    expect(hora(local)).toBe('09:05');
    expect(fechaLarga(local)).toMatch(/20 nov 2026/i);
    expect(fechaLarga(local)).not.toMatch(/09:05/);
  });

  it('valores inválidos devuelven cadena vacía', () => {
    expect(fechaHora('no-es-fecha')).toBe('');
    expect(fechaHora(null)).toBe('');
    expect(hora(undefined)).toBe('');
    expect(fechaLarga('')).toBe('');
  });
});

describe('distanciaKm y duracion', () => {
  it('distanciaKm usa coma decimal', () => {
    expect(distanciaKm(1.234)).toBe('a 1,2 km');
    expect(distanciaKm(0)).toBe('a 0,0 km');
    expect(distanciaKm(null)).toBe('');
  });

  it('duracion combina horas y minutos', () => {
    expect(duracion(30)).toBe('30 min');
    expect(duracion(60)).toBe('1 h');
    expect(duracion(90)).toBe('1 h 30 min');
    expect(duracion(0)).toBe('');
    expect(duracion(null)).toBe('');
  });
});
