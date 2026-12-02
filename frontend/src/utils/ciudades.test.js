import { describe, expect, it } from 'vitest';
import { CIUDADES, ciudadPorId } from './ciudades';

describe('ciudades', () => {
  it('incluye Lima, Cusco, Arequipa y Trujillo con coordenadas válidas', () => {
    expect(CIUDADES.map((c) => c.nombre)).toEqual(['Lima', 'Cusco', 'Arequipa', 'Trujillo']);
    for (const c of CIUDADES) {
      expect(c.lat).toBeGreaterThanOrEqual(-90);
      expect(c.lat).toBeLessThanOrEqual(0); // Perú está en el hemisferio sur
      expect(c.lng).toBeGreaterThanOrEqual(-82);
      expect(c.lng).toBeLessThanOrEqual(-68);
    }
  });

  it('Lima y Cusco usan las coordenadas del plan', () => {
    expect(ciudadPorId('lima')).toMatchObject({ lat: -12.0464, lng: -77.0428 });
    expect(ciudadPorId('cusco')).toMatchObject({ lat: -13.532, lng: -71.9675 });
  });

  it('ciudadPorId devuelve undefined si no existe', () => {
    expect(ciudadPorId('narnia')).toBeUndefined();
  });
});
