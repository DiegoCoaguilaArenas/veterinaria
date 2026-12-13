jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Contenido del inicio de punta a punta: banners y clínicas destacadas (SUPER_ADMIN y EDITOR_CONTENIDO gestionan; el público lee).

const db = require('../../src/config/prisma');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearUsuario, crearClinica, crearBanner, crearClinicaDestacada } = require('../helpers/factories');

let esc;
let editor;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
  editor = crearUsuario(db, 'EDITOR_CONTENIDO', { nombre: 'Editora', email: 'editora@vet.test' });
});

const como = (usuario) => ({ Authorization: bearer(usuario) });
const listarBanners = (usuario) => api().get('/api/banners').set(como(usuario));
const crear = (usuario, body) => api().post('/api/banners').set(como(usuario)).send(body);
const actualizar = (usuario, id, body) => api().patch(`/api/banners/${id}`).set(como(usuario)).send(body);
const borrar = (usuario, id) => api().delete(`/api/banners/${id}`).set(como(usuario));
const listarDestacadas = (usuario) => api().get('/api/destacados/clinicas').set(como(usuario));
const guardarDestacadas = (usuario, clinicaIds) => api().put('/api/destacados/clinicas').set(como(usuario)).send({ clinicaIds });
const IDX = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b';

describe('GET /api/public/banners', () => {
  it('devuelve solo los activos, por orden, sin token', async () => {
    crearBanner(db, { titulo: 'Segundo', orden: 1 });
    crearBanner(db, { titulo: 'Primero', orden: 0, texto: 'Texto' });
    crearBanner(db, { titulo: 'Oculto', orden: 2, activo: false });
    const data = esperarExito(await api().get('/api/public/banners'));
    expect(data.map((b) => b.titulo)).toEqual(['Primero', 'Segundo']);
    expect(data[0]).toMatchObject({ texto: 'Texto', estilo: 'PRIMARIO', activo: true, enlace: null, etiquetaBoton: null });
  });

  it('sin banners devuelve una lista vacía y muestra como mucho 10', async () => {
    expect(esperarExito(await api().get('/api/public/banners'))).toEqual([]);
    for (let i = 0; i < 12; i += 1) crearBanner(db, { titulo: `Banner ${i}`, orden: i });
    expect(esperarExito(await api().get('/api/public/banners'))).toHaveLength(10);
  });
});

describe('banners (SUPER_ADMIN y EDITOR_CONTENIDO)', () => {
  it('ambos roles listan todos (activos e inactivos) por orden', async () => {
    crearBanner(db, { titulo: 'B', orden: 1, activo: false });
    crearBanner(db, { titulo: 'A', orden: 0 });
    for (const quien of [esc.usuarios.superAdmin, editor]) {
      expect(esperarExito(await listarBanners(quien)).map((b) => b.titulo)).toEqual(['A', 'B']);
    }
  });

  it('crea con valores por defecto; sin orden va al final y con orden respeta el pedido', async () => {
    const primero = esperarExito(await crear(editor, { titulo: 'Vacunación a domicilio' }), 201);
    expect(primero).toMatchObject({ estilo: 'PRIMARIO', activo: true, orden: 0, texto: null, enlace: null, etiquetaBoton: null });
    const segundo = esperarExito(
      await crear(esc.usuarios.superAdmin, { titulo: 'Adopta', texto: 'Conócelos', etiquetaBoton: 'Ver', enlace: '/adopcion', estilo: 'ACENTO' }),
      201
    );
    expect(segundo).toMatchObject({ orden: 1, estilo: 'ACENTO', enlace: '/adopcion', etiquetaBoton: 'Ver' });
    const conOrden = esperarExito(await crear(editor, { titulo: 'Con orden', orden: 7, activo: false, enlace: 'https://clinipet.example.pe/promo' }), 201);
    expect(conOrden).toMatchObject({ orden: 7, activo: false, enlace: 'https://clinipet.example.pe/promo' });
    expect(db.$tabla('banner')).toHaveLength(3);
  });

  it('rechaza HTML, enlaces peligrosos, estilos o campos desconocidos y textos fuera de rango (400)', async () => {
    const casos = [
      [{ titulo: '<b>x</b> hola' }, 'titulo'],
      [{ titulo: 'ab' }, 'titulo'],
      [{ titulo: 'x'.repeat(81) }, 'titulo'],
      [{ titulo: 'Válido', texto: '<i>x</i>' }, 'texto'],
      [{ titulo: 'Válido', texto: 'x'.repeat(201) }, 'texto'],
      [{ titulo: 'Válido', etiquetaBoton: 'x'.repeat(31) }, 'etiquetaBoton'],
      [{ titulo: 'Válido', enlace: 'javascript:alert(1)' }, 'enlace'],
      [{ titulo: 'Válido', enlace: '//otro.sitio/x' }, 'enlace'],
      [{ titulo: 'Válido', enlace: '/\\otro' }, 'enlace'],
      [{ titulo: 'Válido', enlace: 'ftp://x.pe' }, 'enlace'],
      [{ titulo: 'Válido', estilo: 'ROSA' }, 'estilo'],
      [{ titulo: 'Válido', orden: -1 }, 'orden'],
      [{ titulo: 'Válido', orden: 1000 }, 'orden'],
      [{ titulo: 'Válido', activo: 'si' }, 'activo'],
      [{ titulo: 'Válido', clinicaId: esc.clinicas.A.id }, null],
    ];
    for (const [body, campo] of casos) {
      const error = esperarError(await crear(editor, body), 400, 'VALIDATION_ERROR');
      if (campo) expect(error.details.map((d) => d.campo)).toContain(campo);
    }
    expect(db.$tabla('banner')).toHaveLength(0);
  });

  it('PATCH cambia solo lo enviado y vacía los opcionales con "" o null', async () => {
    const b = crearBanner(db, { titulo: 'Original', texto: 'Texto', etiquetaBoton: 'Ver', enlace: '/clinicas' });
    const data = esperarExito(await actualizar(editor, b.id, { titulo: 'Nuevo', texto: '', etiquetaBoton: null, activo: false, orden: 4, estilo: 'NEUTRO' }));
    expect(data).toMatchObject({ titulo: 'Nuevo', texto: null, etiquetaBoton: null, enlace: '/clinicas', activo: false, orden: 4, estilo: 'NEUTRO' });
    expect(esperarExito(await actualizar(esc.usuarios.superAdmin, b.id, { enlace: null })).enlace).toBeNull();
  });

  it('PATCH sin campos o con campos desconocidos responde 400', async () => {
    const b = crearBanner(db);
    esperarError(await actualizar(editor, b.id, {}), 400, 'VALIDATION_ERROR');
    esperarError(await actualizar(editor, b.id, { id: IDX }), 400, 'VALIDATION_ERROR');
  });

  it('PATCH y DELETE de un banner inexistente responden 404 BANNER_NO_ENCONTRADO', async () => {
    esperarError(await actualizar(editor, IDX, { activo: false }), 404, 'BANNER_NO_ENCONTRADO');
    esperarError(await borrar(editor, IDX), 404, 'BANNER_NO_ENCONTRADO');
  });

  it('DELETE elimina el banner (204)', async () => {
    const b = crearBanner(db);
    esperarExito(await borrar(esc.usuarios.superAdmin, b.id), 204);
    expect(db.$tabla('banner')).toHaveLength(0);
  });

  it('401 sin token; 403 para administradores, veterinarios y clientes; 400 con id inválido', async () => {
    esperarError(await api().get('/api/banners'), 401, 'TOKEN_INVALIDO');
    const b = crearBanner(db);
    for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1, esc.usuarios.cliente1]) {
      esperarError(await listarBanners(quien), 403, 'ROL_NO_PERMITIDO');
      esperarError(await crear(quien, { titulo: 'Intruso' }), 403, 'ROL_NO_PERMITIDO');
      esperarError(await actualizar(quien, b.id, { activo: false }), 403, 'ROL_NO_PERMITIDO');
      esperarError(await borrar(quien, b.id), 403, 'ROL_NO_PERMITIDO');
    }
    esperarError(await borrar(editor, 'x'), 400, 'VALIDATION_ERROR');
  });
});

describe('GET /api/public/clinicas/destacadas', () => {
  it('sin selección manual devuelve las primeras clínicas activas por nombre (y respeta el límite)', async () => {
    const data = esperarExito(await api().get('/api/public/clinicas/destacadas'));
    expect(data.map((c) => c.nombre)).toEqual(['Clínica Norte', 'Clínica Sur']); // la suspendida no sale
    expect(data[0]).toHaveProperty('logoArchivoUrl');
    expect(esperarExito(await api().get('/api/public/clinicas/destacadas?limite=1'))).toHaveLength(1);
  });

  it('con selección manual respeta su orden y deja fuera las clínicas suspendidas', async () => {
    crearClinicaDestacada(db, esc.clinicas.S.id, 0);
    crearClinicaDestacada(db, esc.clinicas.B.id, 1);
    crearClinicaDestacada(db, esc.clinicas.A.id, 2);
    const data = esperarExito(await api().get('/api/public/clinicas/destacadas'));
    expect(data.map((c) => c.nombre)).toEqual(['Clínica Sur', 'Clínica Norte']);
    expect(esperarExito(await api().get('/api/public/clinicas/destacadas?limite=1')).map((c) => c.nombre)).toEqual(['Clínica Sur']);
  });

  it('si ninguna de las fijadas sigue activa, usa la selección automática', async () => {
    crearClinicaDestacada(db, esc.clinicas.S.id, 0);
    expect(esperarExito(await api().get('/api/public/clinicas/destacadas')).map((c) => c.nombre)).toEqual(['Clínica Norte', 'Clínica Sur']);
  });

  it('un límite fuera de rango responde 400', async () => {
    esperarError(await api().get('/api/public/clinicas/destacadas?limite=0'), 400, 'VALIDATION_ERROR');
    esperarError(await api().get('/api/public/clinicas/destacadas?limite=9'), 400, 'VALIDATION_ERROR');
  });
});

describe('/api/destacados/clinicas (SUPER_ADMIN y EDITOR_CONTENIDO)', () => {
  it('sin selección manual la lista está vacía', async () => {
    expect(esperarExito(await listarDestacadas(editor))).toEqual([]);
  });

  it('PUT guarda la lista ordenada y GET la devuelve con el estado de cada clínica', async () => {
    const data = esperarExito(await guardarDestacadas(editor, [esc.clinicas.B.id, esc.clinicas.A.id]));
    expect(data).toEqual([
      { orden: 0, clinica: { id: esc.clinicas.B.id, nombre: 'Clínica Sur', slug: 'clinica-sur' }, estado: 'ACTIVA' },
      { orden: 1, clinica: { id: esc.clinicas.A.id, nombre: 'Clínica Norte', slug: 'clinica-norte' }, estado: 'ACTIVA' },
    ]);
    expect(esperarExito(await listarDestacadas(esc.usuarios.superAdmin))).toEqual(data);
  });

  it('PUT reemplaza la lista anterior y con [] vuelve a la selección automática', async () => {
    crearClinicaDestacada(db, esc.clinicas.A.id, 0);
    const data = esperarExito(await guardarDestacadas(editor, [esc.clinicas.B.id]));
    expect(data.map((d) => d.clinica.slug)).toEqual(['clinica-sur']);
    expect(esperarExito(await guardarDestacadas(editor, []))).toEqual([]);
    expect(db.$tabla('clinicaDestacada')).toHaveLength(0);
  });

  it('GET muestra también una clínica que se suspendió después de fijarla', async () => {
    crearClinicaDestacada(db, esc.clinicas.S.id, 0);
    expect(esperarExito(await listarDestacadas(editor))[0]).toMatchObject({ estado: 'SUSPENDIDA' });
  });

  it('PUT rechaza clínicas inexistentes o suspendidas (422) sin cambiar nada', async () => {
    crearClinicaDestacada(db, esc.clinicas.A.id, 0);
    esperarError(await guardarDestacadas(editor, [esc.clinicas.S.id]), 422, 'CLINICA_NO_DISPONIBLE');
    esperarError(await guardarDestacadas(editor, [IDX]), 422, 'CLINICA_NO_DISPONIBLE');
    expect(db.$tabla('clinicaDestacada')).toHaveLength(1);
  });

  it('PUT rechaza repetidas, más de 8, ids que no son UUID y campos desconocidos (400)', async () => {
    esperarError(await guardarDestacadas(editor, [esc.clinicas.A.id, esc.clinicas.A.id]), 400, 'VALIDATION_ERROR');
    const nueve = Array.from({ length: 9 }, () => crearClinica(db).id);
    esperarError(await guardarDestacadas(editor, nueve), 400, 'VALIDATION_ERROR');
    esperarError(await guardarDestacadas(editor, ['x']), 400, 'VALIDATION_ERROR');
    esperarError(await api().put('/api/destacados/clinicas').set(como(editor)).send({ clinicaIds: [], extra: 1 }), 400, 'VALIDATION_ERROR');
    esperarError(await api().put('/api/destacados/clinicas').set(como(editor)).send({}), 400, 'VALIDATION_ERROR');
  });

  it('acepta exactamente 8 clínicas', async () => {
    const ocho = Array.from({ length: 8 }, () => crearClinica(db).id);
    expect(esperarExito(await guardarDestacadas(editor, ocho))).toHaveLength(8);
  });

  it('401 sin token y 403 para el resto de roles', async () => {
    esperarError(await api().get('/api/destacados/clinicas'), 401, 'TOKEN_INVALIDO');
    for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1, esc.usuarios.cliente1]) {
      esperarError(await listarDestacadas(quien), 403, 'ROL_NO_PERMITIDO');
      esperarError(await guardarDestacadas(quien, []), 403, 'ROL_NO_PERMITIDO');
    }
  });
});
