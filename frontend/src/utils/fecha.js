/*
 * Fechas de reserva y rangos de consulta.
 * La API exige `fechaHora` ISO 8601 CON zona horaria (p. ej. 2026-11-20T10:00:00-05:00);
 * `isoConOffset` la construye con la zona del navegador, nunca asumiendo UTC.
 */

const dos = (n) => String(n).padStart(2, '0');
const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const RE_HORA = /^(\d{2}):(\d{2})$/;

/** `Date` -> 'YYYY-MM-DD' en la zona LOCAL (toISOString usaría UTC y podría dar otro día). */
export function aFechaLocal(fecha = new Date()) {
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

/** Hoy en 'YYYY-MM-DD' (zona local). */
export const hoyLocal = (ahora = new Date()) => aFechaLocal(ahora);

/** 'YYYY-MM-DD' + n días -> 'YYYY-MM-DD' (calendario local, respeta cambios de horario). */
export function sumarDias(fechaIso, dias) {
  const m = RE_FECHA.exec(fechaIso ?? '');
  if (!m) throw new RangeError(`Fecha inválida: ${fechaIso}`);
  return aFechaLocal(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + dias));
}

/** Desplazamiento de zona de un instante, en formato '+hh:mm' / '-hh:mm' (-05:00 en Lima). */
export function offsetDe(fecha) {
  const minutos = -fecha.getTimezoneOffset();
  const signo = minutos >= 0 ? '+' : '-';
  const abs = Math.abs(minutos);
  return `${signo}${dos(Math.floor(abs / 60))}:${dos(abs % 60)}`;
}

/** Instante local (`Date`) de una fecha 'YYYY-MM-DD' y una hora 'HH:mm'. Lanza RangeError si no existe. */
export function aDateLocal(fecha, hora) {
  const f = RE_FECHA.exec(fecha ?? '');
  const h = RE_HORA.exec(hora ?? '');
  if (!f || !h) throw new RangeError(`Fecha u hora inválida: ${fecha} ${hora}`);
  const [anio, mes, dia, hh, mm] = [f[1], f[2], f[3], h[1], h[2]].map(Number);
  const d = new Date(anio, mes - 1, dia, hh, mm, 0, 0);
  // Rechaza fechas inexistentes (2026-02-31 se desbordaría a marzo) y horas fuera de rango.
  if (d.getFullYear() !== anio || d.getMonth() !== mes - 1 || d.getDate() !== dia || hh > 23 || mm > 59) {
    throw new RangeError(`Fecha u hora inexistente: ${fecha} ${hora}`);
  }
  return d;
}

/** ('2026-11-20', '10:00') -> '2026-11-20T10:00:00-05:00' (zona local del navegador). */
export function isoConOffset(fecha, hora) {
  const d = aDateLocal(fecha, hora);
  return `${fecha}T${hora}:00${offsetDe(d)}`;
}

/** ¿Falta más de `minutos` (15 por defecto: regla del backend) para la fecha/hora indicada? */
export function conAntelacionSuficiente(fecha, hora, { minutos = 15, ahora = new Date() } = {}) {
  const inicio = aDateLocal(fecha, hora).getTime();
  return inicio > (ahora instanceof Date ? ahora.getTime() : ahora) + minutos * 60_000;
}

/** Horas 'HH:mm' entre `desde` y `hasta` (ambas incluidas) cada `pasoMin` minutos. */
export function generarHoras({ desde = '07:00', hasta = '20:30', pasoMin = 30 } = {}) {
  const aMin = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const horas = [];
  for (let t = aMin(desde); t <= aMin(hasta); t += pasoMin) {
    horas.push(`${dos(Math.floor(t / 60))}:${dos(t % 60)}`);
  }
  return horas;
}

/** Rango ISO (UTC) desde `ahora` hasta `dias` días después. Para "Próximas citas". */
export function rangoProximo(dias = 90, ahora = new Date()) {
  const hasta = new Date(ahora.getTime());
  hasta.setDate(hasta.getDate() + dias);
  return { desde: ahora.toISOString(), hasta: hasta.toISOString() };
}

/** Rango ISO (UTC) desde `dias` días antes hasta `ahora`. Para el "Historial". */
export function rangoPasado(dias = 180, ahora = new Date()) {
  const desde = new Date(ahora.getTime());
  desde.setDate(desde.getDate() - dias);
  return { desde: desde.toISOString(), hasta: ahora.toISOString() };
}
