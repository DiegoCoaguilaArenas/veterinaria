'use strict';

// Reglas puras de la tienda (sin Prisma ni Express): dinero en céntimos, máquina de estados de pedidos, validación de lo
// pedido, serialización, paginación y esquemas Zod.

const crypto = require('crypto');
const rules = require('../../src/modules/pedidos/pedido.rules');
const productoRules = require('../../src/modules/productos/producto.rules');
const { paginar, metaPaginacion, camposPaginacion, LIMITE_POR_DEFECTO, LIMITE_MAXIMO, PAGINA_MAXIMA } = require('../../src/utils/paginacion');
const { crearProductoSchema, reemplazarProductoSchema, actualizarProductoSchema, listarProductosQuerySchema } = require('../../src/modules/productos/producto.schema');
const { crearPedidoSchema, cambiarEstadoPedidoSchema, listarPedidosQuerySchema } = require('../../src/modules/pedidos/pedido.schema');
const { ESTADO_PEDIDO } = require('../../src/constants/tienda');
const { ROLES } = require('../../src/constants/roles');

const uuid = () => crypto.randomUUID();
const admin = { rol: ROLES.ADMIN_CLINICA };
const cliente = { rol: ROLES.CLIENTE };
const vet = { rol: ROLES.VETERINARIO };
const issues = (esquema, valor) => {
  const r = esquema.safeParse(valor);
  return r.success ? null : r.error.issues.map((i) => i.path.join('.'));
};

describe('dinero en céntimos enteros', () => {
  it.each([
    [10.1, 1010],
    [0.07, 7],
    [19.99, 1999],
    ['12.50', 1250],
    [0, 0],
  ])('aCentimos(%p) = %p (sin errores de coma flotante)', (precio, centimos) => {
    expect(rules.aCentimos(precio)).toBe(centimos);
  });

  it('el total suma céntimos y no decimales: 3 × 0.1 + 3 × 0.2 = 0.90 exacto', () => {
    const total = rules.totalEnCentimos([{ precioUnitario: 0.1, cantidad: 3 }, { precioUnitario: 0.2, cantidad: 3 }]);
    expect(total).toBe(90);
    expect(rules.centimosANumero(total)).toBe(0.9);
    expect(0.1 * 3 + 0.2 * 3).not.toBe(0.9); // lo que pasaría sumando decimales flotantes
  });

  it('acepta el Decimal de Prisma (objeto con valueOf/toString) como precio', () => {
    const decimal = { valueOf: () => '38', toString: () => '38' };
    expect(rules.totalEnCentimos([{ precioUnitario: decimal, cantidad: 2 }])).toBe(7600);
  });

  it('sin líneas el total es 0', () => {
    expect(rules.totalEnCentimos([])).toBe(0);
  });

  it('codigoDePedido: los 8 primeros caracteres del id en mayúsculas', () => {
    expect(rules.codigoDePedido('e84b1d37-5a20-4c9f-8d6e-3b7a9c2f1e50')).toBe('E84B1D37');
  });
});

describe('máquina de estados de pedidos', () => {
  const pedido = (estado) => ({ estado });

  it('TRANSICIONES es inmutable y los estados finales no tienen salidas', () => {
    expect(Object.isFrozen(rules.TRANSICIONES)).toBe(true);
    for (const final of ['ENTREGADO', 'CANCELADO', 'RECHAZADO']) expect(rules.TRANSICIONES[final]).toEqual({});
    expect(Object.keys(rules.TRANSICIONES).sort()).toEqual(Object.values(ESTADO_PEDIDO).sort());
  });

  it.each([
    ['PENDIENTE', 'CONFIRMADO', ['ADMIN_CLINICA']],
    ['PENDIENTE', 'RECHAZADO', ['ADMIN_CLINICA']],
    ['PENDIENTE', 'CANCELADO', ['CLIENTE']],
    ['CONFIRMADO', 'LISTO', ['ADMIN_CLINICA']],
    ['CONFIRMADO', 'CANCELADO', ['ADMIN_CLINICA']],
    ['LISTO', 'ENTREGADO', ['ADMIN_CLINICA']],
    ['LISTO', 'CANCELADO', ['ADMIN_CLINICA']],
  ])('%s -> %s lo hacen %j', (desde, hacia, roles) => {
    expect(rules.rolesDeTransicion(desde, hacia)).toEqual(roles);
  });

  it.each([
    ['PENDIENTE', 'LISTO'],
    ['CONFIRMADO', 'RECHAZADO'],
    ['ENTREGADO', 'CANCELADO'],
    ['CANCELADO', 'PENDIENTE'],
    ['PENDIENTE', 'PENDIENTE'],
    ['INVENTADO', 'LISTO'],
  ])('%s -> %s no existe (null)', (desde, hacia) => {
    expect(rules.rolesDeTransicion(desde, hacia)).toBeNull();
  });

  it('descuentaStock solo al confirmar; devuelveStock solo al cancelar un pedido CONFIRMADO o LISTO', () => {
    expect(rules.descuentaStock('PENDIENTE', 'CONFIRMADO')).toBe(true);
    expect(rules.descuentaStock('PENDIENTE', 'RECHAZADO')).toBe(false);
    expect(rules.descuentaStock('CONFIRMADO', 'LISTO')).toBe(false);
    expect(rules.devuelveStock('CONFIRMADO', 'CANCELADO')).toBe(true);
    expect(rules.devuelveStock('LISTO', 'CANCELADO')).toBe(true);
    expect(rules.devuelveStock('PENDIENTE', 'CANCELADO')).toBe(false);
    expect(rules.devuelveStock('LISTO', 'ENTREGADO')).toBe(false);
  });

  describe('puedeTransicionar: orden transición (422) -> rol (403) -> motivo (400)', () => {
    it('permite lo permitido', () => {
      expect(rules.puedeTransicionar({ pedido: pedido('PENDIENTE'), nuevoEstado: 'CONFIRMADO', user: admin })).toEqual({ permitido: true });
      expect(rules.puedeTransicionar({ pedido: pedido('PENDIENTE'), nuevoEstado: 'CANCELADO', user: cliente })).toEqual({ permitido: true });
      expect(rules.puedeTransicionar({ pedido: pedido('PENDIENTE'), nuevoEstado: 'RECHAZADO', user: admin, motivoRechazo: 'sin stock real' })).toEqual({ permitido: true });
      expect(
        rules.puedeTransicionar({ pedido: pedido('LISTO'), nuevoEstado: 'CANCELADO', user: admin, motivoCancelacion: 'no vino' })
      ).toEqual({ permitido: true });
    });

    it('transición inexistente -> 422, incluso si el rol tampoco sirve', () => {
      const d = rules.puedeTransicionar({ pedido: pedido('ENTREGADO'), nuevoEstado: 'LISTO', user: cliente });
      expect(d).toMatchObject({ permitido: false, status: 422, code: 'TRANSICION_INVALIDA' });
      expect(d.mensaje).toContain('ENTREGADO a LISTO');
    });

    it.each([
      ['el CLIENTE confirma', cliente, 'PENDIENTE', 'CONFIRMADO'],
      ['el CLIENTE cancela un confirmado', cliente, 'CONFIRMADO', 'CANCELADO'],
      ['el ADMIN cancela un PENDIENTE (lo rechaza)', admin, 'PENDIENTE', 'CANCELADO'],
      ['el VETERINARIO confirma', vet, 'PENDIENTE', 'CONFIRMADO'],
    ])('%s -> 403 ROL_NO_PERMITIDO', (_n, user, desde, hacia) => {
      expect(rules.puedeTransicionar({ pedido: pedido(desde), nuevoEstado: hacia, user, motivoRechazo: 'motivo', motivoCancelacion: 'motivo' })).toMatchObject({
        permitido: false,
        status: 403,
        code: 'ROL_NO_PERMITIDO',
      });
    });

    it('rechazar sin motivo -> 400 con el campo motivoRechazo', () => {
      expect(rules.puedeTransicionar({ pedido: pedido('PENDIENTE'), nuevoEstado: 'RECHAZADO', user: admin })).toMatchObject({
        permitido: false,
        status: 400,
        code: 'VALIDATION_ERROR',
        detalles: [{ campo: 'motivoRechazo', mensaje: expect.any(String) }],
      });
    });

    it.each(['CONFIRMADO', 'LISTO'])('cancelar un %s sin motivo -> 400 con el campo motivoCancelacion', (estado) => {
      expect(rules.puedeTransicionar({ pedido: pedido(estado), nuevoEstado: 'CANCELADO', user: admin })).toMatchObject({
        permitido: false,
        status: 400,
        detalles: [{ campo: 'motivoCancelacion', mensaje: expect.any(String) }],
      });
    });

    it('el cliente cancela un PENDIENTE sin motivo (no hace falta)', () => {
      expect(rules.puedeTransicionar({ pedido: pedido('PENDIENTE'), nuevoEstado: 'CANCELADO', user: cliente }).permitido).toBe(true);
    });
  });
});

describe('validarItemsPedidos', () => {
  const clinicaA = { id: uuid(), estado: 'ACTIVA' };
  const prod = (over = {}) => ({ id: uuid(), clinicaId: clinicaA.id, nombre: 'P', precio: 5, stock: 10, activo: true, clinica: clinicaA, ...over });

  it('devuelve la clínica y las líneas en el orden pedido', () => {
    const a = prod();
    const b = prod();
    const r = rules.validarItemsPedidos([{ productoId: b.id, cantidad: 2 }, { productoId: a.id, cantidad: 1 }], [a, b]);
    expect(r.permitido).toBe(true);
    expect(r.clinicaId).toBe(clinicaA.id);
    expect(r.lineas.map((l) => [l.producto.id, l.cantidad])).toEqual([[b.id, 2], [a.id, 1]]);
  });

  it('un producto ausente, inactivo o de una clínica suspendida -> 422 PRODUCTO_NO_DISPONIBLE listando cada uno', () => {
    const ok = prod();
    const inactivo = prod({ activo: false });
    const suspendido = prod({ clinica: { id: uuid(), estado: 'SUSPENDIDA' } });
    const ausente = uuid();
    const r = rules.validarItemsPedidos(
      [ok, inactivo, suspendido].map((p) => ({ productoId: p.id, cantidad: 1 })).concat([{ productoId: ausente, cantidad: 1 }]),
      [ok, inactivo, suspendido]
    );
    expect(r).toMatchObject({ permitido: false, status: 422, code: 'PRODUCTO_NO_DISPONIBLE' });
    expect(r.detalles.map((d) => d.productoId)).toEqual([inactivo.id, suspendido.id, ausente]);
  });

  it('productos de dos clínicas -> 422 PEDIDO_MULTICLINICA', () => {
    const a = prod();
    const otraClinica = { id: uuid(), estado: 'ACTIVA' };
    const b = prod({ clinicaId: otraClinica.id, clinica: otraClinica });
    expect(rules.validarItemsPedidos([{ productoId: a.id, cantidad: 1 }, { productoId: b.id, cantidad: 1 }], [a, b])).toMatchObject({
      permitido: false,
      status: 422,
      code: 'PEDIDO_MULTICLINICA',
    });
  });

  it('cantidad mayor que el stock -> 409 STOCK_INSUFICIENTE con lo pedido y lo disponible; igual al stock pasa', () => {
    const justo = prod({ stock: 3, nombre: 'Justo' });
    const corto = prod({ stock: 2, nombre: 'Corto' });
    const r = rules.validarItemsPedidos([{ productoId: justo.id, cantidad: 3 }, { productoId: corto.id, cantidad: 3 }], [justo, corto]);
    expect(r).toMatchObject({ permitido: false, status: 409, code: 'STOCK_INSUFICIENTE' });
    expect(r.detalles).toEqual([{ productoId: corto.id, nombre: 'Corto', solicitado: 3, disponible: 2 }]);
    expect(rules.validarItemsPedidos([{ productoId: justo.id, cantidad: 3 }], [justo]).permitido).toBe(true);
  });

  it('un producto no disponible tiene prioridad sobre las demás reglas', () => {
    const agotado = prod({ stock: 0 });
    const inactivo = prod({ activo: false });
    const r = rules.validarItemsPedidos([{ productoId: agotado.id, cantidad: 5 }, { productoId: inactivo.id, cantidad: 1 }], [agotado, inactivo]);
    expect(r.code).toBe('PRODUCTO_NO_DISPONIBLE');
  });
});

describe('serialización', () => {
  const ahora = new Date('2030-01-01T10:00:00Z');
  const fila = (over = {}) => ({
    id: 'e84b1d37-5a20-4c9f-8d6e-3b7a9c2f1e50',
    estado: 'PENDIENTE',
    total: '36.3',
    metodoPago: null,
    notaCliente: null,
    motivoRechazo: null,
    motivoCancelacion: null,
    leidoEn: null,
    respondidoEn: null,
    createdAt: ahora,
    updatedAt: ahora,
    clinica: { id: uuid(), nombre: 'C', slug: 'c', estado: 'ACTIVA', latitud: 1 },
    cliente: { id: uuid(), nombre: 'María', email: 'm@vet.test', telefono: '999', password: 'hash' },
    ...over,
  });
  const itemFila = { id: uuid(), productoId: uuid(), cantidad: 3, precioUnitario: '10.10', nombreProducto: 'Alimento' };

  it('serializarItem: números, subtotal en céntimos exactos y el nombre copiado', () => {
    expect(rules.serializarItem(itemFila)).toEqual({
      id: itemFila.id,
      productoId: itemFila.productoId,
      nombre: 'Alimento',
      cantidad: 3,
      precioUnitario: 10.1,
      subtotal: 30.3,
    });
  });

  it('vista del cliente: sin leido ni cliente, y de la clínica solo id, nombre y slug', () => {
    const s = rules.serializarPedido(fila(), [itemFila]);
    expect(s).toMatchObject({ codigo: 'E84B1D37', total: 36.3 });
    expect(s).not.toHaveProperty('leido');
    expect(s).not.toHaveProperty('cliente');
    expect(Object.keys(s.clinica).sort()).toEqual(['id', 'nombre', 'slug']);
  });

  it('vista del personal: leido y contacto del cliente, sin la contraseña ni otros campos', () => {
    const s = rules.serializarPedido(fila({ leidoEn: ahora }), [itemFila], { paraPersonal: true });
    expect(s.leido).toBe(true);
    expect(Object.keys(s.cliente).sort()).toEqual(['email', 'id', 'nombre', 'telefono']);
    expect(JSON.stringify(s)).not.toContain('hash');
    expect(rules.serializarPedido(fila(), [], { paraPersonal: true }).leido).toBe(false);
  });

  it('sin clínica ni cliente incluidos: las claves quedan undefined (no revienta)', () => {
    const s = rules.serializarPedido(fila({ clinica: undefined, cliente: undefined }), [], { paraPersonal: true });
    expect(s.clinica).toBeUndefined();
    expect(s.cliente).toBeUndefined();
    expect(s.items).toEqual([]);
  });
});

describe('serialización de productos', () => {
  const base = { id: uuid(), clinicaId: uuid(), nombre: 'N', descripcion: null, precio: '12.50', stock: 5, categoria: 'HIGIENE', imagenClave: null, activo: true, createdAt: new Date(), updatedAt: new Date() };

  it('imagenProductoUrl: null sin clave; con clave, ruta pública con ?v= de 8 caracteres', () => {
    expect(productoRules.imagenProductoUrl('c', 'p', null)).toBeNull();
    const clave = `productos/${'abcdef12'}-0000-4000-8000-000000000000.png`;
    expect(productoRules.imagenProductoUrl('c', 'p', clave)).toBe('/public/clinicas/c/productos/p/imagen?v=abcdef12');
  });

  it('stockBajo en el umbral exacto (5) y por debajo; no por encima', () => {
    expect(productoRules.UMBRAL_STOCK_BAJO).toBe(5);
    expect(productoRules.serializarProducto({ ...base, stock: 5 }).stockBajo).toBe(true);
    expect(productoRules.serializarProducto({ ...base, stock: 0 }).stockBajo).toBe(true);
    expect(productoRules.serializarProducto({ ...base, stock: 6 }).stockBajo).toBe(false);
  });

  it('vista del personal: precio numérico, categoría con nombre, sin imagenClave; la pública, sin clinicaId ni activo', () => {
    const personal = productoRules.serializarProducto({ ...base, imagenClave: `productos/${uuid()}.png` });
    expect(personal).toMatchObject({ precio: 12.5, categoriaNombre: 'Higiene' });
    expect(personal).not.toHaveProperty('imagenClave');
    const publico = productoRules.serializarProductoPublico(base);
    expect(Object.keys(publico).sort()).toEqual(['categoria', 'categoriaNombre', 'descripcion', 'id', 'imagenUrl', 'nombre', 'precio', 'stock']);
  });
});

describe('paginación', () => {
  it('constantes y paginar', () => {
    expect([LIMITE_POR_DEFECTO, LIMITE_MAXIMO, PAGINA_MAXIMA]).toEqual([12, 50, 10000]);
    expect(paginar({ pagina: 3, limite: 10 })).toEqual({ skip: 20, take: 10 });
    expect(paginar()).toEqual({ skip: 0, take: 12 });
    expect(paginar({ pagina: 1, limite: 5 })).toEqual({ skip: 0, take: 5 });
  });

  it('metaPaginacion: páginas redondeadas hacia arriba y mínimo 1', () => {
    expect(metaPaginacion(0, { pagina: 1, limite: 12 })).toEqual({ total: 0, pagina: 1, limite: 12, paginas: 1 });
    expect(metaPaginacion(24, { pagina: 2, limite: 12 }).paginas).toBe(2);
    expect(metaPaginacion(25, { pagina: 1, limite: 12 }).paginas).toBe(3);
    expect(metaPaginacion(7)).toEqual({ total: 7, pagina: 1, limite: 12, paginas: 1 });
  });

  it('camposPaginacion: coerción de texto, valores por defecto y rangos', () => {
    const { z } = require('zod');
    const esquema = z.object(camposPaginacion());
    expect(esquema.parse({})).toEqual({ pagina: 1, limite: 12 });
    expect(esquema.parse({ pagina: '3', limite: '20' })).toEqual({ pagina: 3, limite: 20 });
    for (const malo of [{ pagina: '0' }, { pagina: '-1' }, { pagina: 'x' }, { pagina: '1.5' }, { limite: '0' }, { limite: '51' }, { pagina: '10001' }, { limite: '' }]) {
      expect(esquema.safeParse(malo).success).toBe(false);
    }
  });
});

describe('esquemas Zod de productos y pedidos', () => {
  it('crearProducto: defaults (stock 0, OTRO, activo) y strict', () => {
    expect(crearProductoSchema.parse({ nombre: '  Collar  ', precio: 10 })).toEqual({ nombre: 'Collar', precio: 10, stock: 0, categoria: 'OTRO', activo: true });
    expect(issues(crearProductoSchema, { nombre: 'Collar', precio: 10, clinicaId: uuid() })).toEqual(['']);
    expect(issues(crearProductoSchema, { nombre: 'Collar', precio: 10.005 })).toEqual(['precio']);
    expect(issues(crearProductoSchema, { nombre: 'Collar', precio: 100000000 })).toEqual(['precio']);
    expect(issues(crearProductoSchema, { nombre: 'Collar', precio: 1, stock: 1000001 })).toEqual(['stock']);
  });

  it('reemplazarProducto: exige el producto completo (solo la descripción es opcional) y no admite campos extra', () => {
    const completo = { nombre: 'Collar', precio: 10, stock: 0, categoria: 'ACCESORIO', activo: false };
    expect(reemplazarProductoSchema.parse(completo)).toEqual(completo);
    expect(reemplazarProductoSchema.parse({ ...completo, descripcion: null })).toEqual({ ...completo, descripcion: null });
    for (const campo of Object.keys(completo)) {
      const { [campo]: _omitido, ...resto } = completo;
      expect(issues(reemplazarProductoSchema, resto)).toEqual([campo]);
    }
    expect(reemplazarProductoSchema.safeParse({ ...completo, clinicaId: 'x' }).success).toBe(false);
  });

  it('actualizarProducto: parcial, al menos un campo, descripcion null permitida', () => {
    expect(actualizarProductoSchema.parse({ stock: 0 })).toEqual({ stock: 0 });
    expect(actualizarProductoSchema.parse({ descripcion: null })).toEqual({ descripcion: null });
    expect(actualizarProductoSchema.safeParse({}).success).toBe(false);
    expect(actualizarProductoSchema.safeParse({ nombre: undefined }).success).toBe(false);
    expect(issues(actualizarProductoSchema, { precio: null })).toEqual(['precio']);
  });

  it('listarProductosQuery: booleanos de texto, strict y paginación', () => {
    expect(listarProductosQuerySchema.parse({ activo: 'false', bajoStock: 'true', q: ' perro ' })).toEqual({ activo: false, bajoStock: true, q: 'perro', pagina: 1, limite: 12 });
    expect(listarProductosQuerySchema.safeParse({ activo: '1' }).success).toBe(false);
    expect(listarProductosQuerySchema.safeParse({ otro: 'x' }).success).toBe(false);
  });

  it('crearPedido: líneas sin repetir, cantidades 1-20, sin precio/total/clinicaId', () => {
    const p1 = uuid();
    const p2 = uuid();
    expect(crearPedidoSchema.parse({ items: [{ productoId: p1, cantidad: 1 }, { productoId: p2, cantidad: 20 }], notaCliente: ' hola ' }).notaCliente).toBe('hola');
    expect(issues(crearPedidoSchema, { items: [{ productoId: p1, cantidad: 1 }, { productoId: p1, cantidad: 2 }] })).toEqual(['items']);
    expect(issues(crearPedidoSchema, { items: [] })).toEqual(['items']);
    expect(issues(crearPedidoSchema, { items: [{ productoId: p1, cantidad: 0 }] })).toEqual(['items.0.cantidad']);
    expect(issues(crearPedidoSchema, { items: [{ productoId: p1, cantidad: 21 }] })).toEqual(['items.0.cantidad']);
    expect(issues(crearPedidoSchema, { items: [{ productoId: p1, cantidad: 1, precio: 1 }] })).toEqual(['items.0']);
    expect(issues(crearPedidoSchema, { items: [{ productoId: p1, cantidad: 1 }], total: 1 })).toEqual(['']);
    expect(issues(crearPedidoSchema, { items: [{ productoId: p1, cantidad: 1 }], metodoPago: 'BITCOIN' })).toEqual(['metodoPago']);
    expect(crearPedidoSchema.safeParse({ items: [{ productoId: p1, cantidad: 1 }], metodoPago: null, notaCliente: null }).success).toBe(true);
  });

  it('cambiarEstadoPedido: RECHAZADO exige motivo de 5 a 500; los demás estados no', () => {
    expect(cambiarEstadoPedidoSchema.safeParse({ estado: 'CONFIRMADO' }).success).toBe(true);
    expect(cambiarEstadoPedidoSchema.safeParse({ estado: 'RECHAZADO' }).success).toBe(false);
    expect(issues(cambiarEstadoPedidoSchema, { estado: 'RECHAZADO' })).toEqual(['motivoRechazo']);
    expect(issues(cambiarEstadoPedidoSchema, { estado: 'RECHAZADO', motivoRechazo: 'no' })).toEqual(['motivoRechazo']);
    expect(cambiarEstadoPedidoSchema.safeParse({ estado: 'RECHAZADO', motivoRechazo: 'a'.repeat(500) }).success).toBe(true);
    expect(issues(cambiarEstadoPedidoSchema, { estado: 'CANCELADO', motivoCancelacion: 'a'.repeat(501) })).toEqual(['motivoCancelacion']);
    expect(cambiarEstadoPedidoSchema.safeParse({ estado: 'VOLANDO' }).success).toBe(false);
  });

  it('listarPedidosQuery: estado opcional y paginación', () => {
    expect(listarPedidosQuerySchema.parse({})).toEqual({ pagina: 1, limite: 12 });
    expect(listarPedidosQuerySchema.parse({ estado: 'LISTO', pagina: '2' })).toEqual({ estado: 'LISTO', pagina: 2, limite: 12 });
    expect(listarPedidosQuerySchema.safeParse({ estado: 'X' }).success).toBe(false);
  });
});
