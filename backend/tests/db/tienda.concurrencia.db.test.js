'use strict';

// Concurrencia REAL contra PostgreSQL de la TIENDA (fase 7 del plan de tienda y adopción).
//
// Qué se comprueba (el fake en memoria NO puede: sus transacciones son secuenciales):
//  1. Confirmar a la vez DOS pedidos que se disputan la ÚLTIMA unidad: exactamente uno se confirma (200) y el
//     otro recibe 409 STOCK_INSUFICIENTE. pedido.service.cambiarEstado revalida y descuenta el stock dentro de una
//     transacción con pg_advisory_xact_lock('pedidos:<clinicaId>'): el segundo espera y ve el stock en 0.
//  2. Cancelar a la vez DOS veces el mismo pedido confirmado: el stock se devuelve UNA sola vez.
//  3. Siete pedidos simultáneos del mismo cliente (el tope de PENDIENTES es 5): se crean exactamente 5 (candado
//     por cliente) y los demás reciben 409 LIMITE_PEDIDOS_PENDIENTES.
// Sin DATABASE_URL_TEST la suite se omite (describe.skip). Sin jest.mock: app y Prisma reales.

const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { limpiarBd } = require('./limpiarBd');
const { crearEscenarioBd, crearProducto, crearUsuario } = require('./datos');

const describeDb = process.env.DATABASE_URL_TEST ? describe : describe.skip;

const REPETICIONES = 5;

describeDb('Concurrencia real (PostgreSQL): tienda y pedidos', () => {
  let prisma;
  let esc;

  beforeAll(async () => {
    prisma = require('../../src/config/prisma');
    await prisma.$connect();
  });

  beforeEach(async () => {
    await limpiarBd(prisma);
    esc = await crearEscenarioBd(prisma);
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  const pedir = (cliente, productoId, cantidad = 1) =>
    api().post('/api/pedidos').set('Authorization', bearer(cliente)).send({ items: [{ productoId, cantidad }] });
  const estado = (usuario, id, cuerpo) => api().patch(`/api/pedidos/${id}/estado`).set('Authorization', bearer(usuario)).send(cuerpo);
  const stockDe = async (producto) => (await prisma.producto.findUnique({ where: { id: producto.id } })).stock;

  it(`dos pedidos se disputan la última unidad: confirmados a la vez, uno gana y el otro recibe 409 STOCK_INSUFICIENTE (${REPETICIONES} repeticiones)`, async () => {
    for (let repeticion = 1; repeticion <= REPETICIONES; repeticion += 1) {
      const producto = await crearProducto(prisma, esc.clinica.id, { stock: 1 });
      const a = esperarExito(await pedir(esc.cliente1, producto.id), 201);
      const b = esperarExito(await pedir(esc.cliente2, producto.id), 201);
      expect(await stockDe(producto)).toBe(1); // pedir no descuenta stock

      const [r1, r2] = await Promise.all([
        estado(esc.admin, a.id, { estado: 'CONFIRMADO' }),
        estado(esc.admin, b.id, { estado: 'CONFIRMADO' }),
      ]);

      const respuestas = [r1, r2];
      expect(respuestas.map((r) => r.status).sort()).toEqual([200, 409]);
      const perdedora = respuestas.find((r) => r.status === 409);
      esperarError(perdedora, 409, 'STOCK_INSUFICIENTE');
      expect(await stockDe(producto)).toBe(0); // nunca negativo
      const estados = (await prisma.pedido.findMany({ where: { id: { in: [a.id, b.id] } } })).map((p) => p.estado).sort();
      expect(estados).toEqual(['CONFIRMADO', 'PENDIENTE']);
    }
  });

  it('confirmar varios pedidos de la misma unidad a la vez nunca deja el stock negativo (5 pedidos, 2 unidades)', async () => {
    const producto = await crearProducto(prisma, esc.clinica.id, { stock: 2 });
    const clientes = [esc.cliente1, esc.cliente2];
    for (let i = 0; i < 3; i += 1) clientes.push(await crearUsuario(prisma, 'CLIENTE'));
    const pedidos = [];
    for (const cliente of clientes) pedidos.push(esperarExito(await pedir(cliente, producto.id), 201));

    const respuestas = await Promise.all(pedidos.map((p) => estado(esc.admin, p.id, { estado: 'CONFIRMADO' })));

    expect(respuestas.filter((r) => r.status === 200)).toHaveLength(2);
    expect(respuestas.filter((r) => r.status === 409)).toHaveLength(3);
    expect(await stockDe(producto)).toBe(0);
    expect(await prisma.pedido.count({ where: { estado: 'CONFIRMADO' } })).toBe(2);
  });

  it('cancelar a la vez dos veces el mismo pedido confirmado devuelve el stock UNA sola vez', async () => {
    const producto = await crearProducto(prisma, esc.clinica.id, { stock: 3 });
    const pedido = esperarExito(await pedir(esc.cliente1, producto.id, 2), 201);
    esperarExito(await estado(esc.admin, pedido.id, { estado: 'CONFIRMADO' }));
    expect(await stockDe(producto)).toBe(1);

    const cuerpo = { estado: 'CANCELADO', motivoCancelacion: 'Producto dañado en bodega' };
    const [r1, r2] = await Promise.all([estado(esc.admin, pedido.id, cuerpo), estado(esc.admin, pedido.id, cuerpo)]);

    expect([r1.status, r2.status].filter((s) => s === 200)).toHaveLength(1);
    expect([r1.status, r2.status].filter((s) => s !== 200)[0]).toBeGreaterThanOrEqual(409);
    expect(await stockDe(producto)).toBe(3); // 3 originales: se devolvieron 2 una sola vez
  });

  it('siete pedidos simultáneos del mismo cliente: solo 5 se crean (tope de pendientes bajo candado)', async () => {
    const producto = await crearProducto(prisma, esc.clinica.id, { stock: 100 });

    const respuestas = await Promise.all(Array.from({ length: 7 }, () => pedir(esc.cliente1, producto.id)));

    expect(respuestas.filter((r) => r.status === 201)).toHaveLength(5);
    const rechazadas = respuestas.filter((r) => r.status !== 201);
    expect(rechazadas).toHaveLength(2);
    for (const r of rechazadas) esperarError(r, 409, 'LIMITE_PEDIDOS_PENDIENTES');
    expect(await prisma.pedido.count({ where: { clienteId: esc.cliente1.id, estado: 'PENDIENTE' } })).toBe(5);
  });
});
