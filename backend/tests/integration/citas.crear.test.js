jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// POST /api/citas (crear cita) de punta a punta: Express + middlewares + cita.service sobre el Prisma
// falso. Reloj congelado: AHORA = lunes 2030-01-14T12:00:00Z. Casos del plan de pruebas §5.
// Las reglas puras (solape, ventana de fechas...) ya están en tests/unit/cita.rules.test.js: aquí se
// comprueba que el servicio las APLICA con los datos reales y deja la BD en el estado correcto.

const crypto = require('crypto');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const citaService = require('../../src/modules/citas/cita.service');
const { api, esperarExito, esperarError, noFiltraPassword } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearCita, crearMascota, crearUsuario } = require('../helpers/factories');
const { errorPrisma } = require('../helpers/fakePrisma');
const { AHORA, congelarReloj, restaurarReloj, enMin, enDias } = require('../helpers/reloj');

const MS_MIN = 60 * 1000;
const MS_DIA = 24 * 60 * MS_MIN;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LINK_VIRTUAL = /^https:\/\/meet\.jit\.si\/vetsaas-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// it.each con objetos: títulos "$nombre" legibles y argumentos que no se mezclan.
const casos = (claves, datos) => datos.map((fila) => Object.fromEntries(claves.map((c, i) => [c, fila[i]])));
const iso = (ms) => new Date(ms).toISOString();
const desde = (isoBase, minutos) => iso(Date.parse(isoBase) + minutos * MS_MIN);

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

// Cuerpo válido por defecto: cliente1 reserva a Firulais con vetA1, consulta general (30 min), mañana 10:00 UTC.
const cuerpo = (over = {}) => ({
  clinicaId: esc.clinicas.A.id,
  veterinarioId: esc.usuarios.vetA1.id,
  mascotaId: esc.mascotas.firulais.id,
  servicioId: esc.servicios.consultaA.id,
  fechaHora: enDias(1, 10, 0),
  ...over,
});
const reservar = (usuario, body) => api().post('/api/citas').set('Authorization', bearer(usuario)).send(body);
const filas = () => db.$tabla('cita');
const fila = (id) => filas().find((f) => f.id === id);
// Cita ya existente del vetA1 (cliente2/michi) el día siguiente a las 10:00; `over` la modifica. Por defecto
// CONFIRMADA: es la que OCUPA el horario (una solicitud PENDIENTE no lo ocupa).
const existente = (over = {}) =>
  crearCita(db, {
    clinicaId: esc.clinicas.A.id,
    servicioId: esc.servicios.consultaA.id,
    veterinarioId: esc.usuarios.vetA1.id,
    mascotaId: esc.mascotas.michi.id,
    fechaHora: enDias(1, 10, 0),
    estado: 'CONFIRMADA',
    ...over,
  });
const campos = (error) => error.details.map((d) => d.campo);

// Una petición rechazada ANTES de la transacción no deja fila ni toma el candado.
function esperarSinEfectos(citasPrevias = 0) {
  expect(filas()).toHaveLength(citasPrevias);
  expect(db.$calls.transaction).toBe(0);
  expect(db.$calls.queryRaw).toEqual([]);
}

describe('POST /api/citas - reservas felices', () => {
  it('presencial del CLIENTE: 201 solicitud PENDIENTE (origen CLIENTE), fechaFin = +30 min, sin link, con los datos relacionados', async () => {
    const body = cuerpo({ motivo: 'Revisión anual' });
    const res = await reservar(esc.usuarios.cliente1, body);

    const data = esperarExito(res, 201);
    expect(data).toMatchObject({
      estado: 'PENDIENTE',
      modalidad: 'PRESENCIAL',
      clinicaId: esc.clinicas.A.id,
      servicioId: esc.servicios.consultaA.id,
      veterinarioId: esc.usuarios.vetA1.id,
      mascotaId: esc.mascotas.firulais.id,
      fechaHora: '2030-01-15T10:00:00.000Z',
      fechaFin: '2030-01-15T10:30:00.000Z',
      linkReunion: null,
      motivo: 'Revisión anual',
      motivoCancelacion: null,
      iniciadaEn: null,
      origen: 'CLIENTE',
      leidaEn: null,
      respondidaEn: null,
      motivoRechazo: null,
    });
    expect(data.id).toMatch(UUID_V4);
    // include de la respuesta: solo los campos del contrato (nada de precio, email ni password)
    expect(data.servicio).toEqual({ id: esc.servicios.consultaA.id, nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30 });
    expect(data.veterinario).toEqual({ id: esc.usuarios.vetA1.id, nombre: 'Vet A1' });
    expect(data.mascota).toEqual({ id: esc.mascotas.firulais.id, nombre: 'Firulais', especie: 'Perro' });
    expect(data.clinica).toEqual({ id: esc.clinicas.A.id, nombre: 'Clínica Norte', slug: 'clinica-norte' });
    noFiltraPassword(res);

    // estado de la BD: exactamente una fila y coincide con la respuesta
    expect(filas()).toHaveLength(1);
    expect(fila(data.id)).toMatchObject({
      clinicaId: esc.clinicas.A.id,
      estado: 'PENDIENTE',
      origen: 'CLIENTE',
      modalidad: 'PRESENCIAL',
      linkReunion: null,
      motivo: 'Revisión anual',
    });
    expect(fila(data.id).fechaFin.toISOString()).toBe('2030-01-15T10:30:00.000Z');
  });

  it('la modalidad es PRESENCIAL por defecto y la cita nace PENDIENTE aunque el body no diga más', async () => {
    const data = esperarExito(await reservar(esc.usuarios.cliente1, cuerpo()), 201);
    expect(data.modalidad).toBe('PRESENCIAL');
    expect(data.estado).toBe('PENDIENTE');
    expect(data.motivo).toBeNull();
  });

  it('una cita del PERSONAL toma el candado por veterinario dentro de UNA transacción (pg_advisory_xact_lock con el id del vet)', async () => {
    esperarExito(await reservar(esc.usuarios.adminA, cuerpo()), 201);

    expect(db.$calls.transaction).toBe(1);
    expect(db.$calls.queryRaw).toHaveLength(1);
    const { sql, values } = db.$calls.queryRaw[0];
    expect(sql).toContain('pg_advisory_xact_lock');
    expect(values).toContain(esc.usuarios.vetA1.id);
  });

  it('una SOLICITUD del cliente no ocupa horario: va en una transacción pero NO toma el candado del veterinario', async () => {
    esperarExito(await reservar(esc.usuarios.cliente1, cuerpo()), 201);

    expect(db.$calls.transaction).toBe(1);
    expect(db.$calls.queryRaw).toEqual([]);
  });

  it('VIRTUAL creada por el CLIENTE: la fila guarda el link pero la respuesta lo oculta (null)', async () => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ modalidad: 'VIRTUAL' }));

    const data = esperarExito(res, 201);
    expect(data.modalidad).toBe('VIRTUAL');
    expect(data.linkReunion).toBeNull();
    expect(res.text).not.toContain('meet.jit.si'); // el enlace no viaja ni en otro campo
    expect(fila(data.id).linkReunion).toMatch(LINK_VIRTUAL);
  });

  it('VIRTUAL creada por el ADMIN: la respuesta sí incluye el link, igual al guardado', async () => {
    const res = await reservar(esc.usuarios.adminA, cuerpo({ modalidad: 'VIRTUAL' }));

    const data = esperarExito(res, 201);
    expect(data.linkReunion).toMatch(LINK_VIRTUAL);
    expect(data.linkReunion).toBe(fila(data.id).linkReunion);
  });

  it('una cita del ADMIN nace CONFIRMADA con origen CLINICA (programada por la clínica), sin leer ni responder', async () => {
    const data = esperarExito(await reservar(esc.usuarios.adminA, cuerpo()), 201);

    expect(data).toMatchObject({ estado: 'CONFIRMADA', origen: 'CLINICA', leidaEn: null, respondidaEn: null, motivoRechazo: null });
    expect(fila(data.id)).toMatchObject({ estado: 'CONFIRMADA', origen: 'CLINICA' });
  });

  it('cada cita virtual recibe un link distinto (no se reutiliza la sala)', async () => {
    const a = esperarExito(await reservar(esc.usuarios.adminA, cuerpo({ modalidad: 'VIRTUAL' })), 201);
    const b = esperarExito(await reservar(esc.usuarios.adminA, cuerpo({ modalidad: 'VIRTUAL', fechaHora: enDias(2, 10, 0) })), 201);

    expect(a.linkReunion).not.toBe(b.linkReunion);
  });

  it('una PRESENCIAL creada por el ADMIN tampoco lleva link', async () => {
    const data = esperarExito(await reservar(esc.usuarios.adminA, cuerpo()), 201);
    expect(data.linkReunion).toBeNull();
    expect(fila(data.id).linkReunion).toBeNull();
  });

  it('ADMIN sin clinicaId en el body usa la clínica de su token', async () => {
    const data = esperarExito(await reservar(esc.usuarios.adminA, cuerpo({ clinicaId: undefined })), 201);

    expect(data.clinicaId).toBe(esc.clinicas.A.id);
    expect(fila(data.id).clinicaId).toBe(esc.clinicas.A.id);
  });

  it('ADMIN con el clinicaId de su propia clínica: 201', async () => {
    esperarExito(await reservar(esc.usuarios.adminA, cuerpo({ clinicaId: esc.clinicas.A.id })), 201);
    expect(filas()).toHaveLength(1);
  });

  it('el ADMIN reserva por cualquier cliente: mascota de otro cliente (michi, de cliente2)', async () => {
    const data = esperarExito(await reservar(esc.usuarios.adminA, cuerpo({ mascotaId: esc.mascotas.michi.id })), 201);
    expect(data.mascota.nombre).toBe('Michi');
  });

  it('el CLIENTE es global: puede reservar en otra clínica (B) con los recursos de B', async () => {
    const res = await reservar(
      esc.usuarios.cliente1,
      cuerpo({ clinicaId: esc.clinicas.B.id, servicioId: esc.servicios.peluqueriaB.id, veterinarioId: esc.usuarios.vetB1.id })
    );

    const data = esperarExito(res, 201);
    expect(data.clinicaId).toBe(esc.clinicas.B.id);
    expect(data.clinica.slug).toBe('clinica-sur');
  });

  it('el ADMIN de B reserva en B (cada admin opera solo en su clínica)', async () => {
    const res = await reservar(
      esc.usuarios.adminB,
      cuerpo({ clinicaId: undefined, servicioId: esc.servicios.peluqueriaB.id, veterinarioId: esc.usuarios.vetB1.id })
    );
    expect(esperarExito(res, 201).clinicaId).toBe(esc.clinicas.B.id);
  });

  it('un servicio de 90 min da fechaFin = fechaHora + 90 min', async () => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ servicioId: esc.servicios.cirugiaA.id }));

    const data = esperarExito(res, 201);
    expect(data.fechaFin).toBe('2030-01-15T11:30:00.000Z');
    expect(data.servicio.duracionMin).toBe(90);
  });

  it('la fechaHora con offset se guarda normalizada a UTC (05:00-05:00 = 10:00Z)', async () => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: '2030-01-15T05:00:00-05:00' }));

    const data = esperarExito(res, 201);
    expect(data.fechaHora).toBe('2030-01-15T10:00:00.000Z');
    expect(data.fechaFin).toBe('2030-01-15T10:30:00.000Z');
  });

  it.each([
    { nombre: 'se recorta con trim', motivo: '  Vacuna anual  ', esperado: 'Vacuna anual' },
    { nombre: 'solo espacios -> null', motivo: '   ', esperado: null },
    { nombre: 'cadena vacía -> null', motivo: '', esperado: null },
    { nombre: 'ausente -> null', motivo: undefined, esperado: null },
    { nombre: '500 caracteres exactos es válido', motivo: 'm'.repeat(500), esperado: 'm'.repeat(500) },
  ])('motivo: $nombre', async ({ motivo, esperado }) => {
    const data = esperarExito(await reservar(esc.usuarios.cliente1, cuerpo({ motivo })), 201);

    expect(data.motivo).toBe(esperado);
    expect(fila(data.id).motivo).toBe(esperado);
  });
});

describe('POST /api/citas - tenant y rol', () => {
  it('CLIENTE sin clinicaId -> 400 VALIDATION_ERROR con el campo clinicaId, sin efectos', async () => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ clinicaId: undefined }));

    const error = esperarError(res, 400, 'VALIDATION_ERROR');
    expect(error.details).toEqual([expect.objectContaining({ campo: 'clinicaId' })]);
    esperarSinEfectos();
  });

  it('ADMIN de A con el clinicaId de B -> 403 TENANT_MISMATCH aunque el resto sea válido para B; sin efectos', async () => {
    const res = await reservar(
      esc.usuarios.adminA,
      cuerpo({
        clinicaId: esc.clinicas.B.id,
        servicioId: esc.servicios.peluqueriaB.id,
        veterinarioId: esc.usuarios.vetB1.id,
      })
    );

    esperarError(res, 403, 'TENANT_MISMATCH');
    esperarSinEfectos();
  });

  it('SUPER_ADMIN no crea citas -> 403 ROL_NO_PERMITIDO, sin efectos', async () => {
    esperarError(await reservar(esc.usuarios.superAdmin, cuerpo()), 403, 'ROL_NO_PERMITIDO');
    esperarSinEfectos();
  });

  it('CLIENTE sin veterinarioId -> 400 en veterinarioId (obligatorio para clientes), sin efectos', async () => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ veterinarioId: undefined }));

    const error = esperarError(res, 400, 'VALIDATION_ERROR');
    expect(error.details).toEqual([expect.objectContaining({ campo: 'veterinarioId' })]);
    esperarSinEfectos();
  });

  it('CLIENTE sin clinicaId NI veterinarioId -> 400 con los DOS campos en un solo error', async () => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ clinicaId: undefined, veterinarioId: undefined }));

    expect(campos(esperarError(res, 400, 'VALIDATION_ERROR'))).toEqual(['clinicaId', 'veterinarioId']);
    esperarSinEfectos();
  });

  it('ADMIN sin veterinarioId -> 400 en veterinarioId (obligatorio para el ADMIN), sin efectos', async () => {
    const res = await reservar(esc.usuarios.adminA, cuerpo({ clinicaId: undefined, veterinarioId: undefined }));

    expect(campos(esperarError(res, 400, 'VALIDATION_ERROR'))).toEqual(['veterinarioId']);
    esperarSinEfectos();
  });

  it('sin token -> 401 TOKEN_INVALIDO', async () => {
    esperarError(await api().post('/api/citas').send(cuerpo()), 401, 'TOKEN_INVALIDO');
    esperarSinEfectos();
  });

  it('cliente desactivado -> 401 USUARIO_INACTIVO', async () => {
    esperarError(await reservar(esc.usuarios.clienteInactivo, cuerpo()), 401, 'USUARIO_INACTIVO');
    esperarSinEfectos();
  });

  it('ADMIN de una clínica suspendida -> 403 CLINICA_SUSPENDIDA (lo corta authenticate)', async () => {
    const res = await reservar(esc.usuarios.adminS, cuerpo({ clinicaId: undefined }));
    esperarError(res, 403, 'CLINICA_SUSPENDIDA');
    esperarSinEfectos();
  });

  it('clínica inexistente -> 404 CLINICA_NO_ENCONTRADA', async () => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ clinicaId: crypto.randomUUID() }));
    esperarError(res, 404, 'CLINICA_NO_ENCONTRADA');
    esperarSinEfectos();
  });

  it('CLIENTE que reserva en una clínica SUSPENDIDA -> 422 CLINICA_NO_DISPONIBLE', async () => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ clinicaId: esc.clinicas.S.id }));
    esperarError(res, 422, 'CLINICA_NO_DISPONIBLE');
    esperarSinEfectos();
  });

  it('defensa: un ADMIN sin clinicaId en la BD (dato inconsistente) -> 500 TENANT_REQUERIDO, nunca crea sin tenant', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const huerfano = crearUsuario(db, 'ADMIN_CLINICA', { clinicaId: null });

    const res = await reservar(huerfano, cuerpo({ clinicaId: undefined }));

    esperarError(res, 500, 'TENANT_REQUERIDO');
    esperarSinEfectos();
  });
});

describe('POST /api/citas - recursos (servicio, veterinario, mascota)', () => {
  it.each([
    { nombre: 'servicio de OTRA clínica', servicioId: (e) => e.servicios.peluqueriaB.id },
    { nombre: 'servicio inexistente', servicioId: () => crypto.randomUUID() },
  ])('$nombre -> 404 SERVICIO_NO_ENCONTRADO', async ({ servicioId }) => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ servicioId: servicioId(esc) }));
    esperarError(res, 404, 'SERVICIO_NO_ENCONTRADO');
    esperarSinEfectos();
  });

  it('servicio desactivado -> 422 SERVICIO_INACTIVO', async () => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ servicioId: esc.servicios.vacunaAInactiva.id }));
    esperarError(res, 422, 'SERVICIO_INACTIVO');
    esperarSinEfectos();
  });

  it('el ADMIN tampoco puede usar el servicio de otra clínica (404, no se revela que existe)', async () => {
    const res = await reservar(esc.usuarios.adminA, cuerpo({ servicioId: esc.servicios.peluqueriaB.id }));
    esperarError(res, 404, 'SERVICIO_NO_ENCONTRADO');
    esperarSinEfectos();
  });

  it.each([
    { nombre: 'veterinario de OTRA clínica (vetB1)', id: (e) => e.usuarios.vetB1.id },
    { nombre: 'veterinario desactivado', id: (e) => e.usuarios.vetAInactivo.id },
    { nombre: 'un ADMIN_CLINICA (no es veterinario)', id: (e) => e.usuarios.adminA.id },
    { nombre: 'un CLIENTE (no es veterinario)', id: (e) => e.usuarios.cliente2.id },
    { nombre: 'id inexistente', id: () => crypto.randomUUID() },
  ])('$nombre -> 422 VETERINARIO_INVALIDO', async ({ id }) => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ veterinarioId: id(esc) }));
    esperarError(res, 422, 'VETERINARIO_INVALIDO');
    esperarSinEfectos();
  });

  it.each([
    { nombre: 'mascota de OTRO cliente (michi)', quien: 'cliente1', mascotaId: (e) => e.mascotas.michi.id },
    { nombre: 'mascota inexistente', quien: 'cliente1', mascotaId: () => crypto.randomUUID() },
    { nombre: 'mascota cuyo dueño es un ADMIN (el CLIENTE no es el dueño)', quien: 'cliente1', mascotaId: (e) => e.mascotas.mascotaDeAdmin.id },
    { nombre: 'el ADMIN con la mascota de un no-cliente (mascotaDeAdmin)', quien: 'adminA', mascotaId: (e) => e.mascotas.mascotaDeAdmin.id },
    { nombre: 'el ADMIN con una mascota inexistente', quien: 'adminA', mascotaId: () => crypto.randomUUID() },
  ])('$nombre -> 404 MASCOTA_NO_ENCONTRADA', async ({ quien, mascotaId }) => {
    const res = await reservar(esc.usuarios[quien], cuerpo({ mascotaId: mascotaId(esc) }));
    esperarError(res, 404, 'MASCOTA_NO_ENCONTRADA');
    esperarSinEfectos();
  });
});

describe('POST /api/citas - fecha de la reserva (ahora = 2030-01-14T12:00Z)', () => {
  it.each([
    { nombre: 'en el pasado (-60 min)', fechaHora: () => enMin(-60) },
    { nombre: 'justo ahora', fechaHora: () => enMin(0) },
    { nombre: 'a +10 min (menos de 15 de antelación)', fechaHora: () => enMin(10) },
    { nombre: 'a +15 min exactos (el límite es estricto)', fechaHora: () => enMin(15) },
    { nombre: 'a +90 días +1 min', fechaHora: () => enMin(90 * 24 * 60 + 1) },
    { nombre: 'a +91 días', fechaHora: () => enDias(91, 12, 0) },
  ])('$nombre -> 422 FECHA_INVALIDA, sin cita ni transacción', async ({ fechaHora }) => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: fechaHora() }));
    esperarError(res, 422, 'FECHA_INVALIDA');
    esperarSinEfectos();
  });

  it.each([
    { nombre: 'a +15 min y 1 s', fechaHora: () => iso(AHORA.getTime() + 15 * MS_MIN + 1000) },
    { nombre: 'a +89 días', fechaHora: () => enDias(89, 10, 0) },
    { nombre: 'a +90 días exactos (límite incluido)', fechaHora: () => iso(AHORA.getTime() + 90 * MS_DIA) },
  ])('$nombre -> 201', async ({ fechaHora }) => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: fechaHora() }));
    esperarExito(res, 201);
    expect(filas()).toHaveLength(1);
  });
});

describe('POST /api/citas - solapes del veterinario (existente: vetA1, mañana 10:00-10:30)', () => {
  const BASE = () => enDias(1, 10, 0);

  it.each(
    casos(['nombre', 'offsetMin', 'servicio', 'status'], [
      ['idéntico', 0, 'consultaA', 409],
      ['parcial: empieza 15 min después de que empiece la existente', 15, 'consultaA', 409],
      ['parcial: termina 15 min después de que empiece la existente (09:45-10:15)', -15, 'consultaA', 409],
      ['1 min de choque por detrás (10:29)', 29, 'consultaA', 409],
      ['1 min de choque por delante (09:31-10:01)', -29, 'consultaA', 409],
      ['servicio de 90 min que cubre a la existente (09:30-11:00)', -30, 'cirugiaA', 409],
      ['servicio de 90 min que empieza a la vez (10:00-11:30)', 0, 'cirugiaA', 409],
      ['contigua por detrás (10:30-11:00: una termina cuando empieza la otra)', 30, 'consultaA', 201],
      ['contigua por delante (09:30-10:00)', -30, 'consultaA', 201],
      ['90 min contigua por delante (08:30-10:00)', -90, 'cirugiaA', 201],
      ['separada una hora después', 60, 'consultaA', 201],
    ])
  )('$nombre -> $status', async ({ offsetMin, servicio, status }) => {
    existente();
    const body = cuerpo({ servicioId: esc.servicios[servicio].id, fechaHora: desde(BASE(), offsetMin) });

    const res = await reservar(esc.usuarios.cliente1, body);

    if (status === 409) {
      esperarError(res, 409, 'HORARIO_NO_DISPONIBLE');
      expect(filas()).toHaveLength(1); // ni se creó ni se alteró la existente
      expect(filas()[0].estado).toBe('CONFIRMADA');
    } else {
      esperarExito(res, 201);
      expect(filas()).toHaveLength(2);
    }
  });

  it('una cita NUEVA contenida dentro de una existente larga (cirugía 10:00-11:30) -> 409', async () => {
    existente({ servicioId: esc.servicios.cirugiaA.id, duracionMin: 90 });

    const res = await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: desde(BASE(), 30) })); // 10:30-11:00

    esperarError(res, 409, 'HORARIO_NO_DISPONIBLE');
    expect(filas()).toHaveLength(1);
  });

  it('el 409 de una cita del personal ocurre dentro de la transacción: el candado ya se tomó con el id del vet y no queda cita nueva', async () => {
    existente();
    esperarError(await reservar(esc.usuarios.adminA, cuerpo()), 409, 'HORARIO_NO_DISPONIBLE');

    expect(db.$calls.transaction).toBe(1);
    expect(db.$calls.queryRaw).toHaveLength(1);
    expect(db.$calls.queryRaw[0].values).toContain(esc.usuarios.vetA1.id);
    expect(filas()).toHaveLength(1);
  });

  it('el 409 de una solicitud (hueco ocupado por una CONFIRMADA) no toma candado ni deja cita nueva', async () => {
    existente();
    esperarError(await reservar(esc.usuarios.cliente1, cuerpo()), 409, 'HORARIO_NO_DISPONIBLE');

    expect(db.$calls.transaction).toBe(1);
    expect(db.$calls.queryRaw).toEqual([]);
    expect(filas()).toHaveLength(1);
  });

  it('otro veterinario de la misma clínica en el mismo horario -> 201', async () => {
    existente();
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ veterinarioId: esc.usuarios.vetA2.id }));
    expect(esperarExito(res, 201).veterinarioId).toBe(esc.usuarios.vetA2.id);
    expect(filas()).toHaveLength(2);
  });

  it('la cita de OTRO veterinario no bloquea al vetA1 (el choque es por veterinario)', async () => {
    existente({ veterinarioId: esc.usuarios.vetA2.id });
    esperarExito(await reservar(esc.usuarios.cliente1, cuerpo()), 201);
  });

  it.each([{ estado: 'CONFIRMADA' }, { estado: 'EN_CURSO' }])(
    'una cita $estado ocupa el horario -> 409, tanto para una solicitud como para una cita del personal',
    async ({ estado }) => {
      existente({ estado });
      esperarError(await reservar(esc.usuarios.cliente1, cuerpo()), 409, 'HORARIO_NO_DISPONIBLE');
      esperarError(await reservar(esc.usuarios.adminA, cuerpo()), 409, 'HORARIO_NO_DISPONIBLE');
      expect(filas()).toHaveLength(1);
    }
  );

  it.each([
    { estado: 'PENDIENTE' },
    { estado: 'CANCELADA' },
    { estado: 'COMPLETADA' },
    { estado: 'NO_ASISTIO' },
    { estado: 'RECHAZADA' },
  ])('una cita $estado NO ocupa el horario -> 201', async ({ estado }) => {
    const previa = existente({ estado });

    const data = esperarExito(await reservar(esc.usuarios.cliente1, cuerpo()), 201);

    expect(filas()).toHaveLength(2);
    expect(data.id).not.toBe(previa.id);
    expect(fila(previa.id).estado).toBe(estado); // la existente queda intacta
  });

  it('una solicitud PENDIENTE tampoco impide que el personal programe una cita CONFIRMADA en ese hueco (se verá «en conflicto»)', async () => {
    existente({ estado: 'PENDIENTE' });

    const data = esperarExito(await reservar(esc.usuarios.adminA, cuerpo()), 201);

    expect(data.estado).toBe('CONFIRMADA');
    expect(filas()).toHaveLength(2);
  });

  it('DOS solicitudes PENDIENTE solapadas (de clientes distintos, mismo vet y horario): ambas 201 y ninguna toma candado', async () => {
    const [a, b] = await Promise.all([
      reservar(esc.usuarios.cliente1, cuerpo()),
      reservar(esc.usuarios.cliente2, cuerpo({ mascotaId: esc.mascotas.michi.id })),
    ]);

    expect([a.status, b.status]).toEqual([201, 201]);
    expect(filas().map((x) => x.estado)).toEqual(['PENDIENTE', 'PENDIENTE']);
    expect(db.$calls.queryRaw).toEqual([]);
  });

  it('el mismo cliente puede solicitar el mismo hueco con DOS mascotas distintas (solo se rechaza la misma mascota)', async () => {
    const otra = crearMascota(db, esc.usuarios.cliente1.id, { nombre: 'Rex' });

    esperarExito(await reservar(esc.usuarios.cliente1, cuerpo()), 201);
    esperarExito(await reservar(esc.usuarios.cliente1, cuerpo({ mascotaId: otra.id })), 201);

    expect(filas()).toHaveLength(2);
  });

  it.each([2, 5])('%i citas SIMULTÁNEAS del personal para el mismo veterinario y horario: solo UNA gana (201) y el resto 409', async (n) => {
    const respuestas = await Promise.all(Array.from({ length: n }, () => reservar(esc.usuarios.adminA, cuerpo())));

    expect(respuestas.map((r) => r.status).sort()).toEqual([201, ...Array(n - 1).fill(409)]);
    for (const r of respuestas.filter((x) => x.status === 409)) {
      expect(r.body.error.code).toBe('HORARIO_NO_DISPONIBLE');
    }
    expect(filas()).toHaveLength(1);
    expect(db.$calls.queryRaw).toHaveLength(n); // todas pasaron por el candado
  });

  it('el ADMIN y el VETERINARIO compitiendo por el mismo vet y horario: [201, 409]', async () => {
    const [a, b] = await Promise.all([
      reservar(esc.usuarios.adminA, cuerpo()),
      reservar(esc.usuarios.vetA1, cuerpo({ clinicaId: undefined, veterinarioId: undefined, mascotaId: esc.mascotas.michi.id })),
    ]);

    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(filas()).toHaveLength(1);
    expect(filas()[0].estado).toBe('CONFIRMADA');
  });

  it('citas del personal con veterinarios DISTINTOS no se bloquean entre sí y cada una toma SU candado', async () => {
    const [a, b] = await Promise.all([
      reservar(esc.usuarios.adminA, cuerpo({ veterinarioId: esc.usuarios.vetA1.id })),
      reservar(esc.usuarios.adminA, cuerpo({ veterinarioId: esc.usuarios.vetA2.id, mascotaId: esc.mascotas.michi.id })),
    ]);

    expect([a.status, b.status]).toEqual([201, 201]);
    expect(filas()).toHaveLength(2);
    const bloqueados = db.$calls.queryRaw.map((c) => c.values[0]).sort();
    expect(bloqueados).toEqual([esc.usuarios.vetA1.id, esc.usuarios.vetA2.id].sort());
  });
});

describe('POST /api/citas - validación del body (400)', () => {
  it('body vacío -> 400 VALIDATION_ERROR con un detalle por campo obligatorio', async () => {
    const res = await api().post('/api/citas').set('Authorization', bearer(esc.usuarios.cliente1)).send({});

    const error = esperarError(res, 400, 'VALIDATION_ERROR');
    expect(campos(error)).toEqual(expect.arrayContaining(['mascotaId', 'servicioId', 'fechaHora']));
    expect(campos(error)).not.toContain('veterinarioId'); // opcional en Zod: lo exige el servicio según el rol
    esperarSinEfectos();
  });

  it('sin cuerpo (sin Content-Type) -> 400 VALIDATION_ERROR, no un 500', async () => {
    const res = await api().post('/api/citas').set('Authorization', bearer(esc.usuarios.cliente1));
    esperarError(res, 400, 'VALIDATION_ERROR');
    esperarSinEfectos();
  });

  it('body que es un arreglo -> 400 VALIDATION_ERROR', async () => {
    const res = await api().post('/api/citas').set('Authorization', bearer(esc.usuarios.cliente1)).send([cuerpo()]);
    esperarError(res, 400, 'VALIDATION_ERROR');
    esperarSinEfectos();
  });

  it.each([
    { nombre: 'sin offset ni Z', fechaHora: '2030-01-15T10:00:00' },
    { nombre: 'solo fecha', fechaHora: '2030-01-15' },
    { nombre: 'fecha inexistente (2030-02-31)', fechaHora: '2030-02-31T10:00:00Z' },
    { nombre: 'hora 24', fechaHora: '2030-01-15T24:00:00Z' },
    { nombre: 'texto cualquiera', fechaHora: 'mañana a las diez' },
    { nombre: 'un número (timestamp)', fechaHora: 1894788000000 },
    { nombre: 'null', fechaHora: null },
  ])('fechaHora $nombre -> 400 en el campo fechaHora', async ({ fechaHora }) => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora }));

    const error = esperarError(res, 400, 'VALIDATION_ERROR');
    expect(campos(error)).toContain('fechaHora');
    esperarSinEfectos();
  });

  it.each([
    { nombre: 'valor fuera del enum', modalidad: 'HIBRIDA' },
    { nombre: 'en minúsculas', modalidad: 'virtual' },
    { nombre: 'número', modalidad: 1 },
  ])('modalidad $nombre -> 400 en el campo modalidad', async ({ modalidad }) => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ modalidad }));

    const error = esperarError(res, 400, 'VALIDATION_ERROR');
    expect(campos(error)).toContain('modalidad');
    esperarSinEfectos();
  });

  it.each([
    { extra: 'estado', valor: 'CONFIRMADA' },
    { extra: 'fechaFin', valor: '2030-01-15T10:15:00.000Z' },
    { extra: 'linkReunion', valor: 'https://meet.jit.si/mi-sala' },
    { extra: 'id', valor: '00000000-0000-4000-8000-000000000001' },
    { extra: 'motivoCancelacion', valor: 'x' },
    { extra: 'iniciadaEn', valor: '2030-01-15T10:00:00.000Z' },
  ])('campo no permitido "$extra" -> 400 (strict): no se puede inyectar estado, fin ni link', async ({ extra, valor }) => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ [extra]: valor }));

    const error = esperarError(res, 400, 'VALIDATION_ERROR');
    expect(campos(error)).toContain(extra);
    esperarSinEfectos();
  });

  it.each(['clinicaId', 'veterinarioId', 'mascotaId', 'servicioId'])('%s que no es UUID -> 400 en ese campo', async (campo) => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ [campo]: 'no-es-un-uuid' }));

    const error = esperarError(res, 400, 'VALIDATION_ERROR');
    expect(campos(error)).toEqual([campo]);
    esperarSinEfectos();
  });

  it('motivo de 501 caracteres -> 400 (el de 500 exactos sí es válido: ver la tabla de motivo)', async () => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo({ motivo: 'm'.repeat(501) }));
    expect(campos(esperarError(res, 400, 'VALIDATION_ERROR'))).toContain('motivo');
    esperarSinEfectos();
  });

  it('un 400 de estructura gana sobre las reglas de tenant: ADMIN con otra clínica y fecha mal formada -> 400, no 403', async () => {
    const res = await reservar(esc.usuarios.adminA, cuerpo({ clinicaId: esc.clinicas.B.id, fechaHora: 'basura' }));
    esperarError(res, 400, 'VALIDATION_ERROR');
    esperarSinEfectos();
  });
});

describe('POST /api/citas - orden de las validaciones (gana la primera que falla)', () => {
  it.each(
    casos(['nombre', 'cambios', 'status', 'code'], [
      [
        'clínica suspendida gana sobre servicio de otra clínica',
        (e) => ({ clinicaId: e.clinicas.S.id }),
        422,
        'CLINICA_NO_DISPONIBLE',
      ],
      [
        'servicio inexistente gana sobre veterinario inválido',
        (e) => ({ servicioId: crypto.randomUUID(), veterinarioId: e.usuarios.vetB1.id }),
        404,
        'SERVICIO_NO_ENCONTRADO',
      ],
      [
        'servicio inactivo gana sobre veterinario inválido',
        (e) => ({ servicioId: e.servicios.vacunaAInactiva.id, veterinarioId: e.usuarios.vetAInactivo.id }),
        422,
        'SERVICIO_INACTIVO',
      ],
      [
        'veterinario inválido gana sobre mascota ajena',
        (e) => ({ veterinarioId: e.usuarios.vetB1.id, mascotaId: e.mascotas.michi.id }),
        422,
        'VETERINARIO_INVALIDO',
      ],
      [
        'mascota ajena gana sobre fecha en el pasado',
        (e) => ({ mascotaId: e.mascotas.michi.id, fechaHora: enMin(-60) }),
        404,
        'MASCOTA_NO_ENCONTRADA',
      ],
    ])
  )('$nombre', async ({ cambios, status, code }) => {
    const res = await reservar(esc.usuarios.cliente1, cuerpo(cambios(esc)));
    esperarError(res, status, code);
    esperarSinEfectos();
  });

  it('la fecha inválida gana sobre el solape: pedir (con poca antelación) el hueco de una cita existente da 422, no 409', async () => {
    const pocaAntelacion = enMin(5); // dentro de 5 min: no se puede reservar y, además, choca con la existente
    existente({ fechaHora: pocaAntelacion });

    const res = await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: pocaAntelacion }));

    esperarError(res, 422, 'FECHA_INVALIDA');
    expect(db.$calls.transaction).toBe(0);
  });
});

describe('POST /api/citas - la duración queda congelada en fechaFin', () => {
  it('cambiar la duración del servicio después NO altera la cita ya creada (ni libera/ocupa huecos)', async () => {
    const creada = esperarExito(await reservar(esc.usuarios.cliente1, cuerpo()), 201); // 10:00-10:30 (30 min)
    expect(creada.fechaFin).toBe('2030-01-15T10:30:00.000Z');

    // El admin alarga la consulta a 90 min directamente en la BD
    const { count } = await db.servicio.updateMany({ where: { id: esc.servicios.consultaA.id }, data: { duracionMin: 90 } });
    expect(count).toBe(1);

    // la fila conserva su fechaFin original
    expect(fila(creada.id).fechaFin.toISOString()).toBe('2030-01-15T10:30:00.000Z');
    const leida = esperarExito(
      await api().get(`/api/citas/${creada.id}`).set('Authorization', bearer(esc.usuarios.cliente1))
    );
    expect(leida.fechaFin).toBe('2030-01-15T10:30:00.000Z');

    // y el hueco 10:30 sigue libre: si la duración se recalculara (10:00-11:30) esto daría 409
    const contigua = esperarExito(
      await reservar(esc.usuarios.cliente2, cuerpo({ mascotaId: esc.mascotas.michi.id, fechaHora: enDias(1, 10, 30) })),
      201
    );
    // las citas NUEVAS sí usan la duración vigente del servicio (90 min)
    expect(contigua.fechaFin).toBe('2030-01-15T12:00:00.000Z');
  });
});

describe('POST /api/citas - fallos de infraestructura', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('P2003 al insertar la cita (FK) -> 409 EN_USO y la transacción se revierte (sin fila)', async () => {
    db.$failNext('cita', 'create', errorPrisma('P2003', { constraint: 'citas_servicio_id_fkey' }));

    const res = await reservar(esc.usuarios.cliente1, cuerpo());

    esperarError(res, 409, 'EN_USO');
    expect(filas()).toHaveLength(0);
    expect(db.$calls.transaction).toBe(1);
  });

  it('fallo inesperado en la consulta de choque -> 500 ERROR_INTERNO sin detalles y sin fila', async () => {
    db.$failNext('cita', 'findFirst', new Error('conexión perdida'));

    const res = await reservar(esc.usuarios.cliente1, cuerpo());

    const error = esperarError(res, 500, 'ERROR_INTERNO');
    expect(error.details).toBeUndefined();
    expect(res.text).not.toContain('conexión perdida');
    expect(filas()).toHaveLength(0);
  });

  it('si falla el candado ($queryRaw) no se crea la cita del personal -> 500', async () => {
    jest.spyOn(db, '$queryRaw').mockRejectedValueOnce(new Error('lock timeout'));

    const res = await reservar(esc.usuarios.adminA, cuerpo());

    esperarError(res, 500, 'ERROR_INTERNO');
    expect(filas()).toHaveLength(0);
  });

  it('tras un fallo, la siguiente reserva funciona (el fallo no deja el candado ni la transacción colgados)', async () => {
    db.$failNext('cita', 'create', new Error('boom'));
    esperarError(await reservar(esc.usuarios.cliente1, cuerpo()), 500, 'ERROR_INTERNO');

    esperarExito(await reservar(esc.usuarios.cliente1, cuerpo()), 201);
    expect(filas()).toHaveLength(1);
  });
});

describe('cita.service.crear invocado directamente (la ruta ya filtra el rol: defensa en profundidad)', () => {
  it.each([
    { nombre: 'SUPER_ADMIN', usuario: (e) => ({ id: e.usuarios.superAdmin.id, rol: 'SUPER_ADMIN', clinicaId: null }) },
    { nombre: 'un rol desconocido', usuario: (e) => ({ id: e.usuarios.vetA1.id, rol: 'INVITADO', clinicaId: null }) },
  ])('$nombre -> AppError 403 ROL_NO_PERMITIDO y no toca la BD', async ({ usuario }) => {
    await expect(citaService.crear(usuario(esc), cuerpo())).rejects.toMatchObject({ status: 403, code: 'ROL_NO_PERMITIDO' });
    esperarSinEfectos();
  });
});

describe('POST /api/citas - el VETERINARIO programa citas para sus pacientes', () => {
  // Sin clinicaId ni veterinarioId: el veterinario agenda para sí mismo en su clínica.
  const propia = (over = {}) => cuerpo({ clinicaId: undefined, veterinarioId: undefined, ...over });

  it('sin veterinarioId ni clinicaId: 201 CONFIRMADA, origen CLINICA, asignada a sí mismo y con el candado de su id', async () => {
    const res = await reservar(esc.usuarios.vetA1, propia({ mascotaId: esc.mascotas.michi.id }));

    const data = esperarExito(res, 201);
    expect(data).toMatchObject({
      estado: 'CONFIRMADA',
      origen: 'CLINICA',
      veterinarioId: esc.usuarios.vetA1.id,
      clinicaId: esc.clinicas.A.id,
      mascotaId: esc.mascotas.michi.id,
    });
    expect(db.$calls.queryRaw).toHaveLength(1);
    expect(db.$calls.queryRaw[0].values).toContain(esc.usuarios.vetA1.id);
    expect(filas()).toHaveLength(1);
  });

  it('enviando su propio veterinarioId y su clínica: 201', async () => {
    const res = await reservar(esc.usuarios.vetA1, cuerpo({ veterinarioId: esc.usuarios.vetA1.id, clinicaId: esc.clinicas.A.id }));
    expect(esperarExito(res, 201).veterinarioId).toBe(esc.usuarios.vetA1.id);
  });

  it('el veterinario envía el veterinarioId de OTRO -> 403 NO_ES_VETERINARIO_ASIGNADO, sin efectos', async () => {
    const res = await reservar(esc.usuarios.vetA1, cuerpo({ veterinarioId: esc.usuarios.vetA2.id }));

    esperarError(res, 403, 'NO_ES_VETERINARIO_ASIGNADO');
    esperarSinEfectos();
  });

  it('el veterinario envía el clinicaId de otra clínica -> 403 TENANT_MISMATCH, sin efectos', async () => {
    const res = await reservar(esc.usuarios.vetA1, propia({ clinicaId: esc.clinicas.B.id }));

    esperarError(res, 403, 'TENANT_MISMATCH');
    esperarSinEfectos();
  });

  it('la cita VIRTUAL del veterinario le muestra el enlace en la respuesta', async () => {
    const data = esperarExito(await reservar(esc.usuarios.vetA1, propia({ modalidad: 'VIRTUAL' })), 201);
    expect(data.linkReunion).toMatch(LINK_VIRTUAL);
  });

  it('puede programar a la mascota de cualquier cliente, pero no a la de un usuario que no es CLIENTE (404)', async () => {
    esperarExito(await reservar(esc.usuarios.vetA1, propia({ mascotaId: esc.mascotas.michi.id })), 201);
    esperarError(await reservar(esc.usuarios.vetA1, propia({ mascotaId: esc.mascotas.mascotaDeAdmin.id })), 404, 'MASCOTA_NO_ENCONTRADA');
    expect(filas()).toHaveLength(1);
  });

  it('el hueco ya ocupado por una CONFIRMADA suya -> 409 HORARIO_NO_DISPONIBLE', async () => {
    existente();
    esperarError(await reservar(esc.usuarios.vetA1, propia({ mascotaId: esc.mascotas.michi.id })), 409, 'HORARIO_NO_DISPONIBLE');
  });

  it('un servicio de otra clínica -> 404 y un servicio inactivo -> 422', async () => {
    esperarError(await reservar(esc.usuarios.vetA1, propia({ servicioId: esc.servicios.peluqueriaB.id })), 404, 'SERVICIO_NO_ENCONTRADO');
    esperarError(await reservar(esc.usuarios.vetA1, propia({ servicioId: esc.servicios.vacunaAInactiva.id })), 422, 'SERVICIO_INACTIVO');
  });

  it('un veterinario desactivado (dato inconsistente: su token ya no valdría) no puede ser el asignado -> 401 desde authenticate', async () => {
    esperarError(await reservar(esc.usuarios.vetAInactivo, propia()), 401, 'USUARIO_INACTIVO');
  });
});

describe('POST /api/citas - solicitud duplicada de la misma mascota (409 SOLICITUD_DUPLICADA)', () => {
  // firulais ya tiene una cita vigente con vetA2 a las 10:00-10:30
  const previa = (over = {}) => existente({ veterinarioId: esc.usuarios.vetA2.id, mascotaId: esc.mascotas.firulais.id, ...over });

  it.each([
    { estado: 'PENDIENTE' },
    { estado: 'CONFIRMADA' },
    { estado: 'EN_CURSO' },
  ])('la misma mascota con una cita $estado solapada (aunque sea con OTRO veterinario) -> 409', async ({ estado }) => {
    previa({ estado });

    const res = await reservar(esc.usuarios.cliente1, cuerpo()); // vetA1, 10:00 con firulais

    esperarError(res, 409, 'SOLICITUD_DUPLICADA');
    expect(filas()).toHaveLength(1);
  });

  it('también la rechaza si la crea el personal para esa mascota', async () => {
    previa();
    esperarError(await reservar(esc.usuarios.adminA, cuerpo()), 409, 'SOLICITUD_DUPLICADA');
    esperarError(await reservar(esc.usuarios.vetA1, cuerpo({ clinicaId: undefined, veterinarioId: undefined })), 409, 'SOLICITUD_DUPLICADA');
    expect(filas()).toHaveLength(1);
  });

  it('un solape PARCIAL de la misma mascota también cuenta (10:15-10:45 contra 10:00-10:30)', async () => {
    previa();
    esperarError(await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: enDias(1, 10, 15) })), 409, 'SOLICITUD_DUPLICADA');
  });

  it('una cita contigua (10:30-11:00) de la misma mascota no es duplicada -> 201', async () => {
    previa();
    esperarExito(await reservar(esc.usuarios.cliente1, cuerpo({ fechaHora: enDias(1, 10, 30) })), 201);
    expect(filas()).toHaveLength(2);
  });

  it.each([{ estado: 'CANCELADA' }, { estado: 'COMPLETADA' }, { estado: 'NO_ASISTIO' }, { estado: 'RECHAZADA' }])(
    'una cita $estado de la misma mascota (ya no vigente) no cuenta como duplicada -> 201',
    async ({ estado }) => {
      previa({ estado });
      esperarExito(await reservar(esc.usuarios.cliente1, cuerpo()), 201);
      expect(filas()).toHaveLength(2);
    }
  );

  it('la comprobación es por clínica: la misma mascota con una cita en OTRA clínica a esa hora no bloquea -> 201', async () => {
    crearCita(db, {
      clinicaId: esc.clinicas.B.id,
      servicioId: esc.servicios.peluqueriaB.id,
      veterinarioId: esc.usuarios.vetB1.id,
      mascotaId: esc.mascotas.firulais.id,
      fechaHora: enDias(1, 10, 0),
      estado: 'CONFIRMADA',
    });

    esperarExito(await reservar(esc.usuarios.cliente1, cuerpo()), 201);
  });

  it('otra mascota del mismo cliente a la misma hora no es duplicada', async () => {
    previa();
    const otra = crearMascota(db, esc.usuarios.cliente1.id, { nombre: 'Rex' });
    esperarExito(await reservar(esc.usuarios.cliente1, cuerpo({ mascotaId: otra.id })), 201);
  });

  it('HORARIO_NO_DISPONIBLE gana sobre SOLICITUD_DUPLICADA cuando ocurren las dos', async () => {
    existente({ mascotaId: esc.mascotas.firulais.id }); // misma mascota, mismo vet y misma hora, CONFIRMADA
    esperarError(await reservar(esc.usuarios.cliente1, cuerpo()), 409, 'HORARIO_NO_DISPONIBLE');
  });

  it('un cliente no puede detectar citas de una mascota ajena: usar una mascota de otro dueño da 404 antes que 409', async () => {
    previa();
    esperarError(await reservar(esc.usuarios.cliente2, cuerpo()), 404, 'MASCOTA_NO_ENCONTRADA');
  });
});
