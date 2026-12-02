/*
 * Ciudades para la ubicación manual del buscador (plan B cuando se deniega la geolocalización).
 * Coordenadas del centro de cada ciudad.
 */

export const CIUDADES = Object.freeze([
  { id: 'lima', nombre: 'Lima', lat: -12.0464, lng: -77.0428 },
  { id: 'cusco', nombre: 'Cusco', lat: -13.532, lng: -71.9675 },
  { id: 'arequipa', nombre: 'Arequipa', lat: -16.409, lng: -71.5375 },
  { id: 'trujillo', nombre: 'Trujillo', lat: -8.1116, lng: -79.0288 },
]);

/** Ciudad por su `id` (p. ej. el valor de un Select) o `undefined`. */
export const ciudadPorId = (id) => CIUDADES.find((c) => c.id === id);
