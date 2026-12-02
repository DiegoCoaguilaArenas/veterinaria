'use strict';

// Motor de intenciones del chatbot (src/modules/chatbot/{motor,intenciones}.js). PURO: sin BD, sin
// Socket ni HTTP; las fuentes de datos son stubs inyectados. `ahora` se pasa por el contexto, así que
// no hace falta reloj congelado.
//
// Decisión documentada (errores de una fuente): el motor NO los captura. Se propagan (la promesa de
// `responder` se rechaza) para que el servicio/socket los responda como ERROR_INTERNO; así no se
// oculta un fallo de la BD tras un mensaje amable.

const { clasificar, responder, bienvenida, rutas, LIMITES_CHAT } = require('../../src/modules/chatbot/motor');
const {
  INTENCIONES,
  IDS_INTENCION,
  SUGERENCIAS_INICIALES,
  DESCARGO_MEDICO,
  NECESITA_CLINICA,
  MAX_ITEMS_LISTA,
  MAX_PROXIMAS_CITAS_PERSONAL,
  DIAS_PROXIMAS_CITAS_PERSONAL,
  DIAS_PROXIMAS_CITAS_CLIENTE,
  formatearFecha,
  formatearPrecio,
} = require('../../src/modules/chatbot/intenciones');
const { normalizar } = require('../../src/modules/chatbot/normalizar');
const { ANTELACION_MINIMA_MIN, MAX_DIAS_ADELANTE, VENTANA_INICIO_VIRTUAL_MIN } = require('../../src/modules/citas/cita.rules');
const { VENTANA_EDICION_HORAS } = require('../../src/modules/historias/historia.rules');

const CLIENTE = 'CLIENTE';
const ADMIN = 'ADMIN_CLINICA';
const VET = 'VETERINARIO';
const SUPER = 'SUPER_ADMIN';
const ROLES_TODOS = [CLIENTE, ADMIN, VET, SUPER];

const AHORA = new Date('2026-11-18T15:00:00.000Z'); // 10:00 a. m. en Lima
const CLINICA = {
  id: 'clinica-1',
  slug: 'patitas-felices',
  nombre: 'Patitas Felices',
  direccion: 'Av. Los Olivos 123',
  telefono: '+51 999 111 222',
};

/** Contexto de un usuario del rol dado (con la clínica de ejemplo salvo que se indique otra cosa). */
const ctx = (rol, extra = {}) => ({
  usuario: { id: `usuario-${rol}`, rol, clinicaId: rol === ADMIN || rol === VET ? CLINICA.id : null },
  clinica: CLINICA,
  ahora: AHORA,
  ...extra,
});

/** Fuentes stub (se crean dentro de cada test: `restoreMocks` reinicia los jest.fn). */
const fuentes = (sobrescribir = {}) => ({
  serviciosActivos: jest.fn().mockResolvedValue([]),
  veterinariosActivos: jest.fn().mockResolvedValue([]),
  mascotasDe: jest.fn().mockResolvedValue([]),
  proximasCitas: jest.fn().mockResolvedValue([]),
  ...sobrescribir,
});

const preguntar = (texto, rol, extra = {}, f = fuentes()) => responder({ texto, contexto: ctx(rol, extra), fuentes: f });

// Imita el Decimal de Prisma / FakeDecimal: toString/valueOf/toJSON dan una CADENA.
class DecimalFalso {
  constructor(n) {
    this.n = n;
  }
  toString() {
    return this.n.toFixed(2);
  }
  valueOf() {
    return this.toString();
  }
  toJSON() {
    return this.toString();
  }
}

/** Rutas de acción para un rol y una clínica (contexto mínimo). */
const rutasDe = (rol, clinica) => rutas({ usuario: { rol }, clinica });

// Lista blanca de rutas de acción (plan §2).
const RUTA_PERMITIDA = /^\/(?:c\/[a-z0-9]+(?:-[a-z0-9]+)*\/reservar|cuenta\/(?:citas|mascotas|password)|panel\/(?:citas|password))?$/;

/** Invariantes de forma que cumple CUALQUIER respuesta. */
function verificarForma(r) {
  expect(Object.keys(r).sort()).toEqual(['acciones', 'clinica', 'intencion', 'sugerencias', 'texto']);
  expect(IDS_INTENCION).toContain(r.intencion);
  expect(typeof r.texto).toBe('string');
  expect(r.texto.length).toBeGreaterThan(0);
  expect(r.sugerencias.length).toBeLessThanOrEqual(LIMITES_CHAT.MAX_SUGERENCIAS);
  expect(r.acciones.length).toBeLessThanOrEqual(LIMITES_CHAT.MAX_ACCIONES);
  for (const s of r.sugerencias) expect(typeof s).toBe('string');
  for (const a of r.acciones) {
    expect(Object.keys(a).sort()).toEqual(['etiqueta', 'ruta']);
    expect(a.ruta).toMatch(RUTA_PERMITIDA);
  }
  expect(r.clinica === null || Object.keys(r.clinica).sort().join() === 'nombre,slug').toBe(true);
  expect(r.texto).not.toMatch(/<[a-z/][^>]*>/i); // texto plano: nunca HTML
}

// ---------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------

describe('catálogo de intenciones', () => {
  it('tiene las 19 intenciones de la tabla del plan en su orden y IDS_INTENCION añade «bienvenida»', () => {
    const ids = INTENCIONES.map((i) => i.id);
    expect(ids).toEqual([
      'saludo', 'despedida', 'agradecimiento', 'menu', 'reservar_cita', 'cancelar_cita', 'telemedicina',
      'historia_clinica', 'cambiar_password', 'buscar_clinicas', 'contacto_ayuda', 'horario_atencion',
      'consejo_medico', 'servicios_clinica', 'ubicacion_clinica', 'veterinarios_clinica', 'mis_mascotas',
      'proxima_cita', 'no_entendido',
    ]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(IDS_INTENCION).toEqual([...ids, 'bienvenida']);
  });

  it('está congelado a todos los niveles', () => {
    expect(Object.isFrozen(INTENCIONES)).toBe(true);
    expect(Object.isFrozen(IDS_INTENCION)).toBe(true);
    for (const i of INTENCIONES) {
      expect(Object.isFrozen(i)).toBe(true);
      expect(Object.isFrozen(i.roles)).toBe(true);
      expect(Object.isFrozen(i.frases)).toBe(true);
      expect(Object.isFrozen(i.palabras)).toBe(true);
    }
  });

  it('frases y raíces están normalizadas al cargar, las raíces no contienen espacios y los pesos son positivos', () => {
    for (const i of INTENCIONES) {
      for (const f of i.frases) expect(f).toBe(normalizar(f));
      for (const [raiz, peso] of Object.entries(i.palabras)) {
        expect(raiz).toBe(normalizar(raiz));
        expect(raiz).not.toContain(' ');
        expect(peso).toBeGreaterThan(0);
      }
      expect(typeof i.responder).toBe('function');
    }
  });

  it('umbrales y prioridades del plan: saludo/despedida/agradecimiento 0.5 y prioridad 1; consejo_medico 10', () => {
    const por = Object.fromEntries(INTENCIONES.map((i) => [i.id, i]));
    for (const id of ['saludo', 'despedida', 'agradecimiento']) {
      expect(por[id]).toMatchObject({ umbral: 0.5, prioridad: 1 });
    }
    expect(por.consejo_medico.prioridad).toBe(10);
    expect(INTENCIONES.filter((i) => i.prioridad === 10).map((i) => i.id)).toEqual(['consejo_medico']);
    for (const id of ['menu', 'telemedicina', 'historia_clinica', 'buscar_clinicas', 'contacto_ayuda', 'horario_atencion']) {
      expect(por[id].prioridad).toBe(3);
    }
    for (const id of ['reservar_cita', 'cancelar_cita', 'cambiar_password', 'servicios_clinica', 'ubicacion_clinica', 'veterinarios_clinica', 'mis_mascotas', 'proxima_cita']) {
      expect(por[id].prioridad).toBe(5);
    }
  });

  it('roles y «¿clínica?» según la tabla', () => {
    const por = Object.fromEntries(INTENCIONES.map((i) => [i.id, i]));
    expect(por.mis_mascotas.roles).toEqual([CLIENTE]);
    expect(por.cancelar_cita.roles).toEqual([CLIENTE, ADMIN, VET]);
    expect(por.proxima_cita.roles).toEqual([CLIENTE, ADMIN, VET]);
    expect(por.saludo.roles).toEqual(expect.arrayContaining(ROLES_TODOS));
    expect(INTENCIONES.filter((i) => i.requiereClinica).map((i) => i.id)).toEqual([
      'servicios_clinica', 'ubicacion_clinica', 'veterinarios_clinica',
    ]);
  });

  it('LIMITES_CHAT y los topes de las citas del personal', () => {
    expect(LIMITES_CHAT).toEqual({ MAX_TEXTO: 500, MAX_SUGERENCIAS: 4, MAX_ACCIONES: 3 });
    expect(Object.isFrozen(LIMITES_CHAT)).toBe(true);
    expect(MAX_PROXIMAS_CITAS_PERSONAL).toBe(5);
    expect(DIAS_PROXIMAS_CITAS_PERSONAL).toBe(7);
    expect(DIAS_PROXIMAS_CITAS_CLIENTE).toBe(MAX_DIAS_ADELANTE);
  });
});

// ---------------------------------------------------------------------------
// Clasificación
// ---------------------------------------------------------------------------

describe('clasificar: frase -> intención esperada por rol', () => {
  const CASOS = [
    // saludos, despedidas, agradecimientos
    ['Hola', CLIENTE, 'saludo'],
    ['BUENOS DÍAS', CLIENTE, 'saludo'],
    ['hey', VET, 'saludo'],
    ['¡Saludos!', SUPER, 'saludo'],
    ['Buenas tardes', ADMIN, 'saludo'],
    ['adiós', CLIENTE, 'despedida'],
    ['hasta luego', ADMIN, 'despedida'],
    ['Nos vemos', CLIENTE, 'despedida'],
    ['chao', SUPER, 'despedida'],
    ['muchas gracias', CLIENTE, 'agradecimiento'],
    ['Genial', VET, 'agradecimiento'],
    ['perfecto', ADMIN, 'agradecimiento'],
    // menú
    ['¿Qué puedes hacer?', CLIENTE, 'menu'],
    ['opciones', VET, 'menu'],
    ['MENÚ', SUPER, 'menu'],
    ['ayuda bot', ADMIN, 'menu'],
    // reservar
    ['quiero reservar una cita', CLIENTE, 'reservar_cita'],
    ['AGENDAR', CLIENTE, 'reservar_cita'],
    ['quisiera sacar una cita', CLIENTE, 'reservar_cita'],
    ['necesito un turno', VET, 'reservar_cita'],
    ['¿Cómo se reserva una cita?', SUPER, 'reservar_cita'],
    ['Reservé ayer', ADMIN, 'reservar_cita'],
    // cancelar
    ['cancelo mi cita', CLIENTE, 'cancelar_cita'],
    ['¿Puedo anular la cita?', VET, 'cancelar_cita'],
    ['quiero cancelar', ADMIN, 'cancelar_cita'],
    ['cancelar', SUPER, 'no_entendido'], // SUPER_ADMIN no cancela citas
    // telemedicina
    ['¿Cómo funciona la teleconsulta?', CLIENTE, 'telemedicina'],
    ['consulta VIRTUAL', ADMIN, 'telemedicina'],
    ['una videollamada', VET, 'telemedicina'],
    ['atención online', SUPER, 'telemedicina'],
    // historia clínica
    ['¿Quién ve la historia clínica?', SUPER, 'historia_clinica'],
    ['quiero ver mi historial', CLIENTE, 'historia_clinica'],
    ['¿dónde veo la receta?', CLIENTE, 'historia_clinica'],
    ['diagnóstico', VET, 'historia_clinica'],
    // contraseña
    ['cambiar contraseña', CLIENTE, 'cambiar_password'],
    ['¿Cómo cambio mi CLAVE?', ADMIN, 'cambiar_password'],
    ['olvidé mi password', VET, 'cambiar_password'],
    // buscar clínicas
    ['clínicas cerca de mí', CLIENTE, 'buscar_clinicas'],
    ['mapa', SUPER, 'buscar_clinicas'],
    ['quiero buscar clínica', CLIENTE, 'buscar_clinicas'],
    ['otras clínicas', VET, 'buscar_clinicas'],
    // contacto
    ['quiero hablar con una persona', CLIENTE, 'contacto_ayuda'],
    ['tengo un problema', VET, 'contacto_ayuda'],
    ['soporte', ADMIN, 'contacto_ayuda'],
    ['necesito ayuda', CLIENTE, 'contacto_ayuda'],
    // horario
    ['¿Cuál es el horario?', CLIENTE, 'horario_atencion'],
    ['¿están abiertos?', CLIENTE, 'horario_atencion'],
    ['¿A qué hora atienden?', SUPER, 'horario_atencion'],
    // consejo médico
    ['mi perro vomita', CLIENTE, 'consejo_medico'],
    ['tiene fiebre y diarrea', CLIENTE, 'consejo_medico'],
    ['mi gato no come', CLIENTE, 'consejo_medico'],
    ['Es una EMERGENCIA', CLIENTE, 'consejo_medico'],
    ['¿qué dosis le doy?', CLIENTE, 'consejo_medico'],
    ['cojea de una pata', CLIENTE, 'consejo_medico'],
    ['tiene tos', ADMIN, 'consejo_medico'],
    // servicios, ubicación, veterinarios
    ['¿Cuánto cuesta?', CLIENTE, 'servicios_clinica'],
    ['¿CUÁNTO cuesta la consulta?', CLIENTE, 'servicios_clinica'],
    ['precios', VET, 'servicios_clinica'],
    ['¿Qué servicios ofrecen?', CLIENTE, 'servicios_clinica'],
    ['catálogo', SUPER, 'servicios_clinica'],
    ['¿Cuál es la dirección?', CLIENTE, 'ubicacion_clinica'],
    ['¿Dónde queda?', CLIENTE, 'ubicacion_clinica'],
    ['teléfono', ADMIN, 'ubicacion_clinica'],
    ['¿Cómo llego?', CLIENTE, 'ubicacion_clinica'],
    ['¿Quién atiende?', CLIENTE, 'veterinarios_clinica'],
    ['veterinarios', CLIENTE, 'veterinarios_clinica'],
    ['los doctores', VET, 'veterinarios_clinica'],
    // mascotas y citas propias
    ['mis mascotas', CLIENTE, 'mis_mascotas'],
    ['mi mascota', CLIENTE, 'mis_mascotas'],
    ['mis mascotas', VET, 'no_entendido'],
    ['mis mascotas', ADMIN, 'no_entendido'],
    ['mis mascotas', SUPER, 'no_entendido'],
    ['¿Cuál es mi próxima cita?', CLIENTE, 'proxima_cita'],
    ['mi próxima cita', VET, 'proxima_cita'],
    ['agenda de hoy', ADMIN, 'proxima_cita'],
    ['mis citas', CLIENTE, 'proxima_cita'],
    ['mi próxima cita', SUPER, 'no_entendido'],
    // nada que ver
    ['xyzzy', CLIENTE, 'no_entendido'],
    ['qwerty asdf', VET, 'no_entendido'],
    ['el partido de ayer estuvo bueno', ADMIN, 'no_entendido'],
  ];

  it('hay al menos 40 casos', () => {
    expect(CASOS.length).toBeGreaterThanOrEqual(40);
  });

  it.each(CASOS)('«%s» (%s) -> %s', (texto, rol, esperado) => {
    expect(clasificar(texto, rol).intencion).toBe(esperado);
  });

  it('devuelve { intencion, puntuacion } con las puntuaciones del plan', () => {
    expect(clasificar('hola', CLIENTE)).toEqual({ intencion: 'saludo', puntuacion: 0.5 });
    expect(clasificar('xyzzy', CLIENTE)).toEqual({ intencion: 'no_entendido', puntuacion: 0 });
    expect(clasificar('mis mascotas', CLIENTE)).toEqual({ intencion: 'mis_mascotas', puntuacion: 3 }); // frase (2) + raíz (1)
    expect(clasificar('mi próxima cita', CLIENTE).puntuacion).toBe(2); // solo la frase «proxima cita»
  });

  it('una raíz suma una sola vez aunque aparezca repetida o con varias formas', () => {
    expect(clasificar('reservar reservar reservar', CLIENTE).puntuacion).toBe(1);
    expect(clasificar('cancelar cancelo cancelación', CLIENTE).puntuacion).toBe(3);
  });

  it('un token coincide con una raíz de 4+ letras por prefijo, pero con una de 3 letras solo por igualdad', () => {
    expect(clasificar('cancelación', CLIENTE).intencion).toBe('cancelar_cita'); // «cancel» es prefijo
    expect(clasificar('tos', CLIENTE).intencion).toBe('consejo_medico'); // «tos» exacta
    expect(clasificar('tostada', CLIENTE).intencion).toBe('no_entendido'); // «tos» NO es prefijo
  });

  it('las frases exigen palabras completas', () => {
    expect(clasificar('historia clinica', SUPER).intencion).toBe('historia_clinica');
    expect(clasificar('historias clinicas', SUPER).intencion).toBe('no_entendido');
    expect(clasificar('mi cita', CLIENTE).intencion).toBe('proxima_cita');
    expect(clasificar('amicita', CLIENTE).intencion).toBe('no_entendido');
  });

  it('«hola, quiero cancelar» -> cancelar_cita (la acción concreta gana al saludo)', () => {
    expect(clasificar('hola, quiero cancelar', CLIENTE).intencion).toBe('cancelar_cita');
    expect(clasificar('Hola, quiero cancelar mi cita', CLIENTE).intencion).toBe('cancelar_cita');
  });

  it('«cancelar mi cita» no se confunde con «mi cita» (próxima cita)', () => {
    expect(clasificar('¿puedo cancelar mi cita?', CLIENTE).intencion).toBe('cancelar_cita');
  });

  it('«mi perro vomita, ¿cuánto cuesta la consulta?» -> consejo_medico', () => {
    for (const rol of ROLES_TODOS) {
      expect(clasificar('mi perro vomita, ¿cuánto cuesta la consulta?', rol).intencion).toBe('consejo_medico');
    }
  });

  describe('empates: mayor puntuación, luego prioridad, luego orden del catálogo', () => {
    it('misma puntuación: gana la prioridad (consejo_medico 10 sobre reservar_cita 5, que va antes en el catálogo)', () => {
      const texto = 'quiero agendar o sacar cita, mi perro tiene fiebre';
      // reservar_cita: «agendar» (1) + frase «sacar cita» (2) = 3; consejo_medico: «fiebre» (3) = 3.
      expect(clasificar(texto, CLIENTE)).toEqual({ intencion: 'consejo_medico', puntuacion: 3 });
    });

    it('misma puntuación y distinta prioridad: la contraseña (5) gana a contacto_ayuda (3)', () => {
      expect(clasificar('tengo un problema con mi contraseña', CLIENTE)).toEqual({ intencion: 'cambiar_password', puntuacion: 1 });
    });

    it('misma puntuación y misma prioridad: gana la primera del catálogo (despedida antes que agradecimiento)', () => {
      expect(clasificar('gracias, adiós', CLIENTE)).toEqual({ intencion: 'despedida', puntuacion: 0.5 });
      expect(clasificar('adiós, gracias', CLIENTE).intencion).toBe('despedida');
    });

    it('mayor puntuación gana aunque tenga menor prioridad que otra (servicios 5 con 3 puntos frente a contacto 3 con 1)', () => {
      expect(clasificar('¿cuánto cuesta? tengo un problema', CLIENTE).intencion).toBe('servicios_clinica');
    });

    it('el umbral es inclusivo: saludo (umbral 0.5) con exactamente 0.5 puntos sí gana', () => {
      expect(clasificar('hola', CLIENTE).intencion).toBe('saludo');
    });
  });

  it('un rol desconocido (o que no es texto) no tiene ninguna intención permitida', () => {
    for (const rol of ['', 'ROOT', 'cliente', undefined, null, 7, {}]) {
      expect(clasificar('hola', rol)).toEqual({ intencion: 'no_entendido', puntuacion: 0 });
    }
  });

  it('texto que no es una cadena, vacío o solo signos -> no_entendido', () => {
    for (const texto of ['', '   ', '???', undefined, null, 42, {}, ['hola']]) {
      expect(clasificar(texto, CLIENTE)).toEqual({ intencion: 'no_entendido', puntuacion: 0 });
    }
  });

  it('solo el prefijo de 500 caracteres cuenta', () => {
    expect(clasificar(`${'x'.repeat(500)} hola`, CLIENTE).intencion).toBe('no_entendido');
    expect(clasificar(`hola ${'x'.repeat(600)}`, CLIENTE).intencion).toBe('saludo');
  });

  it('solo se analizan los primeros 60 tokens', () => {
    const relleno = Array.from({ length: 70 }, (_, i) => `zz${i}`).join(' '); // ocupa < 500 caracteres
    expect(relleno.length).toBeLessThan(500);
    expect(clasificar(`${relleno} hola`, CLIENTE).intencion).toBe('no_entendido');
    expect(clasificar(`hola ${relleno}`, CLIENTE).intencion).toBe('saludo');
  });
});

// ---------------------------------------------------------------------------
// Sugerencias
// ---------------------------------------------------------------------------

describe('sugerencias', () => {
  it('iniciales por rol (máx. 4) según el plan', () => {
    expect(SUGERENCIAS_INICIALES(CLIENTE, true)).toEqual([
      '¿Qué servicios ofrecen?', '¿Cómo reservo una cita?', '¿Cuál es mi próxima cita?', '¿Dónde están ubicados?',
    ]);
    expect(SUGERENCIAS_INICIALES(CLIENTE, false)).toEqual([
      '¿Cuál es mi próxima cita?', 'Mis mascotas', '¿Cómo busco una clínica cercana?', '¿Cómo funciona la teleconsulta?',
    ]);
    for (const rol of [ADMIN, VET]) {
      for (const hay of [true, false]) {
        expect(SUGERENCIAS_INICIALES(rol, hay)).toEqual([
          '¿Cuál es mi próxima cita?', '¿Qué servicios tenemos?', '¿Cómo funciona la teleconsulta?', '¿Cómo cambio mi contraseña?',
        ]);
      }
    }
    expect(SUGERENCIAS_INICIALES(SUPER, false)).toEqual([
      '¿Cómo se reserva una cita?', '¿Quién ve la historia clínica?', '¿Cómo cambio mi contraseña?',
    ]);
    expect(SUGERENCIAS_INICIALES('DESCONOCIDO', true)).toEqual([]);
    expect(SUGERENCIAS_INICIALES(undefined, false)).toEqual([]);
  });

  it('devuelve copias: modificar el resultado no altera el catálogo', () => {
    SUGERENCIAS_INICIALES(CLIENTE, true).push('x');
    expect(SUGERENCIAS_INICIALES(CLIENTE, true)).toHaveLength(4);
  });

  const ESPERADA = {
    '¿Qué servicios ofrecen?': 'servicios_clinica',
    '¿Cómo reservo una cita?': 'reservar_cita',
    '¿Cuál es mi próxima cita?': 'proxima_cita',
    '¿Dónde están ubicados?': 'ubicacion_clinica',
    'Mis mascotas': 'mis_mascotas',
    '¿Cómo busco una clínica cercana?': 'buscar_clinicas',
    '¿Cómo funciona la teleconsulta?': 'telemedicina',
    '¿Qué servicios tenemos?': 'servicios_clinica',
    '¿Cómo cambio mi contraseña?': 'cambiar_password',
    '¿Cómo se reserva una cita?': 'reservar_cita',
    '¿Quién ve la historia clínica?': 'historia_clinica',
    '¿Quién atiende?': 'veterinarios_clinica',
  };

  it.each(ROLES_TODOS.flatMap((rol) => [true, false].map((hay) => [rol, hay])))(
    'cada sugerencia inicial de %s (clínica: %s) se clasifica a su intención para ese rol',
    (rol, hay) => {
      for (const s of SUGERENCIAS_INICIALES(rol, hay)) {
        expect(ESPERADA[s]).toBeDefined();
        expect(clasificar(s, rol).intencion).toBe(ESPERADA[s]);
      }
    }
  );

  it('invariante: TODA sugerencia que el bot pueda dar (en cualquier respuesta) se clasifica distinta de no_entendido para ese rol', async () => {
    const mensajes = [
      ...Object.keys(ESPERADA), 'hola', 'adios', 'gracias', 'menu', 'reservar', 'cancelar', 'virtual', 'historia clinica',
      'contraseña', 'cerca', 'ayuda', 'horario', 'vomita', 'emergencia', 'servicios', 'direccion', 'veterinarios',
      'mis mascotas', 'mi cita', 'xyzzy', '',
    ];
    const f = fuentes({
      serviciosActivos: jest.fn().mockResolvedValue([{ nombre: 'Consulta', duracionMin: 30, precio: 60 }]),
      veterinariosActivos: jest.fn().mockResolvedValue([{ nombre: 'Ana' }]),
      mascotasDe: jest.fn().mockResolvedValue([{ nombre: 'Firulais', especie: 'Perro' }]),
      proximasCitas: jest.fn().mockResolvedValue([{ fechaHora: AHORA, servicio: { nombre: 'Consulta' } }]),
    });
    const vistas = new Set();
    for (const rol of ROLES_TODOS) {
      for (const clinica of [CLINICA, null]) {
        for (const texto of mensajes) {
          const r = await responder({ texto, contexto: ctx(rol, { clinica }), fuentes: f });
          verificarForma(r);
          for (const s of r.sugerencias) {
            vistas.add(s);
            expect(clasificar(s, rol).intencion).not.toBe('no_entendido');
          }
        }
        const b = await bienvenida({ contexto: ctx(rol, { clinica }) });
        for (const s of b.sugerencias) expect(clasificar(s, rol).intencion).not.toBe('no_entendido');
      }
    }
    expect(vistas.size).toBeGreaterThanOrEqual(10);
  });
});

// ---------------------------------------------------------------------------
// responder: forma, acciones y entradas hostiles
// ---------------------------------------------------------------------------

describe('responder: forma general', () => {
  it('devuelve exactamente { intencion, texto, sugerencias, acciones, clinica }', async () => {
    const r = await preguntar('hola', CLIENTE);
    verificarForma(r);
    expect(r.intencion).toBe('saludo');
    expect(r.clinica).toEqual({ slug: 'patitas-felices', nombre: 'Patitas Felices' }); // solo slug y nombre
    expect(r.sugerencias).toEqual(SUGERENCIAS_INICIALES(CLIENTE, true));
  });

  it('sin clínica en el contexto: clinica null', async () => {
    const r = await preguntar('hola', CLIENTE, { clinica: null });
    expect(r.clinica).toBeNull();
    expect(r.texto).not.toContain('Patitas');
    expect(r.sugerencias).toEqual(SUGERENCIAS_INICIALES(CLIENTE, false));
  });

  it('el saludo con clínica la nombra', async () => {
    expect((await preguntar('hola', CLIENTE)).texto).toContain('Patitas Felices');
  });

  it('menu: lista las capacidades del rol con «• »', async () => {
    const c = await preguntar('menu', CLIENTE);
    expect(c.texto).toMatch(/^Puedo ayudarte con:\n• Reservar y cancelar citas/);
    expect(c.texto.split('\n• ')).toHaveLength(6);
    const s = await preguntar('menu', SUPER);
    expect(s.texto).not.toContain('Reservar y cancelar');
    expect(s.texto.split('\n• ')).toHaveLength(5);
    for (const rol of [ADMIN, VET]) expect((await preguntar('menu', rol)).texto).toContain('próximas citas');
  });

  it('despedida y agradecimiento: textos fijos sin acciones ni sugerencias', async () => {
    expect(await preguntar('adios', CLIENTE)).toMatchObject({ intencion: 'despedida', acciones: [], sugerencias: [] });
    expect(await preguntar('gracias', CLIENTE)).toMatchObject({ intencion: 'agradecimiento', texto: '¡Con gusto!', acciones: [], sugerencias: [] });
  });

  it('no_entendido: mensaje fijo + sugerencias iniciales del rol', async () => {
    for (const rol of ROLES_TODOS) {
      const r = await preguntar('xyzzy', rol);
      expect(r).toMatchObject({ intencion: 'no_entendido', texto: expect.stringContaining('No entendí'), acciones: [] });
      expect(r.sugerencias).toEqual(SUGERENCIAS_INICIALES(rol, true));
    }
  });

  it('mis_mascotas con VETERINARIO -> no_entendido (no consulta mascotas)', async () => {
    const f = fuentes();
    const r = await preguntar('mis mascotas', VET, {}, f);
    expect(r.intencion).toBe('no_entendido');
    expect(f.mascotasDe).not.toHaveBeenCalled();
  });

  it('sin ctx ni fuentes: responder() y responder({}) no lanzan', async () => {
    expect(await responder()).toMatchObject({ intencion: 'no_entendido', sugerencias: [], acciones: [], clinica: null });
    expect(await responder({})).toMatchObject({ intencion: 'no_entendido' });
    expect(await responder({ texto: 'hola' })).toMatchObject({ intencion: 'no_entendido' }); // sin rol: nada permitido
  });

  it('un contexto mal formado se sanea (usuario, clínica sin slug/nombre y fecha inválida)', async () => {
    const f = fuentes();
    const r = await responder({
      texto: 'mi próxima cita',
      contexto: { usuario: { id: 'u', rol: CLIENTE }, clinica: { id: 'x', slug: '', nombre: '  ' }, ahora: 'ayer' },
      fuentes: f,
    });
    expect(r.intencion).toBe('proxima_cita');
    expect(r.clinica).toBeNull();
    expect(f.proximasCitas.mock.calls[0][1]).toBeInstanceOf(Date);
    expect(Number.isNaN(f.proximasCitas.mock.calls[0][1].getTime())).toBe(false);
    expect(await responder({ texto: 'hola', contexto: { usuario: null, ahora: new Date('x') } })).toMatchObject({ intencion: 'no_entendido' });
    expect(await responder({ texto: 'hola', contexto: { usuario: 'CLIENTE' } })).toMatchObject({ intencion: 'no_entendido' });
  });

  it('un texto que no es cadena se trata como vacío', async () => {
    for (const texto of [undefined, null, 42, {}, ['hola']]) {
      expect((await preguntar(texto, CLIENTE)).intencion).toBe('no_entendido');
    }
  });
});

describe('responder: entradas hostiles (nunca lanza y nunca repite la entrada)', () => {
  const HOSTILES = [
    '',
    '   ',
    '???',
    'a'.repeat(10000),
    'hola '.repeat(2000),
    '<script>alert(1)</script>',
    'hola <script>alert(1)</script>',
    '${process.env}',
    '{{7*7}}',
    '\u0000',
    'hola\u0000mundo',
    '😀🐶💥',
    'mis mascotas 😀 <b>x</b>',
    "'; DROP TABLE citas; --",
    '../../etc/passwd',
    '‮​ texto raro',
  ];

  it.each(ROLES_TODOS)('rol %s', async (rol) => {
    const f = fuentes({
      serviciosActivos: jest.fn().mockResolvedValue([{ nombre: 'Consulta', duracionMin: 30, precio: 60 }]),
    });
    for (const entrada of HOSTILES) {
      for (const clinica of [CLINICA, null]) {
        const r = await responder({ texto: entrada, contexto: ctx(rol, { clinica }), fuentes: f });
        verificarForma(r);
        const salida = JSON.stringify(r);
        const recortada = entrada.trim();
        if (recortada.length > 0) {
          expect(salida).not.toContain(recortada);
          expect(r.texto).not.toContain(recortada);
        }
        // Tampoco repite fragmentos peligrosos.
        for (const fragmento of ['<script>', '${process.env}', '{{7*7}}', 'DROP TABLE', '<b>', '\u0000', '😀']) {
          expect(salida).not.toContain(fragmento);
        }
      }
    }
  });

  it('10 000 caracteres: se trunca y se responde rápido', async () => {
    const inicio = Date.now();
    const r = await preguntar('hola '.repeat(2000), CLIENTE);
    expect(r.intencion).toBe('saludo');
    expect(Date.now() - inicio).toBeLessThan(500);
  });

  it('el texto del usuario no pasa a las fuentes (solo ids y fecha del contexto)', async () => {
    const f = fuentes();
    await preguntar('servicios <script>x</script>', CLIENTE, {}, f);
    expect(f.serviciosActivos.mock.calls).toEqual([[CLINICA.id]]);
  });
});

describe('acciones: solo rutas de la lista blanca generadas por rutas(ctx)', () => {
  const MENSAJES = [
    'hola', 'menu', 'reservar', 'cancelar', 'virtual', 'historia clinica', 'contraseña', 'cerca', 'ayuda', 'horario',
    'vomita', 'urgencia', 'servicios', 'direccion', 'veterinarios', 'mis mascotas', 'mi cita', 'xyzzy',
  ];

  it.each(ROLES_TODOS.flatMap((rol) => [CLINICA, null].map((clinica) => [rol, clinica ? 'con clínica' : 'sin clínica', clinica])))(
    '%s %s: ≤4 sugerencias, ≤3 acciones y rutas permitidas',
    async (rol, _etiqueta, clinica) => {
      const f = fuentes({
        serviciosActivos: jest.fn().mockResolvedValue([{ nombre: 'Consulta', duracionMin: 30, precio: 60 }]),
        mascotasDe: jest.fn().mockResolvedValue([{ nombre: 'Firulais', especie: 'Perro' }]),
      });
      for (const texto of MENSAJES) {
        const r = await responder({ texto, contexto: ctx(rol, { clinica }), fuentes: f });
        verificarForma(r);
        const permitidas = Object.values(rutas(ctx(rol, { clinica }))).filter(Boolean);
        for (const a of r.acciones) expect(permitidas).toContain(a.ruta);
      }
    }
  );

  it('rutas(ctx): reservar usa el slug de la clínica o «/»; cuenta y panel según el rol; null si no aplica', () => {
    expect(rutasDe(CLIENTE, CLINICA)).toEqual({
      buscar: '/',
      reservar: '/c/patitas-felices/reservar',
      citas: '/cuenta/citas',
      mascotas: '/cuenta/mascotas',
      password: '/cuenta/password',
    });
    expect(rutasDe(CLIENTE, null).reservar).toBe('/');
    for (const rol of [ADMIN, VET]) {
      expect(rutasDe(rol, null)).toEqual({
        buscar: '/', reservar: '/', citas: '/panel/citas', mascotas: null, password: '/panel/password',
      });
    }
    expect(rutasDe(SUPER, CLINICA)).toEqual({
      buscar: '/', reservar: '/c/patitas-felices/reservar', citas: null, mascotas: null, password: null,
    });
    expect(rutasDe('', null)).toEqual({ buscar: '/', reservar: '/', citas: null, mascotas: null, password: null });
  });

  it('un slug con caracteres raros nunca llega a una ruta (cae a «/»)', () => {
    for (const slug of ['../admin', 'Mal Slug', 'a/b', 'a?x=1', '//evil.com', 'javascript:alert(1)', 'a--', '-a']) {
      const ruta = rutasDe(CLIENTE, { ...CLINICA, slug }).reservar;
      expect(ruta).toBe('/');
    }
    expect(rutasDe(CLIENTE, { ...CLINICA, slug: 'a-b-1' }).reservar).toBe('/c/a-b-1/reservar');
  });

  it('acciones concretas: etiquetas y rutas por intención y rol', async () => {
    expect((await preguntar('reservar', CLIENTE)).acciones).toEqual([{ etiqueta: 'Reservar una cita', ruta: '/c/patitas-felices/reservar' }]);
    expect((await preguntar('reservar', CLIENTE, { clinica: null })).acciones).toEqual([{ etiqueta: 'Buscar clínicas', ruta: '/' }]);
    expect((await preguntar('cancelar', CLIENTE)).acciones).toEqual([{ etiqueta: 'Ver mis citas', ruta: '/cuenta/citas' }]);
    expect((await preguntar('cancelar', VET)).acciones).toEqual([{ etiqueta: 'Ver las citas', ruta: '/panel/citas' }]);
    expect((await preguntar('contraseña', CLIENTE)).acciones).toEqual([{ etiqueta: 'Cambiar contraseña', ruta: '/cuenta/password' }]);
    expect((await preguntar('contraseña', ADMIN)).acciones).toEqual([{ etiqueta: 'Cambiar contraseña', ruta: '/panel/password' }]);
    expect((await preguntar('contraseña', SUPER)).acciones).toEqual([]); // no hay pantalla para el super admin
    expect((await preguntar('historial', CLIENTE)).acciones).toEqual([{ etiqueta: 'Ver mis mascotas', ruta: '/cuenta/mascotas' }]);
    expect((await preguntar('historial', VET)).acciones).toEqual([]);
    expect((await preguntar('mapa', CLIENTE)).acciones).toEqual([{ etiqueta: 'Buscar clínicas', ruta: '/' }]);
    expect((await preguntar('virtual', SUPER)).acciones).toEqual([]);
    expect((await preguntar('virtual', CLIENTE)).acciones).toEqual([{ etiqueta: 'Ver mis citas', ruta: '/cuenta/citas' }]);
  });
});

// ---------------------------------------------------------------------------
// Intenciones estáticas con datos reales de las reglas
// ---------------------------------------------------------------------------

describe('respuestas con los datos reales de las reglas de negocio', () => {
  it('reservar_cita: pasos, antelación y máximo de días importados de cita.rules', async () => {
    const r = await preguntar('quiero reservar', CLIENTE);
    expect(r.texto).toContain(`${ANTELACION_MINIMA_MIN} minutos`);
    expect(r.texto).toContain(`${MAX_DIAS_ADELANTE} días`);
    expect(r.texto).toContain('Patitas Felices');
    expect(r.texto.startsWith('Para solicitar una cita:')).toBe(true);
    expect(r.texto).toContain('\n• Envía la solicitud: la clínica la confirmará');
    expect(r.texto).not.toContain('Confirma la reserva');
    expect(r.sugerencias).toEqual(['¿Qué servicios ofrecen?', '¿Quién atiende?']);
    const sin = await preguntar('quiero reservar', CLIENTE, { clinica: null });
    expect(sin.texto).toContain('Busca tu clínica desde el inicio');
    expect(sin.sugerencias).toEqual(['¿Cómo busco una clínica cercana?']);
  });

  it('telemedicina: modalidad VIRTUAL, sala desde 15 min antes y enlace con la cita EN CURSO', async () => {
    const r = await preguntar('teleconsulta', CLIENTE);
    expect(r.texto).toContain('VIRTUAL');
    expect(r.texto).toContain(`${VENTANA_INICIO_VIRTUAL_MIN} minutos antes`);
    expect(r.texto).toContain('EN CURSO');
    expect(r.sugerencias).toEqual(['¿Cómo reservo una cita?']);
    expect((await preguntar('teleconsulta', CLIENTE, { clinica: null })).sugerencias).toEqual([]);
  });

  it('historia_clinica: quién la ve, super admin no y 72 h de edición (de historia.rules)', async () => {
    const r = await preguntar('historia clinica', SUPER);
    expect(r.texto).toContain('solo en las citas COMPLETADAS');
    expect(r.texto).toContain('personal de la clínica');
    expect(r.texto).toContain('super administrador no tiene acceso');
    expect(r.texto).toContain(`${VENTANA_EDICION_HORAS} horas`);
    expect(VENTANA_EDICION_HORAS).toBe(72);
  });

  it('cancelar_cita: texto distinto para el cliente y para el personal', async () => {
    expect((await preguntar('cancelar', CLIENTE)).texto).toContain('«Mis citas»');
    expect((await preguntar('cancelar', ADMIN)).texto).toContain('en tu panel');
    expect((await preguntar('cancelar', VET)).texto).toContain('antes de la hora de inicio');
    // El personal ya no cancela una solicitud pendiente: la acepta o la rechaza desde «Solicitudes».
    expect((await preguntar('cancelar', VET)).texto).toContain('«Solicitudes»');
    expect((await preguntar('cancelar', CLIENTE)).texto).toContain('pendiente o confirmada');
  });

  it('cambiar_password y buscar_clinicas', async () => {
    expect((await preguntar('contraseña', CLIENTE)).texto).toContain('mínimo 8 caracteres');
    expect((await preguntar('buscar clinica', CLIENTE, { clinica: null })).texto).toContain('página de inicio');
  });

  it('contacto_ayuda: teléfono con clínica, aviso sin teléfono y sin clínica; nunca promete chat humano', async () => {
    const con = await preguntar('hablar con una persona', CLIENTE);
    expect(con.texto).toContain('no hay chat con personas');
    expect(con.texto).toContain('llama a Patitas Felices al +51 999 111 222');
    const sinTel = await preguntar('soporte', CLIENTE, { clinica: { ...CLINICA, telefono: null } });
    expect(sinTel.texto).toContain('todavía no ha publicado un teléfono');
    const sinClinica = await preguntar('soporte', CLIENTE, { clinica: null });
    expect(sinClinica.texto).toContain('Abre la página de tu clínica');
    expect(sinClinica.acciones).toEqual([{ etiqueta: 'Buscar clínicas', ruta: '/' }]);
  });

  it('horario_atencion: huecos libres al reservar y teléfono (no existe columna de horario)', async () => {
    const con = await preguntar('horario', CLIENTE);
    expect(con.texto).toContain('huecos libres');
    expect(con.texto).toContain('+51 999 111 222');
    expect(con.acciones).toEqual([{ etiqueta: 'Reservar una cita', ruta: '/c/patitas-felices/reservar' }]);
    for (const clinica of [null, { ...CLINICA, telefono: '' }]) {
      const sin = await preguntar('horario', CLIENTE, { clinica });
      expect(sin.texto).toContain('huecos libres');
      expect(sin.texto).toContain('no tenemos el horario');
    }
  });
});

describe('consejo_medico', () => {
  it('lleva el descargo fijo, la acción de reservar y NO da consejos ni medicación', async () => {
    for (const rol of ROLES_TODOS) {
      const r = await preguntar('mi perro vomita', rol);
      expect(r.intencion).toBe('consejo_medico');
      expect(r.texto).toContain(DESCARGO_MEDICO);
      expect(r.texto).toContain('No puedo dar diagnósticos ni indicar medicamentos');
      expect(r.acciones).toEqual([{ etiqueta: 'Reservar una cita', ruta: '/c/patitas-felices/reservar' }]);
      expect(r.texto).not.toMatch(/mg\b|ml\b|tomar|dale/i);
    }
  });

  it('sin palabra de urgencia no manda llamar', async () => {
    expect((await preguntar('mi perro vomita', CLIENTE)).texto).not.toMatch(/llama ya|emergencia/i);
  });

  it.each(['emergencia', 'urgencia', 'envenenado', 'intoxicado', 'convulsiona'])(
    'palabra de urgencia «%s» con teléfono: «llama ya al {telefono}»',
    async (palabra) => {
      const r = await preguntar(`mi perro está ${palabra}`, CLIENTE);
      expect(r.intencion).toBe('consejo_medico');
      expect(r.texto).toContain('Si es una emergencia, llama ya al +51 999 111 222.');
    }
  );

  it('urgencia sin clínica o sin teléfono: acude de inmediato a una clínica', async () => {
    for (const clinica of [null, { ...CLINICA, telefono: null }]) {
      const r = await preguntar('es una emergencia', CLIENTE, { clinica });
      expect(r.texto).toContain('acude de inmediato a una clínica veterinaria');
      expect(r.texto).not.toContain('llama ya');
    }
  });
});

// ---------------------------------------------------------------------------
// Intenciones dinámicas (con stubs)
// ---------------------------------------------------------------------------

describe('servicios_clinica', () => {
  it('lista «• Nombre — 30 min — S/ 60.00» aceptando Decimal, número y string; precio null -> «precio a consultar»', async () => {
    const f = fuentes({
      serviciosActivos: jest.fn().mockResolvedValue([
        { nombre: 'Consulta general', duracionMin: 30, precio: new DecimalFalso(60) },
        { nombre: 'Vacuna', duracionMin: 15, precio: 45.5 },
        { nombre: 'Baño', duracionMin: 45, precio: '80' },
        { nombre: 'Desparasitación', duracionMin: 10, precio: null },
        { nombre: 'Sin precio definido', duracionMin: 20 },
        { nombre: 'Precio vacío', duracionMin: 20, precio: '' },
        { nombre: 'Precio raro', duracionMin: 20, precio: 'abc' },
      ]),
    });
    const r = await preguntar('¿Qué servicios ofrecen?', CLIENTE, {}, f);

    expect(f.serviciosActivos).toHaveBeenCalledTimes(1);
    expect(f.serviciosActivos).toHaveBeenCalledWith('clinica-1');
    expect(r.intencion).toBe('servicios_clinica');
    expect(r.texto).toBe(
      [
        'Servicios de Patitas Felices:',
        '• Consulta general — 30 min — S/ 60.00',
        '• Vacuna — 15 min — S/ 45.50',
        '• Baño — 45 min — S/ 80.00',
        '• Desparasitación — 10 min — precio a consultar',
        '• Sin precio definido — 20 min — precio a consultar',
        '• Precio vacío — 20 min — precio a consultar',
        '• Precio raro — 20 min — precio a consultar',
      ].join('\n')
    );
    expect(r.acciones).toEqual([{ etiqueta: 'Reservar una cita', ruta: '/c/patitas-felices/reservar' }]);
    expect(r.sugerencias).toEqual(['¿Cómo reservo una cita?']);
  });

  it('tolera datos incompletos: sin nombre, sin duración o con duración inválida', async () => {
    const f = fuentes({
      serviciosActivos: jest.fn().mockResolvedValue([{ precio: 10 }, { nombre: '  Rayos X  ', duracionMin: 'x', precio: 5 }, { nombre: 'Cero', duracionMin: 0, precio: 1 }, null]),
    });
    const r = await preguntar('servicios', CLIENTE, {}, f);
    expect(r.texto).toBe('Servicios de Patitas Felices:\n• Servicio — S/ 10.00\n• Rayos X — S/ 5.00\n• Cero — S/ 1.00\n• Servicio — precio a consultar');
  });

  it('lista vacía -> mensaje amable sin acciones', async () => {
    const r = await preguntar('servicios', CLIENTE);
    expect(r.texto).toBe('Patitas Felices todavía no tiene servicios publicados.');
    expect(r.acciones).toEqual([]);
  });

  it('una lista larga se corta en 10 con «• y N más»', async () => {
    const muchos = Array.from({ length: MAX_ITEMS_LISTA + 3 }, (_, i) => ({ nombre: `S${i}`, duracionMin: 5, precio: 1 }));
    const r = await preguntar('servicios', CLIENTE, {}, fuentes({ serviciosActivos: jest.fn().mockResolvedValue(muchos) }));
    expect(r.texto.split('\n• ')).toHaveLength(MAX_ITEMS_LISTA + 2);
    expect(r.texto.endsWith('\n• y 3 más')).toBe(true);
    expect(r.texto).not.toContain('S10');
  });

  it('sin clínica: «Abre la página de una clínica para consultarlo» con acción «/» y sin consultar la fuente', async () => {
    const f = fuentes();
    for (const rol of ROLES_TODOS) {
      const r = await preguntar('¿Cuánto cuesta?', rol, { clinica: null }, f);
      expect(r).toMatchObject({ intencion: 'servicios_clinica', texto: NECESITA_CLINICA, clinica: null });
      expect(r.acciones).toEqual([{ etiqueta: 'Buscar clínicas', ruta: '/' }]);
      expect(r.sugerencias).toEqual(SUGERENCIAS_INICIALES(rol, false));
    }
    expect(f.serviciosActivos).not.toHaveBeenCalled();
  });

  it('una fuente ausente o que no devuelve un arreglo cuenta como lista vacía', async () => {
    const sinFuente = await responder({ texto: 'servicios', contexto: ctx(CLIENTE), fuentes: {} });
    expect(sinFuente.texto).toContain('todavía no tiene servicios');
    const sinNada = await responder({ texto: 'servicios', contexto: ctx(CLIENTE) });
    expect(sinNada.texto).toContain('todavía no tiene servicios');
    const noArreglo = await preguntar('servicios', CLIENTE, {}, fuentes({ serviciosActivos: jest.fn().mockResolvedValue({ nombre: 'x' }) }));
    expect(noArreglo.texto).toContain('todavía no tiene servicios');
  });

  it('si la fuente lanza, el error se propaga (el servicio lo responde como ERROR_INTERNO)', async () => {
    const error = new Error('BD caída');
    const f = fuentes({ serviciosActivos: jest.fn().mockRejectedValue(error) });
    await expect(preguntar('servicios', CLIENTE, {}, f)).rejects.toBe(error);
  });
});

describe('ubicacion_clinica', () => {
  it('muestra nombre, dirección y teléfono', async () => {
    const r = await preguntar('¿Dónde queda?', CLIENTE);
    expect(r.texto).toBe('Patitas Felices:\n• Dirección: Av. Los Olivos 123\n• Teléfono: +51 999 111 222');
  });

  it('dirección o teléfono ausentes -> «no registrada/o»', async () => {
    const r = await preguntar('dirección', CLIENTE, { clinica: { ...CLINICA, direccion: null, telefono: '' } });
    expect(r.texto).toBe('Patitas Felices:\n• Dirección: no registrada\n• Teléfono: no registrado');
  });

  it('sin clínica pide abrir la página de una', async () => {
    const r = await preguntar('dirección', VET, { clinica: null });
    expect(r).toMatchObject({ intencion: 'ubicacion_clinica', texto: NECESITA_CLINICA });
  });
});

describe('veterinarios_clinica', () => {
  it('lista los nombres de los veterinarios activos de la clínica del contexto', async () => {
    const f = fuentes({ veterinariosActivos: jest.fn().mockResolvedValue([{ id: 'v1', nombre: 'Dra. Ana' }, { id: 'v2', nombre: 'Dr. Luis' }, { id: 'v3' }]) });
    const r = await preguntar('¿Quién atiende?', CLIENTE, {}, f);
    expect(f.veterinariosActivos).toHaveBeenCalledWith('clinica-1');
    expect(r.texto).toBe('Veterinarios de Patitas Felices:\n• Dra. Ana\n• Dr. Luis'); // sin nombre: se omite
    expect(r.acciones).toEqual([{ etiqueta: 'Reservar una cita', ruta: '/c/patitas-felices/reservar' }]);
  });

  it('lista vacía o sin nombres -> mensaje amable', async () => {
    expect((await preguntar('veterinarios', CLIENTE)).texto).toBe('Patitas Felices todavía no tiene veterinarios publicados.');
    const f = fuentes({ veterinariosActivos: jest.fn().mockResolvedValue([{ id: 'v3' }]) });
    expect((await preguntar('veterinarios', CLIENTE, {}, f)).texto).toContain('todavía no tiene veterinarios');
  });

  it('sin clínica pide abrir la página de una; una fuente que lanza propaga el error', async () => {
    expect((await preguntar('veterinarios', CLIENTE, { clinica: null })).texto).toBe(NECESITA_CLINICA);
    const error = new Error('fallo');
    await expect(preguntar('veterinarios', CLIENTE, {}, fuentes({ veterinariosActivos: jest.fn().mockRejectedValue(error) }))).rejects.toBe(error);
  });
});

describe('mis_mascotas (solo CLIENTE)', () => {
  it('lista nombre y especie de cada mascota del usuario del contexto, con acción a «Mis mascotas»', async () => {
    const f = fuentes({
      mascotasDe: jest.fn().mockResolvedValue([{ nombre: 'Firulais', especie: 'Perro' }, { nombre: 'Michi', especie: ' Gato ' }, { nombre: 'Sin especie' }, {}]),
    });
    const r = await preguntar('mis mascotas', CLIENTE, {}, f);
    expect(f.mascotasDe).toHaveBeenCalledWith('usuario-CLIENTE');
    expect(r.intencion).toBe('mis_mascotas');
    expect(r.texto).toBe('Tus mascotas:\n• Firulais — Perro\n• Michi — Gato\n• Sin especie\n• Mascota');
    expect(r.acciones).toEqual([{ etiqueta: 'Ver mis mascotas', ruta: '/cuenta/mascotas' }]);
  });

  it('sin mascotas: invita a añadirlas', async () => {
    const r = await preguntar('mis mascotas', CLIENTE);
    expect(r.texto).toContain('Todavía no tienes mascotas registradas');
    expect(r.acciones).toEqual([{ etiqueta: 'Ver mis mascotas', ruta: '/cuenta/mascotas' }]);
  });

  it('funciona también sin clínica en el contexto', async () => {
    const f = fuentes({ mascotasDe: jest.fn().mockResolvedValue([{ nombre: 'Rex', especie: 'Perro' }]) });
    const r = await preguntar('mis mascotas', CLIENTE, { clinica: null }, f);
    expect(r.texto).toContain('Rex — Perro');
    expect(r.clinica).toBeNull();
  });

  it('una fuente que lanza propaga el error', async () => {
    const error = new Error('fallo');
    await expect(preguntar('mis mascotas', CLIENTE, {}, fuentes({ mascotasDe: jest.fn().mockRejectedValue(error) }))).rejects.toBe(error);
  });
});

describe('proxima_cita', () => {
  const cita = (o = {}) => ({
    fechaHora: new Date('2026-11-19T15:30:00.000Z'), // 10:30 a. m. en Lima
    estado: 'CONFIRMADA',
    modalidad: 'PRESENCIAL',
    servicio: { nombre: 'Consulta general' },
    mascota: { nombre: 'Firulais' },
    veterinario: { nombre: 'Dra. Ana' },
    ...o,
  });

  it('CLIENTE: su próxima cita (solo la primera) con fecha en la zona horaria configurada', async () => {
    const f = fuentes({ proximasCitas: jest.fn().mockResolvedValue([cita(), cita({ servicio: { nombre: 'Otra' } })]) });
    const contexto = ctx(CLIENTE);
    const r = await responder({ texto: '¿Cuál es mi próxima cita?', contexto, fuentes: f });

    expect(f.proximasCitas).toHaveBeenCalledWith(contexto.usuario, AHORA);
    expect(r.intencion).toBe('proxima_cita');
    expect(r.texto).toMatch(/^Tu próxima cita:\n• 19 nov\. 2026, 10:30\s[ap]\.\sm\. — Consulta general — Firulais — Dra\. Ana$/);
    expect(r.texto).not.toContain('Otra');
    expect(r.acciones).toEqual([{ etiqueta: 'Ver mis citas', ruta: '/cuenta/citas' }]);
  });

  it('la fecha se escribe con Intl es-PE en CHAT_ZONA_HORARIA (America/Lima, UTC-5), no en UTC', () => {
    const esperado = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'medium', timeStyle: 'short' });
    for (const iso of ['2026-11-18T15:00:00.000Z', '2026-11-19T03:00:00.000Z', '2026-01-01T04:59:00.000Z']) {
      expect(formatearFecha(new Date(iso))).toBe(esperado.format(new Date(iso)));
    }
    expect(formatearFecha(new Date('2026-11-19T03:00:00.000Z'))).toMatch(/^18 nov\. 2026, 10:00\sp\.\sm\.$/); // sigue siendo 18 en Lima
    expect(formatearFecha('2026-11-18T15:00:00.000Z')).toBe(esperado.format(new Date('2026-11-18T15:00:00.000Z'))); // acepta ISO
  });

  it('una fecha inválida o ausente se muestra como «fecha por confirmar»', () => {
    for (const v of ['no es fecha', undefined, null, NaN, new Date('x')]) expect(formatearFecha(v)).toBe('fecha por confirmar');
  });

  it('marca las citas virtuales y tolera datos incompletos', async () => {
    const f = fuentes({ proximasCitas: jest.fn().mockResolvedValue([cita({ modalidad: 'VIRTUAL', veterinario: null, mascota: undefined, servicio: { nombre: '' } })]) });
    const r = await preguntar('mi cita', CLIENTE, {}, f);
    expect(r.texto).toMatch(/^Tu próxima cita:\n• 19 nov\. 2026, 10:30\s[ap]\.\sm\. — virtual$/);
    const rota = await preguntar('mi cita', CLIENTE, {}, fuentes({ proximasCitas: jest.fn().mockResolvedValue([{}]) }));
    expect(rota.texto).toBe('Tu próxima cita:\n• fecha por confirmar');
  });

  it('una solicitud PENDIENTE se indica como «pendiente de confirmación»; una CONFIRMADA no', async () => {
    const f = fuentes({ proximasCitas: jest.fn().mockResolvedValue([cita({ estado: 'PENDIENTE' })]) });
    expect((await preguntar('mi cita', CLIENTE, {}, f)).texto).toMatch(/Dra\. Ana — pendiente de confirmación$/);
    const g = fuentes({ proximasCitas: jest.fn().mockResolvedValue([cita({ estado: 'CONFIRMADA' })]) });
    expect((await preguntar('mi cita', CLIENTE, {}, g)).texto).not.toContain('pendiente');
  });

  it('CLIENTE sin citas: lo invita a reservar', async () => {
    const r = await preguntar('mis citas', CLIENTE);
    expect(r.texto).toBe('No tienes citas próximas. Puedes reservar una desde la página de una clínica.');
    expect(r.acciones).toEqual([{ etiqueta: 'Reservar una cita', ruta: '/c/patitas-felices/reservar' }]);
    expect((await preguntar('mis citas', CLIENTE, { clinica: null })).acciones).toEqual([{ etiqueta: 'Buscar clínicas', ruta: '/' }]);
  });

  it('VETERINARIO: hasta 5 citas suyas (sin repetir el nombre del veterinario)', async () => {
    const siete = Array.from({ length: 7 }, (_, i) => cita({ servicio: { nombre: `Servicio ${i}` }, mascota: { nombre: `Mascota ${i}` } }));
    const f = fuentes({ proximasCitas: jest.fn().mockResolvedValue(siete) });
    const contexto = ctx(VET);
    const r = await responder({ texto: 'agenda de hoy', contexto, fuentes: f });

    expect(f.proximasCitas).toHaveBeenCalledWith(contexto.usuario, AHORA);
    expect(r.texto.startsWith(`Próximas citas tuyas (${DIAS_PROXIMAS_CITAS_PERSONAL} días):`)).toBe(true);
    expect(r.texto.split('\n• ')).toHaveLength(MAX_PROXIMAS_CITAS_PERSONAL + 1);
    expect(r.texto).toContain('Servicio 4 — Mascota 4');
    expect(r.texto).not.toContain('Servicio 5');
    expect(r.texto).not.toContain('Dra. Ana');
    expect(r.acciones).toEqual([{ etiqueta: 'Ver las citas', ruta: '/panel/citas' }]);
  });

  it('ADMIN_CLINICA: las citas de la clínica, con el veterinario de cada una', async () => {
    const f = fuentes({ proximasCitas: jest.fn().mockResolvedValue([cita(), cita({ modalidad: 'VIRTUAL', veterinario: { nombre: 'Dr. Luis' } })]) });
    const r = await preguntar('próxima cita', ADMIN, {}, f);
    expect(r.texto.startsWith('Próximas citas de la clínica Patitas Felices (7 días):')).toBe(true);
    expect(r.texto).toContain('Firulais — Dra. Ana');
    expect(r.texto).toContain('Dr. Luis — virtual');
    const sinClinica = await preguntar('próxima cita', ADMIN, { clinica: null }, f);
    expect(sinClinica.texto.startsWith('Próximas citas de tu clínica (7 días):')).toBe(true);
  });

  it('el personal sin citas: «No hay citas en los próximos 7 días»', async () => {
    for (const rol of [ADMIN, VET]) {
      const r = await preguntar('mis citas', rol);
      expect(r.texto).toBe('No hay citas en los próximos 7 días.');
      expect(r.acciones).toEqual([{ etiqueta: 'Ver las citas', ruta: '/panel/citas' }]);
    }
  });

  it('SUPER_ADMIN no tiene esta intención (no consulta citas)', async () => {
    const f = fuentes();
    expect((await preguntar('mi próxima cita', SUPER, {}, f)).intencion).toBe('no_entendido');
    expect(f.proximasCitas).not.toHaveBeenCalled();
  });

  it('una fuente que lanza propaga el error', async () => {
    const error = new Error('fallo');
    await expect(preguntar('mis citas', CLIENTE, {}, fuentes({ proximasCitas: jest.fn().mockRejectedValue(error) }))).rejects.toBe(error);
  });
});

describe('formatearPrecio', () => {
  it.each([
    [60, 'S/ 60.00'],
    [0, 'S/ 0.00'],
    ['45.5', 'S/ 45.50'],
    [new DecimalFalso(12.3), 'S/ 12.30'],
    [null, 'precio a consultar'],
    [undefined, 'precio a consultar'],
    ['', 'precio a consultar'],
    ['gratis', 'precio a consultar'],
    [NaN, 'precio a consultar'],
  ])('%p -> %s', (precio, esperado) => {
    expect(formatearPrecio(precio)).toBe(esperado);
  });
});

// ---------------------------------------------------------------------------
// bienvenida
// ---------------------------------------------------------------------------

describe('bienvenida', () => {
  it.each(ROLES_TODOS.flatMap((rol) => [true, false].map((hay) => [rol, hay])))('%s con clínica: %s', async (rol, hay) => {
    const r = await bienvenida({ contexto: ctx(rol, { clinica: hay ? CLINICA : null }) });
    verificarForma(r);
    expect(r.intencion).toBe('bienvenida');
    expect(r.sugerencias).toEqual(SUGERENCIAS_INICIALES(rol, hay));
    expect(r.acciones).toEqual([]);
    if (hay) {
      expect(r.texto).toContain('Patitas Felices');
      expect(r.clinica).toEqual({ slug: 'patitas-felices', nombre: 'Patitas Felices' });
    } else {
      expect(r.texto).toContain('Clinipet');
      expect(r.clinica).toBeNull();
    }
  });

  it('no consulta ninguna fuente y no lanza con un contexto ausente o rol desconocido', async () => {
    expect(await bienvenida()).toMatchObject({ intencion: 'bienvenida', sugerencias: [], clinica: null });
    expect(await bienvenida({})).toMatchObject({ intencion: 'bienvenida' });
    expect(await bienvenida({ contexto: ctx('ROOT') })).toMatchObject({ intencion: 'bienvenida', sugerencias: [] });
  });
});

// ---------------------------------------------------------------------------
// Garantías del ensamblado con un catálogo sintético (umbral, acciones hostiles, sugerencias)
// ---------------------------------------------------------------------------

describe('ensamblado de la respuesta (catálogo sintético)', () => {
  let motor;

  beforeEach(() => {
    jest.isolateModules(() => {
      jest.doMock('../../src/modules/chatbot/intenciones', () => {
        const real = jest.requireActual('../../src/modules/chatbot/intenciones');
        const def = (o) =>
          Object.freeze({ roles: Object.freeze([...ROLES_TODOS]), requiereClinica: false, prioridad: 5, umbral: 1, frases: [], palabras: {}, fallback: false, ...o });
        return {
          ...real,
          INTENCIONES: Object.freeze([
            def({ id: 'alfa', umbral: 2, palabras: { alfa: 1 }, responder: async () => ({ texto: 'alfa' }) }),
            def({ id: 'beta', umbral: 2, palabras: { beta: 2 }, responder: async () => ({ texto: 'beta' }) }),
            def({
              id: 'hostil',
              palabras: { hostil: 1 },
              responder: async () => ({
                texto: 'hostil',
                // claves repetidas, de prototipo, inexistentes o que no aplican al rol: ninguna ruta se inventa
                acciones: ['reservar', 'reservar', 'constructor', '__proto__', 'toString', 'inexistente', 'citas', 'buscar', 'mascotas', 'password'],
                sugerencias: ['a', 'a', 'b', 'c', 'd', 'e', 'f'],
              }),
            }),
            def({ id: 'no_entendido', roles: ROLES_TODOS, prioridad: 0, fallback: true, responder: async () => ({ texto: 'nada' }) }),
          ]),
        };
      });
      motor = require('../../src/modules/chatbot/motor');
    });
  });

  afterEach(() => {
    jest.dontMock('../../src/modules/chatbot/intenciones');
  });

  it('bajo el umbral -> no_entendido; con puntuación igual al umbral gana (>=, no >)', () => {
    expect(motor.clasificar('alfa', CLIENTE)).toEqual({ intencion: 'no_entendido', puntuacion: 0 });
    expect(motor.clasificar('beta', CLIENTE)).toEqual({ intencion: 'beta', puntuacion: 2 });
  });

  it('claves de acción repetidas, de prototipo o desconocidas se descartan y se respeta el máximo de 3', async () => {
    const r = await motor.responder({ texto: 'hostil', contexto: ctx(CLIENTE), fuentes: {} });
    expect(r.acciones.map((a) => a.ruta)).toEqual(['/c/patitas-felices/reservar', '/cuenta/citas', '/']);
    expect(r.acciones).toHaveLength(3);
  });

  it('las acciones que no aplican al rol desaparecen (SUPER_ADMIN solo conserva las generales)', async () => {
    const r = await motor.responder({ texto: 'hostil', contexto: ctx(SUPER), fuentes: {} });
    expect(r.acciones.map((a) => a.ruta)).toEqual(['/c/patitas-felices/reservar', '/']);
  });

  it('las sugerencias se deduplican y se recortan a 4', async () => {
    const r = await motor.responder({ texto: 'hostil', contexto: ctx(CLIENTE), fuentes: {} });
    expect(r.sugerencias).toEqual(['a', 'b', 'c', 'd']);
  });
});
