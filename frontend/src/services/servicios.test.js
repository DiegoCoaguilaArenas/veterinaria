import MockAdapter from 'axios-mock-adapter';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from './api';
import * as authService from './authService';
import * as citaService from './citaService';
import * as clinicaService from './clinicaService';
import * as mascotaService from './mascotaService';
import * as pacienteService from './pacienteService';
import * as servicioService from './servicioService';

/*
 * Cada función de servicio debe usar la ruta, el método y el cuerpo REALES del backend
 * (backend/src/docs/openapi/rutas/*) y devolver el `data` del envelope.
 */

let mock;
const ID = '3f1d1e1c-8d0e-4f6e-9d57-0d7c4f2b9a11';

beforeEach(() => {
  mock = new MockAdapter(api);
});

afterEach(() => {
  mock.restore();
});

const envelope = (data, meta) => [200, { success: true, data, message: 'OK', ...(meta ? { meta } : {}) }];
const ultima = () => mock.history[mock.history.length - 1];

describe('authService', () => {
  it('login: POST /auth/login con { email, password } -> { token, usuario }', async () => {
    mock.onPost('/auth/login').reply(200, { success: true, data: { token: 't', usuario: { id: 'u' } } });
    const r = await authService.login({ email: 'a@a.com', password: 'Demo1234', extra: 'ignorado' });
    expect(r).toEqual({ token: 't', usuario: { id: 'u' } });
    expect(JSON.parse(ultima().data)).toEqual({ email: 'a@a.com', password: 'Demo1234' });
  });

  it('registrar: POST /auth/register; el teléfono vacío no se envía', async () => {
    mock.onPost('/auth/register').reply(201, { success: true, data: { token: 't', usuario: {} } });
    await authService.registrar({ nombre: 'Ana', email: 'a@a.com', password: 'Demo1234', telefono: '' });
    expect(JSON.parse(ultima().data)).toEqual({ nombre: 'Ana', email: 'a@a.com', password: 'Demo1234' });

    await authService.registrar({ nombre: 'Ana', email: 'a@a.com', password: 'Demo1234', telefono: '999111222' });
    expect(JSON.parse(ultima().data).telefono).toBe('999111222');
  });

  it('obtenerPerfil: GET /auth/me', async () => {
    mock.onGet('/auth/me').reply(...envelope({ id: 'u1', rol: 'CLIENTE' }));
    expect(await authService.obtenerPerfil()).toEqual({ id: 'u1', rol: 'CLIENTE' });
  });
});

describe('mascotaService', () => {
  it('CRUD: rutas y métodos', async () => {
    mock.onGet('/mascotas').reply(...envelope([{ id: ID }]));
    mock.onGet(`/mascotas/${ID}`).reply(...envelope({ id: ID }));
    mock.onPost('/mascotas').reply(201, { success: true, data: { id: ID } });
    mock.onPut(`/mascotas/${ID}`).reply(...envelope({ id: ID }));
    mock.onDelete(`/mascotas/${ID}`).reply(204);

    expect(await mascotaService.listarMascotas()).toEqual([{ id: ID }]);
    expect(await mascotaService.obtenerMascota(ID)).toEqual({ id: ID });
    expect(await mascotaService.crearMascota({ nombre: 'Rex', especie: 'Perro' })).toEqual({ id: ID });
    await mascotaService.actualizarMascota(ID, { nombre: 'Rex', especie: 'Perro', raza: null, fechaNacimiento: null });
    expect(JSON.parse(ultima().data)).toEqual({ nombre: 'Rex', especie: 'Perro', raza: null, fechaNacimiento: null });
    expect(await mascotaService.eliminarMascota(ID)).toBeUndefined();
  });
});

describe('servicioService', () => {
  it('rutas y métodos del catálogo', async () => {
    mock.onGet('/servicios').reply((c) => [200, { data: [{ params: c.params }] }]);
    mock.onGet(`/servicios/${ID}`).reply(...envelope({ id: ID }));
    mock.onGet('/servicios/iconos').reply(...envelope(['Stethoscope']));
    mock.onPost('/servicios').reply(201, { data: { id: ID } });
    mock.onPut(`/servicios/${ID}`).reply(...envelope({ id: ID }));
    mock.onPatch(`/servicios/${ID}/estado`).reply(...envelope({ id: ID, activo: false }));
    mock.onDelete(`/servicios/${ID}`).reply(204);
    mock.onGet(`/public/clinicas/${ID}/servicios`).reply(...envelope([{ id: 's' }]));

    expect(await servicioService.listarServicios({ activo: true })).toEqual([{ params: { activo: true } }]);
    expect(await servicioService.obtenerServicio(ID)).toEqual({ id: ID });
    expect(await servicioService.listarIconos()).toEqual(['Stethoscope']);
    await servicioService.crearServicio({ nombre: 'X' });
    await servicioService.actualizarServicio(ID, { nombre: 'Y' });
    await servicioService.cambiarEstadoServicio(ID, false);
    expect(JSON.parse(ultima().data)).toEqual({ activo: false });
    await servicioService.eliminarServicio(ID);
    expect(await servicioService.listarServiciosPublicos(ID)).toEqual([{ id: 's' }]);
  });
});

describe('servicioService: etiqueta', () => {
  const cuerpoDe = () => JSON.parse(ultima().data);

  it('crearServicio envía SIEMPRE etiqueta (null si no se indica)', async () => {
    mock.onPost('/servicios').reply(201, { data: { id: ID } });
    await servicioService.crearServicio({ nombre: 'Consulta', nombreIcono: 'Stethoscope' });
    expect(cuerpoDe()).toEqual({ nombre: 'Consulta', nombreIcono: 'Stethoscope', etiqueta: null });

    await servicioService.crearServicio({ nombre: 'Consulta', nombreIcono: 'Stethoscope', etiqueta: 'CIRUGIA' });
    expect(cuerpoDe().etiqueta).toBe('CIRUGIA');
  });

  it('actualizarServicio (PUT que reemplaza todo) envía SIEMPRE etiqueta, también como null explícito', async () => {
    mock.onPut(`/servicios/${ID}`).reply(...envelope({ id: ID }));
    await servicioService.actualizarServicio(ID, { nombre: 'Y', nombreIcono: 'Scissors' });
    expect(cuerpoDe()).toHaveProperty('etiqueta', null);

    await servicioService.actualizarServicio(ID, { nombre: 'Y', nombreIcono: 'Scissors', etiqueta: null });
    expect(cuerpoDe()).toHaveProperty('etiqueta', null);

    await servicioService.actualizarServicio(ID, { nombre: 'Y', nombreIcono: 'Scissors', etiqueta: 'DERMATOLOGIA' });
    expect(cuerpoDe().etiqueta).toBe('DERMATOLOGIA');
  });

  it('una etiqueta vacía (select sin elegir) se envía como null; el resto del payload no se altera', async () => {
    mock.onPut(`/servicios/${ID}`).reply(...envelope({ id: ID }));
    await servicioService.actualizarServicio(ID, { nombre: 'Y', nombreIcono: 'Scissors', etiqueta: '', duracionMin: 45, precio: 80 });
    expect(cuerpoDe()).toEqual({ nombre: 'Y', nombreIcono: 'Scissors', etiqueta: null, duracionMin: 45, precio: 80 });
  });
});

describe('citaService', () => {
  it('listarCitas envía el rango y los filtros como query', async () => {
    mock.onGet('/citas').reply((c) => [200, { data: c.params }]);
    expect(await citaService.listarCitas({ desde: 'a', hasta: 'b', estado: 'PENDIENTE' })).toEqual({
      desde: 'a',
      hasta: 'b',
      estado: 'PENDIENTE',
    });
  });

  it('crearCita, obtenerCita y iniciarVirtual usan las rutas del backend', async () => {
    mock.onPost('/citas').reply(201, { data: { id: ID } });
    mock.onGet(`/citas/${ID}`).reply(...envelope({ id: ID }));
    mock.onPost(`/citas/${ID}/iniciar-virtual`).reply(...envelope({ id: ID, estado: 'EN_CURSO', linkReunion: 'https://meet.jit.si/x' }));

    expect(await citaService.crearCita({ servicioId: ID })).toEqual({ id: ID });
    expect(await citaService.obtenerCita(ID)).toEqual({ id: ID });
    expect((await citaService.iniciarVirtual(ID)).estado).toBe('EN_CURSO');
  });

  it('cambiarEstadoCita y cancelarCita hacen PATCH /citas/:id/estado', async () => {
    mock.onPatch(`/citas/${ID}/estado`).reply(...envelope({ id: ID }));

    await citaService.cambiarEstadoCita(ID, 'CONFIRMADA');
    expect(JSON.parse(ultima().data)).toEqual({ estado: 'CONFIRMADA' });

    await citaService.cancelarCita(ID, 'Ya no puedo ir');
    expect(JSON.parse(ultima().data)).toEqual({ estado: 'CANCELADA', motivoCancelacion: 'Ya no puedo ir' });

    await citaService.cancelarCita(ID);
    expect(JSON.parse(ultima().data)).toEqual({ estado: 'CANCELADA' });
  });
});

describe('citaService: solicitudes', () => {
  it('listarSolicitudes: GET /citas/solicitudes con filtros y devuelve { data, meta }', async () => {
    const item = {
      id: ID,
      estado: 'PENDIENTE',
      leida: false,
      enConflicto: false,
      vencida: false,
      cliente: { nombre: 'María', emailEnmascarado: 'c***@vetsaas.test' },
    };
    mock
      .onGet('/citas/solicitudes')
      .reply((c) => [200, { success: true, data: [{ ...item, q: c.params }], meta: { total: 1, limite: 200 } }]);

    const r = await citaService.listarSolicitudes({ veterinarioId: ID, incluirVencidas: true });
    expect(r.meta).toEqual({ total: 1, limite: 200 });
    expect(r.data[0]).toMatchObject({
      leida: false,
      enConflicto: false,
      vencida: false,
      cliente: { nombre: 'María', emailEnmascarado: 'c***@vetsaas.test' },
    });
    expect(r.data[0].q).toEqual({ veterinarioId: ID, incluirVencidas: true });
  });

  it('listarSolicitudes sin filtros no envía parámetros; incluirVencidas=false tampoco', async () => {
    mock.onGet('/citas/solicitudes').reply((c) => [200, { data: [], meta: { total: 0, limite: 200, params: c.params } }]);
    expect((await citaService.listarSolicitudes()).meta.params).toEqual({});
    expect((await citaService.listarSolicitudes({ incluirVencidas: false })).meta.params).toEqual({});
  });

  it('resumenSolicitudes: GET /citas/solicitudes/resumen -> { pendientes, noLeidas }', async () => {
    mock.onGet('/citas/solicitudes/resumen').reply(...envelope({ pendientes: 3, noLeidas: 2 }));
    expect(await citaService.resumenSolicitudes()).toEqual({ pendientes: 3, noLeidas: 2 });
  });

  it('marcarLeida: PATCH /citas/:id/leida sin cuerpo', async () => {
    mock.onPatch(`/citas/${ID}/leida`).reply(...envelope({ id: ID, leidaEn: '2026-11-20T10:00:00.000Z' }));
    expect((await citaService.marcarLeida(ID)).leidaEn).toBe('2026-11-20T10:00:00.000Z');
    expect(ultima().method).toBe('patch');
  });

  it('aceptarSolicitud: PATCH /citas/:id/estado con CONFIRMADA', async () => {
    mock.onPatch(`/citas/${ID}/estado`).reply(...envelope({ id: ID, estado: 'CONFIRMADA' }));
    expect((await citaService.aceptarSolicitud(ID)).estado).toBe('CONFIRMADA');
    expect(JSON.parse(ultima().data)).toEqual({ estado: 'CONFIRMADA' });
  });

  it('rechazarSolicitud: PATCH /citas/:id/estado con RECHAZADA y motivoRechazo recortado', async () => {
    mock
      .onPatch(`/citas/${ID}/estado`)
      .reply(...envelope({ id: ID, estado: 'RECHAZADA', motivoRechazo: 'Ese día no atendemos' }));
    const r = await citaService.rechazarSolicitud(ID, '  Ese día no atendemos  ');
    expect(r).toMatchObject({ estado: 'RECHAZADA', motivoRechazo: 'Ese día no atendemos' });
    expect(JSON.parse(ultima().data)).toEqual({ estado: 'RECHAZADA', motivoRechazo: 'Ese día no atendemos' });
  });

  it('un 409 de aceptarSolicitud llega como error (HORARIO_NO_DISPONIBLE)', async () => {
    mock
      .onPatch(`/citas/${ID}/estado`)
      .reply(409, { success: false, message: 'Horario ocupado', error: { code: 'HORARIO_NO_DISPONIBLE' } });
    await expect(citaService.aceptarSolicitud(ID)).rejects.toMatchObject({ response: { status: 409 } });
  });

  it('crearCita acepta veterinarioId opcional y todos los campos del backend, sin alterarlos', async () => {
    mock.onPost('/citas').reply(201, { data: { id: ID, estado: 'CONFIRMADA', origen: 'CLINICA' } });
    const completo = {
      veterinarioId: ID,
      mascotaId: ID,
      servicioId: ID,
      fechaHora: '2026-11-24T10:00:00-05:00',
      modalidad: 'VIRTUAL',
      motivo: 'Control',
    };
    await citaService.crearCita(completo);
    expect(JSON.parse(ultima().data)).toEqual(completo);

    // El veterinario agenda para sí mismo: sin clinicaId ni veterinarioId.
    await citaService.crearCita({ mascotaId: ID, servicioId: ID, fechaHora: '2026-11-25T09:00:00-05:00' });
    expect(JSON.parse(ultima().data)).toEqual({ mascotaId: ID, servicioId: ID, fechaHora: '2026-11-25T09:00:00-05:00' });
  });
});

describe('pacienteService', () => {
  it('listarPacientes: GET /pacientes con q recortado y devuelve { data, meta }', async () => {
    mock.onGet('/pacientes').reply((c) => [
      200,
      {
        success: true,
        data: [{ id: 'p', nombre: 'María', emailEnmascarado: 'c***@vetsaas.test', mascotas: [], q: c.params }],
        meta: { total: 1, limite: 100 },
      },
    ]);
    const r = await pacienteService.listarPacientes({ q: '  quispe ' });
    expect(r.meta).toEqual({ total: 1, limite: 100 });
    expect(r.data[0].q).toEqual({ q: 'quispe' });
  });

  it('listarPacientes sin q (o con q vacío) no envía parámetros', async () => {
    mock.onGet('/pacientes').reply((c) => [200, { data: [], meta: { total: 0, limite: 100, params: c.params } }]);
    expect((await pacienteService.listarPacientes()).meta.params).toEqual({});
    expect((await pacienteService.listarPacientes({ q: '   ' })).meta.params).toEqual({});
  });

  it('buscarPacientePorEmail: GET /pacientes/buscar?email= (recortado) -> { id, nombre, mascotas }', async () => {
    mock.onGet('/pacientes/buscar').reply((c) => [
      200,
      { success: true, data: { id: 'p', nombre: 'María', mascotas: [{ id: 'm', nombre: 'Firulais', especie: 'Perro' }], q: c.params } },
    ]);
    const r = await pacienteService.buscarPacientePorEmail('  cliente@vetsaas.test ');
    expect(r.q).toEqual({ email: 'cliente@vetsaas.test' });
    expect(r.mascotas[0].nombre).toBe('Firulais');
  });

  it('buscarPacientePorEmail: el 404 PACIENTE_NO_ENCONTRADO llega como error', async () => {
    mock.onGet('/pacientes/buscar').reply(404, { success: false, error: { code: 'PACIENTE_NO_ENCONTRADO' } });
    await expect(pacienteService.buscarPacientePorEmail('nadie@vetsaas.test')).rejects.toMatchObject({
      response: { status: 404 },
    });
  });
});

describe('clinicaService: buscador por necesidad, etiquetas, logo y especialidades', () => {
  it('buscarClinicas: GET /public/clinicas/buscar con q y etiquetas como CSV; devuelve { data, meta }', async () => {
    mock.onGet('/public/clinicas/buscar').reply((c) => [
      200,
      {
        success: true,
        data: [{ nombre: 'Patitas', distanciaKm: null, coincidencias: [], relevancia: 3, params: c.params }],
        meta: { total: 1, limite: 50, interpretacion: [{ clave: 'DERMATOLOGIA', nombre: 'Dermatología' }], sinInterpretacion: false },
      },
    ]);
    const r = await clinicaService.buscarClinicas({ q: '  mi perro se rasca ', etiquetas: ['DERMATOLOGIA', 'CIRUGIA'] });
    expect(r.data[0].params).toEqual({ q: 'mi perro se rasca', etiquetas: 'DERMATOLOGIA,CIRUGIA' });
    expect(r.meta.interpretacion).toEqual([{ clave: 'DERMATOLOGIA', nombre: 'Dermatología' }]);
    expect(r.meta.sinInterpretacion).toBe(false);
  });

  it('buscarClinicas: lat/lng/radioKm solo viajan juntos; q y etiquetas vacíos no se envían; acepta CSV ya armado', async () => {
    mock
      .onGet('/public/clinicas/buscar')
      .reply((c) => [200, { data: [], meta: { total: 0, limite: 50, interpretacion: [], sinInterpretacion: true, params: c.params } }]);

    expect((await clinicaService.buscarClinicas({ q: '', etiquetas: [] })).meta.params).toEqual({});
    expect((await clinicaService.buscarClinicas({ etiquetas: 'VACUNACION,FELINOS' })).meta.params).toEqual({
      etiquetas: 'VACUNACION,FELINOS',
    });
    expect((await clinicaService.buscarClinicas({ q: 'vacuna', lat: -12.1, lng: -77.03, radioKm: 10 })).meta.params).toEqual({
      q: 'vacuna',
      lat: -12.1,
      lng: -77.03,
      radioKm: 10,
    });
    // una coordenada sola se descarta (el backend respondería 400) y radioKm sin ubicación se ignora
    expect((await clinicaService.buscarClinicas({ q: 'vacuna', lat: -12.1, radioKm: 10 })).meta.params).toEqual({ q: 'vacuna' });
    expect((await clinicaService.buscarClinicas()).meta.params).toEqual({});
  });

  it('listarEtiquetas: GET /public/etiquetas -> [{ clave, nombre, icono }]', async () => {
    mock.onGet('/public/etiquetas').reply(...envelope([{ clave: 'DERMATOLOGIA', nombre: 'Dermatología', icono: 'Bath' }]));
    expect(await clinicaService.listarEtiquetas()).toEqual([{ clave: 'DERMATOLOGIA', nombre: 'Dermatología', icono: 'Bath' }]);
  });

  it('subirLogo: POST /clinicas/mia/logo con FormData (campo "logo") y SIN Content-Type fijado', async () => {
    mock
      .onPost('/clinicas/mia/logo')
      .reply(...envelope({ id: 'c', logoArchivoUrl: '/public/clinicas/c/logo?v=0a1b2c3d', logoUrl: null }));
    const espia = vi.spyOn(api, 'post');
    const archivo = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'logo.png', { type: 'image/png' });

    const r = await clinicaService.subirLogo(archivo);
    expect(r.logoArchivoUrl).toBe('/public/clinicas/c/logo?v=0a1b2c3d');

    const [ruta, cuerpo, config] = espia.mock.calls[0];
    expect(ruta).toBe('/clinicas/mia/logo');
    expect(cuerpo).toBeInstanceOf(FormData);
    expect(cuerpo.get('logo')).toBeInstanceOf(File);
    expect([...cuerpo.keys()]).toEqual(['logo']);
    // El llamador no fija cabeceras: las pone el navegador (con el boundary).
    expect(config?.headers).toBeUndefined();
    const enviada = ultima();
    expect(enviada.data).toBeInstanceOf(FormData);
    expect(String(enviada.headers['Content-Type'] ?? '')).not.toMatch(/application\/json|^multipart\/form-data$/);
    espia.mockRestore();
  });

  it('subirLogo pasa onUploadProgress y signal opcionales a Axios', async () => {
    mock.onPost('/clinicas/mia/logo').reply(...envelope({ id: 'c' }));
    const espia = vi.spyOn(api, 'post');
    const onUploadProgress = vi.fn();
    const controlador = new AbortController();
    await clinicaService.subirLogo(new File(['x'], 'l.png', { type: 'image/png' }), {
      onUploadProgress,
      signal: controlador.signal,
    });
    expect(espia.mock.calls[0][2]).toMatchObject({ onUploadProgress, signal: controlador.signal });
    espia.mockRestore();
  });

  it('subirLogo: los errores del backend (415) llegan como error', async () => {
    mock.onPost('/clinicas/mia/logo').reply(415, { success: false, error: { code: 'TIPO_ARCHIVO_NO_PERMITIDO' } });
    await expect(clinicaService.subirLogo(new File(['x'], 'l.gif'))).rejects.toMatchObject({ response: { status: 415 } });
  });

  it('eliminarLogo: DELETE /clinicas/mia/logo -> clínica sin logo subido', async () => {
    mock.onDelete('/clinicas/mia/logo').reply(...envelope({ id: 'c', logoArchivoUrl: null }));
    expect(await clinicaService.eliminarLogo()).toEqual({ id: 'c', logoArchivoUrl: null });
  });

  it('actualizarEspecialidades: PUT /clinicas/mia/especialidades con { etiquetas } -> claves resultantes', async () => {
    mock.onPut('/clinicas/mia/especialidades').reply(...envelope(['DERMATOLOGIA', 'CIRUGIA']));
    expect(await clinicaService.actualizarEspecialidades(['CIRUGIA', 'DERMATOLOGIA'])).toEqual(['DERMATOLOGIA', 'CIRUGIA']);
    expect(JSON.parse(ultima().data)).toEqual({ etiquetas: ['CIRUGIA', 'DERMATOLOGIA'] });

    await clinicaService.actualizarEspecialidades([]);
    expect(JSON.parse(ultima().data)).toEqual({ etiquetas: [] });
  });

  it('actualizarMarca envía la plantilla (PUT parcial) y devuelve la clínica', async () => {
    mock.onPut('/clinicas/mia/marca').reply(...envelope({ id: 'c', plantilla: 'EDITORIAL', especialidades: [] }));
    const r = await clinicaService.actualizarMarca({ plantilla: 'EDITORIAL' });
    expect(JSON.parse(ultima().data)).toEqual({ plantilla: 'EDITORIAL' });
    expect(r.plantilla).toBe('EDITORIAL');
  });
});

describe('clinicaService', () => {
  it('obtenerClinicaPorSlug codifica el slug; obtenerMiClinica y actualizarMarca usan /clinicas/mia', async () => {
    mock.onGet('/public/clinicas/patitas-felices').reply(...envelope({ slug: 'patitas-felices' }));
    mock.onGet('/clinicas/mia').reply(...envelope({ id: 'c' }));
    mock.onPut('/clinicas/mia/marca').reply(...envelope({ id: 'c', colorPrimario: '#112233' }));

    expect(await clinicaService.obtenerClinicaPorSlug('patitas-felices')).toEqual({ slug: 'patitas-felices' });
    expect(await clinicaService.obtenerMiClinica()).toEqual({ id: 'c' });
    await clinicaService.actualizarMarca({ colorPrimario: '#112233' });
    expect(JSON.parse(ultima().data)).toEqual({ colorPrimario: '#112233' });
  });

  it('buscarClinicasCercanas devuelve { data, meta }', async () => {
    mock.onGet('/public/clinicas/cercanas').reply((c) => [
      200,
      { success: true, data: [{ nombre: 'A', distanciaKm: 1.2, q: c.params }], meta: { total: 1, radioKm: 10, limite: 50 } },
    ]);
    const r = await clinicaService.buscarClinicasCercanas({ lat: -12, lng: -77, radioKm: 10, icono: 'Scissors' });
    expect(r.meta).toEqual({ total: 1, radioKm: 10, limite: 50 });
    expect(r.data[0].q).toEqual({ lat: -12, lng: -77, radioKm: 10, icono: 'Scissors' });
  });

  it('listarVeterinariosPublicos usa /public/clinicas/:id/veterinarios', async () => {
    mock.onGet(`/public/clinicas/${ID}/veterinarios`).reply(...envelope([{ id: 'v', nombre: 'Dra. Lucía' }]));
    expect(await clinicaService.listarVeterinariosPublicos(ID)).toEqual([{ id: 'v', nombre: 'Dra. Lucía' }]);
  });

  it('super admin: listarClinicas con meta, crearClinica -> { clinica, admin } y cambiarEstadoClinica', async () => {
    mock.onGet('/clinicas').reply((c) => [200, { success: true, data: [{ p: c.params }], meta: { total: 1 } }]);
    mock.onPost('/clinicas').reply(201, { success: true, data: { clinica: { id: 'c' }, admin: { id: 'a' } } });
    mock.onPatch(`/clinicas/${ID}/estado`).reply(...envelope({ id: ID, estado: 'SUSPENDIDA' }));

    expect(await clinicaService.listarClinicas({ estado: 'ACTIVA' })).toEqual({ data: [{ p: { estado: 'ACTIVA' } }], meta: { total: 1 } });
    expect(await clinicaService.crearClinica({ nombre: 'Nueva' })).toEqual({ clinica: { id: 'c' }, admin: { id: 'a' } });
    await clinicaService.cambiarEstadoClinica(ID, 'SUSPENDIDA');
    expect(JSON.parse(ultima().data)).toEqual({ estado: 'SUSPENDIDA' });
  });
});
