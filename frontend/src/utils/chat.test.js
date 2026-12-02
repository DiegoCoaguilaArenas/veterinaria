import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_MENSAJES,
  MAX_TEXTO_CHAT,
  MSG_CLINICA_SUSPENDIDA,
  MSG_SESION_EXPIRADA,
  esRutaInterna,
  mensajeErrorChat,
  nuevoIdMensaje,
  urlSocketChat,
} from './chat';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('constantes', () => {
  it('coinciden con los límites del plan', () => {
    expect(MAX_TEXTO_CHAT).toBe(500);
    expect(MAX_MENSAJES).toBe(100);
  });
});

describe('esRutaInterna', () => {
  it.each(['/', '/cuenta/citas', '/c/patitas-felices/reservar', '/panel/password', '/a_b-c/1'])('acepta %s', (ruta) => {
    expect(esRutaInterna(ruta)).toBe(true);
  });

  it.each([
    '//evil.com',
    'https://evil.com',
    'javascript:alert(1)',
    '/\\evil.com',
    '/a?x=1',
    '/a#b',
    '/a b',
    '/%2e%2e',
    '/<script>',
    'cuenta/citas',
    '',
    null,
    undefined,
    42,
  ])('rechaza %s', (ruta) => {
    expect(esRutaInterna(ruta)).toBe(false);
  });
});

describe('nuevoIdMensaje', () => {
  const VALIDO = /^[A-Za-z0-9_-]{1,64}$/;

  it('con crypto.randomUUID: id válido y distinto cada vez', () => {
    const a = nuevoIdMensaje();
    const b = nuevoIdMensaje();
    expect(a).toMatch(VALIDO);
    expect(a).not.toBe(b);
  });

  it('sin crypto usa un respaldo válido y único', () => {
    vi.stubGlobal('crypto', undefined);
    const ids = new Set(Array.from({ length: 50 }, () => nuevoIdMensaje()));
    expect(ids.size).toBe(50);
    ids.forEach((id) => expect(id).toMatch(VALIDO));
  });

  it('con crypto sin randomUUID también usa el respaldo', () => {
    vi.stubGlobal('crypto', {});
    expect(nuevoIdMensaje()).toMatch(VALIDO);
  });
});

describe('urlSocketChat', () => {
  it('usa el origen de la API (sin /api) y añade /chat', () => {
    expect(urlSocketChat('http://localhost:3000/api')).toBe('http://localhost:3000/chat');
    expect(urlSocketChat('https://api.vetsaas.test/api/v1')).toBe('https://api.vetsaas.test/chat');
  });

  it('una URL relativa se resuelve contra el origen de la página', () => {
    expect(urlSocketChat('/api')).toBe(`${window.location.origin}/chat`);
  });

  it('por defecto toma VITE_API_URL', () => {
    vi.stubEnv('VITE_API_URL', 'https://api.demo.test/api');
    expect(urlSocketChat()).toBe('https://api.demo.test/chat');
  });
});

describe('mensajeErrorChat', () => {
  it.each([
    ['TOKEN_INVALIDO', MSG_SESION_EXPIRADA],
    ['CLINICA_SUSPENDIDA', MSG_CLINICA_SUSPENDIDA],
    ['USUARIO_INACTIVO', /desactivada/],
    ['CLINICA_NO_ENCONTRADA', /ya no está disponible/],
    ['VALIDATION_ERROR', /entre 1 y 500/],
    ['DEMASIADOS_MENSAJES', /demasiados mensajes/],
    ['DEMASIADAS_CONEXIONES', /pestañas/],
    ['ERROR_INTERNO', /problema/],
    ['TIMEOUT', /tardó demasiado/],
    ['SIN_RED', /conexión/],
  ])('%s -> mensaje en español', (code, esperado) => {
    const texto = mensajeErrorChat(code);
    if (typeof esperado === 'string') expect(texto).toBe(esperado);
    else expect(texto).toMatch(esperado);
  });

  it('un código desconocido (o heredado de Object.prototype) usa el mensaje por defecto', () => {
    const defecto = mensajeErrorChat('NO_EXISTE');
    expect(defecto).toMatch(/No pudimos atender/);
    expect(mensajeErrorChat(undefined)).toBe(defecto);
    expect(mensajeErrorChat('toString')).toBe(defecto);
  });

  it('DEMASIADOS_MENSAJES añade la espera con reintentarEnSeg (redondeada hacia arriba)', () => {
    expect(mensajeErrorChat('DEMASIADOS_MENSAJES', { reintentarEnSeg: 30 })).toMatch(/en 30 segundos\.$/);
    expect(mensajeErrorChat('DEMASIADOS_MENSAJES', { reintentarEnSeg: 1 })).toMatch(/en 1 segundo\.$/);
    expect(mensajeErrorChat('DEMASIADOS_MENSAJES', { reintentarEnSeg: 0.2 })).toMatch(/en 1 segundo\.$/);
    expect(mensajeErrorChat('DEMASIADOS_MENSAJES', { reintentarEnSeg: 'x' })).not.toMatch(/segundo/);
    expect(mensajeErrorChat('DEMASIADOS_MENSAJES', null)).not.toMatch(/segundo/);
  });

  it('los detalles no cambian los demás códigos', () => {
    expect(mensajeErrorChat('ERROR_INTERNO', { reintentarEnSeg: 30 })).toBe(mensajeErrorChat('ERROR_INTERNO'));
  });
});
