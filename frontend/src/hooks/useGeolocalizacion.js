import { useCallback, useEffect, useRef, useState } from 'react';

const OPCIONES = { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 };

// Códigos de GeolocationPositionError.
const PERMISO_DENEGADO = 1;
const TIEMPO_AGOTADO = 3;

const MENSAJES = {
  DENEGADO:
    'No tienes permiso de ubicación activo. Actívalo en la configuración del navegador (icono del candado junto a la dirección) o elige tu ciudad.',
  NO_DISPONIBLE: 'Tu navegador no permite obtener la ubicación. Elige tu ciudad o escribe las coordenadas.',
  TIMEOUT: 'La ubicación tardó demasiado en responder. Inténtalo de nuevo o elige tu ciudad.',
  POSICION: 'No pudimos determinar tu ubicación. Inténtalo de nuevo o elige tu ciudad.',
};

/**
 * Ubicación del usuario con la API del navegador. NO pide permiso hasta que se llama a `solicitar()`
 * (siempre desde un gesto del usuario, p. ej. el botón "Usar mi ubicación").
 *
 *   const { estado, coords, error, solicitar } = useGeolocalizacion();
 *
 * - `estado`: 'inactivo' | 'solicitando' | 'ok' | 'denegado' | 'no_disponible' | 'error'
 * - `coords`: { lat, lng } cuando `estado === 'ok'`; si no, null
 * - `error`: { codigo: 'DENEGADO' | 'NO_DISPONIBLE' | 'TIMEOUT' | 'POSICION', mensaje } o null
 */
export function useGeolocalizacion() {
  const [resultado, setResultado] = useState({ estado: 'inactivo', coords: null, error: null });
  const montado = useRef(true);
  const solicitudActual = useRef(0);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  const solicitar = useCallback(() => {
    const falla = (estado, codigo) => ({ estado, coords: null, error: { codigo, mensaje: MENSAJES[codigo] } });

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setResultado(falla('no_disponible', 'NO_DISPONIBLE'));
      return;
    }

    solicitudActual.current += 1;
    const numero = solicitudActual.current;
    setResultado({ estado: 'solicitando', coords: null, error: null });

    navigator.geolocation.getCurrentPosition(
      (posicion) => {
        if (!montado.current || numero !== solicitudActual.current) return;
        setResultado({
          estado: 'ok',
          coords: { lat: posicion.coords.latitude, lng: posicion.coords.longitude },
          error: null,
        });
      },
      (err) => {
        if (!montado.current || numero !== solicitudActual.current) return;
        if (err?.code === PERMISO_DENEGADO) setResultado(falla('denegado', 'DENEGADO'));
        else if (err?.code === TIEMPO_AGOTADO) setResultado(falla('error', 'TIMEOUT'));
        else setResultado(falla('error', 'POSICION'));
      },
      OPCIONES,
    );
  }, []);

  return { ...resultado, solicitar };
}
