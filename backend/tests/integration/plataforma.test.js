jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Cuentas de la plataforma e invitaciones de punta a punta: el SUPER_ADMIN invita (token de un solo uso, solo se guarda su hash),
// la persona invitada elige su contraseña y entra con su rol nuevo. Solo el SUPER_ADMIN gestiona.

const db = require('../../src/config/prisma');
const { api, esperarExito, esperarError, noFiltraPassword } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearUsuario, crearInvitacion, PASSWORD } = require('../helpers/factories');
const { congelarReloj, restaurarReloj, moverReloj } = require('../helpers/reloj');
const { hashToken } = require('../../src/modules/plataforma/plataforma.rules');

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

const IDX = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b';
const como = (usuario) => ({ Authorization: bearer(usuario) });
const sa = () => esc.usuarios.superAdmin;
const listar = (usuario) => api().get('/api/plataforma/usuarios').set(como(usuario));
const invitar = (usuario, body) => api().post('/api/plataforma/invitaciones').set(como(usuario)).send(body);
const revocar = (usuario, id) => api().delete(`/api/plataforma/invitaciones/${id}`).set(como(usuario));
const estado = (usuario, id, body) => api().patch(`/api/plataforma/usuarios/${id}/estado`).set(como(usuario)).send(body);
const consultar = (token) => api().get(`/api/public/invitaciones/${token}`);
const aceptar = (token, body) => api().post(`/api/public/invitaciones/${token}/aceptar`).send(body);
const NUEVA = { nombre: 'Luis Herrera', email: 'Luis@Clinipet.test ', rol: 'EDITOR_CONTENIDO' };

describe('GET /api/plataforma/usuarios', () => {
  it('lista solo cuentas de la plataforma y las invitaciones vigentes (sin token ni hash)', async () => {
    // El reloj está congelado: se da una fecha de alta posterior para que el orden por antigüedad sea el esperado.
    const editor = crearUsuario(db, 'EDITOR_CONTENIDO', { nombre: 'Editora', email: 'editora@vet.test', createdAt: new Date(Date.now() + 1000) });
    crearInvitacion(db, sa().id, { nombre: 'Pendiente', email: 'pendiente@vet.test' });
    crearInvitacion(db, sa().id, { email: 'vencida@vet.test', expiraEn: new Date(Date.now() - 1000) });
    crearInvitacion(db, sa().id, { email: 'aceptada@vet.test', aceptadaEn: new Date() });
    const res = await listar(sa());
    const data = esperarExito(res);
    expect(data.usuarios.map((u) => u.email)).toEqual([esc.usuarios.superAdmin.email, editor.email]);
    expect(data.usuarios[0]).toEqual({ id: sa().id, nombre: sa().nombre, email: sa().email, rol: 'SUPER_ADMIN', activo: true, createdAt: expect.any(String) });
    expect(data.invitaciones.map((i) => i.email)).toEqual(['pendiente@vet.test']);
    expect(Object.keys(data.invitaciones[0]).sort()).toEqual(['createdAt', 'email', 'expiraEn', 'id', 'nombre', 'rol']);
    expect(res.text).not.toContain('tokenHash');
    noFiltraPassword(res);
  });

  it('401 sin token y 403 para cualquier otro rol (también el editor)', async () => {
    esperarError(await api().get('/api/plataforma/usuarios'), 401, 'TOKEN_INVALIDO');
    const editor = crearUsuario(db, 'EDITOR_CONTENIDO', {});
    for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1, esc.usuarios.cliente1, editor]) {
      esperarError(await listar(quien), 403, 'ROL_NO_PERMITIDO');
    }
  });
});

describe('POST /api/plataforma/invitaciones', () => {
  it('crea la invitación: devuelve el token una sola vez y guarda solo su hash; el correo se normaliza', async () => {
    const data = esperarExito(await invitar(sa(), NUEVA), 201);
    expect(data.invitacion).toMatchObject({ nombre: 'Luis Herrera', email: 'luis@clinipet.test', rol: 'EDITOR_CONTENIDO' });
    expect(data.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const fila = db.$tabla('invitacion')[0];
    expect(fila.tokenHash).toBe(hashToken(data.token));
    expect(JSON.stringify(fila)).not.toContain(data.token);
    expect(fila.creadaPorId).toBe(sa().id);
    expect(new Date(data.invitacion.expiraEn).getTime() - Date.now()).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('también se puede invitar a otro SUPER_ADMIN', async () => {
    expect(esperarExito(await invitar(sa(), { ...NUEVA, rol: 'SUPER_ADMIN' }), 201).invitacion.rol).toBe('SUPER_ADMIN');
  });

  it('un correo que ya tiene cuenta responde 409 EMAIL_DUPLICADO y uno con invitación vigente, 409 INVITACION_PENDIENTE', async () => {
    esperarError(await invitar(sa(), { ...NUEVA, email: esc.usuarios.cliente1.email.toUpperCase() }), 409, 'EMAIL_DUPLICADO');
    esperarExito(await invitar(sa(), NUEVA), 201);
    esperarError(await invitar(sa(), NUEVA), 409, 'INVITACION_PENDIENTE');
    expect(db.$tabla('invitacion')).toHaveLength(1);
  });

  it('una invitación vencida o aceptada no impide invitar de nuevo al mismo correo', async () => {
    crearInvitacion(db, sa().id, { email: 'luis@clinipet.test', expiraEn: new Date(Date.now() - 1000) });
    esperarExito(await invitar(sa(), NUEVA), 201);
  });

  it('rechaza roles de clínica, nombres con HTML, correos inválidos y campos desconocidos (400)', async () => {
    const casos = [
      [{ rol: 'ADMIN_CLINICA' }, 'rol'],
      [{ rol: 'CLIENTE' }, 'rol'],
      [{ nombre: '<b>x</b>' }, 'nombre'],
      [{ nombre: 'A' }, 'nombre'],
      [{ nombre: 'x'.repeat(101) }, 'nombre'],
      [{ email: 'no-es-correo' }, 'email'],
      [{ clinicaId: esc.clinicas.A.id }, null],
      [{ password: 'Demo1234' }, null],
    ];
    for (const [extra, campo] of casos) {
      const error = esperarError(await invitar(sa(), { ...NUEVA, ...extra }), 400, 'VALIDATION_ERROR');
      if (campo) expect(error.details.map((d) => d.campo)).toContain(campo);
    }
    expect(db.$tabla('invitacion')).toHaveLength(0);
  });

  it('401 sin token y 403 para los demás roles', async () => {
    esperarError(await api().post('/api/plataforma/invitaciones').send(NUEVA), 401, 'TOKEN_INVALIDO');
    for (const quien of [esc.usuarios.adminA, esc.usuarios.cliente1]) esperarError(await invitar(quien, NUEVA), 403, 'ROL_NO_PERMITIDO');
  });
});

describe('DELETE /api/plataforma/invitaciones/:id', () => {
  it('revoca una pendiente (204) y su enlace deja de funcionar', async () => {
    const { fila, token } = crearInvitacion(db, sa().id);
    esperarExito(await revocar(sa(), fila.id), 204);
    esperarError(await consultar(token), 404, 'INVITACION_NO_ENCONTRADA');
  });

  it('una aceptada o inexistente responde 404; 400 con un id inválido; 403 y 401 según el rol', async () => {
    const { fila } = crearInvitacion(db, sa().id, { aceptadaEn: new Date() });
    esperarError(await revocar(sa(), fila.id), 404, 'INVITACION_NO_ENCONTRADA');
    esperarError(await revocar(sa(), IDX), 404, 'INVITACION_NO_ENCONTRADA');
    esperarError(await revocar(sa(), 'x'), 400, 'VALIDATION_ERROR');
    esperarError(await revocar(esc.usuarios.adminA, fila.id), 403, 'ROL_NO_PERMITIDO');
    esperarError(await api().delete(`/api/plataforma/invitaciones/${fila.id}`), 401, 'TOKEN_INVALIDO');
  });
});

describe('PATCH /api/plataforma/usuarios/:id/estado', () => {
  it('desactiva y reactiva a una editora; desactivada, no puede usar su sesión', async () => {
    const editor = crearUsuario(db, 'EDITOR_CONTENIDO', {});
    expect(esperarExito(await estado(sa(), editor.id, { activo: false })).activo).toBe(false);
    esperarError(await api().get('/api/banners').set(como(editor)), 401, 'USUARIO_INACTIVO');
    expect(esperarExito(await estado(sa(), editor.id, { activo: true })).activo).toBe(true);
  });

  it('no se puede desactivar la propia cuenta (422 AUTOACCION_NO_PERMITIDA)', async () => {
    esperarError(await estado(sa(), sa().id, { activo: false }), 422, 'AUTOACCION_NO_PERMITIDA');
    expect(esperarExito(await estado(sa(), sa().id, { activo: true })).activo).toBe(true);
  });

  it('un SUPER_ADMIN puede desactivar a otro: quien lo hace sigue activo, así que nunca se queda la plataforma sin administrador', async () => {
    const otro = crearUsuario(db, 'SUPER_ADMIN', { email: 'otro.sa@vet.test' });
    expect(esperarExito(await estado(sa(), otro.id, { activo: false })).activo).toBe(false);
    esperarError(await estado(sa(), sa().id, { activo: false }), 422, 'AUTOACCION_NO_PERMITIDA');
    // La cuenta desactivada ya no puede actuar (ni siquiera para desactivar a la otra).
    esperarError(await estado(otro, sa().id, { activo: false }), 401, 'USUARIO_INACTIVO');
  });

  it('una cuenta que no es de la plataforma (o inexistente) responde 404 USUARIO_NO_ENCONTRADO', async () => {
    esperarError(await estado(sa(), esc.usuarios.cliente1.id, { activo: false }), 404, 'USUARIO_NO_ENCONTRADO');
    esperarError(await estado(sa(), esc.usuarios.adminA.id, { activo: false }), 404, 'USUARIO_NO_ENCONTRADO');
    esperarError(await estado(sa(), IDX, { activo: false }), 404, 'USUARIO_NO_ENCONTRADO');
  });

  it('400 con cuerpo inválido o id inválido; 403 y 401 según el rol', async () => {
    const editor = crearUsuario(db, 'EDITOR_CONTENIDO', {});
    esperarError(await estado(sa(), editor.id, { activo: 'no' }), 400, 'VALIDATION_ERROR');
    esperarError(await estado(sa(), editor.id, {}), 400, 'VALIDATION_ERROR');
    esperarError(await estado(sa(), editor.id, { activo: false, rol: 'SUPER_ADMIN' }), 400, 'VALIDATION_ERROR');
    esperarError(await estado(sa(), 'x', { activo: false }), 400, 'VALIDATION_ERROR');
    esperarError(await estado(esc.usuarios.adminA, editor.id, { activo: false }), 403, 'ROL_NO_PERMITIDO');
    esperarError(await api().patch(`/api/plataforma/usuarios/${editor.id}/estado`).send({ activo: false }), 401, 'TOKEN_INVALIDO');
  });
});

describe('GET /api/public/invitaciones/:token', () => {
  it('devuelve a quién va dirigida, sin ids', async () => {
    const { token } = crearInvitacion(db, sa().id, { nombre: 'Sofía Torres', email: 'sofia@vet.test' });
    const data = esperarExito(await consultar(token));
    expect(data).toEqual({ nombre: 'Sofía Torres', email: 'sofia@vet.test', rol: 'EDITOR_CONTENIDO', expiraEn: expect.any(String) });
  });

  it('desconocida o ya aceptada: 404; vencida: 410; token mal formado: 400', async () => {
    esperarError(await consultar('A'.repeat(43)), 404, 'INVITACION_NO_ENCONTRADA');
    const aceptada = crearInvitacion(db, sa().id, { aceptadaEn: new Date() });
    esperarError(await consultar(aceptada.token), 404, 'INVITACION_NO_ENCONTRADA');
    const vencida = crearInvitacion(db, sa().id);
    moverReloj(Date.now() + 8 * 24 * 60 * 60 * 1000);
    esperarError(await consultar(vencida.token), 410, 'INVITACION_EXPIRADA');
    esperarError(await consultar('corto'), 400, 'VALIDATION_ERROR');
    esperarError(await consultar('a'.repeat(65)), 400, 'VALIDATION_ERROR');
  });
});

describe('POST /api/public/invitaciones/:token/aceptar', () => {
  it('crea la cuenta sin clínica con el rol de la invitación; la contraseña se guarda cifrada y ya se puede entrar', async () => {
    const { token } = crearInvitacion(db, sa().id, { nombre: 'Sofía Torres', email: 'sofia@vet.test', rol: 'EDITOR_CONTENIDO' });
    const res = await aceptar(token, { password: 'ClaveNueva123' });
    const data = esperarExito(res, 201);
    expect(data.usuario).toMatchObject({ nombre: 'Sofía Torres', email: 'sofia@vet.test', rol: 'EDITOR_CONTENIDO', clinicaId: null, activo: true });
    noFiltraPassword(res);
    const fila = db.$tabla('usuario').find((u) => u.email === 'sofia@vet.test');
    expect(fila.password).not.toBe('ClaveNueva123');
    expect(db.$tabla('invitacion')[0].aceptadaEn).toBeInstanceOf(Date);

    const login = await api().post('/api/auth/login').send({ email: 'sofia@vet.test', password: 'ClaveNueva123' });
    expect(esperarExito(login).usuario.rol).toBe('EDITOR_CONTENIDO');
    esperarExito(await api().get('/api/banners').set({ Authorization: `Bearer ${login.body.data.token}` }));
  });

  it('el enlace sirve una sola vez: la segunda vez responde 404', async () => {
    const { token } = crearInvitacion(db, sa().id);
    esperarExito(await aceptar(token, { password: PASSWORD }), 201);
    esperarError(await aceptar(token, { password: PASSWORD }), 404, 'INVITACION_NO_ENCONTRADA');
  });

  it('vencida: 410; desconocida: 404; el correo ya registrado mientras tanto: 409 EMAIL_DUPLICADO', async () => {
    esperarError(await aceptar('A'.repeat(43), { password: PASSWORD }), 404, 'INVITACION_NO_ENCONTRADA');
    const duplicada = crearInvitacion(db, sa().id, { email: esc.usuarios.cliente1.email });
    esperarError(await aceptar(duplicada.token, { password: PASSWORD }), 409, 'EMAIL_DUPLICADO');
    const vencida = crearInvitacion(db, sa().id);
    moverReloj(Date.now() + 8 * 24 * 60 * 60 * 1000);
    esperarError(await aceptar(vencida.token, { password: PASSWORD }), 410, 'INVITACION_EXPIRADA');
  });

  it('dos aceptaciones simultáneas: solo una encuentra la invitación abierta', async () => {
    const { fila, token } = crearInvitacion(db, sa().id);
    // Simula que otra petición la cerró entre la lectura y la actualización.
    const original = db.invitacion.updateMany;
    jest.spyOn(db.invitacion, 'updateMany').mockImplementationOnce(async (args) => {
      await original({ where: { id: fila.id }, data: { aceptadaEn: new Date() } });
      return original(args);
    });
    esperarError(await aceptar(token, { password: PASSWORD }), 404, 'INVITACION_NO_ENCONTRADA');
    expect(db.$tabla('usuario').filter((u) => u.email === fila.email)).toHaveLength(0);
  });

  it('rechaza contraseñas cortas o largas, campos desconocidos y cuerpo vacío (400)', async () => {
    const { token } = crearInvitacion(db, sa().id);
    for (const body of [{ password: 'corta' }, { password: 'x'.repeat(73) }, { password: PASSWORD, rol: 'SUPER_ADMIN' }, {}]) {
      esperarError(await aceptar(token, body), 400, 'VALIDATION_ERROR');
    }
    expect(db.$tabla('invitacion')[0].aceptadaEn).toBeNull();
  });
});
