import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { buscarClinicas, buscarClinicasCercanas } from '../services/clinicaService';
import { useFetch } from './useFetch';

export const MAX_ETIQUETAS = 5;
export const MAX_TEXTO = 200;

const FORMATO_CLAVE = /^[A-Z][A-Z0-9_]{0,39}$/;

/**
 * Lee la consulta de la URL (`?q=...&etiquetas=A,B&solo=1`) y la sanea: texto de hasta 200 caracteres,
 * claves con formato válido, sin repetir y máx. 5. `solo=1` (solo con texto) indica que la consulta se envía
 * únicamente con `etiquetas`: el usuario quitó una necesidad «entendida» y `q` queda solo como texto visible.
 */
export function leerConsulta(params) {
  const q = (params.get('q') ?? '').trim().slice(0, MAX_TEXTO).trim();
  const etiquetas = [];
  for (const crudo of (params.get('etiquetas') ?? '').split(',')) {
    const clave = crudo.trim().toUpperCase();
    if (FORMATO_CLAVE.test(clave) && !etiquetas.includes(clave)) etiquetas.push(clave);
  }
  return { q, etiquetas: etiquetas.slice(0, MAX_ETIQUETAS), solo: q !== '' && params.get('solo') === '1' };
}

function escribirConsulta({ q, etiquetas, solo }) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (etiquetas.length > 0) params.set('etiquetas', etiquetas.join(','));
  if (solo && q) params.set('solo', '1');
  return params;
}

/**
 * Estado del buscador de clínicas: consulta sincronizada con la URL + petición con cancelación.
 *
 *   const b = useBuscadorClinicas({ ubicacion: { lat, lng } | null, radioKm });
 *
 * `modo`:
 *  - 'necesidad'     hay texto o etiquetas -> GET /public/clinicas/buscar (lat/lng solo si hay ubicación)
 *  - 'cercanas'      sin consulta pero con ubicación -> GET /public/clinicas/cercanas
 *  - 'sin-necesidad' el usuario quitó todo lo que se había entendido (no se consulta)
 *  - 'inactivo'      nada que buscar todavía
 *
 * Las respuestas obsoletas se descartan (useFetch aborta la petición anterior al cambiar la consulta).
 */
export function useBuscadorClinicas({ ubicacion = null, radioKm = 10 } = {}) {
  const [params, setParams] = useSearchParams();
  const { q, etiquetas, solo } = useMemo(() => leerConsulta(params), [params]);
  const csv = etiquetas.join(',');

  const hayConsulta = solo ? etiquetas.length > 0 : q !== '' || etiquetas.length > 0;
  let modo = 'inactivo';
  if (solo && etiquetas.length === 0) modo = 'sin-necesidad';
  else if (hayConsulta) modo = 'necesidad';
  else if (ubicacion) modo = 'cercanas';

  const { data, loading, error, refetch } = useFetch(
    (signal) => {
      const lugar = ubicacion ? { lat: ubicacion.lat, lng: ubicacion.lng, radioKm } : {};
      if (modo === 'necesidad') {
        return buscarClinicas({ ...(solo || !q ? {} : { q }), etiquetas, ...lugar }, { signal });
      }
      return buscarClinicasCercanas(lugar, { signal });
    },
    [modo, q, csv, solo, ubicacion?.lat, ubicacion?.lng, radioKm],
    { enabled: modo === 'necesidad' || modo === 'cercanas' },
  );

  const escribir = useCallback((consulta) => setParams(escribirConsulta(consulta)), [setParams]);

  /** Envía el texto (vacío lo quita). Conserva los chips y vuelve a interpretar el texto completo. */
  const buscar = useCallback(
    (texto) => escribir({ q: String(texto ?? '').trim().slice(0, MAX_TEXTO), etiquetas, solo: false }),
    [escribir, etiquetas],
  );

  /** Marca o desmarca una necesidad. Con 5 elegidas no añade más. `borrador` (opcional) confirma el texto escrito. */
  const alternarEtiqueta = useCallback(
    (clave, borrador) => {
      const activa = etiquetas.includes(clave);
      if (!activa && etiquetas.length >= MAX_ETIQUETAS) return;
      const nuevas = activa ? etiquetas.filter((e) => e !== clave) : [...etiquetas, clave];
      const textoNuevo = borrador === undefined ? q : String(borrador).trim().slice(0, MAX_TEXTO);
      escribir({ q: textoNuevo, etiquetas: nuevas, solo: solo && textoNuevo === q });
    },
    [escribir, etiquetas, q, solo],
  );

  /** Quita una necesidad de «Entendimos»: busca con las restantes y deja el texto escrito visible. */
  const quitarInterpretada = useCallback(
    (clave) => {
      const restantes = (data?.meta?.interpretacion ?? []).map((i) => i.clave).filter((c) => c !== clave);
      escribir({ q, etiquetas: restantes.slice(0, MAX_ETIQUETAS), solo: q !== '' });
    },
    [data, escribir, q],
  );

  const limpiar = useCallback(() => setParams(new URLSearchParams()), [setParams]);

  return {
    q,
    etiquetas,
    soloEtiquetas: solo,
    modo,
    resultado: data,
    loading,
    error,
    reintentar: refetch,
    limiteAlcanzado: etiquetas.length >= MAX_ETIQUETAS,
    buscar,
    alternarEtiqueta,
    quitarInterpretada,
    limpiar,
  };
}
