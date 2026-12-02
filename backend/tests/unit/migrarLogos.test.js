'use strict';

// prisma/migrar-logos-a-bd.js: mueve los logos de disco (driver local) a la tabla `archivos` conservando la clave.
// Sin PostgreSQL ni la carpeta real de subidas: carpeta temporal + Prisma falso. Solo se prueba la función exportada;
// el bloque `require.main === module` (Prisma real) no se ejecuta al importarla.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { createFakePrisma } = require('../helpers/fakePrisma');
const { crearClinica } = require('../helpers/factories');
const { PNG_VALIDO, JPEG_VALIDO } = require('../helpers/imagenes');
const { crearAlmacenLocal } = require('../../src/storage/local');
const { crearAlmacenBd } = require('../../src/storage/bd');
const { crearAlmacenMemoria } = require('../../src/storage/memoria');
const { migrarLogosABd } = require('../../prisma/migrar-logos-a-bd');

let tmp;
let db;
let origen;
let destino;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vetsaas-migrar-'));
  db = createFakePrisma();
  origen = crearAlmacenLocal(path.join(tmp, 'uploads'));
  destino = crearAlmacenBd(db);
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** Clínica con un logo en disco: devuelve la clave. */
async function clinicaConLogoEnDisco(over = {}, contenido = PNG_VALIDO, mime = 'image/png') {
  const clave = await origen.guardar({ contenido, mime, carpeta: 'logos' });
  const clinica = crearClinica(db, { logoClave: clave, ...over });
  return { clave, clinica };
}

describe('migrarLogosABd', () => {
  it('copia a la BD cada logo de disco CON LA MISMA CLAVE (la clínica no se toca) y conserva bytes y tipo', async () => {
    const a = await clinicaConLogoEnDisco({ slug: 'a' }, PNG_VALIDO, 'image/png');
    const b = await clinicaConLogoEnDisco({ slug: 'b' }, JPEG_VALIDO, 'image/jpeg');

    const resultado = await migrarLogosABd({ prisma: db, origen, destino });

    expect(resultado).toEqual({ total: 2, migrados: 2, yaExistian: 0, sinArchivo: [] });
    const filas = db.$tabla('archivo');
    expect(filas.map((f) => f.clave).sort()).toEqual([a.clave, b.clave].sort());
    expect(filas.find((f) => f.clave === b.clave)).toMatchObject({ mime: 'image/jpeg', tamano: JPEG_VALIDO.length });
    expect((await destino.leer(a.clave)).contenido.equals(PNG_VALIDO)).toBe(true);
    // las clínicas siguen apuntando a la misma clave
    expect(db.$tabla('clinica').find((c) => c.id === a.clinica.id).logoClave).toBe(a.clave);
  });

  it('es idempotente: repetirla no duplica ni falla (las claves que ya están en la BD se saltan)', async () => {
    await clinicaConLogoEnDisco({ slug: 'a' });
    await migrarLogosABd({ prisma: db, origen, destino });

    const segunda = await migrarLogosABd({ prisma: db, origen, destino });

    expect(segunda).toEqual({ total: 1, migrados: 0, yaExistian: 1, sinArchivo: [] });
    expect(db.$tabla('archivo')).toHaveLength(1);
  });

  it('migra solo lo que falta cuando una parte ya estaba en la BD', async () => {
    const a = await clinicaConLogoEnDisco({ slug: 'a' });
    await migrarLogosABd({ prisma: db, origen, destino });
    const b = await clinicaConLogoEnDisco({ slug: 'b' }, JPEG_VALIDO, 'image/jpeg');

    const resultado = await migrarLogosABd({ prisma: db, origen, destino });

    expect(resultado).toMatchObject({ total: 2, migrados: 1, yaExistian: 1 });
    expect(db.$tabla('archivo').map((f) => f.clave).sort()).toEqual([a.clave, b.clave].sort());
  });

  it('un archivo que falta en disco se avisa y se salta; el resto sigue (no aborta)', async () => {
    const buena = await clinicaConLogoEnDisco({ slug: 'a' });
    const rota = await clinicaConLogoEnDisco({ slug: 'b' });
    await origen.eliminar(rota.clave);
    const log = jest.fn();

    const resultado = await migrarLogosABd({ prisma: db, origen, destino, log });

    expect(resultado).toEqual({ total: 2, migrados: 1, yaExistian: 0, sinArchivo: [rota.clave] });
    expect(db.$tabla('archivo').map((f) => f.clave)).toEqual([buena.clave]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining(rota.clave));
    expect(log.mock.calls.flat().join('\n')).toContain('AVISO');
  });

  it('ignora las clínicas sin logo subido (aunque tengan logoUrl) y no toca disco', async () => {
    crearClinica(db, { slug: 'sin-logo' });
    crearClinica(db, { slug: 'con-url', logoUrl: 'https://cdn.test/a.png' });

    const resultado = await migrarLogosABd({ prisma: db, origen, destino });

    expect(resultado).toEqual({ total: 0, migrados: 0, yaExistian: 0, sinArchivo: [] });
    expect(db.$tabla('archivo')).toHaveLength(0);
  });

  it('NO borra los archivos de disco (se retiran a mano)', async () => {
    const { clave } = await clinicaConLogoEnDisco();

    await migrarLogosABd({ prisma: db, origen, destino });

    expect((await origen.leer(clave)).contenido.equals(PNG_VALIDO)).toBe(true);
  });

  it('informa de cada logo migrado con el log recibido; sin log no escribe nada', async () => {
    const { clave } = await clinicaConLogoEnDisco();
    const log = jest.fn();

    await migrarLogosABd({ prisma: db, origen, destino, log });
    expect(log).toHaveBeenCalledWith(expect.stringContaining(clave));

    db.$reset();
    const salida = jest.spyOn(console, 'log').mockImplementation(() => {});
    crearClinica(db, { logoClave: clave });
    await migrarLogosABd({ prisma: db, origen, destino });
    expect(salida).not.toHaveBeenCalled();
  });

  it('funciona con cualquier par de almacenes con el mismo contrato (origen en memoria)', async () => {
    const enMemoria = crearAlmacenMemoria();
    const clave = await enMemoria.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });
    crearClinica(db, { logoClave: clave });

    const resultado = await migrarLogosABd({ prisma: db, origen: enMemoria, destino });

    expect(resultado.migrados).toBe(1);
  });
});

describe('guardar con una clave pedida (solo para restaurar)', () => {
  it.each([
    ['memoria', () => crearAlmacenMemoria()],
    ['bd', () => crearAlmacenBd(createFakePrisma())],
    ['local', () => crearAlmacenLocal(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vetsaas-clave-')), 'u'))],
  ])('driver %s: guarda con esa clave y la devuelve', async (_nombre, crear) => {
    const almacen = crear();
    const clave = 'logos/0a1b2c3d-1111-4222-8333-444455556666.png';

    expect(await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos', clave })).toBe(clave);
    expect((await almacen.leer(clave)).contenido.equals(PNG_VALIDO)).toBe(true);
  });

  it.each([
    ['una clave con ../', 'logos/../../x.png', 'image/png', /Clave de archivo inválida/],
    ['una clave con otra forma', 'cualquier-cosa.png', 'image/png', /Clave de archivo inválida/],
    ['un tipo que no coincide con la extensión', 'logos/0a1b2c3d-1111-4222-8333-444455556666.png', 'image/jpeg', /no coincide con la extensión/],
  ])('rechaza %s', async (_nombre, clave, mime, mensaje) => {
    const almacen = crearAlmacenMemoria();

    await expect(almacen.guardar({ contenido: PNG_VALIDO, mime, carpeta: 'logos', clave })).rejects.toThrow(mensaje);
    expect(almacen.tamano()).toBe(0);
  });
});
