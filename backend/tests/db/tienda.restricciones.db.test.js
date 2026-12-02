'use strict';

// Restricciones y tipos REALES de PostgreSQL de la tienda, la adopción y los favoritos (fase 7).
//
//   (a) CHECK de la migración `tienda_adopcion`: stock y precio no negativos, cantidad positiva, edad 0–360
//   (b) unicidad: producto (clínica + nombre) y favorito (cliente + clínica)
//   (c) FK Restrict: no se borra lo que tiene historial (producto con pedidos, mascota con solicitudes, clínica con productos)
//   (d) Decimal(10,2): el total de un pedido es exacto (3 × 10.10 = 30.30)
//   (e) favoritos: cinco POST simultáneos dejan UNA fila (idempotente bajo concurrencia real)
//
// OJO sobre los CHECK: `prisma db push` (lo que usa el globalSetup) NO crea los CHECK porque el schema.prisma no puede
// expresarlos; viven solo en el SQL de las migraciones. Por eso este archivo aplica a la base de pruebas los
// `ADD CONSTRAINT ... CHECK` que encuentra en prisma/migrations (el SQL real que se despliega en producción).
// Sin DATABASE_URL_TEST la suite se omite (describe.skip). Sin jest.mock: app y Prisma reales.

const fs = require('fs');
const path = require('path');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { limpiarBd } = require('./limpiarBd');
const { crearEscenarioBd, crearProducto, crearMascotaAdopcion, crearSolicitudAdopcion } = require('./datos');

const describeDb = process.env.DATABASE_URL_TEST ? describe : describe.skip;

const MIGRACIONES = path.resolve(__dirname, '../../prisma/migrations');

/** Sentencias `ALTER TABLE ... ADD CONSTRAINT ... CHECK (...)` de todas las migraciones (una por línea). */
function sentenciasCheck() {
  const sentencias = [];
  for (const carpeta of fs.readdirSync(MIGRACIONES).sort()) {
    const archivo = path.join(MIGRACIONES, carpeta, 'migration.sql');
    if (!fs.existsSync(archivo)) continue;
    for (const linea of fs.readFileSync(archivo, 'utf8').split(/\r?\n/)) {
      if (/^ALTER TABLE .+ ADD CONSTRAINT .+ CHECK \(.+\);\s*$/.test(linea)) sentencias.push(linea.trim().replace(/;$/, ''));
    }
  }
  return sentencias;
}

describeDb('Restricciones reales de PostgreSQL: tienda, adopción y favoritos', () => {
  let prisma;
  let esc;

  beforeAll(async () => {
    prisma = require('../../src/config/prisma');
    await prisma.$connect();
    for (const sql of sentenciasCheck()) {
      try {
        await prisma.$executeRawUnsafe(sql);
      } catch (err) {
        if (!/already exists|ya existe/i.test(String(err.message))) throw err; // la base ya traía el CHECK (se creó con migrate deploy)
      }
    }
  });

  beforeEach(async () => {
    await limpiarBd(prisma);
    esc = await crearEscenarioBd(prisma);
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  it('el SQL de las migraciones trae los 5 CHECK de la tienda y la adopción', () => {
    const nombres = sentenciasCheck().map((s) => /ADD CONSTRAINT "([^"]+)"/.exec(s)[1]);
    expect(nombres).toEqual(
      expect.arrayContaining([
        'productos_stock_no_negativo',
        'productos_precio_no_negativo',
        'pedido_items_cantidad_positiva',
        'pedido_items_precio_no_negativo',
        'mascotas_adopcion_edad_valida',
      ])
    );
  });

  describe('(a) CHECK', () => {
    it('un producto con stock negativo se rechaza (productos_stock_no_negativo) y el cero es válido', async () => {
      await expect(crearProducto(prisma, esc.clinica.id, { stock: -1 })).rejects.toThrow(/productos_stock_no_negativo/);
      await expect(crearProducto(prisma, esc.clinica.id, { stock: 0 })).resolves.toMatchObject({ stock: 0 });
    });

    it('un producto con precio negativo se rechaza (productos_precio_no_negativo) y el cero es válido', async () => {
      await expect(crearProducto(prisma, esc.clinica.id, { precio: -0.01 })).rejects.toThrow(/productos_precio_no_negativo/);
      await expect(crearProducto(prisma, esc.clinica.id, { precio: 0 })).resolves.toBeTruthy();
    });

    it('bajar el stock por debajo de 0 con un UPDATE directo también se rechaza', async () => {
      const producto = await crearProducto(prisma, esc.clinica.id, { stock: 1 });
      await expect(prisma.producto.update({ where: { id: producto.id }, data: { stock: { decrement: 2 } } })).rejects.toThrow(/productos_stock_no_negativo/);
      expect((await prisma.producto.findUnique({ where: { id: producto.id } })).stock).toBe(1);
    });

    it('una línea de pedido con cantidad 0 o precio negativo se rechaza', async () => {
      const producto = await crearProducto(prisma, esc.clinica.id);
      const pedido = await prisma.pedido.create({ data: { clinicaId: esc.clinica.id, clienteId: esc.cliente1.id, total: 10 } });
      const linea = (over) => ({ pedidoId: pedido.id, productoId: producto.id, nombreProducto: 'X', cantidad: 1, precioUnitario: 10, ...over });
      await expect(prisma.pedidoItem.create({ data: linea({ cantidad: 0 }) })).rejects.toThrow(/pedido_items_cantidad_positiva/);
      await expect(prisma.pedidoItem.create({ data: linea({ precioUnitario: -1 }) })).rejects.toThrow(/pedido_items_precio_no_negativo/);
      await expect(prisma.pedidoItem.create({ data: linea() })).resolves.toBeTruthy();
    });

    it.each([[-1], [361], [1000]])('una mascota en adopción con %s meses se rechaza (mascotas_adopcion_edad_valida)', async (edadMeses) => {
      await expect(crearMascotaAdopcion(prisma, esc.clinica.id, { edadMeses })).rejects.toThrow(/mascotas_adopcion_edad_valida/);
    });

    it.each([[0], [360]])('los límites de edad (%s meses) son válidos', async (edadMeses) => {
      await expect(crearMascotaAdopcion(prisma, esc.clinica.id, { edadMeses })).resolves.toMatchObject({ edadMeses });
    });
  });

  describe('(b) unicidad', () => {
    it('dos productos con el mismo nombre en la misma clínica -> P2002; en otra clínica sí se puede', async () => {
      await crearProducto(prisma, esc.clinica.id, { nombre: 'Collar' });
      await expect(crearProducto(prisma, esc.clinica.id, { nombre: 'Collar' })).rejects.toMatchObject({ code: 'P2002' });
      const otra = await prisma.clinica.create({ data: { nombre: 'Otra', slug: `otra-${Date.now()}`, direccion: 'Av. 1', latitud: -12, longitud: -77 } });
      await expect(crearProducto(prisma, otra.id, { nombre: 'Collar' })).resolves.toBeTruthy();
    });

    it('la API responde 409 PRODUCTO_DUPLICADO al crear un nombre repetido', async () => {
      await crearProducto(prisma, esc.clinica.id, { nombre: 'Collar' });
      const res = await api().post('/api/productos').set('Authorization', bearer(esc.admin)).send({ nombre: 'Collar', precio: 10 });
      esperarError(res, 409, 'PRODUCTO_DUPLICADO');
    });

    it('un favorito repetido (cliente + clínica) -> P2002', async () => {
      await prisma.favoritoClinica.create({ data: { clienteId: esc.cliente1.id, clinicaId: esc.clinica.id } });
      await expect(prisma.favoritoClinica.create({ data: { clienteId: esc.cliente1.id, clinicaId: esc.clinica.id } })).rejects.toMatchObject({ code: 'P2002' });
    });
  });

  describe('(c) FK Restrict', () => {
    it('un producto con pedidos no se borra: P2003 en Prisma y 409 PRODUCTO_CON_PEDIDOS en la API', async () => {
      const producto = await crearProducto(prisma, esc.clinica.id);
      const pedido = await prisma.pedido.create({ data: { clinicaId: esc.clinica.id, clienteId: esc.cliente1.id, total: 10 } });
      await prisma.pedidoItem.create({ data: { pedidoId: pedido.id, productoId: producto.id, nombreProducto: 'X', cantidad: 1, precioUnitario: 10 } });

      await expect(prisma.producto.delete({ where: { id: producto.id } })).rejects.toMatchObject({ code: 'P2003' });
      esperarError(await api().delete(`/api/productos/${producto.id}`).set('Authorization', bearer(esc.admin)), 409, 'PRODUCTO_CON_PEDIDOS');
      expect(await prisma.producto.count({ where: { id: producto.id } })).toBe(1);
    });

    it('una mascota en adopción con solicitudes no se borra: P2003 en Prisma y 409 MASCOTA_CON_SOLICITUDES en la API', async () => {
      const mascota = await crearMascotaAdopcion(prisma, esc.clinica.id);
      await crearSolicitudAdopcion(prisma, mascota.id, esc.cliente1.id);

      await expect(prisma.mascotaAdopcion.delete({ where: { id: mascota.id } })).rejects.toMatchObject({ code: 'P2003' });
      esperarError(await api().delete(`/api/adopciones/${mascota.id}`).set('Authorization', bearer(esc.vet)), 409, 'MASCOTA_CON_SOLICITUDES');
    });

    it('una mascota sin solicitudes sí se elimina por la API', async () => {
      const mascota = await crearMascotaAdopcion(prisma, esc.clinica.id);
      const res = await api().delete(`/api/adopciones/${mascota.id}`).set('Authorization', bearer(esc.vet));
      expect(res.status).toBe(204);
      expect(await prisma.mascotaAdopcion.count({ where: { id: mascota.id } })).toBe(0);
    });

    it('una clínica cuyo único dato es un producto no se borra, y un cliente cuyo único dato es un favorito tampoco (P2003 por la FK concreta)', async () => {
      const sola = await prisma.clinica.create({ data: { nombre: 'Sola', slug: `sola-${Date.now()}`, direccion: 'Av. 1', latitud: -12, longitud: -77 } });
      await crearProducto(prisma, sola.id);
      await expect(prisma.clinica.delete({ where: { id: sola.id } })).rejects.toThrow(/productos_clinica_id_fkey/);

      const cliente = await prisma.usuario.create({ data: { nombre: 'Solo', email: `solo-${Date.now()}@vetsaas.test`, password: 'x', rol: 'CLIENTE' } });
      await prisma.favoritoClinica.create({ data: { clienteId: cliente.id, clinicaId: esc.clinica.id } });
      await expect(prisma.usuario.delete({ where: { id: cliente.id } })).rejects.toThrow(/favoritos_clinicas_cliente_id_fkey/);
    });
  });

  describe('(d) Decimal(10,2)', () => {
    it('el total de un pedido es exacto (3 × 10.10 = 30.30) y el precio sale como número', async () => {
      const producto = await crearProducto(prisma, esc.clinica.id, { precio: 10.1, stock: 10 });
      const res = await api().post('/api/pedidos').set('Authorization', bearer(esc.cliente1)).send({ items: [{ productoId: producto.id, cantidad: 3 }] });
      const pedido = esperarExito(res, 201);
      expect(pedido.total).toBe(30.3);
      expect(pedido.items[0]).toMatchObject({ precioUnitario: 10.1, subtotal: 30.3 });
      expect(Number((await prisma.pedido.findUnique({ where: { id: pedido.id } })).total)).toBe(30.3);
    });
  });

  describe('(e) favoritos bajo concurrencia', () => {
    it('cinco POST simultáneos del mismo favorito: todos 200 y UNA sola fila', async () => {
      const respuestas = await Promise.all(
        Array.from({ length: 5 }, () => api().post(`/api/favoritos/${esc.clinica.id}`).set('Authorization', bearer(esc.cliente1)))
      );
      expect(respuestas.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
      expect(await prisma.favoritoClinica.count({ where: { clienteId: esc.cliente1.id, clinicaId: esc.clinica.id } })).toBe(1);
      const lista = esperarExito(await api().get('/api/favoritos').set('Authorization', bearer(esc.cliente1)));
      expect(lista.map((c) => c.id)).toEqual([esc.clinica.id]);
    });

    it('marcar y quitar a la vez no deja errores 500 y el estado final es coherente', async () => {
      const llamadas = [];
      for (let i = 0; i < 4; i += 1) {
        llamadas.push(api().post(`/api/favoritos/${esc.clinica.id}`).set('Authorization', bearer(esc.cliente1)));
        llamadas.push(api().delete(`/api/favoritos/${esc.clinica.id}`).set('Authorization', bearer(esc.cliente1)));
      }
      const respuestas = await Promise.all(llamadas);
      for (const r of respuestas) expect([200, 204]).toContain(r.status);
      expect(await prisma.favoritoClinica.count({ where: { clienteId: esc.cliente1.id } })).toBeLessThanOrEqual(1);
    });
  });
});
