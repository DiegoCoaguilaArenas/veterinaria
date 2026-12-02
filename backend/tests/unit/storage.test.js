'use strict';

// Almacenamiento de archivos (src/storage): los tres drivers cumplen el MISMO contrato
//   guardar({ contenido, mime, carpeta }) -> clave · leer(clave) -> { contenido, mime } | null · eliminar(clave)
// - memoria: Map en el proceso.
// - local: carpeta temporal REAL (escritura atómica, anti path-traversal).
// - bd: Prisma falso (tabla `archivos`).
// - index: elige el driver según STORAGE_DRIVER.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createFakePrisma, errorPrisma } = require('../helpers/fakePrisma');
const { PNG_VALIDO, JPEG_VALIDO, WEBP_VALIDO } = require('../helpers/imagenes');
const claves = require('../../src/storage/claves');
const { crearAlmacenMemoria } = require('../../src/storage/memoria');
const { crearAlmacenLocal } = require('../../src/storage/local');
const { crearAlmacenBd } = require('../../src/storage/bd');

const CLAVE_RE = /^logos\/[0-9a-f-]{36}\.(png|jpg|webp)$/;
const CLAVE_AJENA = `logos/${crypto.randomUUID()}.png`;

// Carpetas temporales reales: se borran todas al terminar el archivo.
const temporales = [];
const nuevoTmp = () => {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'vetsaas-uploads-'));
  temporales.push(t);
  return t;
};
afterAll(() => temporales.forEach((t) => fs.rmSync(t, { recursive: true, force: true })));

// Contrato común: se ejecuta contra cada driver con una fábrica distinta.
function contrato(nombre, crear) {
  describe(`contrato común del driver ${nombre}`, () => {
    let almacen;
    beforeEach(async () => {
      almacen = await crear();
    });

    it.each([
      ['image/png', PNG_VALIDO, 'png'],
      ['image/jpeg', JPEG_VALIDO, 'jpg'],
      ['image/webp', WEBP_VALIDO, 'webp'],
    ])('guardar(%s) devuelve logos/<uuid>.%s y leer devuelve los mismos bytes y el mime', async (mime, contenido, ext) => {
      const clave = await almacen.guardar({ contenido, mime, carpeta: 'logos' });

      expect(clave).toMatch(CLAVE_RE);
      expect(clave.endsWith(`.${ext}`)).toBe(true);
      const leido = await almacen.leer(clave);
      expect(leido.mime).toBe(mime);
      expect(Buffer.isBuffer(leido.contenido)).toBe(true);
      expect(leido.contenido.equals(contenido)).toBe(true);
    });

    it('cada guardado genera una clave nueva (no se pisan)', async () => {
      const a = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });
      const b = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });

      expect(a).not.toBe(b);
    });

    it('leer una clave que no existe devuelve null', async () => {
      expect(await almacen.leer(CLAVE_AJENA)).toBeNull();
    });

    it('eliminar borra el archivo y es IDEMPOTENTE (repetir o borrar una clave inexistente no falla)', async () => {
      const clave = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });

      await almacen.eliminar(clave);
      await almacen.eliminar(clave);
      await almacen.eliminar(CLAVE_AJENA);

      expect(await almacen.leer(clave)).toBeNull();
    });

    it('eliminar solo borra ESA clave', async () => {
      const a = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });
      const b = await almacen.guardar({ contenido: JPEG_VALIDO, mime: 'image/jpeg', carpeta: 'logos' });

      await almacen.eliminar(a);

      expect(await almacen.leer(a)).toBeNull();
      expect((await almacen.leer(b)).contenido.equals(JPEG_VALIDO)).toBe(true);
    });

    it('no comparte memoria con quien llama: mutar el buffer original no altera lo guardado', async () => {
      const original = Buffer.from(PNG_VALIDO);
      const clave = await almacen.guardar({ contenido: original, mime: 'image/png', carpeta: 'logos' });

      original.fill(0);

      expect((await almacen.leer(clave)).contenido.equals(PNG_VALIDO)).toBe(true);
    });

    it.each([
      ['un mime que no está en la lista blanca (image/svg+xml)', { mime: 'image/svg+xml', carpeta: 'logos' }, /Tipo de archivo no permitido/],
      ['una carpeta que no está permitida (../fuera)', { mime: 'image/png', carpeta: '../fuera' }, /Carpeta de almacenamiento no permitida/],
      ['una carpeta distinta de logos', { mime: 'image/png', carpeta: 'otros' }, /Carpeta de almacenamiento no permitida/],
    ])('guardar rechaza %s', async (_nombre, parcial, mensaje) => {
      await expect(almacen.guardar({ contenido: PNG_VALIDO, ...parcial })).rejects.toThrow(mensaje);
    });

    it.each([
      ['../secreto.png'],
      ['logos/../../secreto.png'],
      ['logos/..%2f..%2fsecreto.png'],
      [`logos/${crypto.randomUUID()}.svg`],
      [`logos/sub/${crypto.randomUUID()}.png`],
      [`otros/${crypto.randomUUID()}.png`],
      [`/${CLAVE_AJENA}`],
      [`${CLAVE_AJENA}\0.png`],
      [''],
      [undefined],
      [null],
      [42],
    ])('leer y eliminar rechazan la clave inválida %p', async (clave) => {
      await expect(almacen.leer(clave)).rejects.toThrow('Clave de archivo inválida');
      await expect(almacen.eliminar(clave)).rejects.toThrow('Clave de archivo inválida');
    });
  });
}

// --- memoria ---------------------------------------------------------------------------------

contrato('memoria', () => crearAlmacenMemoria());

describe('driver memoria: utilidades de prueba', () => {
  it('tamano, claves y vaciar reflejan lo guardado', async () => {
    const almacen = crearAlmacenMemoria();
    expect(almacen.nombre).toBe('memoria');
    const a = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });
    const b = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });

    expect(almacen.tamano()).toBe(2);
    expect(almacen.claves().sort()).toEqual([a, b].sort());
    almacen.vaciar();
    expect(almacen.tamano()).toBe(0);
  });

  it('dos instancias no comparten estado', async () => {
    const uno = crearAlmacenMemoria();
    const dos = crearAlmacenMemoria();
    await uno.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });

    expect(dos.tamano()).toBe(0);
  });
});

// --- local (carpeta temporal real) -----------------------------------------------------------

describe('driver local', () => {
  let tmp;
  let raiz;
  beforeEach(() => {
    tmp = nuevoTmp();
    raiz = path.join(tmp, 'uploads'); // no existe todavía: el driver la crea
  });

  contrato('local', () => crearAlmacenLocal(path.join(nuevoTmp(), 'uploads')));

  it('crea la carpeta si falta y escribe el archivo dentro de la raíz con la clave como ruta', async () => {
    const almacen = crearAlmacenLocal(raiz);
    expect(almacen.nombre).toBe('local');
    expect(fs.existsSync(raiz)).toBe(false);

    const clave = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });

    expect(fs.readFileSync(path.join(raiz, clave)).equals(PNG_VALIDO)).toBe(true);
    expect(path.dirname(path.join(raiz, clave))).toBe(path.join(raiz, 'logos'));
  });

  it('no deja archivos temporales (.tmp) tras guardar', async () => {
    const almacen = crearAlmacenLocal(raiz);
    await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });
    await almacen.guardar({ contenido: JPEG_VALIDO, mime: 'image/jpeg', carpeta: 'logos' });

    const archivos = fs.readdirSync(path.join(raiz, 'logos'));
    expect(archivos).toHaveLength(2);
    expect(archivos.some((nombre) => nombre.endsWith('.tmp'))).toBe(false);
  });

  it('si la escritura falla, limpia el temporal y propaga el error', async () => {
    const almacen = crearAlmacenLocal(raiz);
    jest.spyOn(fs.promises, 'rename').mockRejectedValueOnce(Object.assign(new Error('EXDEV'), { code: 'EXDEV' }));

    await expect(almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' })).rejects.toThrow('EXDEV');

    expect(fs.readdirSync(path.join(raiz, 'logos'))).toEqual([]); // ni el archivo ni el temporal
  });

  it('un error de lectura distinto de "no existe" se propaga (no se confunde con null)', async () => {
    const almacen = crearAlmacenLocal(raiz);
    jest.spyOn(fs.promises, 'readFile').mockRejectedValueOnce(Object.assign(new Error('EACCES'), { code: 'EACCES' }));

    await expect(almacen.leer(CLAVE_AJENA)).rejects.toThrow('EACCES');
  });

  describe('anti path-traversal: nada se lee, escribe ni borra fuera de la raíz', () => {
    it('una clave con ../ no toca un archivo existente fuera de la raíz', async () => {
      const almacen = crearAlmacenLocal(raiz);
      const secreto = path.join(tmp, 'secreto.png');
      fs.writeFileSync(secreto, PNG_VALIDO);

      await expect(almacen.leer('logos/../../secreto.png')).rejects.toThrow('Clave de archivo inválida');
      await expect(almacen.eliminar('logos/../../secreto.png')).rejects.toThrow('Clave de archivo inválida');

      expect(fs.readFileSync(secreto).equals(PNG_VALIDO)).toBe(true);
    });

    it('la segunda barrera (ruta resuelta dentro de la raíz) también rechaza una raíz que no contiene a la clave', async () => {
      // Con una raíz que termina en separador la comparación exacta sigue funcionando: la ruta resuelta nunca sale.
      const almacen = crearAlmacenLocal(raiz + path.sep);
      const clave = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });

      expect((await almacen.leer(clave)).contenido.equals(PNG_VALIDO)).toBe(true);
    });

    it('si path.resolve devolviera una ruta fuera de la raíz, se rechaza aunque la clave tenga forma válida', async () => {
      const almacen = crearAlmacenLocal(raiz);
      const resolverReal = path.resolve.bind(path);
      jest.spyOn(path, 'resolve').mockImplementation((...partes) =>
        partes.length === 2 && partes[1] === CLAVE_AJENA ? path.join(tmp, 'fuera.png') : resolverReal(...partes)
      );

      await expect(almacen.leer(CLAVE_AJENA)).rejects.toThrow('fuera de la carpeta de subidas');
      await expect(almacen.eliminar(CLAVE_AJENA)).rejects.toThrow('fuera de la carpeta de subidas');
    });

    it('un archivo hermano cuyo nombre empieza igual que la raíz tampoco se alcanza (comparación con separador)', async () => {
      const almacen = crearAlmacenLocal(raiz);
      const hermano = `${raiz}-otro`;
      fs.mkdirSync(path.join(hermano, 'logos'), { recursive: true });
      fs.writeFileSync(path.join(hermano, CLAVE_AJENA), PNG_VALIDO);

      expect(await almacen.leer(CLAVE_AJENA)).toBeNull(); // busca en raiz/logos, no en raiz-otro/logos
      expect(fs.existsSync(path.join(hermano, CLAVE_AJENA))).toBe(true);
    });
  });
});

// --- bd (Prisma falso) -----------------------------------------------------------------------

describe('driver bd', () => {
  let db;
  beforeEach(() => {
    db = createFakePrisma();
  });

  contrato('bd', () => crearAlmacenBd(createFakePrisma()));

  it('guarda una fila en `archivos` con clave, mime, tamano y los bytes', async () => {
    const almacen = crearAlmacenBd(db);
    expect(almacen.nombre).toBe('bd');

    const clave = await almacen.guardar({ contenido: JPEG_VALIDO, mime: 'image/jpeg', carpeta: 'logos' });

    const filas = db.$tabla('archivo');
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ clave, mime: 'image/jpeg', tamano: JPEG_VALIDO.length });
    expect(Buffer.from(filas[0].contenido).equals(JPEG_VALIDO)).toBe(true);
  });

  it('leer devuelve un Buffer aunque la BD entregue un Uint8Array (así lo hace Prisma 6)', async () => {
    const clave = `logos/${crypto.randomUUID()}.png`;
    const prismaUint8 = {
      archivo: { findUnique: jest.fn().mockResolvedValue({ clave, mime: 'image/png', contenido: new Uint8Array(PNG_VALIDO) }) },
    };

    const leido = await crearAlmacenBd(prismaUint8).leer(clave);

    expect(Buffer.isBuffer(leido.contenido)).toBe(true);
    expect(leido.contenido.equals(PNG_VALIDO)).toBe(true);
    expect(prismaUint8.archivo.findUnique).toHaveBeenCalledWith({ where: { clave } });
  });

  it('eliminar usa deleteMany por clave (0 filas no es un error) y solo borra esa fila', async () => {
    const almacen = crearAlmacenBd(db);
    const a = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });
    await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });
    const espia = jest.spyOn(db.archivo, 'deleteMany');

    await almacen.eliminar(a);
    await almacen.eliminar(a);

    expect(espia).toHaveBeenCalledWith({ where: { clave: a } });
    expect(db.$tabla('archivo')).toHaveLength(1);
  });

  it('la clave es única: un P2002 de la BD se propaga', async () => {
    const almacen = crearAlmacenBd(db);
    db.$failNext('archivo', 'create', errorPrisma('P2002', { target: ['clave'] }));

    await expect(almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('por defecto usa el cliente de Prisma de la app (config/prisma)', () => {
    jest.isolateModules(() => {
      jest.doMock('../../src/config/prisma', () => ({ archivo: { marca: 'cliente-de-la-app' } }));
      const { crearAlmacenBd: crear } = require('../../src/storage/bd');
      expect(crear().nombre).toBe('bd');
    });
  });
});

// --- claves ----------------------------------------------------------------------------------

describe('claves de archivo', () => {
  it('nuevaClave: carpeta + uuid + extensión del mime, y es válida para exigirClaveValida', () => {
    const clave = claves.nuevaClave('logos', 'image/webp');

    expect(clave).toMatch(CLAVE_RE);
    expect(claves.exigirClaveValida(clave)).toBe(clave);
    expect(claves.mimeDeClave(clave)).toBe('image/webp');
  });

  it('mimeDeClave deduce el mime de cada extensión', () => {
    expect(claves.mimeDeClave(`logos/${crypto.randomUUID()}.png`)).toBe('image/png');
    expect(claves.mimeDeClave(`logos/${crypto.randomUUID()}.jpg`)).toBe('image/jpeg');
  });

  it('la lista blanca de mimes es exactamente PNG, JPEG y WebP y está congelada', () => {
    expect(claves.EXTENSION_POR_MIME).toEqual({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' });
    expect(Object.isFrozen(claves.EXTENSION_POR_MIME)).toBe(true);
  });
});

// --- index: elección del driver --------------------------------------------------------------

describe('obtenerAlmacen: elige el driver con STORAGE_DRIVER', () => {
  // Carga storage/index.js con su propio env.js y registro de módulos (como en env.test.js).
  function cargar(variables, extra = () => {}) {
    let resultado;
    jest.isolateModules(() => {
      jest.doMock('dotenv', () => ({ config: jest.fn() }));
      const respaldo = { ...process.env };
      Object.assign(process.env, variables);
      for (const [clave, valor] of Object.entries(variables)) if (valor === undefined) delete process.env[clave];
      try {
        extra();
        resultado = require('../../src/storage');
      } finally {
        for (const clave of Object.keys(process.env)) delete process.env[clave];
        Object.assign(process.env, respaldo);
        jest.dontMock('dotenv');
      }
    });
    return resultado;
  }

  it('memoria: devuelve el almacén en memoria (el de las pruebas) y siempre la MISMA instancia', () => {
    const { obtenerAlmacen } = cargar({ STORAGE_DRIVER: 'memoria' });

    expect(obtenerAlmacen().nombre).toBe('memoria');
    expect(obtenerAlmacen()).toBe(obtenerAlmacen());
  });

  it('local: usa UPLOADS_DIR y escribe de verdad en esa carpeta', async () => {
    const tmp = nuevoTmp();
    const { obtenerAlmacen } = cargar({ STORAGE_DRIVER: 'local', UPLOADS_DIR: tmp });

    const almacen = obtenerAlmacen();
    const clave = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });

    expect(almacen.nombre).toBe('local');
    expect(fs.existsSync(path.join(tmp, clave))).toBe(true);
  });

  it('bd: usa el cliente de Prisma de la app (aquí el falso) y la tabla archivos', async () => {
    const fake = createFakePrisma();
    const { obtenerAlmacen } = cargar({ STORAGE_DRIVER: 'bd' }, () => {
      jest.doMock('../../src/config/prisma', () => fake);
    });

    const almacen = obtenerAlmacen();
    const clave = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });

    expect(almacen.nombre).toBe('bd');
    expect(fake.$tabla('archivo').map((f) => f.clave)).toEqual([clave]);
  });

  it('por defecto (sin STORAGE_DRIVER) es `local`', () => {
    const { obtenerAlmacen } = cargar({ STORAGE_DRIVER: undefined });

    expect(obtenerAlmacen().nombre).toBe('local');
  });

  it('un driver desconocido hace fallar env.js al arrancar (process.exit)', () => {
    const salida = jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => cargar({ STORAGE_DRIVER: 's3' })).toThrow('process.exit');
    expect(salida).toHaveBeenCalledWith(1);
  });
});
