import { useFetch } from './useFetch';
import { obtenerDisponibilidad } from '../services/disponibilidadService';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Disponibilidad pública de un veterinario en una fecha (bloques de atención y tramos ocupados).
 * No pide nada hasta tener clínica, veterinario y una fecha completa.
 *
 *   const { data, loading, error } = useDisponibilidad(clinicaId, veterinarioId, '2026-12-01');
 *
 * `data` = { fecha, restringido, bloques, ocupados } (ver services/disponibilidadService.js). Si `error` no es null,
 * la interfaz sigue ofreciendo todas las horas: el servidor valida al enviar.
 */
export function useDisponibilidad(clinicaId, veterinarioId, fecha) {
  const habilitado = Boolean(clinicaId && veterinarioId && FECHA.test(fecha ?? ''));
  return useFetch((signal) => obtenerDisponibilidad(clinicaId, veterinarioId, fecha, { signal }), [clinicaId, veterinarioId, fecha], {
    enabled: habilitado,
  });
}
