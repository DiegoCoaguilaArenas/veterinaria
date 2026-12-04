jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración del módulo PRODUCTOS (tienda de la clínica) sobre la app completa con el Prisma falso y el almacenamiento
// en MEMORIA: CRUD del catálogo (ADMIN_CLINICA; el VETERINARIO solo consulta), imagen (magic bytes, 1 MiB, reemplazo),
// aislamiento entre clínicas (404) y el catálogo público (solo productos activos de clínicas activas, paginado).

const crypto = require('crypto');
const db = require('../../src/config/prisma');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { espiarErrores } = require('../helpers/logs');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearProducto, crearPedido } = require('../helpers/factories');
const { errorPrisma } = require('../helpers/fakePrisma');
const { PNG_VALIDO, JPEG_VALIDO, WEBP_VALIDO, SVG, GIF, TEXTO, pngDeTamano } = require('../helpers/imagenes');
const { obtenerAlmacen } = require('../../src/storage');

const almacen = obtenerAlmacen();
let esc;
beforeEach(() => {
  db.$reset();
  almacen.vaciar();
  esc = crearEscenario(db);
});

const RUTA = '/api/productos';
const publica = (clinicaId, extra = '') => `/api/public/clinicas/${clinicaId}/productos${extra}`;

function pedir(metodo, ruta, quien, body) {
  let req = api()[metodo.toLowerCase()](ruta);
  if (quien) req = req.set('Authorization', bearer(quien));
  return body === undefined ? req : req.send(body);
}

function subir(ruta, quien, archivo = {}) {
  const { campo = 'imagen', contenido = PNG_VALIDO, nombre = 'foto.png', tipo = 'image/png' } = archivo;
  let req = api().post(ruta);
  if (quien) req = req.set('Authorization', bearer(quien));
  return req.attach(campo, contenido, { filename: nombre, contentType: tipo });
}

const productos = () => db.$tabla('producto');
const filaDe = (id) => productos().find((p) => p.id === id);
const nombres = (data) => data.map((p) => p.nombre);
const campos = (error) => error.details.map((d) => d.campo);
const idInexistente = () => crypto.randomUUID();
const NUEVO = Object.freeze({ nombre: 'Collar', precio: 25.5, stock: 8, categoria: 'ACCESORIO' });

describe('GET /api/productos (panel)', () => {
  it('ADMIN_CLINICA y VETERINARIO ven solo los de su clínica, por nombre, con meta de paginación', async () => {
    crearProducto(db, esc.clinicas.A.id, { nombre: 'B-producto' });
    crearProducto(db, esc.clinicas.A.id, { nombre: 'A-producto' });
    crearProducto(db, esc.clinicas.B.id, { nombre: 'De otra clínica' });

    for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1]) {
      const res = await pedir('GET', RUTA, quien);
      expect(nombres(esperarExito(res))).toEqual(['A-producto', 'B-producto']);
      expect(res.body.meta).toEqual({ total: 2, pagina: 1, limite: 12, paginas: 1 });
    }
  });

  it('serializa el precio como número, la categoría con su nombre, stockBajo e imagenUrl; nunca la clave interna', async () => {
    const p = crearProducto(db, esc.clinicas.A.id, { precio: 12.5, stock: 3, categoria: 'HIGIENE' });
    const clave = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'productos' });
    await db.producto.updateMany({ where: { id: p.id }, data: { imagenClave: clave } });

    const res = await pedir('GET', RUTA, esc.usuarios.adminA);
    const [dato] = esperarExito(res);
    expect(dato).toMatchObject({ id: p.id, precio: 12.5, stock: 3, stockBajo: true, categoria: 'HIGIENE', categoriaNombre: 'Higiene', activo: true });
    expect(dato.imagenUrl).toBe(`/public/clinicas/${esc.clinicas.A.id}/productos/${p.id}/imagen?v=${clave.split('/')[1].slice(0, 8)}`);
    expect(res.text).not.toContain('imagenClave');
    expect(res.text).not.toContain(clave);
  });

  it('filtros: categoría, activo, bajoStock y texto (nombre o descripción, sin distinguir mayúsculas)', async () => {
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Alimento perro', categoria: 'ALIMENTO', stock: 50 });
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Shampoo', descripcion: 'Para perros sensibles', categoria: 'HIGIENE', stock: 2 });
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Collar', categoria: 'ACCESORIO', activo: false, stock: 5 });
    const ver = async (q) => nombres(esperarExito(await pedir('GET', `${RUTA}?${q}`, esc.usuarios.adminA)));

    expect(await ver('categoria=HIGIENE')).toEqual(['Shampoo']);
    expect(await ver('activo=false')).toEqual(['Collar']);
    expect(await ver('activo=true')).toEqual(['Alimento perro', 'Shampoo']);
    expect(await ver('bajoStock=true')).toEqual(['Collar', 'Shampoo']);
    expect(await ver('q=PERRO')).toEqual(['Alimento perro', 'Shampoo']);
    expect(await ver('q=perro&categoria=ALIMENTO')).toEqual(['Alimento perro']);
  });

  it('paginación: pagina y limite, meta con total y número de páginas', async () => {
    for (const n of ['A', 'B', 'C', 'D', 'E']) crearProducto(db, esc.clinicas.A.id, { nombre: n });
    const res = await pedir('GET', `${RUTA}?pagina=2&limite=2`, esc.usuarios.adminA);
    expect(nombres(esperarExito(res))).toEqual(['C', 'D']);
    expect(res.body.meta).toEqual({ total: 5, pagina: 2, limite: 2, paginas: 3 });
    const fuera = await pedir('GET', `${RUTA}?pagina=9&limite=2`, esc.usuarios.adminA);
    expect(esperarExito(fuera)).toEqual([]);
    expect(fuera.body.meta.total).toBe(5);
  });

  it.each([
    ['limite 0', 'limite=0'],
    ['limite mayor que 50', 'limite=51'],
    ['pagina 0', 'pagina=0'],
    ['pagina no numérica', 'pagina=abc'],
    ['categoría desconocida', 'categoria=JUGUETE'],
    ['activo inválido', 'activo=quizas'],
    ['parámetro desconocido', 'clinicaId=x'],
    ['texto vacío', 'q='],
  ])('%s -> 400 VALIDATION_ERROR', async (_n, query) => {
    esperarError(await pedir('GET', `${RUTA}?${query}`, esc.usuarios.adminA), 400, 'VALIDATION_ERROR');
  });

  it.each([
    ['CLIENTE', 'cliente1'],
    ['SUPER_ADMIN', 'superAdmin'],
  ])('%s -> 403 ROL_NO_PERMITIDO y sin token -> 401', async (_rol, clave) => {
    esperarError(await pedir('GET', RUTA, esc.usuarios[clave]), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('GET', RUTA), 401, 'TOKEN_INVALIDO');
  });
});

describe('POST /api/productos', () => {
  it('ADMIN_CLINICA crea un producto en SU clínica (201); la clínica sale del token', async () => {
    const res = await pedir('POST', RUTA, esc.usuarios.adminA, NUEVO);
    const dato = esperarExito(res, 201);
    expect(dato).toMatchObject({ ...NUEVO, clinicaId: esc.clinicas.A.id, activo: true, descripcion: null, imagenUrl: null });
    expect(filaDe(dato.id)).toMatchObject({ clinicaId: esc.clinicas.A.id, nombre: 'Collar', stock: 8 });
    expect(Number(filaDe(dato.id).precio)).toBe(25.5);
  });

  it('defaults: stock 0, categoría OTRO y activo; descripción vacía se guarda como null', async () => {
    const dato = esperarExito(await pedir('POST', RUTA, esc.usuarios.adminB, { nombre: 'Algo', precio: 10, descripcion: '' }), 201);
    expect(dato).toMatchObject({ stock: 0, categoria: 'OTRO', activo: true, descripcion: null, clinicaId: esc.clinicas.B.id });
  });

  it('el nombre es único por clínica sin distinguir mayúsculas (409 PRODUCTO_DUPLICADO); en otra clínica sí se permite', async () => {
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Collar' });
    esperarError(await pedir('POST', RUTA, esc.usuarios.adminA, { ...NUEVO, nombre: 'COLLAR' }), 409, 'PRODUCTO_DUPLICADO');
    expect(productos()).toHaveLength(1);
    esperarExito(await pedir('POST', RUTA, esc.usuarios.adminB, NUEVO), 201);
  });

  it.each([
    ['sin nombre', { precio: 5 }, ['nombre']],
    ['sin precio', { nombre: 'Algo' }, ['precio']],
    ['precio negativo', { nombre: 'Algo', precio: -1 }, ['precio']],
    ['precio con 3 decimales', { nombre: 'Algo', precio: 1.234 }, ['precio']],
    ['stock negativo', { nombre: 'Algo', precio: 1, stock: -1 }, ['stock']],
    ['stock decimal', { nombre: 'Algo', precio: 1, stock: 1.5 }, ['stock']],
    ['categoría desconocida', { nombre: 'Algo', precio: 1, categoria: 'JUGUETE' }, ['categoria']],
    ['nombre de 1 carácter', { nombre: 'A', precio: 1 }, ['nombre']],
    ['nombre de 101 caracteres', { nombre: 'A'.repeat(101), precio: 1 }, ['nombre']],
    ['descripción de 1001 caracteres', { nombre: 'Algo', precio: 1, descripcion: 'A'.repeat(1001) }, ['descripcion']],
    ['clinicaId en el cuerpo', { ...NUEVO, clinicaId: crypto.randomUUID() }, ['clinicaId']],
    ['imagenClave en el cuerpo', { ...NUEVO, imagenClave: 'productos/x.png' }, ['imagenClave']],
  ])('%s -> 400 VALIDATION_ERROR y no se crea nada', async (_n, cuerpo, esperados) => {
    const error = esperarError(await pedir('POST', RUTA, esc.usuarios.adminA, cuerpo), 400, 'VALIDATION_ERROR');
    expect(campos(error)).toEqual(expect.arrayContaining(esperados));
    expect(productos()).toHaveLength(0);
  });

  it.each([
    ['VETERINARIO', 'vetA1'],
    ['CLIENTE', 'cliente1'],
    ['SUPER_ADMIN', 'superAdmin'],
  ])('%s -> 403 ROL_NO_PERMITIDO (aunque el cuerpo sea inválido)', async (_r, clave) => {
    esperarError(await pedir('POST', RUTA, esc.usuarios[clave], {}), 403, 'ROL_NO_PERMITIDO');
    expect(productos()).toHaveLength(0);
  });
});

describe('GET /api/productos/:id', () => {
  it('ADMIN_CLINICA y VETERINARIO obtienen un producto de su clínica, también si está inactivo', async () => {
    const p = crearProducto(db, esc.clinicas.A.id, { nombre: 'Collar', precio: 12.5, activo: false });
    for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1]) {
      const res = await pedir('GET', `${RUTA}/${p.id}`, quien);
      expect(esperarExito(res)).toMatchObject({ id: p.id, nombre: 'Collar', precio: 12.5, activo: false });
      expect(res.body.message).toBe('Producto obtenido');
    }
  });

  it('el de otra clínica o inexistente -> 404; id no UUID -> 400; CLIENTE -> 403; sin sesión -> 401', async () => {
    const ajeno = crearProducto(db, esc.clinicas.B.id);
    esperarError(await pedir('GET', `${RUTA}/${ajeno.id}`, esc.usuarios.adminA), 404, 'PRODUCTO_NO_ENCONTRADO');
    esperarError(await pedir('GET', `${RUTA}/${idInexistente()}`, esc.usuarios.adminA), 404, 'PRODUCTO_NO_ENCONTRADO');
    esperarError(await pedir('GET', `${RUTA}/abc`, esc.usuarios.adminA), 400, 'VALIDATION_ERROR');
    esperarError(await pedir('GET', `${RUTA}/${ajeno.id}`, esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('GET', `${RUTA}/${ajeno.id}`), 401, 'TOKEN_INVALIDO');
  });
});

describe('PUT /api/productos/:id', () => {
  const COMPLETO = Object.freeze({ nombre: 'Collar nuevo', precio: 30, stock: 4, categoria: 'HIGIENE', activo: false });

  it('reemplaza el producto: la descripción ausente queda en null y la imagen se conserva', async () => {
    const p = crearProducto(db, esc.clinicas.A.id, { descripcion: 'Anterior', stock: 9 });
    await db.producto.updateMany({ where: { id: p.id }, data: { imagenClave: 'productos/abcdef12.png' } });

    const res = await pedir('PUT', `${RUTA}/${p.id}`, esc.usuarios.adminA, COMPLETO);
    expect(esperarExito(res)).toMatchObject({ ...COMPLETO, descripcion: null });
    expect(filaDe(p.id)).toMatchObject({ nombre: 'Collar nuevo', stock: 4, descripcion: null, imagenClave: 'productos/abcdef12.png' });
  });

  it('conservar el propio nombre está bien; usar el de otro producto -> 409', async () => {
    const p = crearProducto(db, esc.clinicas.A.id, { nombre: 'Mío' });
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Ocupado' });
    esperarExito(await pedir('PUT', `${RUTA}/${p.id}`, esc.usuarios.adminA, { ...COMPLETO, nombre: 'MÍO' }));
    esperarError(await pedir('PUT', `${RUTA}/${p.id}`, esc.usuarios.adminA, { ...COMPLETO, nombre: 'ocupado' }), 409, 'PRODUCTO_DUPLICADO');
  });

  it('cuerpo incompleto o con campos extra -> 400 y no cambia nada (el stock no se pone a 0)', async () => {
    const p = crearProducto(db, esc.clinicas.A.id, { stock: 9 });
    const { stock, ...sinStock } = COMPLETO;
    const incompleto = await pedir('PUT', `${RUTA}/${p.id}`, esc.usuarios.adminA, sinStock);
    expect(campos(esperarError(incompleto, 400, 'VALIDATION_ERROR'))).toEqual(['stock']);
    esperarError(await pedir('PUT', `${RUTA}/${p.id}`, esc.usuarios.adminA, { ...COMPLETO, clinicaId: esc.clinicas.B.id }), 400, 'VALIDATION_ERROR');
    expect(filaDe(p.id).stock).toBe(9);
  });

  it('otra clínica o inexistente -> 404 sin tocarlo; VETERINARIO y CLIENTE -> 403', async () => {
    const ajeno = crearProducto(db, esc.clinicas.B.id, { nombre: 'Ajeno' });
    esperarError(await pedir('PUT', `${RUTA}/${ajeno.id}`, esc.usuarios.adminA, COMPLETO), 404, 'PRODUCTO_NO_ENCONTRADO');
    esperarError(await pedir('PUT', `${RUTA}/${idInexistente()}`, esc.usuarios.adminA, COMPLETO), 404, 'PRODUCTO_NO_ENCONTRADO');
    expect(filaDe(ajeno.id).nombre).toBe('Ajeno');
    esperarError(await pedir('PUT', `${RUTA}/${ajeno.id}`, esc.usuarios.vetA1, COMPLETO), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('PUT', `${RUTA}/${ajeno.id}`, esc.usuarios.cliente1, COMPLETO), 403, 'ROL_NO_PERMITIDO');
  });

  it('PUT con updateMany count 0 (el producto desaparece entre medias) -> 404', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    jest.spyOn(db.producto, 'updateMany').mockImplementationOnce(async () => ({ count: 0 }));
    esperarError(await pedir('PUT', `${RUTA}/${p.id}`, esc.usuarios.adminA, COMPLETO), 404, 'PRODUCTO_NO_ENCONTRADO');
  });
});

describe('PATCH /api/productos/:id', () => {
  it('cambia solo los campos enviados y deja el resto intacto', async () => {
    const p = crearProducto(db, esc.clinicas.A.id, { nombre: 'Viejo', precio: 10, stock: 5, categoria: 'OTRO', descripcion: 'x' });
    const dato = esperarExito(await pedir('PATCH', `${RUTA}/${p.id}`, esc.usuarios.adminA, { precio: 12.75, stock: 0, activo: false }));
    expect(dato).toMatchObject({ nombre: 'Viejo', precio: 12.75, stock: 0, activo: false, categoria: 'OTRO', descripcion: 'x' });
    expect(Number(filaDe(p.id).precio)).toBe(12.75);
  });

  it('descripción null (o vacía) la borra', async () => {
    const p = crearProducto(db, esc.clinicas.A.id, { descripcion: 'algo' });
    expect(esperarExito(await pedir('PATCH', `${RUTA}/${p.id}`, esc.usuarios.adminA, { descripcion: null })).descripcion).toBeNull();
    await db.producto.updateMany({ where: { id: p.id }, data: { descripcion: 'otra vez' } });
    expect(esperarExito(await pedir('PATCH', `${RUTA}/${p.id}`, esc.usuarios.adminA, { descripcion: '' })).descripcion).toBeNull();
  });

  it('renombrar: duplicado en la clínica (409), pero conservar el propio nombre o cambiar sus mayúsculas está bien', async () => {
    const a = crearProducto(db, esc.clinicas.A.id, { nombre: 'Uno' });
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Dos' });
    esperarError(await pedir('PATCH', `${RUTA}/${a.id}`, esc.usuarios.adminA, { nombre: 'dos' }), 409, 'PRODUCTO_DUPLICADO');
    expect(esperarExito(await pedir('PATCH', `${RUTA}/${a.id}`, esc.usuarios.adminA, { nombre: 'UNO' })).nombre).toBe('UNO');
  });

  it('un producto de otra clínica o inexistente -> 404 PRODUCTO_NO_ENCONTRADO y la fila ajena queda intacta', async () => {
    const ajeno = crearProducto(db, esc.clinicas.B.id, { nombre: 'Ajeno', precio: 7 });
    esperarError(await pedir('PATCH', `${RUTA}/${ajeno.id}`, esc.usuarios.adminA, { precio: 1 }), 404, 'PRODUCTO_NO_ENCONTRADO');
    esperarError(await pedir('PATCH', `${RUTA}/${idInexistente()}`, esc.usuarios.adminA, { precio: 1 }), 404, 'PRODUCTO_NO_ENCONTRADO');
    expect(Number(filaDe(ajeno.id).precio)).toBe(7);
  });

  it.each([
    ['cuerpo vacío', {}],
    ['campo desconocido', { clinicaId: crypto.randomUUID() }],
    ['imagenClave', { imagenClave: 'x' }],
    ['precio inválido', { precio: -3 }],
    ['nombre null', { nombre: null }],
  ])('%s -> 400 VALIDATION_ERROR', async (_n, cuerpo) => {
    const p = crearProducto(db, esc.clinicas.A.id);
    esperarError(await pedir('PATCH', `${RUTA}/${p.id}`, esc.usuarios.adminA, cuerpo), 400, 'VALIDATION_ERROR');
  });

  it('id que no es UUID -> 400; VETERINARIO y CLIENTE -> 403', async () => {
    esperarError(await pedir('PATCH', `${RUTA}/no-es-uuid`, esc.usuarios.adminA, { stock: 1 }), 400, 'VALIDATION_ERROR');
    const p = crearProducto(db, esc.clinicas.A.id);
    esperarError(await pedir('PATCH', `${RUTA}/${p.id}`, esc.usuarios.vetA1, { stock: 1 }), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('PATCH', `${RUTA}/${p.id}`, esc.usuarios.cliente1, { stock: 1 }), 403, 'ROL_NO_PERMITIDO');
  });
});

describe('DELETE /api/productos/:id', () => {
  it('borra un producto sin pedidos (204) y su imagen del almacenamiento', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    esperarExito(await subir(`${RUTA}/${p.id}/imagen`, esc.usuarios.adminA));
    expect(almacen.tamano()).toBe(1);
    esperarExito(await pedir('DELETE', `${RUTA}/${p.id}`, esc.usuarios.adminA), 204);
    expect(productos()).toHaveLength(0);
    expect(almacen.tamano()).toBe(0);
  });

  it('con pedidos -> 409 PRODUCTO_CON_PEDIDOS y no se borra nada (se desactiva en su lugar)', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: p, cantidad: 1 }]);
    esperarError(await pedir('DELETE', `${RUTA}/${p.id}`, esc.usuarios.adminA), 409, 'PRODUCTO_CON_PEDIDOS');
    expect(productos()).toHaveLength(1);
    esperarExito(await pedir('PATCH', `${RUTA}/${p.id}`, esc.usuarios.adminA, { activo: false }));
  });

  it('otra clínica / inexistente -> 404; VETERINARIO -> 403; el borrado ajeno no ocurre', async () => {
    const ajeno = crearProducto(db, esc.clinicas.B.id);
    esperarError(await pedir('DELETE', `${RUTA}/${ajeno.id}`, esc.usuarios.adminA), 404, 'PRODUCTO_NO_ENCONTRADO');
    esperarError(await pedir('DELETE', `${RUTA}/${idInexistente()}`, esc.usuarios.adminA), 404, 'PRODUCTO_NO_ENCONTRADO');
    esperarError(await pedir('DELETE', `${RUTA}/${ajeno.id}`, esc.usuarios.vetB1), 403, 'ROL_NO_PERMITIDO');
    expect(productos()).toHaveLength(1);
  });

  it('un fallo al borrar el archivo no rompe la operación (solo se registra)', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    await subir(`${RUTA}/${p.id}/imagen`, esc.usuarios.adminA);
    const errores = espiarErrores();
    jest.spyOn(almacen, 'eliminar').mockRejectedValueOnce(new Error('disco lleno'));
    esperarExito(await pedir('DELETE', `${RUTA}/${p.id}`, esc.usuarios.adminA), 204);
    expect(errores).toHaveBeenCalled();
  });
});

describe('imagen del producto', () => {
  const ruta = (p) => `${RUTA}/${p.id}/imagen`;

  it.each([
    ['PNG', PNG_VALIDO, 'image/png'],
    ['JPEG', JPEG_VALIDO, 'image/jpeg'],
    ['WebP', WEBP_VALIDO, 'image/webp'],
  ])('sube un %s (200), guarda solo la clave y devuelve imagenUrl', async (_n, contenido, mime) => {
    const p = crearProducto(db, esc.clinicas.A.id);
    const dato = esperarExito(await subir(ruta(p), esc.usuarios.adminA, { contenido, tipo: mime }));
    expect(dato.imagenUrl).toMatch(new RegExp(`^/public/clinicas/${esc.clinicas.A.id}/productos/${p.id}/imagen\\?v=[0-9a-f]{8}$`));
    expect(filaDe(p.id).imagenClave).toMatch(/^productos\/[0-9a-f-]{36}\.(png|jpg|webp)$/);
    expect((await almacen.leer(filaDe(p.id).imagenClave)).mime).toBe(mime);
  });

  it('el tipo se decide por los bytes: se ignoran el nombre y el tipo declarado', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    esperarExito(await subir(ruta(p), esc.usuarios.adminA, { contenido: JPEG_VALIDO, nombre: 'cualquiera.svg', tipo: 'image/svg+xml' }));
    expect((await almacen.leer(filaDe(p.id).imagenClave)).mime).toBe('image/jpeg');
  });

  it.each([
    ['SVG con script', SVG],
    ['GIF', GIF],
    ['texto con extensión de imagen', TEXTO],
  ])('rechaza %s (415 TIPO_ARCHIVO_NO_PERMITIDO) y no guarda nada', async (_n, contenido) => {
    const p = crearProducto(db, esc.clinicas.A.id);
    esperarError(await subir(ruta(p), esc.usuarios.adminA, { contenido, nombre: 'foto.png', tipo: 'image/png' }), 415, 'TIPO_ARCHIVO_NO_PERMITIDO');
    expect(almacen.tamano()).toBe(0);
    expect(filaDe(p.id).imagenClave).toBeNull();
  });

  it('más de 1 MiB -> 413 ARCHIVO_DEMASIADO_GRANDE; exactamente 1 MiB pasa', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    esperarError(await subir(ruta(p), esc.usuarios.adminA, { contenido: pngDeTamano(1024 * 1024 + 1) }), 413, 'ARCHIVO_DEMASIADO_GRANDE');
    expect(almacen.tamano()).toBe(0);
    esperarExito(await subir(ruta(p), esc.usuarios.adminA, { contenido: pngDeTamano(1024 * 1024) }));
  });

  it('campo equivocado -> 400; sin archivo / sin multipart -> 400 ARCHIVO_REQUERIDO', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    esperarError(await subir(ruta(p), esc.usuarios.adminA, { campo: 'logo' }), 400, 'VALIDATION_ERROR');
    esperarError(await pedir('POST', ruta(p), esc.usuarios.adminA, {}), 400, 'ARCHIVO_REQUERIDO');
    expect(almacen.tamano()).toBe(0);
  });

  it('reemplazar guarda la nueva y borra la anterior (un solo archivo por producto)', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    await subir(ruta(p), esc.usuarios.adminA);
    const primera = filaDe(p.id).imagenClave;
    await subir(ruta(p), esc.usuarios.adminA, { contenido: JPEG_VALIDO, tipo: 'image/jpeg' });
    const segunda = filaDe(p.id).imagenClave;
    expect(segunda).not.toBe(primera);
    expect(almacen.claves()).toEqual([segunda]);
  });

  it('producto de otra clínica / inexistente -> 404 y no queda ningún archivo huérfano', async () => {
    const ajeno = crearProducto(db, esc.clinicas.B.id);
    esperarError(await subir(ruta(ajeno), esc.usuarios.adminA), 404, 'PRODUCTO_NO_ENCONTRADO');
    esperarError(await subir(`${RUTA}/${idInexistente()}/imagen`, esc.usuarios.adminA), 404, 'PRODUCTO_NO_ENCONTRADO');
    expect(almacen.tamano()).toBe(0);
    expect(filaDe(ajeno.id).imagenClave).toBeNull();
  });

  it('VETERINARIO / CLIENTE -> 403 antes de procesar el cuerpo; sin token -> 401', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    esperarError(await subir(ruta(p), esc.usuarios.vetA1), 403, 'ROL_NO_PERMITIDO');
    esperarError(await subir(ruta(p), esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
    esperarError(await subir(ruta(p)), 401, 'TOKEN_INVALIDO');
    expect(almacen.tamano()).toBe(0);
  });

  it('si la BD falla al guardar, el archivo nuevo se elimina (sin huérfanos) y el error sale como 500', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    const errores = espiarErrores();
    db.$failNext('producto', 'updateMany', new Error('boom'));
    esperarError(await subir(ruta(p), esc.usuarios.adminA), 500, 'ERROR_INTERNO');
    expect(almacen.tamano()).toBe(0);
    expect(errores).toHaveBeenCalled();
  });

  it('si el producto desaparece justo antes de actualizar (count 0), 404 y sin huérfanos', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    const real = db.producto.updateMany;
    jest.spyOn(db.producto, 'updateMany').mockImplementationOnce(async () => ({ count: 0 }));
    esperarError(await subir(ruta(p), esc.usuarios.adminA), 404, 'PRODUCTO_NO_ENCONTRADO');
    expect(almacen.tamano()).toBe(0);
    expect(real).toBeDefined();
  });

  it('si no se puede borrar la imagen anterior, la operación sigue y solo se registra', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    await subir(ruta(p), esc.usuarios.adminA);
    const errores = espiarErrores();
    jest.spyOn(almacen, 'eliminar').mockRejectedValueOnce(new Error('sin permiso'));
    esperarExito(await subir(ruta(p), esc.usuarios.adminA, { contenido: JPEG_VALIDO, tipo: 'image/jpeg' }));
    expect(errores).toHaveBeenCalled();
  });

  describe('DELETE /api/productos/:id/imagen', () => {
    it('quita la imagen (clave y archivo); es idempotente', async () => {
      const p = crearProducto(db, esc.clinicas.A.id);
      await subir(ruta(p), esc.usuarios.adminA);
      expect(esperarExito(await pedir('DELETE', ruta(p), esc.usuarios.adminA)).imagenUrl).toBeNull();
      expect(almacen.tamano()).toBe(0);
      expect(filaDe(p.id).imagenClave).toBeNull();
      expect(esperarExito(await pedir('DELETE', ruta(p), esc.usuarios.adminA)).imagenUrl).toBeNull();
    });

    it('otra clínica -> 404; VETERINARIO -> 403', async () => {
      const ajeno = crearProducto(db, esc.clinicas.B.id);
      esperarError(await pedir('DELETE', ruta(ajeno), esc.usuarios.adminA), 404, 'PRODUCTO_NO_ENCONTRADO');
      esperarError(await pedir('DELETE', ruta(ajeno), esc.usuarios.vetB1), 403, 'ROL_NO_PERMITIDO');
    });
  });
});

describe('catálogo público: GET /api/public/clinicas/:clinicaId/productos', () => {
  it('sin token: solo productos ACTIVOS de la clínica, con campos públicos y meta', async () => {
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Visible', precio: 9.9, stock: 4, categoria: 'ALIMENTO' });
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Oculto', activo: false });
    crearProducto(db, esc.clinicas.B.id, { nombre: 'De B' });

    const res = await api().get(publica(esc.clinicas.A.id));
    const datos = esperarExito(res);
    expect(datos).toHaveLength(1);
    expect(datos[0]).toEqual({
      id: expect.any(String),
      nombre: 'Visible',
      descripcion: null,
      precio: 9.9,
      stock: 4,
      categoria: 'ALIMENTO',
      categoriaNombre: 'Alimento',
      imagenUrl: null,
    });
    expect(res.body.meta).toEqual({ total: 1, pagina: 1, limite: 12, paginas: 1 });
    expect(res.text).not.toContain('clinicaId');
    expect(res.text).not.toContain('imagenClave');
  });

  it('filtros por categoría y texto, y paginación', async () => {
    for (const [nombre, categoria] of [['Alimento A', 'ALIMENTO'], ['Alimento B', 'ALIMENTO'], ['Collar', 'ACCESORIO']]) {
      crearProducto(db, esc.clinicas.A.id, { nombre, categoria });
    }
    const ver = async (q) => nombres(esperarExito(await api().get(`${publica(esc.clinicas.A.id)}?${q}`)));
    expect(await ver('categoria=ACCESORIO')).toEqual(['Collar']);
    expect(await ver('q=alimento')).toEqual(['Alimento A', 'Alimento B']);
    expect(await ver('limite=1&pagina=2')).toEqual(['Alimento B']);
  });

  it('clínica suspendida o inexistente -> 404 CLINICA_NO_ENCONTRADA; id inválido o query inválida -> 400', async () => {
    crearProducto(db, esc.clinicas.S.id, { nombre: 'De suspendida' });
    esperarError(await api().get(publica(esc.clinicas.S.id)), 404, 'CLINICA_NO_ENCONTRADA');
    esperarError(await api().get(publica(idInexistente())), 404, 'CLINICA_NO_ENCONTRADA');
    esperarError(await api().get(publica('no-es-uuid')), 400, 'VALIDATION_ERROR');
    esperarError(await api().get(`${publica(esc.clinicas.A.id)}?limite=500`), 400, 'VALIDATION_ERROR');
  });

  describe('imagen pública', () => {
    async function conImagen(clinica = esc.clinicas.A, admin = esc.usuarios.adminA, contenido = PNG_VALIDO, tipo = 'image/png') {
      const p = crearProducto(db, clinica.id);
      await subir(`${RUTA}/${p.id}/imagen`, admin, { contenido, tipo });
      return p;
    }
    const binario = (url) =>
      api().get(url).buffer(true).parse((r, cb) => {
        const trozos = [];
        r.on('data', (c) => trozos.push(c));
        r.on('end', () => cb(null, Buffer.concat(trozos)));
      });

    it('sirve el binario sin token con tipo real y cabeceras defensivas', async () => {
      const p = await conImagen(esc.clinicas.A, esc.usuarios.adminA, JPEG_VALIDO, 'image/jpeg');
      const res = await binario(publica(esc.clinicas.A.id, `/${p.id}/imagen`));
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/jpeg');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
      expect(res.headers['content-disposition']).toBe('inline; filename="producto.jpg"');
      expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
      expect(res.body.equals(JPEG_VALIDO)).toBe(true);
    });

    it('la URL del listado público apunta a esta ruta', async () => {
      const p = await conImagen();
      const [dato] = esperarExito(await api().get(publica(esc.clinicas.A.id)));
      expect(dato.imagenUrl.startsWith(`/public/clinicas/${esc.clinicas.A.id}/productos/${p.id}/imagen?v=`)).toBe(true);
      expect((await binario(`/api${dato.imagenUrl}`)).status).toBe(200);
    });

    it.each([
      ['sin imagen', async () => crearProducto(db, esc.clinicas.A.id), () => esc.clinicas.A.id],
      ['producto inactivo', async () => {
        const p = await conImagen();
        await db.producto.updateMany({ where: { id: p.id }, data: { activo: false } });
        return p;
      }, () => esc.clinicas.A.id],
      ['producto de otra clínica (id cruzado)', async () => conImagen(esc.clinicas.B, esc.usuarios.adminB), () => esc.clinicas.A.id],
      ['clínica suspendida', async () => {
        const p = await conImagen(esc.clinicas.A);
        await db.clinica.updateMany({ where: { id: esc.clinicas.A.id }, data: { estado: 'SUSPENDIDA' } });
        return p;
      }, () => esc.clinicas.A.id],
      ['producto inexistente', async () => ({ id: idInexistente() }), () => esc.clinicas.A.id],
    ])('%s -> 404 IMAGEN_NO_ENCONTRADA', async (_n, preparar, clinicaId) => {
      const p = await preparar();
      esperarError(await api().get(publica(clinicaId(), `/${p.id}/imagen`)), 404, 'IMAGEN_NO_ENCONTRADA');
    });

    it('si el archivo ya no está en el almacenamiento -> 404 IMAGEN_NO_ENCONTRADA', async () => {
      const p = await conImagen();
      almacen.vaciar();
      esperarError(await api().get(publica(esc.clinicas.A.id, `/${p.id}/imagen`)), 404, 'IMAGEN_NO_ENCONTRADA');
    });

    it('ids que no son UUID -> 400', async () => {
      esperarError(await api().get(publica(esc.clinicas.A.id, '/no-es-uuid/imagen')), 400, 'VALIDATION_ERROR');
    });
  });
});

describe('carreras: el producto desaparece entre la lectura y la escritura', () => {
  it('PATCH con updateMany count 0 -> 404 PRODUCTO_NO_ENCONTRADO', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    jest.spyOn(db.producto, 'updateMany').mockImplementationOnce(async () => ({ count: 0 }));
    esperarError(await pedir('PATCH', `${RUTA}/${p.id}`, esc.usuarios.adminA, { stock: 1 }), 404, 'PRODUCTO_NO_ENCONTRADO');
  });

  it('DELETE con deleteMany count 0 -> 404 PRODUCTO_NO_ENCONTRADO', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    jest.spyOn(db.producto, 'deleteMany').mockImplementationOnce(async () => ({ count: 0 }));
    esperarError(await pedir('DELETE', `${RUTA}/${p.id}`, esc.usuarios.adminA), 404, 'PRODUCTO_NO_ENCONTRADO');
  });
});

describe('errores de base de datos', () => {
  it('un P2002 de carrera al crear (dos altas simultáneas con el mismo nombre) responde 409 DUPLICADO', async () => {
    db.$failNext('producto', 'create', errorPrisma('P2002', { target: ['clinica_id', 'nombre'] }));
    esperarError(await pedir('POST', RUTA, esc.usuarios.adminA, NUEVO), 409, 'DUPLICADO');
  });

  it('un fallo inesperado responde 500 sin filtrar detalles', async () => {
    espiarErrores();
    db.$failNext('producto', 'findMany', new Error('boom'));
    esperarError(await pedir('GET', RUTA, esc.usuarios.adminA), 500, 'ERROR_INTERNO');
  });
});
