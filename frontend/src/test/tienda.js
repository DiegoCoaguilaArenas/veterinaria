/*
 * Ayudas compartidas por las pruebas de la tienda y los pedidos (datos de ejemplo con la forma real del backend).
 */

/** Error de la API con la forma que `extraerError` entiende (envelope `{ message, error: { code, details } }`). */
export const errorApi = (status, codigo, mensaje = 'Error', details) => ({
  response: { status, data: { success: false, message: mensaje, error: { code: codigo, ...(details ? { details } : {}) } } },
});

export const META_VACIA = { total: 0, pagina: 1, limite: 10, paginas: 0 };
export const pagina = (data, extras = {}) => ({
  data,
  meta: { total: data.length, pagina: 1, limite: 10, paginas: 1, ...extras },
});

/** ProductoPublico (tienda pública). */
export const productoPublico = (id, extras = {}) => ({
  id,
  nombre: `Producto ${id}`,
  descripcion: null,
  precio: 10,
  stock: 8,
  categoria: 'ACCESORIO',
  categoriaNombre: 'Accesorios',
  imagenUrl: null,
  ...extras,
});

/** Producto (vista del personal). */
export const producto = (id, extras = {}) => ({
  id,
  clinicaId: 'clinica-1',
  nombre: `Producto ${id}`,
  descripcion: null,
  precio: 10,
  stock: 8,
  stockBajo: false,
  categoria: 'ACCESORIO',
  categoriaNombre: 'Accesorios',
  imagenUrl: null,
  activo: true,
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  ...extras,
});

/** Pedido tal como lo recibe el CLIENTE (sin `leido` ni `cliente`); con `personal: true`, como lo recibe el personal. */
export function pedido(id, extras = {}, { personal = false } = {}) {
  return {
    id,
    codigo: `PED-${String(id).toUpperCase().padEnd(6, '0').slice(0, 6)}`,
    estado: 'PENDIENTE',
    total: 25,
    metodoPago: 'EFECTIVO',
    notaCliente: null,
    motivoRechazo: null,
    motivoCancelacion: null,
    respondidoEn: null,
    createdAt: '2026-11-21T15:30:00.000Z',
    updatedAt: '2026-11-21T15:30:00.000Z',
    clinica: { id: 'clinica-1', nombre: 'Patitas Felices', slug: 'patitas-felices' },
    items: [
      { id: `${id}-i1`, productoId: 'p1', nombre: 'Collar', cantidad: 2, precioUnitario: 10, subtotal: 20 },
      { id: `${id}-i2`, productoId: 'p2', nombre: 'Snack', cantidad: 1, precioUnitario: 5, subtotal: 5 },
    ],
    ...(personal
      ? { leido: false, cliente: { id: 'u-cli', nombre: 'Rosa Cliente', email: 'rosa@vetsaas.test', telefono: '999 111 222' } }
      : {}),
    ...extras,
  };
}
