import MockAdapter from 'axios-mock-adapter';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import api from './api';
import * as bannerService from './bannerService';
import * as clinicaService from './clinicaService';
import * as plataformaService from './plataformaService';
import * as resenaService from './resenaService';

/*
 * Rutas, métodos y cuerpos REALES del backend para la ficha informativa, el contenido del inicio, las reseñas y las cuentas de la
 * plataforma (backend/src/docs/openapi/rutas/{fichaInformativa,inicio,resenas,plataforma}.js).
 */

let mock;
beforeEach(() => {
  mock = new MockAdapter(api);
  mock.onAny().reply(200, { success: true, data: { ok: true }, message: 'OK', meta: { total: 1 } });
});
afterEach(() => mock.restore());

const ultima = () => mock.history[mock.history.length - 1];

it.each([
  ['obtenerFichaInformativa', () => clinicaService.obtenerFichaInformativa('c1'), 'get', '/public/clinicas/c1/ficha-informativa'],
  ['obtenerFichaInformativaAdmin', () => clinicaService.obtenerFichaInformativaAdmin('c1'), 'get', '/clinicas/c1/ficha-informativa'],
  ['guardarFichaInformativa', () => clinicaService.guardarFichaInformativa('c1', { descripcion: 'x' }), 'put', '/clinicas/c1/ficha-informativa', { descripcion: 'x' }],
  ['listarClinicasDestacadas', () => clinicaService.listarClinicasDestacadas({ limite: 3 }), 'get', '/public/clinicas/destacadas'],
  ['listarClinicasPopulares', () => clinicaService.listarClinicasPopulares({ limite: 3 }), 'get', '/public/clinicas/populares'],
  ['listarBannersPublicos', () => bannerService.listarBannersPublicos(), 'get', '/public/banners'],
  ['listarBanners', () => bannerService.listarBanners(), 'get', '/banners'],
  ['crearBanner', () => bannerService.crearBanner({ titulo: 'x' }), 'post', '/banners', { titulo: 'x' }],
  ['actualizarBanner', () => bannerService.actualizarBanner('b1', { activo: false }), 'patch', '/banners/b1', { activo: false }],
  ['eliminarBanner', () => bannerService.eliminarBanner('b1'), 'delete', '/banners/b1'],
  ['listarDestacadasAdmin', () => bannerService.listarDestacadasAdmin(), 'get', '/destacados/clinicas'],
  ['guardarDestacadas', () => bannerService.guardarDestacadas(['c2', 'c1']), 'put', '/destacados/clinicas', { clinicaIds: ['c2', 'c1'] }],
  ['crearResena', () => resenaService.crearResena({ citaId: 'ct1', calificacion: 5 }), 'post', '/resenas', { citaId: 'ct1', calificacion: 5 }],
  ['listarMisResenas', () => resenaService.listarMisResenas(), 'get', '/resenas/mias'],
  ['actualizarResena', () => resenaService.actualizarResena('r1', { calificacion: 3 }), 'patch', '/resenas/r1', { calificacion: 3 }],
  ['eliminarResena', () => resenaService.eliminarResena('r1'), 'delete', '/resenas/r1'],
  ['listarUsuariosPlataforma', () => plataformaService.listarUsuariosPlataforma(), 'get', '/plataforma/usuarios'],
  ['crearInvitacion', () => plataformaService.crearInvitacion({ email: 'a@b.co' }), 'post', '/plataforma/invitaciones', { email: 'a@b.co' }],
  ['revocarInvitacion', () => plataformaService.revocarInvitacion('i1'), 'delete', '/plataforma/invitaciones/i1'],
  ['cambiarEstadoUsuarioPlataforma', () => plataformaService.cambiarEstadoUsuarioPlataforma('u1', false), 'patch', '/plataforma/usuarios/u1/estado', { activo: false }],
  ['consultarInvitacion', () => plataformaService.consultarInvitacion('tok'), 'get', '/public/invitaciones/tok'],
  ['aceptarInvitacion', () => plataformaService.aceptarInvitacion('tok', 'ClaveSegura1'), 'post', '/public/invitaciones/tok/aceptar', { password: 'ClaveSegura1' }],
])('%s usa el método, la ruta y el cuerpo del backend', async (_nombre, llamar, metodo, url, cuerpo) => {
  await llamar();
  expect(ultima().method).toBe(metodo);
  expect(ultima().url).toBe(url);
  if (cuerpo) expect(JSON.parse(ultima().data)).toEqual(cuerpo);
});

it('las reseñas públicas devuelven datos y meta, con la paginación como query', async () => {
  const r = await resenaService.listarResenasPublicas('c1', { limite: 3 });
  expect(r).toEqual({ data: { ok: true }, meta: { total: 1 } });
  expect(ultima().url).toBe('/public/clinicas/c1/resenas');
  expect(ultima().params).toEqual({ limite: 3 });
});

describe('enlaceInvitacion', () => {
  it('arma la URL de la página de invitación con el origen dado o el del navegador', () => {
    expect(plataformaService.enlaceInvitacion('abc', 'https://clinipet.example.pe')).toBe('https://clinipet.example.pe/invitacion/abc');
    expect(plataformaService.enlaceInvitacion('abc')).toBe(`${window.location.origin}/invitacion/abc`);
  });
});
