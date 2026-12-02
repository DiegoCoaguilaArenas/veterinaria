import { useMemo } from 'react';
import { useTenant } from '../../context/TenantProvider';
import { useFetch } from '../../hooks/useFetch';
import { listarVeterinariosPublicos } from '../../services/clinicaService';

/**
 * Opciones para el `Select` de veterinario del administrador: «Todos» + los veterinarios activos de
 * su clínica (GET /public/clinicas/:id/veterinarios). Con `habilitado = false` no pide nada.
 * Si la carga falla, queda solo «Todos» y `error` explica el motivo.
 */
export function useVeterinarios(habilitado = true) {
  const { clinica } = useTenant();
  const clinicaId = clinica?.id;

  const { data, loading, error } = useFetch(
    (signal) => listarVeterinariosPublicos(clinicaId, { signal }),
    [clinicaId],
    { enabled: habilitado && Boolean(clinicaId) },
  );

  const opciones = useMemo(
    () => [{ valor: '', etiqueta: 'Todos' }, ...(data ?? []).map((v) => ({ valor: v.id, etiqueta: v.nombre }))],
    [data],
  );

  return { opciones, loading, error };
}
