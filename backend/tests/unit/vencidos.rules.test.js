'use strict';

// Mejoras C2 (vencidos) y C3 (mascota del adoptante): lógica pura, sin BD ni HTTP.

const { MS_POR_DIA, limiteVencimiento, superaDias } = require('../../src/utils/vencimiento');
const pedidoRules = require('../../src/modules/pedidos/pedido.rules');
const solicitudRules = require('../../src/modules/solicitudesAdopcion/solicitudAdopcion.rules');
const {
  DIAS_PEDIDO_VENCIDO,
  DIAS_SOLICITUD_ADOPCION_VENCIDA,
  MOTIVO_PEDIDO_VENCIDO,
  MOTIVO_SOLICITUD_VENCIDA,
} = require('../../src/constants/tienda');

const AHORA = new Date('2030-01-14T12:00:00.000Z');
const haceDias = (n, extraMs = 0) => new Date(AHORA.getTime() - n * MS_POR_DIA - extraMs);

describe('utils/vencimiento', () => {
  it('limiteVencimiento resta los días al reloj (por defecto, el actual)', () => {
    expect(limiteVencimiento(7, AHORA).toISOString()).toBe('2030-01-07T12:00:00.000Z');
    expect(Math.abs(limiteVencimiento(0).getTime() - Date.now())).toBeLessThan(1000);
  });

  it('superaDias: justo en el límite NO vence; un milisegundo después, sí; acepta Date o ISO', () => {
    expect(superaDias(haceDias(7), 7, AHORA)).toBe(false);
    expect(superaDias(haceDias(7, 1), 7, AHORA)).toBe(true);
    expect(superaDias(haceDias(7, 1).toISOString(), 7, AHORA)).toBe(true);
    expect(superaDias(haceDias(1), 7, AHORA)).toBe(false);
    expect(superaDias(new Date(Date.now() - 40 * MS_POR_DIA), 30)).toBe(true);
  });
});

describe('constantes de vencimiento', () => {
  it('7 días para pedidos, 30 para solicitudes de adopción y motivos automáticos válidos (5–500)', () => {
    expect(DIAS_PEDIDO_VENCIDO).toBe(7);
    expect(DIAS_SOLICITUD_ADOPCION_VENCIDA).toBe(30);
    for (const motivo of [MOTIVO_PEDIDO_VENCIDO, MOTIVO_SOLICITUD_VENCIDA]) {
      expect(motivo.length).toBeGreaterThanOrEqual(pedidoRules.MOTIVO_MIN);
      expect(motivo.length).toBeLessThanOrEqual(pedidoRules.MOTIVO_MAX);
      expect(motivo.length).toBeGreaterThanOrEqual(solicitudRules.MOTIVO_MIN);
    }
  });
});

describe('pedido.rules.estaVencido', () => {
  it('solo un PENDIENTE con más de 7 días', () => {
    expect(pedidoRules.estaVencido({ estado: 'PENDIENTE', createdAt: haceDias(8) }, AHORA)).toBe(true);
    expect(pedidoRules.estaVencido({ estado: 'PENDIENTE', createdAt: haceDias(7) }, AHORA)).toBe(false);
    expect(pedidoRules.estaVencido({ estado: 'PENDIENTE', createdAt: haceDias(1) }, AHORA)).toBe(false);
    for (const estado of ['CONFIRMADO', 'LISTO', 'ENTREGADO', 'CANCELADO', 'RECHAZADO']) {
      expect(pedidoRules.estaVencido({ estado, createdAt: haceDias(60) }, AHORA)).toBe(false);
    }
  });

  it('usa el reloj actual si no se le pasa ahora', () => {
    expect(pedidoRules.estaVencido({ estado: 'PENDIENTE', createdAt: new Date(Date.now() - 9 * MS_POR_DIA) })).toBe(true);
  });

  it('serializarPedido: vencido solo en la vista del personal', () => {
    const base = { id: 'a'.repeat(36), estado: 'PENDIENTE', total: 10, leidoEn: null, createdAt: haceDias(10), updatedAt: haceDias(10) };
    expect(pedidoRules.serializarPedido(base, [], { paraPersonal: true, ahora: AHORA }).vencido).toBe(true);
    expect(pedidoRules.serializarPedido({ ...base, createdAt: haceDias(2) }, [], { paraPersonal: true, ahora: AHORA }).vencido).toBe(false);
    expect(pedidoRules.serializarPedido(base, [], { ahora: AHORA })).not.toHaveProperty('vencido');
    expect(pedidoRules.serializarPedido({ ...base, createdAt: new Date(Date.now() - 10 * MS_POR_DIA) }, [], { paraPersonal: true }).vencido).toBe(true);
  });
});

describe('solicitudAdopcion.rules.estaVencida', () => {
  it('solo una PENDIENTE con más de 30 días', () => {
    expect(solicitudRules.estaVencida({ estado: 'PENDIENTE', createdAt: haceDias(31) }, AHORA)).toBe(true);
    expect(solicitudRules.estaVencida({ estado: 'PENDIENTE', createdAt: haceDias(30) }, AHORA)).toBe(false);
    expect(solicitudRules.estaVencida({ estado: 'PENDIENTE', createdAt: haceDias(10) }, AHORA)).toBe(false);
    for (const estado of ['APROBADA', 'RECHAZADA', 'CANCELADA']) {
      expect(solicitudRules.estaVencida({ estado, createdAt: haceDias(90) }, AHORA)).toBe(false);
    }
  });

  it('serializarSolicitud: vencida solo en la vista del personal', () => {
    const mascota = { id: 'm', nombre: 'Rocky', especie: 'PERRO', estado: 'DISPONIBLE', clinica: { id: 'c', nombre: 'C', slug: 'c' } };
    const s = { id: 's', estado: 'PENDIENTE', mensaje: 'Quiero adoptar', telefonoContacto: null, motivoRechazo: null, respondidaEn: null, leidaEn: null, createdAt: haceDias(40), updatedAt: haceDias(40), mascotaAdopcion: mascota };
    expect(solicitudRules.serializarSolicitud(s, [], { paraPersonal: true, ahora: AHORA }).vencida).toBe(true);
    expect(solicitudRules.serializarSolicitud({ ...s, createdAt: haceDias(3) }, [], { paraPersonal: true, ahora: AHORA }).vencida).toBe(false);
    expect(solicitudRules.serializarSolicitud(s, [], { ahora: AHORA })).not.toHaveProperty('vencida');
    const vieja = { ...s, createdAt: new Date(Date.now() - 40 * MS_POR_DIA) };
    expect(solicitudRules.serializarSolicitud(vieja, [], { paraPersonal: true }).vencida).toBe(true);
  });
});

describe('solicitudAdopcion.rules.fechaNacimientoAproximada (C3)', () => {
  const f = (meses, ahora) => solicitudRules.fechaNacimientoAproximada(meses, new Date(ahora)).toISOString().slice(0, 10);

  it('hoy menos N meses (solo fecha, en UTC)', () => {
    expect(f(0, '2030-01-14T12:00:00Z')).toBe('2030-01-14');
    expect(f(1, '2030-01-14T12:00:00Z')).toBe('2029-12-14');
    expect(f(30, '2030-01-14T12:00:00Z')).toBe('2027-07-14');
    expect(f(360, '2030-01-14T12:00:00Z')).toBe('2000-01-14');
  });

  it('si el día no existe en el mes resultante usa el último día de ese mes', () => {
    expect(f(1, '2030-03-31T00:00:00Z')).toBe('2030-02-28');
    expect(f(1, '2032-03-31T00:00:00Z')).toBe('2032-02-29');
    expect(f(13, '2031-03-30T00:00:00Z')).toBe('2030-02-28');
  });

  it('una edad inválida o negativa cuenta como 0 y sin ahora usa el reloj real', () => {
    expect(f(-5, '2030-01-14T12:00:00Z')).toBe('2030-01-14');
    expect(f('x', '2030-01-14T12:00:00Z')).toBe('2030-01-14');
    expect(f(null, '2030-01-14T12:00:00Z')).toBe('2030-01-14');
    expect(solicitudRules.fechaNacimientoAproximada(0).toISOString().slice(0, 10)).toBe(new Date().toISOString().slice(0, 10));
  });
});

describe('solicitudAdopcion.rules.datosMascotaAdoptada (C3)', () => {
  it('copia nombre, especie legible, raza y fecha de nacimiento aproximada', () => {
    const datos = solicitudRules.datosMascotaAdoptada({ nombre: 'Rocky', especie: 'PERRO', raza: 'Mestizo', edadMeses: 24 }, AHORA);
    expect(datos).toEqual({ nombre: 'Rocky', especie: 'Perro', raza: 'Mestizo', fechaNacimiento: new Date('2028-01-14T00:00:00.000Z') });
  });

  it('sin raza queda null y una especie desconocida se conserva tal cual', () => {
    expect(solicitudRules.datosMascotaAdoptada({ nombre: 'X', especie: 'DRAGON', raza: undefined, edadMeses: 0 }, AHORA)).toMatchObject({ especie: 'DRAGON', raza: null });
    expect(solicitudRules.datosMascotaAdoptada({ nombre: 'Michi', especie: 'GATO', raza: null, edadMeses: 5 }, AHORA).especie).toBe('Gato');
  });
});
