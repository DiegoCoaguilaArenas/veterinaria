'use strict';

// Constantes de la tienda por clínica y de la adopción (coinciden con los enums de Prisma).

const CATEGORIA_PRODUCTO = Object.freeze({
  ALIMENTO: 'ALIMENTO',
  ACCESORIO: 'ACCESORIO',
  HIGIENE: 'HIGIENE',
  MEDICAMENTO_VENTA_LIBRE: 'MEDICAMENTO_VENTA_LIBRE',
  OTRO: 'OTRO',
});

// Nombre legible de cada categoría (interfaz y respuestas).
const NOMBRE_CATEGORIA = Object.freeze({
  ALIMENTO: 'Alimento',
  ACCESORIO: 'Accesorios',
  HIGIENE: 'Higiene',
  MEDICAMENTO_VENTA_LIBRE: 'Medicamentos de venta libre',
  OTRO: 'Otros',
});

// Pedido. PENDIENTE no descuenta stock; CONFIRMADO sí. Finales: ENTREGADO, CANCELADO, RECHAZADO.
const ESTADO_PEDIDO = Object.freeze({
  PENDIENTE: 'PENDIENTE',
  CONFIRMADO: 'CONFIRMADO',
  LISTO: 'LISTO',
  ENTREGADO: 'ENTREGADO',
  CANCELADO: 'CANCELADO',
  RECHAZADO: 'RECHAZADO',
});

// Estados en los que el pedido YA descontó stock (al cancelarlo hay que devolverlo).
const ESTADOS_PEDIDO_CON_STOCK = Object.freeze([ESTADO_PEDIDO.CONFIRMADO, ESTADO_PEDIDO.LISTO]);

// Método de pago preferido: solo informativo (la tienda no procesa pagos; se paga en la clínica).
const METODO_PAGO = Object.freeze({
  EFECTIVO: 'EFECTIVO',
  YAPE_PLIN: 'YAPE_PLIN',
  TARJETA_EN_TIENDA: 'TARJETA_EN_TIENDA',
});

// Adopción.
const ESTADO_ADOPCION = Object.freeze({
  DISPONIBLE: 'DISPONIBLE',
  EN_PROCESO: 'EN_PROCESO',
  ADOPTADA: 'ADOPTADA',
});

// Estados que se muestran en el listado público y que aceptan solicitudes (ADOPTADA ya no).
const ESTADOS_ADOPCION_ABIERTOS = Object.freeze([ESTADO_ADOPCION.DISPONIBLE, ESTADO_ADOPCION.EN_PROCESO]);

const ESTADO_SOLICITUD_ADOPCION = Object.freeze({
  PENDIENTE: 'PENDIENTE',
  APROBADA: 'APROBADA',
  RECHAZADA: 'RECHAZADA',
  CANCELADA: 'CANCELADA',
});

const SEXO_ADOPCION = Object.freeze({ MACHO: 'MACHO', HEMBRA: 'HEMBRA' });
const TAMANO_ADOPCION = Object.freeze({ PEQUENO: 'PEQUENO', MEDIANO: 'MEDIANO', GRANDE: 'GRANDE' });

// Límites (decididos con el usuario, ver docs/PLAN_TIENDA_ADOPCION.md).
const MAX_FOTOS_ADOPCION = 4; // por mascota en adopción
const MAX_IMAGENES_PRODUCTO = 1; // por producto
const MAX_PEDIDOS_PENDIENTES_CLIENTE = 5;
const MAX_SOLICITUDES_ADOPCION_PENDIENTES_CLIENTE = 5;
const MAX_ITEMS_PEDIDO = 20;
const MAX_CANTIDAD_ITEM = 20;

// Mejora C2 («vencidos»): pasados estos días sin respuesta de la clínica, la bandeja los marca «vencidos» (dato calculado,
// sin tarea programada). El personal los cierra con el motivo automático de abajo (sigue siendo un rechazo normal).
const DIAS_PEDIDO_VENCIDO = 7;
const DIAS_SOLICITUD_ADOPCION_VENCIDA = 30;
const MOTIVO_PEDIDO_VENCIDO = 'Sin respuesta de la clínica';
const MOTIVO_SOLICITUD_VENCIDA = 'Sin respuesta de la clínica';

// Mejora C4: tope de clínicas que devuelve el listado de favoritos (no hay paginación).
const LIMITE_FAVORITOS = 100;

module.exports = {
  CATEGORIA_PRODUCTO,
  NOMBRE_CATEGORIA,
  ESTADO_PEDIDO,
  ESTADOS_PEDIDO_CON_STOCK,
  METODO_PAGO,
  ESTADO_ADOPCION,
  ESTADOS_ADOPCION_ABIERTOS,
  ESTADO_SOLICITUD_ADOPCION,
  SEXO_ADOPCION,
  TAMANO_ADOPCION,
  MAX_FOTOS_ADOPCION,
  MAX_IMAGENES_PRODUCTO,
  MAX_PEDIDOS_PENDIENTES_CLIENTE,
  MAX_SOLICITUDES_ADOPCION_PENDIENTES_CLIENTE,
  MAX_ITEMS_PEDIDO,
  MAX_CANTIDAD_ITEM,
  DIAS_PEDIDO_VENCIDO,
  DIAS_SOLICITUD_ADOPCION_VENCIDA,
  MOTIVO_PEDIDO_VENCIDO,
  MOTIVO_SOLICITUD_VENCIDA,
  LIMITE_FAVORITOS,
};
