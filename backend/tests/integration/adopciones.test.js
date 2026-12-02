jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración del módulo ADOPCIONES (mascotas en adopción y sus fotos) sobre la app completa con el Prisma falso y el
// almacenamiento en MEMORIA: CRUD del personal (ADMIN_CLINICA y VETERINARIO), fotos (magic bytes, 1 MiB, tope de 4,
// orden y portada), aislamiento entre clínicas (404) y el listado/detalle/fotos públicos (solo abiertas de clínicas activas).

const crypto = require('crypto');
const db = require('../../src/config/prisma');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { espiarErrores } = require('../helpers/logs');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearMascotaAdopcion, crearFotoAdopcion, crearSolicitudAdopcion, crearClinicaEn } = require('../helpers/factories');
const { PNG_VALIDO, JPEG_VALIDO, WEBP_VALIDO, SVG, GIF, TEXTO, pngDeTamano } = require('../helpers/imagenes');
const { obtenerAlmacen } = require('../../src/storage');

const almacen = obtenerAlmacen();
let esc;
beforeEach(() => {
  db.$reset();
  almacen.vaciar();
  esc = crearEscenario(db);
});

const RUTA = '/api/adopciones';
const PUBLICA = '/api/public/adopciones';

function pedir(metodo, ruta, quien, body) {
  let req = api()[metodo.toLowerCase()](ruta);
  if (quien) req = req.set('Authorization', bearer(quien));
  return body === undefined ? req : req.send(body);
}

function subir(id, quien, { campo = 'foto', contenido = PNG_VALIDO, tipo = 'image/png' } = {}) {
  let req = api().post(`${RUTA}/${id}/fotos`);
  if (quien) req = req.set('Authorization', bearer(quien));
  return req.attach(campo, contenido, { filename: 'x.png', contentType: tipo });
}

const mascotas = () => db.$tabla('mascotaAdopcion');
const filaDe = (id) => mascotas().find((m) => m.id === id);
const fotosDe = (id) => db.$tabla('fotoAdopcion').filter((f) => f.mascotaAdopcionId === id).sort((a, b) => a.orden - b.orden);
const nombres = (data) => data.map((m) => m.nombre);
const campos = (error) => error.details.map((d) => d.campo);
const idInexistente = () => crypto.randomUUID();
const PERSONAL = [['ADMIN_CLINICA', 'adminA'], ['VETERINARIO', 'vetA1']];

const NUEVA = Object.freeze({
  nombre: 'Luna',
  especie: 'PERRO',
  sexo: 'HEMBRA',
  edadMeses: 18,
  tamano: 'MEDIANO',
  descripcion: 'Cariñosa y juguetona, busca un hogar con patio.',
});

describe('POST /api/adopciones', () => {
  it.each(PERSONAL)('%s publica una mascota en SU clínica (201); la clínica sale del token', async (_r, clave) => {
    const res = await pedir('POST', RUTA, esc.usuarios[clave], { ...NUEVA, raza: 'Mestiza', vacunado: true, caracter: 'Tranquila' });
    const dato = esperarExito(res, 201);
    expect(dato).toMatchObject({
      ...NUEVA,
      clinicaId: esc.clinicas.A.id,
      raza: 'Mestiza',
      vacunado: true,
      esterilizado: false,
      estado: 'DISPONIBLE',
      adoptadaEn: null,
      estadoSalud: null,
      caracter: 'Tranquila',
      especieNombre: 'Perro',
      fotos: [],
      portadaUrl: null,
      solicitudesPendientes: 0,
    });
    expect(filaDe(dato.id)).toMatchObject({ clinicaId: esc.clinicas.A.id, estado: 'DISPONIBLE' });
  });

  it('textos vacíos opcionales se guardan como null; los booleanos valen false por defecto', async () => {
    const dato = esperarExito(await pedir('POST', RUTA, esc.usuarios.adminA, { ...NUEVA, raza: '', estadoSalud: '', caracter: null }), 201);
    expect(dato).toMatchObject({ raza: null, estadoSalud: null, caracter: null, vacunado: false, esterilizado: false });
  });

  it.each([
    ['sin nombre', { ...NUEVA, nombre: undefined }, 'nombre'],
    ['nombre de 1 carácter', { ...NUEVA, nombre: 'A' }, 'nombre'],
    ['especie desconocida', { ...NUEVA, especie: 'DRAGON' }, 'especie'],
    ['sexo desconocido', { ...NUEVA, sexo: 'X' }, 'sexo'],
    ['tamaño desconocido', { ...NUEVA, tamano: 'ENORME' }, 'tamano'],
    ['edad negativa', { ...NUEVA, edadMeses: -1 }, 'edadMeses'],
    ['edad mayor que 360', { ...NUEVA, edadMeses: 361 }, 'edadMeses'],
    ['edad decimal', { ...NUEVA, edadMeses: 1.5 }, 'edadMeses'],
    ['descripción de 9 caracteres', { ...NUEVA, descripcion: 'corta' }, 'descripcion'],
    ['descripción de 2001 caracteres', { ...NUEVA, descripcion: 'a'.repeat(2001) }, 'descripcion'],
    ['salud de 501 caracteres', { ...NUEVA, estadoSalud: 'a'.repeat(501) }, 'estadoSalud'],
    ['clinicaId en el cuerpo', { ...NUEVA, clinicaId: crypto.randomUUID() }, 'clinicaId'],
    ['estado en el cuerpo (ADOPTADA solo al aprobar)', { ...NUEVA, estado: 'ADOPTADA' }, 'estado'],
    ['adoptadaEn en el cuerpo', { ...NUEVA, adoptadaEn: '2030-01-01T00:00:00Z' }, 'adoptadaEn'],
  ])('%s -> 400 VALIDATION_ERROR y no se crea nada', async (_n, cuerpo, campo) => {
    const error = esperarError(await pedir('POST', RUTA, esc.usuarios.adminA, cuerpo), 400, 'VALIDATION_ERROR');
    expect(campos(error)).toContain(campo);
    expect(mascotas()).toHaveLength(0);
  });

  it.each([['CLIENTE', 'cliente1'], ['SUPER_ADMIN', 'superAdmin']])('%s -> 403 ROL_NO_PERMITIDO (aunque el cuerpo sea inválido); sin token -> 401', async (_r, clave) => {
    esperarError(await pedir('POST', RUTA, esc.usuarios[clave], {}), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('POST', RUTA, undefined, NUEVA), 401, 'TOKEN_INVALIDO');
    expect(mascotas()).toHaveLength(0);
  });
});

describe('GET /api/adopciones (panel)', () => {
  it.each(PERSONAL)('%s ve TODAS las de su clínica (también las ADOPTADAS), de la más reciente a la más antigua, con meta', async (_r, clave) => {
    crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Vieja', createdAt: new Date('2030-01-01T10:00:00Z') });
    crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Adoptada', estado: 'ADOPTADA', adoptadaEn: new Date(), createdAt: new Date('2030-03-01T10:00:00Z') });
    crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Nueva', createdAt: new Date('2030-05-01T10:00:00Z') });
    crearMascotaAdopcion(db, esc.clinicas.B.id, { nombre: 'De otra clínica' });
    const res = await pedir('GET', RUTA, esc.usuarios[clave]);
    expect(nombres(esperarExito(res))).toEqual(['Nueva', 'Adoptada', 'Vieja']);
    expect(res.body.meta).toEqual({ total: 3, pagina: 1, limite: 12, paginas: 1 });
  });

  it('trae las fotos ordenadas con su URL, la portada y cuántas solicitudes pendientes tiene; nunca la clave interna', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    const f1 = crearFotoAdopcion(db, m.id, { orden: 1, archivo: true });
    const f0 = crearFotoAdopcion(db, m.id, { orden: 0, archivo: true });
    crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
    crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente2.id, { estado: 'RECHAZADA', motivoRechazo: 'No cumple los requisitos' });
    const res = await pedir('GET', RUTA, esc.usuarios.adminA);
    const [dato] = esperarExito(res);
    expect(dato.fotos.map((f) => f.id)).toEqual([f0.id, f1.id]);
    expect(dato.fotos[0].url).toMatch(new RegExp(`^/public/adopciones/${m.id}/fotos/${f0.id}\\?v=[0-9a-f]{8}$`));
    expect(dato.portadaUrl).toBe(dato.fotos[0].url);
    expect(dato.solicitudesPendientes).toBe(1);
    expect(res.text).not.toContain(f0.clave);
    expect(res.text).not.toContain('"clave"');
  });

  it('filtros por estado y especie, y paginación', async () => {
    for (const [nombre, estado, especie] of [['A', 'DISPONIBLE', 'PERRO'], ['B', 'EN_PROCESO', 'GATO'], ['C', 'ADOPTADA', 'PERRO'], ['D', 'DISPONIBLE', 'GATO']]) {
      crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre, estado, especie, createdAt: new Date(`2030-0${'ABCD'.indexOf(nombre) + 1}-01T00:00:00Z`) });
    }
    const ver = async (q) => nombres(esperarExito(await pedir('GET', `${RUTA}?${q}`, esc.usuarios.adminA)));
    expect(await ver('estado=ADOPTADA')).toEqual(['C']);
    expect(await ver('especie=GATO')).toEqual(['D', 'B']);
    expect(await ver('estado=DISPONIBLE&especie=GATO')).toEqual(['D']);
    expect(await ver('limite=2&pagina=2')).toEqual(['B', 'A']);
  });

  it.each([
    ['estado desconocido', 'estado=VOLANDO'],
    ['especie desconocida', 'especie=DRAGON'],
    ['limite 51', 'limite=51'],
    ['parámetro desconocido', 'clinicaId=x'],
  ])('%s -> 400', async (_n, q) => {
    esperarError(await pedir('GET', `${RUTA}?${q}`, esc.usuarios.adminA), 400, 'VALIDATION_ERROR');
  });

  it.each([['CLIENTE', 'cliente1'], ['SUPER_ADMIN', 'superAdmin']])('%s -> 403', async (_r, clave) => {
    esperarError(await pedir('GET', RUTA, esc.usuarios[clave]), 403, 'ROL_NO_PERMITIDO');
  });

  it('GET /:id: ficha completa; de otra clínica o inexistente -> 404 MASCOTA_ADOPCION_NO_ENCONTRADA; id inválido -> 400', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id, { estadoSalud: 'Sana' });
    const ajena = crearMascotaAdopcion(db, esc.clinicas.B.id);
    expect(esperarExito(await pedir('GET', `${RUTA}/${m.id}`, esc.usuarios.vetA2))).toMatchObject({ id: m.id, estadoSalud: 'Sana', clinicaId: esc.clinicas.A.id });
    esperarError(await pedir('GET', `${RUTA}/${ajena.id}`, esc.usuarios.adminA), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
    esperarError(await pedir('GET', `${RUTA}/${idInexistente()}`, esc.usuarios.adminA), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
    esperarError(await pedir('GET', `${RUTA}/no-es-uuid`, esc.usuarios.adminA), 400, 'VALIDATION_ERROR');
  });
});

describe('PATCH /api/adopciones/:id', () => {
  it.each(PERSONAL)('%s cambia solo los campos enviados y deja el resto intacto', async (_r, clave) => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Vieja', raza: 'X', edadMeses: 5 });
    const dato = esperarExito(await pedir('PATCH', `${RUTA}/${m.id}`, esc.usuarios[clave], { edadMeses: 6, vacunado: true, esterilizado: true }));
    expect(dato).toMatchObject({ nombre: 'Vieja', raza: 'X', edadMeses: 6, vacunado: true, esterilizado: true });
  });

  it('raza, salud y carácter: null o vacío los borra', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id, { raza: 'X', estadoSalud: 'Y', caracter: 'Z' });
    const dato = esperarExito(await pedir('PATCH', `${RUTA}/${m.id}`, esc.usuarios.adminA, { raza: null, estadoSalud: '', caracter: null }));
    expect(dato).toMatchObject({ raza: null, estadoSalud: null, caracter: null });
  });

  it('el estado alterna DISPONIBLE <-> EN_PROCESO', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    expect(esperarExito(await pedir('PATCH', `${RUTA}/${m.id}`, esc.usuarios.vetA1, { estado: 'EN_PROCESO' })).estado).toBe('EN_PROCESO');
    expect(esperarExito(await pedir('PATCH', `${RUTA}/${m.id}`, esc.usuarios.vetA1, { estado: 'DISPONIBLE' })).estado).toBe('DISPONIBLE');
  });

  it('ADOPTADA no se fija a mano (400) y una mascota ya ADOPTADA no cambia de estado (409 MASCOTA_NO_DISPONIBLE), pero sí otros campos', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    esperarError(await pedir('PATCH', `${RUTA}/${m.id}`, esc.usuarios.adminA, { estado: 'ADOPTADA' }), 400, 'VALIDATION_ERROR');
    await db.mascotaAdopcion.updateMany({ where: { id: m.id }, data: { estado: 'ADOPTADA', adoptadaEn: new Date() } });
    esperarError(await pedir('PATCH', `${RUTA}/${m.id}`, esc.usuarios.adminA, { estado: 'DISPONIBLE' }), 409, 'MASCOTA_NO_DISPONIBLE');
    expect(filaDe(m.id).estado).toBe('ADOPTADA');
    expect(esperarExito(await pedir('PATCH', `${RUTA}/${m.id}`, esc.usuarios.adminA, { descripcion: 'Descripción corregida a posteriori' })).descripcion).toContain('corregida');
  });

  it('si se adopta justo entre la lectura y la escritura, el cambio de estado no la pisa (409)', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    const real = db.mascotaAdopcion.updateMany.bind(db.mascotaAdopcion);
    jest.spyOn(db.mascotaAdopcion, 'updateMany').mockImplementationOnce(async (args) => {
      await real({ where: { id: m.id }, data: { estado: 'ADOPTADA' } }); // otra petición aprueba una solicitud
      return real(args);
    });
    esperarError(await pedir('PATCH', `${RUTA}/${m.id}`, esc.usuarios.adminA, { estado: 'EN_PROCESO' }), 409, 'MASCOTA_NO_DISPONIBLE');
    expect(filaDe(m.id).estado).toBe('ADOPTADA');
  });

  it('si la mascota desaparece justo antes de actualizar -> 404', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    jest.spyOn(db.mascotaAdopcion, 'updateMany').mockImplementationOnce(async () => {
      await db.mascotaAdopcion.deleteMany({ where: { id: m.id } });
      return { count: 0 };
    });
    esperarError(await pedir('PATCH', `${RUTA}/${m.id}`, esc.usuarios.adminA, { nombre: 'Nuevo nombre' }), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
  });

  it('de otra clínica -> 404 y la fila ajena queda intacta', async () => {
    const ajena = crearMascotaAdopcion(db, esc.clinicas.B.id, { nombre: 'Ajena' });
    esperarError(await pedir('PATCH', `${RUTA}/${ajena.id}`, esc.usuarios.adminA, { nombre: 'Robada' }), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
    expect(filaDe(ajena.id).nombre).toBe('Ajena');
  });

  it.each([
    ['cuerpo vacío', {}],
    ['campo desconocido', { clinicaId: crypto.randomUUID() }],
    ['adoptadaEn', { adoptadaEn: '2030-01-01T00:00:00Z' }],
    ['edad inválida', { edadMeses: 400 }],
    ['nombre null', { nombre: null }],
  ])('%s -> 400 VALIDATION_ERROR', async (_n, cuerpo) => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    esperarError(await pedir('PATCH', `${RUTA}/${m.id}`, esc.usuarios.adminA, cuerpo), 400, 'VALIDATION_ERROR');
  });

  it('CLIENTE -> 403 aunque el id sea inválido', async () => {
    esperarError(await pedir('PATCH', `${RUTA}/no-es-uuid`, esc.usuarios.cliente1, {}), 403, 'ROL_NO_PERMITIDO');
  });
});

describe('DELETE /api/adopciones/:id', () => {
  it.each(PERSONAL)('%s borra una mascota sin solicitudes (204) con sus fotos (filas y archivos)', async (_r, clave) => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    await subir(m.id, esc.usuarios.adminA);
    await subir(m.id, esc.usuarios.adminA, { contenido: JPEG_VALIDO, tipo: 'image/jpeg' });
    expect(almacen.tamano()).toBe(2);
    esperarExito(await pedir('DELETE', `${RUTA}/${m.id}`, esc.usuarios[clave]), 204);
    expect(mascotas()).toHaveLength(0);
    expect(db.$tabla('fotoAdopcion')).toHaveLength(0);
    expect(almacen.tamano()).toBe(0);
  });

  it('con solicitudes (de cualquier estado) -> 409 MASCOTA_CON_SOLICITUDES y no se borra nada', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id, { estado: 'ADOPTADA' });
    await subir(m.id, esc.usuarios.adminA);
    crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id, { estado: 'APROBADA' });
    esperarError(await pedir('DELETE', `${RUTA}/${m.id}`, esc.usuarios.adminA), 409, 'MASCOTA_CON_SOLICITUDES');
    expect(mascotas()).toHaveLength(1);
    expect(fotosDe(m.id)).toHaveLength(1);
    expect(almacen.tamano()).toBe(1);
  });

  it('otra clínica / inexistente -> 404; CLIENTE -> 403', async () => {
    const ajena = crearMascotaAdopcion(db, esc.clinicas.B.id);
    esperarError(await pedir('DELETE', `${RUTA}/${ajena.id}`, esc.usuarios.adminA), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
    esperarError(await pedir('DELETE', `${RUTA}/${idInexistente()}`, esc.usuarios.adminA), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
    esperarError(await pedir('DELETE', `${RUTA}/${ajena.id}`, esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
    expect(mascotas()).toHaveLength(1);
  });

  it('toma el candado de la mascota; si desaparece entre la lectura y el borrado -> 404; un fallo al borrar un archivo no rompe', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    await subir(m.id, esc.usuarios.adminA);
    const errores = espiarErrores();
    jest.spyOn(almacen, 'eliminar').mockRejectedValueOnce(new Error('disco'));
    esperarExito(await pedir('DELETE', `${RUTA}/${m.id}`, esc.usuarios.adminA), 204);
    expect(errores).toHaveBeenCalled();
    expect(db.$calls.queryRaw.some((c) => c.values[0] === `adopcion:${m.id}`)).toBe(true);

    const otra = crearMascotaAdopcion(db, esc.clinicas.A.id);
    jest.spyOn(db.mascotaAdopcion, 'deleteMany').mockImplementationOnce(async () => ({ count: 0 }));
    esperarError(await pedir('DELETE', `${RUTA}/${otra.id}`, esc.usuarios.adminA), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
  });
});

describe('fotos de la mascota', () => {
  it.each([
    ['PNG', PNG_VALIDO, 'image/png'],
    ['JPEG', JPEG_VALIDO, 'image/jpeg'],
    ['WebP', WEBP_VALIDO, 'image/webp'],
  ])('sube un %s (200): la primera es la portada y la clave nunca sale', async (_n, contenido, mime) => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    const res = await subir(m.id, esc.usuarios.vetA1, { contenido, tipo: mime });
    const dato = esperarExito(res);
    expect(dato.fotos).toHaveLength(1);
    expect(dato.fotos[0]).toMatchObject({ orden: 0 });
    expect(dato.portadaUrl).toBe(dato.fotos[0].url);
    expect(fotosDe(m.id)[0].clave).toMatch(/^adopciones\/[0-9a-f-]{36}\.(png|jpg|webp)$/);
    expect(res.text).not.toContain(fotosDe(m.id)[0].clave);
    expect((await almacen.leer(fotosDe(m.id)[0].clave)).mime).toBe(mime);
  });

  it('las siguientes se añaden al final (orden 1, 2, 3) y la quinta -> 409 LIMITE_FOTOS sin dejar archivo huérfano', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    for (let i = 0; i < 4; i += 1) esperarExito(await subir(m.id, esc.usuarios.adminA));
    expect(fotosDe(m.id).map((f) => f.orden)).toEqual([0, 1, 2, 3]);
    esperarError(await subir(m.id, esc.usuarios.adminA), 409, 'LIMITE_FOTOS');
    expect(fotosDe(m.id)).toHaveLength(4);
    expect(almacen.tamano()).toBe(4);
  });

  it('el tipo se decide por los bytes: se ignoran el nombre y el tipo declarado; SVG, GIF y texto -> 415', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    esperarExito(await subir(m.id, esc.usuarios.adminA, { contenido: JPEG_VALIDO, tipo: 'image/svg+xml' }));
    for (const contenido of [SVG, GIF, TEXTO]) {
      esperarError(await subir(m.id, esc.usuarios.adminA, { contenido }), 415, 'TIPO_ARCHIVO_NO_PERMITIDO');
    }
    expect(almacen.tamano()).toBe(1);
  });

  it('más de 1 MiB -> 413; campo equivocado o sin archivo -> 400; exactamente 1 MiB pasa', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    esperarError(await subir(m.id, esc.usuarios.adminA, { contenido: pngDeTamano(1024 * 1024 + 1) }), 413, 'ARCHIVO_DEMASIADO_GRANDE');
    esperarError(await subir(m.id, esc.usuarios.adminA, { campo: 'imagen' }), 400, 'VALIDATION_ERROR');
    esperarError(await pedir('POST', `${RUTA}/${m.id}/fotos`, esc.usuarios.adminA, {}), 400, 'ARCHIVO_REQUERIDO');
    expect(almacen.tamano()).toBe(0);
    esperarExito(await subir(m.id, esc.usuarios.adminA, { contenido: pngDeTamano(1024 * 1024) }));
  });

  it('mascota de otra clínica / inexistente -> 404 sin dejar archivos; CLIENTE -> 403 antes de leer el archivo; sin token -> 401', async () => {
    const ajena = crearMascotaAdopcion(db, esc.clinicas.B.id);
    esperarError(await subir(ajena.id, esc.usuarios.adminA), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
    esperarError(await subir(idInexistente(), esc.usuarios.adminA), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
    esperarError(await subir(ajena.id, esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
    esperarError(await subir(ajena.id), 401, 'TOKEN_INVALIDO');
    expect(almacen.tamano()).toBe(0);
  });

  it('si la BD falla al registrar la foto, el archivo se elimina (500) y no queda fila', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    espiarErrores();
    db.$failNext('fotoAdopcion', 'create', new Error('boom'));
    esperarError(await subir(m.id, esc.usuarios.adminA), 500, 'ERROR_INTERNO');
    expect(almacen.tamano()).toBe(0);
    expect(fotosDe(m.id)).toHaveLength(0);
  });

  it('si la mascota desaparece entre la lectura y la transacción -> 404 y sin huérfanos', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    const real = db.mascotaAdopcion.findFirst.bind(db.mascotaAdopcion);
    let llamadas = 0;
    jest.spyOn(db.mascotaAdopcion, 'findFirst').mockImplementation(async (args) => {
      llamadas += 1;
      return llamadas === 1 ? real(args) : null; // la 1.ª lectura (fuera de la transacción) la ve; la de dentro ya no
    });
    esperarError(await subir(m.id, esc.usuarios.adminA), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
    expect(almacen.tamano()).toBe(0);
  });

  it('toma el candado de la mascota al subir', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    await subir(m.id, esc.usuarios.adminA);
    expect(db.$calls.queryRaw.some((c) => c.sql.includes('pg_advisory_xact_lock') && c.values[0] === `adopcion:${m.id}`)).toBe(true);
  });

  describe('DELETE /:id/fotos/:fotoId', () => {
    it('borra la foto (fila y archivo) y renumera: la siguiente pasa a portada', async () => {
      const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
      for (let i = 0; i < 3; i += 1) await subir(m.id, esc.usuarios.adminA);
      const [f0, f1, f2] = fotosDe(m.id);
      const dato = esperarExito(await pedir('DELETE', `${RUTA}/${m.id}/fotos/${f0.id}`, esc.usuarios.vetA1));
      expect(dato.fotos.map((f) => [f.id, f.orden])).toEqual([[f1.id, 0], [f2.id, 1]]);
      expect(dato.portadaUrl).toBe(dato.fotos[0].url);
      expect(almacen.tamano()).toBe(2);
      expect(await almacen.leer(f0.clave)).toBeNull();
    });

    it('borrar la última foto deja la mascota sin portada; foto de otra mascota o inexistente -> 404 FOTO_NO_ENCONTRADA', async () => {
      const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
      const otra = crearMascotaAdopcion(db, esc.clinicas.A.id);
      await subir(m.id, esc.usuarios.adminA);
      await subir(otra.id, esc.usuarios.adminA);
      const [fotoDeOtra] = fotosDe(otra.id);
      esperarError(await pedir('DELETE', `${RUTA}/${m.id}/fotos/${fotoDeOtra.id}`, esc.usuarios.adminA), 404, 'FOTO_NO_ENCONTRADA');
      esperarError(await pedir('DELETE', `${RUTA}/${m.id}/fotos/${idInexistente()}`, esc.usuarios.adminA), 404, 'FOTO_NO_ENCONTRADA');
      const [propia] = fotosDe(m.id);
      const dato = esperarExito(await pedir('DELETE', `${RUTA}/${m.id}/fotos/${propia.id}`, esc.usuarios.adminA));
      expect(dato).toMatchObject({ fotos: [], portadaUrl: null });
      expect(fotosDe(otra.id)).toHaveLength(1);
    });

    it('mascota de otra clínica -> 404; CLIENTE -> 403; ids inválidos -> 400; un fallo al borrar el archivo no rompe', async () => {
      const ajena = crearMascotaAdopcion(db, esc.clinicas.B.id);
      const f = crearFotoAdopcion(db, ajena.id, { archivo: true });
      esperarError(await pedir('DELETE', `${RUTA}/${ajena.id}/fotos/${f.id}`, esc.usuarios.adminA), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
      esperarError(await pedir('DELETE', `${RUTA}/${ajena.id}/fotos/${f.id}`, esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
      esperarError(await pedir('DELETE', `${RUTA}/${ajena.id}/fotos/no-es-uuid`, esc.usuarios.adminB), 400, 'VALIDATION_ERROR');
      expect(fotosDe(ajena.id)).toHaveLength(1);
      const errores = espiarErrores();
      jest.spyOn(almacen, 'eliminar').mockRejectedValueOnce(new Error('disco'));
      esperarExito(await pedir('DELETE', `${RUTA}/${ajena.id}/fotos/${f.id}`, esc.usuarios.adminB));
      expect(errores).toHaveBeenCalled();
    });
  });

  describe('PUT /:id/fotos/orden', () => {
    async function conTresFotos() {
      const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
      for (let i = 0; i < 3; i += 1) await subir(m.id, esc.usuarios.adminA);
      return { m, fotos: fotosDe(m.id) };
    }

    it('reordena con la lista completa; la primera pasa a portada («elegir portada»)', async () => {
      const { m, fotos } = await conTresFotos();
      const [a, b, c] = fotos;
      const dato = esperarExito(await pedir('PUT', `${RUTA}/${m.id}/fotos/orden`, esc.usuarios.vetA1, { fotoIds: [c.id, a.id, b.id] }));
      expect(dato.fotos.map((f) => [f.id, f.orden])).toEqual([[c.id, 0], [a.id, 1], [b.id, 2]]);
      expect(dato.portadaUrl).toBe(dato.fotos[0].url);
      expect(fotosDe(m.id).map((f) => f.id)).toEqual([c.id, a.id, b.id]);
    });

    it.each([
      ['falta una foto', (f) => [f[0].id, f[1].id]],
      ['sobra una foto ajena', (f) => [...f.map((x) => x.id), crypto.randomUUID()]],
      ['una foto de otra mascota', (f) => [f[0].id, f[1].id, crypto.randomUUID()]],
    ])('%s -> 400 con el campo fotoIds y no cambia nada', async (_n, construir) => {
      const { m, fotos } = await conTresFotos();
      const antes = fotosDe(m.id).map((f) => [f.id, f.orden]);
      const error = esperarError(await pedir('PUT', `${RUTA}/${m.id}/fotos/orden`, esc.usuarios.adminA, { fotoIds: construir(fotos) }), 400, 'VALIDATION_ERROR');
      expect(campos(error)).toContain('fotoIds');
      expect(fotosDe(m.id).map((f) => [f.id, f.orden])).toEqual(antes);
    });

    it('repetidas, vacía, no UUID, más de 4 o campos extra -> 400', async () => {
      const { m, fotos } = await conTresFotos();
      const id = fotos[0].id;
      for (const cuerpo of [{ fotoIds: [id, id, id] }, { fotoIds: [] }, { fotoIds: ['x'] }, { fotoIds: Array.from({ length: 5 }, idInexistente) }, { fotoIds: [id], extra: 1 }, {}]) {
        esperarError(await pedir('PUT', `${RUTA}/${m.id}/fotos/orden`, esc.usuarios.adminA, cuerpo), 400, 'VALIDATION_ERROR');
      }
    });

    it('mascota de otra clínica -> 404; CLIENTE -> 403', async () => {
      const ajena = crearMascotaAdopcion(db, esc.clinicas.B.id);
      esperarError(await pedir('PUT', `${RUTA}/${ajena.id}/fotos/orden`, esc.usuarios.adminA, { fotoIds: [idInexistente()] }), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
      esperarError(await pedir('PUT', `${RUTA}/${ajena.id}/fotos/orden`, esc.usuarios.cliente1, {}), 403, 'ROL_NO_PERMITIDO');
    });
  });
});

describe('público: GET /api/public/adopciones', () => {
  it('sin token: solo DISPONIBLE y EN_PROCESO de clínicas ACTIVAS, con tarjeta, portada y clínica; sin datos internos', async () => {
    const luna = crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Luna', createdAt: new Date('2030-02-01T00:00:00Z'), raza: 'Mestiza' });
    crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Rocky', estado: 'EN_PROCESO', createdAt: new Date('2030-01-01T00:00:00Z') });
    crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Adoptada', estado: 'ADOPTADA' });
    crearMascotaAdopcion(db, esc.clinicas.S.id, { nombre: 'De suspendida' });
    const foto = crearFotoAdopcion(db, luna.id, { archivo: true });

    const res = await api().get(PUBLICA);
    const datos = esperarExito(res);
    expect(nombres(datos)).toEqual(['Luna', 'Rocky']);
    expect(datos[0]).toMatchObject({
      id: luna.id,
      especieNombre: 'Perro',
      raza: 'Mestiza',
      estado: 'DISPONIBLE',
      portadaUrl: expect.stringContaining(`/public/adopciones/${luna.id}/fotos/${foto.id}?v=`),
      clinica: { id: esc.clinicas.A.id, nombre: esc.clinicas.A.nombre, slug: esc.clinicas.A.slug },
    });
    expect(datos[0]).not.toHaveProperty('distanciaKm');
    expect(datos[0]).not.toHaveProperty('descripcion');
    expect(datos[0]).not.toHaveProperty('clinicaId');
    expect(res.body.meta).toEqual({ total: 2, pagina: 1, limite: 12, paginas: 1 });
    expect(res.text).not.toContain('solicitud');
    expect(res.text).not.toContain(foto.clave);
  });

  it('filtros por especie, tamaño, sexo y clínica (se combinan) y paginación', async () => {
    crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'A', especie: 'PERRO', tamano: 'GRANDE', sexo: 'MACHO', createdAt: new Date('2030-01-01T00:00:00Z') });
    crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'B', especie: 'GATO', tamano: 'PEQUENO', sexo: 'HEMBRA', createdAt: new Date('2030-02-01T00:00:00Z') });
    crearMascotaAdopcion(db, esc.clinicas.B.id, { nombre: 'C', especie: 'PERRO', tamano: 'PEQUENO', sexo: 'HEMBRA', createdAt: new Date('2030-03-01T00:00:00Z') });
    const ver = async (q) => nombres(esperarExito(await api().get(`${PUBLICA}?${q}`)));
    expect(await ver('especie=PERRO')).toEqual(['C', 'A']);
    expect(await ver('tamano=PEQUENO')).toEqual(['C', 'B']);
    expect(await ver('sexo=HEMBRA&especie=PERRO')).toEqual(['C']);
    expect(await ver(`clinicaId=${esc.clinicas.A.id}`)).toEqual(['B', 'A']);
    expect(await ver('limite=1&pagina=3')).toEqual(['A']);
  });

  it('con lat y lng ordena por cercanía y devuelve distanciaKm; la paginación es coherente', async () => {
    const lima = crearClinicaEn(db, -12.1219, -77.0297, { nombre: 'Lima' });
    const cusco = crearClinicaEn(db, -13.5167, -71.9788, { nombre: 'Cusco' });
    crearMascotaAdopcion(db, cusco.id, { nombre: 'Lejana', createdAt: new Date('2030-03-01T00:00:00Z') });
    crearMascotaAdopcion(db, lima.id, { nombre: 'Cercana', createdAt: new Date('2030-01-01T00:00:00Z') });
    const res = await api().get(`${PUBLICA}?lat=-12.12&lng=-77.03`);
    const datos = esperarExito(res);
    expect(nombres(datos)).toEqual(['Cercana', 'Lejana']);
    expect(datos[0].distanciaKm).toBeLessThan(1);
    expect(datos[1].distanciaKm).toBeGreaterThan(500);
    expect(res.body.meta.total).toBe(2);
    const pagina2 = await api().get(`${PUBLICA}?lat=-12.12&lng=-77.03&limite=1&pagina=2`);
    expect(nombres(esperarExito(pagina2))).toEqual(['Lejana']);
  });

  it.each([
    ['lat sin lng', 'lat=-12.1', 'lng'],
    ['lng sin lat', 'lng=-77', 'lat'],
    ['lat fuera de rango', 'lat=95&lng=0', 'lat'],
    ['especie desconocida', 'especie=DRAGON', 'especie'],
    ['clinicaId inválido', 'clinicaId=x', 'clinicaId'],
    ['limite 0', 'limite=0', 'limite'],
  ])('%s -> 400 VALIDATION_ERROR', async (_n, q, campo) => {
    const error = esperarError(await api().get(`${PUBLICA}?${q}`), 400, 'VALIDATION_ERROR');
    expect(campos(error)).toContain(campo);
  });

  describe('GET /:id (detalle)', () => {
    it('200 sin token: ficha completa, galería ordenada y la clínica con su teléfono; sin datos de clientes', async () => {
      const m = crearMascotaAdopcion(db, esc.clinicas.A.id, { estadoSalud: 'Sana', caracter: 'Dulce', estado: 'EN_PROCESO' });
      crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
      const f1 = crearFotoAdopcion(db, m.id, { orden: 1, archivo: true });
      const f0 = crearFotoAdopcion(db, m.id, { orden: 0, archivo: true });
      const res = await api().get(`${PUBLICA}/${m.id}`);
      const dato = esperarExito(res);
      expect(dato).toMatchObject({ id: m.id, estadoSalud: 'Sana', caracter: 'Dulce', estado: 'EN_PROCESO', clinica: { id: esc.clinicas.A.id, telefono: null } });
      expect(dato.fotos.map((f) => f.id)).toEqual([f0.id, f1.id]);
      expect(res.text).not.toContain(esc.usuarios.cliente1.email);
      expect(res.text).not.toContain('solicitud');
    });

    it('ADOPTADA, de clínica suspendida o inexistente -> 404 MASCOTA_ADOPCION_NO_ENCONTRADA; id inválido -> 400', async () => {
      const adoptada = crearMascotaAdopcion(db, esc.clinicas.A.id, { estado: 'ADOPTADA' });
      const suspendida = crearMascotaAdopcion(db, esc.clinicas.S.id);
      for (const id of [adoptada.id, suspendida.id, idInexistente()]) {
        esperarError(await api().get(`${PUBLICA}/${id}`), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
      }
      esperarError(await api().get(`${PUBLICA}/no-es-uuid`), 400, 'VALIDATION_ERROR');
    });
  });

  describe('GET /:id/fotos/:fotoId (binario)', () => {
    const binario = (url) =>
      api().get(url).buffer(true).parse((r, cb) => {
        const trozos = [];
        r.on('data', (c) => trozos.push(c));
        r.on('end', () => cb(null, Buffer.concat(trozos)));
      });

    it('sirve la foto sin token con el tipo real y las cabeceras defensivas', async () => {
      const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
      await subir(m.id, esc.usuarios.adminA, { contenido: JPEG_VALIDO, tipo: 'image/jpeg' });
      const [f] = fotosDe(m.id);
      const res = await binario(`${PUBLICA}/${m.id}/fotos/${f.id}`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/jpeg');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
      expect(res.headers['content-disposition']).toBe('inline; filename="foto.jpg"');
      expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
      expect(res.body.equals(JPEG_VALIDO)).toBe(true);
    });

    it('la URL de la ficha pública apunta a esta ruta; las fotos de una ADOPTADA siguen sirviéndose (el panel las muestra)', async () => {
      const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
      await subir(m.id, esc.usuarios.adminA);
      const [dato] = esperarExito(await api().get(PUBLICA));
      expect((await binario(`/api${dato.portadaUrl}`)).status).toBe(200);
      await db.mascotaAdopcion.updateMany({ where: { id: m.id }, data: { estado: 'ADOPTADA' } });
      expect((await binario(`/api${dato.portadaUrl}`)).status).toBe(200);
    });

    it('foto de otra mascota, inexistente, clínica suspendida o archivo perdido -> 404 FOTO_NO_ENCONTRADA; ids inválidos -> 400', async () => {
      const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
      const otra = crearMascotaAdopcion(db, esc.clinicas.A.id);
      await subir(m.id, esc.usuarios.adminA);
      await subir(otra.id, esc.usuarios.adminA);
      const [f] = fotosDe(m.id);
      const [fOtra] = fotosDe(otra.id);
      esperarError(await api().get(`${PUBLICA}/${m.id}/fotos/${fOtra.id}`), 404, 'FOTO_NO_ENCONTRADA');
      esperarError(await api().get(`${PUBLICA}/${m.id}/fotos/${idInexistente()}`), 404, 'FOTO_NO_ENCONTRADA');
      esperarError(await api().get(`${PUBLICA}/${idInexistente()}/fotos/${f.id}`), 404, 'FOTO_NO_ENCONTRADA');
      esperarError(await api().get(`${PUBLICA}/${m.id}/fotos/no-es-uuid`), 400, 'VALIDATION_ERROR');
      await almacen.eliminar(f.clave);
      esperarError(await api().get(`${PUBLICA}/${m.id}/fotos/${f.id}`), 404, 'FOTO_NO_ENCONTRADA');
      const deSuspendida = crearMascotaAdopcion(db, esc.clinicas.S.id);
      const fS = crearFotoAdopcion(db, deSuspendida.id, { archivo: true });
      esperarError(await api().get(`${PUBLICA}/${deSuspendida.id}/fotos/${fS.id}`), 404, 'FOTO_NO_ENCONTRADA');
    });
  });
});
