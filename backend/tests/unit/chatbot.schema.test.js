'use strict';

// Esquemas Zod del chatbot (src/modules/chatbot/chatbot.schema.js): strict, límites, trims y slug.

const chatbotSchema = require('../../src/modules/chatbot/chatbot.schema');
const { slugParamsSchema } = require('../../src/modules/clinicas/clinica.schema');

const { slugSchema, mensajeChatbotSchema, bienvenidaQuerySchema, mensajeSocketSchema } = chatbotSchema;

const mensaje = (extra = {}) => ({ texto: 'hola', ...extra });
const socket = (extra = {}) => ({ id: 'msg-1', texto: 'hola', ...extra });
// Campos con error (sin repetir: un valor puede incumplir varias reglas a la vez, p. ej. '' en min y regex).
const campos = (resultado) => [...new Set(resultado.error.issues.map((i) => i.path.join('.')))];

describe('exports', () => {
  it('exporta exactamente los cuatro esquemas', () => {
    expect(Object.keys(chatbotSchema).sort()).toEqual(
      ['bienvenidaQuerySchema', 'mensajeChatbotSchema', 'mensajeSocketSchema', 'slugSchema']
    );
  });

  it('los esquemas de objeto conservan `shape` (sin refine a nivel de objeto)', () => {
    expect(Object.keys(mensajeChatbotSchema.shape).sort()).toEqual(['clinicaSlug', 'texto']);
    expect(Object.keys(bienvenidaQuerySchema.shape)).toEqual(['clinicaSlug']);
    expect(Object.keys(mensajeSocketSchema.shape).sort()).toEqual(['clinicaSlug', 'id', 'texto']);
  });
});

describe('slugSchema', () => {
  it.each(['abc', 'clinica-norte', 'patitas-felices', 'vet24', 'a1b-2c3', 'x'.repeat(80)])('acepta %s', (slug) => {
    expect(slugSchema.parse(slug)).toBe(slug);
  });

  it('recorta y pasa a minúsculas antes de validar (igual que slugParamsSchema)', () => {
    expect(slugSchema.parse('  Clinica-NORTE  ')).toBe('clinica-norte');
    expect(slugSchema.parse('  Clinica-NORTE  ')).toBe(slugParamsSchema.parse({ slug: '  Clinica-NORTE  ' }).slug);
  });

  it.each([
    ['vacío', ''],
    ['solo espacios', '   '],
    ['demasiado corto', 'ab'],
    ['demasiado largo', 'x'.repeat(81)],
    ['con espacios dentro', 'clinica norte'],
    ['guion al inicio', '-clinica'],
    ['guion al final', 'clinica-'],
    ['guiones seguidos', 'clinica--norte'],
    ['guion bajo', 'clinica_norte'],
    ['con tilde', 'clínica'],
    ['con barra', 'clinica/norte'],
    ['con punto', 'clinica.norte'],
    ['con salto de línea', 'clinica\nnorte'],
    ['script', '<script>alert(1)</script>'],
    ['número', 123],
    ['null', null],
    ['arreglo', ['clinica-norte']],
  ])('rechaza %s', (_nombre, valor) => {
    expect(slugSchema.safeParse(valor).success).toBe(false);
  });
});

describe('mensajeChatbotSchema', () => {
  it('acepta un texto solo y un texto con slug', () => {
    expect(mensajeChatbotSchema.parse(mensaje())).toEqual({ texto: 'hola' });
    expect(mensajeChatbotSchema.parse(mensaje({ clinicaSlug: 'clinica-norte' }))).toEqual({ texto: 'hola', clinicaSlug: 'clinica-norte' });
  });

  it('recorta el texto y normaliza el slug', () => {
    expect(mensajeChatbotSchema.parse({ texto: '   ¿Qué servicios ofrecen?  \n', clinicaSlug: ' Clinica-Norte ' })).toEqual({
      texto: '¿Qué servicios ofrecen?',
      clinicaSlug: 'clinica-norte',
    });
  });

  it('el límite de 500 caracteres se mide DESPUÉS de recortar: 500 pasa y 501 no', () => {
    expect(mensajeChatbotSchema.safeParse({ texto: 'a'.repeat(500) }).success).toBe(true);
    expect(mensajeChatbotSchema.safeParse({ texto: `  ${'a'.repeat(500)}  ` }).success).toBe(true);
    const largo = mensajeChatbotSchema.safeParse({ texto: 'a'.repeat(501) });
    expect(largo.success).toBe(false);
    expect(campos(largo)).toEqual(['texto']);
  });

  it.each([
    ['vacío', ''],
    ['solo espacios', '   \n\t '],
  ])('rechaza el texto %s', (_n, texto) => {
    const r = mensajeChatbotSchema.safeParse({ texto });
    expect(r.success).toBe(false);
    expect(campos(r)).toEqual(['texto']);
  });

  it('el texto es obligatorio y debe ser una cadena', () => {
    expect(campos(mensajeChatbotSchema.safeParse({}))).toEqual(['texto']);
    for (const texto of [123, null, ['hola'], { a: 1 }, true]) {
      expect(mensajeChatbotSchema.safeParse({ texto }).success).toBe(false);
    }
  });

  it('es strict: un campo extra (p. ej. clinicaId o rol) se rechaza', () => {
    for (const extra of [{ clinicaId: 'x' }, { rol: 'SUPER_ADMIN' }, { id: 'msg-1' }, { usuarioId: 'u' }]) {
      const r = mensajeChatbotSchema.safeParse(mensaje(extra));
      expect(r.success).toBe(false);
      expect(r.error.issues[0].code).toBe('unrecognized_keys');
    }
  });

  it('rechaza un slug inválido', () => {
    const r = mensajeChatbotSchema.safeParse(mensaje({ clinicaSlug: 'Clínica Norte' }));
    expect(r.success).toBe(false);
    expect(campos(r)).toEqual(['clinicaSlug']);
  });

  it('rechaza un cuerpo que no es un objeto', () => {
    for (const valor of [undefined, null, 'hola', 5, ['hola']]) {
      expect(mensajeChatbotSchema.safeParse(valor).success).toBe(false);
    }
  });
});

describe('bienvenidaQuerySchema', () => {
  it('acepta la query vacía y con slug (normalizado)', () => {
    expect(bienvenidaQuerySchema.parse({})).toEqual({});
    expect(bienvenidaQuerySchema.parse({ clinicaSlug: ' Clinica-Norte ' })).toEqual({ clinicaSlug: 'clinica-norte' });
  });

  it('rechaza un slug inválido o vacío', () => {
    for (const clinicaSlug of ['', 'no valido', 'ab', 'x'.repeat(81)]) {
      const r = bienvenidaQuerySchema.safeParse({ clinicaSlug });
      expect(r.success).toBe(false);
      expect(campos(r)).toEqual(['clinicaSlug']);
    }
  });

  it('es strict: otros parámetros de query se rechazan', () => {
    const r = bienvenidaQuerySchema.safeParse({ clinicaSlug: 'clinica-norte', texto: 'hola' });
    expect(r.success).toBe(false);
    expect(r.error.issues[0].code).toBe('unrecognized_keys');
  });
});

describe('mensajeSocketSchema', () => {
  it('acepta id + texto (+ slug) y aplica los mismos trims', () => {
    expect(mensajeSocketSchema.parse(socket())).toEqual({ id: 'msg-1', texto: 'hola' });
    expect(mensajeSocketSchema.parse(socket({ texto: '  hola  ', clinicaSlug: ' Clinica-Sur ' }))).toEqual({
      id: 'msg-1',
      texto: 'hola',
      clinicaSlug: 'clinica-sur',
    });
  });

  it.each([
    'a',
    'abc_DEF-123',
    '3f2b8c1e-9a4d-4c7b-8e21-5d6f7a8b9c0d', // uuid
    'x'.repeat(64),
  ])('acepta el id %s', (id) => {
    expect(mensajeSocketSchema.safeParse(socket({ id })).success).toBe(true);
  });

  it.each([
    ['vacío', ''],
    ['65 caracteres', 'x'.repeat(65)],
    ['con espacio', 'msg 1'],
    ['con punto', 'msg.1'],
    ['con barra', 'msg/1'],
    ['con tilde', 'mensaje-ñ'],
    ['con salto de línea', 'msg\n1'],
    ['con espacios alrededor (el id NO se recorta)', ' msg-1 '],
    ['número', 123],
    ['null', null],
  ])('rechaza el id %s', (_n, id) => {
    const r = mensajeSocketSchema.safeParse(socket({ id }));
    expect(r.success).toBe(false);
    expect(campos(r)).toEqual(['id']);
  });

  it('el id es obligatorio', () => {
    const r = mensajeSocketSchema.safeParse({ texto: 'hola' });
    expect(r.success).toBe(false);
    expect(campos(r)).toEqual(['id']);
  });

  it('conserva los límites del texto (501 caracteres, vacío) y es strict', () => {
    expect(mensajeSocketSchema.safeParse(socket({ texto: 'a'.repeat(501) })).success).toBe(false);
    expect(mensajeSocketSchema.safeParse(socket({ texto: '   ' })).success).toBe(false);
    const extra = mensajeSocketSchema.safeParse(socket({ clinicaId: 'x' }));
    expect(extra.success).toBe(false);
    expect(extra.error.issues[0].code).toBe('unrecognized_keys');
  });

  it('acumula los errores de varios campos', () => {
    const r = mensajeSocketSchema.safeParse({ id: '', texto: '', clinicaSlug: 'no valido' });
    expect(r.success).toBe(false);
    expect(campos(r).sort()).toEqual(['clinicaSlug', 'id', 'texto']);
  });
});
