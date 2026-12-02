import { describe, expect, it } from 'vitest';
import {
  DIAS_SOLICITUD_VENCIDA,
  ESPECIES,
  MOTIVO_CIERRE_SOLICITUD,
  ESTADOS_EDITABLES,
  MAX_FOTOS,
  accionesDeSolicitud,
  conPortada,
  describirErrorAdopcion,
  distanciaLegible,
  edadLegible,
  etiquetaEspecie,
  etiquetaSexo,
  etiquetaTamano,
  infoEstadoAdopcion,
  infoEstadoSolicitud,
  moverFoto,
  ORDEN_ESTADOS_SOLICITUD,
  requiereRecargaAdopcion,
} from './adopcion';

describe('edadLegible', () => {
  it.each([
    [0, 'Menos de 1 mes'],
    [1, '1 mes'],
    [5, '5 meses'],
    [12, '1 año'],
    [13, '1 año y 1 mes'],
    [27, '2 años y 3 meses'],
    [24, '2 años'],
    [360, '30 años'],
  ])('%s meses → %s', (meses, esperado) => {
    expect(edadLegible(meses)).toBe(esperado);
  });

  it.each([-1, 'x', null, undefined, NaN])('un valor inválido (%s) da texto vacío', (valor) => {
    expect(edadLegible(valor)).toBe('');
  });
});

describe('distanciaLegible', () => {
  it('metros por debajo de 1 km y kilómetros con coma decimal', () => {
    expect(distanciaLegible(0.85)).toBe('850 m');
    expect(distanciaLegible(0.004)).toBe('10 m');
    expect(distanciaLegible(3.44)).toBe('3,4 km');
    expect(distanciaLegible(12)).toBe('12,0 km');
  });

  it.each([null, undefined, 'x', -2])('un valor inválido (%s) da texto vacío', (valor) => {
    expect(distanciaLegible(valor)).toBe('');
  });
});

describe('catálogos y etiquetas', () => {
  it('etiquetas legibles o vacío', () => {
    expect(etiquetaEspecie('CONEJO')).toBe('Conejo');
    expect(etiquetaEspecie('DRAGON')).toBe('');
    expect(etiquetaSexo('HEMBRA')).toBe('Hembra');
    expect(etiquetaTamano('PEQUENO')).toBe('Pequeño');
    expect(ESPECIES.map((e) => e.valor)).toEqual(['PERRO', 'GATO', 'CONEJO', 'AVE', 'OTRO']);
    expect(MAX_FOTOS).toBe(4);
  });

  it('el personal solo fija DISPONIBLE y EN_PROCESO a mano (ADOPTADA solo al aprobar)', () => {
    expect([...ESTADOS_EDITABLES]).toEqual(['DISPONIBLE', 'EN_PROCESO']);
  });

  it('cada estado tiene etiqueta y tono; uno desconocido se muestra tal cual en neutro', () => {
    expect(infoEstadoAdopcion('EN_PROCESO')).toMatchObject({ etiqueta: 'En proceso de adopción', tono: 'aviso' });
    expect(infoEstadoAdopcion('RARO')).toEqual({ etiqueta: 'RARO', tono: 'neutro' });
    for (const e of ORDEN_ESTADOS_SOLICITUD) {
      const info = infoEstadoSolicitud(e);
      expect(info.etiqueta && info.tono && info.descripcion).toBeTruthy();
    }
    expect(infoEstadoSolicitud('RARO')).toEqual({ etiqueta: 'RARO', tono: 'neutro', descripcion: '' });
  });
});

const claves = (estado, rol, opciones) => accionesDeSolicitud(estado, rol, opciones).map((a) => a.clave);

describe('accionesDeSolicitud', () => {
  it.each(['ADMIN_CLINICA', 'VETERINARIO'])('%s aprueba o rechaza una PENDIENTE (D4)', (rol) => {
    expect(claves('PENDIENTE', rol)).toEqual(['aprobar', 'rechazar']);
  });

  it('una PENDIENTE «en conflicto» solo se puede rechazar', () => {
    expect(claves('PENDIENTE', 'ADMIN_CLINICA', { enConflicto: true })).toEqual(['rechazar']);
  });

  it('rechazar pide motivo y es peligrosa; aprobar no pide motivo', () => {
    const [aprobar, rechazar] = accionesDeSolicitud('PENDIENTE', 'VETERINARIO');
    expect(aprobar).toMatchObject({ estadoNuevo: 'APROBADA', pideMotivo: false, peligro: false });
    expect(rechazar).toMatchObject({ estadoNuevo: 'RECHAZADA', pideMotivo: true, peligro: true });
  });

  it('el cliente solo cancela la suya PENDIENTE', () => {
    expect(accionesDeSolicitud('PENDIENTE', 'CLIENTE')).toEqual([
      { clave: 'cancelar', etiqueta: 'Cancelar solicitud', estadoNuevo: 'CANCELADA', pideMotivo: false, peligro: true },
    ]);
  });

  it('los estados finales y los demás roles no tienen acciones', () => {
    for (const estado of ['APROBADA', 'RECHAZADA', 'CANCELADA']) {
      expect(claves(estado, 'ADMIN_CLINICA')).toEqual([]);
      expect(claves(estado, 'CLIENTE')).toEqual([]);
    }
    expect(claves('PENDIENTE', 'SUPER_ADMIN')).toEqual([]);
    expect(claves('PENDIENTE', undefined)).toEqual([]);
  });
});

describe('describirErrorAdopcion y requiereRecargaAdopcion', () => {
  it.each([
    ['SOLICITUD_ADOPCION_DUPLICADA', /solicitud pendiente para esta mascota/],
    ['LIMITE_SOLICITUDES_PENDIENTES', /5 solicitudes pendientes/],
    ['MASCOTA_NO_DISPONIBLE', /ya fue adoptada/],
    ['MASCOTA_ADOPCION_NO_ENCONTRADA', /ya no está en adopción/],
    ['SOLICITUD_ADOPCION_NO_ENCONTRADA', /ya no existe/],
    ['CONFLICTO_ESTADO', /cambió/],
    ['MASCOTA_CON_SOLICITUDES', /se conserva su historial/],
    ['LIMITE_FOTOS', /4 fotos/],
    ['FOTO_NO_ENCONTRADA', /ya no existe/],
  ])('%s tiene su mensaje', (codigo, patron) => {
    expect(describirErrorAdopcion({ codigo })).toMatch(patron);
  });

  it('un código desconocido usa el mensaje del servidor o uno genérico', () => {
    expect(describirErrorAdopcion({ codigo: 'X', mensaje: 'Falló' })).toBe('Falló');
    expect(describirErrorAdopcion(null)).toBe('Ocurrió un error inesperado.');
  });

  it('requiereRecarga solo para estado desactualizado', () => {
    for (const codigo of ['CONFLICTO_ESTADO', 'MASCOTA_NO_DISPONIBLE', 'MASCOTA_ADOPCION_NO_ENCONTRADA', 'SOLICITUD_ADOPCION_NO_ENCONTRADA', 'FOTO_NO_ENCONTRADA']) {
      expect(requiereRecargaAdopcion({ codigo })).toBe(true);
    }
    expect(requiereRecargaAdopcion({ codigo: 'VALIDATION_ERROR' })).toBe(false);
    expect(requiereRecargaAdopcion(null)).toBe(false);
  });
});

describe('orden de las fotos', () => {
  const fotos = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('moverFoto intercambia con la vecina y respeta los bordes', () => {
    expect(moverFoto(fotos, 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moverFoto(fotos, 1, 1)).toEqual(['a', 'c', 'b']);
    expect(moverFoto(fotos, 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moverFoto(fotos, 2, 1)).toEqual(['a', 'b', 'c']);
    expect(moverFoto(fotos, 9, 1)).toEqual(['a', 'b', 'c']);
  });

  it('moverFoto no modifica la lista original', () => {
    moverFoto(fotos, 0, 1);
    expect(fotos.map((f) => f.id)).toEqual(['a', 'b', 'c']);
  });

  it('conPortada pone la elegida primero y conserva el orden del resto', () => {
    expect(conPortada(fotos, 'c')).toEqual(['c', 'a', 'b']);
    expect(conPortada(fotos, 'a')).toEqual(['a', 'b', 'c']);
    expect(conPortada(fotos, 'zzz')).toEqual(['a', 'b', 'c']);
  });
});

describe('solicitudes vencidas (mejora C2)', () => {
  it('una PENDIENTE vencida añade «Cerrar sin respuesta»: un rechazo con motivo automático', () => {
    expect(claves('PENDIENTE', 'ADMIN_CLINICA')).toEqual(['aprobar', 'rechazar']);
    const acciones = accionesDeSolicitud('PENDIENTE', 'VETERINARIO', { vencida: true });
    expect(acciones.map((x) => x.clave)).toEqual(['aprobar', 'rechazar', 'cerrar']);
    expect(acciones[2]).toEqual({ clave: 'cerrar', etiqueta: 'Cerrar sin respuesta', estadoNuevo: 'RECHAZADA', pideMotivo: false, peligro: true });
  });

  it('si además está «en conflicto» solo se puede rechazar (sin duplicar el cierre)', () => {
    expect(claves('PENDIENTE', 'ADMIN_CLINICA', { enConflicto: true, vencida: true })).toEqual(['rechazar']);
  });

  it('el cliente, los estados finales y los demás roles no ganan acciones', () => {
    expect(claves('PENDIENTE', 'CLIENTE', { vencida: true })).toEqual(['cancelar']);
    expect(claves('RECHAZADA', 'ADMIN_CLINICA', { vencida: true })).toEqual([]);
    expect(claves('PENDIENTE', 'SUPER_ADMIN', { vencida: true })).toEqual([]);
  });

  it('el plazo y el motivo coinciden con los del servidor (30 días; motivo válido de 5 a 500)', () => {
    expect(DIAS_SOLICITUD_VENCIDA).toBe(30);
    expect(MOTIVO_CIERRE_SOLICITUD.length).toBeGreaterThanOrEqual(5);
    expect(MOTIVO_CIERRE_SOLICITUD.length).toBeLessThanOrEqual(500);
  });
});

describe('adopción aprobada → «Mis mascotas» (mejora C3)', () => {
  it('el texto de una solicitud aprobada le dice al cliente que su mascota ya está en «Mis mascotas»', () => {
    expect(infoEstadoSolicitud('APROBADA').descripcion).toMatch(/«Mis mascotas»/);
    expect(infoEstadoSolicitud('APROBADA').descripcion).toMatch(/reservarle citas/);
  });
});
