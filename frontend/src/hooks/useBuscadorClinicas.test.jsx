import { describe, expect, it } from 'vitest';
import { leerConsulta } from './useBuscadorClinicas';

const leer = (qs) => leerConsulta(new URLSearchParams(qs));

describe('leerConsulta', () => {
  it('sin parámetros devuelve una consulta vacía', () => {
    expect(leer('')).toEqual({ q: '', etiquetas: [], solo: false });
  });

  it('recorta el texto a 200 caracteres y quita espacios', () => {
    expect(leer({ q: `  ${'a'.repeat(300)}  ` }).q).toHaveLength(200);
    expect(leer({ q: '  vacunas  ' }).q).toBe('vacunas');
  });

  it('normaliza, deduplica, descarta formatos inválidos y limita a 5 las etiquetas', () => {
    const { etiquetas } = leer({ etiquetas: 'cirugia, CIRUGIA ,<x>,1A,VACUNACION,A,B,C,D' });
    expect(etiquetas).toEqual(['CIRUGIA', 'VACUNACION', 'A', 'B', 'C']);
  });

  it('`solo=1` solo cuenta si hay texto', () => {
    expect(leer('q=hola&solo=1').solo).toBe(true);
    expect(leer('solo=1').solo).toBe(false);
    expect(leer('q=hola&solo=0').solo).toBe(false);
  });
});
