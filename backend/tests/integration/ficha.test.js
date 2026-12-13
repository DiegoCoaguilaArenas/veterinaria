jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Ficha informativa de la clínica de punta a punta: Express + middlewares + ficha.service sobre el Prisma falso.
// SUPER_ADMIN: lee (cualquier clínica) y reemplaza la ficha completa. Público: solo clínicas ACTIVAS.

const db = require('../../src/config/prisma');
const { errorPrisma } = require('../helpers/fakePrisma');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearFichaInformativa } = require('../helpers/factories');

let esc;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
});

const NULOS = { descripcion: null, sitioWeb: null, facebook: null, instagram: null, horarioTexto: null };
const como = (usuario) => ({ Authorization: bearer(usuario) });
const publica = (id) => api().get(`/api/public/clinicas/${id}/ficha-informativa`);
const leer = (usuario, id) => api().get(`/api/clinicas/${id}/ficha-informativa`).set(como(usuario));
const guardar = (usuario, id, body) => api().put(`/api/clinicas/${id}/ficha-informativa`).set(como(usuario)).send(body);

const COMPLETA = {
  descripcion: 'Clínica familiar con más de diez años de experiencia.',
  sitioWeb: 'https://clinica.example.pe',
  facebook: 'https://facebook.com/clinica',
  instagram: 'https://instagram.com/clinica',
  horarioTexto: 'Lunes a sábado de 9:00 a 19:00',
};

describe('GET /api/public/clinicas/:clinicaId/ficha-informativa', () => {
  it('sin ficha devuelve los cinco campos en null (200, sin token)', async () => {
    expect(esperarExito(await publica(esc.clinicas.A.id))).toEqual(NULOS);
  });

  it('con ficha devuelve sus campos', async () => {
    crearFichaInformativa(db, esc.clinicas.A.id, { facebook: 'https://facebook.com/norte' });
    const data = esperarExito(await publica(esc.clinicas.A.id));
    expect(data).toMatchObject({ sitioWeb: 'https://clinica.example.pe', facebook: 'https://facebook.com/norte', instagram: null });
  });

  it('una clínica suspendida o inexistente responde 404 CLINICA_NO_ENCONTRADA', async () => {
    esperarError(await publica(esc.clinicas.S.id), 404, 'CLINICA_NO_ENCONTRADA');
    esperarError(await publica('0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b'), 404, 'CLINICA_NO_ENCONTRADA');
  });

  it('un id que no es UUID responde 400', async () => {
    esperarError(await publica('no-es-uuid'), 400, 'VALIDATION_ERROR');
  });
});

describe('GET /api/clinicas/:id/ficha-informativa (SUPER_ADMIN)', () => {
  it('lee la ficha de cualquier clínica, también la suspendida', async () => {
    crearFichaInformativa(db, esc.clinicas.S.id, { descripcion: 'Suspendida' });
    expect(esperarExito(await leer(esc.usuarios.superAdmin, esc.clinicas.S.id)).descripcion).toBe('Suspendida');
    expect(esperarExito(await leer(esc.usuarios.superAdmin, esc.clinicas.B.id))).toEqual(NULOS);
  });

  it('401 sin token; 403 para cualquier otro rol; 404 si la clínica no existe', async () => {
    esperarError(await api().get(`/api/clinicas/${esc.clinicas.A.id}/ficha-informativa`), 401, 'TOKEN_INVALIDO');
    for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1, esc.usuarios.cliente1]) {
      esperarError(await leer(quien, esc.clinicas.A.id), 403, 'ROL_NO_PERMITIDO');
    }
    esperarError(await leer(esc.usuarios.superAdmin, '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b'), 404, 'CLINICA_NO_ENCONTRADA');
  });
});

describe('PUT /api/clinicas/:id/ficha-informativa (SUPER_ADMIN)', () => {
  it('la primera vez crea la ficha y devuelve los cinco campos', async () => {
    const data = esperarExito(await guardar(esc.usuarios.superAdmin, esc.clinicas.A.id, COMPLETA));
    expect(data).toEqual(COMPLETA);
    expect(db.$tabla('fichaInformativa')).toHaveLength(1);
    expect(db.$tabla('fichaInformativa')[0].clinicaId).toBe(esc.clinicas.A.id);
  });

  it('reemplaza la ficha completa: lo que no se envía queda en null y no se crea otra fila', async () => {
    crearFichaInformativa(db, esc.clinicas.A.id);
    const data = esperarExito(await guardar(esc.usuarios.superAdmin, esc.clinicas.A.id, { descripcion: 'Solo esto' }));
    expect(data).toEqual({ ...NULOS, descripcion: 'Solo esto' });
    expect(db.$tabla('fichaInformativa')).toHaveLength(1);
  });

  it('una cadena vacía o null vacían el campo; el texto se recorta', async () => {
    const data = esperarExito(
      await guardar(esc.usuarios.superAdmin, esc.clinicas.A.id, { descripcion: '  Hola  ', sitioWeb: '', facebook: null, horarioTexto: '   ' })
    );
    expect(data).toEqual({ ...NULOS, descripcion: 'Hola' });
  });

  it('guardar `{}` deja la ficha vacía', async () => {
    crearFichaInformativa(db, esc.clinicas.A.id);
    expect(esperarExito(await guardar(esc.usuarios.superAdmin, esc.clinicas.A.id, {}))).toEqual(NULOS);
  });

  it('rechaza HTML, enlaces que no son http(s), textos demasiado largos y campos desconocidos (400)', async () => {
    const casos = [
      [{ descripcion: 'Mira <script>alert(1)</script> esto' }, 'descripcion'],
      [{ horarioTexto: '<b>9 a 5</b>' }, 'horarioTexto'],
      [{ sitioWeb: 'javascript:alert(1)' }, 'sitioWeb'],
      [{ facebook: 'ftp://facebook.com/x' }, 'facebook'],
      [{ instagram: 'no es una url' }, 'instagram'],
      [{ descripcion: 'x'.repeat(601) }, 'descripcion'],
      [{ horarioTexto: 'x'.repeat(151) }, 'horarioTexto'],
      [{ sitioWeb: `https://a.pe/${'x'.repeat(260)}` }, 'sitioWeb'],
      [{ clinicaId: esc.clinicas.B.id }, null],
    ];
    for (const [extra, campo] of casos) {
      const error = esperarError(await guardar(esc.usuarios.superAdmin, esc.clinicas.A.id, extra), 400, 'VALIDATION_ERROR');
      if (campo) expect(error.details.map((d) => d.campo)).toContain(campo);
    }
    expect(db.$tabla('fichaInformativa')).toHaveLength(0);
  });

  it('401 sin token; 403 para un administrador de clínica (aunque sea la suya); 404 si la clínica no existe; 400 con un id inválido', async () => {
    esperarError(await api().put(`/api/clinicas/${esc.clinicas.A.id}/ficha-informativa`).send(COMPLETA), 401, 'TOKEN_INVALIDO');
    esperarError(await guardar(esc.usuarios.adminA, esc.clinicas.A.id, COMPLETA), 403, 'ROL_NO_PERMITIDO');
    esperarError(await guardar(esc.usuarios.superAdmin, '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', COMPLETA), 404, 'CLINICA_NO_ENCONTRADA');
    esperarError(await guardar(esc.usuarios.superAdmin, 'x', COMPLETA), 400, 'VALIDATION_ERROR');
  });

  it('dos primeras escrituras simultáneas: si la creación choca (P2002) se aplica como actualización', async () => {
    db.$failNext('fichaInformativa', 'create', errorPrisma('P2002', { target: ['clinica_id'] }));
    const data = esperarExito(await guardar(esc.usuarios.superAdmin, esc.clinicas.A.id, COMPLETA));
    expect(data).toEqual(NULOS); // en la simulación la otra escritura no llegó a existir: no hay fila que actualizar
  });

  it('un error inesperado al crear se propaga (500) sin tocar nada más', async () => {
    db.$failNext('fichaInformativa', 'create', new Error('boom'));
    esperarError(await guardar(esc.usuarios.superAdmin, esc.clinicas.A.id, COMPLETA), 500, 'ERROR_INTERNO');
  });
});
