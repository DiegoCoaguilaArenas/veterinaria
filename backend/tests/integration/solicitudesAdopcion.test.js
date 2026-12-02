jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración de las SOLICITUDES DE ADOPCIÓN sobre la app completa con el Prisma falso: crear (CLIENTE; sin duplicadas,
// límite de pendientes, solo mascotas abiertas), consultar por rol (el cliente solo ve las suyas; el personal, las de su
// clínica con el contacto), contador y marca de leída, y la máquina de estados (aprobar = la mascota pasa a ADOPTADA y las
// demás quedan «en conflicto» SIN rechazarse solas; rechazar con motivo; cancelar). Siempre se verifica también la BD falsa.

const crypto = require('crypto');
const db = require('../../src/config/prisma');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearMascotaAdopcion, crearFotoAdopcion, crearSolicitudAdopcion } = require('../helpers/factories');
const { espiarErrores } = require('../helpers/logs');

let esc;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
});

const RUTA = '/api/solicitudes-adopcion';
const deMascota = (id) => `/api/adopciones/${id}/solicitudes`;

function pedir(metodo, ruta, quien, body) {
  let req = api()[metodo.toLowerCase()](ruta);
  if (quien) req = req.set('Authorization', bearer(quien));
  return body === undefined ? req : req.send(body);
}

const solicitudes = () => db.$tabla('solicitudAdopcion');
const filaSolicitud = (id) => solicitudes().find((s) => s.id === id);
const filaMascota = (id) => db.$tabla('mascotaAdopcion').find((m) => m.id === id);
const idInexistente = () => crypto.randomUUID();
const campos = (error) => error.details.map((d) => d.campo);
const MENSAJE = 'Tengo jardín y mucho tiempo para dedicarle. Ya tuve perros.';
const cuerpo = (over = {}) => ({ mensaje: MENSAJE, ...over });
const aprobar = (id, quien = esc.usuarios.adminA) => pedir('PATCH', `${RUTA}/${id}/estado`, quien, { estado: 'APROBADA' });
const PERSONAL = [['ADMIN_CLINICA', 'adminA'], ['VETERINARIO', 'vetA1']];

describe('POST /api/adopciones/:id/solicitudes', () => {
  it('el CLIENTE crea una solicitud PENDIENTE (201) con su teléfono de contacto y la vista del cliente (sin contacto del personal)', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Luna' });
    crearFotoAdopcion(db, m.id, { archivo: true });
    const res = await pedir('POST', deMascota(m.id), esc.usuarios.cliente1, cuerpo({ telefonoContacto: '+51 999 111 222' }));
    const dato = esperarExito(res, 201);
    expect(dato).toMatchObject({
      estado: 'PENDIENTE',
      mensaje: MENSAJE,
      telefonoContacto: '+51 999 111 222',
      motivoRechazo: null,
      respondidaEn: null,
      mascota: { id: m.id, nombre: 'Luna', especieNombre: 'Perro', estado: 'DISPONIBLE', clinica: { id: esc.clinicas.A.id, slug: esc.clinicas.A.slug } },
    });
    expect(dato.mascota.portadaUrl).toContain(`/public/adopciones/${m.id}/fotos/`);
    expect(dato).not.toHaveProperty('cliente');
    expect(dato).not.toHaveProperty('leida');
    expect(dato).not.toHaveProperty('enConflicto');
    expect(filaSolicitud(dato.id)).toMatchObject({ clienteId: esc.usuarios.cliente1.id, mascotaAdopcionId: m.id, leidaEn: null });
  });

  it('el teléfono es opcional (null); también admite una mascota EN_PROCESO', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id, { estado: 'EN_PROCESO' });
    expect(esperarExito(await pedir('POST', deMascota(m.id), esc.usuarios.cliente1, cuerpo()), 201).telefonoContacto).toBeNull();
  });

  it('no se puede tener DOS pendientes para la misma mascota (409 SOLICITUD_ADOPCION_DUPLICADA); otro cliente sí; tras cancelar, sí', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    const primera = esperarExito(await pedir('POST', deMascota(m.id), esc.usuarios.cliente1, cuerpo()), 201);
    esperarError(await pedir('POST', deMascota(m.id), esc.usuarios.cliente1, cuerpo()), 409, 'SOLICITUD_ADOPCION_DUPLICADA');
    expect(solicitudes()).toHaveLength(1);
    esperarExito(await pedir('POST', deMascota(m.id), esc.usuarios.cliente2, cuerpo()), 201);
    esperarExito(await pedir('PATCH', `${RUTA}/${primera.id}/estado`, esc.usuarios.cliente1, { estado: 'CANCELADA' }));
    esperarExito(await pedir('POST', deMascota(m.id), esc.usuarios.cliente1, cuerpo()), 201);
  });

  it('dos solicitudes simultáneas del mismo cliente: una se crea y la otra recibe 409 (se serializan con el candado)', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    const [r1, r2] = await Promise.all([
      pedir('POST', deMascota(m.id), esc.usuarios.cliente1, cuerpo()),
      pedir('POST', deMascota(m.id), esc.usuarios.cliente1, cuerpo()),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    expect(solicitudes()).toHaveLength(1);
  });

  it('máximo 5 pendientes por cliente: la sexta -> 409 LIMITE_SOLICITUDES_PENDIENTES; las ya respondidas no cuentan', async () => {
    const ms = Array.from({ length: 6 }, () => crearMascotaAdopcion(db, esc.clinicas.A.id));
    for (let i = 0; i < 5; i += 1) esperarExito(await pedir('POST', deMascota(ms[i].id), esc.usuarios.cliente1, cuerpo()), 201);
    esperarError(await pedir('POST', deMascota(ms[5].id), esc.usuarios.cliente1, cuerpo()), 409, 'LIMITE_SOLICITUDES_PENDIENTES');
    expect(solicitudes()).toHaveLength(5);
    await db.solicitudAdopcion.updateMany({ where: { mascotaAdopcionId: ms[0].id }, data: { estado: 'RECHAZADA', motivoRechazo: 'No cumple los requisitos' } });
    esperarExito(await pedir('POST', deMascota(ms[5].id), esc.usuarios.cliente1, cuerpo()), 201);
  });

  it('una mascota ADOPTADA -> 409 MASCOTA_NO_DISPONIBLE; inexistente o de clínica suspendida -> 404 MASCOTA_ADOPCION_NO_ENCONTRADA', async () => {
    const adoptada = crearMascotaAdopcion(db, esc.clinicas.A.id, { estado: 'ADOPTADA' });
    const suspendida = crearMascotaAdopcion(db, esc.clinicas.S.id);
    esperarError(await pedir('POST', deMascota(adoptada.id), esc.usuarios.cliente1, cuerpo()), 409, 'MASCOTA_NO_DISPONIBLE');
    esperarError(await pedir('POST', deMascota(suspendida.id), esc.usuarios.cliente1, cuerpo()), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
    esperarError(await pedir('POST', deMascota(idInexistente()), esc.usuarios.cliente1, cuerpo()), 404, 'MASCOTA_ADOPCION_NO_ENCONTRADA');
    expect(solicitudes()).toHaveLength(0);
  });

  it.each([
    ['sin mensaje', {}, 'mensaje'],
    ['mensaje de 9 caracteres', { mensaje: 'muy corto' }, 'mensaje'],
    ['mensaje de 1001 caracteres', { mensaje: 'a'.repeat(1001) }, 'mensaje'],
    ['teléfono con letras', { mensaje: MENSAJE, telefonoContacto: 'abc12345' }, 'telefonoContacto'],
    ['teléfono demasiado corto', { mensaje: MENSAJE, telefonoContacto: '12345' }, 'telefonoContacto'],
    ['clienteId en el cuerpo', { mensaje: MENSAJE, clienteId: crypto.randomUUID() }, 'clienteId'],
    ['estado en el cuerpo', { mensaje: MENSAJE, estado: 'APROBADA' }, 'estado'],
  ])('%s -> 400 VALIDATION_ERROR y no se crea nada', async (_n, body, campo) => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    expect(campos(esperarError(await pedir('POST', deMascota(m.id), esc.usuarios.cliente1, body), 400, 'VALIDATION_ERROR'))).toContain(campo);
    expect(solicitudes()).toHaveLength(0);
  });

  it.each([['ADMIN_CLINICA', 'adminA'], ['VETERINARIO', 'vetA1'], ['SUPER_ADMIN', 'superAdmin']])('%s -> 403 (solo el CLIENTE solicita); sin token -> 401', async (_r, clave) => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    esperarError(await pedir('POST', deMascota(m.id), esc.usuarios[clave], {}), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('POST', deMascota(m.id), undefined, cuerpo()), 401, 'TOKEN_INVALIDO');
    expect(solicitudes()).toHaveLength(0);
  });

  it('id de mascota inválido -> 400; toma los candados de la mascota y del cliente; un fallo a mitad no deja nada', async () => {
    esperarError(await pedir('POST', deMascota('no-es-uuid'), esc.usuarios.cliente1, cuerpo()), 400, 'VALIDATION_ERROR');
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    espiarErrores();
    db.$failNext('solicitudAdopcion', 'create', new Error('boom'));
    esperarError(await pedir('POST', deMascota(m.id), esc.usuarios.cliente1, cuerpo()), 500, 'ERROR_INTERNO');
    expect(solicitudes()).toHaveLength(0);
    esperarExito(await pedir('POST', deMascota(m.id), esc.usuarios.cliente1, cuerpo()), 201);
    const claves = db.$calls.queryRaw.map((c) => c.values[0]);
    expect(claves).toEqual(expect.arrayContaining([`adopcion:${m.id}`, `adopcion-cliente:${esc.usuarios.cliente1.id}`]));
  });
});

describe('GET /api/solicitudes-adopcion y bandeja', () => {
  let m;
  beforeEach(() => {
    m = crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Luna' });
  });

  it('el CLIENTE solo ve las suyas (de cualquier clínica), de la más reciente a la más antigua, sin contacto', async () => {
    const mB = crearMascotaAdopcion(db, esc.clinicas.B.id, { nombre: 'Canela' });
    const vieja = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id, { createdAt: new Date('2030-01-01T10:00:00Z') });
    const nueva = crearSolicitudAdopcion(db, mB.id, esc.usuarios.cliente1.id, { createdAt: new Date('2030-02-01T10:00:00Z') });
    crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente2.id);
    const res = await pedir('GET', RUTA, esc.usuarios.cliente1);
    const datos = esperarExito(res);
    expect(datos.map((d) => d.id)).toEqual([nueva.id, vieja.id]);
    expect(res.body.meta).toEqual({ total: 2, pagina: 1, limite: 12, paginas: 1 });
    expect(res.text).not.toContain(esc.usuarios.cliente2.email);
    expect(res.text).not.toContain('"cliente"');
    expect(res.text).not.toContain('"leida"');
  });

  it.each(PERSONAL)('%s ve las solicitudes de SU clínica con leida, enConflicto y el contacto del cliente; nunca las de otra', async (_r, clave) => {
    const mio = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id, { telefonoContacto: '999888777' });
    crearSolicitudAdopcion(db, crearMascotaAdopcion(db, esc.clinicas.B.id).id, esc.usuarios.cliente1.id);
    const datos = esperarExito(await pedir('GET', RUTA, esc.usuarios[clave]));
    expect(datos.map((d) => d.id)).toEqual([mio.id]);
    expect(datos[0]).toMatchObject({
      leida: false,
      enConflicto: false,
      telefonoContacto: '999888777',
      cliente: { id: esc.usuarios.cliente1.id, nombre: esc.usuarios.cliente1.nombre, email: esc.usuarios.cliente1.email, telefono: esc.usuarios.cliente1.telefono },
    });
  });

  it('«en conflicto»: una PENDIENTE sobre una mascota ya ADOPTADA; las respondidas no', async () => {
    const ganadora = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id, { createdAt: new Date('2030-01-01T00:00:00Z') });
    const pendiente = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente2.id, { createdAt: new Date('2030-01-02T00:00:00Z') });
    esperarExito(await aprobar(ganadora.id));
    const datos = esperarExito(await pedir('GET', RUTA, esc.usuarios.adminA));
    const por = Object.fromEntries(datos.map((d) => [d.id, d]));
    expect(por[ganadora.id]).toMatchObject({ estado: 'APROBADA', enConflicto: false });
    expect(por[pendiente.id]).toMatchObject({ estado: 'PENDIENTE', enConflicto: true });
  });

  it('filtro por estado y paginación (meta correcta)', async () => {
    for (let i = 0; i < 3; i += 1) crearSolicitudAdopcion(db, crearMascotaAdopcion(db, esc.clinicas.A.id).id, esc.usuarios.cliente1.id, { estado: 'CANCELADA', createdAt: new Date(2030, 0, i + 1) });
    crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
    const res = await pedir('GET', `${RUTA}?estado=CANCELADA&limite=2&pagina=2`, esc.usuarios.adminA);
    expect(esperarExito(res)).toHaveLength(1);
    expect(res.body.meta).toEqual({ total: 3, pagina: 2, limite: 2, paginas: 2 });
    expect(esperarExito(await pedir('GET', `${RUTA}?estado=PENDIENTE`, esc.usuarios.adminA))).toHaveLength(1);
  });

  it.each([['estado desconocido', 'estado=X'], ['limite 51', 'limite=51'], ['pagina 0', 'pagina=0'], ['parámetro desconocido', 'q=x']])('%s -> 400', async (_n, q) => {
    esperarError(await pedir('GET', `${RUTA}?${q}`, esc.usuarios.cliente1), 400, 'VALIDATION_ERROR');
  });

  it('SUPER_ADMIN -> 403; sin token -> 401; un SUPER_ADMIN que llegara al servicio -> 403 defensivo', async () => {
    esperarError(await pedir('GET', RUTA, esc.usuarios.superAdmin), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('GET', RUTA), 401, 'TOKEN_INVALIDO');
    const servicio = require('../../src/modules/solicitudesAdopcion/solicitudAdopcion.service');
    await expect(servicio.listar(esc.usuarios.superAdmin, { pagina: 1, limite: 12 })).rejects.toMatchObject({ status: 403, code: 'ROL_NO_PERMITIDO' });
  });

  it('resumen: pendientes y no leídas de SU clínica (las respondidas y las de otra clínica no cuentan); solo el personal', async () => {
    crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
    crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente2.id, { leidaEn: new Date() });
    crearSolicitudAdopcion(db, crearMascotaAdopcion(db, esc.clinicas.A.id).id, esc.usuarios.cliente1.id, { estado: 'RECHAZADA', motivoRechazo: 'No cumple los requisitos' });
    crearSolicitudAdopcion(db, crearMascotaAdopcion(db, esc.clinicas.B.id).id, esc.usuarios.cliente1.id);
    for (const clave of ['adminA', 'vetA1']) expect(esperarExito(await pedir('GET', `${RUTA}/resumen`, esc.usuarios[clave]))).toEqual({ pendientes: 2, noLeidas: 1, vencidas: 0 });
    expect(esperarExito(await pedir('GET', `${RUTA}/resumen`, esc.usuarios.adminB))).toEqual({ pendientes: 1, noLeidas: 1, vencidas: 0 });
    esperarError(await pedir('GET', `${RUTA}/resumen`, esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('GET', `${RUTA}/resumen`, esc.usuarios.superAdmin), 403, 'ROL_NO_PERMITIDO');
  });

  it.each(PERSONAL)('%s marca leída: pone leidaEn una vez y es idempotente (no pisa la primera lectura)', async (_r, clave) => {
    const s = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
    expect(esperarExito(await pedir('PATCH', `${RUTA}/${s.id}/leida`, esc.usuarios[clave])).leida).toBe(true);
    const primera = filaSolicitud(s.id).leidaEn;
    expect(primera).toBeInstanceOf(Date);
    await new Promise((r) => setTimeout(r, 5));
    expect(esperarExito(await pedir('PATCH', `${RUTA}/${s.id}/leida`, esc.usuarios[clave])).leida).toBe(true);
    expect(filaSolicitud(s.id).leidaEn.getTime()).toBe(primera.getTime());
  });

  it('marcar leída: de otra clínica o inexistente -> 404; CLIENTE -> 403; id inválido -> 400; el cliente ajeno no ve nada', async () => {
    const s = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
    esperarError(await pedir('PATCH', `${RUTA}/${s.id}/leida`, esc.usuarios.adminB), 404, 'SOLICITUD_ADOPCION_NO_ENCONTRADA');
    esperarError(await pedir('PATCH', `${RUTA}/${idInexistente()}/leida`, esc.usuarios.adminA), 404, 'SOLICITUD_ADOPCION_NO_ENCONTRADA');
    esperarError(await pedir('PATCH', `${RUTA}/${s.id}/leida`, esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('PATCH', `${RUTA}/no-es-uuid/leida`, esc.usuarios.adminA), 400, 'VALIDATION_ERROR');
    expect(filaSolicitud(s.id).leidaEn).toBeNull();
  });
});

describe('PATCH /api/solicitudes-adopcion/:id/estado', () => {
  let m;
  let s1;
  let s2;
  beforeEach(() => {
    m = crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Luna' });
    s1 = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
    s2 = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente2.id);
  });
  const cambiar = (id, quien, body) => pedir('PATCH', `${RUTA}/${id}/estado`, quien, body);

  describe('aprobar', () => {
    it.each(PERSONAL)('%s aprueba: la solicitud queda APROBADA, la mascota ADOPTADA con adoptadaEn y las demás NO se rechazan solas', async (_r, clave) => {
      const dato = esperarExito(await aprobar(s1.id, esc.usuarios[clave]));
      expect(dato).toMatchObject({ estado: 'APROBADA', leida: true, enConflicto: false, mascota: { estado: 'ADOPTADA' } });
      expect(dato.respondidaEn).toBeTruthy();
      expect(filaMascota(m.id)).toMatchObject({ estado: 'ADOPTADA' });
      expect(filaMascota(m.id).adoptadaEn).toBeInstanceOf(Date);
      expect(filaSolicitud(s2.id)).toMatchObject({ estado: 'PENDIENTE', motivoRechazo: null, respondidaEn: null }); // sigue pendiente (en conflicto)
    });

    it('también aprueba una mascota EN_PROCESO', async () => {
      await db.mascotaAdopcion.updateMany({ where: { id: m.id }, data: { estado: 'EN_PROCESO' } });
      esperarExito(await aprobar(s1.id));
      expect(filaMascota(m.id).estado).toBe('ADOPTADA');
    });

    it('con otra solicitud ya aprobada -> 409 MASCOTA_NO_DISPONIBLE, la segunda sigue PENDIENTE y no cambia nada', async () => {
      esperarExito(await aprobar(s1.id));
      const adoptadaEn = filaMascota(m.id).adoptadaEn.getTime();
      esperarError(await aprobar(s2.id), 409, 'MASCOTA_NO_DISPONIBLE');
      expect(filaSolicitud(s2.id).estado).toBe('PENDIENTE');
      expect(filaMascota(m.id).adoptadaEn.getTime()).toBe(adoptadaEn);
    });

    it('dos aprobaciones simultáneas: se aprueba UNA y la otra recibe 409 (candado de la mascota)', async () => {
      const [r1, r2] = await Promise.all([aprobar(s1.id), aprobar(s2.id, esc.usuarios.vetA1)]);
      expect([r1.status, r2.status].sort()).toEqual([200, 409]);
      expect(solicitudes().filter((s) => s.estado === 'APROBADA')).toHaveLength(1);
      expect(solicitudes().filter((s) => s.estado === 'PENDIENTE')).toHaveLength(1);
    });

    it('aprobar dos veces la misma -> 422 TRANSICION_INVALIDA', async () => {
      esperarExito(await aprobar(s1.id));
      esperarError(await aprobar(s1.id), 422, 'TRANSICION_INVALIDA');
    });

    it('toma el candado de la mascota', async () => {
      await aprobar(s1.id);
      expect(db.$calls.queryRaw.some((c) => c.sql.includes('pg_advisory_xact_lock') && c.values[0] === `adopcion:${m.id}`)).toBe(true);
    });

    it('si la solicitud ya no está PENDIENTE al escribir (carrera con una cancelación) -> 409 CONFLICTO_ESTADO y la mascota NO se adopta', async () => {
      const real = db.solicitudAdopcion.updateMany.bind(db.solicitudAdopcion);
      jest.spyOn(db.solicitudAdopcion, 'updateMany').mockImplementationOnce(async (args) => {
        await real({ where: { id: s1.id }, data: { estado: 'CANCELADA' } }); // el cliente cancela justo antes
        return real(args);
      });
      esperarError(await aprobar(s1.id), 409, 'CONFLICTO_ESTADO');
      expect(filaMascota(m.id).estado).toBe('DISPONIBLE'); // la transacción se revirtió
    });

    it('un error inesperado a mitad revierte todo (la mascota sigue disponible)', async () => {
      espiarErrores();
      db.$failNext('solicitudAdopcion', 'updateMany', new Error('boom'));
      esperarError(await aprobar(s1.id), 500, 'ERROR_INTERNO');
      expect(filaMascota(m.id).estado).toBe('DISPONIBLE');
      expect(filaSolicitud(s1.id).estado).toBe('PENDIENTE');
    });
  });

  describe('rechazar', () => {
    it('con motivo: queda RECHAZADA con el motivo, leída y con respondidaEn; no toca la mascota', async () => {
      const dato = esperarExito(await cambiar(s1.id, esc.usuarios.vetA1, { estado: 'RECHAZADA', motivoRechazo: 'Ya hay otra familia en proceso' }));
      expect(dato).toMatchObject({ estado: 'RECHAZADA', motivoRechazo: 'Ya hay otra familia en proceso', leida: true });
      expect(dato.respondidaEn).toBeTruthy();
      expect(filaMascota(m.id).estado).toBe('DISPONIBLE');
    });

    it('se puede rechazar una solicitud «en conflicto» (mascota ya adoptada) y el cliente ve el motivo', async () => {
      esperarExito(await aprobar(s1.id));
      esperarExito(await cambiar(s2.id, esc.usuarios.adminA, { estado: 'RECHAZADA', motivoRechazo: 'Otra solicitud fue aprobada' }));
      const visto = esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente2));
      expect(visto[0]).toMatchObject({ estado: 'RECHAZADA', motivoRechazo: 'Otra solicitud fue aprobada' });
    });

    it.each([
      ['sin motivo', { estado: 'RECHAZADA' }],
      ['motivo de 4 caracteres', { estado: 'RECHAZADA', motivoRechazo: 'nope' }],
      ['motivo de 501 caracteres', { estado: 'RECHAZADA', motivoRechazo: 'a'.repeat(501) }],
    ])('%s -> 400 VALIDATION_ERROR y sigue PENDIENTE', async (_n, body) => {
      esperarError(await cambiar(s1.id, esc.usuarios.adminA, body), 400, 'VALIDATION_ERROR');
      expect(filaSolicitud(s1.id).estado).toBe('PENDIENTE');
    });
  });

  describe('cancelar (CLIENTE)', () => {
    it('el CLIENTE cancela la suya mientras está PENDIENTE; no es una respuesta (respondidaEn null) ni toca la mascota', async () => {
      const dato = esperarExito(await cambiar(s1.id, esc.usuarios.cliente1, { estado: 'CANCELADA' }));
      expect(dato).toMatchObject({ estado: 'CANCELADA', respondidaEn: null });
      expect(dato).not.toHaveProperty('cliente');
      expect(filaMascota(m.id).estado).toBe('DISPONIBLE');
    });

    it('también puede cancelar una «en conflicto»; y cancelar dos veces -> 422', async () => {
      esperarExito(await aprobar(s1.id));
      esperarExito(await cambiar(s2.id, esc.usuarios.cliente2, { estado: 'CANCELADA' }));
      esperarError(await cambiar(s2.id, esc.usuarios.cliente2, { estado: 'CANCELADA' }), 422, 'TRANSICION_INVALIDA');
    });

    it('otro cliente -> 404 (no se revela); el personal no cancela (403); el cliente no aprueba ni rechaza (403)', async () => {
      esperarError(await cambiar(s1.id, esc.usuarios.cliente2, { estado: 'CANCELADA' }), 404, 'SOLICITUD_ADOPCION_NO_ENCONTRADA');
      esperarError(await cambiar(s1.id, esc.usuarios.adminA, { estado: 'CANCELADA' }), 403, 'ROL_NO_PERMITIDO');
      esperarError(await cambiar(s1.id, esc.usuarios.cliente1, { estado: 'APROBADA' }), 403, 'ROL_NO_PERMITIDO');
      esperarError(await cambiar(s1.id, esc.usuarios.cliente1, { estado: 'RECHAZADA', motivoRechazo: 'quiero rechazarla' }), 403, 'ROL_NO_PERMITIDO');
      expect(filaSolicitud(s1.id).estado).toBe('PENDIENTE');
    });

    it('una aprobada o rechazada ya no se cancela (422)', async () => {
      esperarExito(await aprobar(s1.id));
      esperarError(await cambiar(s1.id, esc.usuarios.cliente1, { estado: 'CANCELADA' }), 422, 'TRANSICION_INVALIDA');
    });
  });

  describe('alcance y validación', () => {
    it('otra clínica -> 404 y nada cambia; inexistente -> 404', async () => {
      esperarError(await aprobar(s1.id, esc.usuarios.adminB), 404, 'SOLICITUD_ADOPCION_NO_ENCONTRADA');
      esperarError(await aprobar(idInexistente()), 404, 'SOLICITUD_ADOPCION_NO_ENCONTRADA');
      expect(filaSolicitud(s1.id).estado).toBe('PENDIENTE');
      expect(filaMascota(m.id).estado).toBe('DISPONIBLE');
    });

    it('SUPER_ADMIN -> 403 aunque el id y el cuerpo sean inválidos; sin token -> 401', async () => {
      esperarError(await pedir('PATCH', `${RUTA}/no-es-uuid/estado`, esc.usuarios.superAdmin, { x: 1 }), 403, 'ROL_NO_PERMITIDO');
      esperarError(await pedir('PATCH', `${RUTA}/${s1.id}/estado`, undefined, { estado: 'APROBADA' }), 401, 'TOKEN_INVALIDO');
    });

    it.each([
      ['sin estado', {}],
      ['estado desconocido', { estado: 'VOLANDO' }],
      ['campo desconocido', { estado: 'APROBADA', clienteId: 'x' }],
    ])('%s -> 400 VALIDATION_ERROR', async (_n, body) => {
      esperarError(await cambiar(s1.id, esc.usuarios.adminA, body), 400, 'VALIDATION_ERROR');
    });

    it('una transición a PENDIENTE no existe (422)', async () => {
      esperarError(await cambiar(s1.id, esc.usuarios.adminA, { estado: 'PENDIENTE' }), 422, 'TRANSICION_INVALIDA');
    });
  });
});

describe('servicio: lectura de una solicitud ajena o inexistente', () => {
  it('obtener devuelve 404 SOLICITUD_ADOPCION_NO_ENCONTRADA (p. ej. si desaparece entre crear y leer)', async () => {
    const servicio = require('../../src/modules/solicitudesAdopcion/solicitudAdopcion.service');
    await expect(servicio.obtener(esc.usuarios.cliente1, idInexistente())).rejects.toMatchObject({ status: 404, code: 'SOLICITUD_ADOPCION_NO_ENCONTRADA' });
  });
});

describe('privacidad del contacto del cliente', () => {
  it('el correo y el teléfono del cliente solo salen para el personal de la clínica de la mascota (nunca el público ni otra clínica ni otro cliente)', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id);
    const s = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id, { telefonoContacto: '999000111' });
    const email = esc.usuarios.cliente1.email;

    expect((await pedir('GET', RUTA, esc.usuarios.adminA)).text).toContain(email);
    expect((await pedir('GET', RUTA, esc.usuarios.adminA)).text).not.toContain('"password"');
    expect((await pedir('GET', RUTA, esc.usuarios.adminB)).text).not.toContain(email);
    expect((await pedir('GET', RUTA, esc.usuarios.cliente2)).text).not.toContain(email);
    expect((await api().get(`/api/public/adopciones/${m.id}`)).text).not.toContain(email);
    expect((await api().get('/api/public/adopciones')).text).not.toContain('999000111');
    const alCliente = (await pedir('GET', RUTA, esc.usuarios.cliente1)).text;
    expect(alCliente).toContain('999000111'); // su propio teléfono sí
    expect(alCliente).not.toContain('"cliente"');
    expect(s.id).toBeDefined();
  });
});

describe('Solicitudes vencidas (mejora C2)', () => {
  const hace = (dias) => new Date(Date.now() - dias * 24 * 60 * 60 * 1000);

  function conEdades() {
    const m1 = crearMascotaAdopcion(db, esc.clinicas.A.id);
    const m2 = crearMascotaAdopcion(db, esc.clinicas.A.id);
    const mB = crearMascotaAdopcion(db, esc.clinicas.B.id);
    return {
      vieja: crearSolicitudAdopcion(db, m1.id, esc.usuarios.cliente1.id, { createdAt: hace(31) }),
      justo: crearSolicitudAdopcion(db, m2.id, esc.usuarios.cliente1.id, { createdAt: hace(29) }),
      nueva: crearSolicitudAdopcion(db, m1.id, esc.usuarios.cliente2.id, { createdAt: hace(2) }),
      vieja2: crearSolicitudAdopcion(db, m2.id, esc.usuarios.cliente2.id, { estado: 'RECHAZADA', motivoRechazo: 'No cumple', createdAt: hace(90) }),
      deB: crearSolicitudAdopcion(db, mB.id, esc.usuarios.cliente1.id, { createdAt: hace(45) }),
    };
  }

  it.each(PERSONAL)('%s: la bandeja marca vencida solo en las PENDIENTES de más de 30 días', async (_r, clave) => {
    const { vieja, justo, nueva, vieja2 } = conEdades();
    const filas = esperarExito(await pedir('GET', RUTA, esc.usuarios[clave]));
    const vencida = (x) => filas.find((f) => f.id === x.id).vencida;
    expect([vencida(vieja), vencida(justo), vencida(nueva), vencida(vieja2)]).toEqual([true, false, false, false]);
  });

  it('el CLIENTE nunca recibe la marca vencida', async () => {
    const { vieja } = conEdades();
    const filas = esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente1));
    expect(filas.find((f) => f.id === vieja.id)).not.toHaveProperty('vencida');
  });

  it('el resumen cuenta las vencidas de SU clínica', async () => {
    conEdades();
    for (const clave of ['adminA', 'vetA1']) {
      expect(esperarExito(await pedir('GET', RUTA + '/resumen', esc.usuarios[clave]))).toEqual({ pendientes: 3, noLeidas: 3, vencidas: 1 });
    }
    expect(esperarExito(await pedir('GET', RUTA + '/resumen', esc.usuarios.adminB))).toEqual({ pendientes: 1, noLeidas: 1, vencidas: 1 });
  });

  it('cerrar una vencida es un rechazo normal con el motivo automático', async () => {
    const { vieja } = conEdades();
    const res = await pedir('PATCH', RUTA + '/' + vieja.id + '/estado', esc.usuarios.adminA, { estado: 'RECHAZADA', motivoRechazo: 'Sin respuesta de la clínica' });
    expect(esperarExito(res)).toMatchObject({ estado: 'RECHAZADA', motivoRechazo: 'Sin respuesta de la clínica', vencida: false });
    expect(esperarExito(await pedir('GET', RUTA + '/resumen', esc.usuarios.adminA)).vencidas).toBe(0);
  });
});

describe('Aprobar crea la Mascota del adoptante (mejora C3)', () => {
  const mascotasDe = (clienteId) => db.$tabla('mascota').filter((m) => m.usuarioId === clienteId);

  it('al aprobar, el cliente recibe una Mascota con nombre, especie legible, raza y fecha de nacimiento aproximada', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Rocky', especie: 'PERRO', raza: 'Mestizo', edadMeses: 30 });
    const s = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
    esperarExito(await aprobar(s.id));

    const creadas = mascotasDe(esc.usuarios.cliente1.id).filter((x) => x.nombre === 'Rocky');
    expect(creadas).toHaveLength(1);
    expect(creadas[0]).toMatchObject({ nombre: 'Rocky', especie: 'Perro', raza: 'Mestizo' });
    const esperada = new Date();
    esperada.setUTCMonth(esperada.getUTCMonth() - 30);
    expect(Math.abs(creadas[0].fechaNacimiento.getTime() - esperada.getTime())).toBeLessThan(4 * 24 * 60 * 60 * 1000);
    // La ve el cliente en «Mis mascotas» y ya puede reservar citas con ella.
    const suyas = esperarExito(await pedir('GET', '/api/mascotas', esc.usuarios.cliente1));
    expect(suyas.map((x) => x.nombre)).toContain('Rocky');
  });

  it('la mascota es del ADOPTANTE aprobado, no de otros clientes que también la pidieron', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Adoptado-Gato', especie: 'GATO' });
    const s1 = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
    crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente2.id);
    esperarExito(await aprobar(s1.id));
    expect(mascotasDe(esc.usuarios.cliente1.id).some((x) => x.nombre === 'Adoptado-Gato' && x.especie === 'Gato')).toBe(true);
    expect(mascotasDe(esc.usuarios.cliente2.id).some((x) => x.nombre === 'Adoptado-Gato')).toBe(false);
  });

  it('si ya tiene una con ese nombre y especie, no se duplica', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Rocky', especie: 'PERRO' });
    const s = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
    db.$insert('mascota', { usuarioId: esc.usuarios.cliente1.id, nombre: 'Rocky', especie: 'Perro' });
    esperarExito(await aprobar(s.id));
    expect(mascotasDe(esc.usuarios.cliente1.id).filter((x) => x.nombre === 'Rocky')).toHaveLength(1);
  });

  it('el mismo nombre con otra especie sí crea otra mascota', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Rocky', especie: 'GATO' });
    const s = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
    db.$insert('mascota', { usuarioId: esc.usuarios.cliente1.id, nombre: 'Rocky', especie: 'Perro' });
    esperarExito(await aprobar(s.id));
    expect(mascotasDe(esc.usuarios.cliente1.id).filter((x) => x.nombre === 'Rocky').map((x) => x.especie).sort()).toEqual(['Gato', 'Perro']);
  });

  it('rechazar o cancelar NO crea ninguna mascota', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Rocky' });
    const s1 = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
    const s2 = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente2.id);
    esperarExito(await pedir('PATCH', RUTA + '/' + s1.id + '/estado', esc.usuarios.adminA, { estado: 'RECHAZADA', motivoRechazo: 'No cumple los requisitos' }));
    esperarExito(await pedir('PATCH', RUTA + '/' + s2.id + '/estado', esc.usuarios.cliente2, { estado: 'CANCELADA' }));
    expect(db.$tabla('mascota').filter((x) => x.nombre === 'Rocky')).toHaveLength(0);
  });

  it('una aprobación que pierde la carrera (mascota ya adoptada, 409) no crea la mascota', async () => {
    const m = crearMascotaAdopcion(db, esc.clinicas.A.id, { nombre: 'Rocky' });
    const s1 = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente1.id);
    const s2 = crearSolicitudAdopcion(db, m.id, esc.usuarios.cliente2.id);
    esperarExito(await aprobar(s1.id));
    esperarError(await aprobar(s2.id), 409, 'MASCOTA_NO_DISPONIBLE');
    expect(mascotasDe(esc.usuarios.cliente2.id).some((x) => x.nombre === 'Rocky')).toBe(false);
  });
});
