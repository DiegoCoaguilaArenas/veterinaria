import { PawPrint, Stethoscope } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getIcon, ICONO_POR_DEFECTO, NOMBRES_ICONO } from './iconRegistry';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('iconRegistry', () => {
  it('resuelve un icono registrado', () => {
    expect(getIcon('Stethoscope')).toBe(Stethoscope);
  });

  it('un icono desconocido, vacío o con un nombre "raro" devuelve PawPrint', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(ICONO_POR_DEFECTO).toBe(PawPrint);
    expect(getIcon('NoExiste')).toBe(PawPrint);
    expect(getIcon(undefined)).toBe(PawPrint);
    expect(getIcon(null)).toBe(PawPrint);
    expect(getIcon('constructor')).toBe(PawPrint);
    expect(getIcon('__proto__')).toBe(PawPrint);
  });

  it('NOMBRES_ICONO expone los 22 iconos de la lista blanca del backend', () => {
    expect(NOMBRES_ICONO).toHaveLength(22);
    expect(NOMBRES_ICONO).toEqual(expect.arrayContaining(['Stethoscope', 'Video', 'Scissors', 'PawPrint']));
  });
});
