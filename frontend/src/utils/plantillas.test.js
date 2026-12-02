import { describe, expect, it } from 'vitest';
import { normalizarPlantilla, PLANTILLA_POR_DEFECTO, PLANTILLAS } from './plantillas';

describe('PLANTILLAS', () => {
  it('lista las 3 plantillas del backend con su nombre para la interfaz', () => {
    expect(PLANTILLAS.map((p) => [p.clave, p.nombre])).toEqual([
      ['CLASICA', 'Consultorio'],
      ['EDITORIAL', 'Cercana'],
      ['MOSAICO', 'Panel'],
    ]);
  });

  it('cada plantilla trae una descripción no vacía', () => {
    for (const p of PLANTILLAS) expect(p.descripcion.length).toBeGreaterThan(20);
  });

  it('está congelada (lista y entradas)', () => {
    expect(Object.isFrozen(PLANTILLAS)).toBe(true);
    expect(PLANTILLAS.every((p) => Object.isFrozen(p))).toBe(true);
  });

  it('la plantilla por defecto es CLASICA y existe en la lista', () => {
    expect(PLANTILLA_POR_DEFECTO).toBe('CLASICA');
    expect(PLANTILLAS.some((p) => p.clave === PLANTILLA_POR_DEFECTO)).toBe(true);
  });
});

describe('normalizarPlantilla', () => {
  it.each(['CLASICA', 'EDITORIAL', 'MOSAICO'])('conserva %s', (clave) => {
    expect(normalizarPlantilla(clave)).toBe(clave);
  });

  it.each([[null], [undefined], [''], ['clasica'], ['RARA'], [3], [{}]])('%j -> por defecto', (valor) => {
    expect(normalizarPlantilla(valor)).toBe(PLANTILLA_POR_DEFECTO);
  });
});
