'use strict';

/**
 * Datos de ejemplo de la documentación de la tienda (productos y pedidos). Reflejan la tienda demo de Patitas Felices
 * (prisma/datos-tienda-adopcion.js) y el cliente demo María Quispe. Los UUID son ilustrativos y fijos.
 */

const ID_CLINICA = '5b0f7c1e-2a64-4d3b-9a8e-7c1d2e3f4a50';
const ID_PRODUCTO = '7d1c2b9e-4a53-4c0e-9f6a-2b8e5d3a1c47';
const ID_PRODUCTO_2 = 'c3a85f21-9d64-4e7b-b1a0-6e2f4d8c9a15';
const ID_CLIENTE = '9f2b6d84-3e1c-4a75-b8d0-4a7c1e5f9b23';
const ID_PEDIDO = 'e84b1d37-5a20-4c9f-8d6e-3b7a9c2f1e50';
const URL_IMAGEN = `/public/clinicas/${ID_CLINICA}/productos/${ID_PRODUCTO}/imagen?v=4f2a9c1e`;

const PRODUCTO = {
  id: ID_PRODUCTO,
  clinicaId: ID_CLINICA,
  nombre: 'Collar antipulgas',
  descripcion: 'Protección contra pulgas y garrapatas hasta por 6 meses.',
  precio: 38,
  stock: 15,
  stockBajo: false,
  categoria: 'MEDICAMENTO_VENTA_LIBRE',
  categoriaNombre: 'Medicamentos de venta libre',
  imagenUrl: URL_IMAGEN,
  activo: true,
  createdAt: '2026-11-24T09:00:00.000Z',
  updatedAt: '2026-11-24T09:00:00.000Z',
};

const PRODUCTO_SIN_IMAGEN = {
  ...PRODUCTO,
  id: ID_PRODUCTO_2,
  nombre: 'Shampoo hipoalergénico 250 ml',
  descripcion: null,
  precio: 29.9,
  stock: 3,
  stockBajo: true,
  categoria: 'HIGIENE',
  categoriaNombre: 'Higiene',
  imagenUrl: null,
};

const aPublico = ({ id, nombre, descripcion, precio, stock, categoria, categoriaNombre, imagenUrl }) => ({
  id, nombre, descripcion, precio, stock, categoria, categoriaNombre, imagenUrl,
});

const META = { total: 2, pagina: 1, limite: 12, paginas: 1 };

const CLINICA_DE_PEDIDO = { id: ID_CLINICA, nombre: 'Veterinaria Patitas Felices', slug: 'patitas-felices' };

const ITEMS_PEDIDO = [
  {
    id: 'a2f9c6d1-8b34-4e75-9c0a-5d1e7b3f2a68',
    productoId: ID_PRODUCTO,
    nombre: 'Collar antipulgas',
    cantidad: 2,
    precioUnitario: 38,
    subtotal: 76,
  },
  {
    id: 'b5d3e8a0-2c71-4f96-8e1b-7a4c9d0f3e25',
    productoId: ID_PRODUCTO_2,
    nombre: 'Shampoo hipoalergénico 250 ml',
    cantidad: 1,
    precioUnitario: 29.9,
    subtotal: 29.9,
  },
];

/** Pedido tal como lo ve el CLIENTE (sin `leido` ni `cliente`). */
const PEDIDO_CLIENTE = {
  id: ID_PEDIDO,
  codigo: 'E84B1D37',
  estado: 'PENDIENTE',
  total: 105.9,
  metodoPago: 'YAPE_PLIN',
  notaCliente: 'Paso a recogerlo el sábado por la mañana.',
  motivoRechazo: null,
  motivoCancelacion: null,
  respondidoEn: null,
  createdAt: '2026-11-24T10:00:00.000Z',
  updatedAt: '2026-11-24T10:00:00.000Z',
  clinica: CLINICA_DE_PEDIDO,
  items: ITEMS_PEDIDO,
};

/** El mismo pedido como lo ve el PERSONAL de la clínica (con `leido` y el contacto del cliente). */
const PEDIDO_PERSONAL = {
  ...PEDIDO_CLIENTE,
  leido: false,
  vencido: false,
  cliente: { id: ID_CLIENTE, nombre: 'María Quispe', email: 'cliente@vetsaas.test', telefono: '+51 999 111 222' },
};

module.exports = {
  ID_CLINICA,
  ID_PRODUCTO,
  ID_PRODUCTO_2,
  ID_CLIENTE,
  ID_PEDIDO,
  PRODUCTO,
  PRODUCTO_SIN_IMAGEN,
  aPublico,
  META,
  CLINICA_DE_PEDIDO,
  ITEMS_PEDIDO,
  PEDIDO_CLIENTE,
  PEDIDO_PERSONAL,
};
