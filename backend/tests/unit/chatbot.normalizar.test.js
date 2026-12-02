'use strict';

// Normalización del texto del chatbot (src/modules/chatbot/normalizar.js). Módulo puro: sin BD ni HTTP.

const { normalizar, tokenizar, coincideRaiz, STOPWORDS, MAX_TEXTO_CHAT, MAX_TOKENS } = require('../../src/modules/chatbot/normalizar');

describe('constantes', () => {
  it('el texto máximo es de 500 caracteres y se analizan a lo sumo 60 palabras', () => {
    expect(MAX_TEXTO_CHAT).toBe(500);
    expect(MAX_TOKENS).toBe(60);
  });

  it('las stopwords del plan están y «mi»/«mis» NO son stopwords', () => {
    for (const p of ['a', 'al', 'de', 'del', 'el', 'la', 'que', 'como', 'quiero', 'quisiera', 'favor', 'porfa', 'puedo', 'hay']) {
      expect(STOPWORDS.has(p)).toBe(true);
    }
    expect(STOPWORDS.has('mi')).toBe(false);
    expect(STOPWORDS.has('mis')).toBe(false);
  });
});

describe('normalizar', () => {
  it.each([
    ['¿CUÁNTO cuesta?', 'cuanto cuesta'],
    ['Contraseña', 'contrasena'],
    ['  Hola,   ¿qué   tal?  ', 'hola que tal'],
    ['ÀÉÎÕÜ ñandú', 'aeiou nandu'],
    ['cancelar-cita_hoy', 'cancelar cita hoy'],
    ['hola\nmundo\tchau', 'hola mundo chau'],
    ['abc\u0000def', 'abc def'],
    ['\u0000', ''],
    ['   ', ''],
    ['???', ''],
    ['😀🐶', ''],
    ['Café 24h', 'cafe 24h'],
    ['', ''],
  ])('%j -> %j', (entrada, esperado) => {
    expect(normalizar(entrada)).toBe(esperado);
  });

  it.each([undefined, null, 42, true, {}, [], ['hola'], Symbol('x'), () => 'hola', Object.create(null)])(
    'un valor que no es cadena (%p) da texto vacío sin lanzar',
    (valor) => {
      expect(normalizar(valor)).toBe('');
    }
  );

  it('corta a 500 caracteres ANTES de normalizar', () => {
    const largo = 'a'.repeat(10000);
    expect(normalizar(largo)).toBe('a'.repeat(500));
    // El corte se hace sobre el texto original: lo que queda fuera de los 500 primeros no cuenta.
    expect(normalizar(`${'x'.repeat(500)}hola`)).toBe('x'.repeat(500));
  });

  it('es idempotente', () => {
    const una = normalizar('¿Cuánto CUESTA la Vacuna?');
    expect(normalizar(una)).toBe(una);
  });

  it('un texto enorme de caracteres que casi coinciden se procesa rápido (regex lineales)', () => {
    const inicio = Date.now();
    tokenizar(`${'̀'.repeat(20000)}${' '.repeat(20000)}!`);
    tokenizar('a'.repeat(100000) + '!');
    expect(Date.now() - inicio).toBeLessThan(500);
  });
});

describe('tokenizar', () => {
  it('devuelve el texto normalizado y los tokens sin stopwords', () => {
    expect(tokenizar('¿Cómo puedo cambiar mi contraseña, por favor?')).toEqual({
      texto: 'como puedo cambiar mi contrasena por favor',
      tokens: ['cambiar', 'mi', 'contrasena'],
    });
  });

  it('conserva «mi» y «mis»', () => {
    expect(tokenizar('mis mascotas').tokens).toEqual(['mis', 'mascotas']);
  });

  it('texto vacío o solo stopwords: sin tokens', () => {
    expect(tokenizar('')).toEqual({ texto: '', tokens: [] });
    expect(tokenizar('de la el')).toEqual({ texto: 'de la el', tokens: [] });
    expect(tokenizar(null)).toEqual({ texto: '', tokens: [] });
  });

  it('limita a 60 tokens', () => {
    const { tokens } = tokenizar(Array.from({ length: 200 }, (_, i) => `p${i}`).join(' '));
    expect(tokens).toHaveLength(60);
    expect(tokens[0]).toBe('p0');
    expect(tokens[59]).toBe('p59');
  });

  it('10 000 caracteres: se trunca a 500 y no lanza', () => {
    const r = tokenizar('hola '.repeat(2000));
    expect(r.texto.length).toBeLessThanOrEqual(500);
    expect(r.tokens.length).toBeLessThanOrEqual(60);
  });
});

describe('coincideRaiz', () => {
  it('igualdad exacta siempre coincide', () => {
    expect(coincideRaiz('tos', 'tos')).toBe(true);
    expect(coincideRaiz('cancel', 'cancel')).toBe(true);
  });

  it('prefijo solo con raíces de 4 o más letras', () => {
    expect(coincideRaiz('cancelar', 'cancel')).toBe(true);
    expect(coincideRaiz('cancelacion', 'cancel')).toBe(true);
    expect(coincideRaiz('hola', 'hola')).toBe(true);
    expect(coincideRaiz('tostada', 'tos')).toBe(false); // 3 letras: solo exacta
    expect(coincideRaiz('hoy', 'hoy')).toBe(true);
    expect(coincideRaiz('hoyo', 'hoy')).toBe(false);
  });

  it('no coincide si el token es más corto que la raíz o difiere', () => {
    expect(coincideRaiz('can', 'cancel')).toBe(false);
    expect(coincideRaiz('cancion', 'cancel')).toBe(false);
  });
});
