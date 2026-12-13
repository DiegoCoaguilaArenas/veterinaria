'use strict';

// prisma/migrar-imagenes-a-bd.js: copia de disco a la tabla `archivos` los logos, imágenes de productos y fotos de adopción.
const { migrarImagenesABd } = require('../../prisma/migrar-imagenes-a-bd');
const { crearAlmacenMemoria } = require('../../src/storage/memoria');

const LOGO = 'logos/11111111-1111-4111-8111-111111111111.png';
const PRODUCTO = 'productos/22222222-2222-4222-8222-222222222222.png';
const FOTO = 'adopciones/33333333-3333-4333-8333-333333333333.jpg';
const PERDIDA = 'productos/44444444-4444-4444-8444-444444444444.png';

const tabla = (filas) => ({ findMany: async () => filas });
const prismaDoble = () => ({
  clinica: tabla([{ logoClave: LOGO }, { logoClave: null }]),
  producto: tabla([{ imagenClave: PRODUCTO }, { imagenClave: PRODUCTO }, { imagenClave: PERDIDA }, { imagenClave: null }]),
  fotoAdopcion: tabla([{ clave: FOTO }]),
});

async function conArchivos() {
  const origen = crearAlmacenMemoria();
  await origen.guardar({ contenido: Buffer.from('logo'), mime: 'image/png', carpeta: 'logos', clave: LOGO });
  await origen.guardar({ contenido: Buffer.from('prod'), mime: 'image/png', carpeta: 'productos', clave: PRODUCTO });
  await origen.guardar({ contenido: Buffer.from('foto'), mime: 'image/jpeg', carpeta: 'adopciones', clave: FOTO });
  return origen;
}

describe('migrarImagenesABd', () => {
  it('copia cada imagen referenciada con su misma clave y avisa de las que faltan en disco', async () => {
    const origen = await conArchivos();
    const destino = crearAlmacenMemoria();
    const avisos = [];

    const r = await migrarImagenesABd({ prisma: prismaDoble(), origen, destino, log: (t) => avisos.push(t) });

    expect(r).toEqual({ total: 4, copiadas: 3, yaEstaban: 0, sinArchivo: [PERDIDA] });
    expect((await destino.leer(FOTO)).mime).toBe('image/jpeg');
    expect((await destino.leer(PRODUCTO)).contenido.toString()).toBe('prod');
    expect(avisos).toHaveLength(1);
  });

  it('al repetirlo no vuelve a escribir lo que ya está', async () => {
    const origen = await conArchivos();
    const destino = crearAlmacenMemoria();
    await migrarImagenesABd({ prisma: prismaDoble(), origen, destino });
    const guardar = jest.spyOn(destino, 'guardar');

    const r = await migrarImagenesABd({ prisma: prismaDoble(), origen, destino });

    expect(r).toEqual({ total: 4, copiadas: 0, yaEstaban: 3, sinArchivo: [PERDIDA] });
    expect(guardar).not.toHaveBeenCalled();
  });
});
