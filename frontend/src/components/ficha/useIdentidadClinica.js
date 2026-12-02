import { useMemo } from 'react';
import { useTenant } from '../../context/TenantProvider';
import { logoDeClinica } from '../../utils/tema';
import { iniciales } from './useFichaClinica';

/**
 * Identidad mínima de la clínica del tenant (nombre, logo e iniciales) para las pestañas de la ficha que NO necesitan el
 * catálogo de servicios (Tienda, Adopción). Tiene la misma forma que lo que `LogoClinica` espera de `useFichaClinica`,
 * pero sin hacer ninguna petición.
 */
export function useIdentidadClinica() {
  const { clinica } = useTenant();
  return useMemo(
    () => ({
      clinica,
      nombre: clinica?.nombre ?? '',
      iniciales: iniciales(clinica?.nombre),
      logo: logoDeClinica(clinica),
      slug: clinica?.slug ?? '',
    }),
    [clinica],
  );
}
