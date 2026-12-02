import { describe, expect, it } from 'vitest';
import {
  AVISO_CONSEJOS,
  CATEGORIAS_RECOMENDACION,
  CONTENIDO_MAX,
  ESPECIES,
  TITULO_MAX,
  cambiosDeRecomendacion,
  contieneHtml,
  infoCategoria,
  validarRecomendacion,
} from './recomendaciones';

const VALIDA = { especie: 'PERRO', categoria: 'CUIDADO', titulo: 'Paseos diarios', contenido: 'Dos paseos al día para gastar energía.' };

describe('constantes', () => {
  it('las categorías y las especies coinciden con las del backend', () => {
    expect(CATEGORIAS_RECOMENDACION.map((c) => c.valor)).toEqual(['LIMPIEZA', 'CUIDADO', 'ALIMENTACION', 'COMPORTAMIENTO']);
    expect(ESPECIES.map((e) => e.valor)).toEqual(['PERRO', 'GATO', 'CONEJO', 'AVE', 'OTRO']);
  });

  it('infoCategoria devuelve etiqueta e icono; una desconocida conserva su valor', () => {
    expect(infoCategoria('ALIMENTACION')).toMatchObject({ valor: 'ALIMENTACION', etiqueta: 'Alimentación' });
    expect(typeof infoCategoria('LIMPIEZA').icono).toBe('object');
    expect(infoCategoria('RARA').etiqueta).toBe('RARA');
    expect(infoCategoria(undefined).etiqueta).toBe('');
  });

  it('el aviso fijo dice que no reemplaza una consulta veterinaria', () => {
    expect(AVISO_CONSEJOS).toMatch(/no reemplaza una consulta veterinaria/);
  });
});

describe('contieneHtml (mismo criterio que el backend)', () => {
  it.each(['<b>x</b>', 'a <script>alert(1)</script>', '</p>', '<img src=x onerror=alert(1)>', '<!-- x -->'])('detecta %j', (t) => {
    expect(contieneHtml(t)).toBe(true);
  });
  it.each(['texto normal', 'peso < 5 kg y > 2 kg', '3 < 4', '', null, undefined])('no marca %j', (t) => {
    expect(contieneHtml(t)).toBe(false);
  });
});

describe('validarRecomendacion', () => {
  it('lo válido no tiene errores', () => {
    expect(validarRecomendacion(VALIDA)).toEqual({});
  });

  it('exige especie y categoría del catálogo', () => {
    expect(validarRecomendacion({ ...VALIDA, especie: '' })).toHaveProperty('especie');
    expect(validarRecomendacion({ ...VALIDA, especie: 'DRAGON' })).toHaveProperty('especie');
    expect(validarRecomendacion({ ...VALIDA, categoria: 'JUEGO' })).toHaveProperty('categoria');
  });

  it('título: de 3 a 100 caracteres tras recortar', () => {
    expect(validarRecomendacion({ ...VALIDA, titulo: '  ab  ' }).titulo).toMatch(/al menos 3/);
    expect(validarRecomendacion({ ...VALIDA, titulo: '   ' }).titulo).toMatch(/al menos 3/);
    expect(validarRecomendacion({ ...VALIDA, titulo: 'a'.repeat(TITULO_MAX + 1) }).titulo).toMatch(/superar 100/);
    expect(validarRecomendacion({ ...VALIDA, titulo: 'a'.repeat(TITULO_MAX) })).toEqual({});
  });

  it('texto: de 10 a 2000 caracteres', () => {
    expect(validarRecomendacion({ ...VALIDA, contenido: 'corto' }).contenido).toMatch(/al menos 10/);
    expect(validarRecomendacion({ ...VALIDA, contenido: 'a'.repeat(CONTENIDO_MAX + 1) }).contenido).toMatch(/superar 2000/);
    expect(validarRecomendacion({ ...VALIDA, contenido: 'a'.repeat(CONTENIDO_MAX) })).toEqual({});
  });

  it('rechaza etiquetas HTML en el título y en el texto', () => {
    expect(validarRecomendacion({ ...VALIDA, titulo: '<b>Hola</b> mundo' }).titulo).toMatch(/HTML/);
    expect(validarRecomendacion({ ...VALIDA, contenido: 'Mira <script>alert(1)</script> esto' }).contenido).toMatch(/HTML/);
  });

  it('junta varios errores a la vez', () => {
    expect(Object.keys(validarRecomendacion({ especie: '', categoria: '', titulo: '', contenido: '' })).sort()).toEqual(['categoria', 'contenido', 'especie', 'titulo']);
  });
});

describe('cambiosDeRecomendacion', () => {
  const guardada = { ...VALIDA, activa: true };

  it('sin cambios devuelve {}', () => {
    expect(cambiosDeRecomendacion({ ...guardada }, guardada)).toEqual({});
  });

  it('ignora los espacios sobrantes al comparar el texto', () => {
    expect(cambiosDeRecomendacion({ ...guardada, titulo: '  Paseos diarios  ' }, guardada)).toEqual({});
  });

  it('devuelve solo lo que cambió, con el texto recortado', () => {
    expect(cambiosDeRecomendacion({ ...guardada, titulo: ' Otro ', activa: false, especie: 'GATO' }, guardada)).toEqual({
      titulo: 'Otro',
      activa: false,
      especie: 'GATO',
    });
  });
});
