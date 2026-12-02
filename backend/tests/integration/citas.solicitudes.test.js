jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Bandeja de solicitudes del personal: GET /api/citas/solicitudes, GET /api/citas/solicitudes/resumen y
// PATCH /api/citas/:id/leida. Reloj congelado: AHORA = lunes 2030-01-14T12:00:00Z.
// Una solicitud es una cita PENDIENTE (origen CLIENTE) que NO ocupa el horario del veterinario.

const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearCita, crearMascota, crearUsuario } = require('../helpers/factories');
const { AHORA, congelarReloj, moverReloj, restaurarReloj, enMin, enDias } = require('../helpers/reloj');
const { crearEspecificacion } = require('../../src/docs/openapi');
const { crearValidador } = require('../helpers/contrato');

const MS_MIN = 60 * 1000;
const { validarRespuesta } = crearValidador(crearEspecificacion());

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

// Cita de cliente1 (firulais) con vetA1 en la clínica A, mañana a las 10:00 UTC (30 min). `over` la modifica.
const solicitud = (over = {}) =>
  crearCita(db, {
    clinicaId: esc.clinicas.A.id,
    servicioId: esc.servicios.consultaA.id,
    veterinarioId: esc.usuarios.vetA1.id,
    mascotaId: esc.mascotas.firulais.id,
    fechaHora: enDias(1, 10, 0),
    estado: 'PENDIENTE',
    ...over,
  });
const bandeja = (usuario, consulta = '') =>
  api().get(`/api/citas/solicitudes${consulta}`).set('Authorization', bearer(usuario));
const resumen = (usuario) => api().get('/api/citas/solicitudes/resumen').set('Authorization', bearer(usuario));
const leer = (usuario, id) => api().patch(`/api/citas/${id}/leida`).set('Authorization', bearer(usuario));
const fila = (id) => db.$tabla('cita').find((f) => f.id === id);
const ids = (lista) => lista.map((s) => s.id);

// =================================================================================================
// GET /api/citas/solicitudes
// =================================================================================================

describe('GET /api/citas/solicitudes - alcance y contenido', () => {
  it('sin solicitudes: 200 con lista vacía y meta { total: 0, limite: 200 }', async () => {
    const res = await bandeja(esc.usuarios.adminA);

    expect(esperarExito(res)).toEqual([]);
    expect(res.body.meta).toEqual({ total: 0, limite: 200 });
  });

  it('el ADMIN ve las solicitudes de TODA su clínica; el VETERINARIO solo las suyas', async () => {
    const deVet1 = solicitud();
    const deVet2 = solicitud({ veterinarioId: esc.usuarios.vetA2.id, mascotaId: esc.mascotas.michi.id, fechaHora: enDias(2, 10, 0) });

    expect(ids(esperarExito(await bandeja(esc.usuarios.adminA)))).toEqual([deVet1.id, deVet2.id]);
    expect(ids(esperarExito(await bandeja(esc.usuarios.vetA1)))).toEqual([deVet1.id]);
    expect(ids(esperarExito(await bandeja(esc.usuarios.vetA2)))).toEqual([deVet2.id]);
  });

  it('solo muestra citas PENDIENTE: ni confirmadas, ni canceladas, ni rechazadas, ni en curso', async () => {
    const pendiente = solicitud();
    for (const [i, estado] of ['CONFIRMADA', 'CANCELADA', 'RECHAZADA', 'EN_CURSO', 'COMPLETADA', 'NO_ASISTIO'].entries()) {
      solicitud({ estado, mascotaId: esc.mascotas.michi.id, fechaHora: enDias(2 + i, 10, 0) });
    }

    expect(ids(esperarExito(await bandeja(esc.usuarios.adminA)))).toEqual([pendiente.id]);
  });

  it('no mezcla clínicas: el ADMIN de B no ve las solicitudes de A y viceversa', async () => {
    const deA = solicitud();
    const deB = solicitud({
      clinicaId: esc.clinicas.B.id,
      servicioId: esc.servicios.peluqueriaB.id,
      veterinarioId: esc.usuarios.vetB1.id,
      mascotaId: esc.mascotas.michi.id,
    });

    expect(ids(esperarExito(await bandeja(esc.usuarios.adminA)))).toEqual([deA.id]);
    expect(ids(esperarExito(await bandeja(esc.usuarios.adminB)))).toEqual([deB.id]);
    expect(ids(esperarExito(await bandeja(esc.usuarios.vetB1)))).toEqual([deB.id]);
  });

  it('va ordenada por fechaHora ascendente aunque se hayan creado en otro orden', async () => {
    const tarde = solicitud({ fechaHora: enDias(3, 16, 0), mascotaId: esc.mascotas.michi.id });
    const temprano = solicitud({ fechaHora: enDias(1, 8, 0) });
    const medio = solicitud({ fechaHora: enDias(2, 12, 0), mascotaId: esc.mascotas.michi.id });

    expect(ids(esperarExito(await bandeja(esc.usuarios.adminA)))).toEqual([temprano.id, medio.id, tarde.id]);
  });

  it('cada elemento es una Cita completa más leida, enConflicto, vencida y cliente (cumple el contrato OpenAPI)', async () => {
    solicitud({ motivo: 'Vacuna anual' });

    const res = await bandeja(esc.usuarios.adminA);
    validarRespuesta('GET', '/citas/solicitudes', res);

    const [item] = esperarExito(res);
    expect(item).toMatchObject({
      estado: 'PENDIENTE',
      origen: 'CLIENTE',
      motivo: 'Vacuna anual',
      leidaEn: null,
      respondidaEn: null,
      motivoRechazo: null,
      leida: false,
      enConflicto: false,
      vencida: false,
      servicio: { nombre: 'Consulta general' },
      veterinario: { id: esc.usuarios.vetA1.id },
      mascota: { id: esc.mascotas.firulais.id, nombre: 'Firulais', especie: 'Perro' },
      clinica: { id: esc.clinicas.A.id },
    });
  });

  it('PRIVACIDAD: del dueño solo se expone el nombre y el email ENMASCARADO (sin correo completo, teléfono ni ids)', async () => {
    await db.usuario.updateMany({ where: { id: esc.usuarios.cliente1.id }, data: { telefono: '+51 999 111 222' } });
    solicitud();

    const res = await bandeja(esc.usuarios.vetA1);
    const [item] = esperarExito(res);

    expect(item.cliente).toEqual({ nombre: 'Cliente Uno', emailEnmascarado: 'c***@vet.test' });
    // la mascota sale como en toda cita: sin el objeto del dueño anidado
    expect(item.mascota).toEqual({ id: esc.mascotas.firulais.id, nombre: 'Firulais', especie: 'Perro' });
    expect(res.text).not.toContain('cliente1@vet.test'); // correo completo
    expect(res.text).not.toContain('999 111 222'); // teléfono
    expect(res.text).not.toContain(esc.usuarios.cliente1.id); // ni siquiera el id del cliente
    expect(res.text).not.toContain('"password"');
  });

  it('el link de una cita virtual lo ve el personal (como en el resto de la API)', async () => {
    solicitud({ modalidad: 'VIRTUAL', linkReunion: 'https://meet.jit.si/vetsaas-abc' });

    const [item] = esperarExito(await bandeja(esc.usuarios.vetA1));

    expect(item.linkReunion).toBe('https://meet.jit.si/vetsaas-abc');
  });
});

describe('GET /api/citas/solicitudes - leida, vencida e incluirVencidas', () => {
  it('leida es false hasta que el veterinario la abre y true cuando leidaEn tiene valor', async () => {
    const sinLeer = solicitud();
    const leida = solicitud({ leidaEn: new Date(AHORA.getTime() - 5 * MS_MIN), mascotaId: esc.mascotas.michi.id, fechaHora: enDias(2, 10, 0) });

    const lista = esperarExito(await bandeja(esc.usuarios.adminA));

    expect(lista.find((s) => s.id === sinLeer.id)).toMatchObject({ leida: false, leidaEn: null });
    expect(lista.find((s) => s.id === leida.id)).toMatchObject({ leida: true });
  });

  it('las solicitudes VENCIDAS (hora pasada) se omiten por defecto', async () => {
    const vigente = solicitud();
    solicitud({ fechaHora: enMin(-60), mascotaId: esc.mascotas.michi.id });

    expect(ids(esperarExito(await bandeja(esc.usuarios.adminA)))).toEqual([vigente.id]);
  });

  it('la solicitud cuya hora es justo AHORA ya cuenta como vencida (se omite)', async () => {
    solicitud({ fechaHora: AHORA });
    expect(esperarExito(await bandeja(esc.usuarios.adminA))).toEqual([]);
  });

  it('con incluirVencidas=true aparecen, marcadas vencida: true, y van primero por su fecha', async () => {
    const vigente = solicitud();
    const vencida = solicitud({ fechaHora: enMin(-60), mascotaId: esc.mascotas.michi.id });

    const lista = esperarExito(await bandeja(esc.usuarios.adminA, '?incluirVencidas=true'));

    expect(ids(lista)).toEqual([vencida.id, vigente.id]);
    expect(lista.map((s) => s.vencida)).toEqual([true, false]);
  });

  it('incluirVencidas=false equivale a omitirlas', async () => {
    const vigente = solicitud();
    solicitud({ fechaHora: enMin(-60), mascotaId: esc.mascotas.michi.id });

    expect(ids(esperarExito(await bandeja(esc.usuarios.adminA, '?incluirVencidas=false')))).toEqual([vigente.id]);
  });

  it('una solicitud deja de ser vigente al avanzar el reloj más allá de su hora', async () => {
    const cita = solicitud({ fechaHora: enMin(30) });
    expect(ids(esperarExito(await bandeja(esc.usuarios.adminA)))).toEqual([cita.id]);

    moverReloj(new Date(AHORA.getTime() + 31 * MS_MIN)); // tokens firmados DESPUÉS de mover el reloj
    expect(esperarExito(await bandeja(esc.usuarios.adminA))).toEqual([]);
    expect(esperarExito(await bandeja(esc.usuarios.adminA, '?incluirVencidas=true'))[0]).toMatchObject({ id: cita.id, vencida: true });
  });
});

describe('GET /api/citas/solicitudes - filtro por veterinario', () => {
  it('el ADMIN puede filtrar por veterinarioId', async () => {
    solicitud();
    const deVet2 = solicitud({ veterinarioId: esc.usuarios.vetA2.id, mascotaId: esc.mascotas.michi.id });

    const lista = esperarExito(await bandeja(esc.usuarios.adminA, `?veterinarioId=${esc.usuarios.vetA2.id}`));

    expect(ids(lista)).toEqual([deVet2.id]);
  });

  it('el VETERINARIO que pide el veterinarioId de otro NO ve las solicitudes de ese otro (el alcance gana)', async () => {
    const propia = solicitud();
    solicitud({ veterinarioId: esc.usuarios.vetA2.id, mascotaId: esc.mascotas.michi.id });

    const lista = esperarExito(await bandeja(esc.usuarios.vetA1, `?veterinarioId=${esc.usuarios.vetA2.id}`));

    expect(lista).toEqual([]);
    expect(ids(esperarExito(await bandeja(esc.usuarios.vetA1, `?veterinarioId=${esc.usuarios.vetA1.id}`)))).toEqual([propia.id]);
  });

  it('el ADMIN de A con el veterinarioId de un veterinario de B no ve nada de B', async () => {
    solicitud({
      clinicaId: esc.clinicas.B.id,
      servicioId: esc.servicios.peluqueriaB.id,
      veterinarioId: esc.usuarios.vetB1.id,
      mascotaId: esc.mascotas.michi.id,
    });

    expect(esperarExito(await bandeja(esc.usuarios.adminA, `?veterinarioId=${esc.usuarios.vetB1.id}`))).toEqual([]);
  });
});

describe('GET /api/citas/solicitudes - enConflicto (solo un aviso)', () => {
  it('una solicitud sobre un hueco ya ocupado por una CONFIRMADA del mismo veterinario está en conflicto', async () => {
    solicitud({ estado: 'CONFIRMADA', mascotaId: esc.mascotas.michi.id });
    const pendiente = solicitud({ fechaHora: enDias(1, 10, 15) });

    const [item] = esperarExito(await bandeja(esc.usuarios.adminA));

    expect(item).toMatchObject({ id: pendiente.id, enConflicto: true });
  });

  it('también con una cita EN_CURSO', async () => {
    solicitud({ estado: 'EN_CURSO', mascotaId: esc.mascotas.michi.id, fechaHora: enMin(-10), iniciadaEn: AHORA });
    solicitud({ fechaHora: enMin(10) });

    expect(esperarExito(await bandeja(esc.usuarios.adminA))[0].enConflicto).toBe(true);
  });

  it('dos solicitudes solapadas del mismo veterinario se marcan en conflicto entre sí', async () => {
    const a = solicitud();
    const b = solicitud({ mascotaId: esc.mascotas.michi.id, fechaHora: enDias(1, 10, 15) });
    const aparte = solicitud({ mascotaId: esc.mascotas.firulais.id, fechaHora: enDias(1, 15, 0) });

    const lista = esperarExito(await bandeja(esc.usuarios.adminA));

    expect(lista.find((s) => s.id === a.id).enConflicto).toBe(true);
    expect(lista.find((s) => s.id === b.id).enConflicto).toBe(true);
    expect(lista.find((s) => s.id === aparte.id).enConflicto).toBe(false);
  });

  it('contigua (10:30 tras 10:00-10:30) no es conflicto', async () => {
    solicitud({ estado: 'CONFIRMADA', mascotaId: esc.mascotas.michi.id });
    solicitud({ fechaHora: enDias(1, 10, 30) });

    expect(esperarExito(await bandeja(esc.usuarios.adminA))[0].enConflicto).toBe(false);
  });

  it.each(['CANCELADA', 'RECHAZADA', 'COMPLETADA', 'NO_ASISTIO'])('una cita %s solapada NO genera conflicto', async (estado) => {
    solicitud({ estado, mascotaId: esc.mascotas.michi.id });
    solicitud();

    expect(esperarExito(await bandeja(esc.usuarios.adminA))[0].enConflicto).toBe(false);
  });

  it('solicitudes de veterinarios distintos a la misma hora no chocan entre sí', async () => {
    solicitud();
    solicitud({ veterinarioId: esc.usuarios.vetA2.id, mascotaId: esc.mascotas.michi.id });

    expect(esperarExito(await bandeja(esc.usuarios.adminA)).map((s) => s.enConflicto)).toEqual([false, false]);
  });

  it('una CONFIRMADA de otro veterinario (o de otra clínica) no marca conflicto', async () => {
    solicitud({ estado: 'CONFIRMADA', veterinarioId: esc.usuarios.vetA2.id, mascotaId: esc.mascotas.michi.id });
    solicitud();

    expect(esperarExito(await bandeja(esc.usuarios.vetA1))[0].enConflicto).toBe(false);
  });

  it('el VETERINARIO ve el conflicto con SUS citas confirmadas aunque la bandeja solo liste las suyas', async () => {
    solicitud({ estado: 'CONFIRMADA', mascotaId: esc.mascotas.michi.id });
    solicitud();

    expect(esperarExito(await bandeja(esc.usuarios.vetA1))[0].enConflicto).toBe(true);
  });

  it('el conflicto NO rechaza nada solo: tras listar, todas siguen PENDIENTE', async () => {
    const a = solicitud();
    const b = solicitud({ mascotaId: esc.mascotas.michi.id });

    await bandeja(esc.usuarios.adminA);

    expect([fila(a.id).estado, fila(b.id).estado]).toEqual(['PENDIENTE', 'PENDIENTE']);
  });

  it('una solicitud vencida solapada no se compara si se omiten las vencidas', async () => {
    solicitud({ fechaHora: enMin(-10), mascotaId: esc.mascotas.michi.id });
    const vigente = solicitud({ fechaHora: enMin(10) });

    const [item] = esperarExito(await bandeja(esc.usuarios.adminA));

    expect(item).toMatchObject({ id: vigente.id, enConflicto: false });
  });
});

describe('GET /api/citas/solicitudes - límite de 200', () => {
  it('con 205 solicitudes devuelve las 200 primeras por fecha y meta.total = 205', async () => {
    const mascotas = [esc.mascotas.firulais, esc.mascotas.michi];
    const creadas = Array.from({ length: 205 }, (_, i) =>
      solicitud({ fechaHora: new Date(AHORA.getTime() + (i + 1) * 60 * MS_MIN), mascotaId: mascotas[i % 2].id })
    );

    const res = await bandeja(esc.usuarios.adminA);

    const lista = esperarExito(res);
    expect(lista).toHaveLength(200);
    expect(res.body.meta).toEqual({ total: 205, limite: 200 });
    expect(ids(lista)).toEqual(ids(creadas.slice(0, 200)));
  });
});

describe('GET /api/citas/solicitudes - roles, validación y rutas', () => {
  it.each([
    { nombre: 'CLIENTE', clave: 'cliente1' },
    { nombre: 'SUPER_ADMIN', clave: 'superAdmin' },
  ])('$nombre -> 403 ROL_NO_PERMITIDO (y no se interpreta "solicitudes" como un id de cita)', async ({ clave }) => {
    solicitud();
    esperarError(await bandeja(esc.usuarios[clave]), 403, 'ROL_NO_PERMITIDO');
    esperarError(await resumen(esc.usuarios[clave]), 403, 'ROL_NO_PERMITIDO');
  });

  it('sin token -> 401 TOKEN_INVALIDO', async () => {
    esperarError(await api().get('/api/citas/solicitudes'), 401, 'TOKEN_INVALIDO');
    esperarError(await api().get('/api/citas/solicitudes/resumen'), 401, 'TOKEN_INVALIDO');
  });

  it('ADMIN de una clínica suspendida -> 403 CLINICA_SUSPENDIDA', async () => {
    esperarError(await bandeja(esc.usuarios.adminS), 403, 'CLINICA_SUSPENDIDA');
  });

  it('defensa: un ADMIN sin clínica en la BD -> 403 SIN_CLINICA (tenantScope) y no consulta citas', async () => {
    const huerfano = crearUsuario(db, 'ADMIN_CLINICA', { clinicaId: null });
    esperarError(await bandeja(huerfano), 403, 'SIN_CLINICA');
    esperarError(await resumen(huerfano), 403, 'SIN_CLINICA');
  });

  it.each([
    { nombre: 'veterinarioId que no es UUID', consulta: '?veterinarioId=no-es-uuid', campo: 'veterinarioId' },
    { nombre: 'incluirVencidas fuera de true|false', consulta: '?incluirVencidas=si', campo: 'incluirVencidas' },
    { nombre: 'parámetro desconocido (strict)', consulta: '?clinicaId=00000000-0000-4000-8000-000000000001', campo: 'clinicaId' },
  ])('$nombre -> 400 VALIDATION_ERROR en $campo', async ({ consulta, campo }) => {
    const error = esperarError(await bandeja(esc.usuarios.adminA, consulta), 400, 'VALIDATION_ERROR');
    expect(error.details.map((d) => d.campo)).toContain(campo);
  });

  it('no filtra password ni datos de otros roles', async () => {
    solicitud();
    const res = await bandeja(esc.usuarios.adminA);
    expect(res.text).not.toContain('$2'); // hash bcrypt
    expect(res.text).not.toContain('vet.a1@vet.test'); // correo del veterinario
  });
});

// =================================================================================================
// GET /api/citas/solicitudes/resumen
// =================================================================================================

describe('GET /api/citas/solicitudes/resumen', () => {
  it('sin solicitudes: { pendientes: 0, noLeidas: 0 }', async () => {
    const data = esperarExito(await resumen(esc.usuarios.vetA1));
    expect(data).toEqual({ pendientes: 0, noLeidas: 0 });
  });

  it('cuenta las PENDIENTE no vencidas y, de ellas, las no leídas; cumple el contrato OpenAPI', async () => {
    solicitud();
    solicitud({ mascotaId: esc.mascotas.michi.id, fechaHora: enDias(2, 10, 0), leidaEn: AHORA });
    solicitud({ mascotaId: esc.mascotas.firulais.id, fechaHora: enDias(3, 10, 0) });

    const res = await resumen(esc.usuarios.vetA1);

    validarRespuesta('GET', '/citas/solicitudes/resumen', res);
    expect(esperarExito(res)).toEqual({ pendientes: 3, noLeidas: 2 });
  });

  it('las vencidas no cuentan ni como pendientes ni como no leídas', async () => {
    solicitud({ fechaHora: enMin(-30) });
    solicitud({ fechaHora: AHORA, mascotaId: esc.mascotas.michi.id });
    solicitud({ fechaHora: enMin(30) });

    expect(esperarExito(await resumen(esc.usuarios.adminA))).toEqual({ pendientes: 1, noLeidas: 1 });
  });

  it('solo cuentan las PENDIENTE (no confirmadas, rechazadas ni canceladas)', async () => {
    for (const [i, estado] of ['CONFIRMADA', 'RECHAZADA', 'CANCELADA'].entries()) {
      solicitud({ estado, mascotaId: esc.mascotas.michi.id, fechaHora: enDias(2 + i, 10, 0) });
    }
    solicitud();

    expect(esperarExito(await resumen(esc.usuarios.adminA))).toEqual({ pendientes: 1, noLeidas: 1 });
  });

  it('el ADMIN cuenta las de toda la clínica; el VETERINARIO solo las suyas; otra clínica no cuenta', async () => {
    solicitud();
    solicitud({ veterinarioId: esc.usuarios.vetA2.id, mascotaId: esc.mascotas.michi.id });
    solicitud({
      clinicaId: esc.clinicas.B.id,
      servicioId: esc.servicios.peluqueriaB.id,
      veterinarioId: esc.usuarios.vetB1.id,
      mascotaId: esc.mascotas.michi.id,
    });

    expect(esperarExito(await resumen(esc.usuarios.adminA))).toEqual({ pendientes: 2, noLeidas: 2 });
    expect(esperarExito(await resumen(esc.usuarios.vetA1))).toEqual({ pendientes: 1, noLeidas: 1 });
    expect(esperarExito(await resumen(esc.usuarios.adminB))).toEqual({ pendientes: 1, noLeidas: 1 });
  });

  it('hace exactamente dos count (pendientes y noLeidas) y no recorre las citas', async () => {
    solicitud();
    const contar = jest.spyOn(db.cita, 'count');
    const listar = jest.spyOn(db.cita, 'findMany');

    await resumen(esc.usuarios.adminA);

    expect(contar).toHaveBeenCalledTimes(2);
    expect(listar).not.toHaveBeenCalled();
  });

  it('marcar como leída baja noLeidas pero no pendientes', async () => {
    const cita = solicitud();
    solicitud({ mascotaId: esc.mascotas.michi.id });

    esperarExito(await leer(esc.usuarios.vetA1, cita.id));

    expect(esperarExito(await resumen(esc.usuarios.vetA1))).toEqual({ pendientes: 2, noLeidas: 1 });
  });
});

// =================================================================================================
// PATCH /api/citas/:id/leida
// =================================================================================================

describe('PATCH /api/citas/:id/leida', () => {
  it('el veterinario asignado la marca: 200 con leidaEn = ahora y la solicitud sigue PENDIENTE', async () => {
    const cita = solicitud();

    const res = await leer(esc.usuarios.vetA1, cita.id);

    validarRespuesta('PATCH', '/citas/{id}/leida', res);
    const data = esperarExito(res);
    expect(data).toMatchObject({ id: cita.id, estado: 'PENDIENTE', leidaEn: AHORA.toISOString(), respondidaEn: null });
    expect(fila(cita.id)).toMatchObject({ estado: 'PENDIENTE', leidaEn: AHORA });
  });

  it('es IDEMPOTENTE: repetirla responde 200 y NO cambia la fecha de la primera lectura', async () => {
    const cita = solicitud();
    esperarExito(await leer(esc.usuarios.vetA1, cita.id));

    moverReloj(new Date(AHORA.getTime() + 10 * MS_MIN));
    const segunda = esperarExito(await leer(esc.usuarios.vetA1, cita.id));

    expect(segunda.leidaEn).toBe(AHORA.toISOString());
    expect(fila(cita.id).leidaEn).toEqual(AHORA);
  });

  it('la bandeja refleja leida: true después de abrirla', async () => {
    const cita = solicitud();
    esperarExito(await leer(esc.usuarios.vetA1, cita.id));

    const [item] = esperarExito(await bandeja(esc.usuarios.adminA));

    expect(item).toMatchObject({ id: cita.id, leida: true });
  });

  it('el ADMIN_CLINICA NO marca solicitudes como leídas -> 403 ROL_NO_PERMITIDO y la solicitud sigue sin leer', async () => {
    const cita = solicitud();

    esperarError(await leer(esc.usuarios.adminA, cita.id), 403, 'ROL_NO_PERMITIDO');

    expect(fila(cita.id).leidaEn).toBeNull();
  });

  it('otro veterinario de la clínica -> 403 NO_ES_VETERINARIO_ASIGNADO y no se marca', async () => {
    const cita = solicitud();

    esperarError(await leer(esc.usuarios.vetA2, cita.id), 403, 'NO_ES_VETERINARIO_ASIGNADO');

    expect(fila(cita.id).leidaEn).toBeNull();
  });

  it('un veterinario de OTRA clínica -> 404 CITA_NO_ENCONTRADA (no revela la solicitud)', async () => {
    const cita = solicitud();

    esperarError(await leer(esc.usuarios.vetB1, cita.id), 404, 'CITA_NO_ENCONTRADA');

    expect(fila(cita.id).leidaEn).toBeNull();
  });

  it.each([
    { nombre: 'CLIENTE (dueño)', clave: 'cliente1' },
    { nombre: 'SUPER_ADMIN', clave: 'superAdmin' },
  ])('$nombre -> 403 ROL_NO_PERMITIDO', async ({ clave }) => {
    const cita = solicitud();
    esperarError(await leer(esc.usuarios[clave], cita.id), 403, 'ROL_NO_PERMITIDO');
  });

  it('una cita inexistente -> 404 y un id que no es UUID -> 400', async () => {
    esperarError(await leer(esc.usuarios.vetA1, '00000000-0000-4000-8000-000000000001'), 404, 'CITA_NO_ENCONTRADA');
    const error = esperarError(await leer(esc.usuarios.vetA1, 'no-es-uuid'), 400, 'VALIDATION_ERROR');
    expect(error.details.map((d) => d.campo)).toEqual(['id']);
  });

  it.each(['CONFIRMADA', 'CANCELADA', 'RECHAZADA'])('sobre una cita %s responde 200 sin cambiar nada (idempotente)', async (estado) => {
    const cita = solicitud({ estado });
    const antes = fila(cita.id);

    esperarExito(await leer(esc.usuarios.vetA1, cita.id));

    expect(fila(cita.id)).toEqual(antes);
  });

  it('sin token -> 401', async () => {
    const cita = solicitud();
    esperarError(await api().patch(`/api/citas/${cita.id}/leida`), 401, 'TOKEN_INVALIDO');
  });

  it('no acepta cuerpo útil: ignora lo que se envíe y solo escribe leidaEn', async () => {
    const cita = solicitud();
    const res = await api()
      .patch(`/api/citas/${cita.id}/leida`)
      .set('Authorization', bearer(esc.usuarios.vetA1))
      .send({ estado: 'CONFIRMADA', motivoRechazo: 'x' });

    esperarExito(res);
    expect(fila(cita.id)).toMatchObject({ estado: 'PENDIENTE', motivoRechazo: null, leidaEn: AHORA });
  });

  it('el UPDATE solo escribe si sigue PENDIENTE y sin leer (no pisa una lectura concurrente)', async () => {
    const cita = solicitud();
    const espia = jest.spyOn(db.cita, 'updateMany');

    esperarExito(await leer(esc.usuarios.vetA1, cita.id));

    expect(espia).toHaveBeenCalledWith({
      where: { id: cita.id, clinicaId: esc.clinicas.A.id, estado: 'PENDIENTE', leidaEn: null },
      data: { leidaEn: AHORA },
    });
  });
});

describe('Las solicitudes siguen el aislamiento por dueño en el resto de la API', () => {
  it('el cliente dueño NO ve en GET /api/citas/:id nada del personal ni de otros clientes; el otro cliente recibe 404', async () => {
    const cita = solicitud();

    const propia = esperarExito(await api().get(`/api/citas/${cita.id}`).set('Authorization', bearer(esc.usuarios.cliente1)));
    expect(propia).toMatchObject({ estado: 'PENDIENTE', origen: 'CLIENTE', leidaEn: null });
    expect(propia).not.toHaveProperty('cliente'); // el bloque `cliente` es solo de la bandeja del personal

    esperarError(await api().get(`/api/citas/${cita.id}`).set('Authorization', bearer(esc.usuarios.cliente2)), 404, 'CITA_NO_ENCONTRADA');
  });

  it('GET /api/citas del veterinario incluye la solicitud sin exponer datos del dueño', async () => {
    solicitud();
    const res = await api()
      .get('/api/citas?desde=2030-01-14&hasta=2030-01-20')
      .set('Authorization', bearer(esc.usuarios.vetA1));

    const [cita] = esperarExito(res);
    expect(cita.estado).toBe('PENDIENTE');
    expect(res.text).not.toContain('cliente1@vet.test');
    expect(cita).not.toHaveProperty('cliente');
  });

  it('crearMascota/crearCita de otro cliente no aparece en la bandeja de otra clínica', async () => {
    const otra = crearMascota(db, esc.usuarios.cliente2.id, { nombre: 'Luna' });
    solicitud({ mascotaId: otra.id });

    expect(esperarExito(await bandeja(esc.usuarios.adminB))).toEqual([]);
  });
});
