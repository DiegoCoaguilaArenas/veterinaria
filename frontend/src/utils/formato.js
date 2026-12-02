/*
 * Formato de precios, fechas y distancias para la interfaz (es-PE, zona horaria local del navegador).
 */

const FORMATO_PRECIO = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
const FORMATO_FECHA_HORA = new Intl.DateTimeFormat('es-PE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const FORMATO_FECHA = new Intl.DateTimeFormat('es-PE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const FORMATO_HORA = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
// Coma decimal, como en el ejemplo del plan ("a 1,2 km").
const FORMATO_KM = new Intl.NumberFormat('es', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const aFecha = (valor) => (valor instanceof Date ? valor : new Date(valor));
const esValida = (d) => !Number.isNaN(d.getTime());
// Algunos motores abrevian el mes con punto ("nov."): se quita para un texto más limpio.
const sinPuntos = (texto) => texto.replace(/\./g, '');

/** 60 -> "S/ 60.00". Sin precio (null, undefined, vacío o no numérico) devuelve cadena vacía. */
export function precio(valor) {
  if (valor === null || valor === undefined || valor === '') return '';
  const n = Number(valor);
  return Number.isFinite(n) ? FORMATO_PRECIO.format(n) : '';
}

/** ISO -> "20 nov 2026, 10:00" en la zona local. Valor inválido: cadena vacía. */
export function fechaHora(iso) {
  if (iso === null || iso === undefined || iso === '') return '';
  const fecha = aFecha(iso);
  return esValida(fecha) ? sinPuntos(FORMATO_FECHA_HORA.format(fecha)) : '';
}

/** ISO -> "vie, 20 nov 2026" (sin hora). */
export function fechaLarga(iso) {
  if (iso === null || iso === undefined || iso === '') return '';
  const fecha = aFecha(iso);
  return esValida(fecha) ? sinPuntos(FORMATO_FECHA.format(fecha)) : '';
}

/** ISO -> "10:00" (24 h, zona local). */
export function hora(iso) {
  if (iso === null || iso === undefined || iso === '') return '';
  const fecha = aFecha(iso);
  return esValida(fecha) ? FORMATO_HORA.format(fecha) : '';
}

/** 1.234 -> "a 1,2 km". Sin distancia devuelve cadena vacía. */
export function distanciaKm(km) {
  if (km === null || km === undefined || km === '') return '';
  const n = Number(km);
  return Number.isFinite(n) ? `a ${FORMATO_KM.format(n)} km` : '';
}

/** 90 -> "1 h 30 min"; 30 -> "30 min". */
export function duracion(minutos) {
  const n = Number(minutos);
  if (!Number.isFinite(n) || n <= 0) return '';
  const h = Math.floor(n / 60);
  const m = n % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
