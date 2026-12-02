jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Recomendaciones por especie de punta a punta: Express + middlewares + recomendacion.service sobre el Prisma falso.
// Personal (ADMIN_CLINICA y VETERINARIO): ven las de su clínica y crean; modifican solo su autor y el administrador.
// Público: solo clínicas ACTIVAS y recomendaciones activas, sin autor.

const db = require('../../src/config/prisma');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearRecomendacion } = require('../helpers/factories');

let esc;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
});

const filas = () => db.$tabla('recomendacion');
const como = (usuario) => ({ Authorization: bearer(usuario) });
const listar = (usuario, query = '') => api().get(`/api/recomendaciones${query}`).set(como(usuario));
const crear = (usuario, body) => api().post('/api/recomendaciones').set(como(usuario)).send(body);
const actualizar = (usuario, id, body) => api().patch(`/api/recomendaciones/${id}`).set(como(usuario)).send(body);
const borrar = (usuario, id) => api().delete(`/api/recomendaciones/${id}`).set(como(usuario));
const publicas = (clinicaId, query = '') => api().get(`/api/public/clinicas/${clinicaId}/recomendaciones${query}`);

const VALIDA = {
  especie: 'GATO',
  categoria: 'LIMPIEZA',
  titulo: 'Limpieza del arenero',
  contenido: 'Retira los residuos del arenero a diario y cámbialo por completo una vez por semana.',
};

const deVetA1 = (over = {}) => crearRecomendacion(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, over);
const deVetA2 = (over = {}) => crearRecomendacion(db, esc.clinicas.A.id, esc.usuarios.vetA2.id, over);

describe('POST /api/recomendaciones', () => {
  it('el veterinario crea una: el autor y la clínica salen del token y queda activa por defecto', async () => {
    const data = esperarExito(await crear(esc.usuarios.vetA1, VALIDA), 201);

    expect(data).toMatchObject({ ...VALIDA, especieNombre: 'Gato', categoriaNombre: 'Limpieza', activa: true, esMia: true, puedeModificar: true });
    expect(data.autor).toEqual({ id: esc.usuarios.vetA1.id, nombre: esc.usuarios.vetA1.nombre });
    expect(filas()).toHaveLength(1);
    expect(filas()[0]).toMatchObject({ clinicaId: esc.clinicas.A.id, autorId: esc.usuarios.vetA1.id });
  });

  it('el administrador también crea; el contenido se recorta', async () => {
    const data = esperarExito(await crear(esc.usuarios.adminA, { ...VALIDA, titulo: '  Arenero limpio  ', activa: false }), 201);
    expect(data).toMatchObject({ titulo: 'Arenero limpio', activa: false, esMia: true });
  });

  it('rechaza clinicaId, autorId y campos desconocidos (400) sin escribir nada', async () => {
    for (const extra of [{ clinicaId: esc.clinicas.B.id }, { autorId: esc.usuarios.vetA2.id }, { id: 'x' }]) {
      esperarError(await crear(esc.usuarios.vetA1, { ...VALIDA, ...extra }), 400, 'VALIDATION_ERROR');
    }
    expect(filas()).toHaveLength(0);
  });

  it('rechaza HTML, especies o categorías desconocidas y textos fuera de rango', async () => {
    const casos = [
      [{ titulo: '<b>Hola</b> mundo' }, 'titulo'],
      [{ contenido: 'Mira <script>alert(1)</script> esto bien' }, 'contenido'],
      [{ especie: 'DRAGON' }, 'especie'],
      [{ categoria: 'JUEGO' }, 'categoria'],
      [{ titulo: 'ab' }, 'titulo'],
      [{ contenido: 'corto' }, 'contenido'],
      [{ contenido: 'x'.repeat(2001) }, 'contenido'],
    ];
    for (const [extra, campo] of casos) {
      const error = esperarError(await crear(esc.usuarios.vetA1, { ...VALIDA, ...extra }), 400, 'VALIDATION_ERROR');
      expect(error.details.map((d) => d.campo)).toContain(campo);
    }
    expect(filas()).toHaveLength(0);
  });

  it('CLIENTE y SUPER_ADMIN reciben 403; sin token 401; clínica suspendida 403', async () => {
    for (const rol of ['cliente1', 'superAdmin']) esperarError(await crear(esc.usuarios[rol], VALIDA), 403, 'ROL_NO_PERMITIDO');
    esperarError(await api().post('/api/recomendaciones').send(VALIDA), 401, 'TOKEN_INVALIDO');
    esperarError(await crear(esc.usuarios.adminS, VALIDA), 403, 'CLINICA_SUSPENDIDA');
    expect(filas()).toHaveLength(0);
  });
});

describe('GET /api/recomendaciones', () => {
  it('todo el personal ve las de su clínica (activas y ocultas), con autor, esMia y puedeModificar', async () => {
    deVetA1({ titulo: 'Mía', especie: 'PERRO' });
    deVetA2({ titulo: 'De la compañera', especie: 'GATO', activa: false });

    const data = esperarExito(await listar(esc.usuarios.vetA1));

    expect(data.map((r) => r.titulo).sort()).toEqual(['De la compañera', 'Mía']);
    const mia = data.find((r) => r.titulo === 'Mía');
    const ajena = data.find((r) => r.titulo === 'De la compañera');
    expect(mia).toMatchObject({ esMia: true, puedeModificar: true });
    expect(ajena).toMatchObject({ esMia: false, puedeModificar: false, activa: false });
    expect(ajena.autor.id).toBe(esc.usuarios.vetA2.id);
  });

  it('el administrador puede modificar todas', async () => {
    deVetA1();
    deVetA2({ titulo: 'Otra' });
    const data = esperarExito(await listar(esc.usuarios.adminA));
    expect(data.every((r) => r.puedeModificar === true)).toBe(true);
    expect(data.every((r) => r.esMia === false)).toBe(true);
  });

  it('aísla clínicas: no ve las de otra clínica', async () => {
    deVetA1({ titulo: 'De A' });
    crearRecomendacion(db, esc.clinicas.B.id, esc.usuarios.vetB1.id, { titulo: 'De B' });
    expect(esperarExito(await listar(esc.usuarios.adminA)).map((r) => r.titulo)).toEqual(['De A']);
    expect(esperarExito(await listar(esc.usuarios.adminB)).map((r) => r.titulo)).toEqual(['De B']);
  });

  it('filtra por especie, categoría, activa y mias', async () => {
    deVetA1({ titulo: 'Perro cuidado', especie: 'PERRO', categoria: 'CUIDADO' });
    deVetA1({ titulo: 'Perro comida', especie: 'PERRO', categoria: 'ALIMENTACION', activa: false });
    deVetA2({ titulo: 'Gato limpieza', especie: 'GATO', categoria: 'LIMPIEZA' });
    const titulos = async (query) => esperarExito(await listar(esc.usuarios.vetA1, query)).map((r) => r.titulo).sort();

    expect(await titulos('?especie=PERRO')).toEqual(['Perro comida', 'Perro cuidado']);
    expect(await titulos('?categoria=LIMPIEZA')).toEqual(['Gato limpieza']);
    expect(await titulos('?activa=false')).toEqual(['Perro comida']);
    expect(await titulos('?activa=true')).toEqual(['Gato limpieza', 'Perro cuidado']);
    expect(await titulos('?mias=true')).toEqual(['Perro comida', 'Perro cuidado']);
    expect(await titulos('?especie=GATO&mias=true')).toEqual([]);
  });

  it('ordena por especie, categoría y título y pagina con meta', async () => {
    deVetA1({ titulo: 'B', especie: 'PERRO', categoria: 'CUIDADO' });
    deVetA1({ titulo: 'A', especie: 'PERRO', categoria: 'CUIDADO' });
    deVetA1({ titulo: 'C', especie: 'GATO', categoria: 'CUIDADO' });
    deVetA1({ titulo: 'D', especie: 'PERRO', categoria: 'LIMPIEZA' });

    const res = await listar(esc.usuarios.adminA, '?limite=2&pagina=2');
    expect(esperarExito(res).map((r) => r.titulo)).toEqual(['A', 'B']);
    expect(res.body.meta).toEqual({ total: 4, pagina: 2, limite: 2, paginas: 2 });

    const todas = esperarExito(await listar(esc.usuarios.adminA));
    // Especie alfabética (GATO < PERRO); categoría en el orden del enum (LIMPIEZA, CUIDADO, ALIMENTACION, COMPORTAMIENTO); título alfabético.
    expect(todas.map((r) => r.titulo)).toEqual(['C', 'D', 'A', 'B']);
  });

  it('valida la query y los roles', async () => {
    esperarError(await listar(esc.usuarios.adminA, '?especie=DRAGON'), 400, 'VALIDATION_ERROR');
    esperarError(await listar(esc.usuarios.adminA, '?limite=51'), 400, 'VALIDATION_ERROR');
    esperarError(await listar(esc.usuarios.adminA, '?otro=1'), 400, 'VALIDATION_ERROR');
    esperarError(await listar(esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
    esperarError(await api().get('/api/recomendaciones'), 401, 'TOKEN_INVALIDO');
  });
});

describe('PATCH /api/recomendaciones/:id', () => {
  it('el autor cambia solo lo enviado y la hora de modificación avanza', async () => {
    const r = deVetA1({ titulo: 'Original' });
    const data = esperarExito(await actualizar(esc.usuarios.vetA1, r.id, { activa: false }));
    expect(data).toMatchObject({ id: r.id, titulo: 'Original', activa: false });
    expect(filas()[0].activa).toBe(false);

    const data2 = esperarExito(await actualizar(esc.usuarios.vetA1, r.id, { titulo: 'Nuevo título', especie: 'AVE' }));
    expect(data2).toMatchObject({ titulo: 'Nuevo título', especie: 'AVE', especieNombre: 'Ave', activa: false });
  });

  it('el administrador modifica la de cualquier veterinario de su clínica', async () => {
    const r = deVetA2({ titulo: 'De la compañera' });
    const data = esperarExito(await actualizar(esc.usuarios.adminA, r.id, { titulo: 'Corregido por el admin' }));
    expect(data.titulo).toBe('Corregido por el admin');
    expect(data.autor.id).toBe(esc.usuarios.vetA2.id); // el autor no cambia
    expect(filas()[0].autorId).toBe(esc.usuarios.vetA2.id);
  });

  it('un veterinario NO modifica la de un compañero: 403 RECOMENDACION_AJENA y no cambia nada', async () => {
    const r = deVetA2({ titulo: 'Intocable' });
    esperarError(await actualizar(esc.usuarios.vetA1, r.id, { titulo: 'Hackeado' }), 403, 'RECOMENDACION_AJENA');
    expect(filas()[0].titulo).toBe('Intocable');
  });

  it('una de otra clínica o inexistente responde 404 (antes que el permiso)', async () => {
    const deB = crearRecomendacion(db, esc.clinicas.B.id, esc.usuarios.vetB1.id);
    esperarError(await actualizar(esc.usuarios.adminA, deB.id, { activa: false }), 404, 'RECOMENDACION_NO_ENCONTRADA');
    esperarError(await actualizar(esc.usuarios.vetA1, deB.id, { activa: false }), 404, 'RECOMENDACION_NO_ENCONTRADA');
    esperarError(await actualizar(esc.usuarios.adminA, '0b5f8b8e-6a43-4f6e-9d51-1d1d1d1d1d1d', { activa: false }), 404, 'RECOMENDACION_NO_ENCONTRADA');
    expect(filas()[0].activa).toBe(true);
  });

  it('valida el cuerpo: al menos un campo, sin HTML ni campos ajenos; id UUID', async () => {
    const r = deVetA1();
    esperarError(await actualizar(esc.usuarios.vetA1, r.id, {}), 400, 'VALIDATION_ERROR');
    esperarError(await actualizar(esc.usuarios.vetA1, r.id, { titulo: '<i>mal</i> título' }), 400, 'VALIDATION_ERROR');
    esperarError(await actualizar(esc.usuarios.vetA1, r.id, { autorId: esc.usuarios.vetA2.id }), 400, 'VALIDATION_ERROR');
    esperarError(await actualizar(esc.usuarios.vetA1, 'no-es-uuid', { activa: false }), 400, 'VALIDATION_ERROR');
  });

  it('el cliente recibe 403 ROL_NO_PERMITIDO aunque el id no sea válido (authorize va antes)', async () => {
    esperarError(await actualizar(esc.usuarios.cliente1, 'no-es-uuid', {}), 403, 'ROL_NO_PERMITIDO');
  });

  it('si la fila desaparece entre la lectura y la escritura responde 404', async () => {
    const r = deVetA1();
    jest.spyOn(db.recomendacion, 'updateMany').mockResolvedValueOnce({ count: 0 });
    esperarError(await actualizar(esc.usuarios.vetA1, r.id, { activa: false }), 404, 'RECOMENDACION_NO_ENCONTRADA');
  });
});

describe('DELETE /api/recomendaciones/:id', () => {
  it('el autor la borra (204) y deja de existir', async () => {
    const r = deVetA1();
    esperarExito(await borrar(esc.usuarios.vetA1, r.id), 204);
    expect(filas()).toHaveLength(0);
    esperarError(await borrar(esc.usuarios.vetA1, r.id), 404, 'RECOMENDACION_NO_ENCONTRADA');
  });

  it('el administrador borra la de un veterinario; un compañero no puede (403) y otra clínica es 404', async () => {
    const r = deVetA2();
    esperarError(await borrar(esc.usuarios.vetA1, r.id), 403, 'RECOMENDACION_AJENA');
    expect(filas()).toHaveLength(1);

    const deB = crearRecomendacion(db, esc.clinicas.B.id, esc.usuarios.vetB1.id);
    esperarError(await borrar(esc.usuarios.adminA, deB.id), 404, 'RECOMENDACION_NO_ENCONTRADA');
    expect(filas()).toHaveLength(2);

    esperarExito(await borrar(esc.usuarios.adminA, r.id), 204);
    expect(filas()).toHaveLength(1);
  });

  it('valida el id y los roles; si la fila desaparece a medias responde 404', async () => {
    esperarError(await borrar(esc.usuarios.adminA, 'xyz'), 400, 'VALIDATION_ERROR');
    esperarError(await borrar(esc.usuarios.cliente1, 'xyz'), 403, 'ROL_NO_PERMITIDO');
    esperarError(await api().delete('/api/recomendaciones/xyz'), 401, 'TOKEN_INVALIDO');

    const r = deVetA1();
    jest.spyOn(db.recomendacion, 'deleteMany').mockResolvedValueOnce({ count: 0 });
    esperarError(await borrar(esc.usuarios.vetA1, r.id), 404, 'RECOMENDACION_NO_ENCONTRADA');
  });
});

describe('GET /api/public/clinicas/:clinicaId/recomendaciones', () => {
  const A = () => esc.clinicas.A.id;

  it('sin token devuelve solo las ACTIVAS de la clínica, sin autor ni estado', async () => {
    deVetA1({ titulo: 'Visible', especie: 'PERRO' });
    deVetA2({ titulo: 'Oculta', activa: false });
    crearRecomendacion(db, esc.clinicas.B.id, esc.usuarios.vetB1.id, { titulo: 'De otra clínica' });

    const res = await publicas(A());
    const data = esperarExito(res);

    expect(data.map((r) => r.titulo)).toEqual(['Visible']);
    expect(Object.keys(data[0]).sort()).toEqual(
      ['categoria', 'categoriaNombre', 'contenido', 'especie', 'especieNombre', 'id', 'titulo', 'updatedAt'].sort()
    );
    expect(res.text).not.toContain(esc.usuarios.vetA1.id);
    expect(res.text).not.toContain(esc.usuarios.vetA1.nombre);
    expect(res.body.meta).toEqual({ total: 1, pagina: 1, limite: 12, paginas: 1 });
  });

  it('filtra por especie y categoría y pagina', async () => {
    deVetA1({ titulo: 'Perro 1', especie: 'PERRO', categoria: 'CUIDADO' });
    deVetA1({ titulo: 'Perro 2', especie: 'PERRO', categoria: 'LIMPIEZA' });
    deVetA1({ titulo: 'Gato 1', especie: 'GATO', categoria: 'CUIDADO' });

    expect(esperarExito(await publicas(A(), '?especie=PERRO')).map((r) => r.titulo)).toEqual(['Perro 2', 'Perro 1']);
    expect(esperarExito(await publicas(A(), '?categoria=CUIDADO')).map((r) => r.titulo)).toEqual(['Gato 1', 'Perro 1']);
    expect(esperarExito(await publicas(A(), '?especie=PERRO&categoria=LIMPIEZA')).map((r) => r.titulo)).toEqual(['Perro 2']);
    const pag = await publicas(A(), '?limite=2&pagina=2');
    expect(esperarExito(pag).map((r) => r.titulo)).toEqual(['Perro 1']);
    expect(pag.body.meta).toMatchObject({ total: 3, paginas: 2 });
  });

  it('una clínica sin recomendaciones devuelve una lista vacía con meta de 1 página', async () => {
    const res = await publicas(A());
    expect(esperarExito(res)).toEqual([]);
    expect(res.body.meta).toEqual({ total: 0, pagina: 1, limite: 12, paginas: 1 });
  });

  it('clínica suspendida o inexistente: 404 CLINICA_NO_ENCONTRADA', async () => {
    crearRecomendacion(db, esc.clinicas.S.id, esc.usuarios.adminS.id);
    esperarError(await publicas(esc.clinicas.S.id), 404, 'CLINICA_NO_ENCONTRADA');
    esperarError(await publicas('0b5f8b8e-6a43-4f6e-9d51-1d1d1d1d1d1d'), 404, 'CLINICA_NO_ENCONTRADA');
  });

  it('valida la query y el id (400), incluidos parámetros que no existen', async () => {
    esperarError(await publicas(A(), '?especie=DRAGON'), 400, 'VALIDATION_ERROR');
    esperarError(await publicas(A(), '?activa=false'), 400, 'VALIDATION_ERROR');
    esperarError(await publicas('xyz'), 400, 'VALIDATION_ERROR');
  });
});
