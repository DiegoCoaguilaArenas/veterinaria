'use strict';

// Reglas de negocio PURAS de las citas (src/modules/citas/cita.rules.js). Sin BD ni HTTP.
// Las funciones reciben `ahora` por parámetro, así que no hace falta reloj; solo el bloque final
// ("ahora" por defecto) congela Date para ejercitar los parámetros por defecto.

const rules = require('../../src/modules/citas/cita.rules');
const { AHORA: AHORA_CONGELADO, congelarReloj, restaurarReloj, enMin } = require('../helpers/reloj');

const MS_MIN = 60 * 1000;
const MS_DIA = 24 * 60 * MS_MIN;

const d = (hhmm, dia = '2030-01-15') => new Date(`${dia}T${hhmm}:00.000Z`);
const slot = (ini, fin) => ({ fechaHora: d(ini), fechaFin: d(fin) });
const decision = (x) => [x.permitido, x.status, x.code];
// it.each con objetos: permite títulos "$nombre -> $esperado" sin que los argumentos se mezclen.
const filas = (claves, datos) => datos.map((fila) => Object.fromEntries(claves.map((c, i) => [c, fila[i]])));

// Usuarios de prueba
const vet = { id: 'vet-1', rol: 'VETERINARIO' };
const otroVet = { id: 'vet-2', rol: 'VETERINARIO' };
const admin = { id: 'adm-1', rol: 'ADMIN_CLINICA' };
const cliente = { id: 'cli-1', rol: 'CLIENTE' };
const superAdmin = { id: 'sup-1', rol: 'SUPER_ADMIN' };

// Cita base: 12:00–12:30 del 2030-01-15 asignada a vet-1
const cita = (o = {}) => ({
  estado: 'PENDIENTE',
  modalidad: 'PRESENCIAL',
  veterinarioId: 'vet-1',
  fechaHora: d('12:00'),
  fechaFin: d('12:30'),
  ...o,
});
const ANTES = d('11:00'); // antes de la cita
const DURANTE = d('12:10'); // dentro de la cita

describe('constantes de negocio', () => {
  it('antelación mínima 15 min, máximo 90 días y ventana virtual de 15 min', () => {
    expect(rules.ANTELACION_MINIMA_MIN).toBe(15);
    expect(rules.MAX_DIAS_ADELANTE).toBe(90);
    expect(rules.VENTANA_INICIO_VIRTUAL_MIN).toBe(15);
  });

  it('motivo de rechazo de 5 a 500 caracteres y bandeja de hasta 200 solicitudes', () => {
    expect(rules.MOTIVO_RECHAZO_MIN).toBe(5);
    expect(rules.MOTIVO_RECHAZO_MAX).toBe(500);
    expect(rules.LIMITE_SOLICITUDES).toBe(200);
  });

  it('el mapa de transiciones está congelado (no se puede alterar en caliente)', () => {
    expect(Object.isFrozen(rules.TRANSICIONES)).toBe(true);
    expect(Object.isFrozen(rules.TRANSICIONES.PENDIENTE)).toBe(true);
    expect(Object.isFrozen(rules.TRANSICIONES.PENDIENTE.CONFIRMADA)).toBe(true);
    expect(Object.isFrozen(rules.TRANSICIONES.RECHAZADA)).toBe(true);
  });
});

describe('calcularFin', () => {
  it('10:00 + 30 min = 10:30', () => {
    expect(rules.calcularFin(d('10:00'), 30).toISOString()).toBe(d('10:30').toISOString());
  });

  it('acepta una cadena ISO', () => {
    expect(rules.calcularFin('2030-01-15T10:00:00Z', 90).toISOString()).toBe(d('11:30').toISOString());
  });

  it('cruza la medianoche y no muta la fecha original', () => {
    const inicio = d('23:45');
    expect(rules.calcularFin(inicio, 30).toISOString()).toBe('2030-01-16T00:15:00.000Z');
    expect(inicio.toISOString()).toBe('2030-01-15T23:45:00.000Z');
  });
});

describe('haySolape (intervalos semiabiertos [inicio, fin))', () => {
  it.each(
    filas(['nombre', 'a', 'b', 'esperado'], [
      ['contiguas (termina 10:30, empieza 10:30)', slot('10:00', '10:30'), slot('10:30', '11:00'), false],
      ['contiguas en orden inverso', slot('10:30', '11:00'), slot('10:00', '10:30'), false],
      ['separadas', slot('09:00', '09:30'), slot('10:00', '10:30'), false],
      ['separadas en orden inverso', slot('10:00', '10:30'), slot('09:00', '09:30'), false],
      ['parcial (10:15)', slot('10:00', '10:30'), slot('10:15', '10:45'), true],
      ['parcial en orden inverso (simétrico)', slot('10:15', '10:45'), slot('10:00', '10:30'), true],
      ['contenida (a contiene a b)', slot('10:00', '11:00'), slot('10:15', '10:30'), true],
      ['contenida (b contiene a a)', slot('10:15', '10:30'), slot('10:00', '11:00'), true],
      ['idénticas', slot('10:00', '10:30'), slot('10:00', '10:30'), true],
    ])
  )('$nombre -> choca: $esperado', ({ a, b, esperado }) => {
    expect(rules.haySolape(a, b)).toBe(esperado);
  });

  it('1 ms de solape SÍ choca', () => {
    const a = { fechaHora: d('10:00'), fechaFin: new Date(d('10:30').getTime() + 1) };
    expect(rules.haySolape(a, slot('10:30', '11:00'))).toBe(true);
    expect(rules.haySolape(slot('10:30', '11:00'), a)).toBe(true);
  });

  it('1 ms de separación NO choca', () => {
    const a = { fechaHora: d('10:00'), fechaFin: new Date(d('10:30').getTime() - 1) };
    expect(rules.haySolape(a, slot('10:30', '11:00'))).toBe(false);
  });

  it('acepta fechas como cadenas ISO', () => {
    const a = { fechaHora: '2030-01-15T10:00:00Z', fechaFin: '2030-01-15T10:30:00Z' };
    const b = { fechaHora: '2030-01-15T10:29:00Z', fechaFin: '2030-01-15T11:00:00Z' };
    expect(rules.haySolape(a, b)).toBe(true);
  });
});

describe('bloqueaHorario', () => {
  it.each(['CONFIRMADA', 'EN_CURSO'])('%s ocupa el horario del veterinario', (estado) => {
    expect(rules.bloqueaHorario(estado)).toBe(true);
  });

  it.each(['PENDIENTE', 'CANCELADA', 'COMPLETADA', 'NO_ASISTIO', 'RECHAZADA'])('%s no ocupa el horario', (estado) => {
    expect(rules.bloqueaHorario(estado)).toBe(false);
  });

  it('un estado desconocido no bloquea', () => {
    expect(rules.bloqueaHorario('INVENTADO')).toBe(false);
  });
});

describe('evaluarFechaReserva (> ahora + 15 min y <= ahora + 90 días)', () => {
  const ahora = new Date('2030-01-15T10:00:00Z');
  const en = (ms) => new Date(ahora.getTime() + ms);

  it.each(
    filas(['nombre', 'fecha', 'ok'], [
      ['en 10 minutos', en(10 * MS_MIN), false],
      ['exactamente +15 min (el límite es estricto: debe ser >)', en(15 * MS_MIN), false],
      ['+15 min y 1 ms', en(15 * MS_MIN + 1), true],
      ['+15 min y 1 s', en(15 * MS_MIN + 1000), true],
      ['exactamente ahora', en(0), false],
      ['una fecha pasada', new Date('2029-01-01T00:00:00Z'), false],
      ['+90 días exactos (el tope es inclusivo)', en(90 * MS_DIA), true],
      ['+90 días y 1 ms', en(90 * MS_DIA + 1), false],
      ['+90 días y 1 min', en(90 * MS_DIA + MS_MIN), false],
      ['+89 días', en(89 * MS_DIA), true],
      ['una fecha inválida (basura)', 'basura', false],
      ['Invalid Date', new Date('basura'), false],
    ])
  )('$nombre -> ok: $ok', ({ fecha, ok }) => {
    expect(rules.evaluarFechaReserva(fecha, ahora).ok).toBe(ok);
  });

  it('acepta la fecha como cadena ISO', () => {
    expect(rules.evaluarFechaReserva('2030-01-16T10:00:00Z', ahora).ok).toBe(true);
    expect(rules.evaluarFechaReserva('2030-01-15T10:10:00Z', ahora).ok).toBe(false);
  });

  it('acepta "ahora" como cadena ISO', () => {
    expect(rules.evaluarFechaReserva('2030-01-16T10:00:00Z', '2030-01-15T10:00:00Z').ok).toBe(true);
  });

  it('cada rechazo trae su mensaje; la fecha válida no trae mensaje', () => {
    const invalida = rules.evaluarFechaReserva('basura', ahora);
    const pronto = rules.evaluarFechaReserva(en(10 * MS_MIN), ahora);
    const lejos = rules.evaluarFechaReserva(en(91 * MS_DIA), ahora);
    const valida = rules.evaluarFechaReserva(en(MS_DIA), ahora);

    expect(typeof invalida.mensaje).toBe('string');
    expect(pronto.mensaje).toContain('15');
    expect(lejos.mensaje).toContain('90');
    expect(new Set([invalida.mensaje, pronto.mensaje, lejos.mensaje]).size).toBe(3);
    expect(valida).toEqual({ ok: true });
  });
});

describe('generarLinkReunion / linkParaModalidad', () => {
  const UUID_V4 = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

  it('PRESENCIAL -> null', () => {
    expect(rules.linkParaModalidad('PRESENCIAL', 'https://meet.jit.si')).toBeNull();
  });

  it('una modalidad desconocida tampoco genera enlace', () => {
    expect(rules.linkParaModalidad('HOLOGRAMA', 'https://meet.jit.si')).toBeNull();
    expect(rules.linkParaModalidad(undefined, 'https://meet.jit.si')).toBeNull();
  });

  it('VIRTUAL -> https://meet.jit.si/vetsaas-<uuid>', () => {
    expect(rules.linkParaModalidad('VIRTUAL', 'https://meet.jit.si')).toMatch(
      /^https:\/\/meet\.jit\.si\/vetsaas-[0-9a-f-]{36}$/
    );
    expect(rules.linkParaModalidad('VIRTUAL', 'https://meet.jit.si')).toMatch(
      new RegExp(`^https://meet\\.jit\\.si/vetsaas-${UUID_V4}$`)
    );
  });

  it('VIRTUAL usa la base indicada', () => {
    expect(rules.linkParaModalidad('VIRTUAL', 'https://salas.clinica.pe')).toMatch(
      /^https:\/\/salas\.clinica\.pe\/vetsaas-/
    );
  });

  it.each([
    ['https://meet.example.org/', 'https://meet.example.org/vetsaas-'],
    ['https://meet.example.org///', 'https://meet.example.org/vetsaas-'],
    ['https://meet.example.org/sala/', 'https://meet.example.org/sala/vetsaas-'],
  ])('recorta las "/" finales de la base %s', (base, prefijo) => {
    expect(rules.generarLinkReunion(base).startsWith(prefijo)).toBe(true);
    expect(rules.generarLinkReunion(base)).not.toContain('//vetsaas-');
  });

  it('la base por defecto es Jitsi', () => {
    expect(rules.generarLinkReunion().startsWith('https://meet.jit.si/vetsaas-')).toBe(true);
    expect(rules.generarLinkReunion(undefined)).toMatch(new RegExp(`^https://meet\\.jit\\.si/vetsaas-${UUID_V4}$`));
  });

  it('dos enlaces consecutivos nunca se repiten', () => {
    const enlaces = new Set(Array.from({ length: 20 }, () => rules.generarLinkReunion()));
    expect(enlaces.size).toBe(20);
    expect(rules.generarLinkReunion()).not.toBe(rules.generarLinkReunion());
  });
});

describe('puedeTransicionar', () => {
  const pt = (c, nuevoEstado, user, ahora = ANTES) => rules.puedeTransicionar({ cita: c, nuevoEstado, user, ahora });
  const USUARIOS = { SUPER_ADMIN: superAdmin, CLIENTE: cliente, ADMIN_CLINICA: admin, VETERINARIO: vet };

  // Tabla del plan escrita A MANO (no derivada de TRANSICIONES: así un cambio accidental del mapa se detecta).
  //   [de, a, roles permitidos, "ahora" que cumple la regla temporal]
  const TABLA = [
    ['PENDIENTE', 'CONFIRMADA', ['ADMIN_CLINICA', 'VETERINARIO'], ANTES],
    ['PENDIENTE', 'RECHAZADA', ['ADMIN_CLINICA', 'VETERINARIO'], ANTES],
    ['PENDIENTE', 'CANCELADA', ['CLIENTE'], ANTES], // el personal ya no cancela una solicitud: la rechaza
    ['CONFIRMADA', 'CANCELADA', ['CLIENTE', 'ADMIN_CLINICA', 'VETERINARIO'], ANTES],
    ['CONFIRMADA', 'EN_CURSO', ['VETERINARIO'], DURANTE],
    ['CONFIRMADA', 'NO_ASISTIO', ['ADMIN_CLINICA', 'VETERINARIO'], DURANTE],
    ['EN_CURSO', 'COMPLETADA', ['VETERINARIO'], DURANTE],
  ];

  const filasPorRol = [];
  for (const [de, a, permitidos, ahora] of TABLA) {
    for (const rol of Object.keys(USUARIOS)) {
      const ok = permitidos.includes(rol);
      filasPorRol.push({
        de,
        a,
        rol,
        ahora,
        resultado: ok ? 'permitido' : '403 ROL_NO_PERMITIDO',
        esperado: ok ? [true, undefined, undefined] : [false, 403, 'ROL_NO_PERMITIDO'],
      });
    }
  }

  it.each(filasPorRol)('$de -> $a por $rol: $resultado', ({ de, a, rol, ahora, esperado }) => {
    expect(decision(pt(cita({ estado: de }), a, USUARIOS[rol], ahora))).toEqual(esperado);
  });

  it.each(
    TABLA.filter(([, , permitidos]) => permitidos.includes('VETERINARIO')).map(([de, a, , ahora]) => [de, a, ahora])
  )('%s -> %s por OTRO veterinario: 403 NO_ES_VETERINARIO_ASIGNADO', (de, a, ahora) => {
    const x = pt(cita({ estado: de }), a, otroVet, ahora);
    expect(decision(x)).toEqual([false, 403, 'NO_ES_VETERINARIO_ASIGNADO']);
  });

  it('PENDIENTE -> CONFIRMADA: admin y vet asignado OK; cliente 403; otro vet 403 NO_ES_VETERINARIO_ASIGNADO', () => {
    expect(pt(cita(), 'CONFIRMADA', admin).permitido).toBe(true);
    expect(pt(cita(), 'CONFIRMADA', vet).permitido).toBe(true);
    expect(decision(pt(cita(), 'CONFIRMADA', cliente))).toEqual([false, 403, 'ROL_NO_PERMITIDO']);
    expect(decision(pt(cita(), 'CONFIRMADA', otroVet))).toEqual([false, 403, 'NO_ES_VETERINARIO_ASIGNADO']);
  });

  describe('transiciones inexistentes -> 422 TRANSICION_INVALIDA (gana sobre el 403 de rol)', () => {
    const ESTADOS = ['PENDIENTE', 'CONFIRMADA', 'EN_CURSO', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO', 'RECHAZADA'];
    const validas = new Set(TABLA.map(([de, a]) => `${de}>${a}`));
    const invalidas = [];
    for (const de of ESTADOS) for (const a of ESTADOS) if (!validas.has(`${de}>${a}`)) invalidas.push([de, a]);

    it('la tabla cubre 7 transiciones válidas y 42 inválidas', () => {
      expect(validas.size).toBe(7);
      expect(invalidas).toHaveLength(42);
    });

    // El CLIENTE no tiene permiso para casi nada: si el resultado fuera por rol sería 403, no 422.
    it.each(invalidas)('%s -> %s', (de, a) => {
      const x = pt(cita({ estado: de }), a, cliente, DURANTE);
      expect(decision(x)).toEqual([false, 422, 'TRANSICION_INVALIDA']);
    });

    it('los estados finales no tienen salida ni para el admin', () => {
      for (const final of ['COMPLETADA', 'CANCELADA', 'NO_ASISTIO', 'RECHAZADA']) {
        for (const a of ESTADOS) {
          expect(pt(cita({ estado: final }), a, admin, DURANTE).code).toBe('TRANSICION_INVALIDA');
        }
      }
    });

    it('estados raros (__proto__, constructor) no rompen el mapa', () => {
      expect(pt(cita({ estado: '__proto__' }), 'CANCELADA', admin).code).toBe('TRANSICION_INVALIDA');
      expect(pt(cita({ estado: 'constructor' }), 'CANCELADA', admin).code).toBe('TRANSICION_INVALIDA');
      expect(pt(cita(), 'constructor', admin).code).toBe('TRANSICION_INVALIDA');
      expect(pt(cita(), '__proto__', admin).code).toBe('TRANSICION_INVALIDA');
      expect(pt(cita({ estado: 'toString' }), 'hasOwnProperty', admin).code).toBe('TRANSICION_INVALIDA');
    });
  });

  describe('cancelar solo ANTES de la hora de inicio', () => {
    it('CONFIRMADA: 1 ms antes OK para cliente, admin y vet', () => {
      const justoAntes = new Date(d('12:00').getTime() - 1);
      for (const u of [cliente, admin, vet]) {
        expect(pt(cita({ estado: 'CONFIRMADA' }), 'CANCELADA', u, justoAntes).permitido).toBe(true);
      }
    });

    it('PENDIENTE: 1 ms antes solo la cancela el CLIENTE; admin y vet reciben 403 (rechazan en su lugar)', () => {
      const justoAntes = new Date(d('12:00').getTime() - 1);
      expect(pt(cita({ estado: 'PENDIENTE' }), 'CANCELADA', cliente, justoAntes).permitido).toBe(true);
      for (const u of [admin, vet]) {
        expect(decision(pt(cita({ estado: 'PENDIENTE' }), 'CANCELADA', u, justoAntes))).toEqual([false, 403, 'ROL_NO_PERMITIDO']);
      }
    });

    it('PENDIENTE: a la hora exacta el cliente tampoco puede cancelarla (422)', () => {
      expect(decision(pt(cita({ estado: 'PENDIENTE' }), 'CANCELADA', cliente, d('12:00')))).toEqual([false, 422, 'TRANSICION_INVALIDA']);
    });

    it.each([
      ['a la hora exacta', d('12:00')],
      ['1 ms después', new Date(d('12:00').getTime() + 1)],
      ['durante la cita', DURANTE],
      ['después de terminar', d('13:00')],
    ])('%s -> 422 TRANSICION_INVALIDA', (_nombre, ahora) => {
      expect(decision(pt(cita({ estado: 'CONFIRMADA' }), 'CANCELADA', cliente, ahora))).toEqual([
        false,
        422,
        'TRANSICION_INVALIDA',
      ]);
    });
  });

  describe('NO_ASISTIO solo DESDE la hora de inicio', () => {
    it('antes de la hora -> 422 TRANSICION_INVALIDA', () => {
      const x = pt(cita({ estado: 'CONFIRMADA' }), 'NO_ASISTIO', admin, ANTES);
      expect(decision(x)).toEqual([false, 422, 'TRANSICION_INVALIDA']);
      const justoAntes = new Date(d('12:00').getTime() - 1);
      expect(pt(cita({ estado: 'CONFIRMADA' }), 'NO_ASISTIO', vet, justoAntes).code).toBe('TRANSICION_INVALIDA');
    });

    it('a la hora exacta y después -> permitido (admin y vet)', () => {
      expect(pt(cita({ estado: 'CONFIRMADA' }), 'NO_ASISTIO', admin, d('12:00')).permitido).toBe(true);
      expect(pt(cita({ estado: 'CONFIRMADA' }), 'NO_ASISTIO', vet, DURANTE).permitido).toBe(true);
      expect(pt(cita({ estado: 'CONFIRMADA' }), 'NO_ASISTIO', admin, d('18:00')).permitido).toBe(true);
    });

    it('el cliente no puede marcar inasistencia, ni siquiera a tiempo', () => {
      expect(pt(cita({ estado: 'CONFIRMADA' }), 'NO_ASISTIO', cliente, DURANTE).code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('CONFIRMADA -> EN_CURSO (solo presencial, solo el vet asignado)', () => {
    it('presencial: vet asignado OK; admin 403 ROL_NO_PERMITIDO; otro vet 403 NO_ES_VETERINARIO_ASIGNADO', () => {
      const c = cita({ estado: 'CONFIRMADA' });
      expect(pt(c, 'EN_CURSO', vet, DURANTE).permitido).toBe(true);
      expect(pt(c, 'EN_CURSO', admin, DURANTE).code).toBe('ROL_NO_PERMITIDO');
      expect(pt(c, 'EN_CURSO', otroVet, DURANTE).code).toBe('NO_ES_VETERINARIO_ASIGNADO');
    });

    it('virtual: 422 TRANSICION_INVALIDA (hay que usar iniciar-virtual)', () => {
      const x = pt(cita({ estado: 'CONFIRMADA', modalidad: 'VIRTUAL' }), 'EN_CURSO', vet, DURANTE);
      expect(decision(x)).toEqual([false, 422, 'TRANSICION_INVALIDA']);
    });

    it('virtual: el rol y el vet asignado se comprueban antes que la modalidad', () => {
      const virtual = cita({ estado: 'CONFIRMADA', modalidad: 'VIRTUAL' });
      expect(pt(virtual, 'EN_CURSO', admin, DURANTE).code).toBe('ROL_NO_PERMITIDO');
      expect(pt(virtual, 'EN_CURSO', otroVet, DURANTE).code).toBe('NO_ES_VETERINARIO_ASIGNADO');
    });
  });

  it('EN_CURSO -> COMPLETADA: vet asignado OK, admin 403', () => {
    expect(pt(cita({ estado: 'EN_CURSO' }), 'COMPLETADA', vet, DURANTE).permitido).toBe(true);
    expect(pt(cita({ estado: 'EN_CURSO' }), 'COMPLETADA', admin, DURANTE).status).toBe(403);
  });

  it('una decisión permitida es exactamente { permitido: true }', () => {
    expect(pt(cita(), 'CONFIRMADA', admin)).toEqual({ permitido: true });
  });

  it('una decisión denegada trae status, code y un mensaje legible', () => {
    const x = pt(cita(), 'CONFIRMADA', cliente);
    expect(x).toEqual({
      permitido: false,
      status: 403,
      code: 'ROL_NO_PERMITIDO',
      mensaje: expect.any(String),
    });
    expect(x.mensaje.length).toBeGreaterThan(5);
  });
});

describe('aceptar y rechazar solicitudes (PENDIENTE)', () => {
  const pt = (c, nuevoEstado, user, ahora = ANTES) => rules.puedeTransicionar({ cita: c, nuevoEstado, user, ahora });
  const solicitud = (o = {}) => cita({ estado: 'PENDIENTE', ...o });

  it('aceptar una solicitud vencida (ahora >= fechaHora) -> 422 SOLICITUD_VENCIDA, a la hora exacta incluida', () => {
    for (const ahora of [d('12:00'), DURANTE, d('18:00')]) {
      expect(decision(pt(solicitud(), 'CONFIRMADA', admin, ahora))).toEqual([false, 422, 'SOLICITUD_VENCIDA']);
      expect(decision(pt(solicitud(), 'CONFIRMADA', vet, ahora))).toEqual([false, 422, 'SOLICITUD_VENCIDA']);
    }
  });

  it('aceptar 1 ms antes de la hora todavía es posible', () => {
    expect(pt(solicitud(), 'CONFIRMADA', admin, new Date(d('12:00').getTime() - 1)).permitido).toBe(true);
  });

  it('rechazar una solicitud vencida SÍ está permitido (cerrar lo que ya no se puede atender)', () => {
    expect(pt(solicitud(), 'RECHAZADA', admin, d('18:00')).permitido).toBe(true);
    expect(pt(solicitud(), 'RECHAZADA', vet, DURANTE).permitido).toBe(true);
  });

  it('el rol se comprueba antes que el vencimiento: un cliente no recibe SOLICITUD_VENCIDA', () => {
    expect(decision(pt(solicitud(), 'CONFIRMADA', cliente, d('18:00')))).toEqual([false, 403, 'ROL_NO_PERMITIDO']);
    expect(decision(pt(solicitud(), 'CONFIRMADA', otroVet, d('18:00')))).toEqual([false, 403, 'NO_ES_VETERINARIO_ASIGNADO']);
  });

  it('el cliente y un veterinario ajeno no pueden rechazar', () => {
    expect(decision(pt(solicitud(), 'RECHAZADA', cliente))).toEqual([false, 403, 'ROL_NO_PERMITIDO']);
    expect(decision(pt(solicitud(), 'RECHAZADA', otroVet))).toEqual([false, 403, 'NO_ES_VETERINARIO_ASIGNADO']);
  });

  it('RECHAZADA es un estado final: no sale a ningún estado', () => {
    for (const nuevo of ['PENDIENTE', 'CONFIRMADA', 'CANCELADA', 'EN_CURSO', 'COMPLETADA', 'NO_ASISTIO', 'RECHAZADA']) {
      expect(decision(pt(cita({ estado: 'RECHAZADA' }), nuevo, admin, ANTES))).toEqual([false, 422, 'TRANSICION_INVALIDA']);
    }
  });
});

describe('entraEnBloqueo', () => {
  it('solo cuando la cita pasa de NO ocupar horario a ocuparlo', () => {
    expect(rules.entraEnBloqueo('PENDIENTE', 'CONFIRMADA')).toBe(true);
    expect(rules.entraEnBloqueo('PENDIENTE', 'EN_CURSO')).toBe(true);
  });

  it.each([
    ['CONFIRMADA', 'EN_CURSO'], // ya ocupaba el horario
    ['CONFIRMADA', 'CANCELADA'],
    ['PENDIENTE', 'RECHAZADA'],
    ['PENDIENTE', 'CANCELADA'],
    ['EN_CURSO', 'COMPLETADA'],
  ])('%s -> %s no entra en bloqueo', (actual, nuevo) => {
    expect(rules.entraEnBloqueo(actual, nuevo)).toBe(false);
  });
});

describe('estaVencida', () => {
  it('ahora >= fechaHora (a la hora exacta ya está vencida)', () => {
    expect(rules.estaVencida(cita(), new Date(d('12:00').getTime() - 1))).toBe(false);
    expect(rules.estaVencida(cita(), d('12:00'))).toBe(true);
    expect(rules.estaVencida(cita(), d('12:01'))).toBe(true);
  });

  it('acepta fechas ISO y usa el reloj del sistema por defecto', () => {
    const minuto = 60 * 1000;
    expect(rules.estaVencida({ fechaHora: new Date(Date.now() - minuto).toISOString() })).toBe(true);
    expect(rules.estaVencida({ fechaHora: new Date(Date.now() + minuto).toISOString() })).toBe(false);
  });
});

describe('marcarConflictos(solicitudes, ocupadas)', () => {
  const sol = (id, ini, fin, veterinarioId = 'vet-1') => ({ id, veterinarioId, ...slot(ini, fin) });

  it('sin solicitudes o sin choques -> conjunto vacío', () => {
    expect(rules.marcarConflictos([], [sol('o1', '10:00', '11:00')]).size).toBe(0);
    expect(rules.marcarConflictos([sol('s1', '10:00', '10:30')], []).size).toBe(0);
    expect(rules.marcarConflictos([sol('s1', '10:00', '10:30')], [sol('o1', '11:00', '11:30')]).size).toBe(0);
  });

  it('una solicitud que se solapa con una cita que ya ocupa horario del mismo veterinario está en conflicto', () => {
    const c = rules.marcarConflictos([sol('s1', '10:00', '10:30'), sol('s2', '12:00', '12:30')], [sol('o1', '10:15', '11:00')]);
    expect([...c]).toEqual(['s1']);
  });

  it('dos solicitudes solapadas del mismo veterinario se marcan entre sí', () => {
    const c = rules.marcarConflictos([sol('s1', '10:00', '10:30'), sol('s2', '10:15', '10:45'), sol('s3', '11:00', '11:30')], []);
    expect([...c].sort()).toEqual(['s1', 's2']);
  });

  it('los intervalos que solo se tocan (10:00-10:30 y 10:30-11:00) no son conflicto', () => {
    expect(rules.marcarConflictos([sol('s1', '10:00', '10:30'), sol('s2', '10:30', '11:00')], []).size).toBe(0);
  });

  it('veterinarios distintos nunca chocan entre sí', () => {
    const c = rules.marcarConflictos([sol('s1', '10:00', '10:30', 'vet-1')], [sol('o1', '10:00', '10:30', 'vet-2')]);
    expect(c.size).toBe(0);
    expect(rules.marcarConflictos([sol('s1', '10:00', '10:30', 'vet-1'), sol('s2', '10:00', '10:30', 'vet-2')], []).size).toBe(0);
  });

  it('una solicitud no choca consigo misma aunque también figure en ocupadas', () => {
    expect(rules.marcarConflictos([sol('s1', '10:00', '10:30')], [sol('s1', '10:00', '10:30')]).size).toBe(0);
  });
});

describe('estadoInicialPorRol', () => {
  it('CLIENTE -> solicitud PENDIENTE de origen CLIENTE', () => {
    expect(rules.estadoInicialPorRol('CLIENTE')).toEqual({ estado: 'PENDIENTE', origen: 'CLIENTE' });
  });

  it.each(['ADMIN_CLINICA', 'VETERINARIO'])('%s -> cita CONFIRMADA de origen CLINICA', (rol) => {
    expect(rules.estadoInicialPorRol(rol)).toEqual({ estado: 'CONFIRMADA', origen: 'CLINICA' });
  });

  it.each(['SUPER_ADMIN', 'INVENTADO', undefined])('%s no crea citas -> null', (rol) => {
    expect(rules.estadoInicialPorRol(rol)).toBeNull();
  });
});

describe('enmascararEmail', () => {
  it.each([
    ['cliente@vetsaas.test', 'c***@vetsaas.test'],
    ['Ana.Lopez@Correo.COM', 'A***@Correo.COM'],
    ['a@b.co', 'a***@b.co'],
    ['uno+dos@sub.dominio.pe', 'u***@sub.dominio.pe'],
  ])('%s -> %s', (entrada, esperado) => {
    expect(rules.enmascararEmail(entrada)).toBe(esperado);
  });

  it('no deja ver la parte local salvo la primera letra', () => {
    expect(rules.enmascararEmail('maria.quispe@vetsaas.test')).not.toContain('aria');
  });

  it.each(['', 'sin-arroba', '@dominio.com', null, undefined, 42])('valor no válido %p -> ***', (valor) => {
    expect(rules.enmascararEmail(valor)).toBe('***');
  });
});

describe('reglaDeTransicion', () => {
  it('devuelve la regla de una transición existente', () => {
    expect(rules.reglaDeTransicion('CONFIRMADA', 'EN_CURSO')).toMatchObject({ roles: ['VETERINARIO'], soloPresencial: true });
  });

  it.each([
    ['PENDIENTE', 'COMPLETADA'],
    ['COMPLETADA', 'CANCELADA'],
    ['__proto__', 'CANCELADA'],
    ['PENDIENTE', 'constructor'],
    ['inexistente', 'CANCELADA'],
  ])('%s -> %s no existe (null)', (de, a) => {
    expect(rules.reglaDeTransicion(de, a)).toBeNull();
  });
});

describe('dentroDeVentanaVirtual', () => {
  const c = cita({ estado: 'CONFIRMADA', modalidad: 'VIRTUAL' }); // 12:00–12:30

  it.each(
    filas(['nombre', 'ahora', 'esperado'], [
      ['16 min antes', d('11:44'), false],
      ['15 min antes (límite inclusivo)', d('11:45'), true],
      ['a la hora de inicio', d('12:00'), true],
      ['1 ms antes de terminar', new Date(d('12:30').getTime() - 1), true],
      ['justo en fechaFin (excluida)', d('12:30'), false],
      ['mucho después', d('15:00'), false],
    ])
  )('$nombre -> $esperado', ({ ahora, esperado }) => {
    expect(rules.dentroDeVentanaVirtual(c, ahora)).toBe(esperado);
  });
});

describe('puedeIniciarVirtual', () => {
  const virt = (o = {}) => cita({ estado: 'CONFIRMADA', modalidad: 'VIRTUAL', ...o });
  const piv = (c, user, ahora) => rules.puedeIniciarVirtual({ cita: c, user, ahora });

  describe('ventana [fechaHora − 15 min, fechaFin)', () => {
    it.each(
      filas(['nombre', 'ahora', 'permitido', 'code'], [
        ['15 min antes', d('11:45'), true, undefined],
        ['16 min antes', d('11:44'), false, 'FUERA_DE_VENTANA'],
        ['dentro de la cita', d('12:29'), true, undefined],
        ['justo en fechaFin (excluida)', d('12:30'), false, 'FUERA_DE_VENTANA'],
        ['2 h antes', d('10:00'), false, 'FUERA_DE_VENTANA'],
        ['2 h después', d('14:30'), false, 'FUERA_DE_VENTANA'],
      ])
    )('$nombre -> permitido: $permitido', ({ ahora, permitido, code }) => {
      const x = piv(virt(), vet, ahora);
      expect(x.permitido).toBe(permitido);
      expect(x.code).toBe(code);
      if (!permitido) expect(x.status).toBe(422);
    });
  });

  it('otro vet -> 403 NO_ES_VETERINARIO_ASIGNADO', () => {
    expect(decision(piv(virt(), otroVet, d('12:00')))).toEqual([false, 403, 'NO_ES_VETERINARIO_ASIGNADO']);
  });

  it.each([
    ['admin', admin],
    ['cliente', cliente],
    ['super admin', superAdmin],
  ])('%s -> 403 ROL_NO_PERMITIDO', (_nombre, user) => {
    expect(decision(piv(virt(), user, d('12:00')))).toEqual([false, 403, 'ROL_NO_PERMITIDO']);
  });

  it('presencial -> 422 NO_ES_VIRTUAL', () => {
    expect(decision(piv(virt({ modalidad: 'PRESENCIAL' }), vet, d('12:00')))).toEqual([false, 422, 'NO_ES_VIRTUAL']);
  });

  it.each(['PENDIENTE', 'EN_CURSO', 'CANCELADA', 'COMPLETADA', 'NO_ASISTIO'])(
    'estado %s (no CONFIRMADA) -> 422 TRANSICION_INVALIDA',
    (estado) => {
      expect(decision(piv(virt({ estado }), vet, d('12:00')))).toEqual([false, 422, 'TRANSICION_INVALIDA']);
    }
  );

  it('orden de comprobaciones: rol -> vet asignado -> virtual -> estado -> ventana', () => {
    // Cumple TODO lo malo a la vez: gana el primer chequeo de la lista.
    const malo = virt({ modalidad: 'PRESENCIAL', estado: 'PENDIENTE' });
    expect(piv(malo, admin, d('09:00')).code).toBe('ROL_NO_PERMITIDO');
    expect(piv(malo, otroVet, d('09:00')).code).toBe('NO_ES_VETERINARIO_ASIGNADO');
    expect(piv(malo, vet, d('09:00')).code).toBe('NO_ES_VIRTUAL');
    expect(piv(virt({ estado: 'PENDIENTE' }), vet, d('09:00')).code).toBe('TRANSICION_INVALIDA');
    expect(piv(virt(), vet, d('09:00')).code).toBe('FUERA_DE_VENTANA');
  });

  it('una decisión permitida es exactamente { permitido: true }', () => {
    expect(piv(virt(), vet, d('12:00'))).toEqual({ permitido: true });
  });
});

describe('serializeCita / puedeVerLinkReunion', () => {
  const LINK = 'https://meet.jit.si/vetsaas-abc';
  const cv = (estado) => ({ id: 'c1', estado, modalidad: 'VIRTUAL', linkReunion: LINK });

  it.each(['PENDIENTE', 'CONFIRMADA', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO'])(
    'el CLIENTE no ve el enlace cuando la cita está %s',
    (estado) => {
      expect(rules.serializeCita(cv(estado), cliente).linkReunion).toBeNull();
      expect(rules.puedeVerLinkReunion(cliente, cv(estado))).toBe(false);
    }
  );

  it('el CLIENTE ve el enlace cuando la cita está EN_CURSO', () => {
    expect(rules.serializeCita(cv('EN_CURSO'), cliente).linkReunion).toBe(LINK);
    expect(rules.puedeVerLinkReunion(cliente, cv('EN_CURSO'))).toBe(true);
  });

  it.each([
    ['ADMIN_CLINICA', admin],
    ['VETERINARIO', vet],
    ['SUPER_ADMIN', superAdmin],
  ])('el personal (%s) siempre ve el enlace, aunque la cita no esté EN_CURSO', (_rol, user) => {
    for (const estado of ['PENDIENTE', 'CONFIRMADA', 'EN_CURSO', 'CANCELADA']) {
      expect(rules.serializeCita(cv(estado), user).linkReunion).toBe(LINK);
    }
  });

  it('presencial: el enlace es null para todos', () => {
    for (const u of [cliente, admin, vet, superAdmin]) {
      expect(rules.serializeCita({ estado: 'EN_CURSO', linkReunion: null }, u).linkReunion).toBeNull();
    }
  });

  it('sin la propiedad linkReunion, el personal recibe null (no undefined)', () => {
    const salida = rules.serializeCita({ id: 'c2', estado: 'PENDIENTE' }, admin);
    expect(salida.linkReunion).toBeNull();
    expect('linkReunion' in salida).toBe(true);
  });

  it('expone origen, leidaEn, respondidaEn y motivoRechazo (ya no se descartan)', () => {
    const nuevos = {
      origen: 'CLIENTE',
      leidaEn: new Date('2030-01-14T12:00:00.000Z'),
      respondidaEn: new Date('2030-01-14T12:05:00.000Z'),
      motivoRechazo: 'Sin agenda ese día',
    };
    const salida = rules.serializeCita({ id: 'c3', estado: 'RECHAZADA', linkReunion: null, ...nuevos }, cliente);
    expect(salida).toMatchObject(nuevos);
  });

  it('no muta la entrada y devuelve un objeto nuevo con el resto de campos intactos', () => {
    const original = cv('CONFIRMADA');
    const salida = rules.serializeCita(original, cliente);
    expect(original.linkReunion).toBe(LINK);
    expect(salida).not.toBe(original);
    expect(salida).toEqual({ ...original, linkReunion: null });
  });
});

describe('resolverRango', () => {
  describe('sin parámetros: semana actual lunes 00:00 – lunes siguiente 00:00 (UTC)', () => {
    it.each([
      ['miércoles', '2026-11-18T15:00:00Z', '2026-11-16T00:00:00.000Z', '2026-11-23T00:00:00.000Z'],
      ['lunes a las 00:00 exactas', '2026-11-16T00:00:00.000Z', '2026-11-16T00:00:00.000Z', '2026-11-23T00:00:00.000Z'],
      ['lunes a las 23:59', '2026-11-16T23:59:59.999Z', '2026-11-16T00:00:00.000Z', '2026-11-23T00:00:00.000Z'],
      ['domingo (pertenece a la semana que empezó el lunes anterior)', '2026-11-22T23:00:00Z', '2026-11-16T00:00:00.000Z', '2026-11-23T00:00:00.000Z'],
      ['domingo a las 23:59:59.999', '2026-11-22T23:59:59.999Z', '2026-11-16T00:00:00.000Z', '2026-11-23T00:00:00.000Z'],
      ['el lunes siguiente empieza otra semana', '2026-11-23T00:00:00.000Z', '2026-11-23T00:00:00.000Z', '2026-11-30T00:00:00.000Z'],
      ['cruce de año (martes 1 de enero de 2030)', '2030-01-01T08:00:00Z', '2029-12-31T00:00:00.000Z', '2030-01-07T00:00:00.000Z'],
    ])('ahora = %s', (_nombre, ahora, desde, hasta) => {
      const r = rules.resolverRango({}, new Date(ahora));
      expect(r.desde.toISOString()).toBe(desde);
      expect(r.hasta.toISOString()).toBe(hasta);
      expect(r.error).toBeUndefined();
    });
  });

  it('un objeto sin desde ni hasta equivale a sin parámetros', () => {
    const r = rules.resolverRango({ desde: undefined, hasta: undefined }, new Date('2026-11-18T15:00:00Z'));
    expect(r.desde.toISOString()).toBe('2026-11-16T00:00:00.000Z');
  });

  it('solo desde -> hasta = desde + 7 días', () => {
    const r = rules.resolverRango({ desde: new Date('2026-11-16T00:00:00Z') });
    expect(r.hasta.toISOString()).toBe('2026-11-23T00:00:00.000Z');
    expect(r.desde.toISOString()).toBe('2026-11-16T00:00:00.000Z');
  });

  it('solo hasta -> desde = hasta - 7 días', () => {
    const r = rules.resolverRango({ hasta: new Date('2026-11-23T00:00:00Z') });
    expect(r.desde.toISOString()).toBe('2026-11-16T00:00:00.000Z');
    expect(r.hasta.toISOString()).toBe('2026-11-23T00:00:00.000Z');
  });

  it('desde y hasta explícitos se respetan tal cual', () => {
    const desde = new Date('2030-03-04T00:00:00Z');
    const hasta = new Date('2030-03-05T00:00:00Z');
    expect(rules.resolverRango({ desde, hasta })).toEqual({ desde, hasta });
  });

  it.each([
    ['desde posterior a hasta', { desde: d('10:00'), hasta: d('09:00') }],
    ['desde igual a hasta', { desde: d('10:00'), hasta: d('10:00') }],
  ])('%s -> error', (_nombre, rango) => {
    const r = rules.resolverRango(rango);
    expect(typeof r.error).toBe('string');
    expect(r.desde).toBeUndefined();
  });

  it('un rango de exactamente 366 días es válido; 366 días + 1 ms es error', () => {
    const desde = new Date('2030-01-01T00:00:00Z');
    const ok = rules.resolverRango({ desde, hasta: new Date(desde.getTime() + 366 * MS_DIA) });
    const mal = rules.resolverRango({ desde, hasta: new Date(desde.getTime() + 366 * MS_DIA + 1) });
    expect(ok.error).toBeUndefined();
    expect(ok.hasta.getTime() - ok.desde.getTime()).toBe(366 * MS_DIA);
    expect(typeof mal.error).toBe('string');
    expect(mal.error).toContain('366');
  });

  it('rango de más de 366 días (2 años) -> error', () => {
    expect(rules.resolverRango({ desde: new Date('2026-01-01'), hasta: new Date('2028-01-01') }).error).toBeDefined();
  });

  it('solo desde, cuando desde + 7 días es válido, nunca supera el tope', () => {
    expect(rules.resolverRango({ desde: new Date('2030-12-31T00:00:00Z') }).error).toBeUndefined();
  });
});

// Único bloque que usa reloj: congela Date para comprobar el parámetro `ahora = new Date()` por defecto.
describe('"ahora" por defecto (reloj del sistema congelado en AHORA = lunes 2030-01-14 12:00Z)', () => {
  beforeEach(() => congelarReloj());
  afterEach(() => restaurarReloj());

  it('evaluarFechaReserva: +16 min válida, +15 min exactos inválida', () => {
    expect(rules.evaluarFechaReserva(enMin(16)).ok).toBe(true);
    expect(rules.evaluarFechaReserva(enMin(15)).ok).toBe(false);
    expect(rules.evaluarFechaReserva(enMin(-5)).ok).toBe(false);
  });

  it('dentroDeVentanaVirtual / puedeIniciarVirtual usan la hora del sistema', () => {
    const c = cita({
      estado: 'CONFIRMADA',
      modalidad: 'VIRTUAL',
      fechaHora: new Date(enMin(10)),
      fechaFin: new Date(enMin(40)),
    });
    expect(rules.dentroDeVentanaVirtual(c)).toBe(true);
    expect(rules.puedeIniciarVirtual({ cita: c, user: vet })).toEqual({ permitido: true });

    const lejana = { ...c, fechaHora: new Date(enMin(120)), fechaFin: new Date(enMin(150)) };
    expect(rules.puedeIniciarVirtual({ cita: lejana, user: vet }).code).toBe('FUERA_DE_VENTANA');
  });

  it('puedeTransicionar usa la hora del sistema para cancelar y marcar inasistencia', () => {
    const futura = cita({ estado: 'CONFIRMADA', fechaHora: new Date(enMin(60)), fechaFin: new Date(enMin(90)) });
    const pasada = cita({ estado: 'CONFIRMADA', fechaHora: new Date(enMin(-60)), fechaFin: new Date(enMin(-30)) });

    expect(rules.puedeTransicionar({ cita: futura, nuevoEstado: 'CANCELADA', user: cliente }).permitido).toBe(true);
    expect(rules.puedeTransicionar({ cita: pasada, nuevoEstado: 'CANCELADA', user: cliente }).code).toBe('TRANSICION_INVALIDA');
    expect(rules.puedeTransicionar({ cita: pasada, nuevoEstado: 'NO_ASISTIO', user: admin }).permitido).toBe(true);
    expect(rules.puedeTransicionar({ cita: futura, nuevoEstado: 'NO_ASISTIO', user: admin }).code).toBe('TRANSICION_INVALIDA');
  });

  it('resolverRango() sin argumentos devuelve la semana en curso', () => {
    const r = rules.resolverRango();
    expect(r.desde.toISOString()).toBe('2030-01-14T00:00:00.000Z');
    expect(r.hasta.toISOString()).toBe('2030-01-21T00:00:00.000Z');
  });

  it('el reloj congelado es AHORA', () => {
    expect(new Date().toISOString()).toBe(AHORA_CONGELADO.toISOString());
  });
});
