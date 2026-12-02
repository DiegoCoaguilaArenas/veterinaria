import { describe, expect, it } from 'vitest';
import { enmascararValor } from './enmascarar';

describe('enmascararValor', () => {
  it('correo: primera letra y dominio', () => {
    expect(enmascararValor('cliente@vetsaas.test')).toBe('c***@vetsaas.test');
    expect(enmascararValor('  Ana.Perez@mail.com ')).toBe('A***@mail.com');
  });

  it('otros textos largos: puntos y los 3 últimos caracteres', () => {
    expect(enmascararValor('+51 987 654 321')).toBe('••••321');
    expect(enmascararValor(987654321)).toBe('••••321');
  });

  it('textos cortos no revelan nada', () => {
    expect(enmascararValor('1234')).toBe('••••');
    expect(enmascararValor('ab')).toBe('••••');
  });

  it('un @ al inicio o al final no se trata como correo', () => {
    expect(enmascararValor('@usuario')).toBe('••••rio');
    expect(enmascararValor('usuario@')).toBe('••••io@');
  });

  it.each([[null], [undefined], [''], ['   '], [{}], [[]], [true]])('%j -> cadena vacía', (valor) => {
    expect(enmascararValor(valor)).toBe('');
  });
});
