jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración de las rutas PÚBLICAS de clínicas (/api/public/clinicas/*) sobre la app completa con el
// Prisma falso en memoria: búsqueda por slug, veterinarios y clínicas cercanas (caja + Haversine).
// Son rutas sin autenticación: solo se ve lo ACTIVO y nunca coordenadas ni estado salvo en "cercanas".

const crypto = require('crypto');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarExito, esperarError, noFiltraPassword } = require('../helpers/http');
const { crearEscenario } = require('../helpers/escenario');
const { crearClinica, crearClinicaEn, crearClinicaEspecialidad, crearUsuario, crearServicio } = require('../helpers/factories');
const { haversineKm } = require('../../src/modules/clinicas/clinica.rules');

let esc;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
});

// --- utilidades locales -------------------------------------------------------------------

const RUTA = '/api/public/clinicas';
const PUNTOS = {
  limaMiraflores: [-12.1219, -77.0297], // = Clínica Norte (A)
  limaCentro: [-12.0464, -77.0428],
  cuscoPlaza: [-13.5167, -71.9788], // B está a ~2.1 km
};

const pedir = (ruta) => api().get(ruta);
const cercanas = (params) => pedir(`${RUTA}/cercanas?${new URLSearchParams(params).toString()}`);
const desde = ([lat, lng], extra = {}) => ({ lat: String(lat), lng: String(lng), ...extra });
const nombres = (data) => data.map((c) => c.nombre);
const campos = (error) => error.details.map((d) => d.campo);
const idInexistente = () => crypto.randomUUID();
const silenciarConsola = () => jest.spyOn(console, 'error').mockImplementation(() => {});

const CAMPOS_PUBLICOS = ['colorPrimario', 'colorSecundario', 'direccion', 'id', 'logoArchivoUrl', 'logoUrl', 'nombre', 'plantilla', 'slug', 'telefono'];
const CAMPOS_FICHA = [...CAMPOS_PUBLICOS, 'especialidades'].sort();
const CAMPOS_CERCANA = [...CAMPOS_PUBLICOS, 'distanciaKm', 'latitud', 'longitud'].sort();

// =============================================================================================
// GET /public/clinicas/{slug}
// =============================================================================================
describe('GET /api/public/clinicas/{slug}', () => {
  it('clínica activa: 200 con los 10 campos públicos y sus especialidades (sin estado ni coordenadas)', async () => {
    const res = await pedir(`${RUTA}/clinica-norte`);

    const data = esperarExito(res);
    expect(Object.keys(data).sort()).toEqual(CAMPOS_FICHA);
    expect(data).toEqual({
      id: esc.clinicas.A.id,
      nombre: 'Clínica Norte',
      slug: 'clinica-norte',
      direccion: esc.clinicas.A.direccion,
      telefono: null,
      logoUrl: null,
      logoArchivoUrl: null,
      plantilla: 'CLASICA',
      colorPrimario: '#0F766E',
      colorSecundario: '#F59E0B',
      especialidades: [],
    });
    expect(res.text).not.toContain('"logoClave"');
    expect(res.text).not.toContain('"estado"');
    expect(res.text).not.toContain('"latitud"');
    noFiltraPassword(res);
  });

  it('especialidades: las claves de SU clínica, en el orden del catálogo, sin las de otra clínica', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'CIRUGIA' });
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'DERMATOLOGIA' });
    crearClinicaEspecialidad(db, esc.clinicas.B.id, { etiqueta: 'ODONTOLOGIA' });

    const a = esperarExito(await pedir(`${RUTA}/clinica-norte`));
    const b = esperarExito(await pedir(`${RUTA}/clinica-sur`));

    expect(a.especialidades).toEqual(['DERMATOLOGIA', 'CIRUGIA']); // orden del catálogo, no el de inserción
    expect(b.especialidades).toEqual(['ODONTOLOGIA']);
  });

  it('las especialidades NO salen en /cercanas (solo en la ficha pública y en mia)', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'CIRUGIA' });

    const { data } = (await cercanas(desde(PUNTOS.limaMiraflores))).body;

    expect(data.length).toBeGreaterThan(0);
    for (const clinica of data) expect(clinica).not.toHaveProperty('especialidades');
  });

  it('no requiere autenticación y distingue una clínica de otra', async () => {
    const data = esperarExito(await pedir(`${RUTA}/clinica-sur`));

    expect(data).toMatchObject({ id: esc.clinicas.B.id, nombre: 'Clínica Sur', colorPrimario: '#1D4ED8' });
  });

  it('el slug se normaliza a minúsculas: CLINICA-NORTE -> 200', async () => {
    const data = esperarExito(await pedir(`${RUTA}/CLINICA-NORTE`));

    expect(data.id).toBe(esc.clinicas.A.id);
  });

  it('clínica suspendida: 404 CLINICA_NO_ENCONTRADA (no se revela que existe)', async () => {
    esperarError(await pedir(`${RUTA}/clinica-suspendida`), 404, 'CLINICA_NO_ENCONTRADA');
  });

  it('slug inexistente: 404', async () => {
    esperarError(await pedir(`${RUTA}/no-existe`), 404, 'CLINICA_NO_ENCONTRADA');
  });

  it('un UUID cumple el formato de slug: 404 (no es un error de validación)', async () => {
    esperarError(await pedir(`${RUTA}/${idInexistente()}`), 404, 'CLINICA_NO_ENCONTRADA');
  });

  it('"mia" es un slug reservado: responde 404 (no choca con /clinicas/mia)', async () => {
    esperarError(await pedir(`${RUTA}/mia`), 404, 'CLINICA_NO_ENCONTRADA');
  });

  it.each([['a_b'], ['ab'], ['-abc'], ['abc-'], ['a--b']])('slug con formato inválido (%s): 400 con details.slug', async (slug) => {
    const error = esperarError(await pedir(`${RUTA}/${slug}`), 400, 'VALIDATION_ERROR');

    expect(campos(error)).toEqual(['slug']);
  });

  it('un slug de 81 caracteres: 400', async () => {
    esperarError(await pedir(`${RUTA}/${'a'.repeat(81)}`), 400, 'VALIDATION_ERROR');
  });

  it('error inesperado de la BD: 500 sin filtrar detalles', async () => {
    silenciarConsola();
    db.$failNext('clinica', 'findFirst', new Error('boom'));

    const res = await pedir(`${RUTA}/clinica-norte`);

    esperarError(res, 500, 'ERROR_INTERNO');
    expect(res.text).not.toContain('boom');
  });
});

// =============================================================================================
// GET /public/clinicas/{clinicaId}/veterinarios
// =============================================================================================
describe('GET /api/public/clinicas/{clinicaId}/veterinarios', () => {
  it('clínica A: solo los veterinarios activos, ordenados por nombre, con {id, nombre}', async () => {
    const res = await pedir(`${RUTA}/${esc.clinicas.A.id}/veterinarios`);

    const data = esperarExito(res);
    expect(data).toEqual([
      { id: esc.usuarios.vetA1.id, nombre: 'Vet A1' },
      { id: esc.usuarios.vetA2.id, nombre: 'Vet A2' },
    ]);
    expect(nombres(data)).not.toContain('Vet A Inactivo');
    expect(nombres(data)).not.toContain('Admin A');
    expect(res.text).not.toContain('vet.a1@vet.test'); // ni email ni demás datos
    noFiltraPassword(res);
  });

  it('el orden es por nombre, no por inserción', async () => {
    crearUsuario(db, 'VETERINARIO', { clinicaId: esc.clinicas.A.id, nombre: 'Aaron' });

    const data = esperarExito(await pedir(`${RUTA}/${esc.clinicas.A.id}/veterinarios`));

    expect(nombres(data)).toEqual(['Aaron', 'Vet A1', 'Vet A2']);
  });

  it('cada clínica solo ve a los suyos', async () => {
    expect(esperarExito(await pedir(`${RUTA}/${esc.clinicas.B.id}/veterinarios`))).toEqual([
      { id: esc.usuarios.vetB1.id, nombre: 'Vet B1' },
    ]);
  });

  it('clínica activa sin veterinarios: lista vacía', async () => {
    const C = crearClinica(db);

    expect(esperarExito(await pedir(`${RUTA}/${C.id}/veterinarios`))).toEqual([]);
  });

  it('clínica suspendida: 404 CLINICA_NO_ENCONTRADA', async () => {
    esperarError(await pedir(`${RUTA}/${esc.clinicas.S.id}/veterinarios`), 404, 'CLINICA_NO_ENCONTRADA');
  });

  it('clínica inexistente: 404', async () => {
    esperarError(await pedir(`${RUTA}/${idInexistente()}/veterinarios`), 404, 'CLINICA_NO_ENCONTRADA');
  });

  it('clinicaId que no es UUID: 400 con details.clinicaId', async () => {
    const error = esperarError(await pedir(`${RUTA}/clinica-norte/veterinarios`), 400, 'VALIDATION_ERROR');

    expect(campos(error)).toEqual(['clinicaId']);
  });

  it('convive con /{clinicaId}/servicios (router público de servicios montado antes)', async () => {
    const data = esperarExito(await pedir(`${RUTA}/${esc.clinicas.A.id}/servicios`));

    expect(nombres(data)).toEqual(['Cirugía', 'Consulta general']);
  });
});

// =============================================================================================
// GET /public/clinicas/cercanas
// =============================================================================================
describe('GET /api/public/clinicas/cercanas', () => {
  describe('radio y distancia', () => {
    it('desde Lima (radio 10): solo A, a distancia 0; ni la suspendida (mismo punto) ni B (Cusco)', async () => {
      const res = await cercanas(desde(PUNTOS.limaMiraflores, { radioKm: 10 }));

      const data = esperarExito(res);
      expect(nombres(data)).toEqual(['Clínica Norte']);
      expect(data[0].distanciaKm).toBe(0);
      expect(nombres(data)).not.toContain('Clínica Suspendida');
      expect(nombres(data)).not.toContain('Clínica Sur');
      expect(res.body.meta).toEqual({ total: 1, radioKm: 10, limite: 50 });
    });

    it('cada elemento trae los campos públicos más latitud, longitud y distanciaKm (nada más)', async () => {
      const data = esperarExito(await cercanas(desde(PUNTOS.limaMiraflores)));

      expect(Object.keys(data[0]).sort()).toEqual(CAMPOS_CERCANA);
      expect(data[0]).toMatchObject({ id: esc.clinicas.A.id, slug: 'clinica-norte', colorPrimario: '#0F766E' });
    });

    it('latitud y longitud salen como número (no como el texto del Decimal)', async () => {
      const res = await cercanas(desde(PUNTOS.limaMiraflores));

      const [clinica] = esperarExito(res);
      expect(typeof clinica.latitud).toBe('number');
      expect(typeof clinica.longitud).toBe('number');
      expect(clinica.latitud).toBe(-12.1219);
      expect(clinica.longitud).toBe(-77.0297);
      expect(res.text).not.toMatch(/"latitud":"/);
      expect(res.text).not.toMatch(/"longitud":"/);
    });

    it('desde el centro de Lima (radio 10): A a unos 8-9 km, redondeada a 2 decimales y numérica', async () => {
      const data = esperarExito(await cercanas(desde(PUNTOS.limaCentro, { radioKm: 10 })));

      expect(nombres(data)).toEqual(['Clínica Norte']);
      const { distanciaKm } = data[0];
      expect(typeof distanciaKm).toBe('number');
      expect(distanciaKm).toBeGreaterThan(8);
      expect(distanciaKm).toBeLessThan(9);
      expect(Math.round(distanciaKm * 100) / 100).toBe(distanciaKm);
      const exacta = haversineKm(...PUNTOS.limaCentro, -12.1219, -77.0297);
      expect(distanciaKm).toBe(Math.round(exacta * 100) / 100);
    });

    it('con radio 5 desde el centro de Lima: lista vacía (A está a más de 8 km)', async () => {
      const res = await cercanas(desde(PUNTOS.limaCentro, { radioKm: 5 }));

      expect(esperarExito(res)).toEqual([]);
      expect(res.body.meta).toEqual({ total: 0, radioKm: 5, limite: 50 });
    });

    it('desde la plaza de Cusco (radio 10): B a ~2.1 km (y no A, que está a ~570 km)', async () => {
      const data = esperarExito(await cercanas(desde(PUNTOS.cuscoPlaza, { radioKm: 10 })));

      expect(nombres(data)).toEqual(['Clínica Sur']);
      expect(data[0].distanciaKm).toBeGreaterThan(1.8);
      expect(data[0].distanciaKm).toBeLessThan(2.4);
    });

    it('una clínica DENTRO de la caja pero FUERA del círculo se excluye (origen +0.07/+0.07, ~10.9 km)', async () => {
      const [lat, lng] = PUNTOS.limaMiraflores;
      crearClinicaEn(db, lat + 0.07, lng + 0.07, { nombre: 'Esquina' });

      const lejos = esperarExito(await cercanas(desde(PUNTOS.limaMiraflores, { radioKm: 10 })));
      const cerca = esperarExito(await cercanas(desde(PUNTOS.limaMiraflores, { radioKm: 11 })));

      expect(nombres(lejos)).toEqual(['Clínica Norte']);
      expect(nombres(cerca)).toEqual(['Clínica Norte', 'Esquina']);
      expect(cerca[1].distanciaKm).toBeGreaterThan(10);
      expect(cerca[1].distanciaKm).toBeLessThan(11);
    });

    it('el límite del radio es inclusivo: una clínica a EXACTAMENTE radioKm entra', async () => {
      const [lat, lng] = PUNTOS.limaMiraflores;
      const lejana = crearClinicaEn(db, lat + 0.05, lng, { nombre: 'En el borde' });
      const exacta = haversineKm(lat, lng, Number(lejana.latitud), Number(lejana.longitud));
      expect(exacta).toBeGreaterThan(1);
      expect(exacta).toBeLessThan(50);

      const data = esperarExito(await cercanas(desde(PUNTOS.limaMiraflores, { radioKm: exacta })));

      expect(nombres(data)).toEqual(['Clínica Norte', 'En el borde']);
    });

    it('ordena de la más cercana a la más lejana (sin importar el orden de inserción)', async () => {
      const [lat, lng] = PUNTOS.limaMiraflores;
      crearClinicaEn(db, lat + 0.06, lng, { nombre: 'Lejana' });
      crearClinicaEn(db, lat + 0.02, lng, { nombre: 'Media' });
      crearClinicaEn(db, lat + 0.01, lng, { nombre: 'Cercana' });

      const data = esperarExito(await cercanas(desde(PUNTOS.limaMiraflores)));

      expect(nombres(data)).toEqual(['Clínica Norte', 'Cercana', 'Media', 'Lejana']);
      const distancias = data.map((c) => c.distanciaKm);
      expect(distancias).toEqual([...distancias].sort((a, b) => a - b));
    });

    it('empate de distancia: desempata por nombre (localeCompare es, con acentos)', async () => {
      const [lat, lng] = PUNTOS.limaMiraflores;
      crearClinicaEn(db, lat, lng, { nombre: 'Zorro' });
      crearClinicaEn(db, lat, lng, { nombre: 'Águila' });
      crearClinicaEn(db, lat, lng, { nombre: 'Abeja' });

      const data = esperarExito(await cercanas(desde(PUNTOS.limaMiraflores)));

      expect(nombres(data)).toEqual(['Abeja', 'Águila', 'Clínica Norte', 'Zorro']);
      expect(data.every((c) => c.distanciaKm === 0)).toBe(true);
    });

    it('una clínica suspendida cercana nunca aparece', async () => {
      const [lat, lng] = PUNTOS.limaMiraflores;
      crearClinicaEn(db, lat + 0.01, lng, { nombre: 'Cerrada', estado: 'SUSPENDIDA' });

      const data = esperarExito(await cercanas(desde(PUNTOS.limaMiraflores)));

      expect(nombres(data)).toEqual(['Clínica Norte']);
    });

    it('sin autenticación y sin filtrar contraseñas', async () => {
      const res = await cercanas(desde(PUNTOS.limaMiraflores));

      esperarExito(res);
      noFiltraPassword(res);
    });
  });

  describe('radioKm por defecto y límite de resultados', () => {
    it('sin radioKm usa 10 (se refleja en meta)', async () => {
      const res = await cercanas(desde(PUNTOS.limaMiraflores));

      esperarExito(res);
      expect(res.body.meta.radioKm).toBe(10);
    });

    it('55 clínicas en Lima: devuelve las 50 más cercanas, en orden ascendente', async () => {
      const [lat, lng] = PUNTOS.limaMiraflores;
      // Insertadas de la más lejana a la más cercana (+ A en el origen): 56 en total.
      for (let i = 55; i >= 1; i -= 1) crearClinicaEn(db, lat + i * 0.001, lng, { nombre: `Lima ${String(i).padStart(2, '0')}` });

      const res = await cercanas(desde(PUNTOS.limaMiraflores, { radioKm: 10 }));

      const data = esperarExito(res);
      expect(data).toHaveLength(50);
      expect(data[0].nombre).toBe('Clínica Norte');
      expect(data[1].nombre).toBe('Lima 01');
      expect(data[49].nombre).toBe('Lima 49');
      const distancias = data.map((c) => c.distanciaKm);
      expect(distancias).toEqual([...distancias].sort((a, b) => a - b));
      expect(res.body.meta).toEqual({ total: 50, radioKm: 10, limite: 50 });
    });
  });

  describe('filtro por icono', () => {
    it('Stethoscope (consulta activa de A): [A]', async () => {
      const data = esperarExito(await cercanas(desde(PUNTOS.limaMiraflores, { icono: 'Stethoscope' })));

      expect(nombres(data)).toEqual(['Clínica Norte']);
    });

    it('Syringe (la vacuna de A está INACTIVA): []', async () => {
      expect(esperarExito(await cercanas(desde(PUNTOS.limaMiraflores, { icono: 'Syringe' })))).toEqual([]);
    });

    it('un icono que ninguna clínica del radio ofrece: [] (consultando los servicios)', async () => {
      const buscar = jest.spyOn(db.servicio, 'findMany');

      const res = await cercanas(desde(PUNTOS.limaMiraflores, { icono: 'Dog' }));

      expect(esperarExito(res)).toEqual([]);
      expect(buscar).toHaveBeenCalledTimes(1);
      expect(buscar.mock.calls[0][0].where).toEqual({
        clinicaId: { in: [esc.clinicas.A.id] },
        activo: true,
        nombreIcono: 'Dog',
      });
    });

    it('sin clínicas en la caja: [] SIN consultar los servicios', async () => {
      const buscar = jest.spyOn(db.servicio, 'findMany');

      const res = await cercanas(desde([0, 0], { icono: 'Dog' }));

      expect(esperarExito(res)).toEqual([]);
      expect(buscar).not.toHaveBeenCalled();
    });

    it('sin icono no se consultan los servicios', async () => {
      const buscar = jest.spyOn(db.servicio, 'findMany');

      esperarExito(await cercanas(desde(PUNTOS.limaMiraflores)));

      expect(buscar).not.toHaveBeenCalled();
    });

    it('desde Cusco con Scissors (peluquería de B): [B]; desde Lima con Scissors: []', async () => {
      expect(nombres(esperarExito(await cercanas(desde(PUNTOS.cuscoPlaza, { icono: 'Scissors' }))))).toEqual(['Clínica Sur']);
      expect(esperarExito(await cercanas(desde(PUNTOS.limaMiraflores, { icono: 'Scissors' })))).toEqual([]);
    });

    it('el filtro de icono va ANTES del límite: una clínica lejana con el icono no la tapan 50 cercanas sin él', async () => {
      const [lat, lng] = PUNTOS.limaMiraflores;
      for (let i = 1; i <= 50; i += 1) crearClinicaEn(db, lat, lng, { nombre: `Cercana ${String(i).padStart(2, '0')}` });
      const lejana = crearClinicaEn(db, lat + 0.05, lng, { nombre: 'Lejana con Pill' });
      crearServicio(db, lejana.id, { nombre: 'Farmacia', nombreIcono: 'Pill' });

      const sinFiltro = esperarExito(await cercanas(desde(PUNTOS.limaMiraflores, { radioKm: 10 })));
      const conFiltro = esperarExito(await cercanas(desde(PUNTOS.limaMiraflores, { radioKm: 10, icono: 'Pill' })));

      expect(sinFiltro).toHaveLength(50);
      expect(nombres(sinFiltro)).not.toContain('Lejana con Pill');
      expect(nombres(conFiltro)).toEqual(['Lejana con Pill']);
    });

    it('icono fuera de la lista blanca: 400 con details.icono', async () => {
      const error = esperarError(await cercanas(desde(PUNTOS.limaMiraflores, { icono: 'Unicornio' })), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(['icono']);
    });
  });

  describe('antimeridiano y polos', () => {
    it('antimeridiano: clínica en (0, 179.95), búsqueda desde (0, -179.95) radio 20: hallada a ~11.1 km', async () => {
      crearClinicaEn(db, 0, 179.95, { nombre: 'Fiyi' });

      const data = esperarExito(await cercanas({ lat: '0', lng: '-179.95', radioKm: '20' }));

      expect(nombres(data)).toEqual(['Fiyi']);
      expect(data[0].distanciaKm).toBeGreaterThan(11);
      expect(data[0].distanciaKm).toBeLessThan(11.3);
    });

    it('antimeridiano: una clínica lejana en longitud sigue excluida por el filtro fino', async () => {
      crearClinicaEn(db, 0, 170, { nombre: 'Lejos del meridiano' });

      expect(esperarExito(await cercanas({ lat: '0', lng: '-179.95', radioKm: '20' }))).toEqual([]);
    });

    it('polo: clínica en (89.95, 10), búsqueda desde (89.9, -170) radio 50: hallada (~16.7 km por encima del polo)', async () => {
      crearClinicaEn(db, 89.95, 10, { nombre: 'Polar' });

      const data = esperarExito(await cercanas({ lat: '89.9', lng: '-170', radioKm: '50' }));

      expect(nombres(data)).toEqual(['Polar']);
      expect(data[0].distanciaKm).toBeGreaterThan(16);
      expect(data[0].distanciaKm).toBeLessThan(17.5);
    });

    it('polo sur: la caja se recorta en -90 y encuentra la clínica', async () => {
      crearClinicaEn(db, -89.95, 100, { nombre: 'Antártida' });

      const data = esperarExito(await cercanas({ lat: '-89.9', lng: '-80', radioKm: '50' }));

      expect(nombres(data)).toEqual(['Antártida']);
    });
  });

  describe('validación de la query', () => {
    it.each([
      ['lat 91', { lat: '91', lng: '0' }, 'lat'],
      ['lat -91', { lat: '-91', lng: '0' }, 'lat'],
      ['lng -181', { lat: '0', lng: '-181' }, 'lng'],
      ['lng 181', { lat: '0', lng: '181' }, 'lng'],
      ['radioKm 0', { lat: '0', lng: '0', radioKm: '0' }, 'radioKm'],
      ['radioKm 51', { lat: '0', lng: '0', radioKm: '51' }, 'radioKm'],
      ['radioKm vacío', { lat: '0', lng: '0', radioKm: '' }, 'radioKm'],
      ['radioKm abc', { lat: '0', lng: '0', radioKm: 'abc' }, 'radioKm'],
      ['lat ausente', { lng: '0' }, 'lat'],
      ['lng ausente', { lat: '0' }, 'lng'],
      ['lat vacío', { lat: '', lng: '0' }, 'lat'],
      ['lat abc', { lat: 'abc', lng: '0' }, 'lat'],
      ['lat solo espacios', { lat: '   ', lng: '0' }, 'lat'],
    ])('%s: 400 VALIDATION_ERROR con el campo en details', async (_nombre, params, campo) => {
      const error = esperarError(await cercanas(params), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toContain(campo);
    });

    it('sin ningún parámetro: 400 con lat y lng', async () => {
      const error = esperarError(await pedir(`${RUTA}/cercanas`), 400, 'VALIDATION_ERROR');

      expect(campos(error).sort()).toEqual(['lat', 'lng']);
    });

    it('los extremos válidos (lat 90, lng 180, radioKm 1 y 50) no dan error', async () => {
      esperarExito(await cercanas({ lat: '90', lng: '180', radioKm: '50' }));
      esperarExito(await cercanas({ lat: '-90', lng: '-180', radioKm: '1' }));
    });

    it('"cercanas" no se interpreta como slug (el orden de rutas importa)', async () => {
      const res = await pedir(`${RUTA}/cercanas`);

      // Si '/:slug' se declarara antes, esto sería 404 CLINICA_NO_ENCONTRADA.
      esperarError(res, 400, 'VALIDATION_ERROR');
    });
  });

  it('error inesperado de la BD: 500', async () => {
    silenciarConsola();
    db.$failNext('clinica', 'findMany', new Error('boom'));

    esperarError(await cercanas(desde(PUNTOS.limaMiraflores)), 500, 'ERROR_INTERNO');
  });
});
