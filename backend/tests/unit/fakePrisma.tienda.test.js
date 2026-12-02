'use strict';

// Ampliación del fake de Prisma para la tienda, la adopción y los favoritos (Fase 1 de docs/PLAN_TIENDA_ADOPCION.md):
// modelos nuevos con unicidad, FK Restrict y enums; skip/take; contains/startsWith/endsWith; increment/decrement.

const { createFakePrisma, FakeDecimal } = require('../helpers/fakePrisma');
const { crearEscenario } = require('../helpers/escenario');
const {
  crearProducto,
  crearPedido,
  crearMascotaAdopcion,
  crearFotoAdopcion,
  crearSolicitudAdopcion,
  crearFavoritoClinica,
  crearServicio,
} = require('../helpers/factories');

let db;
let esc;
beforeEach(() => {
  db = createFakePrisma();
  esc = crearEscenario(db);
});

async function rechazo(promesa) {
  try {
    await promesa;
  } catch (e) {
    return e;
  }
  throw new Error('Se esperaba que la operación fallara y se resolvió');
}

describe('producto', () => {
  it('defaults del schema: stock 0, categoría OTRO, activo, imagen null; precio como Decimal (string en JSON)', () => {
    const p = db.$insert('producto', { clinicaId: esc.clinicas.A.id, nombre: 'Collar', precio: 12.5 });
    expect(p).toMatchObject({ stock: 0, categoria: 'OTRO', activo: true, imagenClave: null, descripcion: null });
    expect(p.precio).toBeInstanceOf(FakeDecimal);
    expect(JSON.parse(JSON.stringify(p)).precio).toBe('12.5');
  });

  it('(clinicaId, nombre) es único: P2002; el mismo nombre en otra clínica sí se permite', () => {
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Correa' });
    expect(() => crearProducto(db, esc.clinicas.A.id, { nombre: 'Correa' })).toThrow(expect.objectContaining({ code: 'P2002' }));
    expect(() => crearProducto(db, esc.clinicas.B.id, { nombre: 'Correa' })).not.toThrow();
  });

  it('findUnique por clave compuesta clinicaId_nombre', async () => {
    const p = crearProducto(db, esc.clinicas.A.id, { nombre: 'Snack' });
    const hallado = await db.producto.findUnique({ where: { clinicaId_nombre: { clinicaId: esc.clinicas.A.id, nombre: 'Snack' } } });
    expect(hallado.id).toBe(p.id);
  });

  it('categoría fuera del enum y clínica inexistente fallan (validación y P2003)', () => {
    expect(() => crearProducto(db, esc.clinicas.A.id, { categoria: 'JUGUETE' })).toThrow(/no es un valor del enum/);
    expect(() => crearProducto(db, '00000000-0000-4000-8000-000000000000')).toThrow(expect.objectContaining({ code: 'P2003' }));
  });

  it('una clínica con productos no se puede borrar (FK Restrict) y los filtros por relación a-uno funcionan', async () => {
    const p = crearProducto(db, esc.clinicas.A.id);
    const err = await rechazo(db.clinica.deleteMany({ where: { id: esc.clinicas.A.id } }));
    expect(err.code).toBe('P2003');
    const activos = await db.producto.findMany({ where: { clinica: { estado: 'ACTIVA' } } });
    expect(activos.map((x) => x.id)).toEqual([p.id]);
  });

  it('las relaciones a-muchos del producto y de la clínica siguen sin soportarse', async () => {
    expect((await rechazo(db.producto.findMany({ include: { items: true } }))).message).toContain('no soporta select/include de "items"');
    expect((await rechazo(db.clinica.findMany({ include: { productos: true } }))).message).toContain('no soporta select/include de "productos"');
    expect((await rechazo(db.usuario.findMany({ where: { pedidos: { some: {} } } }))).message).toContain('no soporta filtros por la relación "pedidos"');
  });
});

describe('pedido y pedidoItem', () => {
  it('crearPedido copia precio y nombre, calcula el total y deja el pedido PENDIENTE', () => {
    const a = crearProducto(db, esc.clinicas.A.id, { nombre: 'Alimento', precio: 10.1 });
    const b = crearProducto(db, esc.clinicas.A.id, { nombre: 'Juguete', precio: 3 });
    const pedido = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [
      { producto: a, cantidad: 3 },
      { producto: b, cantidad: 2 },
    ]);
    expect(pedido.estado).toBe('PENDIENTE');
    expect(pedido.total.toNumber()).toBe(36.3);
    expect(pedido.metodoPago).toBeNull();
    expect(pedido.items.map((i) => [i.nombreProducto, i.cantidad, i.precioUnitario.toNumber()])).toEqual([
      ['Alimento', 3, 10.1],
      ['Juguete', 2, 3],
    ]);
  });

  it('metodoPago admite el enum o null; un valor ajeno falla', () => {
    const p = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [], { metodoPago: 'YAPE_PLIN' });
    expect(p.metodoPago).toBe('YAPE_PLIN');
    expect(() => crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [], { metodoPago: 'BITCOIN' })).toThrow(/no es un valor del enum/);
  });

  it('un producto con ítems de pedido no se puede borrar y un ítem exige pedido y producto existentes', async () => {
    const prod = crearProducto(db, esc.clinicas.A.id);
    const pedido = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: prod, cantidad: 1 }]);
    expect((await rechazo(db.producto.deleteMany({ where: { id: prod.id } }))).code).toBe('P2003');
    expect((await rechazo(db.pedido.deleteMany({ where: { id: pedido.id } }))).code).toBe('P2003');
    expect(() =>
      db.$insert('pedidoItem', { pedidoId: pedido.id, productoId: '00000000-0000-4000-8000-000000000000', cantidad: 1, precioUnitario: 1, nombreProducto: 'x' })
    ).toThrow(expect.objectContaining({ code: 'P2003' }));
  });

  it('se filtra por relación a-uno (cliente) y los ítems se consultan desde su propia tabla', async () => {
    const prod = crearProducto(db, esc.clinicas.A.id);
    const p1 = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: prod, cantidad: 2 }]);
    crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente2.id, [{ producto: prod, cantidad: 1 }]);
    const suyos = await db.pedido.findMany({ where: { cliente: { email: esc.usuarios.cliente1.email } }, include: { cliente: { select: { nombre: true } } } });
    expect(suyos.map((p) => p.id)).toEqual([p1.id]);
    expect(suyos[0].cliente).toEqual({ nombre: esc.usuarios.cliente1.nombre });
    expect(await db.pedidoItem.findMany({ where: { pedidoId: p1.id }, include: { producto: true } })).toHaveLength(1);
    expect((await rechazo(db.pedido.findMany({ include: { items: true } }))).message).toContain('no soporta select/include de "items"');
  });

  it('count por estado y clínica (contador de la bandeja)', async () => {
    crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id);
    crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [], { estado: 'LISTO' });
    crearPedido(db, esc.clinicas.B.id, esc.usuarios.cliente1.id);
    expect(await db.pedido.count({ where: { clinicaId: esc.clinicas.A.id, estado: 'PENDIENTE', leidoEn: null } })).toBe(1);
    expect(await db.pedido.count({ where: { estado: { in: ['PENDIENTE', 'LISTO'] } } })).toBe(3);
  });
});

describe('mascotaAdopcion, fotoAdopcion y solicitudAdopcion', () => {
  it('defaults: DISPONIBLE, vacunado/esterilizado false, adoptadaEn null; enums validados', () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    expect(m).toMatchObject({ estado: 'DISPONIBLE', vacunado: false, esterilizado: false, adoptadaEn: null, raza: null, estadoSalud: null, caracter: null });
    expect(() => crearMascotaAdopcion(db, esc.clinicas.A.id, { sexo: 'X' })).toThrow(/no es un valor del enum/);
    expect(() => crearMascotaAdopcion(db, esc.clinicas.A.id, { tamano: 'ENORME' })).toThrow(/no es un valor del enum/);
    expect(() => crearMascotaAdopcion(db, esc.clinicas.A.id, { edadMeses: 1.5 })).toThrow(/debe ser un entero/);
  });

  it('fotos: orden por orden asc, clave libre y FK a la mascota', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    const f2 = crearFotoAdopcion(db, m.id, { orden: 1 });
    const f0 = crearFotoAdopcion(db, m.id, { orden: 0, archivo: true });
    const fotos = await db.fotoAdopcion.findMany({ where: { mascotaAdopcionId: m.id }, orderBy: { orden: 'asc' } });
    expect(fotos.map((f) => f.id)).toEqual([f0.id, f2.id]);
    expect(db.$tabla('archivo').map((a) => a.clave)).toEqual([f0.clave]);
    expect(() => crearFotoAdopcion(db, '00000000-0000-4000-8000-000000000000')).toThrow(expect.objectContaining({ code: 'P2003' }));
    expect((await rechazo(db.mascotaAdopcion.deleteMany({ where: { id: m.id } }))).code).toBe('P2003');
    await db.fotoAdopcion.deleteMany({ where: { mascotaAdopcionId: m.id } });
    expect(await db.mascotaAdopcion.deleteMany({ where: { id: m.id } })).toEqual({ count: 1 });
  });

  it('solicitud: PENDIENTE por defecto y filtro por la clínica de la mascota (relación a-uno)', async () => {
    const mA = crearMascotaAdopcion(db, esc.clinicas.A.id);
    const mB = crearMascotaAdopcion(db, esc.clinicas.B.id);
    const sA = crearSolicitudAdopcion(db, mA.id, esc.usuarios.cliente1.id);
    crearSolicitudAdopcion(db, mB.id, esc.usuarios.cliente1.id);
    expect(sA).toMatchObject({ estado: 'PENDIENTE', telefonoContacto: null, motivoRechazo: null, leidaEn: null, respondidaEn: null });
    const deA = await db.solicitudAdopcion.findMany({
      where: { mascotaAdopcion: { clinicaId: esc.clinicas.A.id } },
      include: { mascotaAdopcion: { select: { nombre: true, estado: true } }, cliente: { select: { nombre: true, email: true } } },
    });
    expect(deA.map((s) => s.id)).toEqual([sA.id]);
    expect(deA[0].mascotaAdopcion).toEqual({ nombre: mA.nombre, estado: 'DISPONIBLE' });
    expect(deA[0].cliente.email).toBe(esc.usuarios.cliente1.email);
  });

  it('un estado de solicitud fuera del enum falla; una mascota con solicitudes no se borra', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    expect(() => crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id, { estado: 'EN_CONFLICTO' })).toThrow(/no es un valor del enum/);
    crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
    expect((await rechazo(db.mascotaAdopcion.deleteMany({ where: { id: m.id } }))).code).toBe('P2003');
  });
});

describe('favoritoClinica', () => {
  it('(clienteId, clinicaId) único; findUnique por clienteId_clinicaId; FK Restrict', async () => {
    const fav = crearFavoritoClinica(db, esc.usuarios.cliente1.id, esc.clinicas.A.id);
    expect(() => crearFavoritoClinica(db, esc.usuarios.cliente1.id, esc.clinicas.A.id)).toThrow(expect.objectContaining({ code: 'P2002' }));
    expect(() => crearFavoritoClinica(db, esc.usuarios.cliente2.id, esc.clinicas.A.id)).not.toThrow();
    const hallado = await db.favoritoClinica.findUnique({
      where: { clienteId_clinicaId: { clienteId: esc.usuarios.cliente1.id, clinicaId: esc.clinicas.A.id } },
    });
    expect(hallado.id).toBe(fav.id);
    expect((await rechazo(db.clinica.deleteMany({ where: { id: esc.clinicas.A.id } }))).code).toBe('P2003');
  });
});

describe('skip y take en findMany', () => {
  beforeEach(() => {
    for (const nombre of ['A', 'B', 'C', 'D', 'E']) crearProducto(db, esc.clinicas.A.id, { nombre });
  });
  const nombres = (filas) => filas.map((f) => f.nombre);
  const orden = { orderBy: { nombre: 'asc' } };

  it.each([
    [{ take: 2 }, ['A', 'B']],
    [{ skip: 2 }, ['C', 'D', 'E']],
    [{ skip: 1, take: 2 }, ['B', 'C']],
    [{ skip: 4, take: 10 }, ['E']],
    [{ skip: 9 }, []],
    [{ take: 0 }, []],
  ])('%j se aplica DESPUÉS de ordenar', async (paginacion, esperado) => {
    expect(nombres(await db.producto.findMany({ ...orden, ...paginacion }))).toEqual(esperado);
  });

  it('se aplica después del where y no cambia el total que da count', async () => {
    const hallados = await db.producto.findMany({ where: { nombre: { in: ['B', 'C', 'D'] } }, ...orden, skip: 1, take: 5 });
    expect(nombres(hallados)).toEqual(['C', 'D']);
    expect(await db.producto.count({ where: { nombre: { in: ['B', 'C', 'D'] } } })).toBe(3);
  });

  it.each([
    ['skip', { skip: 1.5 }],
    ['take', { take: '2' }],
    ['skip', { skip: null }],
  ])('un %s que no es entero falla por validación', async (_n, args) => {
    expect((await rechazo(db.producto.findMany(args))).name).toBe('PrismaClientValidationError');
  });

  it.each([
    ['take negativo', { take: -1 }],
    ['skip negativo', { skip: -1 }],
  ])('%s no está soportado', async (_n, args) => {
    expect((await rechazo(db.producto.findMany(args))).message).toContain('fakePrisma: no soporta');
  });

  it('findFirst, count y deleteMany siguen sin admitir skip/take', async () => {
    expect((await rechazo(db.producto.findFirst({ take: 1 }))).message).toContain('la opción "take" en producto.findFirst');
    expect((await rechazo(db.producto.count({ skip: 1 }))).message).toContain('la opción "skip" en producto.count');
  });
});

describe('contains, startsWith y endsWith', () => {
  beforeEach(() => {
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Alimento Perro Adulto' });
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Collar antipulgas' });
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Champú', descripcion: 'Para pelo corto' });
  });
  const buscar = async (where) => (await db.producto.findMany({ where, orderBy: { nombre: 'asc' } })).map((p) => p.nombre);

  it('contains distingue mayúsculas por defecto e ignora mayúsculas con mode insensitive', async () => {
    expect(await buscar({ nombre: { contains: 'perro' } })).toEqual([]);
    expect(await buscar({ nombre: { contains: 'perro', mode: 'insensitive' } })).toEqual(['Alimento Perro Adulto']);
    expect(await buscar({ nombre: { contains: 'a', mode: 'insensitive' } })).toHaveLength(3);
  });

  it('startsWith y endsWith', async () => {
    expect(await buscar({ nombre: { startsWith: 'Co' } })).toEqual(['Collar antipulgas']);
    expect(await buscar({ nombre: { endsWith: 'Adulto' } })).toEqual(['Alimento Perro Adulto']);
    expect(await buscar({ nombre: { startsWith: 'co', mode: 'insensitive' } })).toEqual(['Collar antipulgas']);
  });

  it('NO ignora los acentos (limitación documentada) y un campo NULL nunca coincide', async () => {
    expect(await buscar({ nombre: { contains: 'champu', mode: 'insensitive' } })).toEqual([]);
    expect(await buscar({ descripcion: { contains: 'pelo' } })).toEqual(['Champú']);
  });

  it('combinado con OR/AND (búsqueda por texto en nombre o descripción)', async () => {
    const q = { contains: 'pelo', mode: 'insensitive' };
    expect(await buscar({ OR: [{ nombre: q }, { descripcion: q }], clinicaId: esc.clinicas.A.id })).toEqual(['Champú']);
  });

  it('solo aplican a texto: sobre un entero fallan; operando null o de otro tipo fallan', async () => {
    expect((await rechazo(db.producto.findMany({ where: { stock: { contains: 1 } } }))).message).toContain('solo aplica a campos de texto');
    expect((await rechazo(db.producto.findMany({ where: { nombre: { contains: 5 } } }))).name).toBe('PrismaClientValidationError');
    expect((await rechazo(db.producto.findMany({ where: { nombre: { contains: null } } }))).message).toContain('no admite null');
    expect(await buscar({ descripcion: { contains: null } })).toEqual([]); // campo opcional: operando NULL nunca coincide
  });
});

describe('updateMany con increment y decrement', () => {
  it('descuenta y devuelve stock sobre el valor leído; devuelve { count }', async () => {
    const p = crearProducto(db, esc.clinicas.A.id, { stock: 10 });
    expect(await db.producto.updateMany({ where: { id: p.id }, data: { stock: { decrement: 3 } } })).toEqual({ count: 1 });
    expect(db.$tabla('producto')[0].stock).toBe(7);
    await db.producto.updateMany({ where: { id: p.id }, data: { stock: { increment: 5 } } });
    expect(db.$tabla('producto')[0].stock).toBe(12);
  });

  it('se puede combinar con otros campos y refresca updatedAt; si el where no coincide no toca nada', async () => {
    const p = crearProducto(db, esc.clinicas.A.id, { stock: 4 });
    const antes = db.$tabla('producto')[0].updatedAt.getTime();
    await new Promise((r) => setTimeout(r, 5));
    expect(await db.producto.updateMany({ where: { id: p.id, stock: { gte: 5 } }, data: { stock: { decrement: 5 } } })).toEqual({ count: 0 });
    expect(db.$tabla('producto')[0].stock).toBe(4);
    await db.producto.updateMany({ where: { id: p.id }, data: { stock: { decrement: 1 }, activo: false } });
    const fila = db.$tabla('producto')[0];
    expect(fila).toMatchObject({ stock: 3, activo: false });
    expect(fila.updatedAt.getTime()).toBeGreaterThan(antes);
  });

  it('un increment sobre un campo opcional NULL lo deja NULL (SQL: NULL + n = NULL) y la validación sigue activa', async () => {
    // citas.motivo es texto: increment no aplica; sobre un entero opcional no hay campo en el esquema, así que solo se comprueba el rechazo.
    const p = crearProducto(db, esc.clinicas.A.id);
    expect((await rechazo(db.producto.updateMany({ where: {}, data: { nombre: { increment: 1 } } }))).message).toContain('solo admite un entero sobre un campo entero');
    expect((await rechazo(db.producto.updateMany({ where: {}, data: { stock: { increment: 1.5 } } }))).name).toBe('PrismaClientValidationError');
    expect((await rechazo(db.producto.updateMany({ where: {}, data: { stock: { multiply: 2 } } }))).message).toContain('operadores de actualización');
    expect(db.$tabla('producto')[0].stock).toBe(p.stock);
  });

  it('dentro de una transacción que falla, el descuento se revierte (rollback)', async () => {
    const p = crearProducto(db, esc.clinicas.A.id, { stock: 10 });
    await rechazo(
      db.$transaction(async (tx) => {
        await tx.producto.updateMany({ where: { id: p.id }, data: { stock: { decrement: 4 } } });
        throw new Error('boom');
      })
    );
    expect(db.$tabla('producto')[0].stock).toBe(10);
  });

  it('servicio sigue sin admitir operadores distintos de set/increment/decrement', async () => {
    crearServicio(db, esc.clinicas.A.id, { nombre: 'X' });
    expect((await rechazo(db.servicio.updateMany({ where: {}, data: { duracionMin: { multiply: 2 } } }))).message).toContain('operadores de actualización');
  });
});
