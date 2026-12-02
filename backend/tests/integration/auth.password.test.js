jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración de PATCH /api/auth/password (cambio de contraseña del usuario autenticado, cualquier
// rol) sobre la app completa con el Prisma falso en memoria. Se verifica el contrato HTTP, el
// ESTADO de la BD falsa (hash que cambia o no) y el efecto real en el login.

const bcrypt = require('bcryptjs');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarExito, esperarError, noFiltraPassword } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario, EMAILS } = require('../helpers/escenario');
const { crearUsuario, PASSWORD } = require('../helpers/factories');
const { congelarReloj, restaurarReloj } = require('../helpers/reloj');

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

// --- utilidades locales -------------------------------------------------------------------

const RUTA = '/api/auth/password';
const NUEVA = 'NuevaClave99';
const CLAVES_USUARIO = ['activo', 'clinica', 'clinicaId', 'email', 'id', 'nombre', 'rol', 'telefono'];

function cambiar(quien, body) {
  let req = api().patch(RUTA);
  if (typeof quien === 'string') req = req.set('Authorization', quien);
  else if (quien) req = req.set('Authorization', bearer(quien));
  return body === undefined ? req : req.send(body);
}

const usuarios = () => db.$tabla('usuario');
const filaDe = (id) => usuarios().find((u) => u.id === id);
const campos = (error) => error.details.map((d) => d.campo);
const iniciarSesion = (email, password) => api().post('/api/auth/login').send({ email, password });

describe('PATCH /api/auth/password', () => {
  describe('caso feliz', () => {
    it('200: guarda un hash nuevo, devuelve el perfil (sin password) y responde «Contraseña actualizada»', async () => {
      const antes = filaDe(esc.usuarios.vetA1.id);

      const res = await cambiar(esc.usuarios.vetA1, { passwordActual: PASSWORD, passwordNueva: NUEVA });

      const data = esperarExito(res);
      noFiltraPassword(res);
      expect(res.body.message).toBe('Contraseña actualizada');
      expect(Object.keys(data).sort()).toEqual(CLAVES_USUARIO);
      expect(data).toMatchObject({
        id: esc.usuarios.vetA1.id,
        email: EMAILS.vetA1,
        rol: 'VETERINARIO',
        clinicaId: esc.clinicas.A.id,
        clinica: { id: esc.clinicas.A.id, nombre: 'Clínica Norte' },
      });
      const fila = filaDe(esc.usuarios.vetA1.id);
      expect(fila.password).not.toBe(antes.password);
      expect(fila.password).not.toBe(NUEVA);
      expect(fila.password).toMatch(/^\$2[aby]\$/);
      expect(await bcrypt.compare(NUEVA, fila.password)).toBe(true);
    });

    it('el login con la nueva funciona y con la antigua da 401 CREDENCIALES_INVALIDAS', async () => {
      esperarExito(await cambiar(esc.usuarios.vetA1, { passwordActual: PASSWORD, passwordNueva: NUEVA }));

      const login = esperarExito(await iniciarSesion(EMAILS.vetA1, NUEVA));
      expect(login.usuario.id).toBe(esc.usuarios.vetA1.id);
      esperarError(await iniciarSesion(EMAILS.vetA1, PASSWORD), 401, 'CREDENCIALES_INVALIDAS');
    });

    it.each(['superAdmin', 'adminA', 'vetA1', 'cliente1'])('lo puede hacer el rol de %s', async (clave) => {
      const res = await cambiar(esc.usuarios[clave], { passwordActual: PASSWORD, passwordNueva: NUEVA });

      expect(esperarExito(res)).toMatchObject({ id: esc.usuarios[clave].id, rol: esc.usuarios[clave].rol });
      esperarExito(await iniciarSesion(EMAILS[clave], NUEVA));
    });

    it('un cliente conserva clinica null en el perfil devuelto', async () => {
      const data = esperarExito(await cambiar(esc.usuarios.cliente1, { passwordActual: PASSWORD, passwordNueva: NUEVA }));

      expect(data).toMatchObject({ clinicaId: null, clinica: null });
    });

    it('solo cambia la fila del usuario: las demás contraseñas y datos quedan intactos', async () => {
      const antes = usuarios();

      esperarExito(await cambiar(esc.usuarios.vetA1, { passwordActual: PASSWORD, passwordNueva: NUEVA }));

      const despues = usuarios();
      expect(despues).toHaveLength(antes.length);
      for (const fila of antes) {
        const actual = despues.find((u) => u.id === fila.id);
        if (fila.id === esc.usuarios.vetA1.id) {
          expect({ ...actual, password: fila.password, updatedAt: fila.updatedAt }).toEqual(fila);
        } else {
          expect(actual).toEqual(fila);
        }
      }
    });

    it('el token ya emitido sigue siendo válido tras el cambio (riesgo aceptado)', async () => {
      const token = bearer(esc.usuarios.vetA1);

      esperarExito(await cambiar(token, { passwordActual: PASSWORD, passwordNueva: NUEVA }));

      esperarExito(await api().get('/api/auth/me').set('Authorization', token));
    });

    it('se puede cambiar dos veces seguidas (la segunda usa la contraseña recién puesta)', async () => {
      esperarExito(await cambiar(esc.usuarios.vetA1, { passwordActual: PASSWORD, passwordNueva: NUEVA }));
      esperarExito(await cambiar(esc.usuarios.vetA1, { passwordActual: NUEVA, passwordNueva: 'TercerClave77' }));

      esperarExito(await iniciarSesion(EMAILS.vetA1, 'TercerClave77'));
    });

    it('acepta una nueva de exactamente 8 y de 72 caracteres', async () => {
      esperarExito(await cambiar(esc.usuarios.vetA1, { passwordActual: PASSWORD, passwordNueva: '12345678' }));
      esperarExito(await cambiar(esc.usuarios.vetA1, { passwordActual: '12345678', passwordNueva: 'a'.repeat(72) }));
    });
  });

  describe('rechazos de negocio (400 VALIDATION_ERROR por campo, la contraseña no cambia)', () => {
    it('contraseña actual incorrecta -> 400 con details [{campo:passwordActual}] (nunca 401)', async () => {
      const antes = filaDe(esc.usuarios.vetA1.id).password;

      const res = await cambiar(esc.usuarios.vetA1, { passwordActual: 'Equivocada1', passwordNueva: NUEVA });

      const error = esperarError(res, 400, 'VALIDATION_ERROR');
      expect(error.details).toEqual([{ campo: 'passwordActual', mensaje: 'La contraseña actual no es correcta' }]);
      expect(filaDe(esc.usuarios.vetA1.id).password).toBe(antes);
      esperarExito(await iniciarSesion(EMAILS.vetA1, PASSWORD));
    });

    it('nueva igual a la actual -> 400 con details [{campo:passwordNueva}]', async () => {
      const antes = filaDe(esc.usuarios.vetA1.id).password;

      const res = await cambiar(esc.usuarios.vetA1, { passwordActual: PASSWORD, passwordNueva: PASSWORD });

      const error = esperarError(res, 400, 'VALIDATION_ERROR');
      expect(error.details).toEqual([
        { campo: 'passwordNueva', mensaje: 'La nueva contraseña debe ser distinta de la actual' },
      ]);
      expect(filaDe(esc.usuarios.vetA1.id).password).toBe(antes);
    });

    it('actual incorrecta e igual a la nueva: se informa de la actual (se comprueba primero)', async () => {
      const error = esperarError(
        await cambiar(esc.usuarios.vetA1, { passwordActual: 'Equivocada1', passwordNueva: 'Equivocada1' }),
        400,
        'VALIDATION_ERROR'
      );

      expect(campos(error)).toEqual(['passwordActual']);
    });

    it('la nueva contraseña de otro usuario no sirve como contraseña actual', async () => {
      esperarExito(await cambiar(esc.usuarios.adminA, { passwordActual: PASSWORD, passwordNueva: NUEVA }));
      const antes = filaDe(esc.usuarios.vetA1.id).password;

      const error = esperarError(
        await cambiar(esc.usuarios.vetA1, { passwordActual: NUEVA, passwordNueva: 'OtraClave123' }),
        400,
        'VALIDATION_ERROR'
      );

      expect(campos(error)).toEqual(['passwordActual']);
      expect(filaDe(esc.usuarios.vetA1.id).password).toBe(antes);
    });
  });

  describe('validación del cuerpo (400 VALIDATION_ERROR, sin consultar ni escribir)', () => {
    it.each([
      ['nueva de 7 caracteres', { passwordActual: PASSWORD, passwordNueva: '1234567' }, 'passwordNueva'],
      ['nueva de 73 caracteres', { passwordActual: PASSWORD, passwordNueva: 'a'.repeat(73) }, 'passwordNueva'],
      ['actual vacía', { passwordActual: '', passwordNueva: NUEVA }, 'passwordActual'],
      ['actual de 73 caracteres', { passwordActual: 'a'.repeat(73), passwordNueva: NUEVA }, 'passwordActual'],
      ['falta la actual', { passwordNueva: NUEVA }, 'passwordActual'],
      ['falta la nueva', { passwordActual: PASSWORD }, 'passwordNueva'],
      ['clave extra (email)', { passwordActual: PASSWORD, passwordNueva: NUEVA, email: 'x@y.com' }, 'email'],
      ['clave extra (rol)', { passwordActual: PASSWORD, passwordNueva: NUEVA, rol: 'SUPER_ADMIN' }, 'rol'],
      ['clave extra (id)', { passwordActual: PASSWORD, passwordNueva: NUEVA, id: 'x' }, 'id'],
      ['tipos erróneos', { passwordActual: 12345678, passwordNueva: NUEVA }, 'passwordActual'],
    ])('%s', async (_nombre, cuerpo, campo) => {
      const antes = usuarios();
      const buscar = jest.spyOn(db.usuario, 'updateMany');

      const error = esperarError(await cambiar(esc.usuarios.vetA1, cuerpo), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toContain(campo);
      expect(buscar).not.toHaveBeenCalled();
      expect(usuarios()).toEqual(antes);
    });

    it('cuerpo vacío -> 400 con los dos campos', async () => {
      const error = esperarError(await cambiar(esc.usuarios.vetA1, {}), 400, 'VALIDATION_ERROR');

      expect(campos(error).sort()).toEqual(['passwordActual', 'passwordNueva']);
    });
  });

  describe('autenticación', () => {
    it('sin token -> 401 TOKEN_INVALIDO y no cambia nada', async () => {
      const antes = usuarios();

      esperarError(await cambiar(undefined, { passwordActual: PASSWORD, passwordNueva: NUEVA }), 401, 'TOKEN_INVALIDO');

      expect(usuarios()).toEqual(antes);
    });

    it('token basura -> 401 TOKEN_INVALIDO', async () => {
      esperarError(
        await cambiar('Bearer basura', { passwordActual: PASSWORD, passwordNueva: NUEVA }),
        401,
        'TOKEN_INVALIDO'
      );
    });

    it('usuario desactivado -> 401 USUARIO_INACTIVO y su contraseña no cambia', async () => {
      const antes = usuarios();

      esperarError(
        await cambiar(esc.usuarios.vetAInactivo, { passwordActual: PASSWORD, passwordNueva: NUEVA }),
        401,
        'USUARIO_INACTIVO'
      );

      expect(usuarios()).toEqual(antes);
    });

    it('personal de una clínica suspendida -> 403 CLINICA_SUSPENDIDA', async () => {
      esperarError(
        await cambiar(esc.usuarios.adminS, { passwordActual: PASSWORD, passwordNueva: NUEVA }),
        403,
        'CLINICA_SUSPENDIDA'
      );
    });

    it('usuario borrado entre authenticate y el servicio -> 401 USUARIO_INACTIVO', async () => {
      const original = db.usuario.findUnique.bind(db.usuario);
      // 1.ª llamada (authenticate): existe. 2.ª (servicio): ya no existe.
      jest.spyOn(db.usuario, 'findUnique').mockImplementationOnce(original).mockResolvedValueOnce(null);
      const antes = usuarios();

      esperarError(
        await cambiar(esc.usuarios.vetA1, { passwordActual: PASSWORD, passwordNueva: NUEVA }),
        401,
        'USUARIO_INACTIVO'
      );

      expect(usuarios()).toEqual(antes);
    });

    it('el id sale del token: no se puede cambiar la contraseña de otro usuario', async () => {
      const otro = filaDe(esc.usuarios.vetA2.id).password;

      esperarExito(await cambiar(esc.usuarios.vetA1, { passwordActual: PASSWORD, passwordNueva: NUEVA }));

      expect(filaDe(esc.usuarios.vetA2.id).password).toBe(otro);
      esperarExito(await iniciarSesion(EMAILS.vetA2, PASSWORD));
    });
  });

  it('la escritura usa updateMany acotado por el id del usuario autenticado', async () => {
    const actualizar = jest.spyOn(db.usuario, 'updateMany');
    const extra = crearUsuario(db, 'CLIENTE');

    esperarExito(await cambiar(extra, { passwordActual: PASSWORD, passwordNueva: NUEVA }));

    expect(actualizar).toHaveBeenCalledTimes(1);
    expect(actualizar.mock.calls[0][0].where).toEqual({ id: extra.id });
  });
});
