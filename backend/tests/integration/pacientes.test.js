jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// GET /api/pacientes y GET /api/pacientes/buscar (solo ADMIN_CLINICA y VETERINARIO).
// Paciente = cliente con al menos una cita en la clínica del usuario (de TODA la clínica). El personal solo ve
// lo mínimo: nombre, mascotas (id, nombre, especie) y, en el listado, el email ENMASCARADO.

const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario, EMAILS } = require('../helpers/escenario');
const { crearCita, crearMascota, crearUsuario } = require('../helpers/factories');
const { congelarReloj, restaurarReloj, enDias } = require('../helpers/reloj');
const { crearEspecificacion } = require('../../src/docs/openapi');
const { crearValidador } = require('../helpers/contrato');

const { validarRespuesta } = crearValidador(crearEspecificacion());

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

const listar = (usuario, consulta = '') => api().get(`/api/pacientes${consulta}`).set('Authorization', bearer(usuario));
const buscar = (usuario, email) =>
  api().get('/api/pacientes/buscar').query(email === undefined ? {} : { email }).set('Authorization', bearer(usuario));

// Una cita del cliente (con su mascota) en la clínica A (por defecto vetA1).
const citaDe = (mascota, over = {}) =>
  crearCita(db, {
    clinicaId: esc.clinicas.A.id,
    servicioId: esc.servicios.consultaA.id,
    veterinarioId: esc.usuarios.vetA1.id,
    mascotaId: mascota.id,
    fechaHora: enDias(1, 10, 0),
    ...over,
  });

// =================================================================================================
// GET /api/pacientes
// =================================================================================================

describe('GET /api/pacientes', () => {
  it('sin citas en la clínica: lista vacía (los clientes sin citas NO son pacientes del listado)', async () => {
    const res = await listar(esc.usuarios.adminA);

    expect(esperarExito(res)).toEqual([]);
    expect(res.body.meta).toEqual({ total: 0, limite: 100 });
  });

  it('devuelve los clientes con al menos una cita en la clínica, con sus mascotas y el email enmascarado', async () => {
    citaDe(esc.mascotas.firulais);
    crearMascota(db, esc.usuarios.cliente1.id, { nombre: 'Ana', especie: 'Gato' });

    const res = await listar(esc.usuarios.adminA);

    validarRespuesta('GET', '/pacientes', res);
    expect(esperarExito(res)).toEqual([
      {
        id: esc.usuarios.cliente1.id,
        nombre: 'Cliente Uno',
        emailEnmascarado: 'c***@vet.test',
        // todas las mascotas del cliente (no solo la de la cita), por nombre
        mascotas: [
          { id: expect.any(String), nombre: 'Ana', especie: 'Gato' },
          { id: esc.mascotas.firulais.id, nombre: 'Firulais', especie: 'Perro' },
        ],
      },
    ]);
    expect(res.body.meta).toEqual({ total: 1, limite: 100 });
  });

  it('un cliente con varias citas (o varias mascotas con citas) aparece UNA sola vez', async () => {
    const otra = crearMascota(db, esc.usuarios.cliente1.id, { nombre: 'Rex' });
    citaDe(esc.mascotas.firulais);
    citaDe(esc.mascotas.firulais, { fechaHora: enDias(2, 10, 0) });
    citaDe(otra, { fechaHora: enDias(3, 10, 0) });

    const data = esperarExito(await listar(esc.usuarios.adminA));

    expect(data).toHaveLength(1);
    expect(data[0].mascotas.map((m) => m.nombre)).toEqual(['Firulais', 'Rex']);
  });

  it('PRIVACIDAD: ni el correo completo, ni el teléfono, ni la contraseña, ni datos de la mascota más allá de nombre y especie', async () => {
    await db.usuario.updateMany({ where: { id: esc.usuarios.cliente1.id }, data: { telefono: '+51 999 111 222' } });
    citaDe(esc.mascotas.firulais);

    const res = await listar(esc.usuarios.vetA1);

    const [paciente] = esperarExito(res);
    expect(Object.keys(paciente).sort()).toEqual(['emailEnmascarado', 'id', 'mascotas', 'nombre']);
    expect(Object.keys(paciente.mascotas[0]).sort()).toEqual(['especie', 'id', 'nombre']);
    expect(res.text).not.toContain(EMAILS.cliente1);
    expect(res.text).not.toContain('999 111 222');
    expect(res.text).not.toContain('"password"');
    expect(res.text).not.toContain('Mestizo'); // raza
    expect(res.text).not.toMatch(/\$2[aby]\$/);
  });

  it('el emailEnmascarado conserva solo la primera letra y el dominio', async () => {
    const cliente = crearUsuario(db, 'CLIENTE', { nombre: 'Ana López', email: 'ana.lopez@correo.pe' });
    const mascota = crearMascota(db, cliente.id, { nombre: 'Toby' });
    citaDe(mascota);

    const [paciente] = esperarExito(await listar(esc.usuarios.adminA, '?q=ana'));

    expect(paciente.emailEnmascarado).toBe('a***@correo.pe');
    expect(paciente.emailEnmascarado).not.toContain('lopez');
  });

  it('el VETERINARIO ve a los pacientes de TODA la clínica, no solo a los suyos (decisión del usuario)', async () => {
    citaDe(esc.mascotas.firulais, { veterinarioId: esc.usuarios.vetA2.id });

    expect(esperarExito(await listar(esc.usuarios.vetA1)).map((p) => p.id)).toEqual([esc.usuarios.cliente1.id]);
    expect(esperarExito(await listar(esc.usuarios.vetA2)).map((p) => p.id)).toEqual([esc.usuarios.cliente1.id]);
  });

  it('cuenta cualquier estado de cita (también canceladas, rechazadas o completadas): ya fue paciente', async () => {
    citaDe(esc.mascotas.firulais, { estado: 'CANCELADA' });
    citaDe(esc.mascotas.michi, { estado: 'RECHAZADA', fechaHora: enDias(2, 10, 0) });

    expect(esperarExito(await listar(esc.usuarios.adminA)).map((p) => p.nombre)).toEqual(['Cliente Dos', 'Cliente Uno']);
  });

  it('AISLAMIENTO: los clientes de otra clínica no aparecen, y un cliente con citas en A y en B aparece en ambas', async () => {
    citaDe(esc.mascotas.firulais);
    crearCita(db, {
      clinicaId: esc.clinicas.B.id,
      servicioId: esc.servicios.peluqueriaB.id,
      veterinarioId: esc.usuarios.vetB1.id,
      mascotaId: esc.mascotas.michi.id,
      fechaHora: enDias(1, 10, 0),
    });

    expect(esperarExito(await listar(esc.usuarios.adminA)).map((p) => p.id)).toEqual([esc.usuarios.cliente1.id]);
    expect(esperarExito(await listar(esc.usuarios.adminB)).map((p) => p.id)).toEqual([esc.usuarios.cliente2.id]);

    citaDe(esc.mascotas.michi, { fechaHora: enDias(3, 10, 0) });
    expect(esperarExito(await listar(esc.usuarios.adminA)).map((p) => p.id).sort()).toEqual(
      [esc.usuarios.cliente1.id, esc.usuarios.cliente2.id].sort()
    );
  });

  it('va ordenado por nombre', async () => {
    const zeta = crearUsuario(db, 'CLIENTE', { nombre: 'Zacarías' });
    const alfa = crearUsuario(db, 'CLIENTE', { nombre: 'Álvaro' });
    citaDe(crearMascota(db, zeta.id));
    citaDe(crearMascota(db, alfa.id), { fechaHora: enDias(2, 10, 0) });
    citaDe(esc.mascotas.firulais, { fechaHora: enDias(3, 10, 0) });

    expect(esperarExito(await listar(esc.usuarios.adminA)).map((p) => p.nombre)).toEqual(['Álvaro', 'Cliente Uno', 'Zacarías']);
  });

  it('un cliente sin mascotas con cita no existe; un paciente cuyo único dato es la cita sale con mascotas', async () => {
    citaDe(esc.mascotas.firulais);
    const [paciente] = esperarExito(await listar(esc.usuarios.adminA));
    expect(paciente.mascotas).toHaveLength(1);
  });

  it('un dueño que NO es CLIENTE (mascota de un admin con cita) no aparece como paciente', async () => {
    citaDe(esc.mascotas.mascotaDeAdmin);
    expect(esperarExito(await listar(esc.usuarios.adminA))).toEqual([]);
  });
});

describe('GET /api/pacientes?q= (filtro por nombre)', () => {
  beforeEach(() => {
    const maria = crearUsuario(db, 'CLIENTE', { nombre: 'María Quispe' });
    const jose = crearUsuario(db, 'CLIENTE', { nombre: 'José Mamani' });
    citaDe(crearMascota(db, maria.id, { nombre: 'Luna' }));
    citaDe(crearMascota(db, jose.id, { nombre: 'Max' }), { fechaHora: enDias(2, 10, 0) });
  });

  it.each([
    { q: 'maria', esperado: ['María Quispe'] }, // sin tildes
    { q: 'MARÍA', esperado: ['María Quispe'] }, // sin distinguir mayúsculas
    { q: 'mani', esperado: ['José Mamani'] }, // parte del nombre
    { q: 'jose%20m', esperado: ['José Mamani'] }, // con espacio
    { q: 'quispe', esperado: ['María Quispe'] },
    { q: 'zzz', esperado: [] },
    { q: '', esperado: ['José Mamani', 'María Quispe'] }, // vacío = todos
    { q: '%20%20%20', esperado: ['José Mamani', 'María Quispe'] }, // solo espacios = todos
  ])('q=$q -> $esperado', async ({ q, esperado }) => {
    const data = esperarExito(await listar(esc.usuarios.adminA, `?q=${q}`));
    expect(data.map((p) => p.nombre)).toEqual(esperado);
  });

  it('el filtro no busca en el correo ni en las mascotas', async () => {
    expect(esperarExito(await listar(esc.usuarios.adminA, '?q=luna'))).toEqual([]);
    expect(esperarExito(await listar(esc.usuarios.adminA, '?q=vet.test'))).toEqual([]);
  });

  it('q de 80 caracteres es válido y de 81 da 400', async () => {
    esperarExito(await listar(esc.usuarios.adminA, `?q=${'a'.repeat(80)}`));
    const error = esperarError(await listar(esc.usuarios.adminA, `?q=${'a'.repeat(81)}`), 400, 'VALIDATION_ERROR');
    expect(error.details.map((d) => d.campo)).toEqual(['q']);
  });

  it('un parámetro desconocido -> 400 (el esquema es strict)', async () => {
    const error = esperarError(await listar(esc.usuarios.adminA, '?clinicaId=00000000-0000-4000-8000-000000000001'), 400, 'VALIDATION_ERROR');
    expect(error.details.map((d) => d.campo)).toContain('clinicaId');
  });
});

describe('GET /api/pacientes - máximo 100', () => {
  it('con 105 pacientes devuelve 100 (por nombre) y meta.total = 100 con limite 100', async () => {
    for (let i = 0; i < 105; i += 1) {
      const cliente = crearUsuario(db, 'CLIENTE', { nombre: `Cliente ${String(i).padStart(3, '0')}` });
      citaDe(crearMascota(db, cliente.id), { fechaHora: enDias(1, 10, 0) });
    }

    const res = await listar(esc.usuarios.adminA);

    const data = esperarExito(res);
    expect(data).toHaveLength(100);
    expect(data[0].nombre).toBe('Cliente 000');
    expect(data[99].nombre).toBe('Cliente 099');
    expect(res.body.meta).toEqual({ total: 100, limite: 100 });
  });
});

describe('GET /api/pacientes - roles y errores', () => {
  it.each([
    { nombre: 'CLIENTE', clave: 'cliente1' },
    { nombre: 'SUPER_ADMIN', clave: 'superAdmin' },
  ])('$nombre -> 403 ROL_NO_PERMITIDO en el listado y en la búsqueda', async ({ clave }) => {
    citaDe(esc.mascotas.firulais);
    esperarError(await listar(esc.usuarios[clave]), 403, 'ROL_NO_PERMITIDO');
    esperarError(await buscar(esc.usuarios[clave], EMAILS.cliente1), 403, 'ROL_NO_PERMITIDO');
  });

  it('sin token -> 401 TOKEN_INVALIDO', async () => {
    esperarError(await api().get('/api/pacientes'), 401, 'TOKEN_INVALIDO');
    esperarError(await api().get('/api/pacientes/buscar').query({ email: EMAILS.cliente1 }), 401, 'TOKEN_INVALIDO');
  });

  it('personal de una clínica suspendida -> 403 CLINICA_SUSPENDIDA', async () => {
    esperarError(await listar(esc.usuarios.adminS), 403, 'CLINICA_SUSPENDIDA');
  });

  it('personal sin clínica en la BD (dato inconsistente) -> 403 SIN_CLINICA', async () => {
    const huerfano = crearUsuario(db, 'VETERINARIO', { clinicaId: null });
    esperarError(await listar(huerfano), 403, 'SIN_CLINICA');
    esperarError(await buscar(huerfano, EMAILS.cliente1), 403, 'SIN_CLINICA');
  });

  it('un error inesperado de la BD -> 500 ERROR_INTERNO sin detalles', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    db.$failNext('cita', 'findMany', new Error('conexión perdida'));

    const res = await listar(esc.usuarios.adminA);

    const error = esperarError(res, 500, 'ERROR_INTERNO');
    expect(error.details).toBeUndefined();
    expect(res.text).not.toContain('conexión perdida');
  });
});

// =================================================================================================
// GET /api/pacientes/buscar
// =================================================================================================

describe('GET /api/pacientes/buscar', () => {
  it('correo exacto: devuelve id, nombre y mascotas (SIN teléfono ni correo) y cumple el contrato OpenAPI', async () => {
    await db.usuario.updateMany({ where: { id: esc.usuarios.cliente1.id }, data: { telefono: '+51 999 111 222' } });
    crearMascota(db, esc.usuarios.cliente1.id, { nombre: 'Ana', especie: 'Gato' });

    const res = await buscar(esc.usuarios.adminA, EMAILS.cliente1);

    validarRespuesta('GET', '/pacientes/buscar', res);
    const data = esperarExito(res);
    expect(data).toEqual({
      id: esc.usuarios.cliente1.id,
      nombre: 'Cliente Uno',
      mascotas: [
        { id: expect.any(String), nombre: 'Ana', especie: 'Gato' },
        { id: esc.mascotas.firulais.id, nombre: 'Firulais', especie: 'Perro' },
      ],
    });
    expect(res.text).not.toContain(EMAILS.cliente1);
    expect(res.text).not.toContain('999 111 222');
    expect(res.text).not.toContain('"email"');
    expect(res.text).not.toContain('"telefono"');
  });

  it('encuentra a un cliente que AÚN NO tiene citas en la clínica (para programarle la primera)', async () => {
    expect(db.$tabla('cita')).toHaveLength(0);

    const data = esperarExito(await buscar(esc.usuarios.vetA1, EMAILS.cliente2));

    expect(data.id).toBe(esc.usuarios.cliente2.id);
  });

  it('funciona igual desde cualquier clínica (el cliente es global)', async () => {
    esperarExito(await buscar(esc.usuarios.adminB, EMAILS.cliente1));
  });

  it('el correo se recorta y pasa a minúsculas antes de buscar', async () => {
    const data = esperarExito(await buscar(esc.usuarios.adminA, '  Cliente1@VET.test  '));
    expect(data.id).toBe(esc.usuarios.cliente1.id);
  });

  it('cliente sin mascotas: mascotas []', async () => {
    const nuevo = crearUsuario(db, 'CLIENTE', { nombre: 'Sin Mascotas', email: 'sin@vet.test' });
    expect(esperarExito(await buscar(esc.usuarios.adminA, 'sin@vet.test'))).toEqual({ id: nuevo.id, nombre: 'Sin Mascotas', mascotas: [] });
  });

  it('el correo debe ser EXACTO: una parte del correo no encuentra nada (404 PACIENTE_NO_ENCONTRADO)', async () => {
    esperarError(await buscar(esc.usuarios.adminA, 'cliente1@vet.te'), 404, 'PACIENTE_NO_ENCONTRADO');
    esperarError(await buscar(esc.usuarios.adminA, 'cliente@vet.test'), 404, 'PACIENTE_NO_ENCONTRADO');
  });

  it('un correo inexistente -> 404 PACIENTE_NO_ENCONTRADO', async () => {
    esperarError(await buscar(esc.usuarios.adminA, 'nadie@vet.test'), 404, 'PACIENTE_NO_ENCONTRADO');
  });

  it.each([
    { nombre: 'el ADMIN_CLINICA', clave: 'adminB' },
    { nombre: 'un VETERINARIO', clave: 'vetB1' },
    { nombre: 'el SUPER_ADMIN', clave: 'superAdmin' },
  ])('el correo de $nombre (no es un cliente) no se puede buscar: 404 o 403, nunca sus datos', async ({ clave }) => {
    const res = await buscar(esc.usuarios.adminA, EMAILS[clave]);
    expect([403, 404]).toContain(res.status);
    expect(res.text).not.toContain(esc.usuarios[clave].id);
  });

  it('un cliente desactivado no aparece (no se le puede agendar): 404', async () => {
    esperarError(await buscar(esc.usuarios.adminA, EMAILS.clienteInactivo), 404, 'PACIENTE_NO_ENCONTRADO');
  });

  it.each([
    { nombre: 'sin email', email: undefined },
    { nombre: 'email vacío', email: '' },
    { nombre: 'email mal formado', email: 'no-es-un-correo' },
    { nombre: 'email de más de 254 caracteres', email: `${'a'.repeat(250)}@vet.test` },
  ])('$nombre -> 400 VALIDATION_ERROR en email', async ({ email }) => {
    const error = esperarError(await buscar(esc.usuarios.adminA, email), 400, 'VALIDATION_ERROR');
    expect(error.details.map((d) => d.campo)).toEqual(['email']);
  });

  it('un parámetro desconocido -> 400 (strict)', async () => {
    const res = await api()
      .get('/api/pacientes/buscar')
      .query({ email: EMAILS.cliente1, q: 'x' })
      .set('Authorization', bearer(esc.usuarios.adminA));
    expect(esperarError(res, 400, 'VALIDATION_ERROR').details.map((d) => d.campo)).toContain('q');
  });

  it('hace solo dos consultas (cliente y mascotas) y no toca citas', async () => {
    const citas = jest.spyOn(db.cita, 'findMany');
    await buscar(esc.usuarios.adminA, EMAILS.cliente1);
    expect(citas).not.toHaveBeenCalled();
  });
});
