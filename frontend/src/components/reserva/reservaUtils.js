import { aDateLocal, conAntelacionSuficiente, hoyLocal, sumarDias } from '../../utils/fecha';

/** Antelación mínima (min) y ventana máxima (días) de una reserva: reglas del backend. */
export const ANTELACION_MIN = 15;
export const VENTANA_DIAS = 90;

export const fechaMinima = (ahora = new Date()) => hoyLocal(ahora);
export const fechaMaxima = (ahora = new Date()) => sumarDias(hoyLocal(ahora), VENTANA_DIAS);

/** ¿La fecha/hora cae dentro de los próximos 90 días respecto de `ahora`? */
function dentroDeVentana(fecha, hora, ahora) {
  const limite = new Date(ahora.getTime());
  limite.setDate(limite.getDate() + VENTANA_DIAS);
  return aDateLocal(fecha, hora).getTime() <= limite.getTime();
}

/** ¿Se puede reservar a esa hora? Más de 15 min de antelación y no más allá de 90 días. */
export function horaDisponible(fecha, hora, ahora = new Date()) {
  if (!fecha) return false;
  try {
    return (
      conAntelacionSuficiente(fecha, hora, { minutos: ANTELACION_MIN, ahora }) && dentroDeVentana(fecha, hora, ahora)
    );
  } catch {
    return false;
  }
}

/** Errores de fecha/hora por campo (`{}` si todo está bien). */
export function validarFechaHora(fecha, hora, ahora = new Date()) {
  if (!fecha) return { fecha: 'Elige una fecha.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < fechaMinima(ahora) || fecha > fechaMaxima(ahora)) {
    return { fecha: `Elige una fecha entre hoy y los próximos ${VENTANA_DIAS} días.` };
  }
  if (!hora) return { hora: 'Elige una hora.' };
  if (!horaDisponible(fecha, hora, ahora)) {
    return { hora: `Elige una hora con más de ${ANTELACION_MIN} minutos de antelación.` };
  }
  return {};
}
