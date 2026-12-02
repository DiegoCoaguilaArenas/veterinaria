'use strict';

// Reglas puras y esquemas Zod de la adopción (sin Prisma ni Express): URL y orden de las fotos, serialización pública y del
// panel, máquina de estados de las solicitudes y «en conflicto».

const crypto = require('crypto');
const rules = require('../../src/modules/adopciones/adopcion.rules');
const sol = require('../../src/modules/solicitudesAdopcion/solicitudAdopcion.rules');
const {
  crearAdopcionSchema,
  actualizarAdopcionSchema,
  ordenFotosSchema,
  listarAdopcionesQuerySchema,
  listarAdopcionesPublicasQuerySchema,
} = require('../../src/modules/adopciones/adopcion.schema');
const { crearSolicitudSchema, cambiarEstadoSolicitudSchema, listarSolicitudesQuerySchema } = require('../../src/modules/solicitudesAdopcion/solicitudAdopcion.schema');
const { ESTADO_SOLICITUD_ADOPCION } = require('../../src/constants/tienda');
const { ROLES } = require('../../src/constants/roles');

const uuid = () => crypto.randomUUID();
const ahora = new Date('2030-01-01T10:00:00Z');
const issues = (esquema, valor) => {
  const r = esquema.safeParse(valor);
  return r.success ? null : r.error.issues.map((i) => i.path.join('.'));
};

const mascotaBase = (over = {}) => ({
  id: uuid(),
  clinicaId: uuid(),
  nombre: 'Luna',
  especie: 'PERRO',
  raza: null,
  sexo: 'HEMBRA',
  edadMeses: 18,
  tamano: 'MEDIANO',
  descripcion: 'Cariñosa',
  estadoSalud: null,
  vacunado: true,
  esterilizado: false,
  caracter: null,
  estado: 'DISPONIBLE',
  adoptadaEn: null,
  createdAt: ahora,
  updatedAt: ahora,
  ...over,
});
const foto = (mascotaId, orden, over = {}) => ({ id: uuid(), mascotaAdopcionId: mascotaId, clave: `adopciones/${'abcdef12'}-0000-4000-8000-00000000000${orden}.png`, orden, ...over });
const clinica = (over = {}) => ({ id: uuid(), nombre: 'Patitas', slug: 'patitas', direccion: 'Av. Larco 1', telefono: '+51 1 445 2300', estado: 'ACTIVA', latitud: -12.1, longitud: -77, ...over });

describe('fotos de adopción', () => {
  it('fotoUrl lleva el id de la mascota, el de la foto y ?v= de 8 caracteres de la clave', () => {
    const m = uuid();
    const f = foto(m, 0);
    expect(rules.fotoUrl(m, f)).toBe(`/public/adopciones/${m}/fotos/${f.id}?v=abcdef12`);
  });

  it('serializarFotos ordena por `orden` y nunca expone la clave; portadaUrl es la de orden 0 (o null sin fotos)', () => {
    const m = uuid();
    const f1 = foto(m, 1);
    const f0 = foto(m, 0);
    const fotos = rules.serializarFotos(m, [f1, f0]);
    expect(fotos.map((f) => [f.id, f.orden])).toEqual([[f0.id, 0], [f1.id, 1]]);
    expect(Object.keys(fotos[0]).sort()).toEqual(['id', 'orden', 'url']);
    expect(rules.portadaUrl(m, [f1, f0])).toBe(fotos[0].url);
    expect(rules.portadaUrl(m, [])).toBeNull();
    expect(rules.serializarFotos(m, [])).toEqual([]);
  });

  it('no modifica el arreglo recibido al ordenar', () => {
    const m = uuid();
    const original = [foto(m, 2), foto(m, 0), foto(m, 1)];
    const copia = [...original];
    rules.serializarFotos(m, original);
    rules.portadaUrl(m, original);
    expect(original).toEqual(copia);
  });

  describe('ordenValido', () => {
    const actuales = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    it.each([
      ['el mismo conjunto en otro orden', ['c', 'a', 'b'], true],
      ['el mismo orden', ['a', 'b', 'c'], true],
      ['falta una', ['a', 'b'], false],
      ['sobra una', ['a', 'b', 'c', 'd'], false],
      ['una ajena en lugar de una propia', ['a', 'b', 'x'], false],
      ['repetida', ['a', 'a', 'b'], false],
      ['vacía', [], false],
    ])('%s -> %s', (_n, ids, esperado) => {
      expect(rules.ordenValido(actuales, ids)).toBe(esperado);
    });
    it('sin fotos actuales solo vale una lista vacía', () => {
      expect(rules.ordenValido([], [])).toBe(true);
      expect(rules.ordenValido([], ['a'])).toBe(false);
    });
  });
});

describe('estados de la mascota', () => {
  it('ESTADOS_EDITABLES son DISPONIBLE y EN_PROCESO (ADOPTADA solo al aprobar) y está congelado', () => {
    expect(rules.ESTADOS_EDITABLES).toEqual(['DISPONIBLE', 'EN_PROCESO']);
    expect(Object.isFrozen(rules.ESTADOS_EDITABLES)).toBe(true);
  });
  it('estaAbierta: DISPONIBLE y EN_PROCESO sí; ADOPTADA no', () => {
    expect(rules.estaAbierta({ estado: 'DISPONIBLE' })).toBe(true);
    expect(rules.estaAbierta({ estado: 'EN_PROCESO' })).toBe(true);
    expect(rules.estaAbierta({ estado: 'ADOPTADA' })).toBe(false);
  });
});

describe('serialización de mascotas', () => {
  it('vista del personal: ficha completa, fotos, portada y solicitudes pendientes; especieNombre legible', () => {
    const m = mascotaBase({ especie: 'CONEJO' });
    const f = foto(m.id, 0);
    const s = rules.serializarMascota(m, [f], { solicitudesPendientes: 2 });
    expect(s).toMatchObject({ especieNombre: 'Conejo', clinicaId: m.clinicaId, solicitudesPendientes: 2, portadaUrl: rules.fotoUrl(m.id, f), adoptadaEn: null });
    expect(JSON.stringify(s)).not.toContain(f.clave);
    expect(rules.serializarMascota(m, []).solicitudesPendientes).toBe(0);
  });

  it('una especie desconocida (dato antiguo) cae en la clave como nombre', () => {
    expect(rules.serializarMascota(mascotaBase({ especie: 'DINOSAURIO' }), []).especieNombre).toBe('DINOSAURIO');
  });

  it('tarjeta pública: ficha corta y clínica con id, nombre, slug y dirección; distanciaKm solo si se pasa', () => {
    const m = { ...mascotaBase(), clinica: clinica() };
    const sin = rules.serializarTarjetaPublica(m, [], undefined);
    expect(sin).not.toHaveProperty('distanciaKm');
    expect(sin).not.toHaveProperty('descripcion');
    expect(sin).not.toHaveProperty('clinicaId');
    expect(Object.keys(sin.clinica).sort()).toEqual(['direccion', 'id', 'nombre', 'slug']);
    expect(rules.serializarTarjetaPublica(m, [], 3.21).distanciaKm).toBe(3.21);
    expect(rules.serializarTarjetaPublica(m, [], 0).distanciaKm).toBe(0);
  });

  it('detalle público: ficha completa y la clínica con su teléfono; sin coordenadas ni estado de la clínica', () => {
    const m = { ...mascotaBase({ estadoSalud: 'Sana' }), clinica: clinica() };
    const d = rules.serializarDetallePublico(m, [foto(m.id, 0)]);
    expect(d).toMatchObject({ estadoSalud: 'Sana', descripcion: 'Cariñosa', clinica: { telefono: '+51 1 445 2300' } });
    expect(Object.keys(d.clinica).sort()).toEqual(['direccion', 'id', 'nombre', 'slug', 'telefono']);
    expect(d).not.toHaveProperty('clinicaId');
    expect(d).not.toHaveProperty('adoptadaEn');
  });
});

describe('máquina de estados de las solicitudes', () => {
  const solicitud = (estado) => ({ estado });
  const admin = { rol: ROLES.ADMIN_CLINICA };
  const vet = { rol: ROLES.VETERINARIO };
  const cliente = { rol: ROLES.CLIENTE };

  it('TRANSICIONES es inmutable; los estados finales no tienen salidas', () => {
    expect(Object.isFrozen(sol.TRANSICIONES)).toBe(true);
    for (const f of ['APROBADA', 'RECHAZADA', 'CANCELADA']) expect(sol.TRANSICIONES[f]).toEqual({});
    expect(Object.keys(sol.TRANSICIONES).sort()).toEqual(Object.values(ESTADO_SOLICITUD_ADOPCION).sort());
  });

  it.each([
    ['PENDIENTE', 'APROBADA', ['ADMIN_CLINICA', 'VETERINARIO']],
    ['PENDIENTE', 'RECHAZADA', ['ADMIN_CLINICA', 'VETERINARIO']],
    ['PENDIENTE', 'CANCELADA', ['CLIENTE']],
  ])('%s -> %s lo hacen %j', (d, h, roles) => expect(sol.rolesDeTransicion(d, h)).toEqual(roles));

  it.each([['PENDIENTE', 'PENDIENTE'], ['APROBADA', 'CANCELADA'], ['RECHAZADA', 'APROBADA'], ['CANCELADA', 'PENDIENTE'], ['INVENTADO', 'APROBADA']])(
    '%s -> %s no existe (null)',
    (d, h) => expect(sol.rolesDeTransicion(d, h)).toBeNull()
  );

  describe('puedeTransicionar: orden transición (422) -> rol (403) -> motivo (400)', () => {
    it('permite lo permitido', () => {
      expect(sol.puedeTransicionar({ solicitud: solicitud('PENDIENTE'), nuevoEstado: 'APROBADA', user: admin })).toEqual({ permitido: true });
      expect(sol.puedeTransicionar({ solicitud: solicitud('PENDIENTE'), nuevoEstado: 'APROBADA', user: vet })).toEqual({ permitido: true });
      expect(sol.puedeTransicionar({ solicitud: solicitud('PENDIENTE'), nuevoEstado: 'CANCELADA', user: cliente })).toEqual({ permitido: true });
      expect(sol.puedeTransicionar({ solicitud: solicitud('PENDIENTE'), nuevoEstado: 'RECHAZADA', user: vet, motivoRechazo: 'otra familia' })).toEqual({ permitido: true });
    });

    it('transición inexistente -> 422 aunque el rol tampoco sirva', () => {
      expect(sol.puedeTransicionar({ solicitud: solicitud('APROBADA'), nuevoEstado: 'CANCELADA', user: admin })).toMatchObject({ permitido: false, status: 422, code: 'TRANSICION_INVALIDA' });
    });

    it.each([
      ['el CLIENTE aprueba', cliente, 'APROBADA'],
      ['el CLIENTE rechaza', cliente, 'RECHAZADA'],
      ['el personal cancela', admin, 'CANCELADA'],
      ['el veterinario cancela', vet, 'CANCELADA'],
    ])('%s -> 403 ROL_NO_PERMITIDO', (_n, user, hacia) => {
      expect(sol.puedeTransicionar({ solicitud: solicitud('PENDIENTE'), nuevoEstado: hacia, user, motivoRechazo: 'motivo' })).toMatchObject({ permitido: false, status: 403, code: 'ROL_NO_PERMITIDO' });
    });

    it('rechazar sin motivo -> 400 con el campo motivoRechazo', () => {
      expect(sol.puedeTransicionar({ solicitud: solicitud('PENDIENTE'), nuevoEstado: 'RECHAZADA', user: admin })).toMatchObject({
        permitido: false,
        status: 400,
        code: 'VALIDATION_ERROR',
        detalles: [{ campo: 'motivoRechazo', mensaje: expect.any(String) }],
      });
    });
  });

  it('estaEnConflicto: solo una PENDIENTE sobre una mascota ADOPTADA', () => {
    expect(sol.estaEnConflicto({ estado: 'PENDIENTE' }, { estado: 'ADOPTADA' })).toBe(true);
    expect(sol.estaEnConflicto({ estado: 'PENDIENTE' }, { estado: 'DISPONIBLE' })).toBe(false);
    expect(sol.estaEnConflicto({ estado: 'PENDIENTE' }, { estado: 'EN_PROCESO' })).toBe(false);
    expect(sol.estaEnConflicto({ estado: 'APROBADA' }, { estado: 'ADOPTADA' })).toBe(false);
    expect(sol.estaEnConflicto({ estado: 'RECHAZADA' }, { estado: 'ADOPTADA' })).toBe(false);
  });
});

describe('serialización de solicitudes', () => {
  const m = { ...mascotaBase(), clinica: { id: uuid(), nombre: 'Patitas', slug: 'patitas', direccion: 'secreta', telefono: '1' } };
  const fila = (over = {}) => ({
    id: uuid(),
    estado: 'PENDIENTE',
    mensaje: 'Hola, quiero adoptarla',
    telefonoContacto: '999',
    motivoRechazo: null,
    leidaEn: null,
    respondidaEn: null,
    createdAt: ahora,
    updatedAt: ahora,
    mascotaAdopcion: m,
    cliente: { id: uuid(), nombre: 'María', email: 'm@vet.test', telefono: '888', password: 'hash' },
    ...over,
  });

  it('vista del cliente: sin leida, enConflicto ni cliente; de la clínica solo id, nombre y slug', () => {
    const s = sol.serializarSolicitud(fila(), []);
    expect(s).not.toHaveProperty('leida');
    expect(s).not.toHaveProperty('enConflicto');
    expect(s).not.toHaveProperty('cliente');
    expect(Object.keys(s.mascota.clinica).sort()).toEqual(['id', 'nombre', 'slug']);
    expect(s.mascota).toMatchObject({ especieNombre: 'Perro', portadaUrl: null });
    expect(s.telefonoContacto).toBe('999');
  });

  it('vista del personal: leida, enConflicto y el contacto del cliente, sin la contraseña', () => {
    const adoptada = { ...m, estado: 'ADOPTADA' };
    const s = sol.serializarSolicitud(fila({ mascotaAdopcion: adoptada, leidaEn: ahora }), [foto(m.id, 0)], { paraPersonal: true });
    expect(s).toMatchObject({ leida: true, enConflicto: true });
    expect(Object.keys(s.cliente).sort()).toEqual(['email', 'id', 'nombre', 'telefono']);
    expect(JSON.stringify(s)).not.toContain('hash');
    expect(s.mascota.portadaUrl).toContain('/public/adopciones/');
    expect(sol.serializarSolicitud(fila(), [], { paraPersonal: true })).toMatchObject({ leida: false, enConflicto: false });
  });

  it('sin clínica ni cliente incluidos no revienta', () => {
    const sinClinica = { ...m, clinica: undefined };
    const s = sol.serializarSolicitud(fila({ mascotaAdopcion: sinClinica, cliente: undefined }), [], { paraPersonal: true });
    expect(s.mascota.clinica).toBeUndefined();
    expect(s.cliente).toBeUndefined();
  });

  it('una especie desconocida cae en la clave como nombre', () => {
    expect(sol.serializarSolicitud(fila({ mascotaAdopcion: { ...m, especie: 'X' } }), []).mascota.especieNombre).toBe('X');
  });
});

describe('esquemas Zod de la adopción', () => {
  const nueva = { nombre: 'Luna', especie: 'PERRO', sexo: 'HEMBRA', edadMeses: 18, tamano: 'MEDIANO', descripcion: 'Cariñosa y juguetona.' };

  it('crearAdopcion: defaults (vacunado y esterilizado false), recorta y es strict', () => {
    expect(crearAdopcionSchema.parse({ ...nueva, nombre: '  Luna  ' })).toMatchObject({ nombre: 'Luna', vacunado: false, esterilizado: false });
    expect(issues(crearAdopcionSchema, { ...nueva, clinicaId: uuid() })).toEqual(['']);
    expect(issues(crearAdopcionSchema, { ...nueva, estado: 'ADOPTADA' })).toEqual(['']);
    expect(issues(crearAdopcionSchema, { ...nueva, edadMeses: 361 })).toEqual(['edadMeses']);
    expect(issues(crearAdopcionSchema, { ...nueva, descripcion: 'corta' })).toEqual(['descripcion']);
    expect(crearAdopcionSchema.safeParse({ ...nueva, edadMeses: 0 }).success).toBe(true);
    expect(crearAdopcionSchema.safeParse({ ...nueva, edadMeses: 360 }).success).toBe(true);
  });

  it('actualizarAdopcion: parcial, al menos un campo, estado solo DISPONIBLE o EN_PROCESO', () => {
    expect(actualizarAdopcionSchema.parse({ estado: 'EN_PROCESO' })).toEqual({ estado: 'EN_PROCESO' });
    expect(actualizarAdopcionSchema.parse({ raza: null })).toEqual({ raza: null });
    expect(actualizarAdopcionSchema.safeParse({}).success).toBe(false);
    expect(actualizarAdopcionSchema.safeParse({ estado: 'ADOPTADA' }).success).toBe(false);
    expect(issues(actualizarAdopcionSchema, { nombre: null })).toEqual(['nombre']);
  });

  it('ordenFotos: de 1 a 4 UUID sin repetir', () => {
    const [a, b] = [uuid(), uuid()];
    expect(ordenFotosSchema.safeParse({ fotoIds: [a, b] }).success).toBe(true);
    for (const malo of [{ fotoIds: [] }, { fotoIds: [a, a] }, { fotoIds: ['x'] }, { fotoIds: [a, b, uuid(), uuid(), uuid()] }, { fotoIds: [a], extra: 1 }, {}]) {
      expect(ordenFotosSchema.safeParse(malo).success).toBe(false);
    }
  });

  it('listados: paginación por defecto, filtros y lat/lng por pares', () => {
    expect(listarAdopcionesQuerySchema.parse({})).toEqual({ pagina: 1, limite: 12 });
    expect(listarAdopcionesQuerySchema.safeParse({ estado: 'X' }).success).toBe(false);
    expect(listarAdopcionesPublicasQuerySchema.parse({ lat: '-12.1', lng: '-77' })).toMatchObject({ lat: -12.1, lng: -77, pagina: 1, limite: 12 });
    expect(issues(listarAdopcionesPublicasQuerySchema, { lat: '-12.1' })).toEqual(['lng']);
    expect(issues(listarAdopcionesPublicasQuerySchema, { lng: '-77' })).toEqual(['lat']);
    expect(issues(listarAdopcionesPublicasQuerySchema, { lat: '95', lng: '0' })).toEqual(['lat']);
    expect(listarAdopcionesPublicasQuerySchema.safeParse({ especie: 'PERRO', tamano: 'GRANDE', sexo: 'MACHO', clinicaId: uuid() }).success).toBe(true);
    expect(listarAdopcionesPublicasQuerySchema.safeParse({ clinicaId: 'x' }).success).toBe(false);
  });
});

describe('esquemas Zod de las solicitudes', () => {
  const mensaje = 'Tengo jardín y mucho tiempo para dedicarle.';

  it('crearSolicitud: mensaje 10-1000, teléfono opcional con formato, strict', () => {
    expect(crearSolicitudSchema.parse({ mensaje: `  ${mensaje}  `, telefonoContacto: ' +51 (999) 111-222 ' })).toEqual({ mensaje, telefonoContacto: '+51 (999) 111-222' });
    expect(crearSolicitudSchema.safeParse({ mensaje, telefonoContacto: null }).success).toBe(true);
    expect(issues(crearSolicitudSchema, { mensaje: 'corto' })).toEqual(['mensaje']);
    expect(issues(crearSolicitudSchema, { mensaje: 'a'.repeat(1001) })).toEqual(['mensaje']);
    expect(issues(crearSolicitudSchema, { mensaje, telefonoContacto: 'abc12345' })).toEqual(['telefonoContacto']);
    expect(issues(crearSolicitudSchema, { mensaje, telefonoContacto: '12345' })).toEqual(['telefonoContacto']);
    expect(issues(crearSolicitudSchema, { mensaje, clienteId: uuid() })).toEqual(['']);
  });

  it('cambiarEstado: RECHAZADA exige motivo de 5 a 500', () => {
    expect(cambiarEstadoSolicitudSchema.safeParse({ estado: 'APROBADA' }).success).toBe(true);
    expect(issues(cambiarEstadoSolicitudSchema, { estado: 'RECHAZADA' })).toEqual(['motivoRechazo']);
    expect(issues(cambiarEstadoSolicitudSchema, { estado: 'RECHAZADA', motivoRechazo: 'no' })).toEqual(['motivoRechazo']);
    expect(cambiarEstadoSolicitudSchema.safeParse({ estado: 'RECHAZADA', motivoRechazo: 'a'.repeat(500) }).success).toBe(true);
    expect(cambiarEstadoSolicitudSchema.safeParse({ estado: 'VOLANDO' }).success).toBe(false);
  });

  it('listarSolicitudesQuery: estado opcional y paginación', () => {
    expect(listarSolicitudesQuerySchema.parse({})).toEqual({ pagina: 1, limite: 12 });
    expect(listarSolicitudesQuerySchema.parse({ estado: 'PENDIENTE', limite: '5' })).toEqual({ estado: 'PENDIENTE', pagina: 1, limite: 5 });
    expect(listarSolicitudesQuerySchema.safeParse({ estado: 'X' }).success).toBe(false);
  });
});
