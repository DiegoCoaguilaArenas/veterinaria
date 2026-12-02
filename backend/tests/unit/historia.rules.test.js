'use strict';

// Reglas de negocio PURAS de la historia clínica (src/modules/historias/historia.rules.js). Sin BD ni
// HTTP. Las funciones reciben `ahora` por parámetro; solo el bloque final ("ahora" por defecto)
// congela Date para ejercitar el parámetro por defecto.

const rules = require('../../src/modules/historias/historia.rules');
const { AHORA, congelarReloj, restaurarReloj } = require('../helpers/reloj');

const MS_HORA = 60 * 60 * 1000;
const VENTANA_MS = 72 * MS_HORA;

const decision = (x) => [x.permitido, x.status, x.code];
// it.each con objetos: permite títulos "$nombre -> $esperado" sin que los argumentos se mezclen.
const filas = (claves, datos) => datos.map((fila) => Object.fromEntries(claves.map((c, i) => [c, fila[i]])));

const ESTADOS = ['PENDIENTE', 'CONFIRMADA', 'EN_CURSO', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO'];

// Usuarios de prueba
const vet = { id: 'vet-1', rol: 'VETERINARIO' };
const otroVet = { id: 'vet-2', rol: 'VETERINARIO' };
const admin = { id: 'adm-1', rol: 'ADMIN_CLINICA' };
const cliente = { id: 'cli-1', rol: 'CLIENTE' };
const superAdmin = { id: 'sup-1', rol: 'SUPER_ADMIN' };

// Cita base asignada a vet-1, EN_CURSO
const cita = (o = {}) => ({ id: 'cita-1', estado: 'EN_CURSO', veterinarioId: 'vet-1', ...o });

// Historia registrada a las 10:00 UTC del 2030-01-14
const CREADA = new Date('2030-01-14T10:00:00.000Z');
const historia = (o = {}) => ({
  id: 'his-1',
  citaId: 'cita-1',
  diagnostico: 'Otitis externa',
  receta: 'Gotas óticas cada 12 h',
  observaciones: 'Control en una semana',
  createdAt: CREADA,
  updatedAt: new Date('2030-01-14T10:30:00.000Z'),
  ...o,
});
const limite = (delta) => new Date(CREADA.getTime() + VENTANA_MS + delta);

describe('constantes de negocio', () => {
  it('ventana de edición de 72 h y tope de 5000 caracteres', () => {
    expect(rules.VENTANA_EDICION_HORAS).toBe(72);
    expect(rules.MAX_TEXTO_HISTORIA).toBe(5000);
  });

  it('solo las citas EN_CURSO y COMPLETADA admiten historia, y la lista está congelada', () => {
    expect(rules.ESTADOS_CON_HISTORIA).toEqual(['EN_CURSO', 'COMPLETADA']);
    expect(Object.isFrozen(rules.ESTADOS_CON_HISTORIA)).toBe(true);
  });
});

describe('editableHasta', () => {
  it('es createdAt + 72 h en ISO 8601', () => {
    expect(rules.editableHasta(historia())).toBe('2030-01-17T10:00:00.000Z');
  });

  it('acepta createdAt como cadena ISO y no muta la historia', () => {
    const h = historia({ createdAt: '2030-01-14T23:30:00.000Z' });
    expect(rules.editableHasta(h)).toBe('2030-01-17T23:30:00.000Z');
    expect(h.createdAt).toBe('2030-01-14T23:30:00.000Z');
  });
});

describe('puedeRegistrarHistoria (orden: rol -> asignado -> estado)', () => {
  it.each(filas(['estado'], [['EN_CURSO'], ['COMPLETADA']]))(
    'el veterinario asignado puede registrar con la cita $estado',
    ({ estado }) => {
      expect(decision(rules.puedeRegistrarHistoria({ cita: cita({ estado }), user: vet }))).toEqual([true, undefined, undefined]);
    }
  );

  it.each(filas(['estado'], [['PENDIENTE'], ['CONFIRMADA'], ['CANCELADA'], ['NO_ASISTIO']]))(
    'con la cita $estado -> 422 HISTORIA_NO_PERMITIDA',
    ({ estado }) => {
      const d = rules.puedeRegistrarHistoria({ cita: cita({ estado }), user: vet });
      expect(decision(d)).toEqual([false, 422, 'HISTORIA_NO_PERMITIDA']);
      expect(d.mensaje).toContain('EN_CURSO o COMPLETADA');
    }
  );

  it.each(filas(['nombre', 'user'], [['ADMIN_CLINICA', admin], ['CLIENTE', cliente], ['SUPER_ADMIN', superAdmin]]))(
    '$nombre -> 403 ROL_NO_PERMITIDO',
    ({ user }) => {
      expect(decision(rules.puedeRegistrarHistoria({ cita: cita(), user }))).toEqual([false, 403, 'ROL_NO_PERMITIDO']);
    }
  );

  it('otro veterinario -> 403 NO_ES_VETERINARIO_ASIGNADO', () => {
    expect(decision(rules.puedeRegistrarHistoria({ cita: cita(), user: otroVet }))).toEqual([
      false,
      403,
      'NO_ES_VETERINARIO_ASIGNADO',
    ]);
  });

  it('el rol se comprueba antes que el veterinario asignado y este antes que el estado', () => {
    // admin sobre cita de otro vet y PENDIENTE: gana ROL_NO_PERMITIDO
    expect(rules.puedeRegistrarHistoria({ cita: cita({ estado: 'PENDIENTE' }), user: admin }).code).toBe('ROL_NO_PERMITIDO');
    // otro vet con la cita PENDIENTE: gana NO_ES_VETERINARIO_ASIGNADO
    expect(rules.puedeRegistrarHistoria({ cita: cita({ estado: 'PENDIENTE' }), user: otroVet }).code).toBe(
      'NO_ES_VETERINARIO_ASIGNADO'
    );
  });

  it.each(ESTADOS)('con la cita %s solo EN_CURSO y COMPLETADA permiten (los 6 estados)', (estado) => {
    const d = rules.puedeRegistrarHistoria({ cita: cita({ estado }), user: vet });
    expect(d.permitido).toBe(rules.ESTADOS_CON_HISTORIA.includes(estado));
  });
});

describe('puedeEditarHistoria', () => {
  const editar = (o = {}) => rules.puedeEditarHistoria({ cita: cita(), historia: historia(), user: vet, ahora: limite(-1), ...o });

  it('dentro del plazo: permitido', () => {
    expect(editar().permitido).toBe(true);
  });

  it('en la cita COMPLETADA también se puede editar dentro del plazo', () => {
    expect(editar({ cita: cita({ estado: 'COMPLETADA' }) }).permitido).toBe(true);
  });

  it('72 h - 1 ms desde createdAt: aún permite', () => {
    expect(editar({ ahora: limite(-1) }).permitido).toBe(true);
  });

  it('exactamente 72 h: 422 HISTORIA_NO_EDITABLE', () => {
    const d = editar({ ahora: limite(0) });
    expect(decision(d)).toEqual([false, 422, 'HISTORIA_NO_EDITABLE']);
    expect(d.mensaje).toContain('72 horas');
  });

  it('72 h + 1 ms y mucho después: 422 HISTORIA_NO_EDITABLE', () => {
    expect(editar({ ahora: limite(1) }).code).toBe('HISTORIA_NO_EDITABLE');
    expect(editar({ ahora: new Date(CREADA.getTime() + 30 * 24 * MS_HORA) }).code).toBe('HISTORIA_NO_EDITABLE');
  });

  it('el plazo cuenta desde historia.createdAt, no desde updatedAt ni desde la cita', () => {
    // updatedAt reciente no prolonga el plazo
    const h = historia({ updatedAt: limite(-1) });
    expect(editar({ historia: h, ahora: limite(0) }).code).toBe('HISTORIA_NO_EDITABLE');
  });

  it('acepta createdAt como cadena ISO', () => {
    const h = historia({ createdAt: CREADA.toISOString() });
    expect(editar({ historia: h, ahora: limite(-1) }).permitido).toBe(true);
    expect(editar({ historia: h, ahora: limite(0) }).permitido).toBe(false);
  });

  it('sin historia (null o undefined): 404 HISTORIA_NO_ENCONTRADA', () => {
    expect(decision(editar({ historia: null }))).toEqual([false, 404, 'HISTORIA_NO_ENCONTRADA']);
    expect(decision(editar({ historia: undefined }))).toEqual([false, 404, 'HISTORIA_NO_ENCONTRADA']);
  });

  it('las comprobaciones de registrar van primero: rol, asignado y estado ganan al 404 y al plazo', () => {
    expect(editar({ user: admin, historia: null }).code).toBe('ROL_NO_PERMITIDO');
    expect(editar({ user: otroVet, historia: null }).code).toBe('NO_ES_VETERINARIO_ASIGNADO');
    expect(editar({ cita: cita({ estado: 'PENDIENTE' }), historia: null }).code).toBe('HISTORIA_NO_PERMITIDA');
    expect(editar({ user: otroVet, ahora: limite(10) }).code).toBe('NO_ES_VETERINARIO_ASIGNADO');
    expect(editar({ cita: cita({ estado: 'CANCELADA' }), ahora: limite(10) }).code).toBe('HISTORIA_NO_PERMITIDA');
  });

  it('el 404 va antes que el plazo (sin historia no hay fecha que comprobar)', () => {
    expect(editar({ historia: null, ahora: limite(10) }).code).toBe('HISTORIA_NO_ENCONTRADA');
  });
});

describe('puedeVerHistoria', () => {
  it.each(ESTADOS)('ADMIN_CLINICA y VETERINARIO la ven con la cita %s', (estado) => {
    expect(rules.puedeVerHistoria(admin, cita({ estado }))).toBe(true);
    expect(rules.puedeVerHistoria(vet, cita({ estado }))).toBe(true);
  });

  it('CLIENTE: solo con la cita COMPLETADA', () => {
    expect(rules.puedeVerHistoria(cliente, cita({ estado: 'COMPLETADA' }))).toBe(true);
  });

  it.each(ESTADOS.filter((e) => e !== 'COMPLETADA'))('CLIENTE no la ve con la cita %s (es un borrador)', (estado) => {
    expect(rules.puedeVerHistoria(cliente, cita({ estado }))).toBe(false);
  });

  it('SUPER_ADMIN y un rol desconocido nunca la ven', () => {
    expect(rules.puedeVerHistoria(superAdmin, cita({ estado: 'COMPLETADA' }))).toBe(false);
    expect(rules.puedeVerHistoria({ id: 'x', rol: 'OTRO' }, cita({ estado: 'COMPLETADA' }))).toBe(false);
  });
});

describe('serializeHistoria', () => {
  it('devuelve exactamente los 8 campos, con editableHasta = createdAt + 72 h', () => {
    const fila = { ...historia(), password: 'no', extra: 1 };
    const s = rules.serializeHistoria(fila);

    expect(Object.keys(s).sort()).toEqual(
      ['citaId', 'createdAt', 'diagnostico', 'editableHasta', 'id', 'observaciones', 'receta', 'updatedAt']
    );
    expect(s).toEqual({
      id: 'his-1',
      citaId: 'cita-1',
      diagnostico: 'Otitis externa',
      receta: 'Gotas óticas cada 12 h',
      observaciones: 'Control en una semana',
      createdAt: CREADA,
      updatedAt: new Date('2030-01-14T10:30:00.000Z'),
      editableHasta: '2030-01-17T10:00:00.000Z',
    });
  });

  it('conserva receta y observaciones null', () => {
    const s = rules.serializeHistoria(historia({ receta: null, observaciones: null }));
    expect(s.receta).toBeNull();
    expect(s.observaciones).toBeNull();
  });
});

describe('serializeEntradaHistorial', () => {
  const entrada = () => ({
    ...historia(),
    cita: {
      id: 'cita-1',
      fechaHora: new Date('2030-01-14T09:00:00.000Z'),
      estado: 'COMPLETADA',
      linkReunion: 'https://secreto', // no debe salir
      clinica: { id: 'cli-A', nombre: 'Clínica Norte', slug: 'no-sale' },
      servicio: { id: 'ser-1', nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30 },
      veterinario: { id: 'vet-1', nombre: 'Vet A1', email: 'no@sale.test' },
    },
  });

  it('es la historia más el resumen de su cita (campos exactos)', () => {
    const s = rules.serializeEntradaHistorial(entrada());

    expect(Object.keys(s).sort()).toEqual(
      ['cita', 'citaId', 'createdAt', 'diagnostico', 'editableHasta', 'id', 'observaciones', 'receta', 'updatedAt']
    );
    expect(s).toMatchObject(rules.serializeHistoria(historia()));
    expect(s.cita).toEqual({
      id: 'cita-1',
      fechaHora: new Date('2030-01-14T09:00:00.000Z'),
      estado: 'COMPLETADA',
      clinica: { id: 'cli-A', nombre: 'Clínica Norte' },
      servicio: { id: 'ser-1', nombre: 'Consulta general', nombreIcono: 'Stethoscope' },
      veterinario: { id: 'vet-1', nombre: 'Vet A1' },
    });
  });
});

describe('"ahora" por defecto (reloj congelado)', () => {
  beforeEach(() => congelarReloj());
  afterEach(() => restaurarReloj());

  it('puedeEditarHistoria usa la hora actual cuando no se pasa `ahora`', () => {
    // AHORA = 2030-01-14T12:00Z; historia creada hace 2 h -> dentro del plazo
    const reciente = historia({ createdAt: new Date(AHORA.getTime() - 2 * MS_HORA) });
    expect(rules.puedeEditarHistoria({ cita: cita(), historia: reciente, user: vet }).permitido).toBe(true);

    // creada hace exactamente 72 h -> fuera
    const antigua = historia({ createdAt: new Date(AHORA.getTime() - VENTANA_MS) });
    expect(decision(rules.puedeEditarHistoria({ cita: cita(), historia: antigua, user: vet }))).toEqual([
      false,
      422,
      'HISTORIA_NO_EDITABLE',
    ]);
  });
});
