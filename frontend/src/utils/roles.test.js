import { describe, expect, it } from 'vitest';
import { ROLES, rutaInicio, volverSeguro } from './roles';

describe('rutaInicio', () => {
  it.each([
    ['SUPER_ADMIN', '/superadmin/clinicas'],
    ['ADMIN_CLINICA', '/panel/agenda'],
    ['VETERINARIO', '/panel/agenda'],
    ['CLIENTE', '/cuenta/citas'],
    ['EDITOR_CONTENIDO', '/superadmin/destacados'],
  ])('%s -> %s', (rol, ruta) => {
    expect(rutaInicio({ rol })).toBe(ruta);
  });

  it('sin usuario o con rol desconocido va al buscador', () => {
    expect(rutaInicio(null)).toBe('/');
    expect(rutaInicio(undefined)).toBe('/');
    expect(rutaInicio({ rol: 'OTRO' })).toBe('/');
  });

  it('ROLES expone los cinco roles del backend', () => {
    expect(Object.values(ROLES).sort()).toEqual(['ADMIN_CLINICA', 'CLIENTE', 'EDITOR_CONTENIDO', 'SUPER_ADMIN', 'VETERINARIO']);
  });
});

describe('volverSeguro', () => {
  it('acepta rutas internas (con query y hash)', () => {
    expect(volverSeguro('/c/patitas-felices/reservar')).toBe('/c/patitas-felices/reservar');
    expect(volverSeguro('/panel/citas?estado=PENDIENTE#a')).toBe('/panel/citas?estado=PENDIENTE#a');
    expect(volverSeguro('/')).toBe('/');
  });

  it.each([
    ['//evil.com'],
    ['///evil.com'],
    ['/\\evil.com'],
    ['https://evil.com'],
    ['javascript:alert(1)'],
    ['evil.com'],
    ['/ruta\twith-tab'],
    ['/ruta\nsalto'],
    [''],
    [null],
    [undefined],
    [42],
  ])('rechaza %j', (valor) => {
    expect(volverSeguro(valor)).toBeNull();
  });
});
