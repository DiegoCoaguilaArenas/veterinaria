jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Disponibilidad (horario) del veterinario de punta a punta: Express + middlewares + disponibilidad.service sobre el
// Prisma falso, y su efecto en POST /api/citas. Reloj congelado: AHORA = lunes 2030-01-14T12:00Z (07:00 en Lima).
// Zona horaria del horario: America/Lima (UTC-5). Martes 2030-01-15 09:00 Lima = 14:00Z.

const db = require('../../src/config/prisma');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearCita, crearHorario } = require('../helpers/factories');
const { congelarReloj, restaurarReloj } = require('../helpers/reloj');

const H = (hh, mm = 0) => hh * 60 + mm;
const MARTES = '2030-01-15'; // diaSemana 2
const LUNES = '2030-01-14'; // diaSemana 1
const utc = (fecha, hh, mm = 0) => `${fecha}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00.000Z`;
// Hora de Lima -> ISO UTC (Lima = UTC-5).
const lima = (fecha, hh, mm = 0) => new Date(Date.parse(utc(fecha, hh, mm)) + 5 * 3600 * 1000).toISOString();

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

const filas = () => db.$tabla('horarioVeterinario');
const obtener = (usuario, id) => api().get(`/api/disponibilidad/veterinarios/${id}`).set('Authorization', bearer(usuario));
const guardar = (usuario, id, body) => api().put(`/api/disponibilidad/veterinarios/${id}`).set('Authorization', bearer(usuario)).send(body);
const publica = (clinicaId, vetId, fecha) =>
  api().get(`/api/public/clinicas/${clinicaId}/veterinarios/${vetId}/disponibilidad${fecha === undefined ? '' : `?fecha=${fecha}`}`);

const SEMANA_BASICA = {
  semana: [
    { diaSemana: 2, inicio: '09:00', fin: '13:00' },
    { diaSemana: 2, inicio: '15:00', fin: '19:00' },
    { diaSemana: 4, inicio: '09:00', fin: '12:00' },
  ],
  excepciones: [],
};

describe('GET /api/disponibilidad/veterinarios/:id', () => {
  it('un veterinario sin nada guardado: definido false y listas vacías', async () => {
    const data = esperarExito(await obtener(esc.usuarios.adminA, esc.usuarios.vetA1.id));
    expect(data).toEqual({ veterinarioId: esc.usuarios.vetA1.id, zonaHoraria: 'America/Lima', definido: false, semana: [], excepciones: [] });
  });

  it('devuelve la semana ordenada por día y hora y las excepciones agrupadas por fecha (solo desde hoy)', async () => {
    const { A } = esc.clinicas;
    const v = esc.usuarios.vetA1.id;
    crearHorario(db, A.id, v, { diaSemana: 4, inicioMin: H(9), finMin: H(12) });
    crearHorario(db, A.id, v, { diaSemana: 2, inicioMin: H(15), finMin: H(19) });
    crearHorario(db, A.id, v, { diaSemana: 2, inicioMin: H(9), finMin: H(13) });
    crearHorario(db, A.id, v, { fecha: '2030-02-01', inicioMin: H(14), finMin: H(16) });
    crearHorario(db, A.id, v, { fecha: '2030-02-01', inicioMin: H(9), finMin: H(11) });
    crearHorario(db, A.id, v, { fecha: '2030-01-20', libre: true });
    crearHorario(db, A.id, v, { fecha: '2030-01-10', libre: true }); // pasada: no se devuelve

    const data = esperarExito(await obtener(esc.usuarios.adminA, v));

    expect(data.definido).toBe(true);
    expect(data.semana).toEqual([
      { diaSemana: 2, inicio: '09:00', fin: '13:00' },
      { diaSemana: 2, inicio: '15:00', fin: '19:00' },
      { diaSemana: 4, inicio: '09:00', fin: '12:00' },
    ]);
    expect(data.excepciones).toEqual([
      { fecha: '2030-01-20', libre: true, bloques: [] },
      { fecha: '2030-02-01', libre: false, bloques: [{ inicio: '09:00', fin: '11:00' }, { inicio: '14:00', fin: '16:00' }] },
    ]);
  });

  it('el veterinario consulta el suyo', async () => {
    crearHorario(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, { diaSemana: 1, inicioMin: H(8), finMin: H(12) });
    const data = esperarExito(await obtener(esc.usuarios.vetA1, esc.usuarios.vetA1.id));
    expect(data.semana).toEqual([{ diaSemana: 1, inicio: '08:00', fin: '12:00' }]);
  });

  it('un veterinario NO ve el horario de un compañero (403 HORARIO_AJENO)', async () => {
    esperarError(await obtener(esc.usuarios.vetA1, esc.usuarios.vetA2.id), 403, 'HORARIO_AJENO');
  });

  it('solo se devuelve el horario de la propia clínica: un veterinario de otra clínica responde 404', async () => {
    crearHorario(db, esc.clinicas.B.id, esc.usuarios.vetB1.id, { diaSemana: 1, inicioMin: H(8), finMin: H(12) });
    esperarError(await obtener(esc.usuarios.adminA, esc.usuarios.vetB1.id), 404, 'VETERINARIO_NO_ENCONTRADO');
  });

  it('el id de un usuario que no es veterinario o que no existe responde 404', async () => {
    esperarError(await obtener(esc.usuarios.adminA, esc.usuarios.adminA.id), 404, 'VETERINARIO_NO_ENCONTRADO');
    esperarError(await obtener(esc.usuarios.adminA, '0b5f8b8e-6a43-4f6e-9d51-1d1d1d1d1d1d'), 404, 'VETERINARIO_NO_ENCONTRADO');
  });

  it('un id que no es UUID da 400; sin token 401; CLIENTE y SUPER_ADMIN 403', async () => {
    esperarError(await obtener(esc.usuarios.adminA, 'no-es-uuid'), 400, 'VALIDATION_ERROR');
    esperarError(await api().get(`/api/disponibilidad/veterinarios/${esc.usuarios.vetA1.id}`), 401, 'TOKEN_INVALIDO');
    for (const rol of ['cliente1', 'superAdmin']) {
      esperarError(await obtener(esc.usuarios[rol], esc.usuarios.vetA1.id), 403, 'ROL_NO_PERMITIDO');
    }
  });

  it('un administrador de clínica suspendida no entra (403 CLINICA_SUSPENDIDA)', async () => {
    esperarError(await obtener(esc.usuarios.adminS, esc.usuarios.vetA1.id), 403, 'CLINICA_SUSPENDIDA');
  });
});

describe('PUT /api/disponibilidad/veterinarios/:id', () => {
  it('guarda la semana tipo y la devuelve tal como queda; las filas llevan la clínica del token', async () => {
    const data = esperarExito(await guardar(esc.usuarios.adminA, esc.usuarios.vetA1.id, SEMANA_BASICA));

    expect(data.definido).toBe(true);
    expect(data.semana).toEqual(SEMANA_BASICA.semana);
    expect(data.excepciones).toEqual([]);
    expect(filas()).toHaveLength(3);
    for (const f of filas()) {
      expect(f).toMatchObject({ clinicaId: esc.clinicas.A.id, veterinarioId: esc.usuarios.vetA1.id, fecha: null, libre: false });
    }
    expect(filas().map((f) => [f.diaSemana, f.inicioMin, f.finMin]).sort()).toEqual([
      [2, H(9), H(13)],
      [2, H(15), H(19)],
      [4, H(9), H(12)],
    ]);
  });

  it('guarda excepciones: un día libre y un día con bloques que reemplazan la semana', async () => {
    const body = {
      semana: SEMANA_BASICA.semana,
      excepciones: [
        { fecha: '2030-02-05', libre: true },
        { fecha: '2030-02-06', bloques: [{ inicio: '10:00', fin: '12:00' }, { inicio: '14:00', fin: '24:00' }] },
      ],
    };
    const data = esperarExito(await guardar(esc.usuarios.adminA, esc.usuarios.vetA1.id, body));

    expect(data.excepciones).toEqual([
      { fecha: '2030-02-05', libre: true, bloques: [] },
      { fecha: '2030-02-06', libre: false, bloques: [{ inicio: '10:00', fin: '12:00' }, { inicio: '14:00', fin: '24:00' }] },
    ]);
    const libre = filas().find((f) => f.libre);
    expect(libre).toMatchObject({ diaSemana: null, inicioMin: null, finMin: null });
    expect(libre.fecha.toISOString()).toBe('2030-02-05T00:00:00.000Z');
  });

  it('REEMPLAZA todo: lo anterior (incluida otra semana y excepciones) desaparece', async () => {
    const { A } = esc.clinicas;
    const v = esc.usuarios.vetA1.id;
    crearHorario(db, A.id, v, { diaSemana: 1, inicioMin: H(8), finMin: H(9) });
    crearHorario(db, A.id, v, { fecha: '2030-03-01', libre: true });

    esperarExito(await guardar(esc.usuarios.adminA, v, SEMANA_BASICA));

    expect(filas()).toHaveLength(3);
    expect(filas().some((f) => f.diaSemana === 1 || f.fecha)).toBe(false);
  });

  it('semana y excepciones vacías borran el horario: el veterinario vuelve a no tener restricciones', async () => {
    crearHorario(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, { diaSemana: 1, inicioMin: H(8), finMin: H(9) });
    const data = esperarExito(await guardar(esc.usuarios.adminA, esc.usuarios.vetA1.id, { semana: [], excepciones: [] }));
    expect(data.definido).toBe(false);
    expect(filas()).toHaveLength(0);
  });

  it('no toca el horario de otros veterinarios ni de otras clínicas', async () => {
    crearHorario(db, esc.clinicas.A.id, esc.usuarios.vetA2.id, { diaSemana: 1, inicioMin: H(8), finMin: H(9) });
    crearHorario(db, esc.clinicas.B.id, esc.usuarios.vetB1.id, { diaSemana: 1, inicioMin: H(8), finMin: H(9) });

    esperarExito(await guardar(esc.usuarios.adminA, esc.usuarios.vetA1.id, SEMANA_BASICA));

    expect(filas().filter((f) => f.veterinarioId === esc.usuarios.vetA2.id)).toHaveLength(1);
    expect(filas().filter((f) => f.veterinarioId === esc.usuarios.vetB1.id)).toHaveLength(1);
  });

  it('el veterinario guarda el suyo; el de un compañero responde 403 HORARIO_AJENO y no escribe nada', async () => {
    esperarExito(await guardar(esc.usuarios.vetA1, esc.usuarios.vetA1.id, SEMANA_BASICA));
    expect(filas()).toHaveLength(3);

    esperarError(await guardar(esc.usuarios.vetA1, esc.usuarios.vetA2.id, SEMANA_BASICA), 403, 'HORARIO_AJENO');
    expect(filas().some((f) => f.veterinarioId === esc.usuarios.vetA2.id)).toBe(false);
  });

  it('un veterinario de otra clínica responde 404 y no se escribe nada', async () => {
    esperarError(await guardar(esc.usuarios.adminA, esc.usuarios.vetB1.id, SEMANA_BASICA), 404, 'VETERINARIO_NO_ENCONTRADO');
    expect(filas()).toHaveLength(0);
  });

  it('el administrador puede guardar el horario de un veterinario inactivo', async () => {
    esperarExito(await guardar(esc.usuarios.adminA, esc.usuarios.vetAInactivo.id, SEMANA_BASICA));
    expect(filas()).toHaveLength(3);
  });

  it('rechaza bloques solapados, más de dos por día y horas mal formadas (400, sin escribir)', async () => {
    const v = esc.usuarios.vetA1.id;
    const casos = [
      [{ semana: [{ diaSemana: 2, inicio: '09:00', fin: '13:00' }, { diaSemana: 2, inicio: '12:00', fin: '15:00' }], excepciones: [] }, 'semana'],
      [{ semana: [{ diaSemana: 2, inicio: '08:00', fin: '09:00' }, { diaSemana: 2, inicio: '10:00', fin: '11:00' }, { diaSemana: 2, inicio: '12:00', fin: '13:00' }], excepciones: [] }, 'semana'],
      [{ semana: [{ diaSemana: 2, inicio: '13:00', fin: '09:00' }], excepciones: [] }, 'semana'],
      [{ semana: [{ diaSemana: 2, inicio: '09:10', fin: '10:00' }], excepciones: [] }, 'semana'],
      [{ semana: [{ diaSemana: 2, inicio: '9:00', fin: '10:00' }], excepciones: [] }, 'semana.0.inicio'],
      [{ semana: [{ diaSemana: 7, inicio: '09:00', fin: '10:00' }], excepciones: [] }, 'semana.0.diaSemana'],
      [{ semana: [], excepciones: [{ fecha: '2030-02-05', libre: true, bloques: [{ inicio: '09:00', fin: '10:00' }] }] }, 'excepciones.0.bloques'],
      [{ semana: [], excepciones: [{ fecha: '2030-02-05', libre: false, bloques: [] }] }, 'excepciones.0.bloques'],
      [{ semana: [], excepciones: [{ fecha: '2030-02-31', libre: true }] }, 'excepciones.0.fecha'],
      [{ semana: [], excepciones: [{ fecha: '05/02/2030', libre: true }] }, 'excepciones.0.fecha'],
      [{ semana: [], excepciones: [{ fecha: '2030-02-05', libre: true }, { fecha: '2030-02-05', libre: true }] }, 'excepciones.1.fecha'],
    ];
    for (const [body, campo] of casos) {
      const error = esperarError(await guardar(esc.usuarios.adminA, v, body), 400, 'VALIDATION_ERROR');
      expect(error.details.map((d) => d.campo)).toContain(campo);
    }
    expect(filas()).toHaveLength(0);
  });

  it('rechaza una excepción con fecha anterior a hoy (hoy es 2030-01-14 en Lima) pero acepta hoy', async () => {
    const v = esc.usuarios.vetA1.id;
    const error = esperarError(
      await guardar(esc.usuarios.adminA, v, { semana: [], excepciones: [{ fecha: '2030-01-13', libre: true }] }),
      400,
      'VALIDATION_ERROR'
    );
    expect(error.details).toEqual([{ campo: 'excepciones.0.fecha', mensaje: 'La fecha no puede ser anterior a hoy' }]);

    esperarExito(await guardar(esc.usuarios.adminA, v, { semana: [], excepciones: [{ fecha: '2030-01-14', libre: true }] }));
  });

  it('«hoy» se cuenta en la zona de la clínica: a las 03:00Z del 15 todavía es el 14 en Lima', async () => {
    jest.setSystemTime(new Date('2030-01-15T03:00:00.000Z'));
    esperarExito(await guardar(esc.usuarios.adminA, esc.usuarios.vetA1.id, { semana: [], excepciones: [{ fecha: '2030-01-14', libre: true }] }));
  });

  it('rechaza campos que no existen (clinicaId, veterinarioId) y límites: 60 excepciones como máximo', async () => {
    const v = esc.usuarios.vetA1.id;
    const extra = await guardar(esc.usuarios.adminA, v, { ...SEMANA_BASICA, clinicaId: esc.clinicas.B.id });
    expect(esperarError(extra, 400, 'VALIDATION_ERROR').details[0].mensaje).toMatch(/clinicaId/);

    const dias = Array.from({ length: 61 }, (_, i) => ({ fecha: new Date(Date.UTC(2030, 1, 1 + i)).toISOString().slice(0, 10), libre: true }));
    esperarError(await guardar(esc.usuarios.adminA, v, { semana: [], excepciones: dias }), 400, 'VALIDATION_ERROR');
    esperarExito(await guardar(esc.usuarios.adminA, v, { semana: [], excepciones: dias.slice(0, 60) }));
    expect(filas()).toHaveLength(60);
  });

  it('exige semana y excepciones', async () => {
    const error = esperarError(await guardar(esc.usuarios.adminA, esc.usuarios.vetA1.id, {}), 400, 'VALIDATION_ERROR');
    expect(error.details.map((d) => d.campo).sort()).toEqual(['excepciones', 'semana']);
  });

  it('CLIENTE y SUPER_ADMIN reciben 403; sin token 401', async () => {
    for (const rol of ['cliente1', 'superAdmin']) {
      esperarError(await guardar(esc.usuarios[rol], esc.usuarios.vetA1.id, SEMANA_BASICA), 403, 'ROL_NO_PERMITIDO');
    }
    esperarError(await api().put(`/api/disponibilidad/veterinarios/${esc.usuarios.vetA1.id}`).send(SEMANA_BASICA), 401, 'TOKEN_INVALIDO');
  });

  it('si la escritura falla a medias no queda un horario parcial (transacción)', async () => {
    const v = esc.usuarios.vetA1.id;
    crearHorario(db, esc.clinicas.A.id, v, { diaSemana: 1, inicioMin: H(8), finMin: H(9) });
    db.$failNext('horarioVeterinario', 'create', new Error('fallo simulado'));
    // La primera llamada a create (tras el deleteMany) falla: la transacción se deshace entera.
    await guardar(esc.usuarios.adminA, v, SEMANA_BASICA);
    expect(filas()).toHaveLength(1);
    expect(filas()[0]).toMatchObject({ diaSemana: 1, inicioMin: H(8), finMin: H(9) });
  });

  it('toma el candado propio del horario del veterinario (no el de las citas)', async () => {
    esperarExito(await guardar(esc.usuarios.adminA, esc.usuarios.vetA1.id, SEMANA_BASICA));
    const sqls = db.$calls.queryRaw.map((q) => q.sql);
    expect(sqls.some((s) => s.includes('pg_advisory_xact_lock'))).toBe(true);
    expect(db.$calls.queryRaw[0].values[0]).toBe(`horario:${esc.usuarios.vetA1.id}`);
  });
});

describe('GET /api/public/clinicas/:clinicaId/veterinarios/:id/disponibilidad', () => {
  const A = () => esc.clinicas.A.id;
  const v1 = () => esc.usuarios.vetA1.id;

  it('sin horario definido: restringido false (sirve cualquier hora) y sin tramos ocupados', async () => {
    const data = esperarExito(await publica(A(), v1(), MARTES));
    expect(data).toEqual({ fecha: MARTES, zonaHoraria: 'America/Lima', restringido: false, bloques: [], ocupados: [] });
  });

  it('con semana tipo devuelve los bloques del día de la semana de esa fecha', async () => {
    crearHorario(db, A(), v1(), { diaSemana: 2, inicioMin: H(15), finMin: H(19) });
    crearHorario(db, A(), v1(), { diaSemana: 2, inicioMin: H(9), finMin: H(13) });

    const martes = esperarExito(await publica(A(), v1(), MARTES));
    expect(martes).toMatchObject({ restringido: true, bloques: [{ inicio: '09:00', fin: '13:00' }, { inicio: '15:00', fin: '19:00' }] });

    const lunes = esperarExito(await publica(A(), v1(), LUNES));
    expect(lunes).toMatchObject({ restringido: true, bloques: [] }); // la semana tipo existe pero no incluye el lunes
  });

  it('una excepción reemplaza el día; un día libre no tiene bloques', async () => {
    crearHorario(db, A(), v1(), { diaSemana: 2, inicioMin: H(9), finMin: H(13) });
    crearHorario(db, A(), v1(), { fecha: MARTES, inicioMin: H(10), finMin: H(11) });
    crearHorario(db, A(), v1(), { fecha: '2030-01-22', libre: true });

    expect(esperarExito(await publica(A(), v1(), MARTES)).bloques).toEqual([{ inicio: '10:00', fin: '11:00' }]);
    expect(esperarExito(await publica(A(), v1(), '2030-01-22'))).toMatchObject({ restringido: true, bloques: [] });
    expect(esperarExito(await publica(A(), v1(), '2030-01-29')).bloques).toEqual([{ inicio: '09:00', fin: '13:00' }]);
  });

  it('el horario de otro veterinario no afecta', async () => {
    crearHorario(db, A(), esc.usuarios.vetA2.id, { diaSemana: 2, inicioMin: H(9), finMin: H(13) });
    expect(esperarExito(await publica(A(), v1(), MARTES)).restringido).toBe(false);
  });

  const cita = (over) =>
    crearCita(db, {
      clinicaId: A(),
      servicioId: esc.servicios.consultaA.id,
      veterinarioId: v1(),
      mascotaId: esc.mascotas.firulais.id,
      estado: 'CONFIRMADA',
      ...over,
    });

  it('lista como ocupadas solo las citas CONFIRMADA y EN_CURSO de ese veterinario ese día, en hora de Lima', async () => {
    cita({ fechaHora: lima(MARTES, 10, 0) }); // 10:00-10:30
    cita({ fechaHora: lima(MARTES, 11, 0), estado: 'EN_CURSO' });
    cita({ fechaHora: lima(MARTES, 12, 0), estado: 'PENDIENTE' }); // una solicitud no ocupa
    cita({ fechaHora: lima(MARTES, 13, 0), estado: 'CANCELADA' });
    cita({ fechaHora: lima(MARTES, 14, 0), veterinarioId: esc.usuarios.vetA2.id }); // de otro veterinario
    cita({ fechaHora: lima('2030-01-16', 10, 0) }); // otro día

    const data = esperarExito(await publica(A(), v1(), MARTES));

    expect(data.ocupados).toEqual([
      { inicio: '10:00', fin: '10:30' },
      { inicio: '11:00', fin: '11:30' },
    ]);
  });

  it('una cita que cruza la medianoche se recorta al día consultado', async () => {
    cita({ fechaHora: lima(MARTES, 23, 45), fechaFin: lima('2030-01-16', 0, 15) });

    expect(esperarExito(await publica(A(), v1(), MARTES)).ocupados).toEqual([{ inicio: '23:45', fin: '24:00' }]);
    expect(esperarExito(await publica(A(), v1(), '2030-01-16')).ocupados).toEqual([{ inicio: '00:00', fin: '00:15' }]);
  });

  it('la fecha se interpreta en la zona de la clínica: una cita a las 02:00Z del miércoles es del martes por la noche', async () => {
    cita({ fechaHora: '2030-01-16T02:00:00.000Z' }); // martes 21:00 en Lima
    expect(esperarExito(await publica(A(), v1(), MARTES)).ocupados).toEqual([{ inicio: '21:00', fin: '21:30' }]);
    expect(esperarExito(await publica(A(), v1(), '2030-01-16')).ocupados).toEqual([]);
  });

  it('no filtra nada de la cita ni del paciente', async () => {
    cita({ fechaHora: lima(MARTES, 10, 0), motivo: 'secreto' });
    const res = await publica(A(), v1(), MARTES);
    esperarExito(res);
    expect(res.text).not.toMatch(/secreto|mascota|Firulais|cliente/i);
  });

  it('clínica inexistente o suspendida: 404 CLINICA_NO_ENCONTRADA', async () => {
    esperarError(await publica('0b5f8b8e-6a43-4f6e-9d51-1d1d1d1d1d1d', v1(), MARTES), 404, 'CLINICA_NO_ENCONTRADA');
    esperarError(await publica(esc.clinicas.S.id, v1(), MARTES), 404, 'CLINICA_NO_ENCONTRADA');
  });

  it('veterinario inactivo, de otra clínica, que no es veterinario o inexistente: 404 VETERINARIO_NO_ENCONTRADO', async () => {
    esperarError(await publica(A(), esc.usuarios.vetAInactivo.id, MARTES), 404, 'VETERINARIO_NO_ENCONTRADO');
    esperarError(await publica(A(), esc.usuarios.vetB1.id, MARTES), 404, 'VETERINARIO_NO_ENCONTRADO');
    esperarError(await publica(A(), esc.usuarios.adminA.id, MARTES), 404, 'VETERINARIO_NO_ENCONTRADO');
    esperarError(await publica(A(), '0b5f8b8e-6a43-4f6e-9d51-1d1d1d1d1d1d', MARTES), 404, 'VETERINARIO_NO_ENCONTRADO');
  });

  it.each([
    ['sin fecha', undefined],
    ['con formato incorrecto', '15-01-2030'],
    ['con una fecha que no existe', '2030-02-31'],
    ['con hora', '2030-01-15T10:00'],
    ['vacía', ''],
  ])('la fecha %s da 400', async (_nombre, fecha) => {
    esperarError(await publica(A(), v1(), fecha), 400, 'VALIDATION_ERROR');
  });

  it('identificadores que no son UUID dan 400', async () => {
    esperarError(await publica('x', v1(), MARTES), 400, 'VALIDATION_ERROR');
    esperarError(await publica(A(), 'x', MARTES), 400, 'VALIDATION_ERROR');
  });

  it('es pública (no pide token) y rechaza parámetros de consulta desconocidos', async () => {
    esperarExito(await publica(A(), v1(), MARTES));
    const res = await api().get(`/api/public/clinicas/${A()}/veterinarios/${v1()}/disponibilidad?fecha=${MARTES}&otro=1`);
    esperarError(res, 400, 'VALIDATION_ERROR');
  });

  it('no rompe la lista pública de veterinarios del mismo prefijo', async () => {
    const res = await api().get(`/api/public/clinicas/${A()}/veterinarios`);
    const data = esperarExito(res);
    expect(data.map((x) => x.id)).toEqual(expect.arrayContaining([esc.usuarios.vetA1.id, esc.usuarios.vetA2.id]));
  });
});

describe('POST /api/citas y el horario del veterinario', () => {
  const cuerpo = (over = {}) => ({
    clinicaId: esc.clinicas.A.id,
    veterinarioId: esc.usuarios.vetA1.id,
    mascotaId: esc.mascotas.firulais.id,
    servicioId: esc.servicios.consultaA.id, // 30 min
    fechaHora: lima(MARTES, 9, 0),
    ...over,
  });
  const reservar = (usuario, body) => api().post('/api/citas').set('Authorization', bearer(usuario)).send(body);
  const citas = () => db.$tabla('cita');
  const definirMartes = () => {
    crearHorario(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, { diaSemana: 2, inicioMin: H(9), finMin: H(13) });
    crearHorario(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, { diaSemana: 2, inicioMin: H(15), finMin: H(19) });
  };

  it('sin horario definido el cliente reserva a cualquier hora (comportamiento anterior)', async () => {
    const data = esperarExito(await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: lima(MARTES, 5, 0) })), 201);
    expect(data.estado).toBe('PENDIENTE');
  });

  it('el cliente puede pedir una hora dentro del horario (incluido el último tramo del bloque)', async () => {
    definirMartes();
    esperarExito(await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: lima(MARTES, 9, 0) })), 201);
    esperarExito(await reservar(esc.usuarios.cliente2, cuerpo({ fechaHora: lima(MARTES, 12, 30), mascotaId: esc.mascotas.michi.id })), 201);
    expect(citas()).toHaveLength(2);
  });

  it.each([
    ['antes de abrir', [8, 30]],
    ['en el hueco del almuerzo', [13, 30]],
    ['justo al cierre (la cita terminaría fuera)', [12, 45]],
    ['de noche', [20, 0]],
  ])('el cliente pide una hora %s: 422 FUERA_DE_HORARIO y no se crea nada', async (_nombre, [hh, mm]) => {
    definirMartes();
    esperarError(await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: lima(MARTES, hh, mm) })), 422, 'FUERA_DE_HORARIO');
    expect(citas()).toHaveLength(0);
  });

  it('un servicio largo debe caber entero en el bloque (cirugía de 90 min)', async () => {
    definirMartes();
    const cirugia = esc.servicios.cirugiaA.id;
    esperarError(await reservar(esc.usuarios.cliente1, cuerpo({ servicioId: cirugia, fechaHora: lima(MARTES, 11, 45) })), 422, 'FUERA_DE_HORARIO');
    esperarExito(await reservar(esc.usuarios.cliente1, cuerpo({ servicioId: cirugia, fechaHora: lima(MARTES, 11, 30) })), 201);
  });

  it('un día que la semana tipo no incluye (lunes) o un día libre rechazan al cliente', async () => {
    definirMartes();
    crearHorario(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, { fecha: '2030-01-22', libre: true });
    esperarError(await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: lima('2030-01-21', 10, 0) })), 422, 'FUERA_DE_HORARIO'); // lunes
    esperarError(await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: lima('2030-01-22', 10, 0) })), 422, 'FUERA_DE_HORARIO'); // martes libre
  });

  it('una excepción con bloques puede abrir un día que la semana tipo no incluye', async () => {
    definirMartes();
    crearHorario(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, { fecha: '2030-01-21', inicioMin: H(10), finMin: H(12) });
    esperarExito(await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: lima('2030-01-21', 10, 0) })), 201);
  });

  it('el horario es en hora de Lima, no en UTC: 14:00Z es 09:00 en Lima y entra; 09:00Z son las 04:00 y no', async () => {
    definirMartes();
    esperarExito(await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: utc(MARTES, 14, 0) })), 201);
    esperarError(await reservar(esc.usuarios.cliente2, cuerpo({ fechaHora: utc(MARTES, 9, 0), mascotaId: esc.mascotas.michi.id })), 422, 'FUERA_DE_HORARIO');
  });

  it('el horario de otro veterinario no restringe a este', async () => {
    crearHorario(db, esc.clinicas.A.id, esc.usuarios.vetA2.id, { diaSemana: 2, inicioMin: H(9), finMin: H(10) });
    esperarExito(await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: lima(MARTES, 15, 0) })), 201);
  });

  it('el personal SÍ puede programar fuera de horario (ADMIN_CLINICA y VETERINARIO): la cita queda CONFIRMADA', async () => {
    definirMartes();
    const admin = esperarExito(await reservar(esc.usuarios.adminA, cuerpo({ fechaHora: lima(MARTES, 20, 0) })), 201);
    expect(admin).toMatchObject({ estado: 'CONFIRMADA', origen: 'CLINICA' });

    const vet = esperarExito(
      await reservar(esc.usuarios.vetA1, { ...cuerpo({ fechaHora: lima('2030-01-21', 10, 0) }), veterinarioId: undefined, mascotaId: esc.mascotas.michi.id }),
      201
    );
    expect(vet.estado).toBe('CONFIRMADA');
  });

  it('el choque con otra cita se sigue detectando dentro del horario (409, no 422)', async () => {
    definirMartes();
    esperarExito(await reservar(esc.usuarios.adminA, cuerpo({ fechaHora: lima(MARTES, 10, 0) })), 201);
    esperarError(await reservar(esc.usuarios.cliente2, cuerpo({ fechaHora: lima(MARTES, 10, 0), mascotaId: esc.mascotas.michi.id })), 409, 'HORARIO_NO_DISPONIBLE');
  });

  it('el horario se evalúa después de validar la fecha: una fecha pasada da FECHA_INVALIDA aunque esté fuera de horario', async () => {
    definirMartes();
    esperarError(await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: lima(LUNES, 5, 0) })), 422, 'FECHA_INVALIDA');
  });

  it('aceptar una solicitud existente fuera del nuevo horario NO se bloquea (las citas ya pedidas no se tocan)', async () => {
    const c = crearCita(db, {
      clinicaId: esc.clinicas.A.id,
      servicioId: esc.servicios.consultaA.id,
      veterinarioId: esc.usuarios.vetA1.id,
      mascotaId: esc.mascotas.firulais.id,
      fechaHora: lima(MARTES, 20, 0),
      estado: 'PENDIENTE',
    });
    definirMartes(); // el horario se define DESPUÉS de la solicitud
    const res = await api()
      .patch(`/api/citas/${c.id}/estado`)
      .set('Authorization', bearer(esc.usuarios.vetA1))
      .send({ estado: 'CONFIRMADA' });
    expect(esperarExito(res).estado).toBe('CONFIRMADA');
  });
});
