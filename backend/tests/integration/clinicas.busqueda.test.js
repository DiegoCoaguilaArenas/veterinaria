jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración de GET /api/public/clinicas/buscar (búsqueda por necesidad) y GET /api/public/etiquetas sobre
// la app completa con el Prisma falso en memoria. El cruce se hace en JS: el fake NO soporta contains / some /
// skip / take, así que estas pruebas también demuestran que la búsqueda no los usa.

const crypto = require('crypto');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarExito, esperarError } = require('../helpers/http');
const { crearEscenario } = require('../helpers/escenario');
const { crearClinica, crearClinicaEn, crearClinicaEspecialidad, crearServicio } = require('../helpers/factories');
const { errorInicializacion } = require('../helpers/fakePrisma');
const { CLAVES_ETIQUETAS } = require('../../src/constants/etiquetas');

let esc;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
});

// --- utilidades locales -------------------------------------------------------------------

const RUTA = '/api/public/clinicas/buscar';
const LIMA = { lat: '-12.1219', lng: '-77.0297' }; // = Clínica Norte (A); la Sur (B) está en Cusco, a ~570 km
const CUSCO = { lat: '-13.5319', lng: '-71.9675' }; // = Clínica Sur (B)

const consulta = (params) => `${RUTA}?${new URLSearchParams(params).toString()}`;
const buscar = (params) => api().get(consulta(params));
const slugs = (data) => data.map((c) => c.slug);
const campos = (error) => error.details.map((d) => d.campo);
const silenciarConsola = () => jest.spyOn(console, 'error').mockImplementation(() => {});

const CAMPOS_RESULTADO = ['colorPrimario', 'colorSecundario', 'coincidencias', 'direccion', 'distanciaKm', 'id', 'logoArchivoUrl', 'logoUrl', 'nombre', 'plantilla', 'relevancia', 'slug', 'telefono'].sort();

/** Escenario base de la búsqueda: A = Dermatología, B = Odontología; la suspendida S también declara Dermatología. */
function conEspecialidades() {
  crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'DERMATOLOGIA' });
  crearClinicaEspecialidad(db, esc.clinicas.B.id, { etiqueta: 'ODONTOLOGIA' });
  crearClinicaEspecialidad(db, esc.clinicas.S.id, { etiqueta: 'DERMATOLOGIA' });
}

// =============================================================================================
describe('GET /api/public/clinicas/buscar: texto natural', () => {
  beforeEach(conEspecialidades);

  it('«mi perro se rasca mucho» -> DERMATOLOGIA: la clínica con esa especialidad trae «Se especializa en»', async () => {
    const res = await buscar({ q: 'mi perro se rasca mucho' });

    const data = esperarExito(res);
    expect(slugs(data)).toEqual(['clinica-norte']);
    expect(data[0].coincidencias).toEqual([{ tipo: 'ESPECIALIDAD', etiqueta: 'DERMATOLOGIA', texto: 'Se especializa en Dermatología' }]);
    expect(data[0]).toMatchObject({ id: esc.clinicas.A.id, nombre: 'Clínica Norte', distanciaKm: null, relevancia: 3 });
    expect(res.body.meta).toEqual({
      total: 1,
      limite: 50,
      interpretacion: [{ clave: 'DERMATOLOGIA', nombre: 'Dermatología' }],
      sinInterpretacion: false,
    });
  });

  it('es público (sin token) y un token inválido no cambia nada', async () => {
    const sinToken = esperarExito(await buscar({ q: 'piel' }));
    const conBasura = esperarExito(await api().get(consulta({ q: 'piel' })).set('Authorization', 'Bearer basura'));

    expect(conBasura).toEqual(sinToken);
  });

  it('expone SOLO los campos públicos + distanciaKm + coincidencias + relevancia (nunca estado, coordenadas ni fechas)', async () => {
    const res = await buscar({ q: 'piel' });

    const data = esperarExito(res);
    expect(Object.keys(data[0]).sort()).toEqual(CAMPOS_RESULTADO);
    for (const prohibido of ['"estado"', '"latitud"', '"longitud"', '"createdAt"', '"updatedAt"', 'password']) {
      expect(res.text).not.toContain(prohibido);
    }
  });

  it('ignora mayúsculas, tildes y signos del texto', async () => {
    const data = esperarExito(await buscar({ q: '¡MI PERRO SE RASCA MUCHO, PICAZÓN EN LA PIEL!' }));

    expect(slugs(data)).toEqual(['clinica-norte']);
  });

  it('NUNCA devuelve el texto escrito por el usuario (ni en data ni en meta)', async () => {
    const res = await buscar({ q: 'ZZUNICO mi perro se rasca mucho' });

    esperarExito(res);
    expect(res.text).not.toContain('ZZUNICO');
    expect(res.text).not.toContain('zzunico');
    expect(res.text).not.toContain('perro');
    expect(Object.keys(res.body.meta).sort()).toEqual(['interpretacion', 'limite', 'sinInterpretacion', 'total']);
  });

  it('un texto con varias necesidades interpreta hasta 3 etiquetas (las de más puntos) y busca por todas', async () => {
    const q = 'perro piel dental diente hueso fractura vacuna urgente rayos x ecografia gato dieta laser';

    const res = await buscar({ q });

    esperarExito(res);
    expect(res.body.meta.interpretacion).toHaveLength(3);
    expect(res.body.meta.interpretacion[0].clave).toBe('IMAGENES');
  });

  it('el texto se recorta a 200 caracteres: una necesidad pasada esa longitud no se interpreta', async () => {
    const res400 = await buscar({ q: 'x'.repeat(201) });
    esperarError(res400, 400, 'VALIDATION_ERROR');

    const justo = await buscar({ q: `${'abcdefgh '.repeat(21)}piel` }); // 193 caracteres y 22 palabras: «piel» cabe
    expect(esperarExito(justo)).toHaveLength(1);
  });

  it('texto sin necesidad reconocible: 200 con data [] y sinInterpretacion true (no es un error)', async () => {
    const res = await buscar({ q: 'quiero comprar una bicicleta' });

    expect(esperarExito(res)).toEqual([]);
    expect(res.body.meta).toEqual({ total: 0, limite: 50, interpretacion: [], sinInterpretacion: true });
  });

  it('texto solo con palabras vacías o signos: también sinInterpretacion', async () => {
    const res = await buscar({ q: 'el la los de ¿?!' });

    expect(esperarExito(res)).toEqual([]);
    expect(res.body.meta.sinInterpretacion).toBe(true);
  });

  it('necesidad entendida pero ninguna clínica la cubre: data [] y sinInterpretacion FALSE', async () => {
    const res = await buscar({ q: 'necesito un cardiólogo, le duele el corazón' });

    expect(esperarExito(res)).toEqual([]);
    expect(res.body.meta).toMatchObject({ total: 0, sinInterpretacion: false });
    expect(res.body.meta.interpretacion.map((e) => e.clave)).toEqual(['CARDIOLOGIA']);
  });
});

// =============================================================================================
describe('GET /api/public/clinicas/buscar: chips (etiquetas)', () => {
  beforeEach(conEspecialidades);

  it('por chip de especialidad: la clínica trae «Se especializa en»', async () => {
    const res = await buscar({ etiquetas: 'ODONTOLOGIA' });

    const data = esperarExito(res);
    expect(slugs(data)).toEqual(['clinica-sur']);
    expect(data[0].coincidencias).toEqual([{ tipo: 'ESPECIALIDAD', etiqueta: 'ODONTOLOGIA', texto: 'Se especializa en Odontología' }]);
  });

  it('por chip de servicio: «Ofrece el servicio <nombre>» con { id, nombre }', async () => {
    const rayos = crearServicio(db, esc.clinicas.B.id, { nombre: 'Rayos X', etiqueta: 'IMAGENES' });

    const data = esperarExito(await buscar({ etiquetas: 'IMAGENES' }));

    expect(slugs(data)).toEqual(['clinica-sur']);
    expect(data[0].coincidencias).toEqual([
      {
        tipo: 'SERVICIO',
        etiqueta: 'IMAGENES',
        servicio: { id: rayos.id, nombre: 'Rayos X' },
        texto: 'Ofrece el servicio Rayos X',
      },
    ]);
    expect(data[0].relevancia).toBe(2);
  });

  it('especialidad Y servicio de la misma etiqueta: las dos coincidencias, relevancia 3 + 2', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.B.id, { etiqueta: 'IMAGENES' });
    crearServicio(db, esc.clinicas.B.id, { nombre: 'Rayos X', etiqueta: 'IMAGENES' });

    const data = esperarExito(await buscar({ etiquetas: 'IMAGENES' }));

    expect(data[0].coincidencias.map((c) => c.tipo)).toEqual(['ESPECIALIDAD', 'SERVICIO']);
    expect(data[0].relevancia).toBe(5);
  });

  it('varias etiquetas: aparecen las clínicas que cubren cualquiera, con las coincidencias de cada una', async () => {
    const data = esperarExito(await buscar({ etiquetas: 'DERMATOLOGIA,ODONTOLOGIA' }));

    expect(slugs(data).sort()).toEqual(['clinica-norte', 'clinica-sur']);
  });

  it('los chips tienen prioridad: van primero en meta.interpretacion, seguidos de lo deducido del texto', async () => {
    const res = await buscar({ q: 'se rasca mucho', etiquetas: 'ODONTOLOGIA' });

    esperarExito(res);
    expect(res.body.meta.interpretacion).toEqual([
      { clave: 'ODONTOLOGIA', nombre: 'Odontología' },
      { clave: 'DERMATOLOGIA', nombre: 'Dermatología' },
    ]);
  });

  it('un chip que el texto ya deduce no se repite', async () => {
    const res = await buscar({ q: 'se rasca mucho', etiquetas: 'DERMATOLOGIA' });

    esperarExito(res);
    expect(res.body.meta.interpretacion).toEqual([{ clave: 'DERMATOLOGIA', nombre: 'Dermatología' }]);
  });

  it('solo chips y ninguna clínica los cubre: data [] y sinInterpretacion false', async () => {
    const res = await buscar({ etiquetas: 'CARDIOLOGIA' });

    expect(esperarExito(res)).toEqual([]);
    expect(res.body.meta).toMatchObject({ total: 0, sinInterpretacion: false });
  });

  it('acepta espacios y comas sobrantes en la lista, y q vacío con chips', async () => {
    const res = await api().get(`${RUTA}?etiquetas=${encodeURIComponent(' ODONTOLOGIA , ,')}&q=`);

    expect(slugs(esperarExito(res))).toEqual(['clinica-sur']);
  });
});

// =============================================================================================
describe('GET /api/public/clinicas/buscar: qué servicios y clínicas cuentan', () => {
  it('SOLO coincide un servicio ACTIVO (uno inactivo con la misma etiqueta no hace aparecer a la clínica)', async () => {
    const inactivo = crearServicio(db, esc.clinicas.A.id, { nombre: 'Rayos X', etiqueta: 'IMAGENES', activo: false });

    expect(esperarExito(await buscar({ etiquetas: 'IMAGENES' }))).toEqual([]);

    await db.servicio.updateMany({ where: { id: inactivo.id }, data: { activo: true } });
    expect(slugs(esperarExito(await buscar({ etiquetas: 'IMAGENES' })))).toEqual(['clinica-norte']);
  });

  it('un servicio inactivo sin etiqueta tampoco coincide por su nombre (la «Vacunación» inactiva del escenario)', async () => {
    expect(esperarExito(await buscar({ etiquetas: 'VACUNACION' }))).toEqual([]);
    expect(esperarExito(await buscar({ q: 'necesito vacunas' }))).toEqual([]);
  });

  it('un servicio SIN etiqueta coincide por una raíz de su nombre («Cirugía» de la clínica A)', async () => {
    const data = esperarExito(await buscar({ etiquetas: 'CIRUGIA' }));

    expect(slugs(data)).toEqual(['clinica-norte']);
    expect(data[0].coincidencias).toEqual([
      {
        tipo: 'SERVICIO',
        etiqueta: 'CIRUGIA',
        servicio: { id: esc.servicios.cirugiaA.id, nombre: 'Cirugía' },
        texto: 'Ofrece el servicio Cirugía',
      },
    ]);
  });

  it('un servicio CON etiqueta solo cuenta por ella: «Cirugía» etiquetado como FELINOS no es de CIRUGIA', async () => {
    await db.servicio.updateMany({ where: { id: esc.servicios.cirugiaA.id }, data: { etiqueta: 'FELINOS' } });

    expect(esperarExito(await buscar({ etiquetas: 'CIRUGIA' }))).toEqual([]);
    expect(slugs(esperarExito(await buscar({ etiquetas: 'FELINOS' })))).toEqual(['clinica-norte']);
  });

  it('una clínica SUSPENDIDA nunca aparece, aunque tenga la especialidad y servicios que encajan', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.S.id, { etiqueta: 'DERMATOLOGIA' });
    crearServicio(db, esc.clinicas.S.id, { nombre: 'Dermatología', etiqueta: 'DERMATOLOGIA' });

    expect(esperarExito(await buscar({ etiquetas: 'DERMATOLOGIA' }))).toEqual([]);
    expect(esperarExito(await buscar({ q: 'se rasca mucho' }))).toEqual([]);
    // …y con ubicación (misma ubicación que la clínica suspendida: es la de Lima).
    expect(esperarExito(await buscar({ etiquetas: 'DERMATOLOGIA', ...LIMA }))).toEqual([]);
  });

  it('al reactivar la clínica vuelve a aparecer', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.S.id, { etiqueta: 'DERMATOLOGIA' });
    await db.clinica.updateMany({ where: { id: esc.clinicas.S.id }, data: { estado: 'ACTIVA' } });

    expect(slugs(esperarExito(await buscar({ etiquetas: 'DERMATOLOGIA' })))).toEqual(['clinica-suspendida']);
  });

  it('máx. 2 servicios por etiqueta en las coincidencias, ordenados por nombre', async () => {
    for (const nombre of ['Zeta', 'Alfa', 'Beta', 'Gamma']) crearServicio(db, esc.clinicas.B.id, { nombre, etiqueta: 'LABORATORIO' });

    const data = esperarExito(await buscar({ etiquetas: 'LABORATORIO' }));

    expect(data[0].coincidencias.map((c) => c.servicio.nombre)).toEqual(['Alfa', 'Beta']);
    expect(data[0].relevancia).toBe(4);
  });

  it('no mezcla clínicas: los servicios y especialidades de A no se atribuyen a B', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'CARDIOLOGIA' });
    crearServicio(db, esc.clinicas.A.id, { nombre: 'Electro', etiqueta: 'CARDIOLOGIA' });

    const data = esperarExito(await buscar({ etiquetas: 'CARDIOLOGIA' }));

    expect(slugs(data)).toEqual(['clinica-norte']);
    expect(data[0].coincidencias).toHaveLength(2);
  });

  it('hace consultas simples (in / equals) a la BD, sin contains / some / skip / take', async () => {
    conEspecialidades();
    const espEspecialidades = jest.spyOn(db.clinicaEspecialidad, 'findMany');
    const espServicios = jest.spyOn(db.servicio, 'findMany');

    esperarExito(await buscar({ q: 'se rasca mucho' }));

    expect(espEspecialidades.mock.calls[0][0].where).toEqual({
      clinicaId: { in: expect.arrayContaining([esc.clinicas.A.id, esc.clinicas.B.id]) },
      etiqueta: { in: ['DERMATOLOGIA'] },
    });
    expect(espServicios.mock.calls[0][0].where).toMatchObject({ activo: true });
    for (const espia of [espEspecialidades, espServicios]) {
      const texto = JSON.stringify(espia.mock.calls[0][0]);
      for (const prohibido of ['contains', 'some', 'skip', 'take']) expect(texto).not.toContain(`"${prohibido}"`);
    }
  });
});

// =============================================================================================
describe('GET /api/public/clinicas/buscar: orden, ubicación y límite', () => {
  it('ordena por relevancia: especialidad + servicio (5) antes que solo especialidad (3)', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'CIRUGIA' });
    crearClinicaEspecialidad(db, esc.clinicas.B.id, { etiqueta: 'CIRUGIA' });
    // A tiene además el servicio «Cirugía» (sin etiqueta, por nombre).

    const data = esperarExito(await buscar({ etiquetas: 'CIRUGIA' }));

    expect(slugs(data)).toEqual(['clinica-norte', 'clinica-sur']);
    expect(data.map((c) => c.relevancia)).toEqual([5, 3]);
  });

  it('a igual relevancia, sin ubicación, desempata por nombre', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'FELINOS' });
    crearClinicaEspecialidad(db, esc.clinicas.B.id, { etiqueta: 'FELINOS' });
    const aaa = crearClinica(db, { nombre: 'Aaa Gatos', slug: 'aaa-gatos' });
    crearClinicaEspecialidad(db, aaa.id, { etiqueta: 'FELINOS' });

    const data = esperarExito(await buscar({ etiquetas: 'FELINOS' }));

    expect(data.map((c) => c.nombre)).toEqual(['Aaa Gatos', 'Clínica Norte', 'Clínica Sur']);
  });

  it('a igual relevancia, con ubicación, desempata por distancia (la más cercana primero) aunque el nombre vaya después', async () => {
    const cerca = crearClinicaEn(db, -12.13, -77.03, { nombre: 'Zzz Cercana', slug: 'zzz-cercana' });
    const lejos = crearClinicaEn(db, -12.2, -77.1, { nombre: 'Aaa Lejana', slug: 'aaa-lejana' });
    crearClinicaEspecialidad(db, cerca.id, { etiqueta: 'FELINOS' });
    crearClinicaEspecialidad(db, lejos.id, { etiqueta: 'FELINOS' });

    const data = esperarExito(await buscar({ etiquetas: 'FELINOS', ...LIMA, radioKm: '50' }));

    expect(slugs(data)).toEqual(['zzz-cercana', 'aaa-lejana']);
    expect(data[0].distanciaKm).toBeLessThan(data[1].distanciaKm);
  });

  it('con ubicación: solo las clínicas dentro del radio y distanciaKm numérica (2 decimales); sin ella, null', async () => {
    conEspecialidades();
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'ODONTOLOGIA' });

    const lima = esperarExito(await buscar({ etiquetas: 'ODONTOLOGIA', ...LIMA }));
    const cusco = esperarExito(await buscar({ etiquetas: 'ODONTOLOGIA', ...CUSCO, radioKm: '5' }));
    const todas = esperarExito(await buscar({ etiquetas: 'ODONTOLOGIA' }));

    expect(slugs(lima)).toEqual(['clinica-norte']); // B está a ~570 km: fuera del radio por defecto (10 km)
    expect(lima[0].distanciaKm).toBe(0);
    expect(slugs(cusco)).toEqual(['clinica-sur']);
    expect(typeof cusco[0].distanciaKm).toBe('number');
    expect(slugs(todas).sort()).toEqual(['clinica-norte', 'clinica-sur']);
    expect(todas.every((c) => c.distanciaKm === null)).toBe(true);
  });

  it('con ubicación y ninguna clínica en el radio: data [] (no es un error)', async () => {
    conEspecialidades();

    const res = await buscar({ etiquetas: 'ODONTOLOGIA', lat: '0', lng: '0' });

    expect(esperarExito(res)).toEqual([]);
    expect(res.body.meta).toMatchObject({ total: 0, sinInterpretacion: false });
  });

  it('radioKm sin ubicación se ignora; con ubicación se respeta (1 km deja fuera a una clínica a ~3 km)', async () => {
    const aTresKm = crearClinicaEn(db, -12.1219 + 0.027, -77.0297, { nombre: 'A tres km', slug: 'a-tres-km' });
    crearClinicaEspecialidad(db, aTresKm.id, { etiqueta: 'FELINOS' });

    expect(esperarExito(await buscar({ etiquetas: 'FELINOS', radioKm: '1' }))).toHaveLength(1);
    expect(esperarExito(await buscar({ etiquetas: 'FELINOS', ...LIMA, radioKm: '1' }))).toEqual([]);
    expect(esperarExito(await buscar({ etiquetas: 'FELINOS', ...LIMA, radioKm: '5' }))).toHaveLength(1);
  });

  it('tope de 50 resultados (LIMITE_CERCANAS): se devuelven 50 aunque haya más, y meta.total es 50', async () => {
    for (let i = 0; i < 55; i += 1) {
      const clinica = crearClinica(db, { nombre: `Gatos ${String(i).padStart(2, '0')}`, slug: `gatos-${i}` });
      crearClinicaEspecialidad(db, clinica.id, { etiqueta: 'FELINOS' });
    }

    const res = await buscar({ etiquetas: 'FELINOS' });

    const data = esperarExito(res);
    expect(data).toHaveLength(50);
    expect(res.body.meta).toMatchObject({ total: 50, limite: 50 });
    expect(data[0].nombre).toBe('Gatos 00'); // se corta DESPUÉS de ordenar
  });
});

// =============================================================================================
describe('GET /api/public/clinicas/buscar: validación', () => {
  it.each([
    ['sin q ni etiquetas', {}, ['q']],
    ['q vacío y sin etiquetas', { q: '' }, ['q']],
    ['q solo con espacios', { q: '   ' }, ['q']],
    ['etiquetas vacío y sin q', { etiquetas: '' }, ['q']],
    ['q de más de 200 caracteres', { q: 'x'.repeat(201) }, ['q']],
    ['una etiqueta que no existe', { etiquetas: 'NO_EXISTE' }, ['etiquetas']],
    ['una etiqueta válida y otra que no', { etiquetas: 'CIRUGIA,NO_EXISTE' }, ['etiquetas']],
    ['la clave en minúsculas', { etiquetas: 'cirugia' }, ['etiquetas']],
    ['etiquetas repetidas', { etiquetas: 'CIRUGIA,CIRUGIA' }, ['etiquetas']],
    ['más de 5 etiquetas', { etiquetas: CLAVES_ETIQUETAS.slice(0, 6).join(',') }, ['etiquetas']],
    ['una lista de etiquetas demasiado larga', { etiquetas: 'CIRUGIA,'.repeat(40) }, ['etiquetas']],
    ['lat sin lng', { q: 'piel', lat: '-12.1' }, ['lng']],
    ['lng sin lat', { q: 'piel', lng: '-77' }, ['lat']],
    ['lat fuera de rango', { q: 'piel', lat: '91', lng: '0' }, ['lat']],
    ['lng fuera de rango', { q: 'piel', lat: '0', lng: '181' }, ['lng']],
    ['lat no numérica', { q: 'piel', lat: 'abc', lng: '0' }, ['lat']],
    ['lat vacía', { q: 'piel', lat: '', lng: '0' }, ['lat']],
    ['radioKm 0', { q: 'piel', lat: '0', lng: '0', radioKm: '0' }, ['radioKm']],
    ['radioKm 51', { q: 'piel', lat: '0', lng: '0', radioKm: '51' }, ['radioKm']],
    ['un parámetro desconocido (.strict)', { q: 'piel', clinicaId: crypto.randomUUID() }, ['clinicaId']],
    ['el icono de /cercanas (no existe aquí)', { q: 'piel', icono: 'Stethoscope' }, ['icono']],
  ])('400 VALIDATION_ERROR: %s', async (_nombre, params, esperados) => {
    const error = esperarError(await buscar(params), 400, 'VALIDATION_ERROR');

    expect(campos(error)).toEqual(esperados);
  });

  it('q repetido (?q=a&q=b) no es texto: 400', async () => {
    esperarError(await api().get(`${RUTA}?q=a&q=b`), 400, 'VALIDATION_ERROR');
  });

  it('una etiqueta inválida junto a un q válido: solo se reporta la etiqueta (no se suma "falta q")', async () => {
    const error = esperarError(await buscar({ q: 'piel', etiquetas: 'NO_EXISTE' }), 400, 'VALIDATION_ERROR');

    expect(campos(error)).toEqual(['etiquetas']);
  });

  it('exactamente 5 etiquetas y un q de exactamente 200 caracteres son válidos', async () => {
    const cinco = CLAVES_ETIQUETAS.slice(0, 5).join(',');

    esperarExito(await buscar({ etiquetas: cinco }));
    esperarExito(await buscar({ q: 'y'.repeat(200) }));
  });

  it('ni una validación fallida ni un caso sin interpretación consultan la BD', async () => {
    const espia = jest.spyOn(db.clinica, 'findMany');

    esperarError(await buscar({}), 400, 'VALIDATION_ERROR');
    esperarExito(await buscar({ q: 'quiero comprar una bicicleta' }));

    expect(espia).not.toHaveBeenCalled();
  });
});

// =============================================================================================
describe('GET /api/public/clinicas/buscar: rutas y errores', () => {
  it('«buscar» no se interpreta como slug: la ruta se registra ANTES de /:slug', async () => {
    const res = await api().get(RUTA); // sin q: llega al validador de /buscar (400), no al 404 de un slug

    esperarError(res, 400, 'VALIDATION_ERROR');
    expect(res.body.error.details[0].campo).toBe('q');
  });

  it('las demás rutas de /public/clinicas siguen funcionando (slug, cercanas)', async () => {
    expect(esperarExito(await api().get('/api/public/clinicas/clinica-norte')).id).toBe(esc.clinicas.A.id);
    esperarExito(await api().get('/api/public/clinicas/cercanas?lat=-12.1219&lng=-77.0297'));
  });

  it('503 si la BD no está disponible y 500 sin filtrar detalles ante un error inesperado', async () => {
    silenciarConsola();
    db.$failNext('clinica', 'findMany', errorInicializacion('no se puede conectar'));
    esperarError(await buscar({ q: 'piel' }), 503, 'BASE_DE_DATOS_NO_DISPONIBLE');

    db.$failNext('clinica', 'findMany', new Error('boom'));
    const res = await buscar({ q: 'piel' });
    esperarError(res, 500, 'ERROR_INTERNO');
    expect(res.text).not.toContain('boom');
  });

  it('un fallo al leer las especialidades o los servicios también responde 500', async () => {
    silenciarConsola();
    db.$failNext('clinicaEspecialidad', 'findMany', new Error('boom'));
    esperarError(await buscar({ q: 'piel' }), 500, 'ERROR_INTERNO');

    db.$failNext('servicio', 'findMany', new Error('boom'));
    esperarError(await buscar({ q: 'piel' }), 500, 'ERROR_INTERNO');
  });
});

// =============================================================================================
describe('GET /api/public/etiquetas', () => {
  it('200 sin token: las 18 etiquetas del catálogo, en su orden, solo { clave, nombre, icono }', async () => {
    const res = await api().get('/api/public/etiquetas');

    const data = esperarExito(res);
    expect(data.map((e) => e.clave)).toEqual(CLAVES_ETIQUETAS);
    expect(data).toHaveLength(18);
    for (const etiqueta of data) {
      expect(Object.keys(etiqueta)).toEqual(['clave', 'nombre', 'icono']);
      for (const campo of Object.values(etiqueta)) expect(typeof campo).toBe('string');
    }
    expect(data[0]).toEqual({ clave: 'VACUNACION', nombre: 'Vacunación', icono: 'Syringe' });
  });

  it('NO publica el diccionario interno: ni raíces ni frases en la respuesta', async () => {
    const res = await api().get('/api/public/etiquetas');

    expect(res.text).not.toContain('raices');
    expect(res.text).not.toContain('frases');
    expect(res.text).not.toContain('rasca'); // una raíz de DERMATOLOGIA
    expect(res.text).not.toContain('limpieza dental'); // una frase de ODONTOLOGIA
  });

  it('no consulta la BD (es un catálogo en memoria)', async () => {
    const espia = jest.spyOn(db.clinica, 'findFirst');

    esperarExito(await api().get('/api/public/etiquetas'));

    expect(espia).not.toHaveBeenCalled();
  });
});
