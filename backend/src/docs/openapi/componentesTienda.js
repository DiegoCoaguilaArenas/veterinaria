'use strict';

/**
 * components del spec OpenAPI para la tienda de la clínica (productos y pedidos): schemas y parámetros.
 * Los enums se IMPORTAN de src/constants/tienda.js y los límites de los cuerpos replican los esquemas Zod de
 * src/modules/{productos,pedidos}/*.schema.js (tests/unit/openapi.test.js comprueba la paridad campo a campo).
 */

const {
  CATEGORIA_PRODUCTO,
  ESTADO_PEDIDO,
  METODO_PAGO,
  MAX_ITEMS_PEDIDO,
  MAX_CANTIDAD_ITEM,
  MAX_PEDIDOS_PENDIENTES_CLIENTE,
  DIAS_PEDIDO_VENCIDO,
} = require('../../constants/tienda');
const { LIMITE_POR_DEFECTO, LIMITE_MAXIMO, PAGINA_MAXIMA } = require('../../utils/paginacion');
const { MOTIVO_MIN, MOTIVO_MAX } = require('../../modules/pedidos/pedido.rules');
const { UMBRAL_STOCK_BAJO } = require('../../modules/productos/producto.rules');
const { MAX_BYTES_IMAGEN } = require('../../middlewares/subirArchivo');
const { ref } = require('./utils');

const uuid = (description, extra = {}) => ({ type: 'string', format: 'uuid', description, ...extra });
const fechaHora = (description) => ({ type: 'string', format: 'date-time', description });

// Ruta pública de la imagen de un producto: /public/clinicas/<clínica>/productos/<producto>/imagen?v=<8 caracteres>.
const PATRON_IMAGEN_PRODUCTO = '^/public/clinicas/[0-9a-f-]{36}/productos/[0-9a-f-]{36}/imagen\\?v=[0-9a-f]{8}$';

const imagenUrl = {
  type: 'string',
  nullable: true,
  pattern: PATRON_IMAGEN_PRODUCTO,
  description:
    'Ruta de la imagen del producto (`GET /public/clinicas/{clinicaId}/productos/{id}/imagen`, con `?v=` para la caché) o ' +
    '`null` si no tiene imagen. Es relativa a la URL base de la API.',
};

const categoriaEnum = (extra = {}) => ({
  type: 'string',
  enum: Object.values(CATEGORIA_PRODUCTO),
  description: 'Categoría del producto.',
  ...extra,
});

const schemas = {
  MetaPaginacion: {
    type: 'object',
    description: 'Metadatos de un listado paginado (`?pagina` y `?limite`).',
    required: ['total', 'pagina', 'limite', 'paginas'],
    properties: {
      total: { type: 'integer', minimum: 0, description: 'Número de resultados que cumplen el filtro (todas las páginas).' },
      pagina: { type: 'integer', minimum: 1, description: 'Página devuelta (empieza en 1).' },
      limite: { type: 'integer', minimum: 1, maximum: LIMITE_MAXIMO, description: 'Elementos por página.' },
      paginas: { type: 'integer', minimum: 1, description: 'Número de páginas (mínimo 1, aunque no haya resultados).' },
    },
  },

  CategoriaProducto: {
    type: 'string',
    enum: Object.values(CATEGORIA_PRODUCTO),
    description: 'Categoría de un producto de la tienda.',
  },

  EstadoPedido: {
    type: 'string',
    enum: Object.values(ESTADO_PEDIDO),
    description:
      '`PENDIENTE` (no descuenta stock), `CONFIRMADO` (descuenta stock), `LISTO` (para recoger), `ENTREGADO`, ' +
      '`CANCELADO` (devuelve el stock si ya estaba confirmado) y `RECHAZADO` (con motivo). Finales: `ENTREGADO`, `CANCELADO` y `RECHAZADO`.',
  },

  MetodoPagoPedido: {
    type: 'string',
    enum: Object.values(METODO_PAGO),
    description: 'Método de pago preferido del cliente. **Solo informativo**: la tienda no procesa pagos; se paga en la clínica al recoger.',
  },

  Producto: {
    type: 'object',
    description: 'Producto del catálogo de una clínica, tal como lo ve su personal.',
    required: [
      'id', 'clinicaId', 'nombre', 'descripcion', 'precio', 'stock', 'stockBajo', 'categoria', 'categoriaNombre',
      'imagenUrl', 'activo', 'createdAt', 'updatedAt',
    ],
    properties: {
      id: uuid('Identificador del producto.'),
      clinicaId: uuid('Clínica propietaria.'),
      nombre: { type: 'string', description: 'Nombre (único dentro de la clínica, sin distinguir mayúsculas).' },
      descripcion: { type: 'string', nullable: true },
      precio: { type: 'number', description: 'Precio en soles (≥ 0, hasta 2 decimales).' },
      stock: { type: 'integer', minimum: 0, description: 'Unidades disponibles. Un pedido PENDIENTE no lo descuenta; al confirmarlo sí.' },
      stockBajo: { type: 'boolean', description: `\`true\` si quedan ${UMBRAL_STOCK_BAJO} unidades o menos.` },
      categoria: ref('CategoriaProducto'),
      categoriaNombre: { type: 'string', description: 'Nombre legible de la categoría (p. ej. `Alimento`).' },
      imagenUrl,
      activo: { type: 'boolean', description: 'Los productos inactivos no aparecen en la tienda pública ni se pueden pedir.' },
      createdAt: fechaHora('Fecha de creación (UTC).'),
      updatedAt: fechaHora('Fecha de última modificación (UTC).'),
    },
  },

  ProductoPublico: {
    type: 'object',
    description: 'Producto tal como se muestra en la tienda pública: solo lo necesario para comprar.',
    required: ['id', 'nombre', 'descripcion', 'precio', 'stock', 'categoria', 'categoriaNombre', 'imagenUrl'],
    properties: {
      id: uuid('Identificador del producto (se usa como `productoId` al pedir).'),
      nombre: { type: 'string' },
      descripcion: { type: 'string', nullable: true },
      precio: { type: 'number', description: 'Precio en soles.' },
      stock: { type: 'integer', minimum: 0, description: 'Unidades disponibles (0 = agotado; no se puede pedir).' },
      categoria: ref('CategoriaProducto'),
      categoriaNombre: { type: 'string' },
      imagenUrl,
    },
  },

  ProductoCrear: {
    type: 'object',
    description:
      'Datos para crear un producto. No admite campos adicionales: un `clinicaId` o una `imagenClave` en el cuerpo se rechazan ' +
      'con 400 (la clínica sale SIEMPRE del token y la imagen se sube aparte).',
    additionalProperties: false,
    required: ['nombre', 'precio'],
    properties: {
      nombre: { type: 'string', minLength: 2, maxLength: 100 },
      descripcion: { type: 'string', maxLength: 1000, nullable: true },
      precio: { type: 'number', minimum: 0, maximum: 99999999.99, multipleOf: 0.01 },
      stock: { type: 'integer', minimum: 0, maximum: 1000000, default: 0 },
      categoria: categoriaEnum({ default: CATEGORIA_PRODUCTO.OTRO }),
      activo: { type: 'boolean', default: true },
    },
  },

  ProductoReemplazar: {
    type: 'object',
    description:
      'Reemplazo completo de un producto (PUT). Se envían todos los campos; solo `descripcion` es opcional (ausente o vacía queda en null). ' +
      'La imagen no cambia aquí: va por `POST /productos/{id}/imagen`.',
    additionalProperties: false,
    required: ['nombre', 'precio', 'stock', 'categoria', 'activo'],
    properties: {
      nombre: { type: 'string', minLength: 2, maxLength: 100 },
      descripcion: { type: 'string', maxLength: 1000, nullable: true },
      precio: { type: 'number', minimum: 0, maximum: 99999999.99, multipleOf: 0.01 },
      stock: { type: 'integer', minimum: 0, maximum: 1000000 },
      categoria: categoriaEnum(),
      activo: { type: 'boolean' },
    },
  },

  ProductoActualizar: {
    type: 'object',
    description:
      'Cambio parcial de un producto: solo se modifica lo enviado (al menos un campo). `descripcion: null` o vacía la borra. ' +
      'La imagen se cambia con `POST /productos/{id}/imagen`.',
    additionalProperties: false,
    properties: {
      nombre: { type: 'string', minLength: 2, maxLength: 100 },
      descripcion: { type: 'string', maxLength: 1000, nullable: true },
      precio: { type: 'number', minimum: 0, maximum: 99999999.99, multipleOf: 0.01 },
      stock: { type: 'integer', minimum: 0, maximum: 1000000 },
      categoria: categoriaEnum(),
      activo: { type: 'boolean' },
    },
  },

  ProductoImagenSubida: {
    type: 'object',
    description: `Cuerpo multipart de \`POST /productos/{id}/imagen\`: UN archivo de hasta ${MAX_BYTES_IMAGEN / 1024 / 1024} MiB en el campo \`imagen\` y ningún otro campo.`,
    required: ['imagen'],
    properties: {
      imagen: {
        type: 'string',
        format: 'binary',
        description: 'Imagen PNG, JPEG o WebP (se valida por sus primeros bytes; el nombre y el tipo declarado se ignoran).',
      },
    },
  },

  ClienteDePedido: {
    type: 'object',
    description:
      'Datos de contacto del cliente. **Solo los recibe el personal de la clínica del pedido**; nunca el propio cliente en sus ' +
      'listados ni el público.',
    required: ['id', 'nombre', 'email', 'telefono'],
    properties: {
      id: uuid('Identificador del cliente.'),
      nombre: { type: 'string' },
      email: { type: 'string', format: 'email' },
      telefono: { type: 'string', nullable: true },
    },
  },

  PedidoItem: {
    type: 'object',
    description: 'Línea de un pedido. El precio y el nombre se copian del producto al crear el pedido (conservan el historial).',
    required: ['id', 'productoId', 'nombre', 'cantidad', 'precioUnitario', 'subtotal'],
    properties: {
      id: uuid('Identificador de la línea.'),
      productoId: uuid('Producto pedido.'),
      nombre: { type: 'string', description: 'Nombre del producto en el momento del pedido.' },
      cantidad: { type: 'integer', minimum: 1 },
      precioUnitario: { type: 'number', description: 'Precio por unidad en el momento del pedido.' },
      subtotal: { type: 'number', description: '`cantidad × precioUnitario`.' },
    },
  },

  Pedido: {
    type: 'object',
    description:
      'Pedido para recoger y pagar en la clínica. El **total lo calcula el servidor**. El cliente lo ve sin `leido`, `vencido` ni `cliente`; ' +
      'el personal de la clínica los recibe además.',
    required: [
      'id', 'codigo', 'estado', 'total', 'metodoPago', 'notaCliente', 'motivoRechazo', 'motivoCancelacion', 'respondidoEn',
      'createdAt', 'updatedAt', 'clinica', 'items',
    ],
    properties: {
      id: uuid('Identificador del pedido.'),
      codigo: { type: 'string', description: 'Código corto legible (8 primeros caracteres del id, en mayúsculas).' },
      estado: ref('EstadoPedido'),
      total: { type: 'number', description: 'Suma de los subtotales (calculada por el servidor).' },
      metodoPago: {
        type: 'string',
        nullable: true,
        enum: [...Object.values(METODO_PAGO), null],
        description: 'Método de pago preferido (solo informativo) o `null`.',
      },
      notaCliente: { type: 'string', nullable: true },
      motivoRechazo: { type: 'string', nullable: true, description: 'Motivo con el que la clínica rechazó el pedido (estado `RECHAZADO`).' },
      motivoCancelacion: {
        type: 'string',
        nullable: true,
        description: 'Motivo con el que la clínica canceló un pedido ya confirmado (estado `CANCELADO`). `null` si lo canceló el cliente.',
      },
      respondidoEn: { ...fechaHora('Cuándo la clínica confirmó o rechazó el pedido.'), nullable: true },
      createdAt: fechaHora('Fecha del pedido (UTC).'),
      updatedAt: fechaHora('Fecha de la última modificación (UTC).'),
      clinica: ref('ClinicaDeCita'),
      items: { type: 'array', items: ref('PedidoItem') },
      leido: { type: 'boolean', description: 'Solo en la vista del personal: ¿ya lo vio algún miembro del personal? (marca «Nuevo»).' },
      vencido: {
        type: 'boolean',
        description:
          `Solo en la vista del personal: \`true\` si está \`PENDIENTE\` y lleva más de ${DIAS_PEDIDO_VENCIDO} días sin respuesta. Es un dato **calculado** (no se guarda ni hay tarea ` +
          'programada); el personal lo cierra rechazándolo con el motivo «Sin respuesta de la clínica».',
      },
      cliente: ref('ClienteDePedido'),
    },
  },

  PedidoItemCrear: {
    type: 'object',
    description: 'Una línea del pedido: solo el producto y la cantidad. El precio y el nombre los pone el servidor (un `precio` enviado se rechaza con 400).',
    additionalProperties: false,
    required: ['productoId', 'cantidad'],
    properties: {
      productoId: uuid('Producto a pedir (activo, de una clínica activa).'),
      cantidad: { type: 'integer', minimum: 1, maximum: MAX_CANTIDAD_ITEM },
    },
  },

  PedidoCrear: {
    type: 'object',
    description:
      'Datos para crear un pedido. La clínica **no** viaja en el cuerpo: sale de los productos (todos deben ser de una sola clínica). ' +
      'Un `total`, `precio` o `clinicaId` en el cuerpo se rechaza con 400.',
    additionalProperties: false,
    required: ['items'],
    properties: {
      items: {
        type: 'array',
        minItems: 1,
        maxItems: MAX_ITEMS_PEDIDO,
        items: ref('PedidoItemCrear'),
        description: `De 1 a ${MAX_ITEMS_PEDIDO} líneas, sin repetir producto.`,
      },
      notaCliente: { type: 'string', maxLength: 500, nullable: true },
      metodoPago: {
        type: 'string',
        nullable: true,
        enum: [...Object.values(METODO_PAGO), null],
        description: 'Método de pago preferido (solo informativo).',
      },
    },
  },

  PedidoCambiarEstado: {
    type: 'object',
    description:
      'Cambio de estado de un pedido. `RECHAZADO` exige `motivoRechazo`; cancelar un pedido ya `CONFIRMADO` o `LISTO` (ADMIN_CLINICA) ' +
      `exige \`motivoCancelacion\`. Los motivos tienen de ${MOTIVO_MIN} a ${MOTIVO_MAX} caracteres.`,
    additionalProperties: false,
    required: ['estado'],
    properties: {
      estado: ref('EstadoPedido'),
      motivoRechazo: { type: 'string', minLength: MOTIVO_MIN, maxLength: MOTIVO_MAX },
      motivoCancelacion: { type: 'string', minLength: MOTIVO_MIN, maxLength: MOTIVO_MAX },
    },
  },

  ResumenPedidos: {
    type: 'object',
    description: 'Contadores de la insignia «Pedidos» del panel.',
    required: ['pendientes', 'noLeidos', 'vencidos'],
    properties: {
      pendientes: { type: 'integer', minimum: 0, description: 'Pedidos `PENDIENTE` de la clínica.' },
      noLeidos: { type: 'integer', minimum: 0, description: 'De esos, los que aún no se han marcado como leídos.' },
      vencidos: { type: 'integer', minimum: 0, description: `De esos, los que llevan más de ${DIAS_PEDIDO_VENCIDO} días sin respuesta (\`vencido\`).` },
    },
  },
};

const parametroRutaUuid = (name, description) => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string', format: 'uuid' },
});

const parameters = {
  ProductoId: parametroRutaUuid('id', 'Identificador (UUID) del producto. Un producto de otra clínica responde 404.'),
  PedidoId: parametroRutaUuid('id', 'Identificador (UUID) del pedido. Un pedido ajeno (de otro cliente o de otra clínica) responde 404.'),
  PaginaQuery: {
    name: 'pagina',
    in: 'query',
    required: false,
    description: `Página que se pide (empieza en 1; máximo ${PAGINA_MAXIMA}).`,
    schema: { type: 'integer', minimum: 1, maximum: PAGINA_MAXIMA, default: 1 },
  },
  LimiteQuery: {
    name: 'limite',
    in: 'query',
    required: false,
    description: `Elementos por página (1 a ${LIMITE_MAXIMO}; ${LIMITE_POR_DEFECTO} si se omite).`,
    schema: { type: 'integer', minimum: 1, maximum: LIMITE_MAXIMO, default: LIMITE_POR_DEFECTO },
  },
  ProductoTextoQuery: {
    name: 'q',
    in: 'query',
    required: false,
    description: 'Texto a buscar en el nombre o la descripción del producto (sin distinguir mayúsculas, hasta 100 caracteres).',
    schema: { type: 'string', minLength: 1, maxLength: 100 },
    example: 'alimento',
  },
  ProductoCategoriaQuery: {
    name: 'categoria',
    in: 'query',
    required: false,
    description: 'Filtra por categoría.',
    schema: { type: 'string', enum: Object.values(CATEGORIA_PRODUCTO) },
  },
  BajoStockQuery: {
    name: 'bajoStock',
    in: 'query',
    required: false,
    description: `\`true\`: solo productos con ${UMBRAL_STOCK_BAJO} unidades o menos. Sin el parámetro (o \`false\`), todos.`,
    schema: { type: 'string', enum: ['true', 'false'] },
  },
  PedidoEstadoQuery: {
    name: 'estado',
    in: 'query',
    required: false,
    description: 'Filtra los pedidos por estado.',
    schema: { type: 'string', enum: Object.values(ESTADO_PEDIDO) },
  },
};

// Listados generales de la plataforma: lo mismo que ven los visitantes de una clínica, más la clínica que lo publica.
schemas.ClinicaResumen = {
  type: 'object',
  description: 'Clínica que publicó un consejo o un producto en los listados generales: lo justo para enlazar a su ficha.',
  additionalProperties: false,
  required: ['id', 'nombre', 'slug'],
  properties: {
    id: uuid('Identificador de la clínica.'),
    nombre: { type: 'string', example: 'Veterinaria Patitas Felices' },
    slug: { type: 'string', description: 'Identificador legible: la ficha está en `/c/{slug}`.', example: 'patitas-felices' },
  },
};
schemas.ProductoGeneral = {
  type: 'object',
  description: 'Producto de la tienda general: los mismos campos de `ProductoPublico` más la clínica que lo vende.',
  additionalProperties: false,
  required: [...schemas.ProductoPublico.required, 'clinica'],
  properties: { ...schemas.ProductoPublico.properties, clinica: ref('ClinicaResumen') },
};

module.exports = { schemas, parameters, MAX_PEDIDOS_PENDIENTES_CLIENTE };
