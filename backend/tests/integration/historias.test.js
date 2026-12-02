jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración del módulo HISTORIA CLÍNICA sobre la app completa (Express + middlewares + rutas +
// servicio) con el Prisma falso en memoria:
//   POST/PUT/GET /api/citas/:id/historia   y   GET /api/mascotas/:id/historial
// Además del contrato HTTP se verifica SIEMPRE el estado de la BD falsa (que lo rechazado no dejó
// rastro y que lo ajeno quedó intacto). Reloj congelado: AHORA = lunes 2030-01-14T12:00:00Z.
// Las reglas puras están en tests/unit/historia.rules.test.js; aquí se comprueba el cableado.

const crypto = require('crypto');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const historiaService = require('../../src/modules/historias/historia.service');
const { api, esperarExito, esperarError, noFiltraPassword } = require('../helpers/http');
const { espiarErrores } = require('../helpers/logs');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearUsuario, crearMascota, crearCita, crearHistoria } = require('../helpers/factories');
const { errorPrisma } = require('../helpers/fakePrisma');
const { AHORA, congelarReloj, moverReloj, restaurarReloj, enDias } = require('../helpers/reloj');

const MS_HORA = 60 * 60 * 1000;
const VENTANA_MS = 72 * MS_HORA;
const CAMPOS_HISTORIA = ['citaId', 'createdAt', 'diagnostico', 'editableHasta', 'id', 'observaciones', 'receta', 'updatedAt'];
const CAMPOS_ENTRADA = [...CAMPOS_HISTORIA, 'cita'].sort();

const casos = (claves, datos) => datos.map((fila) => Object.fromEntries(claves.map((c, i) => [c, fila[i]])));

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

// --- utilidades locales -------------------------------------------------------------------

/**
 * Lanza una petición. `quien`: undefined (sin cabecera Authorization) o un usuario del escenario
 * (se firma su token en el momento: llámala DESPUÉS de mover el reloj).
 */
function pedir(metodo, ruta, quien, body) {
  let req = api()[metodo.toLowerCase()](ruta);
  if (quien) req = req.set('Authorization', bearer(quien));
  return body === undefined ? req : req.send(body);
}

const rutaHistoria = (citaId) => `/api/citas/${citaId}/historia`;
const rutaHistorial = (mascotaId) => `/api/mascotas/${mascotaId}/historial`;

const historias = () => db.$tabla('historiaClinica');
const historiaDe = (citaId) => historias().find((h) => h.citaId === citaId);
const campos = (error) => error.details.map((d) => d.campo);
const idInexistente = () => crypto.randomUUID();
// Los errores internos ya no van a console.error sino al logger (pino): se espía `logger.error`.
const silenciarConsola = espiarErrores;
const texto = (n) => 'x'.repeat(n);

/** Cita directa en la BD: de firulais (cliente1) con vetA1 en la clínica A, EN_CURSO por defecto. */
function citaA(over = {}) {
  return crearCita(db, {
    clinicaId: esc.clinicas.A.id,
    servicioId: esc.servicios.consultaA.id,
    veterinarioId: esc.usuarios.vetA1.id,
    mascotaId: esc.mascotas.firulais.id,
    fechaHora: enDias(0, 11, 0),
    estado: 'EN_CURSO',
    ...over,
  });
}

/** Cita directa de la mascota dada en la clínica B (vetB1). */
const citaB = (mascota, over = {}) =>
  citaA({
    clinicaId: esc.clinicas.B.id,
    servicioId: esc.servicios.peluqueriaB.id,
    veterinarioId: esc.usuarios.vetB1.id,
    mascotaId: mascota.id,
    ...over,
  });

const NUEVA = Object.freeze({ diagnostico: 'Otitis externa' });

// =============================================================================================
// POST /api/citas/:id/historia
// =============================================================================================
describe('POST /api/citas/:id/historia (registrar)', () => {
  it('vetA1 sobre su cita EN_CURSO: 201 con los 8 campos y la fila queda en la BD', async () => {
    const cita = citaA();

    const res = await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetA1, {
      diagnostico: 'Otitis externa',
      receta: 'Gotas óticas cada 12 h',
      observaciones: 'Control en una semana',
    });

    const data = esperarExito(res, 201);
    expect(res.body.message).toBe('Historia clínica registrada');
    expect(Object.keys(data).sort()).toEqual(CAMPOS_HISTORIA);
    expect(data).toEqual({
      id: expect.any(String),
      citaId: cita.id,
      diagnostico: 'Otitis externa',
      receta: 'Gotas óticas cada 12 h',
      observaciones: 'Control en una semana',
      createdAt: AHORA.toISOString(),
      updatedAt: AHORA.toISOString(),
      editableHasta: new Date(AHORA.getTime() + VENTANA_MS).toISOString(),
    });
    noFiltraPassword(res);
    expect(historias()).toHaveLength(1);
    expect(historias()[0]).toMatchObject({
      id: data.id,
      citaId: cita.id,
      diagnostico: 'Otitis externa',
      receta: 'Gotas óticas cada 12 h',
      observaciones: 'Control en una semana',
    });
  });

  it('una cita COMPLETADA admite registrar su historia sin plazo (aunque terminara hace semanas)', async () => {
    const cita = citaA({ estado: 'COMPLETADA', fechaHora: enDias(-30, 10, 0) });

    const data = esperarExito(await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetA1, NUEVA), 201);

    expect(data.citaId).toBe(cita.id);
    expect(historiaDe(cita.id)).toMatchObject({ diagnostico: 'Otitis externa', receta: null, observaciones: null });
  });

  it('receta y observaciones omitidas, null o vacías se guardan como null; el diagnóstico se recorta', async () => {
    const a = citaA();
    const b = citaA({ fechaHora: enDias(0, 12, 0) });
    const c = citaA({ fechaHora: enDias(0, 13, 0) });

    esperarExito(await pedir('POST', rutaHistoria(a.id), esc.usuarios.vetA1, { diagnostico: '  Otitis  ' }), 201);
    esperarExito(
      await pedir('POST', rutaHistoria(b.id), esc.usuarios.vetA1, { diagnostico: 'Otitis', receta: null, observaciones: null }),
      201
    );
    esperarExito(
      await pedir('POST', rutaHistoria(c.id), esc.usuarios.vetA1, { diagnostico: 'Otitis', receta: '   ', observaciones: '' }),
      201
    );

    expect(historiaDe(a.id)).toMatchObject({ diagnostico: 'Otitis', receta: null, observaciones: null });
    expect(historiaDe(b.id)).toMatchObject({ receta: null, observaciones: null });
    expect(historiaDe(c.id)).toMatchObject({ receta: null, observaciones: null });
  });

  it('acepta textos de exactamente 5000 caracteres', async () => {
    const cita = citaA();

    esperarExito(
      await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetA1, {
        diagnostico: texto(5000),
        receta: texto(5000),
        observaciones: texto(5000),
      }),
      201
    );

    expect(historiaDe(cita.id).diagnostico).toHaveLength(5000);
  });

  it('la respuesta no filtra datos de la cita ni sensibles', async () => {
    const cita = citaA({ modalidad: 'VIRTUAL', linkReunion: 'https://meet.jit.si/vetsaas-secreto' });

    const res = await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetA1, NUEVA);

    esperarExito(res, 201);
    expect(res.text).not.toContain('vetsaas-secreto');
    noFiltraPassword(res);
  });

  it('vetA2 sobre la cita de vetA1: 403 NO_ES_VETERINARIO_ASIGNADO y la BD no cambia', async () => {
    const cita = citaA();

    const res = await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetA2, NUEVA);

    esperarError(res, 403, 'NO_ES_VETERINARIO_ASIGNADO');
    expect(historias()).toEqual([]);
  });

  it('vetB1 (otra clínica) sobre una cita de A: 404 CITA_NO_ENCONTRADA, nunca 403 (no revela que existe)', async () => {
    const cita = citaA();

    const res = await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetB1, NUEVA);

    esperarError(res, 404, 'CITA_NO_ENCONTRADA');
    expect(historias()).toEqual([]);
  });

  it('una cita inexistente: 404 CITA_NO_ENCONTRADA', async () => {
    esperarError(await pedir('POST', rutaHistoria(idInexistente()), esc.usuarios.vetA1, NUEVA), 404, 'CITA_NO_ENCONTRADA');
    expect(historias()).toEqual([]);
  });

  it.each(casos(['estado'], [['PENDIENTE'], ['CONFIRMADA'], ['CANCELADA'], ['NO_ASISTIO']]))(
    'con la cita $estado: 422 HISTORIA_NO_PERMITIDA y no se crea nada',
    async ({ estado }) => {
      const cita = citaA({ estado });

      const error = esperarError(await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetA1, NUEVA), 422, 'HISTORIA_NO_PERMITIDA');

      expect(error.code).toBe('HISTORIA_NO_PERMITIDA');
      expect(historias()).toEqual([]);
    }
  );

  it('segunda vez sobre la misma cita: 409 HISTORIA_YA_EXISTE y la original queda intacta', async () => {
    const cita = citaA();
    esperarExito(await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetA1, { diagnostico: 'Primer diagnóstico' }), 201);
    const original = historiaDe(cita.id);

    const res = await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetA1, { diagnostico: 'Segundo diagnóstico' });

    esperarError(res, 409, 'HISTORIA_YA_EXISTE');
    expect(historias()).toEqual([original]);
  });

  it('comprueba la existencia con findUnique({ where: { citaId } }) antes de crear', async () => {
    const cita = citaA();
    crearHistoria(db, cita.id);
    const buscar = jest.spyOn(db.historiaClinica, 'findUnique');
    const crear = jest.spyOn(db.historiaClinica, 'create');

    esperarError(await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetA1, NUEVA), 409, 'HISTORIA_YA_EXISTE');

    expect(buscar).toHaveBeenCalledWith(expect.objectContaining({ where: { citaId: cita.id } }));
    expect(crear).not.toHaveBeenCalled();
  });

  it('carrera: P2002 simulado en create (el findUnique no la vio) -> 409 HISTORIA_YA_EXISTE', async () => {
    const cita = citaA();
    db.$failNext('historiaClinica', 'create', errorPrisma('P2002', { target: ['cita_id'] }));

    esperarError(await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetA1, NUEVA), 409, 'HISTORIA_YA_EXISTE');

    expect(historias()).toEqual([]);
  });

  it('otro error de la BD al crear no se disfraza de 409: 500 ERROR_INTERNO', async () => {
    const consola = silenciarConsola();
    const cita = citaA();
    db.$failNext('historiaClinica', 'create', new Error('disco lleno'));

    const res = await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetA1, NUEVA);

    esperarError(res, 500, 'ERROR_INTERNO');
    expect(res.text).not.toContain('disco lleno');
    expect(consola).toHaveBeenCalled();
    expect(historias()).toEqual([]);
  });

  it('orden de comprobaciones: cita de la clínica -> asignado -> estado -> ya existe', async () => {
    // asignado antes que estado: vetA2 sobre una cita PENDIENTE de vetA1 -> 403, no 422
    const pendiente = citaA({ estado: 'PENDIENTE' });
    esperarError(await pedir('POST', rutaHistoria(pendiente.id), esc.usuarios.vetA2, NUEVA), 403, 'NO_ES_VETERINARIO_ASIGNADO');
    // estado antes que "ya existe": cita PENDIENTE que (anómalamente) ya tiene historia -> 422, no 409
    crearHistoria(db, pendiente.id);
    esperarError(await pedir('POST', rutaHistoria(pendiente.id), esc.usuarios.vetA1, NUEVA), 422, 'HISTORIA_NO_PERMITIDA');
    // asignado antes que "ya existe": vetA2 sobre una cita EN_CURSO que ya tiene historia -> 403
    const enCurso = citaA({ fechaHora: enDias(0, 13, 0) });
    crearHistoria(db, enCurso.id);
    esperarError(await pedir('POST', rutaHistoria(enCurso.id), esc.usuarios.vetA2, NUEVA), 403, 'NO_ES_VETERINARIO_ASIGNADO');
    // la cita de otra clínica gana a todo lo demás (404) aunque ya tenga historia
    esperarError(await pedir('POST', rutaHistoria(enCurso.id), esc.usuarios.vetB1, NUEVA), 404, 'CITA_NO_ENCONTRADA');
  });

  it.each(
    casos(['quien', 'status', 'code'], [
      ['adminA', 403, 'ROL_NO_PERMITIDO'],
      ['adminB', 403, 'ROL_NO_PERMITIDO'],
      ['cliente1', 403, 'ROL_NO_PERMITIDO'],
      ['superAdmin', 403, 'ROL_NO_PERMITIDO'],
    ])
  )('$quien: $status $code y no se crea nada', async ({ quien, status, code }) => {
    const cita = citaA();

    esperarError(await pedir('POST', rutaHistoria(cita.id), esc.usuarios[quien], NUEVA), status, code);

    expect(historias()).toEqual([]);
  });

  it('sin token: 401 TOKEN_INVALIDO', async () => {
    const cita = citaA();

    esperarError(await pedir('POST', rutaHistoria(cita.id), undefined, NUEVA), 401, 'TOKEN_INVALIDO');
    expect(historias()).toEqual([]);
  });

  it('un veterinario desactivado: 401 USUARIO_INACTIVO; uno de una clínica suspendida: 403 CLINICA_SUSPENDIDA', async () => {
    const cita = citaA();
    const vetS = crearUsuario(db, 'VETERINARIO', { clinicaId: esc.clinicas.S.id });

    esperarError(await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetAInactivo, NUEVA), 401, 'USUARIO_INACTIVO');
    esperarError(await pedir('POST', rutaHistoria(cita.id), vetS, NUEVA), 403, 'CLINICA_SUSPENDIDA');
    expect(historias()).toEqual([]);
  });

  it('un veterinario sin clínica: 403 SIN_CLINICA (tenantScope)', async () => {
    const cita = citaA();
    const sinClinica = crearUsuario(db, 'VETERINARIO', { clinicaId: null });

    esperarError(await pedir('POST', rutaHistoria(cita.id), sinClinica, NUEVA), 403, 'SIN_CLINICA');
    expect(historias()).toEqual([]);
  });

  describe('validación del cuerpo (400 VALIDATION_ERROR)', () => {
    it.each(
      casos(['nombre', 'body', 'campo'], [
        ['diagnóstico de 2 caracteres', { diagnostico: 'ab' }, 'diagnostico'],
        ['diagnóstico solo espacios', { diagnostico: '     ' }, 'diagnostico'],
        ['diagnóstico de 5001 caracteres', { diagnostico: 'x'.repeat(5001) }, 'diagnostico'],
        ['diagnóstico ausente', { receta: 'algo' }, 'diagnostico'],
        ['diagnóstico no es texto', { diagnostico: 12345 }, 'diagnostico'],
        ['receta de 5001 caracteres', { diagnostico: 'Otitis', receta: 'x'.repeat(5001) }, 'receta'],
        ['observaciones de 5001 caracteres', { diagnostico: 'Otitis', observaciones: 'x'.repeat(5001) }, 'observaciones'],
        ['receta no es texto', { diagnostico: 'Otitis', receta: 7 }, 'receta'],
        ['citaId en el body', { diagnostico: 'Otitis', citaId: idInexistente() }, 'citaId'],
        ['campo extra (id)', { diagnostico: 'Otitis', id: idInexistente() }, 'id'],
      ])
    )('$nombre', async ({ body, campo }) => {
      const cita = citaA();

      const error = esperarError(await pedir('POST', rutaHistoria(cita.id), esc.usuarios.vetA1, body), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toContain(campo);
      expect(historias()).toEqual([]);
    });

    it('un UUID inválido en la URL: 400 con el campo "id"', async () => {
      const error = esperarError(await pedir('POST', '/api/citas/no-es-uuid/historia', esc.usuarios.vetA1, NUEVA), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(['id']);
    });

    it('authorize va ANTES que validate: un admin con cuerpo inválido recibe 403, no 400', async () => {
      const cita = citaA();

      esperarError(await pedir('POST', rutaHistoria(cita.id), esc.usuarios.adminA, { diagnostico: 'ab' }), 403, 'ROL_NO_PERMITIDO');
      esperarError(await pedir('POST', '/api/citas/no-es-uuid/historia', esc.usuarios.cliente1, {}), 403, 'ROL_NO_PERMITIDO');
    });

    it('sin autenticar y con cuerpo inválido: 401 (authenticate va primero)', async () => {
      esperarError(await pedir('POST', '/api/citas/no-es-uuid/historia', undefined, {}), 401, 'TOKEN_INVALIDO');
    });
  });
});

// =============================================================================================
// PUT /api/citas/:id/historia
// =============================================================================================
describe('PUT /api/citas/:id/historia (editar = reemplazo)', () => {
  it('vetA1: 200, reemplaza los tres campos y conserva id, citaId y createdAt', async () => {
    const cita = citaA();
    const previa = crearHistoria(db, cita.id, { diagnostico: 'Diagnóstico inicial', receta: 'Receta inicial', observaciones: 'Obs iniciales' });
    moverReloj(new Date(AHORA.getTime() + MS_HORA));

    const res = await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, {
      diagnostico: 'Diagnóstico corregido',
      receta: 'Receta nueva',
      observaciones: 'Obs nuevas',
    });

    const data = esperarExito(res);
    expect(res.body.message).toBe('Historia clínica actualizada');
    expect(Object.keys(data).sort()).toEqual(CAMPOS_HISTORIA);
    expect(data).toEqual({
      id: previa.id,
      citaId: cita.id,
      diagnostico: 'Diagnóstico corregido',
      receta: 'Receta nueva',
      observaciones: 'Obs nuevas',
      createdAt: previa.createdAt.toISOString(),
      updatedAt: new Date(AHORA.getTime() + MS_HORA).toISOString(),
      // el plazo sigue contando desde createdAt: editar no lo prolonga
      editableHasta: new Date(previa.createdAt.getTime() + VENTANA_MS).toISOString(),
    });
    expect(historias()).toHaveLength(1);
    expect(historiaDe(cita.id)).toMatchObject({ id: previa.id, diagnostico: 'Diagnóstico corregido', receta: 'Receta nueva' });
  });

  it('PUT es un REEMPLAZO: receta y observaciones omitidas o vacías quedan en null', async () => {
    const cita = citaA();
    const otra = citaA({ fechaHora: enDias(0, 13, 0) });
    crearHistoria(db, cita.id, { receta: 'Receta inicial', observaciones: 'Obs iniciales' });
    crearHistoria(db, otra.id, { receta: 'Receta inicial', observaciones: 'Obs iniciales' });

    const omitidos = esperarExito(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, { diagnostico: 'Nuevo diagnóstico' }));
    esperarExito(await pedir('PUT', rutaHistoria(otra.id), esc.usuarios.vetA1, { diagnostico: 'Nuevo diagnóstico', receta: '', observaciones: '  ' }));

    expect(omitidos).toMatchObject({ receta: null, observaciones: null });
    expect(historiaDe(cita.id)).toMatchObject({ diagnostico: 'Nuevo diagnóstico', receta: null, observaciones: null });
    expect(historiaDe(otra.id)).toMatchObject({ receta: null, observaciones: null });
  });

  it('la cita COMPLETADA también se edita dentro de las 72 h', async () => {
    const cita = citaA({ estado: 'COMPLETADA' });
    crearHistoria(db, cita.id);

    esperarExito(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, { diagnostico: 'Diagnóstico final' }));

    expect(historiaDe(cita.id).diagnostico).toBe('Diagnóstico final');
  });

  it('actualiza con updateMany({ where: { id, citaId } }) y solo toca los tres campos de texto', async () => {
    const cita = citaA();
    const previa = crearHistoria(db, cita.id);
    const actualizar = jest.spyOn(db.historiaClinica, 'updateMany');

    esperarExito(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, { diagnostico: 'Otro diagnóstico' }));

    expect(actualizar).toHaveBeenCalledTimes(1);
    expect(actualizar).toHaveBeenCalledWith({
      where: { id: previa.id, citaId: cita.id },
      data: { diagnostico: 'Otro diagnóstico', receta: null, observaciones: null },
    });
  });

  it('sin historia: 404 HISTORIA_NO_ENCONTRADA y la BD sigue vacía (PUT no crea)', async () => {
    const cita = citaA();

    esperarError(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, NUEVA), 404, 'HISTORIA_NO_ENCONTRADA');

    expect(historias()).toEqual([]);
  });

  describe('plazo de 72 h desde historia.createdAt', () => {
    it('72 h - 1 ms: aún se puede editar', async () => {
      const cita = citaA();
      crearHistoria(db, cita.id);
      moverReloj(new Date(AHORA.getTime() + VENTANA_MS - 1));

      esperarExito(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, { diagnostico: 'Última edición' }));

      expect(historiaDe(cita.id).diagnostico).toBe('Última edición');
    });

    it('exactamente 72 h: 422 HISTORIA_NO_EDITABLE y la historia queda intacta', async () => {
      const cita = citaA();
      const previa = crearHistoria(db, cita.id);
      moverReloj(new Date(AHORA.getTime() + VENTANA_MS));

      const res = await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, { diagnostico: 'Demasiado tarde' });

      const error = esperarError(res, 422, 'HISTORIA_NO_EDITABLE');
      expect(error.code).toBe('HISTORIA_NO_EDITABLE');
      expect(historias()).toEqual([previa]);
    });

    it('las ediciones no prolongan el plazo: tras editar a las 71 h, a las 72 h ya no se puede', async () => {
      const cita = citaA();
      crearHistoria(db, cita.id);
      moverReloj(new Date(AHORA.getTime() + 71 * MS_HORA));
      esperarExito(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, { diagnostico: 'Edición a las 71 h' }));
      moverReloj(new Date(AHORA.getTime() + VENTANA_MS));

      esperarError(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, { diagnostico: 'Edición a las 72 h' }), 422, 'HISTORIA_NO_EDITABLE');

      expect(historiaDe(cita.id).diagnostico).toBe('Edición a las 71 h');
    });

    it('el plazo cuenta desde la historia, no desde la cita (cita antigua, historia reciente: se edita)', async () => {
      const cita = citaA({ estado: 'COMPLETADA', fechaHora: enDias(-30, 10, 0) });
      crearHistoria(db, cita.id); // createdAt = ahora

      esperarExito(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, { diagnostico: 'Registrada tarde' }));
    });
  });

  it('vetA2 sobre la historia de vetA1: 403 NO_ES_VETERINARIO_ASIGNADO y no se modifica', async () => {
    const cita = citaA();
    const previa = crearHistoria(db, cita.id);

    esperarError(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA2, NUEVA), 403, 'NO_ES_VETERINARIO_ASIGNADO');

    expect(historias()).toEqual([previa]);
  });

  it('vetB1 (otra clínica): 404 CITA_NO_ENCONTRADA y no se modifica', async () => {
    const cita = citaA();
    const previa = crearHistoria(db, cita.id);

    esperarError(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetB1, NUEVA), 404, 'CITA_NO_ENCONTRADA');

    expect(historias()).toEqual([previa]);
  });

  it('una cita inexistente: 404 CITA_NO_ENCONTRADA', async () => {
    esperarError(await pedir('PUT', rutaHistoria(idInexistente()), esc.usuarios.vetA1, NUEVA), 404, 'CITA_NO_ENCONTRADA');
  });

  it('la historia de otra cita no se toca al editar la propia', async () => {
    const cita = citaA();
    const ajena = citaA({ fechaHora: enDias(0, 13, 0) });
    crearHistoria(db, cita.id);
    const historiaAjena = crearHistoria(db, ajena.id, { diagnostico: 'No me toques' });

    esperarExito(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, { diagnostico: 'Solo la mía' }));

    expect(historiaDe(ajena.id)).toEqual(historiaAjena);
  });

  it.each(casos(['estado'], [['PENDIENTE'], ['CONFIRMADA'], ['CANCELADA'], ['NO_ASISTIO']]))(
    'cita $estado con una historia anómala: 422 HISTORIA_NO_PERMITIDA (antes que el 404 y el plazo)',
    async ({ estado }) => {
      const cita = citaA({ estado });
      const previa = crearHistoria(db, cita.id);
      moverReloj(new Date(AHORA.getTime() + VENTANA_MS + MS_HORA));

      esperarError(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, NUEVA), 422, 'HISTORIA_NO_PERMITIDA');

      expect(historias()).toEqual([previa]);
    }
  );

  it('orden: vetA2 sobre cita sin historia recibe 403 (asignado antes que el 404)', async () => {
    const cita = citaA();

    esperarError(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA2, NUEVA), 403, 'NO_ES_VETERINARIO_ASIGNADO');
  });

  it.each(
    casos(['quien'], [['adminA'], ['adminB'], ['cliente1'], ['superAdmin']])
  )('$quien: 403 ROL_NO_PERMITIDO y no se modifica', async ({ quien }) => {
    const cita = citaA();
    const previa = crearHistoria(db, cita.id);

    esperarError(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios[quien], NUEVA), 403, 'ROL_NO_PERMITIDO');

    expect(historias()).toEqual([previa]);
  });

  it('sin token: 401', async () => {
    const cita = citaA();
    esperarError(await pedir('PUT', rutaHistoria(cita.id), undefined, NUEVA), 401, 'TOKEN_INVALIDO');
  });

  it('cuerpo inválido: 400 (diagnóstico corto, citaId en el body) y la historia no cambia', async () => {
    const cita = citaA();
    const previa = crearHistoria(db, cita.id);

    const corto = esperarError(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, { diagnostico: 'ab' }), 400, 'VALIDATION_ERROR');
    const extra = esperarError(
      await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, { diagnostico: 'Otitis', citaId: idInexistente() }),
      400,
      'VALIDATION_ERROR'
    );

    expect(campos(corto)).toEqual(['diagnostico']);
    expect(campos(extra)).toEqual(['citaId']);
    expect(historias()).toEqual([previa]);
  });

  it('carrera: updateMany sin filas afectadas (la historia desapareció) -> 404 HISTORIA_NO_ENCONTRADA', async () => {
    const cita = citaA();
    crearHistoria(db, cita.id);
    jest.spyOn(db.historiaClinica, 'updateMany').mockResolvedValueOnce({ count: 0 });

    esperarError(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, NUEVA), 404, 'HISTORIA_NO_ENCONTRADA');
  });

  it('un fallo de la BD al actualizar: 500 y la historia no cambia', async () => {
    silenciarConsola();
    const cita = citaA();
    const previa = crearHistoria(db, cita.id);
    db.$failNext('historiaClinica', 'updateMany', new Error('boom'));

    esperarError(await pedir('PUT', rutaHistoria(cita.id), esc.usuarios.vetA1, NUEVA), 500, 'ERROR_INTERNO');

    expect(historias()).toEqual([previa]);
  });
});

// =============================================================================================
// GET /api/citas/:id/historia
// =============================================================================================
describe('GET /api/citas/:id/historia (leer)', () => {
  it('vetA1 (el asignado) la lee con la cita EN_CURSO: 200 con los 8 campos', async () => {
    const cita = citaA();
    const previa = crearHistoria(db, cita.id, { receta: 'Receta', observaciones: 'Obs' });

    const res = await pedir('GET', rutaHistoria(cita.id), esc.usuarios.vetA1);

    const data = esperarExito(res);
    expect(res.body.message).toBe('Historia clínica obtenida');
    expect(Object.keys(data).sort()).toEqual(CAMPOS_HISTORIA);
    expect(data).toEqual({
      id: previa.id,
      citaId: cita.id,
      diagnostico: 'Diagnóstico de prueba',
      receta: 'Receta',
      observaciones: 'Obs',
      createdAt: previa.createdAt.toISOString(),
      updatedAt: previa.updatedAt.toISOString(),
      editableHasta: new Date(previa.createdAt.getTime() + VENTANA_MS).toISOString(),
    });
    noFiltraPassword(res);
  });

  it('adminA (su clínica) la lee aunque la cita siga EN_CURSO y sea de otro veterinario', async () => {
    const cita = citaA({ veterinarioId: esc.usuarios.vetA2.id });
    crearHistoria(db, cita.id);

    const data = esperarExito(await pedir('GET', rutaHistoria(cita.id), esc.usuarios.adminA));

    expect(data.citaId).toBe(cita.id);
  });

  it('cliente1 (dueño de la mascota) la lee cuando la cita está COMPLETADA', async () => {
    const cita = citaA({ estado: 'COMPLETADA' });
    crearHistoria(db, cita.id, { diagnostico: 'Diagnóstico para el dueño' });

    const data = esperarExito(await pedir('GET', rutaHistoria(cita.id), esc.usuarios.cliente1));

    expect(data.diagnostico).toBe('Diagnóstico para el dueño');
  });

  it('cliente1 con la cita EN_CURSO: 404 HISTORIA_NO_ENCONTRADA (es un borrador del veterinario)', async () => {
    const cita = citaA({ estado: 'EN_CURSO' });
    crearHistoria(db, cita.id, { diagnostico: 'Borrador secreto' });

    const res = await pedir('GET', rutaHistoria(cita.id), esc.usuarios.cliente1);

    esperarError(res, 404, 'HISTORIA_NO_ENCONTRADA');
    expect(res.text).not.toContain('Borrador secreto');
  });

  it('en cuanto la cita pasa a COMPLETADA el cliente ya ve la historia', async () => {
    const cita = citaA({ estado: 'EN_CURSO' });
    crearHistoria(db, cita.id);
    esperarError(await pedir('GET', rutaHistoria(cita.id), esc.usuarios.cliente1), 404, 'HISTORIA_NO_ENCONTRADA');

    await db.cita.updateMany({ where: { id: cita.id }, data: { estado: 'COMPLETADA' } });

    esperarExito(await pedir('GET', rutaHistoria(cita.id), esc.usuarios.cliente1));
  });

  it.each(
    casos(['quien', 'status', 'code'], [
      ['cliente2', 404, 'CITA_NO_ENCONTRADA'], // otra persona: no es dueño de la mascota
      ['adminB', 404, 'CITA_NO_ENCONTRADA'], // otra clínica
      ['vetA2', 404, 'CITA_NO_ENCONTRADA'], // compañero: la lectura solo alcanza SUS citas
      ['vetB1', 404, 'CITA_NO_ENCONTRADA'],
      ['superAdmin', 403, 'ROL_NO_PERMITIDO'], // datos sensibles
    ])
  )('$quien: $status $code (no ve la historia ni sabe que existe)', async ({ quien, status, code }) => {
    const cita = citaA({ estado: 'COMPLETADA' });
    crearHistoria(db, cita.id, { diagnostico: 'Dato sensible' });

    const res = await pedir('GET', rutaHistoria(cita.id), esc.usuarios[quien]);

    esperarError(res, status, code);
    expect(res.text).not.toContain('Dato sensible');
  });

  it('una cita visible pero sin historia: 404 HISTORIA_NO_ENCONTRADA para vet, admin y cliente', async () => {
    const cita = citaA({ estado: 'COMPLETADA' });

    esperarError(await pedir('GET', rutaHistoria(cita.id), esc.usuarios.vetA1), 404, 'HISTORIA_NO_ENCONTRADA');
    esperarError(await pedir('GET', rutaHistoria(cita.id), esc.usuarios.adminA), 404, 'HISTORIA_NO_ENCONTRADA');
    esperarError(await pedir('GET', rutaHistoria(cita.id), esc.usuarios.cliente1), 404, 'HISTORIA_NO_ENCONTRADA');
  });

  it('una cita inexistente: 404 CITA_NO_ENCONTRADA', async () => {
    esperarError(await pedir('GET', rutaHistoria(idInexistente()), esc.usuarios.adminA), 404, 'CITA_NO_ENCONTRADA');
  });

  it('un UUID inválido: 400; sin token: 401', async () => {
    const error = esperarError(await pedir('GET', '/api/citas/xyz/historia', esc.usuarios.adminA), 400, 'VALIDATION_ERROR');

    expect(campos(error)).toEqual(['id']);
    esperarError(await pedir('GET', rutaHistoria(idInexistente()), undefined), 401, 'TOKEN_INVALIDO');
  });

  it('la lectura no modifica nada', async () => {
    const cita = citaA();
    crearHistoria(db, cita.id);
    const antes = historias();

    esperarExito(await pedir('GET', rutaHistoria(cita.id), esc.usuarios.vetA1));

    expect(historias()).toEqual(antes);
  });

  it('llamado directamente, un SUPER_ADMIN (alcance global) tampoco ve la historia: 404 HISTORIA_NO_ENCONTRADA', async () => {
    const cita = citaA({ estado: 'COMPLETADA' });
    crearHistoria(db, cita.id);

    await expect(historiaService.obtener(esc.usuarios.superAdmin, cita.id)).rejects.toMatchObject({
      status: 404,
      code: 'HISTORIA_NO_ENCONTRADA',
    });
  });

  it('llamado directamente sin tenant: crear y actualizar fallan con 500 TENANT_REQUERIDO (no consultan sin filtro)', async () => {
    const cita = citaA();

    await expect(historiaService.crear(undefined, esc.usuarios.vetA1, cita.id, NUEVA)).rejects.toMatchObject({ status: 500, code: 'TENANT_REQUERIDO' });
    await expect(historiaService.actualizar(null, esc.usuarios.vetA1, cita.id, NUEVA)).rejects.toMatchObject({ status: 500, code: 'TENANT_REQUERIDO' });
  });
});

// =============================================================================================
// GET /api/mascotas/:id/historial
// =============================================================================================
describe('GET /api/mascotas/:id/historial', () => {
  /**
   * firulais (cliente1) tiene cuatro historias:
   *   c1  A  COMPLETADA  hace 10 días   vetA1
   *   c2  A  COMPLETADA  hace 2 días    vetA2   (de un compañero)
   *   c3  A  EN_CURSO    hoy            vetA1   (borrador: el cliente no la ve)
   *   c4  B  COMPLETADA  hace 5 días    vetB1   (otra clínica)
   * Se insertan en desorden para comprobar el orden por cita.fechaHora descendente.
   */
  function escenarioHistorial() {
    const c2 = citaA({ estado: 'COMPLETADA', fechaHora: enDias(-2, 9, 0), veterinarioId: esc.usuarios.vetA2.id });
    const c4 = citaB(esc.mascotas.firulais, { estado: 'COMPLETADA', fechaHora: enDias(-5, 9, 0) });
    const c1 = citaA({ estado: 'COMPLETADA', fechaHora: enDias(-10, 9, 0) });
    const c3 = citaA({ estado: 'EN_CURSO', fechaHora: enDias(0, 11, 0) });
    const h = {
      c2: crearHistoria(db, c2.id, { diagnostico: 'Dos' }),
      c4: crearHistoria(db, c4.id, { diagnostico: 'Cuatro' }),
      c1: crearHistoria(db, c1.id, { diagnostico: 'Uno', receta: 'R1', observaciones: 'O1' }),
      c3: crearHistoria(db, c3.id, { diagnostico: 'Tres (borrador)' }),
    };
    return { c1, c2, c3, c4, h };
  }

  const diagnosticos = (data) => data.map((e) => e.diagnostico);

  it('cliente1: solo historias de citas COMPLETADA (de todas las clínicas), de la más reciente a la más antigua', async () => {
    escenarioHistorial();

    const res = await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.cliente1);

    const data = esperarExito(res);
    expect(res.body.message).toBe('Historial clínico obtenido');
    expect(res.body.meta).toEqual({ total: 3 });
    expect(diagnosticos(data)).toEqual(['Dos', 'Cuatro', 'Uno']);
    expect(res.text).not.toContain('borrador');
  });

  it('cada entrada trae exactamente los campos de la historia y el resumen de su cita', async () => {
    const { c1, h } = escenarioHistorial();

    const data = esperarExito(await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.cliente1));

    const uno = data.find((e) => e.diagnostico === 'Uno');
    expect(Object.keys(uno).sort()).toEqual(CAMPOS_ENTRADA);
    expect(Object.keys(uno.cita).sort()).toEqual(['clinica', 'estado', 'fechaHora', 'id', 'servicio', 'veterinario']);
    expect(uno).toEqual({
      id: h.c1.id,
      citaId: c1.id,
      diagnostico: 'Uno',
      receta: 'R1',
      observaciones: 'O1',
      createdAt: h.c1.createdAt.toISOString(),
      updatedAt: h.c1.updatedAt.toISOString(),
      editableHasta: new Date(h.c1.createdAt.getTime() + VENTANA_MS).toISOString(),
      cita: {
        id: c1.id,
        fechaHora: c1.fechaHora.toISOString(),
        estado: 'COMPLETADA',
        clinica: { id: esc.clinicas.A.id, nombre: 'Clínica Norte' },
        servicio: { id: esc.servicios.consultaA.id, nombre: 'Consulta general', nombreIcono: 'Stethoscope' },
        veterinario: { id: esc.usuarios.vetA1.id, nombre: 'Vet A1' },
      },
    });
    // la entrada de otra clínica lleva SU clínica, servicio y veterinario
    const cuatro = data.find((e) => e.diagnostico === 'Cuatro');
    expect(cuatro.cita.clinica).toEqual({ id: esc.clinicas.B.id, nombre: 'Clínica Sur' });
    expect(cuatro.cita.servicio.nombre).toBe('Peluquería');
    expect(cuatro.cita.veterinario).toEqual({ id: esc.usuarios.vetB1.id, nombre: 'Vet B1' });
  });

  it('la respuesta no filtra el enlace de la reunión ni datos sensibles', async () => {
    const cita = citaA({ estado: 'COMPLETADA', fechaHora: enDias(-1, 9, 0), modalidad: 'VIRTUAL', linkReunion: 'https://meet.jit.si/vetsaas-secreto' });
    crearHistoria(db, cita.id);

    const res = await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.cliente1);

    esperarExito(res);
    expect(res.text).not.toContain('vetsaas-secreto');
    expect(res.text).not.toContain('linkReunion');
    noFiltraPassword(res);
  });

  it('adminA: todas las de SU clínica (también las de compañeros y los borradores) y ninguna de la clínica B', async () => {
    escenarioHistorial();

    const res = await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.adminA);

    const data = esperarExito(res);
    expect(res.body.meta).toEqual({ total: 3 });
    expect(diagnosticos(data)).toEqual(['Tres (borrador)', 'Dos', 'Uno']);
    expect(data.every((e) => e.cita.clinica.id === esc.clinicas.A.id)).toBe(true);
  });

  it('vetA2 ve también las historias de las citas de su compañero vetA1 (misma clínica)', async () => {
    escenarioHistorial();

    const data = esperarExito(await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.vetA2));

    expect(diagnosticos(data)).toEqual(['Tres (borrador)', 'Dos', 'Uno']);
  });

  it('adminB (la mascota tiene una cita en B): solo la historia de B, ninguna de A', async () => {
    escenarioHistorial();

    const res = await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.adminB);

    const data = esperarExito(res);
    expect(diagnosticos(data)).toEqual(['Cuatro']);
    expect(res.body.meta).toEqual({ total: 1 });
    expect(res.text).not.toContain('Tres (borrador)');
  });

  it('el historial es solo de ESA mascota: las historias de otras mascotas no se mezclan', async () => {
    escenarioHistorial();
    const citaMichi = citaA({ mascotaId: esc.mascotas.michi.id, estado: 'COMPLETADA', fechaHora: enDias(-1, 9, 0) });
    crearHistoria(db, citaMichi.id, { diagnostico: 'De Michi' });

    const deFirulais = esperarExito(await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.adminA));
    const deMichi = esperarExito(await pedir('GET', rutaHistorial(esc.mascotas.michi.id), esc.usuarios.cliente2));

    expect(diagnosticos(deFirulais)).not.toContain('De Michi');
    expect(diagnosticos(deMichi)).toEqual(['De Michi']);
  });

  it('una mascota con citas pero sin historias: 200 con lista vacía y total 0', async () => {
    citaA({ estado: 'COMPLETADA' });

    const res = await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.cliente1);

    expect(esperarExito(res)).toEqual([]);
    expect(res.body.meta).toEqual({ total: 0 });
  });

  it('un cliente sin citas en su mascota: 200 lista vacía (la mascota es suya)', async () => {
    expect(esperarExito(await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.cliente1))).toEqual([]);
  });

  it('cliente2 sobre la mascota de cliente1: 404 MASCOTA_NO_ENCONTRADA y no ve nada', async () => {
    escenarioHistorial();

    const res = await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.cliente2);

    esperarError(res, 404, 'MASCOTA_NO_ENCONTRADA');
    expect(res.text).not.toContain('Uno');
  });

  it('adminB sobre una mascota sin citas en B (solo las tiene en A): 404 MASCOTA_NO_ENCONTRADA', async () => {
    citaA({ estado: 'COMPLETADA' });
    const cita = citaA({ estado: 'COMPLETADA', fechaHora: enDias(-3, 9, 0) });
    crearHistoria(db, cita.id, { diagnostico: 'Solo en A' });

    const res = await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.adminB);

    esperarError(res, 404, 'MASCOTA_NO_ENCONTRADA');
    expect(res.text).not.toContain('Solo en A');
  });

  it('vetB1 igual que adminB: sin citas de la mascota en su clínica, 404', async () => {
    const cita = citaA({ estado: 'COMPLETADA' });
    crearHistoria(db, cita.id);

    esperarError(await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.vetB1), 404, 'MASCOTA_NO_ENCONTRADA');
  });

  it('una mascota inexistente: 404 MASCOTA_NO_ENCONTRADA para cliente, admin y vet', async () => {
    const id = idInexistente();

    esperarError(await pedir('GET', rutaHistorial(id), esc.usuarios.cliente1), 404, 'MASCOTA_NO_ENCONTRADA');
    esperarError(await pedir('GET', rutaHistorial(id), esc.usuarios.adminA), 404, 'MASCOTA_NO_ENCONTRADA');
    esperarError(await pedir('GET', rutaHistorial(id), esc.usuarios.vetA1), 404, 'MASCOTA_NO_ENCONTRADA');
  });

  it('una mascota cuyo dueño no es cliente pero sin citas en la clínica: 404 para el personal', async () => {
    esperarError(await pedir('GET', rutaHistorial(esc.mascotas.mascotaDeAdmin.id), esc.usuarios.adminA), 404, 'MASCOTA_NO_ENCONTRADA');
  });

  it('empate de fecha: ambas entradas salen (orden estable) y la mascota de otro cliente no aparece', async () => {
    const otra = crearMascota(db, esc.usuarios.cliente1.id, { nombre: 'Segunda' });
    const fecha = enDias(-1, 9, 0);
    const a = citaA({ estado: 'COMPLETADA', fechaHora: fecha });
    const b = citaA({ estado: 'COMPLETADA', fechaHora: fecha, mascotaId: esc.mascotas.firulais.id, veterinarioId: esc.usuarios.vetA2.id });
    crearHistoria(db, a.id, { diagnostico: 'Empate 1' });
    crearHistoria(db, b.id, { diagnostico: 'Empate 2' });
    const c = citaA({ estado: 'COMPLETADA', fechaHora: fecha, mascotaId: otra.id });
    crearHistoria(db, c.id, { diagnostico: 'Otra mascota' });

    const data = esperarExito(await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.cliente1));

    expect(diagnosticos(data).sort()).toEqual(['Empate 1', 'Empate 2']);
  });

  it('consulta las historias por la relación cita (mascota y clínica / estado) y no modifica nada', async () => {
    escenarioHistorial();
    const antes = historias();
    const buscar = jest.spyOn(db.historiaClinica, 'findMany');

    await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.cliente1);
    await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.adminA);

    expect(buscar.mock.calls[0][0].where).toEqual({ cita: { mascotaId: esc.mascotas.firulais.id, estado: 'COMPLETADA' } });
    expect(buscar.mock.calls[1][0].where).toEqual({ cita: { mascotaId: esc.mascotas.firulais.id, clinicaId: esc.clinicas.A.id } });
    expect(historias()).toEqual(antes);
  });

  it('superAdmin: 403 ROL_NO_PERMITIDO; sin token 401; UUID inválido 400', async () => {
    escenarioHistorial();

    esperarError(await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.superAdmin), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), undefined), 401, 'TOKEN_INVALIDO');
    const error = esperarError(await pedir('GET', '/api/mascotas/abc/historial', esc.usuarios.cliente1), 400, 'VALIDATION_ERROR');
    expect(campos(error)).toEqual(['id']);
  });

  it('un fallo de la BD al listar las historias: 500 ERROR_INTERNO', async () => {
    silenciarConsola();
    citaA({ estado: 'COMPLETADA' });
    db.$failNext('historiaClinica', 'findMany', new Error('conexión rota'));

    const res = await pedir('GET', rutaHistorial(esc.mascotas.firulais.id), esc.usuarios.cliente1);

    esperarError(res, 500, 'ERROR_INTERNO');
    expect(res.text).not.toContain('conexión rota');
  });

  it('llamado directamente, un SUPER_ADMIN (sin clínica) falla con 500 TENANT_REQUERIDO en vez de consultar sin filtro', async () => {
    citaA({ estado: 'COMPLETADA' });

    await expect(historiaService.historialMascota(esc.usuarios.superAdmin, esc.mascotas.firulais.id)).rejects.toMatchObject({
      status: 500,
      code: 'TENANT_REQUERIDO',
    });
  });
});
