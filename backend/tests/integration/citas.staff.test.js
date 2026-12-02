jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Flujos de punta a punta de solicitudes y citas del personal, siempre por la API HTTP real:
//   1. el cliente solicita -> el veterinario ve el resumen y la bandeja -> la abre -> acepta;
//   2. dos clientes piden el mismo hueco: ambas se crean, una se acepta y la otra queda en conflicto (409 al aceptar);
//   3. el veterinario busca a un paciente por correo y le programa una cita, que el cliente ve «programada por la clínica»;
//   4. aislamiento entre clínicas en todo el recorrido.
// Reloj congelado: AHORA = lunes 2030-01-14T12:00:00Z.

const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario, EMAILS } = require('../helpers/escenario');
const { crearMascota } = require('../helpers/factories');
const { AHORA, congelarReloj, moverReloj, restaurarReloj, enDias } = require('../helpers/reloj');

const MS_MIN = 60 * 1000;
const MOTIVO = 'Ese día no atendemos, te sugerimos el martes por la tarde';

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

const con = (metodo, ruta, usuario, cuerpo) => {
  const req = api()[metodo](ruta).set('Authorization', bearer(usuario));
  return cuerpo === undefined ? req : req.send(cuerpo);
};
const fila = (id) => db.$tabla('cita').find((f) => f.id === id);

// Solicitud del cliente1 (firulais) con vetA1, mañana 10:00.
const solicitar = (usuario, mascota, over = {}) =>
  con('post', '/api/citas', usuario, {
    clinicaId: esc.clinicas.A.id,
    veterinarioId: esc.usuarios.vetA1.id,
    mascotaId: mascota.id,
    servicioId: esc.servicios.consultaA.id,
    fechaHora: enDias(1, 10, 0),
    ...over,
  });
const aceptar = (usuario, id) => con('patch', `/api/citas/${id}/estado`, usuario, { estado: 'CONFIRMADA' });
const rechazar = (usuario, id, motivoRechazo = MOTIVO) => con('patch', `/api/citas/${id}/estado`, usuario, { estado: 'RECHAZADA', motivoRechazo });

describe('flujo: el cliente solicita, el veterinario lo ve, lo abre y lo acepta', () => {
  it('de la solicitud a la cita confirmada, con el contador y la bandeja en cada paso', async () => {
    // 1. el cliente envía la solicitud: PENDIENTE, origen CLIENTE, sin responder ni leer
    const creada = esperarExito(await solicitar(esc.usuarios.cliente1, esc.mascotas.firulais, { motivo: 'Vacuna anual' }), 201);
    expect(creada).toMatchObject({ estado: 'PENDIENTE', origen: 'CLIENTE', leidaEn: null, respondidaEn: null, motivoRechazo: null });

    // 2. el veterinario ve la insignia: 1 pendiente, 1 sin leer
    expect(esperarExito(await con('get', '/api/citas/solicitudes/resumen', esc.usuarios.vetA1))).toEqual({ pendientes: 1, noLeidas: 1 });

    // 3. la bandeja la lista sin leer, sin conflicto y con el cliente enmascarado
    const [item] = esperarExito(await con('get', '/api/citas/solicitudes', esc.usuarios.vetA1));
    expect(item).toMatchObject({ id: creada.id, leida: false, enConflicto: false, vencida: false, motivo: 'Vacuna anual' });
    expect(item.cliente).toEqual({ nombre: 'Cliente Uno', emailEnmascarado: 'c***@vet.test' });

    // 4. el veterinario la abre: pasa a leída (la insignia ya no la cuenta como nueva)
    moverReloj(new Date(AHORA.getTime() + 5 * MS_MIN));
    expect(esperarExito(await con('patch', `/api/citas/${creada.id}/leida`, esc.usuarios.vetA1)).leidaEn).toBe(
      new Date(AHORA.getTime() + 5 * MS_MIN).toISOString()
    );
    expect(esperarExito(await con('get', '/api/citas/solicitudes/resumen', esc.usuarios.vetA1))).toEqual({ pendientes: 1, noLeidas: 0 });

    // 5. la acepta: CONFIRMADA, con respondidaEn y conservando la fecha de lectura
    moverReloj(new Date(AHORA.getTime() + 10 * MS_MIN));
    const confirmada = esperarExito(await aceptar(esc.usuarios.vetA1, creada.id));
    expect(confirmada).toMatchObject({ estado: 'CONFIRMADA', origen: 'CLIENTE' });
    expect(confirmada.leidaEn).toBe(new Date(AHORA.getTime() + 5 * MS_MIN).toISOString());
    expect(confirmada.respondidaEn).toBe(new Date(AHORA.getTime() + 10 * MS_MIN).toISOString());

    // 6. la bandeja y el contador quedan vacíos; el cliente ve su cita confirmada
    expect(esperarExito(await con('get', '/api/citas/solicitudes', esc.usuarios.vetA1))).toEqual([]);
    expect(esperarExito(await con('get', '/api/citas/solicitudes/resumen', esc.usuarios.adminA))).toEqual({ pendientes: 0, noLeidas: 0 });
    const vista = esperarExito(await con('get', `/api/citas/${creada.id}`, esc.usuarios.cliente1));
    expect(vista).toMatchObject({ estado: 'CONFIRMADA', respondidaEn: confirmada.respondidaEn });
  });

  it('aceptar sin abrirla antes también la da por leída (leidaEn = momento de responder)', async () => {
    const creada = esperarExito(await solicitar(esc.usuarios.cliente1, esc.mascotas.firulais), 201);

    const confirmada = esperarExito(await aceptar(esc.usuarios.adminA, creada.id));

    expect(confirmada.leidaEn).toBe(AHORA.toISOString());
    expect(confirmada.respondidaEn).toBe(AHORA.toISOString());
  });

  it('rechazar sin motivo -> 400; con motivo, el cliente ve la solicitud RECHAZADA con el motivo y la bandeja la quita', async () => {
    const creada = esperarExito(await solicitar(esc.usuarios.cliente1, esc.mascotas.firulais), 201);

    const sinMotivo = await con('patch', `/api/citas/${creada.id}/estado`, esc.usuarios.vetA1, { estado: 'RECHAZADA' });
    expect(esperarError(sinMotivo, 400, 'VALIDATION_ERROR').details.map((d) => d.campo)).toEqual(['motivoRechazo']);
    expect(fila(creada.id).estado).toBe('PENDIENTE');

    esperarExito(await rechazar(esc.usuarios.vetA1, creada.id));

    const vista = esperarExito(await con('get', `/api/citas/${creada.id}`, esc.usuarios.cliente1));
    expect(vista).toMatchObject({ estado: 'RECHAZADA', motivoRechazo: MOTIVO });
    expect(esperarExito(await con('get', '/api/citas/solicitudes', esc.usuarios.vetA1))).toEqual([]);
  });

  it('el cliente puede retirar su solicitud (CANCELADA) y desaparece de la bandeja; el personal no puede cancelarla', async () => {
    const creada = esperarExito(await solicitar(esc.usuarios.cliente1, esc.mascotas.firulais), 201);

    esperarError(await con('patch', `/api/citas/${creada.id}/estado`, esc.usuarios.adminA, { estado: 'CANCELADA' }), 403, 'ROL_NO_PERMITIDO');
    esperarExito(await con('patch', `/api/citas/${creada.id}/estado`, esc.usuarios.cliente1, { estado: 'CANCELADA', motivoCancelacion: 'Ya no la necesito' }));

    expect(esperarExito(await con('get', '/api/citas/solicitudes', esc.usuarios.adminA))).toEqual([]);
  });

  it('una solicitud sin respuesta que ya venció no se puede aceptar (422) pero sí rechazar', async () => {
    const creada = esperarExito(await solicitar(esc.usuarios.cliente1, esc.mascotas.firulais), 201);
    moverReloj(new Date(Date.parse(creada.fechaHora) + 1 * MS_MIN)); // la hora ya pasó

    esperarError(await aceptar(esc.usuarios.adminA, creada.id), 422, 'SOLICITUD_VENCIDA');
    expect(esperarExito(await con('get', '/api/citas/solicitudes', esc.usuarios.adminA))).toEqual([]); // vencida: omitida
    expect(esperarExito(await con('get', '/api/citas/solicitudes?incluirVencidas=true', esc.usuarios.adminA))[0].vencida).toBe(true);
    esperarExito(await rechazar(esc.usuarios.adminA, creada.id, 'No se pudo atender a tiempo'));
  });
});

describe('flujo: dos solicitudes para el mismo hueco', () => {
  it('ambas se crean (201), se marcan en conflicto; aceptar la primera 200, aceptar la segunda 409, y se puede rechazar con motivo', async () => {
    // 1. dos clientes piden el mismo veterinario y horario: PENDIENTE no ocupa horario
    const a = esperarExito(await solicitar(esc.usuarios.cliente1, esc.mascotas.firulais), 201);
    const b = esperarExito(await solicitar(esc.usuarios.cliente2, esc.mascotas.michi), 201);
    expect([a.estado, b.estado]).toEqual(['PENDIENTE', 'PENDIENTE']);

    // 2. la bandeja las marca en conflicto entre sí (solo un aviso)
    const lista = esperarExito(await con('get', '/api/citas/solicitudes', esc.usuarios.vetA1));
    expect(lista.map((s) => [s.id, s.enConflicto])).toEqual([
      [a.id, true],
      [b.id, true],
    ]);

    // 3. aceptar la primera funciona
    esperarExito(await aceptar(esc.usuarios.vetA1, a.id));

    // 4. la segunda sigue PENDIENTE, ahora en conflicto con una CONFIRMADA, y aceptarla da 409
    const [restante] = esperarExito(await con('get', '/api/citas/solicitudes', esc.usuarios.vetA1));
    expect(restante).toMatchObject({ id: b.id, enConflicto: true });
    esperarError(await aceptar(esc.usuarios.adminA, b.id), 409, 'HORARIO_NO_DISPONIBLE');
    expect(fila(b.id).estado).toBe('PENDIENTE');

    // 5. la clínica la rechaza con motivo; el segundo cliente lo ve
    esperarExito(await rechazar(esc.usuarios.adminA, b.id));
    expect(esperarExito(await con('get', `/api/citas/${b.id}`, esc.usuarios.cliente2))).toMatchObject({ estado: 'RECHAZADA', motivoRechazo: MOTIVO });
  });

  it('un tercer cliente ya no puede solicitar el hueco una vez confirmado: 409 HORARIO_NO_DISPONIBLE', async () => {
    const a = esperarExito(await solicitar(esc.usuarios.cliente1, esc.mascotas.firulais), 201);
    esperarExito(await aceptar(esc.usuarios.vetA1, a.id));
    const otra = crearMascota(db, esc.usuarios.cliente2.id, { nombre: 'Luna' });

    esperarError(await solicitar(esc.usuarios.cliente2, otra), 409, 'HORARIO_NO_DISPONIBLE');
  });

  it('el ADMIN y el VETERINARIO aceptando A LA VEZ la misma solicitud: exactamente un 200', async () => {
    const a = esperarExito(await solicitar(esc.usuarios.cliente1, esc.mascotas.firulais), 201);

    const [x, y] = await Promise.all([aceptar(esc.usuarios.adminA, a.id), aceptar(esc.usuarios.vetA1, a.id)]);

    expect([x.status, y.status].filter((s) => s === 200)).toHaveLength(1);
    expect(fila(a.id).estado).toBe('CONFIRMADA');
  });

  it('aceptar A LA VEZ dos solicitudes solapadas: exactamente un 200 y un 409 (el candado serializa)', async () => {
    const a = esperarExito(await solicitar(esc.usuarios.cliente1, esc.mascotas.firulais), 201);
    const b = esperarExito(await solicitar(esc.usuarios.cliente2, esc.mascotas.michi), 201);

    const [x, y] = await Promise.all([aceptar(esc.usuarios.vetA1, a.id), aceptar(esc.usuarios.adminA, b.id)]);

    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const perdedora = x.status === 409 ? x : y;
    expect(perdedora.body.error.code).toBe('HORARIO_NO_DISPONIBLE');
    expect(db.$tabla('cita').filter((c) => c.estado === 'CONFIRMADA')).toHaveLength(1);
    expect(db.$tabla('cita').filter((c) => c.estado === 'PENDIENTE')).toHaveLength(1);
  });
});

describe('flujo: el veterinario programa una cita para un paciente', () => {
  it('busca al cliente por correo, le programa la cita y el cliente la ve como «programada por la clínica» (origen CLINICA)', async () => {
    // 1. el veterinario busca al cliente por su correo exacto: solo nombre y mascotas
    const paciente = esperarExito(await con('get', `/api/pacientes/buscar?email=${EMAILS.cliente1}`, esc.usuarios.vetA1));
    expect(paciente.mascotas).toEqual([{ id: esc.mascotas.firulais.id, nombre: 'Firulais', especie: 'Perro' }]);

    // 2. le programa la cita (sin veterinarioId ni clinicaId: es suya y de su clínica)
    const creada = esperarExito(
      await con('post', '/api/citas', esc.usuarios.vetA1, {
        mascotaId: paciente.mascotas[0].id,
        servicioId: esc.servicios.consultaA.id,
        fechaHora: enDias(2, 9, 0),
        motivo: 'Control postoperatorio',
      }),
      201
    );
    expect(creada).toMatchObject({ estado: 'CONFIRMADA', origen: 'CLINICA', veterinarioId: esc.usuarios.vetA1.id });
    expect(creada).not.toHaveProperty('cliente');

    // 3. el cliente la ve confirmada y de origen CLINICA, con el motivo
    const lista = esperarExito(await con('get', '/api/citas?desde=2030-01-14&hasta=2030-01-21', esc.usuarios.cliente1));
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ id: creada.id, estado: 'CONFIRMADA', origen: 'CLINICA', motivo: 'Control postoperatorio' });

    // 4. no pasa por la bandeja de solicitudes (no es una solicitud)
    expect(esperarExito(await con('get', '/api/citas/solicitudes', esc.usuarios.vetA1))).toEqual([]);

    // 5. el cliente (pero no el personal) puede cancelarla antes de la hora
    esperarExito(await con('patch', `/api/citas/${creada.id}/estado`, esc.usuarios.cliente1, { estado: 'CANCELADA' }));

    // 6. y ahora el cliente es paciente de la clínica
    expect(esperarExito(await con('get', '/api/pacientes', esc.usuarios.adminA)).map((p) => p.id)).toEqual([esc.usuarios.cliente1.id]);
  });

  it('el ADMIN programa la cita para otro veterinario y el veterinario la ve en SU agenda', async () => {
    const creada = esperarExito(
      await con('post', '/api/citas', esc.usuarios.adminA, {
        veterinarioId: esc.usuarios.vetA2.id,
        mascotaId: esc.mascotas.michi.id,
        servicioId: esc.servicios.consultaA.id,
        fechaHora: enDias(2, 9, 0),
      }),
      201
    );

    const agenda = esperarExito(await con('get', '/api/citas?desde=2030-01-14&hasta=2030-01-21', esc.usuarios.vetA2));
    expect(agenda.map((c) => c.id)).toEqual([creada.id]);
    expect(esperarExito(await con('get', '/api/citas?desde=2030-01-14&hasta=2030-01-21', esc.usuarios.vetA1))).toEqual([]);
  });

  it('un veterinario no puede programar una cita para otro veterinario (403) ni en otra clínica (403)', async () => {
    const base = { mascotaId: esc.mascotas.firulais.id, servicioId: esc.servicios.consultaA.id, fechaHora: enDias(2, 9, 0) };

    esperarError(await con('post', '/api/citas', esc.usuarios.vetA1, { ...base, veterinarioId: esc.usuarios.vetA2.id }), 403, 'NO_ES_VETERINARIO_ASIGNADO');
    esperarError(await con('post', '/api/citas', esc.usuarios.vetA1, { ...base, clinicaId: esc.clinicas.B.id }), 403, 'TENANT_MISMATCH');
    expect(db.$tabla('cita')).toHaveLength(0);
  });
});

describe('aislamiento entre clínicas en las solicitudes y los pacientes', () => {
  it('el personal de B no ve, no abre, no acepta ni rechaza las solicitudes de A (404) y sus listados salen vacíos', async () => {
    const creada = esperarExito(await solicitar(esc.usuarios.cliente1, esc.mascotas.firulais), 201);

    expect(esperarExito(await con('get', '/api/citas/solicitudes', esc.usuarios.adminB))).toEqual([]);
    expect(esperarExito(await con('get', '/api/citas/solicitudes/resumen', esc.usuarios.adminB))).toEqual({ pendientes: 0, noLeidas: 0 });
    expect(esperarExito(await con('get', '/api/pacientes', esc.usuarios.adminB))).toEqual([]);

    esperarError(await aceptar(esc.usuarios.adminB, creada.id), 404, 'CITA_NO_ENCONTRADA');
    esperarError(await rechazar(esc.usuarios.adminB, creada.id), 404, 'CITA_NO_ENCONTRADA');
    esperarError(await rechazar(esc.usuarios.vetB1, creada.id), 404, 'CITA_NO_ENCONTRADA');
    esperarError(await con('patch', `/api/citas/${creada.id}/leida`, esc.usuarios.vetB1), 404, 'CITA_NO_ENCONTRADA');
    esperarError(await con('get', `/api/citas/${creada.id}`, esc.usuarios.adminB), 404, 'CITA_NO_ENCONTRADA');

    expect(fila(creada.id)).toMatchObject({ estado: 'PENDIENTE', leidaEn: null, respondidaEn: null, motivoRechazo: null });
  });

  it('el CLIENTE no accede a la bandeja ni a los pacientes aunque sea el dueño de la solicitud', async () => {
    esperarExito(await solicitar(esc.usuarios.cliente1, esc.mascotas.firulais), 201);

    esperarError(await con('get', '/api/citas/solicitudes', esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
    esperarError(await con('get', '/api/citas/solicitudes/resumen', esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
    esperarError(await con('get', '/api/pacientes', esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
    esperarError(await con('get', `/api/pacientes/buscar?email=${EMAILS.cliente1}`, esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
  });
});
