jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Reseñas y popularidad de punta a punta: el CLIENTE califica SU cita COMPLETADA (una por cita); el público lee el resumen,
// las reseñas de una clínica activa y el ranking de popularidad.

const db = require('../../src/config/prisma');
const { errorPrisma } = require('../helpers/fakePrisma');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearCita, crearResena, crearMascota, crearUsuario } = require('../helpers/factories');
const { nombreCorto, resumir } = require('../../src/modules/resenas/resena.rules');

let esc;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
});

const IDX = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b';
const como = (usuario) => ({ Authorization: bearer(usuario) });
const crear = (usuario, body) => api().post('/api/resenas').set(como(usuario)).send(body);
const mias = (usuario) => api().get('/api/resenas/mias').set(como(usuario));
const actualizar = (usuario, id, body) => api().patch(`/api/resenas/${id}`).set(como(usuario)).send(body);
const borrar = (usuario, id) => api().delete(`/api/resenas/${id}`).set(como(usuario));
const publicas = (clinicaId, query = '') => api().get(`/api/public/clinicas/${clinicaId}/resenas${query}`);
const populares = (query = '') => api().get(`/api/public/clinicas/populares${query}`);

/** Cita de Firulais (cliente1) en la clínica A con el estado indicado. */
const cita = (estado = 'COMPLETADA', over = {}) =>
  crearCita(db, {
    clinicaId: esc.clinicas.A.id,
    servicioId: esc.servicios.consultaA.id,
    veterinarioId: esc.usuarios.vetA1.id,
    mascotaId: esc.mascotas.firulais.id,
    fechaHora: new Date(Date.now() + 86400000),
    estado,
    ...over,
  });
const resenaDe = (c, over = {}) => crearResena(db, { clinicaId: c.clinicaId, clienteId: esc.usuarios.cliente1.id, citaId: c.id, ...over });

describe('reglas puras', () => {
  it('nombreCorto abrevia el apellido y tolera nombres incompletos', () => {
    expect(nombreCorto('María Quispe Huamán')).toBe('María Q.');
    expect(nombreCorto('  diego   pérez ')).toBe('diego P.');
    expect(nombreCorto('Cher')).toBe('Cher');
    expect(nombreCorto('   ')).toBe('Cliente');
    expect(nombreCorto(undefined)).toBe('Cliente');
  });

  it('resumir calcula promedio (un decimal), total y distribución', () => {
    expect(resumir([])).toEqual({ promedio: 0, total: 0, distribucion: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
    expect(resumir([5, 4, 4])).toEqual({ promedio: 4.3, total: 3, distribucion: { 1: 0, 2: 0, 3: 0, 4: 2, 5: 1 } });
  });
});

describe('POST /api/resenas', () => {
  it('el cliente califica su cita completada: la clínica sale de la cita y el comentario se recorta', async () => {
    const c = cita();
    const data = esperarExito(await crear(esc.usuarios.cliente1, { citaId: c.id, calificacion: 5, comentario: '  Excelente  ' }), 201);
    expect(data).toMatchObject({ citaId: c.id, calificacion: 5, comentario: 'Excelente', clinica: { id: esc.clinicas.A.id, slug: 'clinica-norte' } });
    expect(db.$tabla('resena')[0]).toMatchObject({ clienteId: esc.usuarios.cliente1.id, clinicaId: esc.clinicas.A.id });
  });

  it('el comentario es opcional ("" o null equivalen a ninguno)', async () => {
    const a = cita();
    const b = cita();
    expect(esperarExito(await crear(esc.usuarios.cliente1, { citaId: a.id, calificacion: 3 }), 201).comentario).toBeNull();
    expect(esperarExito(await crear(esc.usuarios.cliente1, { citaId: b.id, calificacion: 4, comentario: '' }), 201).comentario).toBeNull();
  });

  it('una cita ajena o inexistente responde 404 CITA_NO_ENCONTRADA', async () => {
    const ajena = crearCita(db, {
      clinicaId: esc.clinicas.A.id,
      servicioId: esc.servicios.consultaA.id,
      veterinarioId: esc.usuarios.vetA1.id,
      mascotaId: esc.mascotas.michi.id, // de cliente2
      fechaHora: new Date(Date.now() + 86400000),
      estado: 'COMPLETADA',
    });
    esperarError(await crear(esc.usuarios.cliente1, { citaId: ajena.id, calificacion: 5 }), 404, 'CITA_NO_ENCONTRADA');
    esperarError(await crear(esc.usuarios.cliente1, { citaId: IDX, calificacion: 5 }), 404, 'CITA_NO_ENCONTRADA');
  });

  it('una cita que no está COMPLETADA responde 422 CITA_NO_COMPLETADA', async () => {
    for (const estado of ['PENDIENTE', 'CONFIRMADA', 'CANCELADA', 'NO_ASISTIO']) {
      esperarError(await crear(esc.usuarios.cliente1, { citaId: cita(estado).id, calificacion: 5 }), 422, 'CITA_NO_COMPLETADA');
    }
    expect(db.$tabla('resena')).toHaveLength(0);
  });

  it('solo hay una reseña por cita: la segunda responde 409 RESENA_DUPLICADA', async () => {
    const c = cita();
    esperarExito(await crear(esc.usuarios.cliente1, { citaId: c.id, calificacion: 5 }), 201);
    esperarError(await crear(esc.usuarios.cliente1, { citaId: c.id, calificacion: 1 }), 409, 'RESENA_DUPLICADA');
    expect(db.$tabla('resena')).toHaveLength(1);
  });

  it('dos envíos simultáneos: si la clave única de la cita salta (P2002) también responde 409', async () => {
    const c = cita();
    db.$failNext('resena', 'create', errorPrisma('P2002', { target: ['cita_id'] }));
    esperarError(await crear(esc.usuarios.cliente1, { citaId: c.id, calificacion: 5 }), 409, 'RESENA_DUPLICADA');
  });

  it('un error inesperado al crear se propaga (500)', async () => {
    const c = cita();
    db.$failNext('resena', 'create', new Error('boom'));
    esperarError(await crear(esc.usuarios.cliente1, { citaId: c.id, calificacion: 5 }), 500, 'ERROR_INTERNO');
  });

  it('rechaza calificaciones fuera de 1 a 5, HTML, comentarios largos, ids inválidos y campos desconocidos (400)', async () => {
    const c = cita();
    const casos = [
      [{ calificacion: 0 }, 'calificacion'],
      [{ calificacion: 6 }, 'calificacion'],
      [{ calificacion: 4.5 }, 'calificacion'],
      [{ calificacion: '5' }, 'calificacion'],
      [{ calificacion: 5, comentario: '<b>x</b>' }, 'comentario'],
      [{ calificacion: 5, comentario: 'x'.repeat(501) }, 'comentario'],
      [{ calificacion: 5, citaId: 'no-es-uuid' }, 'citaId'],
      [{ calificacion: 5, clinicaId: esc.clinicas.B.id }, null],
      [{ calificacion: 5, clienteId: esc.usuarios.cliente2.id }, null],
    ];
    for (const [extra, campo] of casos) {
      const error = esperarError(await crear(esc.usuarios.cliente1, { citaId: c.id, ...extra }), 400, 'VALIDATION_ERROR');
      if (campo) expect(error.details.map((d) => d.campo)).toContain(campo);
    }
    expect(db.$tabla('resena')).toHaveLength(0);
  });

  it('401 sin token y 403 para personal y superadministrador', async () => {
    const c = cita();
    esperarError(await api().post('/api/resenas').send({ citaId: c.id, calificacion: 5 }), 401, 'TOKEN_INVALIDO');
    for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1, esc.usuarios.superAdmin]) {
      esperarError(await crear(quien, { citaId: c.id, calificacion: 5 }), 403, 'ROL_NO_PERMITIDO');
    }
  });
});

describe('GET /api/resenas/mias', () => {
  it('lista solo las del cliente, con su clínica, las más recientes primero', async () => {
    const a = resenaDe(cita(), { calificacion: 4, createdAt: new Date('2030-01-01T10:00:00Z') });
    const b = resenaDe(cita(), { calificacion: 5, createdAt: new Date('2030-01-02T10:00:00Z') });
    const deOtro = crearCita(db, {
      clinicaId: esc.clinicas.A.id,
      servicioId: esc.servicios.consultaA.id,
      veterinarioId: esc.usuarios.vetA1.id,
      mascotaId: esc.mascotas.michi.id,
      fechaHora: new Date(Date.now() + 86400000),
      estado: 'COMPLETADA',
    });
    crearResena(db, { clinicaId: esc.clinicas.A.id, clienteId: esc.usuarios.cliente2.id, citaId: deOtro.id });
    const data = esperarExito(await mias(esc.usuarios.cliente1));
    expect(data.map((r) => r.id)).toEqual([b.id, a.id]);
    expect(data[0].clinica.nombre).toBe('Clínica Norte');
  });

  it('401 sin token y 403 para otros roles', async () => {
    esperarError(await api().get('/api/resenas/mias'), 401, 'TOKEN_INVALIDO');
    esperarError(await mias(esc.usuarios.adminA), 403, 'ROL_NO_PERMITIDO');
  });
});

describe('PATCH /api/resenas/:id y DELETE /api/resenas/:id', () => {
  it('el autor cambia la calificación y el comentario (null lo quita)', async () => {
    const r = resenaDe(cita(), { calificacion: 5, comentario: 'Bien' });
    expect(esperarExito(await actualizar(esc.usuarios.cliente1, r.id, { calificacion: 3 }))).toMatchObject({ calificacion: 3, comentario: 'Bien' });
    expect(esperarExito(await actualizar(esc.usuarios.cliente1, r.id, { comentario: null })).comentario).toBeNull();
    expect(esperarExito(await actualizar(esc.usuarios.cliente1, r.id, { comentario: 'Mejoró', calificacion: 4 }))).toMatchObject({ comentario: 'Mejoró', calificacion: 4 });
  });

  it('PATCH sin campos o con campos desconocidos responde 400', async () => {
    const r = resenaDe(cita());
    esperarError(await actualizar(esc.usuarios.cliente1, r.id, {}), 400, 'VALIDATION_ERROR');
    esperarError(await actualizar(esc.usuarios.cliente1, r.id, { citaId: IDX }), 400, 'VALIDATION_ERROR');
    esperarError(await actualizar(esc.usuarios.cliente1, r.id, { calificacion: 9 }), 400, 'VALIDATION_ERROR');
  });

  it('la reseña de otro cliente (o inexistente) responde 404 RESENA_NO_ENCONTRADA y no se toca', async () => {
    const r = resenaDe(cita(), { comentario: 'Mía' });
    esperarError(await actualizar(esc.usuarios.cliente2, r.id, { calificacion: 1 }), 404, 'RESENA_NO_ENCONTRADA');
    esperarError(await borrar(esc.usuarios.cliente2, r.id), 404, 'RESENA_NO_ENCONTRADA');
    esperarError(await actualizar(esc.usuarios.cliente1, IDX, { calificacion: 1 }), 404, 'RESENA_NO_ENCONTRADA');
    expect(db.$tabla('resena')[0]).toMatchObject({ calificacion: 5, comentario: 'Mía' });
  });

  it('DELETE borra la propia (204) y la cita puede volver a calificarse', async () => {
    const c = cita();
    const r = resenaDe(c);
    esperarExito(await borrar(esc.usuarios.cliente1, r.id), 204);
    expect(db.$tabla('resena')).toHaveLength(0);
    esperarExito(await crear(esc.usuarios.cliente1, { citaId: c.id, calificacion: 2 }), 201);
  });

  it('401 sin token, 403 para otros roles y 400 con un id inválido', async () => {
    const r = resenaDe(cita());
    esperarError(await api().patch(`/api/resenas/${r.id}`).send({ calificacion: 1 }), 401, 'TOKEN_INVALIDO');
    esperarError(await actualizar(esc.usuarios.adminA, r.id, { calificacion: 1 }), 403, 'ROL_NO_PERMITIDO');
    esperarError(await borrar(esc.usuarios.vetA1, r.id), 403, 'ROL_NO_PERMITIDO');
    esperarError(await borrar(esc.usuarios.cliente1, 'x'), 400, 'VALIDATION_ERROR');
  });
});

describe('GET /api/public/clinicas/:clinicaId/resenas', () => {
  it('devuelve el resumen de todas y la página pedida, con el autor abreviado y sin ids del cliente', async () => {
    resenaDe(cita(), { calificacion: 5, comentario: 'Genial', createdAt: new Date('2030-01-02T10:00:00Z') });
    resenaDe(cita(), { calificacion: 4, createdAt: new Date('2030-01-01T10:00:00Z') });
    const res = await publicas(esc.clinicas.A.id);
    const data = esperarExito(res);
    expect(data.resumen).toEqual({ promedio: 4.5, total: 2, distribucion: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 } });
    expect(data.resenas.map((r) => r.calificacion)).toEqual([5, 4]);
    expect(data.resenas[0]).toMatchObject({ autor: 'Cliente U.', comentario: 'Genial' });
    expect(Object.keys(data.resenas[0]).sort()).toEqual(['autor', 'calificacion', 'comentario', 'createdAt', 'id', 'updatedAt']);
    expect(res.body.meta).toEqual({ total: 2, pagina: 1, limite: 12, paginas: 1 });
  });

  it('pagina, y el resumen sigue contando todas', async () => {
    for (let i = 0; i < 3; i += 1) resenaDe(cita(), { calificacion: 5, createdAt: new Date(Date.UTC(2030, 0, 1 + i)) });
    const res = await publicas(esc.clinicas.A.id, '?limite=2&pagina=2');
    const data = esperarExito(res);
    expect(data.resenas).toHaveLength(1);
    expect(data.resumen.total).toBe(3);
    expect(res.body.meta).toEqual({ total: 3, pagina: 2, limite: 2, paginas: 2 });
  });

  it('una clínica sin reseñas devuelve resumen en cero y lista vacía', async () => {
    const data = esperarExito(await publicas(esc.clinicas.B.id));
    expect(data.resumen).toMatchObject({ promedio: 0, total: 0 });
    expect(data.resenas).toEqual([]);
  });

  it('404 si la clínica no existe o está suspendida; 400 con parámetros inválidos', async () => {
    esperarError(await publicas(esc.clinicas.S.id), 404, 'CLINICA_NO_ENCONTRADA');
    esperarError(await publicas(IDX), 404, 'CLINICA_NO_ENCONTRADA');
    esperarError(await publicas('x'), 400, 'VALIDATION_ERROR');
    esperarError(await publicas(esc.clinicas.A.id, '?limite=99'), 400, 'VALIDATION_ERROR');
  });
});

describe('GET /api/public/clinicas/populares', () => {
  /** Reseñas (clinica, calificación) hechas por clientes nuevos sobre citas completadas de esa clínica. */
  function reseñar(clinica, calificaciones) {
    const dueño = crearUsuario(db, 'CLIENTE', {});
    const mascota = crearMascota(db, dueño.id, { nombre: 'Rex', especie: 'Perro' });
    for (const calificacion of calificaciones) {
      const c = crearCita(db, {
        clinicaId: clinica.id,
        servicioId: esc.servicios.consultaA.id,
        veterinarioId: esc.usuarios.vetA1.id,
        mascotaId: mascota.id,
        fechaHora: new Date(Date.now() + 86400000),
        estado: 'COMPLETADA',
      });
      crearResena(db, { clinicaId: clinica.id, clienteId: dueño.id, citaId: c.id, calificacion });
    }
  }

  it('sin reseñas devuelve una lista vacía', async () => {
    expect(esperarExito(await populares())).toEqual([]);
  });

  it('ordena por promedio y, a igual promedio, por más reseñas; solo clínicas activas', async () => {
    reseñar(esc.clinicas.A, [5, 4]); // 4.5 con 2
    reseñar(esc.clinicas.B, [5, 4, 5, 4]); // 4.5 con 4
    reseñar(esc.clinicas.S, [5, 5, 5]); // suspendida: no sale
    const data = esperarExito(await populares());
    expect(data.map((p) => [p.clinica.nombre, p.promedio, p.total])).toEqual([
      ['Clínica Sur', 4.5, 4],
      ['Clínica Norte', 4.5, 2],
    ]);
    expect(data[0].clinica).toHaveProperty('colorPrimario');
  });

  it('a igual promedio y cantidad, desempata por nombre; el límite acota la lista', async () => {
    reseñar(esc.clinicas.B, [5]);
    reseñar(esc.clinicas.A, [5]);
    expect(esperarExito(await populares()).map((p) => p.clinica.nombre)).toEqual(['Clínica Norte', 'Clínica Sur']);
    expect(esperarExito(await populares('?limite=1'))).toHaveLength(1);
  });

  it('un límite fuera de rango responde 400', async () => {
    esperarError(await populares('?limite=0'), 400, 'VALIDATION_ERROR');
    esperarError(await populares('?limite=13'), 400, 'VALIDATION_ERROR');
  });
});
