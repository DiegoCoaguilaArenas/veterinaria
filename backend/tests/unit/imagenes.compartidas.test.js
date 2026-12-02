'use strict';

// Infraestructura de imágenes compartida por el logo, los productos y las fotos de adopción (Fase 1 de
// docs/PLAN_TIENDA_ADOPCION.md): carpetas del almacenamiento, detección del tipo por bytes, cabeceras defensivas
// al servir y middlewares de subida por campo.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const request = require('supertest');
const errorHandler = require('../../src/middlewares/errorHandler');
const {
  subirImagen,
  subirLogo,
  subirImagenProducto,
  subirFotoAdopcion,
  traducirErrorMulter,
  CAMPO_IMAGEN_PRODUCTO,
  CAMPO_FOTO_ADOPCION,
  MAX_BYTES_IMAGEN,
  MAX_BYTES_LOGO,
  LIMITES_IMAGEN,
  LIMITES_LOGO,
} = require('../../src/middlewares/subirArchivo');
const claves = require('../../src/storage/claves');
const { detectarTipoImagen, extensionDeMime, versionDeClave } = require('../../src/storage/imagen');
const { crearAlmacenMemoria } = require('../../src/storage/memoria');
const { crearAlmacenLocal } = require('../../src/storage/local');
const { crearAlmacenBd } = require('../../src/storage/bd');
const { enviarImagen } = require('../../src/utils/enviarImagen');
const { createFakePrisma } = require('../helpers/fakePrisma');
const { PNG_VALIDO, JPEG_VALIDO, WEBP_VALIDO, SVG, GIF, TEXTO, WAV, pngDeTamano } = require('../helpers/imagenes');
const { imagenDeMascota, imagenDeProducto, codificarPng, crc32, ANCHO, ALTO, crearAlmacenParaSeed } = require('../../prisma/imagenes-demo');

const CARPETAS = ['logos', 'productos', 'adopciones'];

describe('claves de almacenamiento: carpetas logos, productos y adopciones', () => {
  it('CARPETAS es la lista cerrada (inmutable) y nuevaClave genera <carpeta>/<uuid>.<ext> para cada una', () => {
    expect(claves.CARPETAS).toEqual(CARPETAS);
    expect(Object.isFrozen(claves.CARPETAS)).toBe(true);
    for (const carpeta of CARPETAS) {
      for (const [mime, ext] of [['image/png', 'png'], ['image/jpeg', 'jpg'], ['image/webp', 'webp']]) {
        const clave = claves.nuevaClave(carpeta, mime);
        expect(clave).toMatch(new RegExp(`^${carpeta}/[0-9a-f-]{36}\\.${ext}$`));
        expect(claves.CLAVE_RE.test(clave)).toBe(true);
        expect(claves.mimeDeClave(clave)).toBe(mime);
      }
    }
  });

  it.each([
    ['una carpeta ajena', `otros/${crypto.randomUUID()}.png`],
    ['path traversal', 'productos/../../secreto.png'],
    ['path traversal codificado', 'adopciones/..%2f..%2fsecreto.png'],
    ['una subcarpeta', `productos/sub/${crypto.randomUUID()}.png`],
    ['svg', `adopciones/${crypto.randomUUID()}.svg`],
    ['gif', `productos/${crypto.randomUUID()}.gif`],
    ['sin extensión', `logos/${crypto.randomUUID()}`],
    ['prefijo repetido', `productos/productos/${crypto.randomUUID()}.png`],
    ['una carpeta que solo empieza igual', `productosx/${crypto.randomUUID()}.png`],
    ['una clave con salto de línea', `logos/${crypto.randomUUID()}.png\n`],
  ])('exigirClaveValida rechaza %s', (_n, clave) => {
    expect(() => claves.exigirClaveValida(clave)).toThrow('Clave de archivo inválida');
  });

  it('nuevaClave rechaza una carpeta no permitida y un tipo fuera de la lista blanca (SVG y GIF)', () => {
    expect(() => claves.nuevaClave('fotos', 'image/png')).toThrow('Carpeta de almacenamiento no permitida');
    expect(() => claves.nuevaClave('productos', 'image/svg+xml')).toThrow('Tipo de archivo no permitido');
    expect(() => claves.nuevaClave('adopciones', 'image/gif')).toThrow('Tipo de archivo no permitido');
  });

  describe.each(CARPETAS)('almacén en memoria: carpeta %s', (carpeta) => {
    it('guarda, lee los mismos bytes con su mime y elimina (idempotente)', async () => {
      const almacen = crearAlmacenMemoria();
      const clave = await almacen.guardar({ contenido: JPEG_VALIDO, mime: 'image/jpeg', carpeta });
      expect(clave.startsWith(`${carpeta}/`)).toBe(true);
      const archivo = await almacen.leer(clave);
      expect(archivo.mime).toBe('image/jpeg');
      expect(archivo.contenido.equals(JPEG_VALIDO)).toBe(true);
      await almacen.eliminar(clave);
      await almacen.eliminar(clave);
      expect(await almacen.leer(clave)).toBeNull();
    });
  });

  describe('driver local con las carpetas nuevas', () => {
    let raiz;
    beforeEach(() => {
      raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'vetsaas-img-'));
    });
    afterEach(() => fs.rmSync(raiz, { recursive: true, force: true }));

    it.each(CARPETAS)('crea la subcarpeta %s, guarda y lee', async (carpeta) => {
      const almacen = crearAlmacenLocal(raiz);
      const clave = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta });
      expect(fs.existsSync(path.join(raiz, carpeta))).toBe(true);
      expect((await almacen.leer(clave)).contenido.equals(PNG_VALIDO)).toBe(true);
    });

    it('un traversal con una carpeta nueva sigue rechazado', async () => {
      const almacen = crearAlmacenLocal(raiz);
      await expect(almacen.leer('productos/../../secreto.png')).rejects.toThrow('Clave de archivo inválida');
      await expect(almacen.eliminar('adopciones/../x.png')).rejects.toThrow('Clave de archivo inválida');
    });
  });

  it('driver bd: las carpetas nuevas se guardan en la tabla archivos y se recuperan', async () => {
    const db = createFakePrisma();
    const almacen = crearAlmacenBd(db);
    const clave = await almacen.guardar({ contenido: WEBP_VALIDO, mime: 'image/webp', carpeta: 'adopciones' });
    expect(db.$tabla('archivo').map((a) => a.clave)).toEqual([clave]);
    expect((await almacen.leer(clave)).mime).toBe('image/webp');
    await almacen.eliminar(clave);
    expect(db.$tabla('archivo')).toEqual([]);
  });
});

describe('storage/imagen.js', () => {
  it.each([
    ['PNG', PNG_VALIDO, { mime: 'image/png', ext: 'png' }],
    ['JPEG', JPEG_VALIDO, { mime: 'image/jpeg', ext: 'jpg' }],
    ['WebP', WEBP_VALIDO, { mime: 'image/webp', ext: 'webp' }],
  ])('detecta %s por sus primeros bytes', (_n, contenido, esperado) => {
    expect(detectarTipoImagen(contenido)).toEqual(esperado);
  });

  it.each([
    ['SVG con script', SVG],
    ['GIF', GIF],
    ['texto con nombre de imagen', TEXTO],
    ['RIFF que no es WebP (WAV)', WAV],
    ['buffer vacío', Buffer.alloc(0)],
    ['PNG truncado', PNG_VALIDO.subarray(0, 5)],
    ['RIFF truncado antes de WEBP', Buffer.from('RIFF\0\0\0\0WE')],
    ['un string', 'GIF89a'],
    ['null', null],
  ])('rechaza %s', (_n, contenido) => {
    expect(detectarTipoImagen(contenido)).toBeNull();
  });

  it('extensionDeMime y versionDeClave', () => {
    expect(extensionDeMime('image/jpeg')).toBe('jpg');
    expect(extensionDeMime('image/gif')).toBeUndefined();
    const uuid = crypto.randomUUID();
    expect(versionDeClave(`productos/${uuid}.png`)).toBe(uuid.slice(0, 8));
    expect(versionDeClave(null)).toBeNull();
    expect(versionDeClave('')).toBeNull();
  });
});

describe('enviarImagen: cabeceras defensivas', () => {
  const app = (nombre, archivo) => {
    const a = express();
    a.get('/img', (req, res) => enviarImagen(res, archivo, nombre));
    return a;
  };

  it.each([
    ['logo', 'image/png', PNG_VALIDO, 'png'],
    ['producto', 'image/jpeg', JPEG_VALIDO, 'jpg'],
    ['foto', 'image/webp', WEBP_VALIDO, 'webp'],
  ])('sirve %s con tipo, nosniff, CSP sandbox, inline, caché inmutable y CORP cross-origin', async (nombre, mime, contenido, ext) => {
    const res = await request(app(nombre, { contenido, mime })).get('/img').buffer(true).parse((r, cb) => {
      const trozos = [];
      r.on('data', (c) => trozos.push(c));
      r.on('end', () => cb(null, Buffer.concat(trozos)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe(mime);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
    expect(res.headers['content-disposition']).toBe(`inline; filename="${nombre}.${ext}"`);
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.body.equals(contenido)).toBe(true);
  });
});

describe('middlewares de subida por campo', () => {
  function crearApp(middleware) {
    const app = express();
    app.post('/subir', middleware, (req, res) => res.json({ campo: req.file.fieldname, tamano: req.file.size }));
    app.use(errorHandler);
    return app;
  }
  const enviar = (middleware, campo, contenido = PNG_VALIDO) =>
    request(crearApp(middleware)).post('/subir').attach(campo, contenido, { filename: 'x.png', contentType: 'image/png' });

  it('constantes: campos `imagen` y `foto`, 1 MiB para todos, y los alias del logo se conservan', () => {
    expect(CAMPO_IMAGEN_PRODUCTO).toBe('imagen');
    expect(CAMPO_FOTO_ADOPCION).toBe('foto');
    expect(MAX_BYTES_IMAGEN).toBe(1024 * 1024);
    expect(MAX_BYTES_LOGO).toBe(MAX_BYTES_IMAGEN);
    expect(LIMITES_LOGO).toBe(LIMITES_IMAGEN);
    expect(LIMITES_IMAGEN).toEqual({ fileSize: 1048576, files: 1, fields: 0, parts: 1, fieldNameSize: 20 });
  });

  it.each([
    ['subirImagenProducto', subirImagenProducto, 'imagen'],
    ['subirFotoAdopcion', subirFotoAdopcion, 'foto'],
    ['subirLogo', subirLogo, 'logo'],
    ['subirImagen("otro")', () => subirImagen('otro'), 'otro'],
  ])('%s acepta un archivo en el campo `%s`', async (_n, fabrica, campo) => {
    const res = await enviar(fabrica(), campo);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ campo, tamano: PNG_VALIDO.length });
  });

  it.each([
    ['subirImagenProducto', subirImagenProducto, 'imagen', 'foto'],
    ['subirFotoAdopcion', subirFotoAdopcion, 'foto', 'logo'],
  ])('%s rechaza otro campo con 400 que nombra el campo esperado', async (_n, fabrica, campo, equivocado) => {
    const res = await enviar(fabrica(), equivocado);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0]).toEqual({ campo: equivocado, mensaje: `El archivo debe enviarse en el campo "${campo}"` });
  });

  it('un campo de texto sin archivo (fields = 0): 400', async () => {
    const res = await request(crearApp(subirFotoAdopcion())).post('/subir').field('a', 'b');
    expect(res.status).toBe(400);
  });

  it('sin multipart: 400 ARCHIVO_REQUERIDO nombrando el campo', async () => {
    const res = await request(crearApp(subirFotoAdopcion())).post('/subir').send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('ARCHIVO_REQUERIDO');
    expect(res.body.message).toContain('"foto"');
  });

  it('más de 1 MiB: 413 ARCHIVO_DEMASIADO_GRANDE; exactamente 1 MiB pasa', async () => {
    const grande = await enviar(subirImagenProducto(), 'imagen', pngDeTamano(MAX_BYTES_IMAGEN + 1));
    expect(grande.status).toBe(413);
    expect(grande.body.error.code).toBe('ARCHIVO_DEMASIADO_GRANDE');
    const justo = await enviar(subirImagenProducto(), 'imagen', pngDeTamano(MAX_BYTES_IMAGEN));
    expect(justo.status).toBe(200);
  });

  it('dos archivos en una petición (parts = 1): 400', async () => {
    const res = await request(crearApp(subirFotoAdopcion()))
      .post('/subir')
      .attach('foto', PNG_VALIDO, { filename: 'a.png', contentType: 'image/png' })
      .attach('foto', PNG_VALIDO, { filename: 'b.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
  });

  it('traducirErrorMulter usa `logo` por defecto y el campo indicado cuando se pasa', () => {
    const multer = require('multer');
    const error = new multer.MulterError('LIMIT_PART_COUNT');
    expect(traducirErrorMulter(error).details[0].mensaje).toContain('"logo"');
    expect(traducirErrorMulter(error, 'foto').details[0].mensaje).toContain('"foto"');
  });
});

describe('imágenes demo generadas (prisma/imagenes-demo.js)', () => {
  it('crc32 coincide con el valor conocido de "123456789" (0xCBF43926)', () => {
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926);
  });

  it.each([
    ['PERRO'],
    ['GATO'],
    ['CONEJO'],
    ['AVE'],
    ['OTRO'],
  ])('imagenDeMascota(%s) es un PNG válido de 400x300, pequeño y determinista; cada variante cambia la imagen', (especie) => {
    const a = imagenDeMascota('Luna', especie, 0);
    expect(detectarTipoImagen(a)).toEqual({ mime: 'image/png', ext: 'png' });
    expect(a.readUInt32BE(16)).toBe(ANCHO);
    expect(a.readUInt32BE(20)).toBe(ALTO);
    expect(a.length).toBeLessThan(50 * 1024);
    expect(imagenDeMascota('Luna', especie, 0).equals(a)).toBe(true);
    expect(imagenDeMascota('Luna', especie, 1).equals(a)).toBe(false);
    expect(imagenDeMascota('Otra', especie, 0).equals(a)).toBe(false);
  });

  it.each(['ALIMENTO', 'HIGIENE', 'MEDICAMENTO_VENTA_LIBRE', 'ACCESORIO', 'OTRO'])(
    'imagenDeProducto(%s) es un PNG válido, pequeño y determinista',
    (categoria) => {
      const a = imagenDeProducto('Producto', categoria);
      expect(detectarTipoImagen(a)).toEqual({ mime: 'image/png', ext: 'png' });
      expect(a.length).toBeLessThan(50 * 1024);
      expect(imagenDeProducto('Producto', categoria).equals(a)).toBe(true);
    }
  );

  it('el PNG tiene los bloques IHDR, IDAT e IEND con CRC correcto', () => {
    const png = codificarPng(2, 2, Buffer.alloc(12, 200));
    let pos = 8;
    const tipos = [];
    while (pos < png.length) {
      const largo = png.readUInt32BE(pos);
      const cuerpo = png.subarray(pos + 4, pos + 8 + largo);
      expect(png.readUInt32BE(pos + 8 + largo)).toBe(crc32(cuerpo));
      tipos.push(cuerpo.subarray(0, 4).toString('ascii'));
      pos += 12 + largo;
    }
    expect(tipos).toEqual(['IHDR', 'IDAT', 'IEND']);
  });

  it('crearAlmacenParaSeed respeta STORAGE_DRIVER: memoria, bd (con el cliente del seed), local y un valor inválido', async () => {
    expect(crearAlmacenParaSeed({}, { STORAGE_DRIVER: 'memoria' }).nombre).toBe('memoria');
    const db = createFakePrisma();
    const bd = crearAlmacenParaSeed(db, { STORAGE_DRIVER: 'bd' });
    expect(bd.nombre).toBe('bd');
    const clave = await bd.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'productos' });
    expect(db.$tabla('archivo').map((a) => a.clave)).toEqual([clave]);

    const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'vetsaas-seed-'));
    try {
      const local = crearAlmacenParaSeed({}, { STORAGE_DRIVER: 'local', UPLOADS_DIR: raiz });
      expect(local.nombre).toBe('local');
      const claveLocal = await local.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'adopciones' });
      expect(fs.existsSync(path.join(raiz, claveLocal))).toBe(true);
      expect(crearAlmacenParaSeed({}, {}).nombre).toBe('local'); // por defecto: local (carpeta backend/uploads, sin escribir)
    } finally {
      fs.rmSync(raiz, { recursive: true, force: true });
    }
    expect(() => crearAlmacenParaSeed({}, { STORAGE_DRIVER: 's3' })).toThrow('STORAGE_DRIVER inválido');
  });
});
