jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Cabeceras de seguridad (helmet) y X-Request-Id sobre la app completa:
//   - respuesta JSON: CSP estricta, nosniff, HSTS, COOP/CORP, sin X-Powered-By,
//   - logo público: conserva SUS cabeceras (CSP sandbox, CORP cross-origin...) y ninguna sale duplicada,
//   - Swagger UI (/api/docs): CSP más laxa solo ahí, y la página y sus recursos se siguen sirviendo,
//   - X-Request-Id: id generado (o el entrante si es seguro).

const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarError } = require('../helpers/http');
const { crearEscenario } = require('../helpers/escenario');
const { PNG_VALIDO } = require('../helpers/imagenes');
const { obtenerAlmacen } = require('../../src/storage');

const almacen = obtenerAlmacen();
let esc;
beforeEach(() => {
  db.$reset();
  almacen.vaciar();
  esc = crearEscenario(db);
});

/** Veces que aparece una cabecera en la respuesta REAL (supertest junta los duplicados con ", ": hay que mirar rawHeaders). */
function apariciones(res, nombre) {
  const crudas = res.res.rawHeaders;
  let n = 0;
  for (let i = 0; i < crudas.length; i += 2) if (crudas[i].toLowerCase() === nombre.toLowerCase()) n += 1;
  return n;
}

async function dejarLogo(clinica) {
  const clave = await almacen.guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });
  await db.clinica.updateMany({ where: { id: clinica.id }, data: { logoClave: clave } });
}

describe('respuesta JSON de la API', () => {
  it('lleva las cabeceras de helmet con una CSP estricta', async () => {
    const res = await api().get('/api/health');

    expect(res.status).toBe(200);
    expect(res.headers['content-security-policy']).toBe("default-src 'none';frame-ancestors 'none';base-uri 'none';form-action 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toMatch(/^max-age=\d+/);
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-dns-prefetch-control']).toBe('off');
    expect(res.headers['x-permitted-cross-domain-policies']).toBe('none');
  });

  it('no revela la tecnología: no hay X-Powered-By', async () => {
    const res = await api().get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('las cabeceras también salen en las respuestas de error (404 de ruta y 401)', async () => {
    const noExiste = await api().get('/api/no-existe');
    esperarError(noExiste, 404, 'RUTA_NO_ENCONTRADA');
    expect(noExiste.headers['x-content-type-options']).toBe('nosniff');
    expect(noExiste.headers['content-security-policy']).toContain("default-src 'none'");

    const sinToken = await api().get('/api/auth/me');
    esperarError(sinToken, 401, 'TOKEN_INVALIDO');
    expect(sinToken.headers['x-content-type-options']).toBe('nosniff');
    expect(sinToken.headers['x-powered-by']).toBeUndefined();
  });

  it('ninguna cabecera de seguridad sale duplicada', async () => {
    const res = await api().get('/api/health');
    for (const nombre of [
      'Content-Security-Policy',
      'X-Content-Type-Options',
      'Strict-Transport-Security',
      'Cross-Origin-Opener-Policy',
      'Cross-Origin-Resource-Policy',
      'X-Frame-Options',
      'Referrer-Policy',
    ]) {
      expect({ nombre, veces: apariciones(res, nombre) }).toEqual({ nombre, veces: 1 });
    }
  });

  it('CORS sigue funcionando junto a helmet (el origen permitido recibe Access-Control-Allow-Origin)', async () => {
    const res = await api().get('/api/health').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-expose-headers']).toBe('Retry-After,X-Request-Id');
  });
});

describe('logo público: sus cabeceras propias no se pisan ni se duplican', () => {
  async function pedirLogo() {
    await dejarLogo(esc.clinicas.A);
    const res = await api().get(`/api/public/clinicas/${esc.clinicas.A.id}/logo`);
    expect(res.status).toBe(200);
    return res;
  }

  it('conserva la CSP del logo (default-src none; sandbox) y no la de helmet', async () => {
    const res = await pedirLogo();
    expect(res.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
    expect(apariciones(res, 'Content-Security-Policy')).toBe(1);
  });

  it('conserva Cross-Origin-Resource-Policy: cross-origin (el frontend de desarrollo está en otro puerto)', async () => {
    const res = await pedirLogo();
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(apariciones(res, 'Cross-Origin-Resource-Policy')).toBe(1);
  });

  it('nosniff una sola vez y el resto de sus cabeceras intactas', async () => {
    const res = await pedirLogo();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(apariciones(res, 'X-Content-Type-Options')).toBe(1);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['content-disposition']).toBe('inline; filename="logo.png"');
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('las demás cabeceras de helmet también están y sin duplicar', async () => {
    const res = await pedirLogo();
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
    for (const nombre of ['Strict-Transport-Security', 'Cross-Origin-Opener-Policy', 'X-Frame-Options', 'Referrer-Policy']) {
      expect({ nombre, veces: apariciones(res, nombre) }).toEqual({ nombre, veces: 1 });
    }
  });

  it('un logo inexistente (404 JSON) lleva la CSP estricta de la API, no la del binario', async () => {
    const res = await api().get(`/api/public/clinicas/${esc.clinicas.B.id}/logo`);
    esperarError(res, 404, 'LOGO_NO_ENCONTRADO');
    expect(res.headers['content-security-policy']).toContain("default-src 'none';frame-ancestors 'none'");
    expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
  });
});

describe('Swagger UI (/api/docs): sigue funcionando con su CSP más laxa', () => {
  it('GET /api/docs/ responde 200 HTML con una CSP que permite sus scripts, estilos e imágenes (solo en esa ruta)', async () => {
    const res = await api().get('/api/docs/');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    const csp = res.headers['content-security-policy'];
    expect(apariciones(res, 'Content-Security-Policy')).toBe(1);
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain('img-src');
    expect(csp).toContain('data:');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("default-src 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('GET /api/docs (sin barra) redirige a /api/docs/ y mantiene las cabeceras', async () => {
    const res = await api().get('/api/docs');
    expect([200, 301, 302]).toContain(res.status);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('sirve los recursos que referencia la página (scripts y estilos) con 200 y el tipo correcto', async () => {
    const pagina = await api().get('/api/docs/');
    const recursos = [...pagina.text.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => m[1]);
    expect(recursos.length).toBeGreaterThanOrEqual(3);
    expect(recursos.some((r) => r.endsWith('swagger-ui-bundle.js'))).toBe(true);
    expect(recursos.some((r) => r.endsWith('swagger-ui.css'))).toBe(true);

    for (const recurso of recursos) {
      const url = new URL(recurso, 'http://localhost/api/docs/').pathname;
      const res = await api().get(url);
      expect({ url, status: res.status }).toEqual({ url, status: 200 });
      expect(res.headers['content-type']).toMatch(recurso.endsWith('.css') ? /text\/css/ : /javascript/);
    }
  });

  it('GET /api/docs.json (el spec) lleva la CSP ESTRICTA, no la de Swagger UI', async () => {
    const res = await api().get('/api/docs.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('la CSP laxa no se aplica a la API: /api/servicios sigue con default-src none', async () => {
    const res = await api().get('/api/servicios');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['content-security-policy']).not.toContain("'unsafe-inline'");
  });
});

describe('X-Request-Id', () => {
  it('cada respuesta trae un id nuevo (UUID) y distinto', async () => {
    const a = await api().get('/api/health');
    const b = await api().get('/api/health');
    expect(a.headers['x-request-id']).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a.headers['x-request-id']).not.toBe(b.headers['x-request-id']);
  });

  it('respeta el X-Request-Id entrante si es corto y de caracteres seguros', async () => {
    const res = await api().get('/api/health').set('X-Request-Id', 'traza-123_ABC.4');
    expect(res.headers['x-request-id']).toBe('traza-123_ABC.4');
  });

  it.each([
    ['con espacios y símbolos', 'hola mundo;<script>'],
    ['demasiado largo', 'a'.repeat(65)],
    ['vacío', ''],
  ])('ignora un X-Request-Id entrante %s y genera uno propio', async (_nombre, valor) => {
    const res = await api().get('/api/health').set('X-Request-Id', valor);
    expect(res.headers['x-request-id']).not.toBe(valor);
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});
