import { useState } from 'react';
import { useFetch } from './useFetch';
import { listarCitas } from '../services/citaService';

const SIN_CITAS = []; // referencia estable: evita re-renderizar el calendario en cada render

/**
 * Citas del rango visible del calendario.
 * Conecta CitaCalendar con la API: `onRangoCambiado={setRango}` y listo; el backend filtra por rol.
 * Hasta que el calendario informa su primer rango, `loading` es true y no se pide nada.
 */
export function useCitas({ veterinarioId, estado } = {}) {
  const [rango, setRango] = useState(null); // { desde, hasta } en ISO

  const { data, loading, error, refetch } = useFetch(
    (signal) => listarCitas({ desde: rango.desde, hasta: rango.hasta, veterinarioId, estado }, { signal }),
    [rango?.desde, rango?.hasta, veterinarioId, estado],
    { enabled: rango !== null },
  );

  return { citas: data ?? SIN_CITAS, loading: loading || rango === null, error, refetch, setRango };
}
