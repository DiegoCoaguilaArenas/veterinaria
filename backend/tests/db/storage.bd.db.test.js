'use strict';

// Driver de almacenamiento `bd` contra PostgreSQL REAL (la tabla `archivos`, columna Bytea):
//   (a) ida y vuelta de bytes: lo guardado es EXACTAMENTE lo leído (los 256 valores de byte, sin truncar ni recodificar)
//   (b) `tamano` y `mime` se guardan tal cual; `leer` devuelve un Buffer
//   (c) `clave` es única en la BD (P2002 al repetirla)
//   (d) `eliminar` es idempotente y solo borra esa fila
//   (e) migrarLogosABd (prisma/migrar-logos-a-bd.js) escribe en la BD real con la clave que ya referencia la clínica
//
// Sin DATABASE_URL_TEST la suite se omite (describe.skip). Sin jest.mock: Prisma real.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { limpiarBd } = require('./limpiarBd');
const { crearClinica } = require('./datos');

const describeDb = process.env.DATABASE_URL_TEST ? describe : describe.skip;

// PNG real de 1x1 píxel.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);
// Los 256 valores de byte (incluye 0x00, que un TEXT truncaría) repetidos hasta ~64 KiB.
const TODOS_LOS_BYTES = Buffer.concat([PNG, ...Array.from({ length: 256 }, (_, i) => Buffer.alloc(256, i))]);

describeDb('Driver de almacenamiento `bd` sobre PostgreSQL real', () => {
  let prisma;
  let almacen;

  beforeAll(async () => {
    // require diferido: sin DATABASE_URL_TEST este código no se ejecuta (la suite está omitida).
    prisma = require('../../src/config/prisma');
    await prisma.$connect();
    almacen = require('../../src/storage/bd').crearAlmacenBd(prisma);
  });

  beforeEach(() => limpiarBd(prisma));

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  it('(a) ida y vuelta: los bytes guardados son EXACTAMENTE los leídos (con 0x00 y los 256 valores)', async () => {
    const clave = await almacen.guardar({ contenido: TODOS_LOS_BYTES, mime: 'image/png', carpeta: 'logos' });

    const leido = await almacen.leer(clave);

    expect(clave).toMatch(/^logos\/[0-9a-f-]{36}\.png$/);
    expect(Buffer.isBuffer(leido.contenido)).toBe(true);
    expect(leido.contenido.length).toBe(TODOS_LOS_BYTES.length);
    expect(leido.contenido.equals(TODOS_LOS_BYTES)).toBe(true);
    expect(leido.mime).toBe('image/png');
  });

  it('(b) la fila guarda mime, tamano y contenido; los tres tipos hacen la ida y vuelta', async () => {
    for (const [mime, ext] of [['image/png', 'png'], ['image/jpeg', 'jpg'], ['image/webp', 'webp']]) {
      const contenido = crypto.randomBytes(2048);
      const clave = await almacen.guardar({ contenido, mime, carpeta: 'logos' });

      const fila = await prisma.archivo.findUnique({ where: { clave } });

      expect(clave.endsWith(`.${ext}`)).toBe(true);
      expect(fila).toMatchObject({ clave, mime, tamano: 2048 });
      expect(Buffer.from(fila.contenido).equals(contenido)).toBe(true);
      expect((await almacen.leer(clave)).contenido.equals(contenido)).toBe(true);
    }
  });

  it('leer una clave que no existe devuelve null', async () => {
    expect(await almacen.leer(`logos/${crypto.randomUUID()}.png`)).toBeNull();
  });

  it('(c) clave única: guardar dos veces la MISMA clave lanza P2002 y la primera fila se conserva', async () => {
    const clave = `logos/${crypto.randomUUID()}.png`;
    await almacen.guardar({ contenido: PNG, mime: 'image/png', carpeta: 'logos', clave });

    await expect(almacen.guardar({ contenido: Buffer.from('otro'), mime: 'image/png', carpeta: 'logos', clave })).rejects.toMatchObject({
      code: 'P2002',
    });

    expect(await prisma.archivo.count()).toBe(1);
    expect((await almacen.leer(clave)).contenido.equals(PNG)).toBe(true);
  });

  it('(d) eliminar es idempotente (repetir o borrar una clave inexistente no falla) y solo borra esa fila', async () => {
    const a = await almacen.guardar({ contenido: PNG, mime: 'image/png', carpeta: 'logos' });
    const b = await almacen.guardar({ contenido: PNG, mime: 'image/png', carpeta: 'logos' });

    await almacen.eliminar(a);
    await almacen.eliminar(a);
    await almacen.eliminar(`logos/${crypto.randomUUID()}.png`);

    expect(await almacen.leer(a)).toBeNull();
    expect(await almacen.leer(b)).not.toBeNull();
    expect(await prisma.archivo.count()).toBe(1);
  });

  it('(e) la migración de logos de disco a la BD real conserva la clave de la clínica y es idempotente', async () => {
    const { crearAlmacenLocal } = require('../../src/storage/local');
    const { migrarLogosABd } = require('../../prisma/migrar-logos-a-bd');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vetsaas-migracion-db-'));
    try {
      const origen = crearAlmacenLocal(path.join(tmp, 'uploads'));
      const clave = await origen.guardar({ contenido: TODOS_LOS_BYTES, mime: 'image/png', carpeta: 'logos' });
      const clinica = await crearClinica(prisma, { logoClave: clave });

      const primera = await migrarLogosABd({ prisma, origen, destino: almacen });
      const segunda = await migrarLogosABd({ prisma, origen, destino: almacen });

      expect(primera).toEqual({ total: 1, migrados: 1, yaExistian: 0, sinArchivo: [] });
      expect(segunda).toEqual({ total: 1, migrados: 0, yaExistian: 1, sinArchivo: [] });
      expect((await almacen.leer(clave)).contenido.equals(TODOS_LOS_BYTES)).toBe(true);
      expect((await prisma.clinica.findUnique({ where: { id: clinica.id } })).logoClave).toBe(clave);
      expect(await prisma.archivo.count()).toBe(1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
