/*
 * Disponibilidad (horario) de los veterinarios: funciones puras para la reserva, la agenda y el editor.
 * Las horas del horario son 'HH:MM' en la zona horaria de la clínica; la interfaz asume (igual que el resto de la
 * reserva) que el navegador está en esa zona.
 */

export const NOMBRES_DIA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
/** Orden de presentación: de lunes a domingo (los valores siguen siendo 0 = domingo ... 6 = sábado). */
export const DIAS_SEMANA = [1, 2, 3, 4, 5, 6, 0];
export const MAX_BLOQUES_POR_DIA = 2;
export const MAX_EXCEPCIONES = 60;

const RE_HORA = /^(\d{2}):(\d{2})$/;
const dos = (n) => String(n).padStart(2, '0');

/** 'HH:MM' -> minutos desde la medianoche (NaN si no es una hora válida; '24:00' = 1440). */
export function aMinutos(hora) {
  const m = RE_HORA.exec(hora ?? '');
  if (!m) return Number.NaN;
  const [h, min] = [Number(m[1]), Number(m[2])];
  if (h === 24 && min === 0) return 1440;
  return h > 23 || min > 59 ? Number.NaN : h * 60 + min;
}

/** Minutos -> 'HH:MM'. */
export const aHora = (minutos) => `${dos(Math.floor(minutos / 60))}:${dos(minutos % 60)}`;

/**
 * Estado de una hora de inicio frente a la disponibilidad de ese día (`disp`: respuesta de `obtenerDisponibilidad`).
 *   'LIBRE'   la cita [hora, hora + duración) cabe en el horario (o el veterinario no tiene restricción) y no choca
 *   'FUERA'   hay restricción y la cita no cabe entera en un bloque (el personal puede programarla con un aviso)
 *   'OCUPADA' choca con una cita confirmada o en curso del veterinario (nadie puede programarla)
 * Sin datos (`disp` null o aún cargando) no se restringe nada: devuelve 'LIBRE' y el servidor decide.
 */
export function estadoDeHora(disp, hora, duracionMin = 30) {
  if (!disp) return 'LIBRE';
  const inicio = aMinutos(hora);
  if (Number.isNaN(inicio)) return 'LIBRE';
  const fin = inicio + duracionMin;
  const choca = (disp.ocupados ?? []).some((o) => inicio < aMinutos(o.fin) && fin > aMinutos(o.inicio));
  if (choca) return 'OCUPADA';
  if (!disp.restringido) return 'LIBRE';
  const cabe = (disp.bloques ?? []).some((b) => inicio >= aMinutos(b.inicio) && fin <= aMinutos(b.fin));
  return cabe ? 'LIBRE' : 'FUERA';
}

/** «09:00–13:00 · 15:00–19:00» (o «No atiende ese día»). Solo para disponibilidad restringida. */
export function textoBloques(bloques = []) {
  if (bloques.length === 0) return 'No atiende ese día';
  return bloques.map((b) => `${b.inicio}–${b.fin}`).join(' · ');
}

/**
 * Bloques de atención de un veterinario en una fecha 'YYYY-MM-DD', a partir de su horario (`obtenerHorario`).
 * Una fecha especial reemplaza la semana tipo ese día. Devuelve `null` si no tiene horario definido (sin restricción) y
 * un arreglo (vacío = no atiende) en los demás casos.
 */
export function bloquesDelDia(horario, fecha) {
  if (!horario?.definido) return null;
  const especial = (horario.excepciones ?? []).find((e) => e.fecha === fecha);
  if (especial) return especial.libre ? [] : [...(especial.bloques ?? [])].sort((a, b) => aMinutos(a.inicio) - aMinutos(b.inicio));
  const [a, m, d] = fecha.split('-').map(Number);
  const dia = new Date(a, m - 1, d).getDay();
  return (horario.semana ?? [])
    .filter((b) => b.diaSemana === dia)
    .map((b) => ({ inicio: b.inicio, fin: b.fin }))
    .sort((x, y) => aMinutos(x.inicio) - aMinutos(y.inicio));
}

// ---------------------------------------------------------------------------
// Editor de horario
// ---------------------------------------------------------------------------

/** Horario de la API -> estado del editor: { semana: { [dia]: [{ inicio, fin }] }, excepciones: [{ fecha, libre, bloques }] }. */
export function horarioAEditor(horario) {
  const semana = {};
  for (const b of horario?.semana ?? []) {
    (semana[b.diaSemana] ??= []).push({ inicio: b.inicio, fin: b.fin });
  }
  for (const dia of Object.keys(semana)) semana[dia].sort((a, b) => aMinutos(a.inicio) - aMinutos(b.inicio));
  const excepciones = (horario?.excepciones ?? []).map((e) => ({
    fecha: e.fecha,
    libre: Boolean(e.libre),
    bloques: (e.bloques ?? []).map((b) => ({ inicio: b.inicio, fin: b.fin })),
  }));
  return { semana, excepciones };
}

/** Estado del editor -> cuerpo de `guardarHorario`. */
export function editorAPayload({ semana, excepciones }) {
  return {
    semana: DIAS_SEMANA.flatMap((dia) => (semana[dia] ?? []).map((b) => ({ diaSemana: dia, inicio: b.inicio, fin: b.fin }))),
    excepciones: [...excepciones]
      .sort((a, b) => (a.fecha < b.fecha ? -1 : 1))
      .map((e) => (e.libre ? { fecha: e.fecha, libre: true } : { fecha: e.fecha, libre: false, bloques: e.bloques })),
  };
}

/** Problema de una lista de bloques de UN día (mensaje) o null si es válida. Mismas reglas que el backend. */
export function problemaDeBloques(bloques) {
  for (const b of bloques) {
    const ini = aMinutos(b.inicio);
    const fin = aMinutos(b.fin);
    if (Number.isNaN(ini) || Number.isNaN(fin)) return 'Elige la hora de inicio y la de fin.';
    if (fin <= ini) return 'La hora de fin debe ser posterior a la de inicio.';
  }
  const orden = [...bloques].sort((a, b) => aMinutos(a.inicio) - aMinutos(b.inicio));
  for (let i = 1; i < orden.length; i += 1) {
    if (aMinutos(orden[i].inicio) < aMinutos(orden[i - 1].fin)) return 'Los dos bloques del día no pueden solaparse.';
  }
  return null;
}

/**
 * Problemas del estado completo del editor: `{ semana: { [dia]: mensaje }, excepciones: { [indice]: mensaje } }`.
 * Vacío = se puede guardar.
 */
export function problemasDelEditor({ semana, excepciones }, hoy) {
  const problemas = { semana: {}, excepciones: {} };
  for (const dia of DIAS_SEMANA) {
    const p = problemaDeBloques(semana[dia] ?? []);
    if (p) problemas.semana[dia] = p;
  }
  const vistas = new Set();
  excepciones.forEach((e, i) => {
    if (!e.fecha) problemas.excepciones[i] = 'Elige la fecha.';
    else if (hoy && e.fecha < hoy) problemas.excepciones[i] = 'La fecha no puede ser anterior a hoy.';
    else if (vistas.has(e.fecha)) problemas.excepciones[i] = 'Esa fecha ya está en la lista.';
    else if (!e.libre && e.bloques.length === 0) problemas.excepciones[i] = 'Añade un bloque o marca el día como libre.';
    else {
      const p = e.libre ? null : problemaDeBloques(e.bloques);
      if (p) problemas.excepciones[i] = p;
    }
    if (e.fecha) vistas.add(e.fecha);
  });
  return problemas;
}

export const hayProblemas = (problemas) =>
  Object.keys(problemas.semana).length > 0 || Object.keys(problemas.excepciones).length > 0;

// ---------------------------------------------------------------------------
// Calendario
// ---------------------------------------------------------------------------

/** Semana tipo de la API -> `businessHours` de FullCalendar (las horas fuera quedan sombreadas). */
export function businessHoursDe(semana = []) {
  return semana.map((b) => ({ daysOfWeek: [b.diaSemana], startTime: b.inicio, endTime: b.fin }));
}
