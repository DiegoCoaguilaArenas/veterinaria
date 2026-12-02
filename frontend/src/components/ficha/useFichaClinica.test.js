import { describe, expect, it } from 'vitest';
import { agruparPorEtiqueta, iniciales, nombreLegible } from './useFichaClinica';

describe('nombreLegible', () => {
  it('convierte la clave en un texto legible', () => {
    expect(nombreLegible('CONSULTA_GENERAL')).toBe('Consulta general');
    expect(nombreLegible('CIRUGIA')).toBe('Cirugia');
    expect(nombreLegible(null)).toBe('');
  });
});

describe('iniciales', () => {
  it('toma hasta dos iniciales en mayúsculas y usa «?» si no hay nombre', () => {
    expect(iniciales('patitas felices del sur')).toBe('PF');
    expect(iniciales('Wasi')).toBe('W');
    expect(iniciales('')).toBe('?');
    expect(iniciales(undefined)).toBe('?');
  });
});

describe('agruparPorEtiqueta', () => {
  const nombre = (clave) => `N:${clave}`;
  const s = (id, etiqueta) => ({ id, etiqueta });

  it('respeta el orden del catálogo y deja los servicios sin etiqueta al final', () => {
    const grupos = agruparPorEtiqueta(
      [s(1, null), s(2, 'CIRUGIA'), s(3, 'VACUNACION'), s(4, 'CIRUGIA')],
      nombre,
      ['VACUNACION', 'CIRUGIA'],
    );
    expect(grupos.map((g) => g.clave)).toEqual(['VACUNACION', 'CIRUGIA', null]);
    expect(grupos[1].servicios.map((x) => x.id)).toEqual([2, 4]);
    expect(grupos[0].nombre).toBe('N:VACUNACION');
    expect(grupos[2].nombre).toBeNull();
  });

  it('las etiquetas que no están en el catálogo van después de las conocidas', () => {
    const grupos = agruparPorEtiqueta([s(1, 'RARA'), s(2, 'CIRUGIA')], nombre, ['CIRUGIA']);
    expect(grupos.map((g) => g.clave)).toEqual(['CIRUGIA', 'RARA']);
  });

  it('sin servicios no hay grupos, y sin etiquetas hay un único grupo sin clave', () => {
    expect(agruparPorEtiqueta([], nombre)).toEqual([]);
    expect(agruparPorEtiqueta([s(1, null)], nombre)).toEqual([{ clave: null, nombre: null, servicios: [s(1, null)] }]);
  });
});
