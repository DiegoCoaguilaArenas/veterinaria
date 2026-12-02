import axios from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api, {
  clearSession,
  detallesPorCampo,
  extraerError,
  getToken,
  onErrorSesion,
  onSesionExpirada,
  setToken,
  unwrap,
  unwrapConMeta,
} from './api';

const mock = new MockAdapter(api);
let alErrorSesion;
let darDeBaja;

beforeEach(() => {
  mock.reset();
  clearSession();
  alErrorSesion = vi.fn();
  darDeBaja = onErrorSesion(alErrorSesion);
});

afterEach(() => {
  darDeBaja();
  vi.restoreAllMocks();
  clearSession();
});

describe('interceptor de petición', () => {
  it('adjunta Authorization: Bearer cuando hay token', async () => {
    setToken('abc.def.ghi');
    mock.onGet('/citas').reply((config) => [200, { data: config.headers.Authorization }]);
    const respuesta = await api.get('/citas');
    expect(unwrap(respuesta)).toBe('Bearer abc.def.ghi');
  });

  it('no envía Authorization sin sesión', async () => {
    mock.onGet('/public/clinicas/x').reply((config) => [200, { data: config.headers.Authorization ?? null }]);
    expect(unwrap(await api.get('/public/clinicas/x'))).toBeNull();
  });
});

describe('interceptor de petición: FormData', () => {
  it('quita un Content-Type fijado de antemano para que el navegador ponga el boundary', async () => {
    mock.onPost('/subir').reply((config) => [200, { data: { tipo: config.headers.get?.('Content-Type') ?? null } }]);
    const formulario = new FormData();
    formulario.append('logo', new Blob(['x'], { type: 'image/png' }), 'l.png');

    const respuesta = await api.post('/subir', formulario, { headers: { 'Content-Type': 'application/json' } });
    expect(unwrap(respuesta).tipo ?? '').not.toMatch(/application\/json/);
  });

  it('no toca el Content-Type de las peticiones JSON', async () => {
    mock.onPost('/json').reply((config) => [200, { data: config.headers.get('Content-Type') }]);
    expect(unwrap(await api.post('/json', { a: 1 }))).toMatch(/application\/json/);
  });
});

describe('interceptor de respuesta: sesión', () => {
  it('401 con sesión: limpia el token y avisa con motivo EXPIRADA', async () => {
    setToken('tok');
    mock.onGet('/citas').reply(401, { success: false, error: { code: 'TOKEN_INVALIDO' } });
    await expect(api.get('/citas')).rejects.toBeTruthy();
    expect(getToken()).toBeNull();
    expect(alErrorSesion).toHaveBeenCalledTimes(1);
    expect(alErrorSesion).toHaveBeenCalledWith({ motivo: 'EXPIRADA' });
  });

  it('401 en /auth/login (credenciales erróneas) no cierra sesión ni avisa', async () => {
    setToken('tok');
    mock.onPost('/auth/login').reply(401, { success: false, error: { code: 'CREDENCIALES_INVALIDAS' } });
    await expect(api.post('/auth/login', {})).rejects.toBeTruthy();
    expect(getToken()).toBe('tok');
    expect(alErrorSesion).not.toHaveBeenCalled();
  });

  it('401 sin token no avisa (no había sesión que expirar)', async () => {
    mock.onGet('/citas').reply(401, {});
    await expect(api.get('/citas')).rejects.toBeTruthy();
    expect(alErrorSesion).not.toHaveBeenCalled();
  });

  it('403 CLINICA_SUSPENDIDA: limpia la sesión y avisa con motivo SUSPENDIDA', async () => {
    setToken('tok');
    mock.onGet('/servicios').reply(403, { success: false, error: { code: 'CLINICA_SUSPENDIDA' } });
    await expect(api.get('/servicios')).rejects.toBeTruthy();
    expect(getToken()).toBeNull();
    expect(alErrorSesion).toHaveBeenCalledWith({ motivo: 'SUSPENDIDA' });
  });

  it('403 con otro código (rol no permitido) no toca la sesión', async () => {
    setToken('tok');
    mock.onGet('/servicios').reply(403, { success: false, error: { code: 'ROL_NO_PERMITIDO' } });
    await expect(api.get('/servicios')).rejects.toBeTruthy();
    expect(getToken()).toBe('tok');
    expect(alErrorSesion).not.toHaveBeenCalled();
  });

  it('onSesionExpirada es un alias de onErrorSesion y la baja deja de avisar', async () => {
    const otro = vi.fn();
    const baja = onSesionExpirada(otro);
    setToken('tok');
    mock.onGet('/citas').reply(401, {});
    await expect(api.get('/citas')).rejects.toBeTruthy();
    expect(otro).toHaveBeenCalledWith({ motivo: 'EXPIRADA' });

    baja();
    otro.mockClear();
    setToken('tok');
    await expect(api.get('/citas')).rejects.toBeTruthy();
    expect(otro).not.toHaveBeenCalled();
  });
});

describe('almacenamiento del token', () => {
  it('guarda y borra el token en localStorage', () => {
    setToken('x.y.z');
    expect(window.localStorage.getItem('vetsaas_token')).toBe('x.y.z');
    setToken(null);
    expect(window.localStorage.getItem('vetsaas_token')).toBeNull();
  });

  it('si localStorage lanza, la sesión se mantiene en memoria', () => {
    const lanzar = () => {
      throw new Error('bloqueado');
    };
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(lanzar);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(lanzar);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(lanzar);
    setToken('en-memoria');
    expect(getToken()).toBe('en-memoria');
    setToken(null);
    expect(getToken()).toBeNull();
  });
});

describe('unwrap y unwrapConMeta', () => {
  it('extraen data (y meta) del envelope', () => {
    const r = { data: { success: true, data: [1, 2], meta: { total: 2 } } };
    expect(unwrap(r)).toEqual([1, 2]);
    expect(unwrapConMeta(r)).toEqual({ data: [1, 2], meta: { total: 2 } });
  });

  it('en 204 (sin cuerpo) devuelven undefined', () => {
    expect(unwrap({ data: '' })).toBeUndefined();
    expect(unwrapConMeta({ data: '' })).toEqual({ data: undefined, meta: undefined });
  });
});

describe('extraerError', () => {
  it('normaliza el envelope de error del backend', async () => {
    mock.onPost('/citas').reply(409, {
      success: false,
      message: 'Ese horario ya está ocupado',
      error: { code: 'HORARIO_NO_DISPONIBLE', details: [{ campo: 'fechaHora', mensaje: 'ocupado' }] },
    });
    const error = await api.post('/citas', {}).catch((e) => extraerError(e));
    expect(error).toEqual({
      mensaje: 'Ese horario ya está ocupado',
      codigo: 'HORARIO_NO_DISPONIBLE',
      detalles: [{ campo: 'fechaHora', mensaje: 'ocupado' }],
      status: 409,
    });
  });

  it('usa un mensaje genérico por status si el cuerpo no es un envelope', async () => {
    mock.onGet('/x').reply(500, 'Internal Server Error');
    const error = await api.get('/x').catch((e) => extraerError(e));
    expect(error.codigo).toBe('HTTP_500');
    expect(error.mensaje).toMatch(/error interno/i);
    expect(error.status).toBe(500);
  });

  it('distingue timeout, falta de red y cancelación', async () => {
    mock.onGet('/lento').timeout();
    expect((await api.get('/lento').catch((e) => extraerError(e))).codigo).toBe('TIMEOUT');

    expect(extraerError({ request: {} }).codigo).toBe('SIN_RED');
    expect(extraerError(new axios.CanceledError('cancelado')).codigo).toBe('CANCELADO');
    expect(extraerError(new Error('boom'))).toMatchObject({ codigo: 'DESCONOCIDO', mensaje: 'boom' });
  });
});

describe('detallesPorCampo', () => {
  it('convierte details en { campo: mensaje } e ignora entradas sin campo', () => {
    expect(
      detallesPorCampo([
        { campo: 'email', mensaje: 'Correo inválido' },
        { campo: 'password', mensaje: 'Muy corta' },
        { mensaje: 'sin campo' },
      ]),
    ).toEqual({ email: 'Correo inválido', password: 'Muy corta' });
  });

  it('devuelve {} si details no es un arreglo', () => {
    expect(detallesPorCampo(null)).toEqual({});
    expect(detallesPorCampo({ campos: ['x'] })).toEqual({});
  });
});
