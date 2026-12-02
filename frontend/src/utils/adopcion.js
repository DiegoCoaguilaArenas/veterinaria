/*
 * Constantes y lógica pura de la adopción de mascotas (sin React). Los nombres coinciden con los del backend
 * (backend/src/constants/{tienda,especies}.js y modules/solicitudesAdopcion/solicitudAdopcion.rules.js).
 */

import { ROLES } from './roles';

export const MAX_FOTOS = 4; // por mascota (igual que el backend)
export const MENSAJE_MIN = 10;
export const MENSAJE_MAX = 1000;
export const MOTIVO_MIN = 5;
export const MOTIVO_MAX = 500;
export const MAX_SOLICITUDES_PENDIENTES = 5;

/** Mejora C2: pasados estos días sin respuesta una solicitud PENDIENTE se marca «vencida» (lo calcula el servidor) y se cierra con este motivo. */
export const DIAS_SOLICITUD_VENCIDA = 30;
export const MOTIVO_CIERRE_SOLICITUD = 'Sin respuesta de la clínica';

export const ESPECIES = Object.freeze([
  { valor: 'PERRO', etiqueta: 'Perro' },
  { valor: 'GATO', etiqueta: 'Gato' },
  { valor: 'CONEJO', etiqueta: 'Conejo' },
  { valor: 'AVE', etiqueta: 'Ave' },
  { valor: 'OTRO', etiqueta: 'Otro' },
]);
export const SEXOS = Object.freeze([
  { valor: 'MACHO', etiqueta: 'Macho' },
  { valor: 'HEMBRA', etiqueta: 'Hembra' },
]);
export const TAMANOS = Object.freeze([
  { valor: 'PEQUENO', etiqueta: 'Pequeño' },
  { valor: 'MEDIANO', etiqueta: 'Mediano' },
  { valor: 'GRANDE', etiqueta: 'Grande' },
]);

const etiquetaDe = (lista) => (valor) => lista.find((x) => x.valor === valor)?.etiqueta ?? '';
export const etiquetaEspecie = etiquetaDe(ESPECIES);
export const etiquetaSexo = etiquetaDe(SEXOS);
export const etiquetaTamano = etiquetaDe(TAMANOS);

/** Estados de la mascota en adopción. DISPONIBLE y EN_PROCESO aceptan solicitudes; ADOPTADA solo se alcanza al aprobar. */
export const ESTADOS_ADOPCION = Object.freeze({
  DISPONIBLE: { etiqueta: 'Disponible', tono: 'exito' },
  EN_PROCESO: { etiqueta: 'En proceso de adopción', tono: 'aviso' },
  ADOPTADA: { etiqueta: 'Adoptada', tono: 'neutro' },
});
export const infoEstadoAdopcion = (estado) => ESTADOS_ADOPCION[estado] ?? { etiqueta: String(estado ?? ''), tono: 'neutro' };

/** Estados que el personal puede fijar a mano (ADOPTADA no: solo se alcanza al aprobar una solicitud). */
export const ESTADOS_EDITABLES = Object.freeze(['DISPONIBLE', 'EN_PROCESO']);

export const ESTADOS_SOLICITUD = Object.freeze({
  PENDIENTE: { etiqueta: 'Pendiente', tono: 'aviso', descripcion: 'La clínica aún no responde.' },
  APROBADA: {
    etiqueta: 'Aprobada',
    tono: 'exito',
    descripcion: '¡Felicidades! La clínica aprobó tu solicitud: te contactará para coordinar la entrega. Tu nueva mascota ya aparece en «Mis mascotas» para que puedas reservarle citas.',
  },
  RECHAZADA: { etiqueta: 'Rechazada', tono: 'peligro', descripcion: 'La clínica no pudo aceptar esta solicitud.' },
  CANCELADA: { etiqueta: 'Cancelada', tono: 'neutro', descripcion: 'Cancelaste esta solicitud.' },
});
export const ORDEN_ESTADOS_SOLICITUD = Object.freeze(['PENDIENTE', 'APROBADA', 'RECHAZADA', 'CANCELADA']);
export const infoEstadoSolicitud = (estado) =>
  ESTADOS_SOLICITUD[estado] ?? { etiqueta: String(estado ?? ''), tono: 'neutro', descripcion: '' };

/** Edad legible a partir de meses: «Menos de 1 mes», «5 meses», «1 año», «2 años y 3 meses». */
export function edadLegible(meses) {
  if (meses === null || meses === undefined || meses === '') return '';
  const n = Math.floor(Number(meses));
  if (!Number.isFinite(n) || n < 0) return '';
  if (n === 0) return 'Menos de 1 mes';
  const anios = Math.floor(n / 12);
  const resto = n % 12;
  const m = `${resto} ${resto === 1 ? 'mes' : 'meses'}`;
  if (anios === 0) return m;
  const a = `${anios} ${anios === 1 ? 'año' : 'años'}`;
  return resto === 0 ? a : `${a} y ${m}`;
}

/** Distancia legible: «850 m», «3,4 km» (null/NaN → ''). */
export function distanciaLegible(km) {
  const n = Number(km);
  if (km === null || km === undefined || !Number.isFinite(n) || n < 0) return '';
  if (n < 1) return `${Math.max(10, Math.round((n * 1000) / 10) * 10)} m`;
  return `${n.toFixed(1).replace('.', ',')} km`;
}

/**
 * Acciones que `rol` puede aplicar a una solicitud en `estado`. Cada una: { clave, etiqueta, estadoNuevo, pideMotivo, peligro }.
 *  - ADMIN_CLINICA y VETERINARIO (D4): PENDIENTE → aprobar (la mascota pasa a ADOPTADA) o rechazar (con motivo). Una PENDIENTE
 *    «en conflicto» (la mascota ya fue adoptada por otra) solo se puede rechazar. Una PENDIENTE «vencida» (solo la ve el personal) añade
 *    «Cerrar sin respuesta»: un rechazo con el motivo automático MOTIVO_CIERRE_SOLICITUD (mejora C2) que no pide escribirlo.
 *  - CLIENTE: solo cancelar la suya PENDIENTE.
 */
export function accionesDeSolicitud(estado, rol, { enConflicto = false, vencida = false } = {}) {
  if (estado !== 'PENDIENTE') return [];
  if (rol === ROLES.CLIENTE) {
    return [{ clave: 'cancelar', etiqueta: 'Cancelar solicitud', estadoNuevo: 'CANCELADA', pideMotivo: false, peligro: true }];
  }
  if (rol !== ROLES.ADMIN_CLINICA && rol !== ROLES.VETERINARIO) return [];
  const rechazar = { clave: 'rechazar', etiqueta: 'Rechazar', estadoNuevo: 'RECHAZADA', pideMotivo: true, peligro: true };
  if (enConflicto) return [rechazar];
  const aprobar = { clave: 'aprobar', etiqueta: 'Aprobar', estadoNuevo: 'APROBADA', pideMotivo: false, peligro: false };
  if (!vencida) return [aprobar, rechazar];
  return [aprobar, rechazar, { clave: 'cerrar', etiqueta: 'Cerrar sin respuesta', estadoNuevo: 'RECHAZADA', pideMotivo: false, peligro: true }];
}

/** Mensaje legible de un error del backend en la adopción (solicitar, gestionar, fotos). */
export function describirErrorAdopcion(error) {
  switch (error?.codigo) {
    case 'SOLICITUD_ADOPCION_DUPLICADA':
      return 'Ya tienes una solicitud pendiente para esta mascota. Puedes seguirla en «Mis solicitudes de adopción».';
    case 'LIMITE_SOLICITUDES_PENDIENTES':
      return `Ya tienes ${MAX_SOLICITUDES_PENDIENTES} solicitudes pendientes. Espera la respuesta de las clínicas o cancela alguna.`;
    case 'MASCOTA_NO_DISPONIBLE':
      return 'Esta mascota ya fue adoptada. Se actualizó la información.';
    case 'MASCOTA_ADOPCION_NO_ENCONTRADA':
      return 'Esta mascota ya no está en adopción.';
    case 'SOLICITUD_ADOPCION_NO_ENCONTRADA':
      return 'La solicitud ya no existe.';
    case 'CONFLICTO_ESTADO':
      return 'La solicitud cambió mientras la modificabas. Se recargó la lista.';
    case 'MASCOTA_CON_SOLICITUDES':
      return 'Esta mascota tiene solicitudes y no se puede eliminar: se conserva su historial.';
    case 'LIMITE_FOTOS':
      return `Cada mascota admite como máximo ${MAX_FOTOS} fotos: elimina alguna antes de subir otra.`;
    case 'FOTO_NO_ENCONTRADA':
      return 'La foto ya no existe. Se recargó la galería.';
    default:
      return error?.mensaje ?? 'Ocurrió un error inesperado.';
  }
}

/** ¿El error indica que lo que se ve en pantalla está desactualizado y conviene recargar? */
export const requiereRecargaAdopcion = (error) =>
  ['CONFLICTO_ESTADO', 'MASCOTA_NO_DISPONIBLE', 'MASCOTA_ADOPCION_NO_ENCONTRADA', 'SOLICITUD_ADOPCION_NO_ENCONTRADA', 'FOTO_NO_ENCONTRADA'].includes(error?.codigo);

/** Intercambia la foto `indice` con la anterior (-1) o la siguiente (+1) y devuelve la lista de ids. Fuera de rango: sin cambios. */
export function moverFoto(fotos, indice, direccion) {
  const destino = indice + direccion;
  const ids = fotos.map((f) => f.id);
  if (indice < 0 || indice >= ids.length || destino < 0 || destino >= ids.length) return ids;
  [ids[indice], ids[destino]] = [ids[destino], ids[indice]];
  return ids;
}

/** Lista de ids con la foto `fotoId` primera (portada) y el resto en su orden. */
export function conPortada(fotos, fotoId) {
  const resto = fotos.map((f) => f.id).filter((id) => id !== fotoId);
  return fotos.some((f) => f.id === fotoId) ? [fotoId, ...resto] : fotos.map((f) => f.id);
}
