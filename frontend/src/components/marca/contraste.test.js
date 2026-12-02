import { describe, expect, it } from 'vitest';
import { CONTRASTE_MINIMO, contrasteSobre, formatoRatio, ratioContraste } from './contraste';

describe('contraste', () => {
  it('ratioContraste: blanco sobre negro es 21 y un color consigo mismo es 1', () => {
    expect(ratioContraste('255 255 255', '0 0 0')).toBeCloseTo(21, 5);
    expect(ratioContraste('15 118 110', '15 118 110')).toBeCloseTo(1, 5);
  });

  it('contrasteSobre: el verde azulado por defecto cumple con texto blanco', () => {
    const c = contrasteSobre('#0f766e');
    expect(c.texto).toBe('255 255 255');
    expect(c.ratio).toBeGreaterThanOrEqual(CONTRASTE_MINIMO);
    expect(c.cumple).toBe(true);
  });

  it('contrasteSobre: un gris medio no llega a 4,5 con ninguno de los dos textos', () => {
    const c = contrasteSobre('#808080');
    expect(c.cumple).toBe(false);
    expect(c.ratio).toBeLessThan(CONTRASTE_MINIMO);
  });

  it('contrasteSobre: un color inválido devuelve null', () => {
    expect(contrasteSobre('rojo')).toBeNull();
    expect(contrasteSobre('')).toBeNull();
  });

  it('formatoRatio trunca a un decimal con coma', () => {
    expect(formatoRatio(4.46)).toBe('4,4');
    expect(formatoRatio(7)).toBe('7,0');
  });
});
