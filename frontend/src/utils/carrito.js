/*
 * Lógica pura del carrito de la tienda (sin React). El carrito vive en el navegador (nunca en el servidor): una lista de
 * líneas { productoId, nombre, precio, imagenUrl, stock, cantidad }. El servidor recalcula precios y total al crear el
 * pedido; el total de aquí es solo una vista previa para el cliente.
 */

/** Máximo de unidades por línea y de líneas por pedido (igual que el backend). */
export const MAX_CANTIDAD_ITEM = 20;
export const MAX_ITEMS_PEDIDO = 20;

/** Precio en céntimos enteros (evita errores de coma flotante al sumar). */
const centimos = (precio) => Math.round(Number(precio) * 100);

/** Cantidad máxima que se puede pedir de una línea: el tope de 20 o el stock, lo que sea menor. */
export const tope = (linea) => Math.max(0, Math.min(MAX_CANTIDAD_ITEM, Number(linea.stock) || 0));

const aEntero = (n) => (Number.isFinite(Number(n)) ? Math.floor(Number(n)) : 0);

/** Línea del carrito a partir de un ProductoPublico. */
export const lineaDe = (producto, cantidad) => ({
  productoId: producto.id,
  nombre: producto.nombre,
  precio: Number(producto.precio),
  imagenUrl: producto.imagenUrl ?? null,
  stock: Number(producto.stock) || 0,
  cantidad,
});

/**
 * Agrega `cantidad` unidades de `producto`. Si ya está en el carrito suma; nunca supera el tope (20 o el stock). Un producto
 * agotado no se agrega. Devuelve el carrito nuevo y `limitado` (true si se recortó la cantidad pedida).
 */
export function agregar(lineas, producto, cantidad = 1) {
  const stock = Number(producto.stock) || 0;
  const pedida = Math.max(1, aEntero(cantidad));
  if (stock <= 0) return { lineas, limitado: true };
  const existente = lineas.find((l) => l.productoId === producto.id);
  if (!existente && lineas.length >= MAX_ITEMS_PEDIDO) return { lineas, limitado: true };

  const base = lineaDe(producto, 0);
  const maximo = tope(base);
  const nueva = Math.min(maximo, (existente?.cantidad ?? 0) + pedida);
  const limitado = (existente?.cantidad ?? 0) + pedida > maximo;
  const actualizada = { ...base, cantidad: nueva };
  return {
    lineas: existente ? lineas.map((l) => (l.productoId === producto.id ? actualizada : l)) : [...lineas, actualizada],
    limitado,
  };
}

/** Fija la cantidad de una línea (entre 1 y su tope). Una cantidad menor que 1 la quita. */
export function cambiarCantidad(lineas, productoId, cantidad) {
  const n = aEntero(cantidad);
  if (n < 1) return quitar(lineas, productoId);
  return lineas.map((l) => (l.productoId === productoId ? { ...l, cantidad: Math.min(n, Math.max(1, tope(l))) } : l));
}

export const quitar = (lineas, productoId) => lineas.filter((l) => l.productoId !== productoId);

/** Total en céntimos enteros. */
export const totalEnCentimos = (lineas) => lineas.reduce((acc, l) => acc + centimos(l.precio) * l.cantidad, 0);

/** Total en soles (número con 2 decimales). */
export const total = (lineas) => totalEnCentimos(lineas) / 100;

/** Número de unidades del carrito. */
export const unidades = (lineas) => lineas.reduce((acc, l) => acc + l.cantidad, 0);

/**
 * Sincroniza el carrito con el catálogo vigente (productos públicos recién cargados): actualiza nombre, precio, imagen y stock,
 * recorta cantidades que ya no caben y quita lo que ya no está o se agotó. `avisos` lista qué cambió para decírselo al cliente.
 * Solo toca las líneas que el catálogo cargado contiene o que figuran en `idsConsultados` (los ids que se sabe que no existen).
 * Con `idsConsultados` ausente solo se tocan las líneas presentes en `catalogo`.
 */
export function sincronizar(lineas, catalogo, idsConsultados) {
  const porId = new Map(catalogo.map((p) => [p.id, p]));
  const consultados = idsConsultados ? new Set(idsConsultados) : null;
  const avisos = [];
  const resultado = [];

  for (const linea of lineas) {
    const vigente = porId.get(linea.productoId);
    if (!vigente) {
      if (consultados?.has(linea.productoId)) avisos.push({ productoId: linea.productoId, nombre: linea.nombre, motivo: 'no-disponible' });
      else resultado.push(linea);
      continue;
    }
    const stock = Number(vigente.stock) || 0;
    if (stock <= 0) {
      avisos.push({ productoId: linea.productoId, nombre: vigente.nombre, motivo: 'agotado' });
      continue;
    }
    const actualizada = lineaDe(vigente, linea.cantidad);
    const maximo = tope(actualizada);
    if (actualizada.cantidad > maximo) {
      actualizada.cantidad = maximo;
      avisos.push({ productoId: linea.productoId, nombre: vigente.nombre, motivo: 'stock', disponible: maximo });
    }
    if (Number(vigente.precio) !== linea.precio) avisos.push({ productoId: linea.productoId, nombre: vigente.nombre, motivo: 'precio' });
    resultado.push(actualizada);
  }
  return { lineas: resultado, avisos };
}

/** Texto legible de un aviso de `sincronizar`. */
export function textoAviso(aviso) {
  switch (aviso.motivo) {
    case 'agotado':
      return `«${aviso.nombre}» se agotó y salió de tu pedido.`;
    case 'no-disponible':
      return `«${aviso.nombre}» ya no está disponible y salió de tu pedido.`;
    case 'stock':
      return `De «${aviso.nombre}» solo quedan ${aviso.disponible}: ajustamos la cantidad.`;
    case 'precio':
      return `El precio de «${aviso.nombre}» cambió: revisa el total.`;
    default:
      return `«${aviso.nombre}» cambió.`;
  }
}

/** Cuerpo de POST /pedidos: solo producto y cantidad (el precio y el total los calcula el servidor). */
export const aPayloadDePedido = (lineas, { nota, metodoPago } = {}) => {
  const payload = { items: lineas.map((l) => ({ productoId: l.productoId, cantidad: l.cantidad })) };
  const texto = typeof nota === 'string' ? nota.trim() : '';
  if (texto) payload.notaCliente = texto;
  if (metodoPago) payload.metodoPago = metodoPago;
  return payload;
};

/** Valida lo que se puede validar antes de enviar. Devuelve un texto de error o null. */
export function validarPedido(lineas, { nota } = {}) {
  if (lineas.length === 0) return 'Agrega al menos un producto a tu pedido.';
  if (lineas.length > MAX_ITEMS_PEDIDO) return `Un pedido admite como máximo ${MAX_ITEMS_PEDIDO} productos distintos.`;
  if (lineas.some((l) => l.cantidad < 1 || l.cantidad > tope(l))) return 'Revisa las cantidades: alguna supera el stock disponible.';
  if (typeof nota === 'string' && nota.trim().length > 500) return 'La nota no puede superar los 500 caracteres.';
  return null;
}
