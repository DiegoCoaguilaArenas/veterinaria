jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración del módulo PEDIDOS sobre la app completa con el Prisma falso: crear (CLIENTE; total del servidor, una sola
// clínica, límite de pendientes), consultar por rol (el cliente solo ve los suyos; el personal, los de su clínica, con el
// contacto del cliente), contador y marca de leído, y la máquina de estados con stock (confirmar descuenta y revalida,
// cancelar devuelve). Siempre se verifica también el estado de la BD falsa.

const crypto = require('crypto');
const db = require('../../src/config/prisma');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearProducto, crearPedido } = require('../helpers/factories');
const { errorPrisma } = require('../helpers/fakePrisma');
const { espiarErrores } = require('../helpers/logs');
const { congelarReloj, restaurarReloj } = require('../helpers/reloj');

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

const RUTA = '/api/pedidos';

function pedir(metodo, ruta, quien, body) {
  let req = api()[metodo.toLowerCase()](ruta);
  if (quien) req = req.set('Authorization', bearer(quien));
  return body === undefined ? req : req.send(body);
}

const pedidos = () => db.$tabla('pedido');
const itemsDe = (pedidoId) => db.$tabla('pedidoItem').filter((i) => i.pedidoId === pedidoId);
const filaPedido = (id) => pedidos().find((p) => p.id === id);
const stockDe = (producto) => db.$tabla('producto').find((p) => p.id === producto.id).stock;
const idInexistente = () => crypto.randomUUID();
const campos = (error) => error.details.map((d) => d.campo);

/** Dos productos de la clínica A (S/ 10.10 con stock 5, S/ 3 con stock 2) y uno de la B. */
function catalogo() {
  return {
    a1: crearProducto(db, esc.clinicas.A.id, { nombre: 'Alimento', precio: 10.1, stock: 5 }),
    a2: crearProducto(db, esc.clinicas.A.id, { nombre: 'Juguete', precio: 3, stock: 2 }),
    b1: crearProducto(db, esc.clinicas.B.id, { nombre: 'De B', precio: 8, stock: 9 }),
  };
}

const cuerpo = (...lineas) => ({ items: lineas.map(([p, cantidad]) => ({ productoId: p.id, cantidad })) });
const confirmar = (id, quien = esc.usuarios.adminA) => pedir('PATCH', `${RUTA}/${id}/estado`, quien, { estado: 'CONFIRMADO' });

describe('POST /api/pedidos', () => {
  it('el CLIENTE crea un pedido PENDIENTE (201): el servidor calcula el total, copia precios y nombres y NO descuenta stock', async () => {
    const { a1, a2 } = catalogo();
    const res = await pedir('POST', RUTA, esc.usuarios.cliente1, {
      ...cuerpo([a1, 3], [a2, 2]),
      notaCliente: 'Paso el sábado',
      metodoPago: 'YAPE_PLIN',
    });
    const dato = esperarExito(res, 201);
    expect(dato).toMatchObject({
      estado: 'PENDIENTE',
      total: 36.3,
      metodoPago: 'YAPE_PLIN',
      notaCliente: 'Paso el sábado',
      motivoRechazo: null,
      motivoCancelacion: null,
      respondidoEn: null,
      clinica: { id: esc.clinicas.A.id, nombre: esc.clinicas.A.nombre, slug: esc.clinicas.A.slug },
    });
    expect(dato.codigo).toBe(dato.id.slice(0, 8).toUpperCase());
    expect(dato.items.map((i) => [i.nombre, i.cantidad, i.precioUnitario, i.subtotal])).toEqual([
      ['Alimento', 3, 10.1, 30.3],
      ['Juguete', 2, 3, 6],
    ]);
    // Vista del cliente: sin datos de contacto ni marcas del personal.
    expect(dato).not.toHaveProperty('cliente');
    expect(dato).not.toHaveProperty('leido');
    // BD: clínica deducida de los productos, cliente del token, stock intacto.
    expect(filaPedido(dato.id)).toMatchObject({ clinicaId: esc.clinicas.A.id, clienteId: esc.usuarios.cliente1.id, leidoEn: null });
    expect(itemsDe(dato.id)).toHaveLength(2);
    expect(stockDe(a1)).toBe(5);
    expect(stockDe(a2)).toBe(2);
  });

  it('un precio que cambia después no altera el pedido ya creado (precioUnitario copiado)', async () => {
    const { a1 } = catalogo();
    const dato = esperarExito(await pedir('POST', RUTA, esc.usuarios.cliente1, cuerpo([a1, 1])), 201);
    await db.producto.updateMany({ where: { id: a1.id }, data: { precio: 99, nombre: 'Renombrado' } });
    const visto = esperarExito(await pedir('GET', `${RUTA}/${dato.id}`, esc.usuarios.cliente1));
    expect(visto.total).toBe(10.1);
    expect(visto.items[0]).toMatchObject({ nombre: 'Alimento', precioUnitario: 10.1 });
  });

  it('sin nota ni método de pago: ambos null; una nota vacía se guarda como null', async () => {
    const { a1 } = catalogo();
    const dato = esperarExito(await pedir('POST', RUTA, esc.usuarios.cliente1, { ...cuerpo([a1, 1]), notaCliente: '' }), 201);
    expect(dato).toMatchObject({ metodoPago: null, notaCliente: null });
  });

  it('la cantidad pedida puede igualar el stock', async () => {
    const { a2 } = catalogo();
    esperarExito(await pedir('POST', RUTA, esc.usuarios.cliente1, cuerpo([a2, 2])), 201);
  });

  it.each([
    ['sin items', {}, ['items']],
    ['items vacío', { items: [] }, ['items']],
    ['cantidad 0', { items: [{ productoId: 'X', cantidad: 0 }] }, ['items.0.cantidad']],
    ['cantidad mayor que 20', { items: [{ productoId: 'X', cantidad: 21 }] }, ['items.0.cantidad']],
    ['cantidad decimal', { items: [{ productoId: 'X', cantidad: 1.5 }] }, ['items.0.cantidad']],
    ['productoId que no es UUID', { items: [{ productoId: 'no-uuid', cantidad: 1 }] }, ['items.0.productoId']],
    ['precio enviado por el cliente', { items: [{ productoId: 'X', cantidad: 1, precio: 0.01 }] }, ['items.0.precio']],
    ['total enviado por el cliente', { items: [{ productoId: 'X', cantidad: 1 }], total: 0.01 }, ['total']],
    ['clinicaId en el cuerpo', { items: [{ productoId: 'X', cantidad: 1 }], clinicaId: 'x' }, ['clinicaId']],
    ['método de pago desconocido', { items: [{ productoId: 'X', cantidad: 1 }], metodoPago: 'BITCOIN' }, ['metodoPago']],
    ['nota de 501 caracteres', { items: [{ productoId: 'X', cantidad: 1 }], notaCliente: 'a'.repeat(501) }, ['notaCliente']],
  ])('%s -> 400 VALIDATION_ERROR y no se crea nada', async (_n, cuerpoMalo, esperados) => {
    const { a1 } = catalogo();
    // Los 'X' se sustituyen por un UUID real para que solo falle lo que se quiere probar.
    const sustituido = JSON.parse(JSON.stringify(cuerpoMalo).replace(/"X"/g, `"${a1.id}"`));
    const error = esperarError(await pedir('POST', RUTA, esc.usuarios.cliente1, sustituido), 400, 'VALIDATION_ERROR');
    expect(campos(error)).toEqual(expect.arrayContaining(esperados));
    expect(pedidos()).toHaveLength(0);
  });

  it('más de 20 ítems y un producto repetido -> 400', async () => {
    const { a1 } = catalogo();
    const muchos = Array.from({ length: 21 }, () => ({ productoId: crypto.randomUUID(), cantidad: 1 }));
    esperarError(await pedir('POST', RUTA, esc.usuarios.cliente1, { items: muchos }), 400, 'VALIDATION_ERROR');
    esperarError(await pedir('POST', RUTA, esc.usuarios.cliente1, cuerpo([a1, 1], [a1, 2])), 400, 'VALIDATION_ERROR');
    expect(pedidos()).toHaveLength(0);
  });

  it('productos de DOS clínicas -> 422 PEDIDO_MULTICLINICA', async () => {
    const { a1, b1 } = catalogo();
    esperarError(await pedir('POST', RUTA, esc.usuarios.cliente1, cuerpo([a1, 1], [b1, 1])), 422, 'PEDIDO_MULTICLINICA');
    expect(pedidos()).toHaveLength(0);
  });

  it('producto inexistente, inactivo o de una clínica suspendida -> 422 PRODUCTO_NO_DISPONIBLE (con el id en details)', async () => {
    const { a1 } = catalogo();
    const inactivo = crearProducto(db, esc.clinicas.A.id, { activo: false });
    const deSuspendida = crearProducto(db, esc.clinicas.S.id);
    const fantasma = { id: idInexistente() };
    for (const malo of [fantasma, inactivo, deSuspendida]) {
      const error = esperarError(await pedir('POST', RUTA, esc.usuarios.cliente1, cuerpo([a1, 1], [malo, 1])), 422, 'PRODUCTO_NO_DISPONIBLE');
      expect(error.details).toEqual([{ productoId: malo.id, mensaje: expect.any(String) }]);
    }
    expect(pedidos()).toHaveLength(0);
  });

  it('cantidad mayor que el stock -> 409 STOCK_INSUFICIENTE con lo solicitado y lo disponible', async () => {
    const { a1, a2 } = catalogo();
    const error = esperarError(await pedir('POST', RUTA, esc.usuarios.cliente1, cuerpo([a1, 1], [a2, 3])), 409, 'STOCK_INSUFICIENTE');
    expect(error.details).toEqual([{ productoId: a2.id, nombre: 'Juguete', solicitado: 3, disponible: 2 }]);
    expect(pedidos()).toHaveLength(0);
  });

  it('un producto agotado (stock 0) no se puede pedir', async () => {
    const agotado = crearProducto(db, esc.clinicas.A.id, { stock: 0 });
    esperarError(await pedir('POST', RUTA, esc.usuarios.cliente1, cuerpo([agotado, 1])), 409, 'STOCK_INSUFICIENTE');
  });

  it('máximo 5 pedidos PENDIENTES por cliente: el sexto -> 409 LIMITE_PEDIDOS_PENDIENTES; otro cliente no se ve afectado', async () => {
    const { a1 } = catalogo();
    for (let i = 0; i < 5; i += 1) esperarExito(await pedir('POST', RUTA, esc.usuarios.cliente1, cuerpo([a1, 1])), 201);
    esperarError(await pedir('POST', RUTA, esc.usuarios.cliente1, cuerpo([a1, 1])), 409, 'LIMITE_PEDIDOS_PENDIENTES');
    expect(pedidos()).toHaveLength(5);
    esperarExito(await pedir('POST', RUTA, esc.usuarios.cliente2, cuerpo([a1, 1])), 201);
  });

  it('los pedidos ya respondidos no cuentan para el límite', async () => {
    const { a1 } = catalogo();
    for (let i = 0; i < 5; i += 1) crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: a1, cantidad: 1 }], { estado: 'ENTREGADO' });
    esperarExito(await pedir('POST', RUTA, esc.usuarios.cliente1, cuerpo([a1, 1])), 201);
  });

  it.each([
    ['ADMIN_CLINICA', 'adminA'],
    ['VETERINARIO', 'vetA1'],
    ['SUPER_ADMIN', 'superAdmin'],
  ])('%s -> 403 ROL_NO_PERMITIDO (solo el CLIENTE pide); sin token -> 401', async (_r, clave) => {
    esperarError(await pedir('POST', RUTA, esc.usuarios[clave], {}), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('POST', RUTA, undefined, {}), 401, 'TOKEN_INVALIDO');
    expect(pedidos()).toHaveLength(0);
  });

  it('una transacción que falla a mitad (error al crear un ítem) no deja el pedido a medias', async () => {
    const { a1 } = catalogo();
    espiarErrores();
    db.$failNext('pedidoItem', 'create', new Error('boom'));
    esperarError(await pedir('POST', RUTA, esc.usuarios.cliente1, cuerpo([a1, 1])), 500, 'ERROR_INTERNO');
    expect(pedidos()).toHaveLength(0);
  });

  it('toma un candado por cliente en la transacción', async () => {
    const { a1 } = catalogo();
    await pedir('POST', RUTA, esc.usuarios.cliente1, cuerpo([a1, 1]));
    expect(db.$calls.queryRaw.some((c) => c.sql.includes('pg_advisory_xact_lock') && c.values[0] === `pedidos-cliente:${esc.usuarios.cliente1.id}`)).toBe(true);
  });
});

describe('GET /api/pedidos y /api/pedidos/:id', () => {
  let p;
  beforeEach(() => {
    p = catalogo();
  });

  it('el CLIENTE solo ve los suyos, del más reciente al más antiguo, con meta; sin datos de contacto', async () => {
    const viejo = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: p.a1, cantidad: 1 }], { createdAt: new Date('2030-01-01T10:00:00Z') });
    const nuevo = crearPedido(db, esc.clinicas.B.id, esc.usuarios.cliente1.id, [{ producto: p.b1, cantidad: 2 }], { createdAt: new Date('2030-02-01T10:00:00Z') });
    crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente2.id, [{ producto: p.a1, cantidad: 1 }]);

    const res = await pedir('GET', RUTA, esc.usuarios.cliente1);
    const datos = esperarExito(res);
    expect(datos.map((d) => d.id)).toEqual([nuevo.id, viejo.id]);
    expect(datos[0].items).toEqual([expect.objectContaining({ nombre: 'De B', cantidad: 2, subtotal: 16 })]);
    expect(res.body.meta).toEqual({ total: 2, pagina: 1, limite: 12, paginas: 1 });
    expect(res.text).not.toContain(esc.usuarios.cliente1.email);
    expect(res.text).not.toContain('"cliente"');
  });

  it('ADMIN_CLINICA y VETERINARIO ven los pedidos de SU clínica con el contacto del cliente; nunca los de otra', async () => {
    const mio = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: p.a1, cantidad: 1 }]);
    crearPedido(db, esc.clinicas.B.id, esc.usuarios.cliente1.id, [{ producto: p.b1, cantidad: 1 }]);
    for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1]) {
      const datos = esperarExito(await pedir('GET', RUTA, quien));
      expect(datos.map((d) => d.id)).toEqual([mio.id]);
      expect(datos[0]).toMatchObject({
        leido: false,
        cliente: { id: esc.usuarios.cliente1.id, nombre: esc.usuarios.cliente1.nombre, email: esc.usuarios.cliente1.email, telefono: esc.usuarios.cliente1.telefono },
      });
    }
  });

  it('filtro por estado y paginación (meta correcta)', async () => {
    for (let i = 0; i < 3; i += 1) crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [], { estado: 'ENTREGADO', createdAt: new Date(2030, 0, i + 1) });
    crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id);
    const entregados = await pedir('GET', `${RUTA}?estado=ENTREGADO&limite=2&pagina=2`, esc.usuarios.adminA);
    expect(esperarExito(entregados)).toHaveLength(1);
    expect(entregados.body.meta).toEqual({ total: 3, pagina: 2, limite: 2, paginas: 2 });
    expect(esperarExito(await pedir('GET', `${RUTA}?estado=PENDIENTE`, esc.usuarios.adminA))).toHaveLength(1);
  });

  it.each([
    ['estado desconocido', 'estado=VOLANDO'],
    ['limite 51', 'limite=51'],
    ['pagina 0', 'pagina=0'],
    ['parámetro desconocido', 'clienteId=x'],
  ])('%s -> 400 VALIDATION_ERROR', async (_n, q) => {
    esperarError(await pedir('GET', `${RUTA}?${q}`, esc.usuarios.cliente1), 400, 'VALIDATION_ERROR');
  });

  it('SUPER_ADMIN -> 403; sin token -> 401', async () => {
    esperarError(await pedir('GET', RUTA, esc.usuarios.superAdmin), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('GET', RUTA), 401, 'TOKEN_INVALIDO');
  });

  it('GET /:id: el dueño y el personal de la clínica lo ven; otro cliente u otra clínica -> 404 PEDIDO_NO_ENCONTRADO', async () => {
    const ped = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: p.a1, cantidad: 1 }]);
    for (const quien of [esc.usuarios.cliente1, esc.usuarios.adminA, esc.usuarios.vetA2]) {
      expect(esperarExito(await pedir('GET', `${RUTA}/${ped.id}`, quien)).id).toBe(ped.id);
    }
    for (const quien of [esc.usuarios.cliente2, esc.usuarios.adminB, esc.usuarios.vetB1]) {
      esperarError(await pedir('GET', `${RUTA}/${ped.id}`, quien), 404, 'PEDIDO_NO_ENCONTRADO');
    }
    esperarError(await pedir('GET', `${RUTA}/${idInexistente()}`, esc.usuarios.cliente1), 404, 'PEDIDO_NO_ENCONTRADO');
    esperarError(await pedir('GET', `${RUTA}/no-es-uuid`, esc.usuarios.cliente1), 400, 'VALIDATION_ERROR');
  });
});

describe('GET /api/pedidos/resumen y PATCH /:id/leido', () => {
  beforeEach(() => {
    const { a1, b1 } = catalogo();
    crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: a1, cantidad: 1 }]);
    crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente2.id, [{ producto: a1, cantidad: 1 }], { leidoEn: new Date() });
    crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente2.id, [], { estado: 'LISTO' });
    crearPedido(db, esc.clinicas.B.id, esc.usuarios.cliente1.id, [{ producto: b1, cantidad: 1 }]);
  });

  it('el ADMIN_CLINICA recibe los pendientes y los no leídos de SU clínica (los respondidos y los de otra clínica no cuentan)', async () => {
    expect(esperarExito(await pedir('GET', `${RUTA}/resumen`, esc.usuarios.adminA))).toEqual({ pendientes: 2, noLeidos: 1, vencidos: 0 });
    expect(esperarExito(await pedir('GET', `${RUTA}/resumen`, esc.usuarios.adminB))).toEqual({ pendientes: 1, noLeidos: 1, vencidos: 0 });
  });

  it.each([
    ['VETERINARIO', 'vetA1'],
    ['CLIENTE', 'cliente1'],
    ['SUPER_ADMIN', 'superAdmin'],
  ])('%s -> 403 (solo el ADMIN_CLINICA tiene la insignia)', async (_r, clave) => {
    esperarError(await pedir('GET', `${RUTA}/resumen`, esc.usuarios[clave]), 403, 'ROL_NO_PERMITIDO');
  });

  it('marcar leído: pone leidoEn una vez y es idempotente (no pisa la primera lectura)', async () => {
    const [sinLeer] = pedidos().filter((x) => x.clinicaId === esc.clinicas.A.id && x.leidoEn === null);
    const res1 = await pedir('PATCH', `${RUTA}/${sinLeer.id}/leido`, esc.usuarios.adminA);
    expect(esperarExito(res1).leido).toBe(true);
    const primera = filaPedido(sinLeer.id).leidoEn;
    expect(primera).toBeInstanceOf(Date);
    expect(esperarExito(await pedir('PATCH', `${RUTA}/${sinLeer.id}/leido`, esc.usuarios.adminA)).leido).toBe(true);
    expect(filaPedido(sinLeer.id).leidoEn.getTime()).toBe(primera.getTime());
    expect(esperarExito(await pedir('GET', `${RUTA}/resumen`, esc.usuarios.adminA))).toEqual({ pendientes: 2, noLeidos: 0, vencidos: 0 });
  });

  it('de otra clínica o inexistente -> 404; VETERINARIO y CLIENTE -> 403; id inválido -> 400', async () => {
    const deB = pedidos().find((x) => x.clinicaId === esc.clinicas.B.id);
    esperarError(await pedir('PATCH', `${RUTA}/${deB.id}/leido`, esc.usuarios.adminA), 404, 'PEDIDO_NO_ENCONTRADO');
    expect(filaPedido(deB.id).leidoEn).toBeNull();
    esperarError(await pedir('PATCH', `${RUTA}/${idInexistente()}/leido`, esc.usuarios.adminA), 404, 'PEDIDO_NO_ENCONTRADO');
    esperarError(await pedir('PATCH', `${RUTA}/${deB.id}/leido`, esc.usuarios.vetB1), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('PATCH', `${RUTA}/${deB.id}/leido`, esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('PATCH', `${RUTA}/no-es-uuid/leido`, esc.usuarios.adminA), 400, 'VALIDATION_ERROR');
  });
});

describe('PATCH /api/pedidos/:id/estado', () => {
  let p;
  let ped; // pedido PENDIENTE de cliente1 en A: 3 Alimento (stock 5) + 2 Juguete (stock 2)
  beforeEach(() => {
    p = catalogo();
    ped = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: p.a1, cantidad: 3 }, { producto: p.a2, cantidad: 2 }]);
  });
  const cambiar = (id, quien, body) => pedir('PATCH', `${RUTA}/${id}/estado`, quien, body);

  describe('confirmar (descuenta el stock)', () => {
    it('PENDIENTE -> CONFIRMADO: descuenta el stock, registra respondidoEn y marca leído', async () => {
      const dato = esperarExito(await confirmar(ped.id));
      expect(dato).toMatchObject({ estado: 'CONFIRMADO', leido: true });
      expect(dato.respondidoEn).toBeTruthy();
      expect(stockDe(p.a1)).toBe(2);
      expect(stockDe(p.a2)).toBe(0);
      expect(db.$tabla('producto').find((x) => x.id === p.b1.id).stock).toBe(9); // otra clínica intacta
      expect(filaPedido(ped.id).leidoEn).toBeInstanceOf(Date);
    });

    it('si ya no hay stock -> 409 STOCK_INSUFICIENTE, el pedido sigue PENDIENTE y NO se descuenta nada (ni lo que sí alcanzaba)', async () => {
      await db.producto.updateMany({ where: { id: p.a2.id }, data: { stock: 1 } });
      const error = esperarError(await confirmar(ped.id), 409, 'STOCK_INSUFICIENTE');
      expect(error.details).toEqual([{ productoId: p.a2.id, nombre: 'Juguete', solicitado: 2, disponible: 1 }]);
      expect(filaPedido(ped.id).estado).toBe('PENDIENTE');
      expect(stockDe(p.a1)).toBe(5);
      expect(stockDe(p.a2)).toBe(1);
    });

    it('dos pedidos compiten por el último stock: se confirma uno y el otro recibe 409 (se serializan con el candado)', async () => {
      const otro = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente2.id, [{ producto: p.a2, cantidad: 2 }]);
      const [r1, r2] = await Promise.all([confirmar(ped.id), confirmar(otro.id)]);
      expect([r1.status, r2.status].sort()).toEqual([200, 409]);
      expect(stockDe(p.a2)).toBe(0);
      expect(pedidos().filter((x) => x.estado === 'CONFIRMADO')).toHaveLength(1);
    });

    it('dos confirmaciones del MISMO pedido a la vez: una 200 y la otra 422 o 409; el stock se descuenta una sola vez', async () => {
      const [r1, r2] = await Promise.all([confirmar(ped.id), confirmar(ped.id)]);
      expect(Math.min(r1.status, r2.status)).toBe(200);
      expect([409, 422]).toContain(Math.max(r1.status, r2.status));
      expect(stockDe(p.a1)).toBe(2); // el stock se descuenta una sola vez
    });

    it('toma el candado de la clínica en la transacción', async () => {
      await confirmar(ped.id);
      expect(db.$calls.queryRaw.some((c) => c.sql.includes('pg_advisory_xact_lock') && c.values[0] === `pedidos:${esc.clinicas.A.id}`)).toBe(true);
    });

    it('si el pedido cambia de estado entre la lectura y la transacción -> 409 CONFLICTO_ESTADO y no cambia el stock', async () => {
      const real = db.pedido.findFirst;
      let llamadas = 0;
      jest.spyOn(db.pedido, 'findFirst').mockImplementation(async (args) => {
        const fila = await real(args);
        llamadas += 1;
        if (llamadas === 2 && fila) return { ...fila, estado: 'CANCELADO' }; // la relectura bajo candado ve otro estado
        return fila;
      });
      esperarError(await confirmar(ped.id), 409, 'CONFLICTO_ESTADO');
      expect(stockDe(p.a1)).toBe(5);
    });

    it('si el updateMany condicionado no encuentra el estado esperado -> 409 CONFLICTO_ESTADO y revierte el stock', async () => {
      jest.spyOn(db.pedido, 'updateMany').mockImplementationOnce(async () => ({ count: 0 }));
      esperarError(await confirmar(ped.id), 409, 'CONFLICTO_ESTADO');
      expect(stockDe(p.a1)).toBe(5);
      expect(stockDe(p.a2)).toBe(2);
    });

    it('si el descuento condicionado falla (otro proceso se llevó el stock) -> 409 STOCK_INSUFICIENTE y revierte lo ya descontado', async () => {
      const real = db.producto.updateMany;
      let n = 0;
      jest.spyOn(db.producto, 'updateMany').mockImplementation(async (args) => {
        n += 1;
        return n === 2 ? { count: 0 } : real(args);
      });
      esperarError(await confirmar(ped.id), 409, 'STOCK_INSUFICIENTE');
      expect(stockDe(p.a1)).toBe(5);
    });

    it('un producto ya desactivado sí se puede confirmar si el cliente lo pidió cuando estaba activo', async () => {
      await db.producto.updateMany({ where: { id: p.a1.id }, data: { activo: false } });
      esperarExito(await confirmar(ped.id));
      expect(stockDe(p.a1)).toBe(2);
    });
  });

  describe('rechazar', () => {
    it('PENDIENTE -> RECHAZADO con motivo: guarda el motivo, no toca el stock', async () => {
      const dato = esperarExito(await cambiar(ped.id, esc.usuarios.adminA, { estado: 'RECHAZADO', motivoRechazo: 'No tenemos ese producto' }));
      expect(dato).toMatchObject({ estado: 'RECHAZADO', motivoRechazo: 'No tenemos ese producto', leido: true });
      expect(dato.respondidoEn).toBeTruthy();
      expect(stockDe(p.a1)).toBe(5);
    });

    it.each([
      ['sin motivo', { estado: 'RECHAZADO' }],
      ['motivo de 4 caracteres', { estado: 'RECHAZADO', motivoRechazo: 'nope' }],
      ['motivo de 501 caracteres', { estado: 'RECHAZADO', motivoRechazo: 'a'.repeat(501) }],
    ])('%s -> 400 VALIDATION_ERROR y sigue PENDIENTE', async (_n, body) => {
      esperarError(await cambiar(ped.id, esc.usuarios.adminA, body), 400, 'VALIDATION_ERROR');
      expect(filaPedido(ped.id).estado).toBe('PENDIENTE');
    });
  });

  describe('cancelar (CLIENTE)', () => {
    it('el CLIENTE cancela el suyo mientras está PENDIENTE; no toca el stock ni marca respondidoEn', async () => {
      const dato = esperarExito(await cambiar(ped.id, esc.usuarios.cliente1, { estado: 'CANCELADO' }));
      expect(dato).toMatchObject({ estado: 'CANCELADO', respondidoEn: null, motivoCancelacion: null });
      expect(stockDe(p.a1)).toBe(5);
    });

    it('otro cliente -> 404 (no se revela); el ADMIN no cancela un PENDIENTE (lo rechaza): 403', async () => {
      esperarError(await cambiar(ped.id, esc.usuarios.cliente2, { estado: 'CANCELADO' }), 404, 'PEDIDO_NO_ENCONTRADO');
      esperarError(await cambiar(ped.id, esc.usuarios.adminA, { estado: 'CANCELADO' }), 403, 'ROL_NO_PERMITIDO');
      expect(filaPedido(ped.id).estado).toBe('PENDIENTE');
    });

    it('el CLIENTE no puede confirmar, dejar listo ni entregar su propio pedido (403)', async () => {
      for (const estado of ['CONFIRMADO', 'RECHAZADO']) {
        esperarError(await cambiar(ped.id, esc.usuarios.cliente1, { estado, motivoRechazo: 'quiero rechazarlo' }), 403, 'ROL_NO_PERMITIDO');
      }
      expect(filaPedido(ped.id).estado).toBe('PENDIENTE');
    });

    it('una vez CONFIRMADO el cliente ya no puede cancelar (403 ROL_NO_PERMITIDO) y el stock sigue descontado', async () => {
      await confirmar(ped.id);
      esperarError(await cambiar(ped.id, esc.usuarios.cliente1, { estado: 'CANCELADO' }), 403, 'ROL_NO_PERMITIDO');
      expect(stockDe(p.a1)).toBe(2);
    });
  });

  describe('avance y cancelación del ADMIN (devuelve el stock)', () => {
    it('CONFIRMADO -> LISTO -> ENTREGADO (final)', async () => {
      await confirmar(ped.id);
      expect(esperarExito(await cambiar(ped.id, esc.usuarios.adminA, { estado: 'LISTO' })).estado).toBe('LISTO');
      expect(esperarExito(await cambiar(ped.id, esc.usuarios.adminA, { estado: 'ENTREGADO' })).estado).toBe('ENTREGADO');
      expect(stockDe(p.a1)).toBe(2); // entregar no devuelve ni descuenta de nuevo
      esperarError(await cambiar(ped.id, esc.usuarios.adminA, { estado: 'CANCELADO', motivoCancelacion: 'ya entregado' }), 422, 'TRANSICION_INVALIDA');
    });

    it.each(['CONFIRMADO', 'LISTO'])('cancelar un pedido %s con motivo devuelve el stock y lo guarda', async (hasta) => {
      await confirmar(ped.id);
      if (hasta === 'LISTO') await cambiar(ped.id, esc.usuarios.adminA, { estado: 'LISTO' });
      expect(stockDe(p.a1)).toBe(2);
      const dato = esperarExito(await cambiar(ped.id, esc.usuarios.adminA, { estado: 'CANCELADO', motivoCancelacion: 'El cliente no vino' }));
      expect(dato).toMatchObject({ estado: 'CANCELADO', motivoCancelacion: 'El cliente no vino' });
      expect(stockDe(p.a1)).toBe(5);
      expect(stockDe(p.a2)).toBe(2);
    });

    it('cancelar un pedido ya confirmado exige motivoCancelacion (400) y no devuelve el stock', async () => {
      await confirmar(ped.id);
      const error = esperarError(await cambiar(ped.id, esc.usuarios.adminA, { estado: 'CANCELADO' }), 400, 'VALIDATION_ERROR');
      expect(campos(error)).toEqual(['motivoCancelacion']);
      expect(filaPedido(ped.id).estado).toBe('CONFIRMADO');
      expect(stockDe(p.a1)).toBe(2);
    });

    it.each([
      ['PENDIENTE -> LISTO', 'PENDIENTE', 'LISTO'],
      ['PENDIENTE -> ENTREGADO', 'PENDIENTE', 'ENTREGADO'],
      ['PENDIENTE -> PENDIENTE', 'PENDIENTE', 'PENDIENTE'],
      ['CONFIRMADO -> PENDIENTE', 'CONFIRMADO', 'PENDIENTE'],
      ['CONFIRMADO -> RECHAZADO', 'CONFIRMADO', 'RECHAZADO'],
      ['CONFIRMADO -> ENTREGADO', 'CONFIRMADO', 'ENTREGADO'],
      ['LISTO -> CONFIRMADO', 'LISTO', 'CONFIRMADO'],
      ['ENTREGADO -> LISTO', 'ENTREGADO', 'LISTO'],
      ['CANCELADO -> CONFIRMADO', 'CANCELADO', 'CONFIRMADO'],
      ['RECHAZADO -> CONFIRMADO', 'RECHAZADO', 'CONFIRMADO'],
    ])('transición inexistente %s -> 422 TRANSICION_INVALIDA', async (_n, desde, hacia) => {
      await db.pedido.updateMany({ where: { id: ped.id }, data: { estado: desde } });
      const stockAntes = stockDe(p.a1);
      esperarError(await cambiar(ped.id, esc.usuarios.adminA, { estado: hacia, motivoRechazo: 'motivo válido', motivoCancelacion: 'motivo válido' }), 422, 'TRANSICION_INVALIDA');
      expect(filaPedido(ped.id).estado).toBe(desde);
      expect(stockDe(p.a1)).toBe(stockAntes);
    });
  });

  describe('alcance y roles', () => {
    it('el ADMIN de otra clínica y el CLIENTE ajeno reciben 404; el pedido no cambia', async () => {
      esperarError(await confirmar(ped.id, esc.usuarios.adminB), 404, 'PEDIDO_NO_ENCONTRADO');
      esperarError(await cambiar(ped.id, esc.usuarios.cliente2, { estado: 'CANCELADO' }), 404, 'PEDIDO_NO_ENCONTRADO');
      esperarError(await cambiar(idInexistente(), esc.usuarios.adminA, { estado: 'CONFIRMADO' }), 404, 'PEDIDO_NO_ENCONTRADO');
      expect(filaPedido(ped.id).estado).toBe('PENDIENTE');
      expect(stockDe(p.a1)).toBe(5);
    });

    it.each([
      ['VETERINARIO', 'vetA1'],
      ['SUPER_ADMIN', 'superAdmin'],
    ])('%s -> 403 ROL_NO_PERMITIDO aunque el id y el cuerpo sean inválidos (solo consulta); sin token -> 401', async (_r, clave) => {
      esperarError(await pedir('PATCH', `${RUTA}/no-es-uuid/estado`, esc.usuarios[clave], { rol: 'x' }), 403, 'ROL_NO_PERMITIDO');
      esperarError(await pedir('PATCH', `${RUTA}/${ped.id}/estado`, undefined, { estado: 'CONFIRMADO' }), 401, 'TOKEN_INVALIDO');
      expect(filaPedido(ped.id).estado).toBe('PENDIENTE');
    });

    it.each([
      ['sin estado', {}],
      ['estado desconocido', { estado: 'VOLANDO' }],
      ['campo desconocido', { estado: 'CONFIRMADO', total: 0 }],
      ['id inválido', { estado: 'CONFIRMADO' }, 'no-es-uuid'],
    ])('%s -> 400 VALIDATION_ERROR', async (_n, body, id = null) => {
      esperarError(await pedir('PATCH', `${RUTA}/${id ?? ped.id}/estado`, esc.usuarios.adminA, body), 400, 'VALIDATION_ERROR');
    });

    it('un error inesperado dentro de la transacción responde 500 y revierte todo', async () => {
      espiarErrores();
      db.$failNext('pedido', 'updateMany', new Error('boom'));
      esperarError(await confirmar(ped.id), 500, 'ERROR_INTERNO');
      expect(stockDe(p.a1)).toBe(5);
      expect(filaPedido(ped.id).estado).toBe('PENDIENTE');
    });

    it('un P2003 inesperado se traduce como 409 EN_USO (errores de Prisma)', async () => {
      db.$failNext('pedido', 'updateMany', errorPrisma('P2003', {}));
      esperarError(await confirmar(ped.id), 409, 'EN_USO');
    });
  });
});

describe('servicio: defensa en profundidad ante un rol sin alcance', () => {
  it('un SUPER_ADMIN que llegara al servicio (authorize ya lo frena en la ruta) recibe 403 y no consulta nada', async () => {
    const servicio = require('../../src/modules/pedidos/pedido.service');
    await expect(servicio.listar(esc.usuarios.superAdmin, { pagina: 1, limite: 12 })).rejects.toMatchObject({ status: 403, code: 'ROL_NO_PERMITIDO' });
    await expect(servicio.obtener(esc.usuarios.superAdmin, idInexistente())).rejects.toMatchObject({ status: 403 });
  });
});

describe('privacidad del contacto del cliente', () => {
  it('el correo y el teléfono del cliente solo aparecen en las respuestas del personal de esa clínica', async () => {
    const { a1 } = catalogo();
    const ped = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: a1, cantidad: 1 }]);
    const email = esc.usuarios.cliente1.email;

    const alCliente = [await pedir('GET', RUTA, esc.usuarios.cliente1), await pedir('GET', `${RUTA}/${ped.id}`, esc.usuarios.cliente1)];
    for (const res of alCliente) expect(res.text).not.toContain('"telefono"');
    const alPersonal = await pedir('GET', `${RUTA}/${ped.id}`, esc.usuarios.adminA);
    expect(alPersonal.text).toContain(email);
    // Nunca sale la contraseña ni nada interno del cliente.
    expect(alPersonal.text).not.toContain('"password"');
    expect(alPersonal.text).not.toMatch(/\$2[aby]\$/);
    // Ni el personal de otra clínica ni otro cliente lo ven.
    expect((await pedir('GET', `${RUTA}/${ped.id}`, esc.usuarios.adminB)).text).not.toContain(email);
    expect((await pedir('GET', `${RUTA}/${ped.id}`, esc.usuarios.cliente2)).text).not.toContain(email);
  });
});

describe('Pedidos vencidos (mejora C2)', () => {
  const hace = (dias, extra = 0) => new Date(Date.now() - dias * 24 * 60 * 60 * 1000 - extra);

  function pedidosConEdad() {
    const { a1 } = catalogo();
    const linea = [{ producto: a1, cantidad: 1 }];
    return {
      viejo: crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, linea, { createdAt: hace(8) }),
      justo: crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente2.id, linea, { createdAt: hace(7) }),
      nuevo: crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente2.id, linea, { createdAt: hace(1) }),
      viejoListo: crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [], { estado: 'LISTO', createdAt: hace(40) }),
      viejoDeB: crearPedido(db, esc.clinicas.B.id, esc.usuarios.cliente1.id, [], { createdAt: hace(20) }),
    };
  }

  it('la bandeja del personal marca vencido solo en los PENDIENTES de más de 7 días', async () => {
    const { viejo, justo, nuevo, viejoListo } = pedidosConEdad();
    for (const clave of ['adminA', 'vetA1']) {
      const filas = esperarExito(await pedir('GET', RUTA, esc.usuarios[clave]));
      const vencido = (x) => filas.find((f) => f.id === x.id).vencido;
      expect([vencido(viejo), vencido(justo), vencido(nuevo), vencido(viejoListo)]).toEqual([true, false, false, false]);
    }
  });

  it('el CLIENTE nunca recibe la marca vencido en sus pedidos', async () => {
    const { viejo } = pedidosConEdad();
    const filas = esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente1));
    expect(filas.find((f) => f.id === viejo.id)).not.toHaveProperty('vencido');
  });

  it('el resumen del ADMIN_CLINICA cuenta los vencidos de SU clínica (no los de otra ni los respondidos)', async () => {
    pedidosConEdad();
    expect(esperarExito(await pedir('GET', RUTA + '/resumen', esc.usuarios.adminA))).toEqual({ pendientes: 3, noLeidos: 3, vencidos: 1 });
    expect(esperarExito(await pedir('GET', RUTA + '/resumen', esc.usuarios.adminB))).toEqual({ pendientes: 1, noLeidos: 1, vencidos: 1 });
  });

  it('cerrar un vencido es un rechazo normal con el motivo automático: el cliente lo ve y deja de contar', async () => {
    const { viejo } = pedidosConEdad();
    const res = await pedir('PATCH', RUTA + '/' + viejo.id + '/estado', esc.usuarios.adminA, {
      estado: 'RECHAZADO',
      motivoRechazo: 'Sin respuesta de la clínica',
    });
    expect(esperarExito(res)).toMatchObject({ estado: 'RECHAZADO', motivoRechazo: 'Sin respuesta de la clínica', vencido: false });
    expect(filaPedido(viejo.id)).toMatchObject({ estado: 'RECHAZADO', motivoRechazo: 'Sin respuesta de la clínica' });
    expect(esperarExito(await pedir('GET', RUTA + '/resumen', esc.usuarios.adminA)).vencidos).toBe(0);
    const suyo = esperarExito(await pedir('GET', RUTA + '/' + viejo.id, esc.usuarios.cliente1));
    expect(suyo).toMatchObject({ estado: 'RECHAZADO', motivoRechazo: 'Sin respuesta de la clínica' });
  });
});
