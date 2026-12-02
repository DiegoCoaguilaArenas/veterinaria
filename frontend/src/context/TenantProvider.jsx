import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { obtenerClinicaPorSlug, obtenerMiClinica } from '../services/clinicaService';
import { extraerError } from '../services/api';
import { aplicarTema } from '../utils/tema';

const TenantContext = createContext(null);

/**
 * Resuelve la clínica activa y aplica su marca (variables CSS, título y favicon).
 *
 * Modos (según quién navega):
 *  - <TenantProvider slug="clinica-x">  público / cliente: GET /public/clinicas/:slug
 *  - <TenantProvider staff>             ADMIN_CLINICA / VETERINARIO: GET /clinicas/mia (el JWT identifica la clínica)
 *  - <TenantProvider>                   SUPER_ADMIN, buscador, login: tema neutro, sin petición
 *
 * Si la carga falla, `clinica` es null y se mantiene el tema por defecto (fallback);
 * quien consuma decide cómo mostrar `error` (ver TenantGate).
 */
export function TenantProvider({ slug, staff = false, children }) {
  const hayTenant = Boolean(slug) || staff;
  const [estado, setEstado] = useState({ clinica: null, loading: hayTenant, error: null });
  const [intento, setIntento] = useState(0);

  // 1) Cargar la clínica; se cancela al cambiar de slug o al desmontar.
  useEffect(() => {
    if (!slug && !staff) {
      setEstado({ clinica: null, loading: false, error: null });
      return undefined;
    }

    const controller = new AbortController();
    const config = { signal: controller.signal };
    setEstado({ clinica: null, loading: true, error: null });

    const peticion = slug ? obtenerClinicaPorSlug(slug, config) : obtenerMiClinica(config);
    peticion
      .then((clinica) => {
        if (!controller.signal.aborted) setEstado({ clinica, loading: false, error: null });
      })
      .catch((err) => {
        if (!controller.signal.aborted) setEstado({ clinica: null, loading: false, error: extraerError(err) });
      });

    return () => controller.abort();
  }, [slug, staff, intento]);

  // 2) Aplicar el tema; al cambiar de clínica o desmontar se restaura lo anterior.
  useEffect(() => aplicarTema(estado.clinica), [estado.clinica]);

  const recargar = useCallback(() => setIntento((n) => n + 1), []);
  // Tras guardar la marca en admin/Marca: re-tematiza al instante con la respuesta del PUT.
  const actualizarClinica = useCallback(
    (clinica) => setEstado({ clinica, loading: false, error: null }),
    [],
  );

  const valor = useMemo(
    () => ({ ...estado, esNeutro: !hayTenant, recargar, actualizarClinica }),
    [estado, hayTenant, recargar, actualizarClinica],
  );

  return <TenantContext.Provider value={valor}>{children}</TenantContext.Provider>;
}

/** { clinica, loading, error, esNeutro, recargar, actualizarClinica } */
export function useTenant() {
  const contexto = useContext(TenantContext);
  if (!contexto) throw new Error('useTenant debe usarse dentro de <TenantProvider>.');
  return contexto;
}
