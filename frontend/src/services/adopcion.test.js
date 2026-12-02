import MockAdapter from 'axios-mock-adapter';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import api from './api';
import * as adopcionService from './adopcionService';
import * as solicitudService from './solicitudAdopcionService';

/*
 * Cada función de servicio debe usar la ruta, el método y el cuerpo REALES del backend
 * (backend/src/docs/openapi/rutas/adopciones.js y solicitudesAdopcion.js) y devolver el `data` del envelope.
 */

let mock;
const ID = '3f1d1e1c-8d0e-4f6e-9d57-0d7c4f2b9a11';
const FOTO = '9b2f6c3a-1d4e-4a8b-8c11-5e7f0a1b2c3d';

beforeEach(() => {
  mock = new MockAdapter(api);
});
afterEach(() => mock.restore());

const envelope = (data, meta) => [200, { success: true, data, message: 'OK', ...(meta ? { meta } : {}) }];
const ultima = () => mock.history[mock.history.length - 1];
const META = { total: 1, pagina: 1, limite: 12, paginas: 1 };

describe('adopcionService (público)', () => {
  it('listarAdopcionesPublicas: GET /public/adopciones con filtros y ubicación -> { data, meta }', async () => {
    mock.onGet('/public/adopciones').reply(...envelope([{ id: ID }], META));
    const r = await adopcionService.listarAdopcionesPublicas({ especie: 'PERRO', tamano: 'GRANDE', lat: -12.1, lng: -77, pagina: 1, limite: 12 });
    expect(r).toEqual({ data: [{ id: ID }], meta: META });
    expect(ultima().params).toEqual({ especie: 'PERRO', tamano: 'GRANDE', lat: -12.1, lng: -77, pagina: 1, limite: 12 });
  });

  it('acepta { signal } para cancelar', async () => {
    mock.onGet('/public/adopciones').reply(...envelope([], META));
    const controlador = new AbortController();
    await adopcionService.listarAdopcionesPublicas({}, { signal: controlador.signal });
    expect(ultima().signal).toBe(controlador.signal);
  });

  it('obtenerAdopcionPublica: GET /public/adopciones/:id', async () => {
    mock.onGet(`/public/adopciones/${ID}`).reply(...envelope({ id: ID, nombre: 'Rocky' }));
    expect(await adopcionService.obtenerAdopcionPublica(ID)).toEqual({ id: ID, nombre: 'Rocky' });
  });
});

describe('adopcionService (personal)', () => {
  it('listarAdopciones: GET /adopciones con estado, especie y paginación', async () => {
    mock.onGet('/adopciones').reply(...envelope([{ id: ID }], META));
    const r = await adopcionService.listarAdopciones({ estado: 'ADOPTADA', especie: 'GATO', pagina: 2, limite: 10 });
    expect(r.meta).toEqual(META);
    expect(ultima().params).toEqual({ estado: 'ADOPTADA', especie: 'GATO', pagina: 2, limite: 10 });
  });

  it('obtenerAdopcion: GET /adopciones/:id', async () => {
    mock.onGet(`/adopciones/${ID}`).reply(...envelope({ id: ID }));
    expect(await adopcionService.obtenerAdopcion(ID)).toEqual({ id: ID });
  });

  it('crearAdopcion: POST /adopciones con el payload tal cual (sin clinicaId ni estado)', async () => {
    mock.onPost('/adopciones').reply(201, { success: true, data: { id: ID } });
    const payload = { nombre: 'Rocky', especie: 'PERRO', sexo: 'MACHO', edadMeses: 30, tamano: 'MEDIANO', descripcion: 'Muy cariñoso con todos', vacunado: true, esterilizado: false };
    expect(await adopcionService.crearAdopcion(payload)).toEqual({ id: ID });
    expect(JSON.parse(ultima().data)).toEqual(payload);
  });

  it('actualizarAdopcion: PATCH /adopciones/:id (parcial; null borra un opcional)', async () => {
    mock.onPatch(`/adopciones/${ID}`).reply(...envelope({ id: ID }));
    await adopcionService.actualizarAdopcion(ID, { raza: null, estado: 'EN_PROCESO' });
    expect(JSON.parse(ultima().data)).toEqual({ raza: null, estado: 'EN_PROCESO' });
  });

  it('eliminarAdopcion: DELETE /adopciones/:id (204 sin cuerpo)', async () => {
    mock.onDelete(`/adopciones/${ID}`).reply(204);
    await expect(adopcionService.eliminarAdopcion(ID)).resolves.toBeUndefined();
  });

  it('subirFotoAdopcion: POST multipart con UN archivo en el campo «foto»', async () => {
    mock.onPost(`/adopciones/${ID}/fotos`).reply(...envelope({ id: ID, fotos: [{ id: FOTO }] }));
    const archivo = new File([new Uint8Array([1, 2, 3])], 'rocky.png', { type: 'image/png' });
    const r = await adopcionService.subirFotoAdopcion(ID, archivo);
    expect(r.fotos).toHaveLength(1);
    const cuerpo = ultima().data;
    expect(cuerpo).toBeInstanceOf(FormData);
    expect(Array.from(cuerpo.keys())).toEqual(['foto']);
    expect(cuerpo.get('foto').name).toBe('rocky.png');
  });

  it('eliminarFotoAdopcion: DELETE /adopciones/:id/fotos/:fotoId -> mascota', async () => {
    mock.onDelete(`/adopciones/${ID}/fotos/${FOTO}`).reply(...envelope({ id: ID, fotos: [] }));
    expect(await adopcionService.eliminarFotoAdopcion(ID, FOTO)).toEqual({ id: ID, fotos: [] });
  });

  it('ordenarFotosAdopcion: PUT /adopciones/:id/fotos/orden con { fotoIds } (el primero es la portada)', async () => {
    mock.onPut(`/adopciones/${ID}/fotos/orden`).reply(...envelope({ id: ID }));
    await adopcionService.ordenarFotosAdopcion(ID, [FOTO, 'otra']);
    expect(JSON.parse(ultima().data)).toEqual({ fotoIds: [FOTO, 'otra'] });
  });
});

describe('solicitudAdopcionService', () => {
  it('crearSolicitudAdopcion: POST /adopciones/:id/solicitudes con { mensaje, telefonoContacto? }', async () => {
    mock.onPost(`/adopciones/${ID}/solicitudes`).reply(201, { success: true, data: { id: 's1', estado: 'PENDIENTE' } });
    const payload = { mensaje: 'Tengo experiencia con perros', telefonoContacto: '999 111 222' };
    expect(await solicitudService.crearSolicitudAdopcion(ID, payload)).toEqual({ id: 's1', estado: 'PENDIENTE' });
    expect(JSON.parse(ultima().data)).toEqual(payload);
  });

  it('listarSolicitudesAdopcion: GET /solicitudes-adopcion -> { data, meta }', async () => {
    mock.onGet('/solicitudes-adopcion').reply(...envelope([{ id: 's1' }], META));
    const r = await solicitudService.listarSolicitudesAdopcion({ estado: 'PENDIENTE', pagina: 1, limite: 10 });
    expect(r).toEqual({ data: [{ id: 's1' }], meta: META });
    expect(ultima().params).toEqual({ estado: 'PENDIENTE', pagina: 1, limite: 10 });
  });

  it('resumenSolicitudesAdopcion: GET /solicitudes-adopcion/resumen', async () => {
    mock.onGet('/solicitudes-adopcion/resumen').reply(...envelope({ pendientes: 3, noLeidas: 2 }));
    expect(await solicitudService.resumenSolicitudesAdopcion()).toEqual({ pendientes: 3, noLeidas: 2 });
  });

  it('marcarSolicitudAdopcionLeida: PATCH /solicitudes-adopcion/:id/leida sin cuerpo', async () => {
    mock.onPatch('/solicitudes-adopcion/s1/leida').reply(...envelope({ id: 's1', leida: true }));
    expect(await solicitudService.marcarSolicitudAdopcionLeida('s1')).toEqual({ id: 's1', leida: true });
    expect(ultima().data).toBeUndefined();
  });

  it.each([
    ['aprobarSolicitudAdopcion', ['s1'], { estado: 'APROBADA' }],
    ['rechazarSolicitudAdopcion', ['s1', 'Ya hay otra familia'], { estado: 'RECHAZADA', motivoRechazo: 'Ya hay otra familia' }],
    ['cancelarSolicitudAdopcion', ['s1'], { estado: 'CANCELADA' }],
  ])('%s envía el estado correcto a PATCH /solicitudes-adopcion/:id/estado', async (nombre, args, cuerpo) => {
    mock.onPatch('/solicitudes-adopcion/s1/estado').reply(...envelope({ id: 's1' }));
    await solicitudService[nombre](...args);
    expect(JSON.parse(ultima().data)).toEqual(cuerpo);
  });
});
