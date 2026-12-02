jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// PATCH /api/citas/:id/estado y POST /api/citas/:id/iniciar-virtual: transiciones por rol, momento
// (antes/después de la hora), ventana de la videollamada, vet asignado y conflictos de concurrencia.
// Reloj congelado: AHORA = lunes 2030-01-14T12:00:00Z. Las reglas puras están en
// tests/unit/cita.rules.test.js; aquí se comprueba el cableado (ruta + servicio) y el estado de la BD.

const crypto = require('crypto');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const citaService = require('../../src/modules/citas/cita.service');
const { api, esperarExito, esperarError, noFiltraPassword } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearCita, crearUsuario } = require('../helpers/factories');
const { AHORA, congelarReloj, moverReloj, restaurarReloj, enMin, enDias } = require('../helpers/reloj');

const MS_MIN = 60 * 1000;
const LINK = 'https://meet.jit.si/vetsaas-6f1c1c52-8a4e-4b7e-9d3a-1f2e3d4c5b6a';
const LINK_NUEVO = /^https:\/\/meet\.jit\.si\/vetsaas-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ESTADOS = ['PENDIENTE', 'CONFIRMADA', 'EN_CURSO', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO', 'RECHAZADA'];
// Transiciones que el mapa TRANSICIONES permite (con el rol adecuado); el resto es 422.
const VALIDAS = new Set([
  'PENDIENTE>CONFIRMADA',
  'PENDIENTE>RECHAZADA',
  'PENDIENTE>CANCELADA',
  'CONFIRMADA>CANCELADA',
  'CONFIRMADA>EN_CURSO',
  'CONFIRMADA>NO_ASISTIO',
  'EN_CURSO>COMPLETADA',
]);
const MOTIVO = 'La clínica no atiende ese día';
// Cuerpo del PATCH: rechazar exige motivoRechazo (si no, Zod responde 400 antes de evaluar nada).
const cuerpoEstado = (estado) => (estado === 'RECHAZADA' ? { estado, motivoRechazo: MOTIVO } : { estado });

const casos = (claves, datos) => datos.map((fila) => Object.fromEntries(claves.map((c, i) => [c, fila[i]])));

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

// --- datos y peticiones -------------------------------------------------------------------------

// Cita de cliente1 (firulais) con vetA1 en la clínica A, mañana a las 10:00 UTC (30 min). `over` la modifica.
const nueva = (over = {}) =>
  crearCita(db, {
    clinicaId: esc.clinicas.A.id,
    servicioId: esc.servicios.consultaA.id,
    veterinarioId: esc.usuarios.vetA1.id,
    mascotaId: esc.mascotas.firulais.id,
    fechaHora: enDias(1, 10, 0),
    ...over,
  });
// Virtual CONFIRMADA con enlace ya generado (como queda al crearla y confirmarla).
const virtual = (over = {}) => nueva({ modalidad: 'VIRTUAL', estado: 'CONFIRMADA', linkReunion: LINK, ...over });
// Cita en un momento: 'futura' = mañana 10:00 (aún no empieza); 'iniciada' = empezó hace 30 min.
const enMomento = (momento) => (momento === 'iniciada' ? enMin(-30) : enDias(1, 10, 0));

const fila = (id) => db.$tabla('cita').find((f) => f.id === id);
const cambiar = (usuario, id, body) => api().patch(`/api/citas/${id}/estado`).set('Authorization', bearer(usuario)).send(body);
const iniciar = (usuario, id) => api().post(`/api/citas/${id}/iniciar-virtual`).set('Authorization', bearer(usuario));
const obtener = (usuario, id) => api().get(`/api/citas/${id}`).set('Authorization', bearer(usuario));
const campos = (error) => error.details.map((d) => d.campo);
// Mueve el reloj a (fechaHora de la cita + delta ms). Firma los tokens DESPUÉS de llamarla.
const relojEnCita = (cita, deltaMs) => moverReloj(new Date(cita.fechaHora.getTime() + deltaMs));

// =================================================================================================
// PATCH /api/citas/:id/estado
// =================================================================================================

describe('PATCH /api/citas/:id/estado - transiciones permitidas', () => {
  it.each(
    casos(['rol', 'desde', 'hasta', 'momento'], [
      ['adminA', 'PENDIENTE', 'CONFIRMADA', 'futura'],
      ['vetA1', 'PENDIENTE', 'CONFIRMADA', 'futura'],
      ['adminA', 'PENDIENTE', 'RECHAZADA', 'futura'],
      ['vetA1', 'PENDIENTE', 'RECHAZADA', 'futura'],
      ['adminA', 'PENDIENTE', 'RECHAZADA', 'iniciada'], // una solicitud vencida sí se puede rechazar
      ['cliente1', 'PENDIENTE', 'CANCELADA', 'futura'],
      ['cliente1', 'CONFIRMADA', 'CANCELADA', 'futura'],
      ['adminA', 'CONFIRMADA', 'CANCELADA', 'futura'],
      ['vetA1', 'CONFIRMADA', 'CANCELADA', 'futura'],
      ['vetA1', 'CONFIRMADA', 'EN_CURSO', 'futura'],
      ['vetA1', 'CONFIRMADA', 'EN_CURSO', 'iniciada'],
      ['vetA1', 'EN_CURSO', 'COMPLETADA', 'iniciada'],
      ['adminA', 'CONFIRMADA', 'NO_ASISTIO', 'iniciada'],
      ['vetA1', 'CONFIRMADA', 'NO_ASISTIO', 'iniciada'],
    ])
  )('$rol: $desde -> $hasta (cita $momento) -> 200', async ({ rol, desde, hasta, momento }) => {
    const cita = nueva({ estado: desde, fechaHora: enMomento(momento) });
    const antes = fila(cita.id);

    const res = await cambiar(esc.usuarios[rol], cita.id, cuerpoEstado(hasta));

    const data = esperarExito(res);
    expect(data.id).toBe(cita.id);
    expect(data.estado).toBe(hasta);
    noFiltraPassword(res);
    // BD: SOLO cambia el estado (iniciadaEn al pasar a EN_CURSO; respondidaEn, leidaEn y motivoRechazo al
    // responder una solicitud); nada más se toca
    const respondida = desde === 'PENDIENTE' && hasta !== 'CANCELADA';
    const esperada = {
      ...antes,
      estado: hasta,
      ...(hasta === 'EN_CURSO' ? { iniciadaEn: AHORA } : {}),
      ...(respondida ? { respondidaEn: AHORA, leidaEn: AHORA } : {}),
      ...(hasta === 'RECHAZADA' ? { motivoRechazo: MOTIVO } : {}),
    };
    expect(fila(cita.id)).toEqual(esperada);
  });

  it('la respuesta incluye servicio, veterinario, mascota y clínica', async () => {
    const cita = nueva();

    const data = esperarExito(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'CONFIRMADA' }));

    expect(data.servicio).toEqual({ id: esc.servicios.consultaA.id, nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30 });
    expect(data.veterinario).toEqual({ id: esc.usuarios.vetA1.id, nombre: 'Vet A1' });
    expect(data.mascota).toEqual({ id: esc.mascotas.firulais.id, nombre: 'Firulais', especie: 'Perro' });
    expect(data.clinica).toEqual({ id: esc.clinicas.A.id, nombre: 'Clínica Norte', slug: 'clinica-norte' });
  });

  it('el UPDATE incluye el estado leído (bloqueo optimista) y la clínica de la cita', async () => {
    const cita = nueva({ estado: 'CONFIRMADA' });
    const espia = jest.spyOn(db.cita, 'updateMany');

    esperarExito(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'CANCELADA' }));

    expect(espia).toHaveBeenCalledTimes(1);
    expect(espia).toHaveBeenCalledWith({
      where: { id: cita.id, clinicaId: esc.clinicas.A.id, estado: 'CONFIRMADA' },
      data: { estado: 'CANCELADA', motivoCancelacion: null },
    });
  });

  it('aceptar una solicitud: el UPDATE (dentro de la transacción) exige estado PENDIENTE y rellena respondidaEn y leidaEn', async () => {
    const cita = nueva();
    const espia = jest.spyOn(db.cita, 'updateMany');

    esperarExito(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'CONFIRMADA' }));

    expect(db.$calls.transaction).toBe(1);
    expect(espia).toHaveBeenCalledTimes(1);
    expect(espia).toHaveBeenCalledWith({
      where: { id: cita.id, clinicaId: esc.clinicas.A.id, estado: 'PENDIENTE' },
      data: { estado: 'CONFIRMADA', respondidaEn: AHORA, leidaEn: AHORA },
    });
  });

  it('aceptar conserva el leidaEn que ya tenía (solo respondidaEn es nuevo)', async () => {
    const leida = new Date(AHORA.getTime() - 20 * MS_MIN);
    const cita = nueva({ leidaEn: leida });

    const data = esperarExito(await cambiar(esc.usuarios.vetA1, cita.id, { estado: 'CONFIRMADA' }));

    expect(data.leidaEn).toBe(leida.toISOString());
    expect(data.respondidaEn).toBe(AHORA.toISOString());
  });

  it('aceptar NO ocupa el horario de otras solicitudes: las demás PENDIENTE solapadas siguen PENDIENTE (no se rechazan solas)', async () => {
    const primera = nueva();
    const otra = nueva({ mascotaId: esc.mascotas.michi.id });

    esperarExito(await cambiar(esc.usuarios.adminA, primera.id, { estado: 'CONFIRMADA' }));

    expect(fila(primera.id).estado).toBe('CONFIRMADA');
    expect(fila(otra.id)).toMatchObject({ estado: 'PENDIENTE', respondidaEn: null, motivoRechazo: null });
  });

  it('rechazar guarda el motivo recortado y la respuesta lo expone; el estado no pasa por la transacción del candado', async () => {
    const cita = nueva();

    const data = esperarExito(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'RECHAZADA', motivoRechazo: '  Sin agenda ese día  ' }));

    expect(data).toMatchObject({ estado: 'RECHAZADA', motivoRechazo: 'Sin agenda ese día', respondidaEn: AHORA.toISOString(), leidaEn: AHORA.toISOString() });
    expect(db.$calls.transaction).toBe(0);
    expect(db.$calls.queryRaw).toEqual([]);
  });
});

describe('PATCH /api/citas/:id/estado - roles y alcance (403 / 404)', () => {
  it.each(
    casos(['rol', 'desde', 'hasta', 'momento', 'status', 'code'], [
      // rol que no puede hacer esa transición
      ['cliente1', 'PENDIENTE', 'CONFIRMADA', 'futura', 403, 'ROL_NO_PERMITIDO'],
      ['cliente1', 'PENDIENTE', 'RECHAZADA', 'futura', 403, 'ROL_NO_PERMITIDO'],
      // el personal ya no cancela una solicitud pendiente: la rechaza
      ['adminA', 'PENDIENTE', 'CANCELADA', 'futura', 403, 'ROL_NO_PERMITIDO'],
      ['vetA1', 'PENDIENTE', 'CANCELADA', 'futura', 403, 'ROL_NO_PERMITIDO'],
      ['adminA', 'CONFIRMADA', 'EN_CURSO', 'iniciada', 403, 'ROL_NO_PERMITIDO'],
      ['cliente1', 'CONFIRMADA', 'EN_CURSO', 'iniciada', 403, 'ROL_NO_PERMITIDO'],
      ['adminA', 'EN_CURSO', 'COMPLETADA', 'iniciada', 403, 'ROL_NO_PERMITIDO'],
      ['cliente1', 'EN_CURSO', 'COMPLETADA', 'iniciada', 403, 'ROL_NO_PERMITIDO'],
      ['cliente1', 'CONFIRMADA', 'NO_ASISTIO', 'iniciada', 403, 'ROL_NO_PERMITIDO'],
      // veterinario de la clínica pero NO el asignado: 403 (no 404)
      ['vetA2', 'PENDIENTE', 'CONFIRMADA', 'futura', 403, 'NO_ES_VETERINARIO_ASIGNADO'],
      ['vetA2', 'PENDIENTE', 'RECHAZADA', 'futura', 403, 'NO_ES_VETERINARIO_ASIGNADO'],
      ['vetA2', 'CONFIRMADA', 'CANCELADA', 'futura', 403, 'NO_ES_VETERINARIO_ASIGNADO'],
      ['vetA2', 'CONFIRMADA', 'EN_CURSO', 'iniciada', 403, 'NO_ES_VETERINARIO_ASIGNADO'],
      ['vetA2', 'EN_CURSO', 'COMPLETADA', 'iniciada', 403, 'NO_ES_VETERINARIO_ASIGNADO'],
      ['vetA2', 'CONFIRMADA', 'NO_ASISTIO', 'iniciada', 403, 'NO_ES_VETERINARIO_ASIGNADO'],
      // otra clínica / otro dueño: 404 (no se revela que la cita existe)
      ['adminB', 'PENDIENTE', 'CONFIRMADA', 'futura', 404, 'CITA_NO_ENCONTRADA'],
      ['adminB', 'PENDIENTE', 'CANCELADA', 'futura', 404, 'CITA_NO_ENCONTRADA'],
      ['adminB', 'PENDIENTE', 'RECHAZADA', 'futura', 404, 'CITA_NO_ENCONTRADA'],
      ['vetB1', 'PENDIENTE', 'CONFIRMADA', 'futura', 404, 'CITA_NO_ENCONTRADA'],
      ['cliente2', 'PENDIENTE', 'CANCELADA', 'futura', 404, 'CITA_NO_ENCONTRADA'],
      ['cliente2', 'PENDIENTE', 'CONFIRMADA', 'futura', 404, 'CITA_NO_ENCONTRADA'],
      // el SUPER_ADMIN no escribe citas: lo corta authorize
      ['superAdmin', 'PENDIENTE', 'CONFIRMADA', 'futura', 403, 'ROL_NO_PERMITIDO'],
      ['superAdmin', 'PENDIENTE', 'CANCELADA', 'futura', 403, 'ROL_NO_PERMITIDO'],
    ])
  )('$rol: $desde -> $hasta -> $status $code y la cita queda intacta', async ({ rol, desde, hasta, momento, status, code }) => {
    const cita = nueva({ estado: desde, fechaHora: enMomento(momento) });
    const antes = fila(cita.id);

    const res = await cambiar(esc.usuarios[rol], cita.id, cuerpoEstado(hasta));

    esperarError(res, status, code);
    expect(fila(cita.id)).toEqual(antes);
  });

  it('el 404 por otra clínica es idéntico al de una cita inexistente (no se filtra la existencia)', async () => {
    const cita = nueva();

    const ajena = await cambiar(esc.usuarios.adminB, cita.id, { estado: 'CONFIRMADA' });
    const inexistente = await cambiar(esc.usuarios.adminB, crypto.randomUUID(), { estado: 'CONFIRMADA' });

    esperarError(ajena, 404, 'CITA_NO_ENCONTRADA');
    expect(ajena.body).toEqual(inexistente.body);
  });

  it('un ADMIN de A no puede tocar la cita de B (404) y la cita de B queda intacta', async () => {
    const deB = nueva({
      clinicaId: esc.clinicas.B.id,
      servicioId: esc.servicios.peluqueriaB.id,
      veterinarioId: esc.usuarios.vetB1.id,
    });
    const antes = fila(deB.id);

    esperarError(await cambiar(esc.usuarios.adminA, deB.id, { estado: 'CANCELADA' }), 404, 'CITA_NO_ENCONTRADA');
    expect(fila(deB.id)).toEqual(antes);
  });

  it('el CLIENTE dueño puede cancelar su cita aunque sea de OTRA clínica (el alcance del cliente es por mascota)', async () => {
    const deB = nueva({
      clinicaId: esc.clinicas.B.id,
      servicioId: esc.servicios.peluqueriaB.id,
      veterinarioId: esc.usuarios.vetB1.id,
    });

    esperarExito(await cambiar(esc.usuarios.cliente1, deB.id, { estado: 'CANCELADA' }));
    expect(fila(deB.id).estado).toBe('CANCELADA');
  });

  it('el 422 (transición inexistente) gana sobre el 403 de rol: cliente PENDIENTE -> COMPLETADA es 422', async () => {
    const cita = nueva();
    esperarError(await cambiar(esc.usuarios.cliente1, cita.id, { estado: 'COMPLETADA' }), 422, 'TRANSICION_INVALIDA');
  });

  it('el 404 de alcance gana sobre todo lo demás: cliente ajeno pide una transición inexistente -> 404', async () => {
    const cita = nueva();
    esperarError(await cambiar(esc.usuarios.cliente2, cita.id, { estado: 'COMPLETADA' }), 404, 'CITA_NO_ENCONTRADA');
  });

  it('sin token -> 401 TOKEN_INVALIDO', async () => {
    const cita = nueva();
    esperarError(await api().patch(`/api/citas/${cita.id}/estado`).send({ estado: 'CONFIRMADA' }), 401, 'TOKEN_INVALIDO');
  });

  it('cliente desactivado -> 401 USUARIO_INACTIVO', async () => {
    const cita = nueva();
    esperarError(await cambiar(esc.usuarios.clienteInactivo, cita.id, { estado: 'CANCELADA' }), 401, 'USUARIO_INACTIVO');
  });

  it('defensa: VETERINARIO sin clinicaId en la BD -> 500 TENANT_REQUERIDO y la cita queda intacta', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const huerfano = crearUsuario(db, 'VETERINARIO', { clinicaId: null });
    const cita = nueva();
    const antes = fila(cita.id);

    esperarError(await cambiar(huerfano, cita.id, { estado: 'CONFIRMADA' }), 500, 'TENANT_REQUERIDO');
    expect(fila(cita.id)).toEqual(antes);
  });
});

describe('PATCH /api/citas/:id/estado - transiciones inexistentes (422 TRANSICION_INVALIDA)', () => {
  const invalidas = [];
  for (const desde of ESTADOS) {
    for (const hasta of ESTADOS) {
      if (!VALIDAS.has(`${desde}>${hasta}`)) invalidas.push({ desde, hasta });
    }
  }

  it.each(invalidas)('$desde -> $hasta -> 422 y la cita no cambia (vet asignado)', async ({ desde, hasta }) => {
    const cita = nueva({ estado: desde, fechaHora: enMin(-30) });
    const antes = fila(cita.id);

    esperarError(await cambiar(esc.usuarios.vetA1, cita.id, cuerpoEstado(hasta)), 422, 'TRANSICION_INVALIDA');
    expect(fila(cita.id)).toEqual(antes);
  });

  it.each(['COMPLETADA', 'CANCELADA', 'NO_ASISTIO', 'RECHAZADA'])('%s es un estado final: ningún rol puede sacarla de ahí', async (final) => {
    const cita = nueva({ estado: final, fechaHora: enMin(-30) });
    for (const rol of ['adminA', 'vetA1', 'cliente1']) {
      for (const destino of ['CONFIRMADA', 'CANCELADA', 'EN_CURSO', 'RECHAZADA']) {
        esperarError(await cambiar(esc.usuarios[rol], cita.id, cuerpoEstado(destino)), 422, 'TRANSICION_INVALIDA');
      }
    }
    expect(fila(cita.id).estado).toBe(final);
  });

  it('cancelar dos veces: la primera 200 y la segunda 422 sin pisar el motivo guardado', async () => {
    const cita = nueva();
    esperarExito(await cambiar(esc.usuarios.cliente1, cita.id, { estado: 'CANCELADA', motivoCancelacion: 'Viaje' }));

    esperarError(await cambiar(esc.usuarios.cliente1, cita.id, { estado: 'CANCELADA', motivoCancelacion: 'Otro motivo' }), 422, 'TRANSICION_INVALIDA');

    expect(fila(cita.id)).toMatchObject({ estado: 'CANCELADA', motivoCancelacion: 'Viaje' });
  });
});

describe('PATCH /api/citas/:id/estado - cancelar', () => {
  it('el CLIENTE dueño cancela con motivo: 200 y el motivo queda en la BD y en la respuesta', async () => {
    const cita = nueva();

    const data = esperarExito(await cambiar(esc.usuarios.cliente1, cita.id, { estado: 'CANCELADA', motivoCancelacion: 'No puedo asistir' }));

    expect(data).toMatchObject({ estado: 'CANCELADA', motivoCancelacion: 'No puedo asistir' });
    expect(fila(cita.id)).toMatchObject({ estado: 'CANCELADA', motivoCancelacion: 'No puedo asistir' });
  });

  it.each([
    { nombre: 'se recorta con trim', motivo: '  Viaje  ', esperado: 'Viaje' },
    { nombre: 'solo espacios -> null', motivo: '   ', esperado: null },
    { nombre: 'cadena vacía -> null', motivo: '', esperado: null },
    { nombre: 'ausente -> null', motivo: undefined, esperado: null },
    { nombre: '500 caracteres exactos es válido', motivo: 'x'.repeat(500), esperado: 'x'.repeat(500) },
  ])('motivoCancelacion $nombre', async ({ motivo, esperado }) => {
    const cita = nueva({ estado: 'CONFIRMADA' });

    esperarExito(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'CANCELADA', motivoCancelacion: motivo }));

    expect(fila(cita.id).motivoCancelacion).toBe(esperado);
  });

  it('motivoCancelacion se IGNORA si el estado destino no es CANCELADA (PENDIENTE -> CONFIRMADA)', async () => {
    const cita = nueva();

    const data = esperarExito(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'CONFIRMADA', motivoCancelacion: 'texto suelto' }));

    expect(data.motivoCancelacion).toBeNull();
    expect(fila(cita.id).motivoCancelacion).toBeNull();
  });

  it('motivoCancelacion de 501 caracteres -> 400', async () => {
    const cita = nueva();
    const res = await cambiar(esc.usuarios.cliente1, cita.id, { estado: 'CANCELADA', motivoCancelacion: 'x'.repeat(501) });
    expect(campos(esperarError(res, 400, 'VALIDATION_ERROR'))).toContain('motivoCancelacion');
    expect(fila(cita.id).estado).toBe('PENDIENTE');
  });

  it.each(
    casos(['nombre', 'deltaMs', 'status'], [
      ['1 ms antes de la hora', -1, 200],
      ['a la hora exacta', 0, 422],
      ['con la cita en curso (+10 min)', 10 * MS_MIN, 422],
      ['2 horas después', 120 * MS_MIN, 422],
    ])
  )('cancelar $nombre -> $status', async ({ deltaMs, status }) => {
    const cita = nueva();
    relojEnCita(cita, deltaMs); // tokens firmados DESPUÉS de mover el reloj

    const res = await cambiar(esc.usuarios.cliente1, cita.id, { estado: 'CANCELADA' });

    if (status === 200) {
      expect(esperarExito(res).estado).toBe('CANCELADA');
      expect(fila(cita.id).estado).toBe('CANCELADA');
    } else {
      esperarError(res, 422, 'TRANSICION_INVALIDA');
      expect(fila(cita.id).estado).toBe('PENDIENTE');
    }
  });

  it.each(['adminA', 'vetA1'])('el personal (%s) tampoco puede cancelar una vez pasada la hora', async (rol) => {
    const cita = nueva({ estado: 'CONFIRMADA' });
    relojEnCita(cita, 5 * MS_MIN);

    esperarError(await cambiar(esc.usuarios[rol], cita.id, { estado: 'CANCELADA' }), 422, 'TRANSICION_INVALIDA');
    expect(fila(cita.id).estado).toBe('CONFIRMADA');
  });

  it('cancelar libera el horario del veterinario: antes 409, después de cancelar se puede reservar el mismo hueco', async () => {
    const cita = nueva({ estado: 'CONFIRMADA' });
    const reserva = () =>
      api()
        .post('/api/citas')
        .set('Authorization', bearer(esc.usuarios.cliente2))
        .send({
          clinicaId: esc.clinicas.A.id,
          veterinarioId: esc.usuarios.vetA1.id,
          mascotaId: esc.mascotas.michi.id,
          servicioId: esc.servicios.consultaA.id,
          fechaHora: enDias(1, 10, 0),
        });

    esperarError(await reserva(), 409, 'HORARIO_NO_DISPONIBLE');
    esperarExito(await cambiar(esc.usuarios.cliente1, cita.id, { estado: 'CANCELADA' }));

    esperarExito(await reserva(), 201);
    expect(db.$tabla('cita')).toHaveLength(2);
  });

  it('el CLIENTE que cancela una virtual no recibe el enlace (la fila lo conserva)', async () => {
    const cita = virtual();

    const res = await cambiar(esc.usuarios.cliente1, cita.id, { estado: 'CANCELADA' });

    expect(esperarExito(res).linkReunion).toBeNull();
    expect(res.text).not.toContain('meet.jit.si');
    expect(fila(cita.id).linkReunion).toBe(LINK);
  });

  it('el ADMIN que cancela una virtual sí ve el enlace en la respuesta', async () => {
    const cita = virtual();
    expect(esperarExito(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'CANCELADA' })).linkReunion).toBe(LINK);
  });
});

describe('PATCH /api/citas/:id/estado - iniciar (presencial), completar y NO_ASISTIO', () => {
  it('presencial CONFIRMADA -> EN_CURSO por el vet asignado fija iniciadaEn = ahora', async () => {
    const cita = nueva({ estado: 'CONFIRMADA' });

    const data = esperarExito(await cambiar(esc.usuarios.vetA1, cita.id, { estado: 'EN_CURSO' }));

    expect(data.estado).toBe('EN_CURSO');
    expect(data.iniciadaEn).toBe(AHORA.toISOString());
    expect(fila(cita.id).iniciadaEn.toISOString()).toBe(AHORA.toISOString());
  });

  it('luego EN_CURSO -> COMPLETADA por el vet; iniciadaEn se conserva (no se pisa al completar)', async () => {
    const cita = nueva({ estado: 'CONFIRMADA' });
    esperarExito(await cambiar(esc.usuarios.vetA1, cita.id, { estado: 'EN_CURSO' }));

    moverReloj(new Date(AHORA.getTime() + 45 * MS_MIN));
    const data = esperarExito(await cambiar(esc.usuarios.vetA1, cita.id, { estado: 'COMPLETADA' }));

    expect(data.estado).toBe('COMPLETADA');
    expect(fila(cita.id).estado).toBe('COMPLETADA');
    expect(fila(cita.id).iniciadaEn.toISOString()).toBe(AHORA.toISOString());
  });

  it('el ADMIN no puede completar una cita en curso (403) y sigue EN_CURSO', async () => {
    const cita = nueva({ estado: 'EN_CURSO', iniciadaEn: AHORA });
    esperarError(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'COMPLETADA' }), 403, 'ROL_NO_PERMITIDO');
    expect(fila(cita.id).estado).toBe('EN_CURSO');
  });

  it('una virtual NO pasa a EN_CURSO por PATCH (422): solo con iniciar-virtual; la fila no cambia', async () => {
    const cita = virtual();
    const antes = fila(cita.id);

    esperarError(await cambiar(esc.usuarios.vetA1, cita.id, { estado: 'EN_CURSO' }), 422, 'TRANSICION_INVALIDA');

    expect(fila(cita.id)).toEqual(antes);
    expect(fila(cita.id).iniciadaEn).toBeNull();
  });

  it('una virtual EN_CURSO (iniciada con iniciar-virtual) sí se completa por PATCH', async () => {
    const cita = virtual({ estado: 'EN_CURSO', iniciadaEn: AHORA });
    expect(esperarExito(await cambiar(esc.usuarios.vetA1, cita.id, { estado: 'COMPLETADA' })).estado).toBe('COMPLETADA');
  });

  it.each(
    casos(['nombre', 'deltaMs', 'status'], [
      ['2 horas antes de la hora', -120 * MS_MIN, 422],
      ['1 ms antes de la hora', -1, 422],
      ['a la hora exacta', 0, 200],
      ['10 minutos después', 10 * MS_MIN, 200],
      ['un día después', 24 * 60 * MS_MIN, 200],
    ])
  )('NO_ASISTIO $nombre -> $status', async ({ deltaMs, status }) => {
    const cita = nueva({ estado: 'CONFIRMADA' });
    relojEnCita(cita, deltaMs);

    const res = await cambiar(esc.usuarios.vetA1, cita.id, { estado: 'NO_ASISTIO' });

    if (status === 200) {
      expect(esperarExito(res).estado).toBe('NO_ASISTIO');
      expect(fila(cita.id).estado).toBe('NO_ASISTIO');
    } else {
      esperarError(res, 422, 'TRANSICION_INVALIDA');
      expect(fila(cita.id).estado).toBe('CONFIRMADA');
    }
  });

  it('NO_ASISTIO libera el horario del veterinario: un hueco solapado pasa de 409 a 201', async () => {
    const cita = nueva({ estado: 'CONFIRMADA' }); // mañana 10:00-10:30
    relojEnCita(cita, 10 * MS_MIN); // 10:10: la cita ya empezó y el cliente no vino
    const reserva = () =>
      api()
        .post('/api/citas')
        .set('Authorization', bearer(esc.usuarios.cliente2))
        .send({
          clinicaId: esc.clinicas.A.id,
          veterinarioId: esc.usuarios.vetA1.id,
          mascotaId: esc.mascotas.michi.id,
          servicioId: esc.servicios.consultaA.id,
          fechaHora: new Date(cita.fechaHora.getTime() + 26 * MS_MIN).toISOString(), // 10:26 (> ahora + 15 min), choca hasta las 10:30
        });

    esperarError(await reserva(), 409, 'HORARIO_NO_DISPONIBLE');
    esperarExito(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'NO_ASISTIO' }));

    esperarExito(await reserva(), 201);
  });
});

describe('PATCH /api/citas/:id/estado - validación (400)', () => {
  it.each(
    casos(['nombre', 'body', 'campo'], [
      ['estado fuera del enum', { estado: 'FINALIZADA' }, 'estado'],
      ['estado en minúsculas', { estado: 'confirmada' }, 'estado'],
      ['estado ausente (body vacío)', {}, 'estado'],
      ['solo motivoCancelacion', { motivoCancelacion: 'x' }, 'estado'],
      ['estado null', { estado: null }, 'estado'],
      ['estado numérico', { estado: 1 }, 'estado'],
      ['motivoCancelacion que no es texto', { estado: 'CANCELADA', motivoCancelacion: 123 }, 'motivoCancelacion'],
      ['campo no permitido: clinicaId', { estado: 'CONFIRMADA', clinicaId: '00000000-0000-4000-8000-000000000001' }, 'clinicaId'],
      ['campo no permitido: linkReunion', { estado: 'CONFIRMADA', linkReunion: 'https://x.test/sala' }, 'linkReunion'],
      ['campo no permitido: veterinarioId', { estado: 'CONFIRMADA', veterinarioId: '00000000-0000-4000-8000-000000000001' }, 'veterinarioId'],
      ['campo no permitido: iniciadaEn', { estado: 'CONFIRMADA', iniciadaEn: '2030-01-14T12:00:00Z' }, 'iniciadaEn'],
      ['campo no permitido: respondidaEn', { estado: 'CONFIRMADA', respondidaEn: '2030-01-14T12:00:00Z' }, 'respondidaEn'],
      ['RECHAZADA sin motivoRechazo', { estado: 'RECHAZADA' }, 'motivoRechazo'],
      ['RECHAZADA con motivoRechazo de solo espacios', { estado: 'RECHAZADA', motivoRechazo: '       ' }, 'motivoRechazo'],
      ['RECHAZADA con motivoRechazo de 4 caracteres (mínimo 5)', { estado: 'RECHAZADA', motivoRechazo: 'nope' }, 'motivoRechazo'],
      ['RECHAZADA con motivoRechazo de 501 caracteres (máximo 500)', { estado: 'RECHAZADA', motivoRechazo: 'x'.repeat(501) }, 'motivoRechazo'],
      ['motivoRechazo que no es texto', { estado: 'RECHAZADA', motivoRechazo: 12345 }, 'motivoRechazo'],
    ])
  )('$nombre -> 400 en el campo $campo, sin tocar la cita', async ({ body, campo }) => {
    const cita = nueva();
    const antes = fila(cita.id);

    const res = await cambiar(esc.usuarios.adminA, cita.id, body);

    expect(campos(esperarError(res, 400, 'VALIDATION_ERROR'))).toContain(campo);
    expect(fila(cita.id)).toEqual(antes);
  });

  it('body que es un arreglo -> 400', async () => {
    const cita = nueva();
    const res = await api().patch(`/api/citas/${cita.id}/estado`).set('Authorization', bearer(esc.usuarios.adminA)).send(['CONFIRMADA']);
    esperarError(res, 400, 'VALIDATION_ERROR');
  });

  it('id que no es UUID -> 400 en el campo id', async () => {
    const res = await cambiar(esc.usuarios.adminA, 'no-es-uuid', { estado: 'CONFIRMADA' });
    expect(campos(esperarError(res, 400, 'VALIDATION_ERROR'))).toEqual(['id']);
  });

  it('id y body inválidos a la vez: un solo 400 que reúne los errores de ambos', async () => {
    const res = await cambiar(esc.usuarios.adminA, 'no-es-uuid', { estado: 'FINALIZADA' });
    expect(campos(esperarError(res, 400, 'VALIDATION_ERROR')).sort()).toEqual(['estado', 'id']);
  });

  it('id inexistente (UUID válido) -> 404 CITA_NO_ENCONTRADA', async () => {
    esperarError(await cambiar(esc.usuarios.adminA, crypto.randomUUID(), { estado: 'CONFIRMADA' }), 404, 'CITA_NO_ENCONTRADA');
  });

  it('una petición inválida no llega a consultar la BD de citas', async () => {
    const cita = nueva();
    const espia = jest.spyOn(db.cita, 'findFirst');
    esperarError(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'FINALIZADA' }), 400, 'VALIDATION_ERROR');
    expect(espia).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/citas/:id/estado - conflictos de concurrencia (409 CONFLICTO_ESTADO)', () => {
  it('updateMany devuelve count 0 -> 409 CONFLICTO_ESTADO y la cita no cambia', async () => {
    const cita = nueva();
    const antes = fila(cita.id);
    jest.spyOn(db.cita, 'updateMany').mockResolvedValueOnce({ count: 0 });

    esperarError(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'CONFIRMADA' }), 409, 'CONFLICTO_ESTADO');

    expect(fila(cita.id)).toEqual(antes);
  });

  // El fake revierte TODO lo que ocurre dentro de una transacción fallida (como PostgreSQL), así que "la otra
  // petición" se simula justo ANTES de abrirla: es lo que ve la transacción de aceptar al empezar.
  const otraPeticionGanaAntesDeLaTransaccion = (cambios) => {
    const original = db.cita.updateMany; // implementación real, antes de espiarla
    const transaccion = db.$transaction.bind(db);
    jest.spyOn(db, '$transaction').mockImplementationOnce(async (fn, opciones) => {
      await original({ where: { id: cambios.id }, data: cambios.data });
      return transaccion(fn, opciones);
    });
  };

  it('otra petición cancela la solicitud entre la lectura y la escritura (aceptar): 409 y NO se pisa su cambio', async () => {
    const cita = nueva();
    otraPeticionGanaAntesDeLaTransaccion({ id: cita.id, data: { estado: 'CANCELADA', motivoCancelacion: 'cancelada por el cliente' } });

    esperarError(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'CONFIRMADA' }), 409, 'CONFLICTO_ESTADO');

    expect(fila(cita.id)).toMatchObject({ estado: 'CANCELADA', motivoCancelacion: 'cancelada por el cliente', respondidaEn: null });
  });

  it('otra petición cancela la cita confirmada entre la lectura y la escritura (cancelar): 409 y NO se pisa su cambio', async () => {
    const cita = nueva({ estado: 'CONFIRMADA' });
    const original = db.cita.updateMany;
    jest.spyOn(db.cita, 'updateMany').mockImplementationOnce(async (args) => {
      // "la otra petición" gana la carrera justo antes de nuestro UPDATE
      await original({ where: { id: cita.id }, data: { estado: 'NO_ASISTIO' } });
      return original(args);
    });

    esperarError(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'CANCELADA' }), 409, 'CONFLICTO_ESTADO');

    expect(fila(cita.id)).toMatchObject({ estado: 'NO_ASISTIO', motivoCancelacion: null });
  });

  it('tras el 409, reintentar con la cita recargada da la respuesta correcta (422 si ya está cancelada)', async () => {
    const cita = nueva();
    otraPeticionGanaAntesDeLaTransaccion({ id: cita.id, data: { estado: 'CANCELADA' } });
    esperarError(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'CONFIRMADA' }), 409, 'CONFLICTO_ESTADO');

    esperarError(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'CONFIRMADA' }), 422, 'TRANSICION_INVALIDA');
  });

  it('rechazar una solicitud que el cliente canceló entre la lectura y la escritura: 409 y no se pisa su cambio', async () => {
    const cita = nueva();
    const original = db.cita.updateMany;
    jest.spyOn(db.cita, 'updateMany').mockImplementationOnce(async (args) => {
      await original({ where: { id: cita.id }, data: { estado: 'CANCELADA' } });
      return original(args);
    });

    esperarError(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'RECHAZADA', motivoRechazo: MOTIVO }), 409, 'CONFLICTO_ESTADO');

    expect(fila(cita.id)).toMatchObject({ estado: 'CANCELADA', motivoRechazo: null });
  });

  it('dos peticiones simultáneas con la misma transición: solo una gana (200), la otra 409/422, y la cita queda coherente', async () => {
    const cita = nueva();

    const [a, b] = await Promise.all([
      cambiar(esc.usuarios.adminA, cita.id, { estado: 'CONFIRMADA' }),
      cambiar(esc.usuarios.vetA1, cita.id, { estado: 'CONFIRMADA' }),
    ]);

    // Según el intercalado, el perdedor ve el 409 (UPDATE con count 0) o el 422 (ya lo leyó CONFIRMADA)
    const estados = [a.status, b.status].sort();
    expect(estados[0]).toBe(200);
    expect([409, 422]).toContain(estados[1]);
    expect(fila(cita.id).estado).toBe('CONFIRMADA');
  });

  it('aceptar vs rechazar a la vez sobre la misma solicitud: una sola respuesta gana y el estado final es coherente', async () => {
    const cita = nueva();

    const [a, b] = await Promise.all([
      cambiar(esc.usuarios.adminA, cita.id, { estado: 'CONFIRMADA' }),
      cambiar(esc.usuarios.vetA1, cita.id, { estado: 'RECHAZADA', motivoRechazo: MOTIVO }),
    ]);

    expect([a.status, b.status].filter((x) => x === 200)).toHaveLength(1);
    const final = fila(cita.id);
    expect(['CONFIRMADA', 'RECHAZADA']).toContain(final.estado);
    expect(final.motivoRechazo).toBe(final.estado === 'RECHAZADA' ? MOTIVO : null);
  });

  it('un fallo inesperado del UPDATE -> 500 ERROR_INTERNO sin detalles y la cita no cambia', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const cita = nueva();
    const antes = fila(cita.id);
    db.$failNext('cita', 'updateMany', new Error('deadlock detectado'));

    const res = await cambiar(esc.usuarios.adminA, cita.id, { estado: 'CONFIRMADA' });

    const error = esperarError(res, 500, 'ERROR_INTERNO');
    expect(error.details).toBeUndefined();
    expect(res.text).not.toContain('deadlock');
    expect(fila(cita.id)).toEqual(antes);
  });
});

describe('PATCH /api/citas/:id/estado - motivoRechazo', () => {
  it.each([
    { nombre: '5 caracteres exactos', motivo: 'abcde' },
    { nombre: '500 caracteres exactos', motivo: 'x'.repeat(500) },
  ])('RECHAZADA con motivoRechazo de $nombre es válido', async ({ motivo }) => {
    const cita = nueva();
    const data = esperarExito(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'RECHAZADA', motivoRechazo: motivo }));
    expect(data.motivoRechazo).toBe(motivo);
  });

  it('motivoRechazo se IGNORA si el estado destino no es RECHAZADA (aceptar con motivo suelto)', async () => {
    const cita = nueva();
    const data = esperarExito(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'CONFIRMADA', motivoRechazo: 'texto suelto' }));
    expect(data.motivoRechazo).toBeNull();
    expect(fila(cita.id).motivoRechazo).toBeNull();
  });

  it('el CLIENTE dueño ve el motivo del rechazo y su solicitud RECHAZADA (GET /citas/:id y GET /citas?estado=RECHAZADA)', async () => {
    const cita = nueva();
    esperarExito(await cambiar(esc.usuarios.vetA1, cita.id, { estado: 'RECHAZADA', motivoRechazo: MOTIVO }));

    const detalle = esperarExito(await obtener(esc.usuarios.cliente1, cita.id));
    expect(detalle).toMatchObject({ estado: 'RECHAZADA', motivoRechazo: MOTIVO, origen: 'CLIENTE' });

    const lista = await api()
      .get('/api/citas?estado=RECHAZADA&desde=2030-01-01&hasta=2030-02-01')
      .set('Authorization', bearer(esc.usuarios.cliente1));
    expect(esperarExito(lista).map((c) => c.id)).toEqual([cita.id]);
  });

  it('la RECHAZADA libera el horario: la misma cita rechazada ya no bloquea y el cliente puede volver a solicitar', async () => {
    const cita = nueva();
    esperarExito(await cambiar(esc.usuarios.adminA, cita.id, { estado: 'RECHAZADA', motivoRechazo: MOTIVO }));

    const otra = await api()
      .post('/api/citas')
      .set('Authorization', bearer(esc.usuarios.cliente1))
      .send({
        clinicaId: esc.clinicas.A.id,
        veterinarioId: esc.usuarios.vetA1.id,
        mascotaId: esc.mascotas.firulais.id,
        servicioId: esc.servicios.consultaA.id,
        fechaHora: enDias(1, 10, 0),
      });
    esperarExito(otra, 201);
  });
});

describe('PATCH /api/citas/:id/estado - aceptar una solicitud revalida el horario (candado + solape + vencimiento)', () => {
  const aceptar = (usuario, id) => cambiar(usuario, id, { estado: 'CONFIRMADA' });

  it('dos solicitudes PENDIENTE solapadas: aceptar la primera -> 200; aceptar la segunda -> 409 HORARIO_NO_DISPONIBLE y sigue PENDIENTE', async () => {
    const primera = nueva();
    const segunda = nueva({ mascotaId: esc.mascotas.michi.id, fechaHora: enDias(1, 10, 15) }); // 10:15-10:45 se solapa

    esperarExito(await aceptar(esc.usuarios.adminA, primera.id));
    const res = await aceptar(esc.usuarios.vetA1, segunda.id);

    esperarError(res, 409, 'HORARIO_NO_DISPONIBLE');
    expect(fila(segunda.id)).toMatchObject({ estado: 'PENDIENTE', respondidaEn: null, leidaEn: null });
    expect(fila(primera.id).estado).toBe('CONFIRMADA');
  });

  it('la segunda solicitud, tras el 409, todavía se puede RECHAZAR con motivo', async () => {
    const primera = nueva();
    const segunda = nueva({ mascotaId: esc.mascotas.michi.id });
    esperarExito(await aceptar(esc.usuarios.adminA, primera.id));
    esperarError(await aceptar(esc.usuarios.adminA, segunda.id), 409, 'HORARIO_NO_DISPONIBLE');

    const data = esperarExito(await cambiar(esc.usuarios.adminA, segunda.id, { estado: 'RECHAZADA', motivoRechazo: MOTIVO }));

    expect(data.estado).toBe('RECHAZADA');
  });

  it('aceptar toma el candado del veterinario de la cita dentro de UNA transacción', async () => {
    const cita = nueva();

    esperarExito(await aceptar(esc.usuarios.adminA, cita.id));

    expect(db.$calls.transaction).toBe(1);
    expect(db.$calls.queryRaw).toHaveLength(1);
    expect(db.$calls.queryRaw[0].sql).toContain('pg_advisory_xact_lock');
    expect(db.$calls.queryRaw[0].values).toEqual([esc.usuarios.vetA1.id]);
  });

  it.each([
    { nombre: 'idéntico', offsetMin: 0 },
    { nombre: 'parcial por detrás (10:15)', offsetMin: 15 },
    { nombre: 'parcial por delante (09:45)', offsetMin: -15 },
  ])('una CONFIRMADA del mismo veterinario con solape $nombre -> 409 HORARIO_NO_DISPONIBLE', async ({ offsetMin }) => {
    nueva({ estado: 'CONFIRMADA', mascotaId: esc.mascotas.michi.id });
    const solicitud = nueva({ fechaHora: new Date(Date.parse(enDias(1, 10, 0)) + offsetMin * MS_MIN) });

    esperarError(await aceptar(esc.usuarios.adminA, solicitud.id), 409, 'HORARIO_NO_DISPONIBLE');

    expect(fila(solicitud.id).estado).toBe('PENDIENTE');
  });

  it('una EN_CURSO del mismo veterinario también bloquea', async () => {
    nueva({ estado: 'EN_CURSO', iniciadaEn: AHORA, mascotaId: esc.mascotas.michi.id, fechaHora: enMin(-5) });
    const solicitud = nueva({ fechaHora: enMin(10), mascotaId: esc.mascotas.firulais.id });

    esperarError(await aceptar(esc.usuarios.vetA1, solicitud.id), 409, 'HORARIO_NO_DISPONIBLE');
  });

  it.each([
    { nombre: 'CANCELADA', estado: 'CANCELADA' },
    { nombre: 'RECHAZADA', estado: 'RECHAZADA' },
    { nombre: 'COMPLETADA', estado: 'COMPLETADA' },
    { nombre: 'NO_ASISTIO', estado: 'NO_ASISTIO' },
    { nombre: 'otra PENDIENTE', estado: 'PENDIENTE' },
  ])('una cita $nombre solapada NO impide aceptar', async ({ estado }) => {
    nueva({ estado, mascotaId: esc.mascotas.michi.id });
    const solicitud = nueva();

    esperarExito(await aceptar(esc.usuarios.adminA, solicitud.id));

    expect(fila(solicitud.id).estado).toBe('CONFIRMADA');
  });

  it('contigua (10:30-11:00 tras una confirmada 10:00-10:30) -> se acepta', async () => {
    nueva({ estado: 'CONFIRMADA', mascotaId: esc.mascotas.michi.id });
    const solicitud = nueva({ fechaHora: enDias(1, 10, 30) });

    esperarExito(await aceptar(esc.usuarios.adminA, solicitud.id));
  });

  it('una CONFIRMADA de OTRO veterinario o de OTRA clínica no choca', async () => {
    nueva({ estado: 'CONFIRMADA', veterinarioId: esc.usuarios.vetA2.id, mascotaId: esc.mascotas.michi.id });
    const solicitud = nueva();

    esperarExito(await aceptar(esc.usuarios.adminA, solicitud.id));
  });

  it('aceptar NO se choca consigo misma (la consulta excluye la propia cita)', async () => {
    const solicitud = nueva();
    const espia = jest.spyOn(db.cita, 'findFirst');

    esperarExito(await aceptar(esc.usuarios.adminA, solicitud.id));

    const consultaDeChoque = espia.mock.calls.map(([args]) => args).find((args) => args.where.id && args.where.id.not);
    expect(consultaDeChoque.where.id).toEqual({ not: solicitud.id });
    expect(consultaDeChoque.where.estado).toEqual({ in: ['CONFIRMADA', 'EN_CURSO'] });
  });

  it('solicitud vencida (la hora ya pasó) -> 422 SOLICITUD_VENCIDA, sin transacción ni cambios', async () => {
    const solicitud = nueva({ fechaHora: enMin(-1) });
    const antes = fila(solicitud.id);

    esperarError(await aceptar(esc.usuarios.adminA, solicitud.id), 422, 'SOLICITUD_VENCIDA');

    expect(fila(solicitud.id)).toEqual(antes);
    expect(db.$calls.transaction).toBe(0);
  });

  it('a la hora exacta de la cita también está vencida, y 1 ms antes todavía se acepta', async () => {
    const solicitud = nueva();
    relojEnCita(solicitud, 0);
    esperarError(await aceptar(esc.usuarios.adminA, solicitud.id), 422, 'SOLICITUD_VENCIDA');

    relojEnCita(solicitud, -1);
    esperarExito(await aceptar(esc.usuarios.adminA, solicitud.id));
  });

  it('veterinario desactivado después de recibir la solicitud -> 422 VETERINARIO_INVALIDO y sigue PENDIENTE', async () => {
    const solicitud = nueva();
    await db.usuario.updateMany({ where: { id: esc.usuarios.vetA1.id }, data: { activo: false } });

    esperarError(await aceptar(esc.usuarios.adminA, solicitud.id), 422, 'VETERINARIO_INVALIDO');

    expect(fila(solicitud.id).estado).toBe('PENDIENTE');
  });

  it('un error inesperado dentro de la transacción -> 500 y no queda nada a medias', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const solicitud = nueva();
    const antes = fila(solicitud.id);
    jest.spyOn(db, '$queryRaw').mockRejectedValueOnce(new Error('lock timeout'));

    esperarError(await aceptar(esc.usuarios.adminA, solicitud.id), 500, 'ERROR_INTERNO');

    expect(fila(solicitud.id)).toEqual(antes);
  });

  it('el ADMIN de otra clínica -> 404 (no revela la solicitud) y NO toma candado', async () => {
    const solicitud = nueva();

    esperarError(await aceptar(esc.usuarios.adminB, solicitud.id), 404, 'CITA_NO_ENCONTRADA');

    expect(db.$calls.transaction).toBe(0);
    expect(fila(solicitud.id).estado).toBe('PENDIENTE');
  });

  it('un veterinario que no es el asignado -> 403 NO_ES_VETERINARIO_ASIGNADO y NO toma candado', async () => {
    const solicitud = nueva();

    esperarError(await aceptar(esc.usuarios.vetA2, solicitud.id), 403, 'NO_ES_VETERINARIO_ASIGNADO');

    expect(db.$calls.transaction).toBe(0);
  });

  it('pasar CONFIRMADA -> EN_CURSO (ya ocupaba el horario) no vuelve a tomar el candado', async () => {
    const cita = nueva({ estado: 'CONFIRMADA' });

    esperarExito(await cambiar(esc.usuarios.vetA1, cita.id, { estado: 'EN_CURSO' }));

    expect(db.$calls.transaction).toBe(0);
    expect(db.$calls.queryRaw).toEqual([]);
  });
});

// =================================================================================================
// POST /api/citas/:id/iniciar-virtual
// =================================================================================================

describe('POST /api/citas/:id/iniciar-virtual - camino feliz', () => {
  it('vet asignado dentro de la ventana (10 min antes): 200 EN_CURSO, con link e iniciadaEn = ahora', async () => {
    const cita = virtual();
    relojEnCita(cita, -10 * MS_MIN);

    const res = await iniciar(esc.usuarios.vetA1, cita.id);

    const data = esperarExito(res);
    expect(data).toMatchObject({ id: cita.id, estado: 'EN_CURSO', modalidad: 'VIRTUAL', linkReunion: LINK });
    expect(data.iniciadaEn).toBe(new Date(cita.fechaHora.getTime() - 10 * MS_MIN).toISOString());
    noFiltraPassword(res);
    expect(fila(cita.id)).toMatchObject({ estado: 'EN_CURSO', linkReunion: LINK });
    expect(fila(cita.id).iniciadaEn.toISOString()).toBe(data.iniciadaEn);
  });

  it('el enlace ya existente se conserva (no se regenera) y el resto de la fila no cambia', async () => {
    const cita = virtual();
    const antes = fila(cita.id);
    relojEnCita(cita, -10 * MS_MIN);

    esperarExito(await iniciar(esc.usuarios.vetA1, cita.id));

    const despues = fila(cita.id);
    expect(despues.linkReunion).toBe(LINK);
    // salvo estado, iniciadaEn y updatedAt (el reloj se movió), la fila queda idéntica
    const sinCambiantes = ({ estado, iniciadaEn, updatedAt, ...resto }) => resto;
    expect(sinCambiantes(despues)).toEqual(sinCambiantes(antes));
  });

  it('el CLIENTE no ve el link antes de iniciar, y sí lo ve en cuanto la cita está EN_CURSO', async () => {
    const cita = virtual();
    relojEnCita(cita, -10 * MS_MIN);

    expect(esperarExito(await obtener(esc.usuarios.cliente1, cita.id)).linkReunion).toBeNull();

    esperarExito(await iniciar(esc.usuarios.vetA1, cita.id));

    const visto = esperarExito(await obtener(esc.usuarios.cliente1, cita.id));
    expect(visto.estado).toBe('EN_CURSO');
    expect(visto.linkReunion).toBe(LINK);
  });

  it('el UPDATE exige el estado CONFIRMADA y la clínica del veterinario', async () => {
    const cita = virtual();
    relojEnCita(cita, -10 * MS_MIN);
    const espia = jest.spyOn(db.cita, 'updateMany');

    esperarExito(await iniciar(esc.usuarios.vetA1, cita.id));

    expect(espia).toHaveBeenCalledTimes(1);
    expect(espia.mock.calls[0][0].where).toEqual({ id: cita.id, clinicaId: esc.clinicas.A.id, estado: 'CONFIRMADA' });
  });

  it('segunda pulsación sobre una cita ya EN_CURSO -> 422 TRANSICION_INVALIDA y no cambia ni el link ni iniciadaEn', async () => {
    const cita = virtual();
    relojEnCita(cita, -10 * MS_MIN);
    esperarExito(await iniciar(esc.usuarios.vetA1, cita.id));
    const tras = fila(cita.id);

    moverReloj(new Date(cita.fechaHora.getTime() + 5 * MS_MIN));
    esperarError(await iniciar(esc.usuarios.vetA1, cita.id), 422, 'TRANSICION_INVALIDA');

    expect(fila(cita.id)).toEqual(tras);
  });

  it('regenera el link si faltaba (virtual CONFIRMADA sin linkReunion) y lo guarda', async () => {
    const cita = virtual({ linkReunion: null });
    relojEnCita(cita, -10 * MS_MIN);

    const data = esperarExito(await iniciar(esc.usuarios.vetA1, cita.id));

    expect(data.linkReunion).toMatch(LINK_NUEVO);
    expect(fila(cita.id).linkReunion).toBe(data.linkReunion);
    expect(fila(cita.id).estado).toBe('EN_CURSO');
  });
});

describe('POST /api/citas/:id/iniciar-virtual - ventana [fechaHora - 15 min, fechaFin)', () => {
  it.each(
    casos(['nombre', 'deltaMs', 'status'], [
      ['2 horas antes', -120 * MS_MIN, 422],
      ['15 min y 1 ms antes', -15 * MS_MIN - 1, 422],
      ['15 min antes exactos (límite incluido)', -15 * MS_MIN, 200],
      ['a la hora de la cita', 0, 200],
      ['durante la cita (+29 min 59 s 999 ms)', 30 * MS_MIN - 1, 200],
      ['justo en fechaFin (límite excluido)', 30 * MS_MIN, 422],
      ['2 horas después', 150 * MS_MIN, 422],
    ])
  )('$nombre -> $status', async ({ deltaMs, status }) => {
    const cita = virtual();
    const antes = fila(cita.id);
    relojEnCita(cita, deltaMs);

    const res = await iniciar(esc.usuarios.vetA1, cita.id);

    if (status === 200) {
      expect(esperarExito(res).estado).toBe('EN_CURSO');
      expect(fila(cita.id).estado).toBe('EN_CURSO');
    } else {
      esperarError(res, 422, 'FUERA_DE_VENTANA');
      expect(fila(cita.id)).toEqual(antes); // sin cambios
      expect(fila(cita.id).estado).toBe('CONFIRMADA');
      expect(fila(cita.id).iniciadaEn).toBeNull();
    }
  });

  it('la ventana usa fechaFin guardada: una cirugía virtual de 90 min se puede iniciar a los 60 min', async () => {
    const cita = virtual({ servicioId: esc.servicios.cirugiaA.id, duracionMin: 90 });
    relojEnCita(cita, 60 * MS_MIN);

    expect(esperarExito(await iniciar(esc.usuarios.vetA1, cita.id)).estado).toBe('EN_CURSO');
  });
});

describe('POST /api/citas/:id/iniciar-virtual - roles, alcance y reglas (403 / 404 / 422)', () => {
  it.each(
    casos(['rol', 'status', 'code'], [
      ['vetA2', 403, 'NO_ES_VETERINARIO_ASIGNADO'], // otro vet de la misma clínica: 403, no 404
      ['vetB1', 404, 'CITA_NO_ENCONTRADA'], // vet de otra clínica
      ['adminA', 403, 'ROL_NO_PERMITIDO'],
      ['cliente1', 403, 'ROL_NO_PERMITIDO'],
      ['superAdmin', 403, 'ROL_NO_PERMITIDO'],
    ])
  )('$rol -> $status $code y la cita no cambia', async ({ rol, status, code }) => {
    const cita = virtual();
    const antes = fila(cita.id);
    relojEnCita(cita, -10 * MS_MIN);

    esperarError(await iniciar(esc.usuarios[rol], cita.id), status, code);

    expect(fila(cita.id)).toEqual(antes);
  });

  it('sin token -> 401 TOKEN_INVALIDO', async () => {
    const cita = virtual();
    esperarError(await api().post(`/api/citas/${cita.id}/iniciar-virtual`), 401, 'TOKEN_INVALIDO');
  });

  it('veterinario desactivado -> 401 USUARIO_INACTIVO', async () => {
    const cita = virtual({ veterinarioId: esc.usuarios.vetAInactivo.id });
    relojEnCita(cita, -10 * MS_MIN);
    esperarError(await iniciar(esc.usuarios.vetAInactivo, cita.id), 401, 'USUARIO_INACTIVO');
  });

  it('veterinario sin clínica (dato inconsistente) -> 403 SIN_CLINICA (lo corta tenantScope)', async () => {
    const huerfano = crearUsuario(db, 'VETERINARIO', { clinicaId: null });
    const cita = virtual();
    esperarError(await iniciar(huerfano, cita.id), 403, 'SIN_CLINICA');
  });

  it('presencial CONFIRMADA dentro de la ventana -> 422 NO_ES_VIRTUAL', async () => {
    const cita = nueva({ estado: 'CONFIRMADA' });
    const antes = fila(cita.id);
    relojEnCita(cita, -10 * MS_MIN);

    esperarError(await iniciar(esc.usuarios.vetA1, cita.id), 422, 'NO_ES_VIRTUAL');

    expect(fila(cita.id)).toEqual(antes);
  });

  it.each(['PENDIENTE', 'EN_CURSO', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO'])(
    'virtual %s (aunque esté en la ventana) -> 422 TRANSICION_INVALIDA',
    async (estado) => {
      const cita = virtual({ estado });
      const antes = fila(cita.id);
      relojEnCita(cita, -10 * MS_MIN);

      esperarError(await iniciar(esc.usuarios.vetA1, cita.id), 422, 'TRANSICION_INVALIDA');

      expect(fila(cita.id)).toEqual(antes);
    }
  );

  it('id que no es UUID -> 400 en el campo id', async () => {
    const res = await api().post('/api/citas/no-es-uuid/iniciar-virtual').set('Authorization', bearer(esc.usuarios.vetA1));
    expect(campos(esperarError(res, 400, 'VALIDATION_ERROR'))).toEqual(['id']);
  });

  it('id inexistente -> 404 CITA_NO_ENCONTRADA', async () => {
    esperarError(await iniciar(esc.usuarios.vetA1, crypto.randomUUID()), 404, 'CITA_NO_ENCONTRADA');
  });

  describe('orden de las comprobaciones: 404 > 403 asignado > 422 NO_ES_VIRTUAL > 422 estado > 422 ventana', () => {
    it('el vet NO asignado recibe 403 aunque la cita sea presencial', async () => {
      const cita = nueva({ estado: 'CONFIRMADA' });
      relojEnCita(cita, -10 * MS_MIN);
      esperarError(await iniciar(esc.usuarios.vetA2, cita.id), 403, 'NO_ES_VETERINARIO_ASIGNADO');
    });

    it('presencial PENDIENTE: NO_ES_VIRTUAL gana sobre TRANSICION_INVALIDA', async () => {
      const cita = nueva({ estado: 'PENDIENTE' });
      relojEnCita(cita, -10 * MS_MIN);
      esperarError(await iniciar(esc.usuarios.vetA1, cita.id), 422, 'NO_ES_VIRTUAL');
    });

    it('virtual PENDIENTE fuera de ventana: TRANSICION_INVALIDA gana sobre FUERA_DE_VENTANA', async () => {
      const cita = virtual({ estado: 'PENDIENTE' });
      relojEnCita(cita, -120 * MS_MIN);
      esperarError(await iniciar(esc.usuarios.vetA1, cita.id), 422, 'TRANSICION_INVALIDA');
    });
  });
});

describe('POST /api/citas/:id/iniciar-virtual - conflictos de concurrencia (409 CONFLICTO_ESTADO)', () => {
  it('updateMany devuelve count 0 -> 409 CONFLICTO_ESTADO y el estado no cambió (ni iniciadaEn)', async () => {
    const cita = virtual();
    const antes = fila(cita.id);
    relojEnCita(cita, -10 * MS_MIN);
    jest.spyOn(db.cita, 'updateMany').mockResolvedValueOnce({ count: 0 });

    esperarError(await iniciar(esc.usuarios.vetA1, cita.id), 409, 'CONFLICTO_ESTADO');

    expect(fila(cita.id)).toEqual(antes);
    expect(fila(cita.id).iniciadaEn).toBeNull();
  });

  it('otra petición cancela la cita entre la lectura y el UPDATE: 409 y la cancelación NO se pisa', async () => {
    const cita = virtual();
    relojEnCita(cita, -10 * MS_MIN);
    const original = db.cita.updateMany;
    jest.spyOn(db.cita, 'updateMany').mockImplementationOnce(async (args) => {
      await original({ where: { id: cita.id }, data: { estado: 'CANCELADA' } });
      return original(args);
    });

    esperarError(await iniciar(esc.usuarios.vetA1, cita.id), 409, 'CONFLICTO_ESTADO');

    expect(fila(cita.id).estado).toBe('CANCELADA');
    expect(fila(cita.id).iniciadaEn).toBeNull();
  });
});

describe('flujo completo de una cita virtual (reserva -> confirmación -> videollamada -> cierre)', () => {
  it('el enlace solo se le revela al cliente cuando el vet inicia la sala, y se vuelve a ocultar al completarla', async () => {
    // 1. el cliente reserva una virtual: el enlace se genera pero no se le muestra
    const reserva = await api()
      .post('/api/citas')
      .set('Authorization', bearer(esc.usuarios.cliente1))
      .send({
        clinicaId: esc.clinicas.A.id,
        veterinarioId: esc.usuarios.vetA1.id,
        mascotaId: esc.mascotas.firulais.id,
        servicioId: esc.servicios.consultaA.id,
        fechaHora: enDias(1, 10, 0),
        modalidad: 'VIRTUAL',
      });
    const creada = esperarExito(reserva, 201);
    expect(creada.linkReunion).toBeNull();
    const linkGuardado = fila(creada.id).linkReunion;
    expect(linkGuardado).toMatch(LINK_NUEVO);

    // 2. el admin la confirma; el cliente sigue sin ver el link
    expect(esperarExito(await cambiar(esc.usuarios.adminA, creada.id, { estado: 'CONFIRMADA' })).estado).toBe('CONFIRMADA');
    expect(esperarExito(await obtener(esc.usuarios.cliente1, creada.id)).linkReunion).toBeNull();

    // 3. el vet no puede arrancarla por PATCH
    esperarError(await cambiar(esc.usuarios.vetA1, creada.id, { estado: 'EN_CURSO' }), 422, 'TRANSICION_INVALIDA');

    // 4. 5 minutos antes de la hora el vet inicia la videollamada
    moverReloj(new Date(Date.parse(creada.fechaHora) - 5 * MS_MIN));
    const iniciada = esperarExito(await iniciar(esc.usuarios.vetA1, creada.id));
    expect(iniciada).toMatchObject({ estado: 'EN_CURSO', linkReunion: linkGuardado });

    // 5. ahora el cliente sí ve el enlace
    expect(esperarExito(await obtener(esc.usuarios.cliente1, creada.id)).linkReunion).toBe(linkGuardado);

    // 6. el vet cierra la consulta; el enlace deja de mostrarse al cliente
    expect(esperarExito(await cambiar(esc.usuarios.vetA1, creada.id, { estado: 'COMPLETADA' })).estado).toBe('COMPLETADA');
    expect(esperarExito(await obtener(esc.usuarios.cliente1, creada.id)).linkReunion).toBeNull();
    expect(fila(creada.id).linkReunion).toBe(linkGuardado);

    // 7. ya no se puede iniciar otra vez
    esperarError(await iniciar(esc.usuarios.vetA1, creada.id), 422, 'TRANSICION_INVALIDA');
  });
});

describe('cita.service invocado directamente (la ruta ya filtra los roles: defensa en profundidad)', () => {
  it('cambiarEstado con SUPER_ADMIN -> AppError 403 ROL_NO_PERMITIDO (el alcance de escritura lo rechaza)', async () => {
    const cita = nueva();
    const superAdmin = { id: esc.usuarios.superAdmin.id, rol: 'SUPER_ADMIN', clinicaId: null };

    await expect(citaService.cambiarEstado(superAdmin, cita.id, { estado: 'CONFIRMADA' })).rejects.toMatchObject({
      status: 403,
      code: 'ROL_NO_PERMITIDO',
    });
    expect(fila(cita.id).estado).toBe('PENDIENTE');
  });

  it('cambiarEstado con un rol desconocido -> AppError 403 ROL_NO_PERMITIDO', async () => {
    const cita = nueva();
    const raro = { id: esc.usuarios.vetA1.id, rol: 'INVITADO', clinicaId: esc.clinicas.A.id };

    await expect(citaService.cambiarEstado(raro, cita.id, { estado: 'CONFIRMADA' })).rejects.toMatchObject({ status: 403, code: 'ROL_NO_PERMITIDO' });
    expect(fila(cita.id).estado).toBe('PENDIENTE');
  });

  it('iniciarVirtual sin tenantId -> AppError 500 TENANT_REQUERIDO y no consulta citas', async () => {
    const cita = virtual();
    const espia = jest.spyOn(db.cita, 'findFirst');
    const vet = { id: esc.usuarios.vetA1.id, rol: 'VETERINARIO', clinicaId: esc.clinicas.A.id };

    await expect(citaService.iniciarVirtual(undefined, vet, cita.id)).rejects.toMatchObject({ status: 500, code: 'TENANT_REQUERIDO' });
    expect(espia).not.toHaveBeenCalled();
  });

  it('serializeCita exportado por el servicio oculta el link al cliente y lo muestra al personal', () => {
    const cita = { estado: 'CONFIRMADA', linkReunion: LINK };
    expect(citaService.serializeCita(cita, { rol: 'CLIENTE' }).linkReunion).toBeNull();
    expect(citaService.serializeCita(cita, { rol: 'VETERINARIO' }).linkReunion).toBe(LINK);
  });
});
