jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración del logo y la plantilla de la clínica sobre la app completa (Prisma falso + almacenamiento en
// MEMORIA, que fija tests/setup/env.js):
//   POST   /api/clinicas/mia/logo                 (multipart, campo `logo`)
//   DELETE /api/clinicas/mia/logo                 (idempotente)
//   GET    /api/public/clinicas/{clinicaId}/logo  (binario con cabeceras de seguridad)
//   PUT    /api/clinicas/mia/marca                (plantilla; logoUrl no nulo borra el logo subido)
// Cubre tipo por magic bytes (se ignoran nombre y tipo declarado), límite de 1 MiB, roles, aislamiento entre
// clínicas, reemplazo (borra el anterior), fallos del almacenamiento y que `logoClave` no sale NUNCA.

const crypto = require('crypto');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarExito, esperarError } = require('../helpers/http');
const { espiarErrores } = require('../helpers/logs');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { errorPrisma } = require('../helpers/fakePrisma');
const { PNG_VALIDO, JPEG_VALIDO, WEBP_VALIDO, SVG, GIF, TEXTO, WAV, pngDeTamano } = require('../helpers/imagenes');
const { obtenerAlmacen } = require('../../src/storage');
const { MAX_BYTES_LOGO } = require('../../src/middlewares/subirArchivo');

const almacen = obtenerAlmacen();
let esc;
beforeEach(() => {
  db.$reset();
  almacen.vaciar();
  esc = crearEscenario(db);
});

// --- utilidades locales ----------------------------------------------------------------------

const RUTA_MIA = '/api/clinicas/mia/logo';
const rutaPublica = (clinicaId) => `/api/public/clinicas/${clinicaId}/logo`;
// Los errores internos ya no van a console.error sino al logger (pino): se espía `logger.error`.
const silenciarConsola = espiarErrores;

/** POST multipart. `quien`: undefined (sin token) o usuario del escenario. `archivo`: { campo, contenido, nombre, tipo }. */
function subir(quien, archivo = {}) {
  const { campo = 'logo', contenido = PNG_VALIDO, nombre = 'logo.png', tipo = 'image/png' } = archivo;
  let req = api().post(RUTA_MIA);
  if (quien) req = req.set('Authorization', bearer(quien));
  return req.attach(campo, contenido, { filename: nombre, contentType: tipo });
}

const eliminar = (quien) => {
  let req = api().delete(RUTA_MIA);
  if (quien) req = req.set('Authorization', bearer(quien));
  return req;
};

const fila = (clinica) => db.$tabla('clinica').find((c) => c.id === clinica.id);
const detalles = (error) => error.details.map((d) => d.campo);

/** Deja un logo ya subido a la clínica (archivo en el almacén + clave en la fila). Devuelve la clave. */
async function dejarLogo(clinica, contenido = PNG_VALIDO, mime = 'image/png') {
  const clave = await almacen.guardar({ contenido, mime, carpeta: 'logos' });
  await db.clinica.updateMany({ where: { id: clinica.id }, data: { logoClave: clave } });
  return clave;
}

// =============================================================================================
// POST /clinicas/mia/logo
// =============================================================================================
describe('POST /api/clinicas/mia/logo: subida', () => {
  it('adminA sube un PNG: 200 con la clínica completa, logoArchivoUrl con ?v= y logoUrl en null', async () => {
    await db.clinica.updateMany({ where: { id: esc.clinicas.A.id }, data: { logoUrl: 'https://cdn.test/viejo.png' } });

    const res = await subir(esc.usuarios.adminA);

    const data = esperarExito(res);
    expect(res.body.message).toBe('Logo actualizado');
    const clave = fila(esc.clinicas.A).logoClave;
    expect(clave).toMatch(/^logos\/[0-9a-f-]{36}\.png$/);
    const version = clave.split('/')[1].slice(0, 8);
    expect(data.logoArchivoUrl).toBe(`/public/clinicas/${esc.clinicas.A.id}/logo?v=${version}`);
    expect(data.logoUrl).toBeNull(); // excluyentes: el logo subido sustituye a la URL
    expect(data).toMatchObject({ id: esc.clinicas.A.id, plantilla: 'CLASICA', especialidades: [] });
    expect((await almacen.leer(clave)).contenido.equals(PNG_VALIDO)).toBe(true);
  });

  it('nunca expone `logoClave` (ni en la respuesta ni en la clínica de la ficha pública)', async () => {
    const res = await subir(esc.usuarios.adminA);

    esperarExito(res);
    expect(res.text).not.toContain('logoClave');
    expect(res.text).not.toContain('logos/');
    const publica = await api().get(`/api/public/clinicas/${esc.clinicas.A.slug}`);
    expect(publica.text).not.toContain('logoClave');
    expect(publica.text).not.toContain('logos/');
  });

  it.each([
    ['JPEG', JPEG_VALIDO, 'image/jpeg', 'jpg'],
    ['WebP', WEBP_VALIDO, 'image/webp', 'webp'],
    ['PNG', PNG_VALIDO, 'image/png', 'png'],
  ])('acepta %s: la clave termina en .%s y el almacén guarda el tipo real', async (_nombre, contenido, mime, ext) => {
    const res = await subir(esc.usuarios.adminA, { contenido });

    esperarExito(res);
    const clave = fila(esc.clinicas.A).logoClave;
    expect(clave.endsWith(`.${ext}`)).toBe(true);
    expect((await almacen.leer(clave)).mime).toBe(mime);
  });

  it('el tipo sale de los BYTES: se ignoran el nombre y el Content-Type declarados (un PNG llamado .svg sirve)', async () => {
    const res = await subir(esc.usuarios.adminA, { contenido: PNG_VALIDO, nombre: 'logo.svg', tipo: 'image/svg+xml' });

    esperarExito(res);
    expect(fila(esc.clinicas.A).logoClave.endsWith('.png')).toBe(true);
  });

  it.each([
    ['un SVG (aunque diga image/png)', SVG, 'logo.png', 'image/png'],
    ['un GIF', GIF, 'logo.gif', 'image/gif'],
    ['un texto renombrado .png', TEXTO, 'logo.png', 'image/png'],
    ['un RIFF que no es WebP (WAV)', WAV, 'logo.webp', 'image/webp'],
    ['un archivo truncado (solo 4 bytes de un PNG)', PNG_VALIDO.subarray(0, 4), 'logo.png', 'image/png'],
    ['un archivo vacío', Buffer.alloc(0), 'logo.png', 'image/png'],
  ])('415 TIPO_ARCHIVO_NO_PERMITIDO con %s, sin guardar nada ni tocar la clínica', async (_nombre, contenido, nombre, tipo) => {
    const antes = fila(esc.clinicas.A).logoClave;

    const res = await subir(esc.usuarios.adminA, { contenido, nombre, tipo });

    esperarError(res, 415, 'TIPO_ARCHIVO_NO_PERMITIDO');
    expect(almacen.tamano()).toBe(0);
    expect(fila(esc.clinicas.A).logoClave).toBe(antes);
  });

  it('el límite es 1 MiB: exactamente 1 MiB se acepta y 1 MiB + 1 byte da 413 ARCHIVO_DEMASIADO_GRANDE', async () => {
    esperarExito(await subir(esc.usuarios.adminA, { contenido: pngDeTamano(MAX_BYTES_LOGO) }));
    expect(almacen.tamano()).toBe(1);

    const res = await subir(esc.usuarios.adminB, { contenido: pngDeTamano(MAX_BYTES_LOGO + 1) });

    esperarError(res, 413, 'ARCHIVO_DEMASIADO_GRANDE');
    expect(almacen.tamano()).toBe(1); // lo de B no se guardó
    expect(fila(esc.clinicas.B).logoClave).toBeNull();
  });

  describe('estructura del multipart', () => {
    it('400 ARCHIVO_REQUERIDO sin archivo (cuerpo JSON vacío)', async () => {
      const res = await api().post(RUTA_MIA).set('Authorization', bearer(esc.usuarios.adminA)).send({});

      esperarError(res, 400, 'ARCHIVO_REQUERIDO');
    });

    it('400 ARCHIVO_REQUERIDO con un cuerpo vacío sin Content-Type', async () => {
      const res = await api().post(RUTA_MIA).set('Authorization', bearer(esc.usuarios.adminA));

      esperarError(res, 400, 'ARCHIVO_REQUERIDO');
    });

    it('400 VALIDATION_ERROR si el archivo viene en otro campo (`foto`): el detalle nombra el campo', async () => {
      const res = await subir(esc.usuarios.adminA, { campo: 'foto' });

      const error = esperarError(res, 400, 'VALIDATION_ERROR');
      expect(detalles(error)).toEqual(['foto']);
      expect(almacen.tamano()).toBe(0);
    });

    it('400 VALIDATION_ERROR con un campo de texto (p. ej. un `clinicaId` que intenta cambiar de clínica)', async () => {
      const res = await api()
        .post(RUTA_MIA)
        .set('Authorization', bearer(esc.usuarios.adminA))
        .field('clinicaId', esc.clinicas.B.id)
        .attach('logo', PNG_VALIDO, { filename: 'logo.png', contentType: 'image/png' });

      esperarError(res, 400, 'VALIDATION_ERROR');
      expect(almacen.tamano()).toBe(0);
      expect(fila(esc.clinicas.B).logoClave).toBeNull();
    });

    it('400 VALIDATION_ERROR con dos archivos (solo se admite uno)', async () => {
      const res = await api()
        .post(RUTA_MIA)
        .set('Authorization', bearer(esc.usuarios.adminA))
        .attach('logo', PNG_VALIDO, { filename: 'a.png', contentType: 'image/png' })
        .attach('logo', PNG_VALIDO, { filename: 'b.png', contentType: 'image/png' });

      esperarError(res, 400, 'VALIDATION_ERROR');
      expect(almacen.tamano()).toBe(0);
    });

    it('400 VALIDATION_ERROR con un multipart mal formado (sin delimitadores)', async () => {
      const res = await api()
        .post(RUTA_MIA)
        .set('Authorization', bearer(esc.usuarios.adminA))
        .set('Content-Type', 'multipart/form-data; boundary=xyz')
        .send('esto no es un cuerpo multipart');

      esperarError(res, 400, 'VALIDATION_ERROR');
    });

    it('400 VALIDATION_ERROR con un multipart sin boundary', async () => {
      const res = await api()
        .post(RUTA_MIA)
        .set('Authorization', bearer(esc.usuarios.adminA))
        .set('Content-Type', 'multipart/form-data')
        .send('x');

      esperarError(res, 400, 'VALIDATION_ERROR');
    });
  });

  describe('roles y multi-tenancy', () => {
    it.each([
      ['vetA1', 'vetA1'],
      ['cliente1', 'cliente1'],
      ['superAdmin', 'superAdmin'],
    ])('403 ROL_NO_PERMITIDO para %s, sin leer el archivo (aunque pese 2 MiB no es 413)', async (_nombre, quien) => {
      const res = await subir(esc.usuarios[quien], { contenido: pngDeTamano(2 * MAX_BYTES_LOGO) });

      esperarError(res, 403, 'ROL_NO_PERMITIDO');
      expect(almacen.tamano()).toBe(0);
    });

    it('401 TOKEN_INVALIDO sin token (no se procesa el multipart)', async () => {
      const res = await subir(undefined, { contenido: pngDeTamano(2 * MAX_BYTES_LOGO) });

      esperarError(res, 401, 'TOKEN_INVALIDO');
      expect(almacen.tamano()).toBe(0);
    });

    it('403 CLINICA_SUSPENDIDA para el admin de una clínica suspendida', async () => {
      esperarError(await subir(esc.usuarios.adminS), 403, 'CLINICA_SUSPENDIDA');
      expect(almacen.tamano()).toBe(0);
    });

    it('aislamiento: el logo que sube adminB es de B; la clínica A no cambia', async () => {
      const claveA = await dejarLogo(esc.clinicas.A);

      const res = await subir(esc.usuarios.adminB, { contenido: JPEG_VALIDO });

      const data = esperarExito(res);
      expect(data.id).toBe(esc.clinicas.B.id);
      expect(fila(esc.clinicas.B).logoClave.endsWith('.jpg')).toBe(true);
      expect(fila(esc.clinicas.A).logoClave).toBe(claveA); // intacta
      expect(almacen.claves()).toContain(claveA);
      expect(almacen.tamano()).toBe(2);
    });
  });

  describe('reemplazo', () => {
    it('subir otro logo guarda el nuevo, actualiza la clínica y BORRA el anterior del almacén', async () => {
      const primera = await subir(esc.usuarios.adminA);
      const claveVieja = fila(esc.clinicas.A).logoClave;
      expect(esperarExito(primera).logoArchivoUrl).toContain('?v=');

      const segunda = await subir(esc.usuarios.adminA, { contenido: JPEG_VALIDO });

      const data = esperarExito(segunda);
      const claveNueva = fila(esc.clinicas.A).logoClave;
      expect(claveNueva).not.toBe(claveVieja);
      expect(data.logoArchivoUrl).toBe(`/public/clinicas/${esc.clinicas.A.id}/logo?v=${claveNueva.split('/')[1].slice(0, 8)}`);
      expect(almacen.claves()).toEqual([claveNueva]); // solo queda el nuevo
      expect(await almacen.leer(claveVieja)).toBeNull();
    });

    it('si borrar el anterior falla, la subida NO falla: 200 y el error se registra', async () => {
      const claveVieja = await dejarLogo(esc.clinicas.A);
      const consola = silenciarConsola();
      jest.spyOn(almacen, 'eliminar').mockRejectedValueOnce(new Error('disco lleno'));

      const res = await subir(esc.usuarios.adminA, { contenido: JPEG_VALIDO });

      esperarExito(res);
      expect(consola).toHaveBeenCalledWith(
        expect.objectContaining({ err: expect.any(Error), clave: claveVieja }),
        'No se pudo eliminar el archivo del almacenamiento'
      );
      expect(fila(esc.clinicas.A).logoClave).not.toBe(claveVieja);
    });

    it('si la BD falla al actualizar la clínica, el archivo nuevo se limpia y el error sube (500)', async () => {
      silenciarConsola();
      db.$failNext('clinica', 'updateMany', new Error('boom'));

      const res = await subir(esc.usuarios.adminA);

      esperarError(res, 500, 'ERROR_INTERNO');
      expect(almacen.tamano()).toBe(0);
      expect(fila(esc.clinicas.A).logoClave).toBeNull();
    });

    it('si la BD falla con un P2002 el 409 DUPLICADO es el del manejador y no deja archivo huérfano', async () => {
      db.$failNext('clinica', 'updateMany', errorPrisma('P2002', { target: ['slug'] }));

      const res = await subir(esc.usuarios.adminA);

      esperarError(res, 409, 'DUPLICADO');
      expect(almacen.tamano()).toBe(0);
    });

    it('si la clínica desaparece entre la lectura y la actualización: 404 y el archivo nuevo se borra', async () => {
      jest.spyOn(db.clinica, 'updateMany').mockResolvedValueOnce({ count: 0 });

      const res = await subir(esc.usuarios.adminA);

      esperarError(res, 404, 'CLINICA_NO_ENCONTRADA');
      expect(almacen.tamano()).toBe(0);
    });

    it('404 CLINICA_NO_ENCONTRADA si la clínica del token ya no existe (datos inconsistentes), sin guardar nada', async () => {
      jest.spyOn(db.clinica, 'findFirst').mockResolvedValueOnce(null);

      esperarError(await subir(esc.usuarios.adminA), 404, 'CLINICA_NO_ENCONTRADA');
      expect(almacen.tamano()).toBe(0);
    });
  });
});

// =============================================================================================
// DELETE /clinicas/mia/logo
// =============================================================================================
describe('DELETE /api/clinicas/mia/logo', () => {
  it('quita el logo: 200 con logoArchivoUrl null, deja logoClave en null y borra el archivo', async () => {
    const clave = await dejarLogo(esc.clinicas.A);

    const res = await eliminar(esc.usuarios.adminA);

    const data = esperarExito(res);
    expect(res.body.message).toBe('Logo eliminado');
    expect(data.logoArchivoUrl).toBeNull();
    expect(fila(esc.clinicas.A).logoClave).toBeNull();
    expect(await almacen.leer(clave)).toBeNull();
  });

  it('es idempotente: sin logo (o repetido) responde 200 igual y no toca nada', async () => {
    const claveB = await dejarLogo(esc.clinicas.B);

    esperarExito(await eliminar(esc.usuarios.adminA)); // A nunca tuvo logo
    esperarExito(await eliminar(esc.usuarios.adminA)); // otra vez

    expect(fila(esc.clinicas.B).logoClave).toBe(claveB);
    expect(almacen.claves()).toEqual([claveB]);
  });

  it('solo quita el de SU clínica y no toca logoUrl', async () => {
    const claveA = await dejarLogo(esc.clinicas.A);
    const claveB = await dejarLogo(esc.clinicas.B);
    await db.clinica.updateMany({ where: { id: esc.clinicas.A.id }, data: { logoUrl: 'https://cdn.test/a.png' } });

    const data = esperarExito(await eliminar(esc.usuarios.adminA));

    expect(data.logoUrl).toBe('https://cdn.test/a.png');
    expect(await almacen.leer(claveA)).toBeNull();
    expect(fila(esc.clinicas.B).logoClave).toBe(claveB);
    expect(almacen.claves()).toEqual([claveB]);
  });

  it('si el almacén falla al borrar, igualmente 200 (la clave ya se quitó) y el error se registra', async () => {
    const clave = await dejarLogo(esc.clinicas.A);
    const consola = silenciarConsola();
    jest.spyOn(almacen, 'eliminar').mockRejectedValueOnce(new Error('disco de solo lectura'));

    const res = await eliminar(esc.usuarios.adminA);

    esperarExito(res);
    expect(fila(esc.clinicas.A).logoClave).toBeNull();
    expect(consola).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.any(Error), clave }),
      'No se pudo eliminar el archivo del almacenamiento'
    );
  });

  it.each(['vetA1', 'cliente1', 'superAdmin'])('403 ROL_NO_PERMITIDO para %s y no borra nada', async (quien) => {
    await dejarLogo(esc.clinicas.A);

    esperarError(await eliminar(esc.usuarios[quien]), 403, 'ROL_NO_PERMITIDO');
    expect(almacen.tamano()).toBe(1);
  });

  it('401 TOKEN_INVALIDO sin token', async () => {
    esperarError(await eliminar(undefined), 401, 'TOKEN_INVALIDO');
  });

  it('404 CLINICA_NO_ENCONTRADA si la clínica del token ya no existe (datos inconsistentes)', async () => {
    jest.spyOn(db.clinica, 'findFirst').mockResolvedValueOnce(null);

    esperarError(await eliminar(esc.usuarios.adminA), 404, 'CLINICA_NO_ENCONTRADA');
  });
});

// =============================================================================================
// GET /public/clinicas/{clinicaId}/logo
// =============================================================================================
describe('GET /api/public/clinicas/{clinicaId}/logo', () => {
  it('sin token: 200 con los bytes del logo y TODAS las cabeceras de seguridad y caché', async () => {
    await dejarLogo(esc.clinicas.A);

    const res = await api().get(rutaPublica(esc.clinicas.A.id));

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
    expect(res.headers['content-disposition']).toBe('inline; filename="logo.png"');
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect(res.body.equals(PNG_VALIDO)).toBe(true);
  });

  it.each([
    ['image/jpeg', JPEG_VALIDO, 'logo.jpg'],
    ['image/webp', WEBP_VALIDO, 'logo.webp'],
  ])('sirve %s con su extensión en Content-Disposition (%s)', async (mime, contenido, nombre) => {
    await dejarLogo(esc.clinicas.A, contenido, mime);

    const res = await api().get(rutaPublica(esc.clinicas.A.id));

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe(mime);
    expect(res.headers['content-disposition']).toBe(`inline; filename="${nombre}"`);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('el parámetro ?v= (versión de caché) se ignora', async () => {
    await dejarLogo(esc.clinicas.A);

    const res = await api().get(`${rutaPublica(esc.clinicas.A.id)}?v=deadbeef`);

    expect(res.status).toBe(200);
    expect(res.body.equals(PNG_VALIDO)).toBe(true);
  });

  it('cada clínica sirve SU logo', async () => {
    await dejarLogo(esc.clinicas.A, PNG_VALIDO, 'image/png');
    await dejarLogo(esc.clinicas.B, JPEG_VALIDO, 'image/jpeg');

    const a = await api().get(rutaPublica(esc.clinicas.A.id));
    const b = await api().get(rutaPublica(esc.clinicas.B.id));

    expect(a.body.equals(PNG_VALIDO)).toBe(true);
    expect(b.body.equals(JPEG_VALIDO)).toBe(true);
  });

  it('404 LOGO_NO_ENCONTRADO si la clínica está SUSPENDIDA (aunque tenga logo)', async () => {
    await dejarLogo(esc.clinicas.S);

    const res = await api().get(rutaPublica(esc.clinicas.S.id));

    esperarError(res, 404, 'LOGO_NO_ENCONTRADO');
    expect(res.headers['content-type']).toMatch(/json/);
  });

  it.each([
    ['una clínica sin logo', () => esc.clinicas.A.id],
    ['una clínica que no existe', () => crypto.randomUUID()],
  ])('404 LOGO_NO_ENCONTRADO con %s', async (_nombre, id) => {
    esperarError(await api().get(rutaPublica(id())), 404, 'LOGO_NO_ENCONTRADO');
  });

  it('404 LOGO_NO_ENCONTRADO si solo tiene logo por URL externa (no se sirve desde aquí)', async () => {
    await db.clinica.updateMany({ where: { id: esc.clinicas.A.id }, data: { logoUrl: 'https://cdn.test/a.png' } });

    esperarError(await api().get(rutaPublica(esc.clinicas.A.id)), 404, 'LOGO_NO_ENCONTRADO');
  });

  it('404 LOGO_NO_ENCONTRADO si la clave existe pero el archivo ya no está en el almacén', async () => {
    const clave = await dejarLogo(esc.clinicas.A);
    await almacen.eliminar(clave);

    esperarError(await api().get(rutaPublica(esc.clinicas.A.id)), 404, 'LOGO_NO_ENCONTRADO');
  });

  it('400 VALIDATION_ERROR con un clinicaId que no es UUID', async () => {
    const error = esperarError(await api().get(rutaPublica('no-es-uuid')), 400, 'VALIDATION_ERROR');

    expect(detalles(error)).toEqual(['clinicaId']);
  });

  it('no choca con las demás rutas públicas: /cercanas, /buscar y /:slug siguen funcionando', async () => {
    await dejarLogo(esc.clinicas.A);

    const cercanas = await api().get('/api/public/clinicas/cercanas?lat=-12.1219&lng=-77.0297');
    const buscar = await api().get('/api/public/clinicas/buscar?q=vacuna');
    const ficha = await api().get(`/api/public/clinicas/${esc.clinicas.A.slug}`);
    const vets = await api().get(`/api/public/clinicas/${esc.clinicas.A.id}/veterinarios`);

    expect(cercanas.status).toBe(200);
    expect(buscar.status).toBe(200);
    expect(ficha.status).toBe(200);
    expect(vets.status).toBe(200);
  });
});

// =============================================================================================
// Respuestas de clínica: logoArchivoUrl y plantilla
// =============================================================================================
describe('logoArchivoUrl y plantilla en las respuestas de clínica', () => {
  it('con logo subido, mia, ficha, /cercanas, /buscar y el listado del SUPER_ADMIN traen la MISMA ruta; sin logo, null', async () => {
    await db.clinicaEspecialidad.create({ data: { clinicaId: esc.clinicas.A.id, etiqueta: 'CIRUGIA' } });
    const clave = await dejarLogo(esc.clinicas.A);
    const esperada = `/public/clinicas/${esc.clinicas.A.id}/logo?v=${clave.split('/')[1].slice(0, 8)}`;

    const mia = esperarExito(await api().get('/api/clinicas/mia').set('Authorization', bearer(esc.usuarios.adminA)));
    const ficha = esperarExito(await api().get(`/api/public/clinicas/${esc.clinicas.A.slug}`));
    const cercanas = esperarExito(await api().get('/api/public/clinicas/cercanas?lat=-12.1219&lng=-77.0297'));
    const buscar = esperarExito(await api().get('/api/public/clinicas/buscar?etiquetas=CIRUGIA'));
    const todas = esperarExito(await api().get('/api/clinicas').set('Authorization', bearer(esc.usuarios.superAdmin)));

    expect(mia.logoArchivoUrl).toBe(esperada);
    expect(ficha.logoArchivoUrl).toBe(esperada);
    expect(cercanas.find((c) => c.id === esc.clinicas.A.id).logoArchivoUrl).toBe(esperada);
    expect(buscar.find((c) => c.id === esc.clinicas.A.id).logoArchivoUrl).toBe(esperada);
    expect(todas.find((c) => c.id === esc.clinicas.A.id).logoArchivoUrl).toBe(esperada);
    expect(todas.find((c) => c.id === esc.clinicas.B.id).logoArchivoUrl).toBeNull();
    expect(cercanas.every((c) => !('logoClave' in c))).toBe(true);
  });

  it('especialidades sigue solo en mia y la ficha: /cercanas, /buscar y el listado no la traen', async () => {
    await db.clinicaEspecialidad.create({ data: { clinicaId: esc.clinicas.A.id, etiqueta: 'CIRUGIA' } });

    const cercanas = esperarExito(await api().get('/api/public/clinicas/cercanas?lat=-12.1219&lng=-77.0297'));
    const buscar = esperarExito(await api().get('/api/public/clinicas/buscar?etiquetas=CIRUGIA'));

    expect(cercanas[0]).not.toHaveProperty('especialidades');
    expect(buscar[0]).not.toHaveProperty('especialidades');
  });

  describe('PUT /clinicas/mia/marca: plantilla', () => {
    const marca = (quien, body) => api().put('/api/clinicas/mia/marca').set('Authorization', bearer(quien)).send(body);

    it('por defecto es CLASICA y se ve en la ficha pública', async () => {
      const ficha = esperarExito(await api().get(`/api/public/clinicas/${esc.clinicas.A.slug}`));

      expect(ficha.plantilla).toBe('CLASICA');
    });

    it.each(['EDITORIAL', 'MOSAICO', 'CLASICA'])('cambia la plantilla a %s y la ficha pública la refleja', async (plantilla) => {
      const data = esperarExito(await marca(esc.usuarios.adminA, { plantilla }));

      expect(data.plantilla).toBe(plantilla);
      const ficha = esperarExito(await api().get(`/api/public/clinicas/${esc.clinicas.A.slug}`));
      expect(ficha.plantilla).toBe(plantilla);
    });

    it('omitida, la plantilla NO cambia (PUT parcial) y el resto de campos sigue funcionando', async () => {
      await marca(esc.usuarios.adminA, { plantilla: 'MOSAICO' });

      const data = esperarExito(await marca(esc.usuarios.adminA, { colorPrimario: '#7C3AED' }));

      expect(data.plantilla).toBe('MOSAICO');
      expect(data.colorPrimario).toBe('#7C3AED');
    });

    it('solo cambia la de SU clínica', async () => {
      await marca(esc.usuarios.adminA, { plantilla: 'EDITORIAL' });

      const b = esperarExito(await api().get(`/api/public/clinicas/${esc.clinicas.B.slug}`));
      expect(b.plantilla).toBe('CLASICA');
    });

    it.each([
      ['un valor fuera del enum', { plantilla: 'FUTURISTA' }],
      ['en minúsculas', { plantilla: 'mosaico' }],
      ['null', { plantilla: null }],
    ])('400 VALIDATION_ERROR con %s', async (_nombre, body) => {
      const error = esperarError(await marca(esc.usuarios.adminA, body), 400, 'VALIDATION_ERROR');

      expect(detalles(error)).toEqual(['plantilla']);
    });

    it('un cuerpo solo con plantilla es un cambio válido (no es "{} vacío")', async () => {
      esperarExito(await marca(esc.usuarios.adminA, { plantilla: 'EDITORIAL' }));
    });
  });

  describe('PUT /clinicas/mia/marca: logoUrl y logo subido son excluyentes', () => {
    const marca = (quien, body) => api().put('/api/clinicas/mia/marca').set('Authorization', bearer(quien)).send(body);

    it('un logoUrl no nulo BORRA el logo subido (clave y archivo) y la respuesta ya no trae logoArchivoUrl', async () => {
      const clave = await dejarLogo(esc.clinicas.A);

      const data = esperarExito(await marca(esc.usuarios.adminA, { logoUrl: 'https://cdn.test/nuevo.png' }));

      expect(data.logoUrl).toBe('https://cdn.test/nuevo.png');
      expect(data.logoArchivoUrl).toBeNull();
      expect(fila(esc.clinicas.A).logoClave).toBeNull();
      expect(await almacen.leer(clave)).toBeNull();
      esperarError(await api().get(rutaPublica(esc.clinicas.A.id)), 404, 'LOGO_NO_ENCONTRADO');
    });

    it('un logoUrl no nulo sin logo subido previo funciona igual (nada que borrar)', async () => {
      const data = esperarExito(await marca(esc.usuarios.adminA, { logoUrl: 'https://cdn.test/nuevo.png' }));

      expect(data.logoUrl).toBe('https://cdn.test/nuevo.png');
      expect(data.logoArchivoUrl).toBeNull();
    });

    it('`logoUrl: null` solo quita la URL: el logo subido se conserva', async () => {
      const clave = await dejarLogo(esc.clinicas.A);

      const data = esperarExito(await marca(esc.usuarios.adminA, { logoUrl: null }));

      expect(data.logoArchivoUrl).not.toBeNull();
      expect(fila(esc.clinicas.A).logoClave).toBe(clave);
      expect(almacen.claves()).toEqual([clave]);
    });

    it('cambiar solo colores o nombre NO toca el logo subido', async () => {
      const clave = await dejarLogo(esc.clinicas.A);

      esperarExito(await marca(esc.usuarios.adminA, { nombre: 'Otro nombre', colorPrimario: '#112233' }));

      expect(fila(esc.clinicas.A).logoClave).toBe(clave);
      expect(almacen.claves()).toEqual([clave]);
    });

    it('si el almacén falla al borrar el archivo, la marca se actualiza igual (200) y el error se registra', async () => {
      await dejarLogo(esc.clinicas.A);
      const consola = silenciarConsola();
      jest.spyOn(almacen, 'eliminar').mockRejectedValueOnce(new Error('sin permisos'));

      const data = esperarExito(await marca(esc.usuarios.adminA, { logoUrl: 'https://cdn.test/nuevo.png' }));

      expect(data.logoArchivoUrl).toBeNull();
      expect(consola).toHaveBeenCalled();
    });

    it('404 CLINICA_NO_ENCONTRADA si la clínica del token ya no existe al enviar un logoUrl', async () => {
      jest.spyOn(db.clinica, 'findFirst').mockResolvedValueOnce(null);

      esperarError(await marca(esc.usuarios.adminA, { logoUrl: 'https://cdn.test/nuevo.png' }), 404, 'CLINICA_NO_ENCONTRADA');
    });
  });
});
