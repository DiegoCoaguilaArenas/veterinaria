import { useMemo } from 'react';
import { useTenant } from '../../context/TenantProvider';
import { useFetch } from '../../hooks/useFetch';
import { listarEtiquetas } from '../../services/clinicaService';
import { listarServiciosPublicos } from '../../services/servicioService';
import { logoDeClinica } from '../../utils/tema';

/** `CONSULTA_GENERAL` -> `Consulta general` (respaldo si el catálogo de etiquetas no cargó). */
export function nombreLegible(clave) {
  const texto = String(clave ?? '')
    .toLowerCase()
    .replace(/_/g, ' ')
    .trim();
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Iniciales (máx. 2) para el logo de respaldo. */
export function iniciales(nombre = '') {
  return (
    String(nombre)
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((palabra) => palabra[0].toUpperCase())
      .join('') || '?'
  );
}

/**
 * Agrupa los servicios por etiqueta, en el orden del catálogo de etiquetas; los servicios sin etiqueta
 * van al final en un grupo `clave: null`.
 * @returns {{ clave: string|null, nombre: string|null, servicios: object[] }[]}
 */
export function agruparPorEtiqueta(servicios, nombreDeEtiqueta, orden = []) {
  const grupos = new Map();
  const sinEtiqueta = [];
  for (const servicio of servicios) {
    if (!servicio.etiqueta) {
      sinEtiqueta.push(servicio);
      continue;
    }
    if (!grupos.has(servicio.etiqueta)) grupos.set(servicio.etiqueta, []);
    grupos.get(servicio.etiqueta).push(servicio);
  }
  const posicion = (clave) => {
    const i = orden.indexOf(clave);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  const claves = [...grupos.keys()].sort((a, b) => posicion(a) - posicion(b));
  const resultado = claves.map((clave) => ({ clave, nombre: nombreDeEtiqueta(clave), servicios: grupos.get(clave) }));
  if (sinEtiqueta.length > 0) resultado.push({ clave: null, nombre: null, servicios: sinEtiqueta });
  return resultado;
}

/**
 * Datos comunes de las tres plantillas de la ficha pública (`/c/:slug`): la clínica del tenant, el catálogo de
 * servicios públicos y el catálogo de etiquetas (nombre e icono de cada especialidad / etiqueta de servicio).
 *
 * `estado` del catálogo de servicios: 'cargando' | 'error' | 'vacio' | 'listo'. Si el catálogo de etiquetas no
 * carga, no es un error de la ficha: los nombres se deducen de la clave.
 */
export function useFichaClinica() {
  const { clinica } = useTenant();
  const clinicaId = clinica?.id;

  const {
    data: servicios,
    loading,
    error,
    refetch,
  } = useFetch((signal) => listarServiciosPublicos(clinicaId, { signal }), [clinicaId], { enabled: Boolean(clinicaId) });

  const { data: catalogoApi } = useFetch((signal) => listarEtiquetas({ signal }), []);
  const catalogo = useMemo(() => (Array.isArray(catalogoApi) ? catalogoApi : []), [catalogoApi]);

  return useMemo(() => {
    const porClave = new Map(catalogo.map((e) => [e.clave, e]));
    const nombreDeEtiqueta = (clave) => porClave.get(clave)?.nombre ?? nombreLegible(clave);
    const lista = (Array.isArray(servicios) ? servicios : []).filter((s) => s.activo !== false);

    let estado = 'listo';
    if (error) estado = 'error';
    else if (loading) estado = 'cargando';
    else if (lista.length === 0) estado = 'vacio';

    const telefono = clinica?.telefono ? String(clinica.telefono) : '';
    const direccion = clinica?.direccion ?? '';
    const especialidades = (Array.isArray(clinica?.especialidades) ? clinica.especialidades : []).map((clave) => ({
      clave,
      nombre: nombreDeEtiqueta(clave),
      icono: porClave.get(clave)?.icono ?? null,
    }));

    return {
      clinica,
      nombre: clinica?.nombre ?? '',
      iniciales: iniciales(clinica?.nombre),
      logo: logoDeClinica(clinica),
      direccion,
      telefono,
      telefonoHref: telefono ? `tel:${telefono.replace(/[^\d+]/g, '')}` : '',
      urlReserva: `/c/${clinica?.slug}/reservar`,
      urlMapa: direccion ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}` : '',
      especialidades,
      servicios: lista,
      estado,
      error,
      refetch,
      nombreDeEtiqueta,
      etiquetaDe: (servicio) => (servicio?.etiqueta ? nombreDeEtiqueta(servicio.etiqueta) : null),
      grupos: agruparPorEtiqueta(
        lista,
        nombreDeEtiqueta,
        catalogo.map((e) => e.clave),
      ),
    };
  }, [clinica, servicios, loading, error, refetch, catalogo]);
}
