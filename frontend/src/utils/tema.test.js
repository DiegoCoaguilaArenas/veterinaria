import { afterEach, describe, expect, it, vi } from 'vitest';
import { aplicarTema, colorContraste, hexToRgbChannels, logoDeClinica, urlHttpSegura } from './tema';

afterEach(() => {
  document.documentElement.removeAttribute('style');
});

describe('hexToRgbChannels', () => {
  it('convierte #RRGGBB y #RGB a canales "r g b"', () => {
    expect(hexToRgbChannels('#0f766e')).toBe('15 118 110');
    expect(hexToRgbChannels('#0F7')).toBe('0 255 119');
    expect(hexToRgbChannels('0F766E')).toBe('15 118 110');
  });

  it.each([[null], [undefined], [''], ['#12'], ['#GGGGGG'], [123]])('rechaza %j', (valor) => {
    expect(hexToRgbChannels(valor)).toBeNull();
  });
});

describe('colorContraste', () => {
  it('blanco sobre fondos oscuros y oscuro sobre fondos claros', () => {
    expect(colorContraste('15 118 110')).toBe('255 255 255'); // #0F766E
    expect(colorContraste('29 78 216')).toBe('255 255 255'); // #1D4ED8
    expect(colorContraste('245 158 11')).toBe('17 24 39'); // #F59E0B
    expect(colorContraste('255 255 255')).toBe('17 24 39');
  });
});

describe('urlHttpSegura', () => {
  it('solo acepta http(s)', () => {
    expect(urlHttpSegura('https://x.com/logo.png')).toBe('https://x.com/logo.png');
    expect(urlHttpSegura('javascript:alert(1)')).toBeNull();
    expect(urlHttpSegura('data:image/png;base64,AAA')).toBeNull();
    expect(urlHttpSegura('no es url')).toBeNull();
    expect(urlHttpSegura(null)).toBeNull();
  });
});

describe('urlHttpSegura: rutas relativas', () => {
  it('sigue rechazando URLs relativas (para resolverlas está logoDeClinica)', () => {
    expect(urlHttpSegura('/public/clinicas/x/logo')).toBeNull();
    expect(urlHttpSegura('//evil.test/logo.png')).toBeNull();
  });
});

describe('logoDeClinica', () => {
  const RUTA = '/public/clinicas/3f1d1e1c-8d0e-4f6e-9d57-0d7c4f2b9a11/logo?v=0a1b2c3d';
  const origen = window.location.origin;

  it('con base relativa (/api) resuelve contra el origen de la página', () => {
    expect(logoDeClinica({ logoArchivoUrl: RUTA }, '/api')).toBe(`${origen}/api${RUTA}`);
  });

  it('con base absoluta usa esa base', () => {
    expect(logoDeClinica({ logoArchivoUrl: RUTA }, 'http://localhost:3000/api')).toBe(`http://localhost:3000/api${RUTA}`);
    expect(logoDeClinica({ logoArchivoUrl: RUTA }, 'https://api.vetsaas.test/api')).toBe(`https://api.vetsaas.test/api${RUTA}`);
  });

  it('no duplica barras si la base termina en / o hay varias', () => {
    expect(logoDeClinica({ logoArchivoUrl: RUTA }, 'http://localhost:3000/api/')).toBe(`http://localhost:3000/api${RUTA}`);
    expect(logoDeClinica({ logoArchivoUrl: RUTA }, '/api//')).toBe(`${origen}/api${RUTA}`);
  });

  it('por defecto toma VITE_API_URL', () => {
    vi.stubEnv('VITE_API_URL', 'https://api.demo.test/api');
    try {
      expect(logoDeClinica({ logoArchivoUrl: RUTA })).toBe(`https://api.demo.test/api${RUTA}`);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('el logo subido tiene prioridad sobre la URL externa', () => {
    const clinica = { logoArchivoUrl: RUTA, logoUrl: 'https://cdn.test/logo.png' };
    expect(logoDeClinica(clinica, '/api')).toBe(`${origen}/api${RUTA}`);
  });

  it('sin logo subido usa logoUrl si es http(s)', () => {
    expect(logoDeClinica({ logoArchivoUrl: null, logoUrl: 'https://cdn.test/logo.png' }, '/api')).toBe('https://cdn.test/logo.png');
  });

  it('sin ningún logo, o con una URL insegura, devuelve null', () => {
    expect(logoDeClinica({ logoArchivoUrl: null, logoUrl: null }, '/api')).toBeNull();
    expect(logoDeClinica({}, '/api')).toBeNull();
    expect(logoDeClinica(null, '/api')).toBeNull();
    expect(logoDeClinica(undefined, '/api')).toBeNull();
    expect(logoDeClinica({ logoUrl: 'javascript:alert(1)' }, '/api')).toBeNull();
    expect(logoDeClinica({ logoUrl: '/relativa/logo.png' }, '/api')).toBeNull();
    expect(logoDeClinica({ logoUrl: 'data:image/png;base64,AAA' }, '/api')).toBeNull();
  });

  it('una ruta que no es relativa a la API (protocolo, //host, sin /) no se usa; cae a logoUrl', () => {
    expect(logoDeClinica({ logoArchivoUrl: '//evil.test/x.png' }, '/api')).toBeNull();
    expect(logoDeClinica({ logoArchivoUrl: 'javascript:alert(1)' }, '/api')).toBeNull();
    expect(logoDeClinica({ logoArchivoUrl: 'public/x' }, '/api')).toBeNull();
    expect(logoDeClinica({ logoArchivoUrl: '//evil.test/x.png', logoUrl: 'https://cdn.test/l.png' }, '/api')).toBe('https://cdn.test/l.png');
  });

  it('una base inválida no lanza: cae a logoUrl', () => {
    expect(logoDeClinica({ logoArchivoUrl: RUTA, logoUrl: 'https://cdn.test/l.png' }, 'http://[::1')).toBe('https://cdn.test/l.png');
  });
});

describe('aplicarTema: favicon', () => {
  const RUTA = '/public/clinicas/3f1d1e1c-8d0e-4f6e-9d57-0d7c4f2b9a11/logo?v=0a1b2c3d';
  afterEach(() => {
    document.head.querySelectorAll('link[rel~="icon"]').forEach((l) => l.remove());
    vi.unstubAllEnvs();
  });

  it('usa el logo subido (absoluto) y lo restaura al deshacer', () => {
    vi.stubEnv('VITE_API_URL', 'http://localhost:3000/api');
    const restaurar = aplicarTema({ nombre: 'Patitas', logoArchivoUrl: RUTA, logoUrl: 'https://cdn.test/otro.png' });
    expect(document.querySelector('link[rel~="icon"]').getAttribute('href')).toBe(`http://localhost:3000/api${RUTA}`);
    restaurar();
    expect(document.querySelector('link[rel~="icon"]')).toBeNull();
  });

  it('sin logo subido usa logoUrl; con una URL insegura no toca el favicon', () => {
    aplicarTema({ logoUrl: 'https://cdn.test/logo.png' });
    expect(document.querySelector('link[rel~="icon"]').getAttribute('href')).toBe('https://cdn.test/logo.png');
    document.head.querySelectorAll('link[rel~="icon"]').forEach((l) => l.remove());

    aplicarTema({ logoUrl: 'javascript:alert(1)' });
    expect(document.querySelector('link[rel~="icon"]')).toBeNull();
  });
});

describe('aplicarTema', () => {
  const valor = (nombre) => document.documentElement.style.getPropertyValue(nombre);

  it('fija las variables de la clínica, incluido el color sobre el secundario, y las restaura', () => {
    const restaurar = aplicarTema({ nombre: 'Patitas', colorPrimario: '#0F766E', colorSecundario: '#F59E0B' });
    expect(valor('--color-primary')).toBe('15 118 110');
    expect(valor('--color-on-primary')).toBe('255 255 255');
    expect(valor('--color-secondary')).toBe('245 158 11');
    expect(valor('--color-on-secondary')).toBe('17 24 39');

    restaurar();
    for (const v of ['--color-primary', '--color-on-primary', '--color-secondary', '--color-on-secondary']) {
      expect(valor(v)).toBe('');
    }
  });

  it('sin clínica deja el tema por defecto', () => {
    aplicarTema(null);
    expect(valor('--color-primary')).toBe('');
    expect(valor('--color-on-secondary')).toBe('');
  });

  it('un color inválido no se aplica', () => {
    aplicarTema({ colorPrimario: 'rojo', colorSecundario: '#12' });
    expect(valor('--color-primary')).toBe('');
    expect(valor('--color-secondary')).toBe('');
  });
});
