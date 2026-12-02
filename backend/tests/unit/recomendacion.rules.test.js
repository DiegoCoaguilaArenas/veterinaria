'use strict';

// Reglas puras de las recomendaciones (src/modules/recomendaciones/recomendacion.rules.js) y su esquema Zod.

const rules = require('../../src/modules/recomendaciones/recomendacion.rules');
const {
  MENSAJE_HTML,
  crearRecomendacionSchema,
  actualizarRecomendacionSchema,
  listarRecomendacionesQuerySchema,
  listarRecomendacionesPublicasQuerySchema,
} = require('../../src/modules/recomendaciones/recomendacion.schema');

const admin = { id: 'u-admin', rol: 'ADMIN_CLINICA' };
const vet1 = { id: 'u-vet1', rol: 'VETERINARIO' };
const vet2 = { id: 'u-vet2', rol: 'VETERINARIO' };
const cliente = { id: 'u-cli', rol: 'CLIENTE' };

const FILA = {
  id: 'r1',
  clinicaId: 'c1',
  autorId: 'u-vet1',
  especie: 'PERRO',
  categoria: 'ALIMENTACION',
  titulo: 'Porciones',
  contenido: 'Reparte la comida diaria en dos tomas.',
  activa: true,
  autor: { id: 'u-vet1', nombre: 'Dra. Ríos' },
  createdAt: new Date('2026-11-28T10:00:00Z'),
  updatedAt: new Date('2026-11-28T11:00:00Z'),
};

describe('contieneHtml', () => {
  it.each(['<b>hola</b>', 'texto <script>alert(1)</script>', '</p>', '<img src=x onerror=alert(1)>', '<!-- x -->', 'a <a href="x">b</a>'])(
    'detecta etiquetas en %j',
    (texto) => expect(rules.contieneHtml(texto)).toBe(true)
  );

  it.each(['Texto normal con tildes: áéíóú ñ', 'peso < 5 kg y > 2 kg', '3 < 4', 'a<3 b', '', null, undefined])(
    'no marca %j',
    (texto) => expect(rules.contieneHtml(texto)).toBe(false)
  );
});

describe('puedeModificar', () => {
  it('el administrador modifica cualquiera de su clínica', () => {
    expect(rules.puedeModificar(admin, FILA)).toBe(true);
  });

  it('el veterinario solo la que escribió él', () => {
    expect(rules.puedeModificar(vet1, FILA)).toBe(true);
    expect(rules.puedeModificar(vet2, FILA)).toBe(false);
  });

  it('cualquier otro rol no modifica', () => {
    expect(rules.puedeModificar(cliente, FILA)).toBe(false);
    expect(rules.puedeModificar({ id: 'x', rol: 'SUPER_ADMIN' }, FILA)).toBe(false);
  });
});

describe('serializarRecomendacion (personal)', () => {
  it('trae nombres legibles, autor, esMia y puedeModificar', () => {
    expect(rules.serializarRecomendacion(FILA, vet1)).toEqual({
      id: 'r1',
      especie: 'PERRO',
      especieNombre: 'Perro',
      categoria: 'ALIMENTACION',
      categoriaNombre: 'Alimentación',
      titulo: 'Porciones',
      contenido: 'Reparte la comida diaria en dos tomas.',
      activa: true,
      autor: { id: 'u-vet1', nombre: 'Dra. Ríos' },
      esMia: true,
      puedeModificar: true,
      createdAt: FILA.createdAt,
      updatedAt: FILA.updatedAt,
    });
  });

  it('para un compañero no es suya ni puede modificarla; el administrador sí puede aunque no sea suya', () => {
    expect(rules.serializarRecomendacion(FILA, vet2)).toMatchObject({ esMia: false, puedeModificar: false });
    expect(rules.serializarRecomendacion(FILA, admin)).toMatchObject({ esMia: false, puedeModificar: true });
  });

  it('sin autor cargado devuelve autor null, y una especie desconocida conserva su clave', () => {
    const s = rules.serializarRecomendacion({ ...FILA, autor: undefined, especie: 'LORO' }, vet1);
    expect(s.autor).toBeNull();
    expect(s.especieNombre).toBe('LORO');
  });

  it('no filtra campos internos (clinicaId, autorId)', () => {
    const s = rules.serializarRecomendacion(FILA, vet1);
    expect(s).not.toHaveProperty('clinicaId');
    expect(s).not.toHaveProperty('autorId');
  });
});

describe('serializarRecomendacionPublica', () => {
  it('solo lo necesario para mostrarla: sin autor, estado, clínica ni fecha de creación', () => {
    const s = rules.serializarRecomendacionPublica(FILA);
    expect(Object.keys(s).sort()).toEqual(
      ['categoria', 'categoriaNombre', 'contenido', 'especie', 'especieNombre', 'id', 'titulo', 'updatedAt'].sort()
    );
    expect(JSON.stringify(s)).not.toMatch(/u-vet1|Ríos|c1/);
  });
});

describe('esquema Zod', () => {
  const valido = { especie: 'GATO', categoria: 'LIMPIEZA', titulo: 'Arenero', contenido: 'Limpia el arenero cada día.' };

  it('crear: acepta lo válido, recorta espacios y activa es true por defecto', () => {
    const r = crearRecomendacionSchema.parse({ ...valido, titulo: '  Arenero  ' });
    expect(r).toEqual({ ...valido, activa: true });
  });

  it.each([
    ['especie desconocida', { especie: 'DRAGON' }],
    ['categoría desconocida', { categoria: 'JUEGO' }],
    ['título corto', { titulo: 'ab' }],
    ['título largo', { titulo: 'a'.repeat(101) }],
    ['contenido corto', { contenido: 'corto' }],
    ['contenido largo', { contenido: 'a'.repeat(2001) }],
    ['título solo con espacios', { titulo: '     ' }],
    ['campo extra clinicaId', { clinicaId: '8f2d1e4a-1b2c-4d3e-8f4a-5b6c7d8e9f01' }],
    ['campo extra autorId', { autorId: '8f2d1e4a-1b2c-4d3e-8f4a-5b6c7d8e9f01' }],
  ])('crear rechaza %s', (_n, extra) => {
    expect(crearRecomendacionSchema.safeParse({ ...valido, ...extra }).success).toBe(false);
  });

  it('crear rechaza etiquetas HTML en el título y en el contenido, con su mensaje', () => {
    for (const campo of ['titulo', 'contenido']) {
      const r = crearRecomendacionSchema.safeParse({ ...valido, [campo]: 'Texto <script>alert(1)</script> largo' });
      expect(r.success).toBe(false);
      expect(r.error.issues[0]).toMatchObject({ path: [campo], message: MENSAJE_HTML });
    }
  });

  it('actualizar: parcial, pero exige al menos un campo y respeta las mismas reglas', () => {
    expect(actualizarRecomendacionSchema.parse({ activa: false })).toEqual({ activa: false });
    expect(actualizarRecomendacionSchema.safeParse({}).success).toBe(false);
    expect(actualizarRecomendacionSchema.safeParse({ titulo: '<b>x</b> título' }).success).toBe(false);
    expect(actualizarRecomendacionSchema.safeParse({ especie: 'AVE', clinicaId: 'x' }).success).toBe(false);
  });

  it('listar: filtros, booleanos como texto y paginación por defecto', () => {
    expect(listarRecomendacionesQuerySchema.parse({})).toEqual({ pagina: 1, limite: 12 });
    expect(listarRecomendacionesQuerySchema.parse({ activa: 'false', mias: 'true', especie: 'PERRO', limite: '50' })).toEqual({
      activa: false,
      mias: true,
      especie: 'PERRO',
      pagina: 1,
      limite: 50,
    });
    expect(listarRecomendacionesQuerySchema.safeParse({ limite: '51' }).success).toBe(false);
    expect(listarRecomendacionesQuerySchema.safeParse({ activa: 'quizá' }).success).toBe(false);
    expect(listarRecomendacionesQuerySchema.safeParse({ otro: '1' }).success).toBe(false);
  });

  it('listado público: solo especie, categoría y paginación', () => {
    expect(listarRecomendacionesPublicasQuerySchema.parse({ categoria: 'CUIDADO' })).toEqual({ categoria: 'CUIDADO', pagina: 1, limite: 12 });
    expect(listarRecomendacionesPublicasQuerySchema.safeParse({ activa: 'false' }).success).toBe(false);
  });
});
