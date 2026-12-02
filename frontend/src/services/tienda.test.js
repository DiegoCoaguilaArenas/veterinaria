import MockAdapter from 'axios-mock-adapter';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import api from './api';
import * as pedidoService from './pedidoService';
import * as productoService from './productoService';

/*
 * Cada función de servicio debe usar la ruta, el método y el cuerpo REALES del backend
 * (backend/src/docs/openapi/rutas/productos.js y pedidos.js) y devolver el `data` del envelope.
 */

let mock;
const ID = '3f1d1e1c-8d0e-4f6e-9d57-0d7c4f2b9a11';
const CLINICA = '9b2f6c3a-1d4e-4a8b-8c11-5e7f0a1b2c3d';

beforeEach(() => {
  mock = new MockAdapter(api);
});
afterEach(() => mock.restore());

const envelope = (data, meta) => [200, { success: true, data, message: 'OK', ...(meta ? { meta } : {}) }];
const ultima = () => mock.history[mock.history.length - 1];
const META = { total: 1, pagina: 1, limite: 10, paginas: 1 };

describe('productoService', () => {
  it('listarProductos: GET /productos con los filtros como query y devuelve { data, meta }', async () => {
    mock.onGet('/productos').reply(...envelope([{ id: ID }], META));
    const r = await productoService.listarProductos({ q: 'collar', activo: false, bajoStock: true, pagina: 2, limite: 10 });
    expect(r).toEqual({ data: [{ id: ID }], meta: META });
    expect(ultima().params).toEqual({ q: 'collar', activo: false, bajoStock: true, pagina: 2, limite: 10 });
  });

  it('listarProductos acepta { signal } para cancelar', async () => {
    mock.onGet('/productos').reply(...envelope([], META));
    const controlador = new AbortController();
    await productoService.listarProductos({}, { signal: controlador.signal });
    expect(ultima().signal).toBe(controlador.signal);
  });

  it('crearProducto: POST /productos con el payload tal cual', async () => {
    mock.onPost('/productos').reply(201, { success: true, data: { id: ID } });
    const payload = { nombre: 'Collar', precio: 19.9, stock: 3, categoria: 'ACCESORIO', activo: true };
    expect(await productoService.crearProducto(payload)).toEqual({ id: ID });
    expect(JSON.parse(ultima().data)).toEqual(payload);
  });

  it('actualizarProducto: PATCH /productos/:id (parcial; descripcion null la borra)', async () => {
    mock.onPatch(`/productos/${ID}`).reply(...envelope({ id: ID, descripcion: null }));
    await productoService.actualizarProducto(ID, { descripcion: null });
    expect(JSON.parse(ultima().data)).toEqual({ descripcion: null });
  });

  it('eliminarProducto: DELETE /productos/:id (204 sin cuerpo)', async () => {
    mock.onDelete(`/productos/${ID}`).reply(204);
    await expect(productoService.eliminarProducto(ID)).resolves.toBeUndefined();
    expect(ultima().method).toBe('delete');
  });

  it('subirImagenProducto: POST multipart con UN archivo en el campo «imagen»', async () => {
    mock.onPost(`/productos/${ID}/imagen`).reply(...envelope({ id: ID, imagenUrl: '/x' }));
    const archivo = new File([new Uint8Array([1, 2, 3])], 'foto.png', { type: 'image/png' });
    const r = await productoService.subirImagenProducto(ID, archivo);
    expect(r).toEqual({ id: ID, imagenUrl: '/x' });
    const cuerpo = ultima().data;
    expect(cuerpo).toBeInstanceOf(FormData);
    expect(Array.from(cuerpo.keys())).toEqual(['imagen']);
    expect(cuerpo.get('imagen').name).toBe('foto.png');
  });

  it('eliminarImagenProducto: DELETE /productos/:id/imagen', async () => {
    mock.onDelete(`/productos/${ID}/imagen`).reply(...envelope({ id: ID, imagenUrl: null }));
    expect(await productoService.eliminarImagenProducto(ID)).toEqual({ id: ID, imagenUrl: null });
  });

  it('listarProductosPublicos: GET /public/clinicas/:clinicaId/productos (clinicaId en la ruta, no en el body)', async () => {
    mock.onGet(`/public/clinicas/${CLINICA}/productos`).reply(...envelope([{ id: ID }], META));
    const r = await productoService.listarProductosPublicos(CLINICA, { categoria: 'ALIMENTO', pagina: 1, limite: 12 });
    expect(r.meta).toEqual(META);
    expect(ultima().params).toEqual({ categoria: 'ALIMENTO', pagina: 1, limite: 12 });
  });
});

describe('pedidoService', () => {
  it('crearPedido: POST /pedidos con { items, notaCliente?, metodoPago? }', async () => {
    mock.onPost('/pedidos').reply(201, { success: true, data: { id: ID, codigo: 'PED-AB12CD' } });
    const payload = { items: [{ productoId: ID, cantidad: 2 }], metodoPago: 'EFECTIVO' };
    expect(await pedidoService.crearPedido(payload)).toEqual({ id: ID, codigo: 'PED-AB12CD' });
    expect(JSON.parse(ultima().data)).toEqual(payload);
  });

  it('listarPedidos: GET /pedidos con estado y paginación -> { data, meta }', async () => {
    mock.onGet('/pedidos').reply(...envelope([{ id: ID }], META));
    const r = await pedidoService.listarPedidos({ estado: 'PENDIENTE', pagina: 1, limite: 10 });
    expect(r).toEqual({ data: [{ id: ID }], meta: META });
    expect(ultima().params).toEqual({ estado: 'PENDIENTE', pagina: 1, limite: 10 });
  });

  it('obtenerPedido: GET /pedidos/:id', async () => {
    mock.onGet(`/pedidos/${ID}`).reply(...envelope({ id: ID }));
    expect(await pedidoService.obtenerPedido(ID)).toEqual({ id: ID });
  });

  it('resumenPedidos: GET /pedidos/resumen', async () => {
    mock.onGet('/pedidos/resumen').reply(...envelope({ pendientes: 3, noLeidos: 2 }));
    expect(await pedidoService.resumenPedidos()).toEqual({ pendientes: 3, noLeidos: 2 });
  });

  it('marcarPedidoLeido: PATCH /pedidos/:id/leido sin cuerpo', async () => {
    mock.onPatch(`/pedidos/${ID}/leido`).reply(...envelope({ id: ID, leido: true }));
    expect(await pedidoService.marcarPedidoLeido(ID)).toEqual({ id: ID, leido: true });
    expect(ultima().data).toBeUndefined();
  });

  it('cambiarEstadoPedido: PATCH /pedidos/:id/estado con el cuerpo dado', async () => {
    mock.onPatch(`/pedidos/${ID}/estado`).reply(...envelope({ id: ID, estado: 'LISTO' }));
    await pedidoService.cambiarEstadoPedido(ID, { estado: 'LISTO' });
    expect(JSON.parse(ultima().data)).toEqual({ estado: 'LISTO' });
  });

  it.each([
    ['confirmarPedido', [ID], { estado: 'CONFIRMADO' }],
    ['rechazarPedido', [ID, 'Sin existencias'], { estado: 'RECHAZADO', motivoRechazo: 'Sin existencias' }],
    ['marcarPedidoListo', [ID], { estado: 'LISTO' }],
    ['entregarPedido', [ID], { estado: 'ENTREGADO' }],
    ['cancelarPedidoCliente', [ID], { estado: 'CANCELADO' }],
    ['cancelarPedidoClinica', [ID, 'Producto dañado'], { estado: 'CANCELADO', motivoCancelacion: 'Producto dañado' }],
  ])('%s envía el estado correcto', async (nombre, args, cuerpo) => {
    mock.onPatch(`/pedidos/${ID}/estado`).reply(...envelope({ id: ID }));
    await pedidoService[nombre](...args);
    expect(JSON.parse(ultima().data)).toEqual(cuerpo);
  });
});
