jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// resolverSesion(token) (utils/sesion.js): la misma resolución de sesión que usa el middleware
// authenticate y el handshake del chat. Se prueba directamente, rama por rama, con el Prisma falso.

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa resolverSesion
const AppError = require('../../src/utils/AppError');
const { resolverSesion } = require('../../src/utils/sesion');
const { tokenDe, tokenExpirado } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearUsuario } = require('../helpers/factories');
const { congelarReloj, moverReloj, restaurarReloj, AHORA } = require('../helpers/reloj');

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

const base64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

/** Resuelve con el token dado y devuelve el error lanzado (falla si no lanza). */
async function errorDe(token) {
  try {
    await resolverSesion(token);
  } catch (error) {
    return error;
  }
  throw new Error('resolverSesion debía lanzar y devolvió la sesión');
}

const esperarError = (error, status, code, mensaje) => {
  expect(error).toBeInstanceOf(AppError);
  expect([error.status, error.code]).toEqual([status, code]);
  if (mensaje) expect(error.message).toBe(mensaje);
};

describe('resolverSesion: token válido', () => {
  it('devuelve exactamente { id, rol, clinicaId } del personal de una clínica', async () => {
    const sesion = await resolverSesion(tokenDe(esc.usuarios.adminA));

    expect(sesion).toEqual({ id: esc.usuarios.adminA.id, rol: 'ADMIN_CLINICA', clinicaId: esc.clinicas.A.id });
    expect(Object.keys(sesion).sort()).toEqual(['clinicaId', 'id', 'rol']);
  });

  it('un cliente (global, sin clínica) devuelve clinicaId null', async () => {
    const sesion = await resolverSesion(tokenDe(esc.usuarios.cliente1));

    expect(sesion).toEqual({ id: esc.usuarios.cliente1.id, rol: 'CLIENTE', clinicaId: null });
  });

  it('un veterinario de una clínica activa devuelve su clínica', async () => {
    const sesion = await resolverSesion(tokenDe(esc.usuarios.vetB1));

    expect(sesion).toEqual({ id: esc.usuarios.vetB1.id, rol: 'VETERINARIO', clinicaId: esc.clinicas.B.id });
  });

  it('el super admin (sin clínica) resuelve con clinicaId null', async () => {
    const sesion = await resolverSesion(tokenDe(esc.usuarios.superAdmin));

    expect(sesion).toEqual({ id: esc.usuarios.superAdmin.id, rol: 'SUPER_ADMIN', clinicaId: null });
  });

  it('el rol y la clínica salen de la BD, no del token (un payload falsificado se ignora)', async () => {
    const token = tokenDe(esc.usuarios.cliente1, {
      payload: { rol: 'SUPER_ADMIN', clinicaId: esc.clinicas.B.id },
    });

    const sesion = await resolverSesion(token);

    expect(sesion).toEqual({ id: esc.usuarios.cliente1.id, rol: 'CLIENTE', clinicaId: null });
  });

  it('los cambios en la BD surten efecto aunque el token siga vigente (rol y clínica recargados)', async () => {
    const token = tokenDe(esc.usuarios.vetA1);
    await db.usuario.updateMany({
      where: { id: esc.usuarios.vetA1.id },
      data: { rol: 'ADMIN_CLINICA', clinicaId: esc.clinicas.B.id },
    });

    expect(await resolverSesion(token)).toEqual({
      id: esc.usuarios.vetA1.id,
      rol: 'ADMIN_CLINICA',
      clinicaId: esc.clinicas.B.id,
    });
  });

  it('consulta la BD una sola vez por el id del token', async () => {
    const buscar = jest.spyOn(db.usuario, 'findUnique');

    await resolverSesion(tokenDe(esc.usuarios.adminA));

    expect(buscar).toHaveBeenCalledTimes(1);
    expect(buscar.mock.calls[0][0].where).toEqual({ id: esc.usuarios.adminA.id });
  });

  it('un token a punto de expirar sigue valiendo y uno recién expirado no (reloj congelado)', async () => {
    const token = tokenDe(esc.usuarios.cliente1, { expiresIn: '5m' });

    moverReloj(new Date(AHORA.getTime() + 4 * 60 * 1000));
    expect((await resolverSesion(token)).id).toBe(esc.usuarios.cliente1.id);

    moverReloj(new Date(AHORA.getTime() + 6 * 60 * 1000));
    esperarError(await errorDe(token), 401, 'TOKEN_INVALIDO', 'Tu sesión expiró, inicia sesión nuevamente');
  });

  it('un token sin caducidad (sin exp) es válido mientras el usuario esté activo', async () => {
    const token = tokenDe(esc.usuarios.cliente1, { expiresIn: null });

    expect((await resolverSesion(token)).rol).toBe('CLIENTE');
  });
});

describe('resolverSesion: token inválido -> 401 TOKEN_INVALIDO (sin consultar la BD)', () => {
  const MENSAJE_INVALIDO = 'Token de autenticación inválido';

  it('token expirado: mensaje propio de sesión expirada', async () => {
    const buscar = jest.spyOn(db.usuario, 'findUnique');

    esperarError(await errorDe(tokenExpirado(esc.usuarios.adminA)), 401, 'TOKEN_INVALIDO', 'Tu sesión expiró, inicia sesión nuevamente');
    expect(buscar).not.toHaveBeenCalled();
  });

  it('firma errónea (otro secreto)', async () => {
    const buscar = jest.spyOn(db.usuario, 'findUnique');
    const token = tokenDe(esc.usuarios.adminA, { secret: 'otro-secreto-de-16+-caracteres' });

    esperarError(await errorDe(token), 401, 'TOKEN_INVALIDO', MENSAJE_INVALIDO);
    expect(buscar).not.toHaveBeenCalled();
  });

  it('algoritmo distinto de HS256 (HS512 con el secreto correcto)', async () => {
    const token = jwt.sign({ sub: esc.usuarios.adminA.id }, process.env.JWT_SECRET, { algorithm: 'HS512', expiresIn: '1h' });

    esperarError(await errorDe(token), 401, 'TOKEN_INVALIDO', MENSAJE_INVALIDO);
  });

  it('alg "none" sin firma', async () => {
    const token = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ sub: esc.usuarios.superAdmin.id })}.`;

    esperarError(await errorDe(token), 401, 'TOKEN_INVALIDO', MENSAJE_INVALIDO);
  });

  it('payload alterado sin volver a firmar (suplantación)', async () => {
    const [cabecera, , firma] = tokenDe(esc.usuarios.cliente1).split('.');
    const falso = base64url({ sub: esc.usuarios.superAdmin.id, rol: 'SUPER_ADMIN', clinicaId: null });

    esperarError(await errorDe(`${cabecera}.${falso}.${firma}`), 401, 'TOKEN_INVALIDO', MENSAJE_INVALIDO);
  });

  it.each([
    ['basura', 'esto-no-es-un-jwt'],
    ['tres segmentos ilegibles', 'aaa.bbb.ccc'],
    ['cadena vacía', ''],
    ['undefined', undefined],
    ['null', null],
  ])('token malformado: %s', async (_nombre, token) => {
    esperarError(await errorDe(token), 401, 'TOKEN_INVALIDO', MENSAJE_INVALIDO);
  });

  it.each([
    ['no es un UUID', 'no-es-uuid'],
    ['numérico', 12345],
    ['cadena vacía', ''],
    ['nulo', null],
    ['UUID con caracteres extra', `${crypto.randomUUID()}x`],
    ['UUID dentro de otro texto', `x-${crypto.randomUUID()}`],
  ])('sub %s', async (_nombre, sub) => {
    const buscar = jest.spyOn(db.usuario, 'findUnique');
    const token = tokenDe(esc.usuarios.adminA, { payload: { sub } });

    esperarError(await errorDe(token), 401, 'TOKEN_INVALIDO', MENSAJE_INVALIDO);
    expect(buscar).not.toHaveBeenCalled();
  });

  it('sub ausente', async () => {
    const token = jwt.sign({ rol: 'CLIENTE' }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });

    esperarError(await errorDe(token), 401, 'TOKEN_INVALIDO', MENSAJE_INVALIDO);
  });

  it('un sub UUID en mayúsculas pasa la validación de formato y se consulta la BD (sin fila -> USUARIO_INACTIVO)', async () => {
    const sub = esc.usuarios.adminA.id.toUpperCase();
    const buscar = jest.spyOn(db.usuario, 'findUnique').mockResolvedValueOnce(null);

    esperarError(await errorDe(tokenDe(esc.usuarios.adminA, { payload: { sub } })), 401, 'USUARIO_INACTIVO');
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(buscar.mock.calls[0][0].where).toEqual({ id: sub });
  });
});

describe('resolverSesion: estado del usuario en la BD', () => {
  it('usuario que no existe (sub UUID válido sin fila) -> 401 USUARIO_INACTIVO', async () => {
    const fantasma = { id: crypto.randomUUID(), rol: 'CLIENTE', clinicaId: null };

    esperarError(await errorDe(tokenDe(fantasma)), 401, 'USUARIO_INACTIVO', 'Tu usuario no existe o está desactivado');
  });

  it.each([
    ['cliente inactivo', 'clienteInactivo'],
    ['veterinario inactivo', 'vetAInactivo'],
  ])('%s -> 401 USUARIO_INACTIVO', async (_nombre, clave) => {
    esperarError(await errorDe(tokenDe(esc.usuarios[clave])), 401, 'USUARIO_INACTIVO', 'Tu usuario no existe o está desactivado');
  });

  it('desactivar al usuario DESPUÉS de emitir el token revoca el acceso de inmediato', async () => {
    const token = tokenDe(esc.usuarios.vetA1);
    expect((await resolverSesion(token)).id).toBe(esc.usuarios.vetA1.id);

    await db.usuario.updateMany({ where: { id: esc.usuarios.vetA1.id }, data: { activo: false } });

    esperarError(await errorDe(token), 401, 'USUARIO_INACTIVO');
  });

  it('personal de una clínica SUSPENDIDA -> 403 CLINICA_SUSPENDIDA', async () => {
    esperarError(
      await errorDe(tokenDe(esc.usuarios.adminS)),
      403,
      'CLINICA_SUSPENDIDA',
      'La clínica a la que perteneces está suspendida'
    );
  });

  it('suspender la clínica DESPUÉS de emitir el token corta al personal; el cliente (sin clínica) sigue', async () => {
    const tokenAdmin = tokenDe(esc.usuarios.adminA);
    const tokenCliente = tokenDe(esc.usuarios.cliente1);
    expect((await resolverSesion(tokenAdmin)).clinicaId).toBe(esc.clinicas.A.id);

    await db.clinica.updateMany({ where: { id: esc.clinicas.A.id }, data: { estado: 'SUSPENDIDA' } });

    esperarError(await errorDe(tokenAdmin), 403, 'CLINICA_SUSPENDIDA');
    expect((await resolverSesion(tokenCliente)).rol).toBe('CLIENTE');
  });

  it('usuario inactivo de una clínica suspendida: gana USUARIO_INACTIVO (401)', async () => {
    const u = crearUsuario(db, 'VETERINARIO', { clinicaId: esc.clinicas.S.id, activo: false });

    esperarError(await errorDe(tokenDe(u)), 401, 'USUARIO_INACTIVO');
  });

  it('personal de una clínica activa (estado distinto de SUSPENDIDA) pasa', async () => {
    expect((await resolverSesion(tokenDe(esc.usuarios.vetA2))).clinicaId).toBe(esc.clinicas.A.id);
  });

  it('un error de la BD se propaga tal cual (no se envuelve en AppError)', async () => {
    const fallo = new Error('boom');
    jest.spyOn(db.usuario, 'findUnique').mockRejectedValueOnce(fallo);

    const error = await errorDe(tokenDe(esc.usuarios.adminA));

    expect(error).toBe(fallo);
    expect(error).not.toBeInstanceOf(AppError);
  });
});
