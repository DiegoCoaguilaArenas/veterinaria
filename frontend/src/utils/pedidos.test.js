import { describe, expect, it } from 'vitest';
import {
  CATEGORIAS,
  DIAS_PEDIDO_VENCIDO,
  MOTIVO_CIERRE_PEDIDO,
  METODOS_PAGO,
  ORDEN_ESTADOS,
  accionesDePedido,
  describirErrorPedido,
  etiquetaCategoria,
  etiquetaMetodoPago,
  infoEstado,
  requiereRecarga,
  urlDeImagen,
} from './pedidos';

const claves = (estado, rol) => accionesDePedido(estado, rol).map((a) => a.clave);

describe('accionesDePedido', () => {
  it('el administrador: PENDIENTE confirma o rechaza; CONFIRMADO marca listo o cancela; LISTO entrega o cancela', () => {
    expect(claves('PENDIENTE', 'ADMIN_CLINICA')).toEqual(['confirmar', 'rechazar']);
    expect(claves('CONFIRMADO', 'ADMIN_CLINICA')).toEqual(['listo', 'cancelar']);
    expect(claves('LISTO', 'ADMIN_CLINICA')).toEqual(['entregar', 'cancelar']);
  });

  it('los estados finales no tienen acciones', () => {
    for (const estado of ['ENTREGADO', 'CANCELADO', 'RECHAZADO']) {
      expect(claves(estado, 'ADMIN_CLINICA')).toEqual([]);
      expect(claves(estado, 'CLIENTE')).toEqual([]);
    }
  });

  it('rechazar y cancelar (clínica) piden motivo; confirmar, listo y entregar no', () => {
    const porClave = Object.fromEntries(
      ['PENDIENTE', 'CONFIRMADO', 'LISTO'].flatMap((e) => accionesDePedido(e, 'ADMIN_CLINICA').map((a) => [a.clave, a])),
    );
    expect(porClave.rechazar).toMatchObject({ pideMotivo: true, peligro: true, estadoNuevo: 'RECHAZADO' });
    expect(porClave.cancelar).toMatchObject({ pideMotivo: true, peligro: true, estadoNuevo: 'CANCELADO' });
    for (const k of ['confirmar', 'listo', 'entregar']) expect(porClave[k].pideMotivo).toBe(false);
  });

  it('el cliente solo cancela su pedido PENDIENTE (sin motivo)', () => {
    expect(accionesDePedido('PENDIENTE', 'CLIENTE')).toEqual([
      { clave: 'cancelar', etiqueta: 'Cancelar pedido', estadoNuevo: 'CANCELADO', pideMotivo: false, peligro: true },
    ]);
    expect(claves('CONFIRMADO', 'CLIENTE')).toEqual([]);
    expect(claves('LISTO', 'CLIENTE')).toEqual([]);
  });

  it('el veterinario y los demás roles no tienen acciones (solo lectura)', () => {
    for (const rol of ['VETERINARIO', 'SUPER_ADMIN', undefined]) {
      for (const estado of ORDEN_ESTADOS) expect(claves(estado, rol)).toEqual([]);
    }
  });
});

describe('infoEstado y etiquetas', () => {
  it('cada estado tiene etiqueta, tono y descripción', () => {
    for (const estado of ORDEN_ESTADOS) {
      const info = infoEstado(estado);
      expect(info.etiqueta).toBeTruthy();
      expect(info.tono).toBeTruthy();
      expect(info.descripcion).toBeTruthy();
    }
  });

  it('un estado desconocido se muestra tal cual en tono neutro', () => {
    expect(infoEstado('RARO')).toEqual({ etiqueta: 'RARO', tono: 'neutro', descripcion: '' });
    expect(infoEstado(undefined).etiqueta).toBe('');
  });

  it('método de pago y categoría: etiqueta legible o vacío', () => {
    expect(etiquetaMetodoPago('YAPE_PLIN')).toBe('Yape o Plin');
    expect(etiquetaMetodoPago('OTRO_METODO')).toBe('');
    expect(METODOS_PAGO.map((m) => m.valor)).toEqual(['EFECTIVO', 'YAPE_PLIN', 'TARJETA_EN_TIENDA']);
    expect(etiquetaCategoria('ALIMENTO')).toBe('Alimento');
    expect(etiquetaCategoria('NOPE')).toBe('');
    expect(CATEGORIAS.map((c) => c.valor)).toEqual(['ALIMENTO', 'ACCESORIO', 'HIGIENE', 'MEDICAMENTO_VENTA_LIBRE', 'OTRO']);
  });
});

describe('describirErrorPedido y requiereRecarga', () => {
  it('STOCK_INSUFICIENTE lista los productos con lo pedido y lo disponible', () => {
    const texto = describirErrorPedido({
      codigo: 'STOCK_INSUFICIENTE',
      detalles: [{ nombre: 'Collar', solicitado: 3, disponible: 1 }, { solicitado: 2, disponible: 0 }],
    });
    expect(texto).toContain('«Collar» (pides 3, hay 1)');
    expect(texto).toContain('«Producto» (pides 2, hay 0)');
  });

  it('STOCK_INSUFICIENTE sin detalles da un mensaje general', () => {
    expect(describirErrorPedido({ codigo: 'STOCK_INSUFICIENTE' })).toMatch(/No hay stock suficiente/);
  });

  it.each([
    ['PRODUCTO_NO_DISPONIBLE', /ya no están disponibles/],
    ['PEDIDO_MULTICLINICA', /una clínica/],
    ['LIMITE_PEDIDOS_PENDIENTES', /5 pedidos pendientes/],
    ['CONFLICTO_ESTADO', /cambió/],
    ['TRANSICION_INVALIDA', /ya no es posible/],
    ['PEDIDO_NO_ENCONTRADO', /ya no existe/],
  ])('%s tiene su mensaje', (codigo, patron) => {
    expect(describirErrorPedido({ codigo })).toMatch(patron);
  });

  it('un código desconocido usa el mensaje del servidor, y sin nada un texto genérico', () => {
    expect(describirErrorPedido({ codigo: 'X', mensaje: 'Falló algo' })).toBe('Falló algo');
    expect(describirErrorPedido({ codigo: 'X' })).toBe('Ocurrió un error inesperado.');
    expect(describirErrorPedido(null)).toBe('Ocurrió un error inesperado.');
  });

  it('requiereRecarga solo para errores de estado desactualizado', () => {
    for (const codigo of ['CONFLICTO_ESTADO', 'TRANSICION_INVALIDA', 'PEDIDO_NO_ENCONTRADO', 'STOCK_INSUFICIENTE']) {
      expect(requiereRecarga({ codigo })).toBe(true);
    }
    expect(requiereRecarga({ codigo: 'VALIDATION_ERROR' })).toBe(false);
    expect(requiereRecarga(null)).toBe(false);
  });
});

describe('urlDeImagen', () => {
  const BASE = 'https://api.vetsaas.test/api';

  it('antepone la base de la API a una ruta interna', () => {
    expect(urlDeImagen('/public/clinicas/c1/productos/p1/imagen?v=3', BASE)).toBe(
      'https://api.vetsaas.test/api/public/clinicas/c1/productos/p1/imagen?v=3',
    );
  });

  it('ignora barras finales de la base', () => {
    expect(urlDeImagen('/x', `${BASE}///`)).toBe('https://api.vetsaas.test/api/x');
  });

  it.each([null, undefined, '', 'foto.png', '//otro.dominio/x.png', 'javascript:alert(1)', 'https://malo.test/x.png', 42])(
    'rechaza %j (solo se admiten rutas internas con una sola «/»)',
    (ruta) => {
      expect(urlDeImagen(ruta, BASE)).toBeNull();
    },
  );
});

describe('pedidos vencidos (mejora C2)', () => {
  it('un PENDIENTE vencido añade «Cerrar sin respuesta»: un rechazo con motivo automático (no pide escribirlo)', () => {
    expect(claves('PENDIENTE', 'ADMIN_CLINICA')).toEqual(['confirmar', 'rechazar']);
    const acciones = accionesDePedido('PENDIENTE', 'ADMIN_CLINICA', { vencido: true });
    expect(acciones.map((a) => a.clave)).toEqual(['confirmar', 'rechazar', 'cerrar']);
    expect(acciones[2]).toEqual({ clave: 'cerrar', etiqueta: 'Cerrar sin respuesta', estadoNuevo: 'RECHAZADO', pideMotivo: false, peligro: true });
  });

  it('solo cambia el PENDIENTE del administrador: los demás estados y roles no ganan acciones', () => {
    expect(accionesDePedido('CONFIRMADO', 'ADMIN_CLINICA', { vencido: true }).map((a) => a.clave)).toEqual(['listo', 'cancelar']);
    expect(accionesDePedido('PENDIENTE', 'CLIENTE', { vencido: true }).map((a) => a.clave)).toEqual(['cancelar']);
    expect(accionesDePedido('PENDIENTE', 'VETERINARIO', { vencido: true })).toEqual([]);
  });

  it('el plazo y el motivo coinciden con los del servidor (7 días; motivo válido de 5 a 500)', () => {
    expect(DIAS_PEDIDO_VENCIDO).toBe(7);
    expect(MOTIVO_CIERRE_PEDIDO.length).toBeGreaterThanOrEqual(5);
    expect(MOTIVO_CIERRE_PEDIDO.length).toBeLessThanOrEqual(500);
  });
});
