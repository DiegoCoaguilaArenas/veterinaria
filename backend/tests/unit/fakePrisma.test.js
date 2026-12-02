'use strict';

// Pruebas del PROPIO fake de Prisma (tests/helpers/fakePrisma.js): si el fake se equivoca, todas las
// pruebas HTTP pierden valor. Aquí se fija su comportamiento y, sobre todo, que falle en voz alta
// ante lo que no soporta.

const { createFakePrisma, FakeDecimal, errorPrisma, errorInicializacion } = require('../helpers/fakePrisma');
const { crearEscenario } = require('../helpers/escenario');
const {
  crearClinica,
  crearUsuario,
  crearServicio,
  crearMascota,
  crearCita,
  crearHistoria,
  crearClinicaEspecialidad,
  crearArchivo,
  PNG_MINIMO,
} = require('../helpers/factories');
const { congelarReloj, restaurarReloj, AHORA, moverReloj } = require('../helpers/reloj');

let db;
let esc;
beforeEach(() => {
  db = createFakePrisma();
  esc = crearEscenario(db);
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const uuidNuevo = () => require('crypto').randomUUID();
const noSoportado = (que) => expect.objectContaining({ message: expect.stringContaining(`fakePrisma: no soporta ${que}`) });

/** Captura el error rechazado de una promesa (falla si resuelve). */
async function rechazo(promesa) {
  try {
    await promesa;
  } catch (e) {
    return e;
  }
  throw new Error('Se esperaba que la operación fallara y se resolvió');
}

describe('$insert y defaults del schema', () => {
  it('servicio: id uuid, fechas, activo:true, duracionMin 30 y null en opcionales', () => {
    const s = db.$insert('servicio', { clinicaId: esc.clinicas.A.id, nombre: 'Rayos X', nombreIcono: 'Scan' });
    expect(s.id).toMatch(UUID_RE);
    expect(s).toMatchObject({ activo: true, duracionMin: 30, descripcion: null, precio: null });
    expect(s.createdAt).toBeInstanceOf(Date);
    expect(s.updatedAt).toBeInstanceOf(Date);
  });

  it('clínica: colores por defecto, estado ACTIVA y null en opcionales', () => {
    const c = db.$insert('clinica', { nombre: 'X', slug: 'x', direccion: 'd', latitud: 1, longitud: 2 });
    expect(c).toMatchObject({ colorPrimario: '#0F766E', colorSecundario: '#F59E0B', estado: 'ACTIVA', telefono: null, logoUrl: null });
  });

  it('cita: modalidad PRESENCIAL, estado PENDIENTE y null en opcionales', () => {
    const cita = db.$insert('cita', {
      clinicaId: esc.clinicas.A.id,
      servicioId: esc.servicios.consultaA.id,
      veterinarioId: esc.usuarios.vetA1.id,
      mascotaId: esc.mascotas.firulais.id,
      fechaHora: '2030-02-01T10:00:00Z',
      fechaFin: new Date('2030-02-01T10:30:00Z'),
    });
    expect(cita).toMatchObject({
      modalidad: 'PRESENCIAL',
      estado: 'PENDIENTE',
      linkReunion: null,
      motivo: null,
      motivoCancelacion: null,
      iniciadaEn: null,
    });
    expect(cita.fechaHora).toBeInstanceOf(Date); // la cadena ISO se convierte a Date
    expect(cita.fechaHora.toISOString()).toBe('2030-02-01T10:00:00.000Z');
  });

  it('usuario: activo:true por defecto, telefono y clinicaId null', () => {
    const u = db.$insert('usuario', { nombre: 'N', email: 'n@x.pe', password: 'h', rol: 'CLIENTE' });
    expect(u).toMatchObject({ activo: true, telefono: null, clinicaId: null });
  });

  it('mascota: raza y fechaNacimiento null', () => {
    const m = db.$insert('mascota', { usuarioId: esc.usuarios.cliente1.id, nombre: 'Rex', especie: 'Perro' });
    expect(m).toMatchObject({ raza: null, fechaNacimiento: null });
  });

  it('los ids son únicos y los valores dados prevalecen sobre los defaults', () => {
    const id = uuidNuevo();
    const s = db.$insert('servicio', { id, clinicaId: esc.clinicas.A.id, nombre: 'Z1', nombreIcono: 'Dog', activo: false, duracionMin: 45 });
    expect(s).toMatchObject({ id, activo: false, duracionMin: 45 });
  });

  it('createdAt/updatedAt usan el reloj (congelado)', () => {
    congelarReloj();
    try {
      const s = db.$insert('servicio', { clinicaId: esc.clinicas.A.id, nombre: 'Reloj', nombreIcono: 'Dog' });
      expect(s.createdAt.toISOString()).toBe(AHORA.toISOString());
      expect(s.updatedAt.toISOString()).toBe(AHORA.toISOString());
    } finally {
      restaurarReloj();
    }
  });

  it('un modelo desconocido lanza; historiaClinica ya es un modelo soportado', () => {
    expect(() => db.$insert('perro', {})).toThrow(/modelo desconocido "perro"/);
    // historiaClinica existe: sin sus campos obligatorios falla por validación, no por "no soportado"
    expect(() => db.$insert('historiaClinica', {})).toThrow(/falta el campo obligatorio "citaId"/);
  });

  it('historiaClinica: id uuid, fechas y null en receta/observaciones', () => {
    const cita = crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T10:00:00Z' });
    const h = db.$insert('historiaClinica', { citaId: cita.id, diagnostico: 'Gastritis' });
    expect(h.id).toMatch(UUID_RE);
    expect(h).toMatchObject({ citaId: cita.id, diagnostico: 'Gastritis', receta: null, observaciones: null });
    expect(h.createdAt).toBeInstanceOf(Date);
    expect(h.updatedAt).toBeInstanceOf(Date);
  });

  it.each([
    ['falta un campo obligatorio', 'servicio', (c) => ({ clinicaId: c.id, nombreIcono: 'Dog' }), /falta el campo obligatorio "nombre"/],
    ['campo desconocido', 'servicio', (c) => ({ clinicaId: c.id, nombre: 'Q', nombreIcono: 'Dog', color: 'rojo' }), /campo desconocido "color"/],
    ['tipo inválido (duracionMin string)', 'servicio', (c) => ({ clinicaId: c.id, nombre: 'Q', nombreIcono: 'Dog', duracionMin: '30' }), /duracionMin debe ser un entero/],
    ['null en un campo obligatorio', 'servicio', (c) => ({ clinicaId: c.id, nombre: null, nombreIcono: 'Dog' }), /nombre no admite null/],
    ['relación anidada (connect)', 'servicio', (c) => ({ nombre: 'Q', nombreIcono: 'Dog', clinica: { connect: { id: c.id } } }), /fakePrisma: no soporta \$insert con la relación "clinica"/],
  ])('%s -> lanza', (_nombre, modelo, datos, mensaje) => {
    expect(() => db.$insert(modelo, datos(esc.clinicas.A))).toThrow(mensaje);
  });

  it('enum inválido lanza (como el enum de PostgreSQL)', () => {
    expect(() => db.$insert('usuario', { nombre: 'N', email: 'e@x.pe', password: 'h', rol: 'DUENO' })).toThrow(/no es un valor del enum/);
    expect(() => db.$insert('cita', { ...datosCita(esc), estado: 'CANCELLED' })).toThrow(/no es un valor del enum/);
  });

  it('fecha inválida lanza', () => {
    expect(() => db.$insert('cita', { ...datosCita(esc), fechaHora: 'ayer' })).toThrow(/fecha válida/);
  });

  it('un UUID mal formado lanza P2023 (como PostgreSQL con columnas uuid)', () => {
    const err = captura(() => db.$insert('servicio', { clinicaId: 'no-uuid', nombre: 'Q', nombreIcono: 'Dog' }));
    expect(err.code).toBe('P2023');
  });
});

function datosCita(e) {
  return {
    clinicaId: e.clinicas.A.id,
    servicioId: e.servicios.consultaA.id,
    veterinarioId: e.usuarios.vetA1.id,
    mascotaId: e.mascotas.firulais.id,
    fechaHora: new Date('2030-02-01T10:00:00Z'),
    fechaFin: new Date('2030-02-01T10:30:00Z'),
  };
}

/** Datos de una cita SIN fechas (para crearCita, que calcula fechaFin a partir de fechaHora). */
function sinFechas(e) {
  const { fechaHora, fechaFin, ...resto } = datosCita(e);
  return resto;
}

function captura(fn) {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error('Se esperaba una excepción');
}

describe('copias: ninguna salida comparte estado con la "BD"', () => {
  it('mutar el resultado de $insert no altera la tabla', () => {
    const s = db.$insert('servicio', { clinicaId: esc.clinicas.A.id, nombre: 'Copia1', nombreIcono: 'Dog' });
    s.nombre = 'MUTADO';
    s.createdAt.setFullYear(1999);
    expect(db.$tabla('servicio').find((x) => x.id === s.id)).toMatchObject({ nombre: 'Copia1' });
    expect(db.$tabla('servicio').find((x) => x.id === s.id).createdAt.getFullYear()).not.toBe(1999);
  });

  it('mutar el resultado de $tabla no altera la tabla', () => {
    const fila = db.$tabla('servicio')[0];
    const nombre = fila.nombre;
    fila.nombre = 'MUTADO';
    expect(db.$tabla('servicio')[0].nombre).toBe(nombre);
  });

  it('mutar lo que devuelve findFirst/findMany/create no altera la tabla', async () => {
    const [uno] = await db.servicio.findMany({ where: { clinicaId: esc.clinicas.A.id }, orderBy: { nombre: 'asc' } });
    uno.nombre = 'MUTADO';
    uno.precio = 'MUTADO';
    const otro = await db.servicio.findFirst({ where: { id: uno.id } });
    expect(otro.nombre).not.toBe('MUTADO');
    expect(otro.precio).toBeInstanceOf(FakeDecimal);

    const nueva = await db.servicio.create({ data: { clinicaId: esc.clinicas.A.id, nombre: 'N1', nombreIcono: 'Dog' } });
    nueva.activo = 'MUTADO';
    expect((await db.servicio.findFirst({ where: { id: nueva.id } })).activo).toBe(true);
  });

  it('mutar una relación incluida tampoco altera la tabla', async () => {
    const cita = crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T10:00:00Z' });
    const leida = await db.cita.findFirst({ where: { id: cita.id }, include: { clinica: true } });
    leida.clinica.nombre = 'MUTADA';
    expect(db.$tabla('clinica').find((c) => c.id === esc.clinicas.A.id).nombre).toBe('Clínica Norte');
  });

  it('los datos que se pasan a create se copian (mutarlos después no cambia la fila)', async () => {
    const fecha = new Date('2030-02-01T10:00:00Z');
    const cita = await db.cita.create({ data: { ...datosCita(esc), fechaHora: fecha } });
    fecha.setUTCFullYear(2000);
    expect((await db.cita.findFirst({ where: { id: cita.id } })).fechaHora.getUTCFullYear()).toBe(2030);
  });
});

describe('where: igualdad, insensibilidad a mayúsculas y operadores', () => {
  it('equals + mode:insensitive ignora mayúsculas; sin mode es sensible', async () => {
    const ins = await db.servicio.findFirst({
      where: { clinicaId: esc.clinicas.A.id, nombre: { equals: 'CONSULTA general', mode: 'insensitive' } },
    });
    expect(ins.id).toBe(esc.servicios.consultaA.id);

    const sens = await db.servicio.findFirst({ where: { clinicaId: esc.clinicas.A.id, nombre: { equals: 'CONSULTA general' } } });
    const directo = await db.servicio.findFirst({ where: { clinicaId: esc.clinicas.A.id, nombre: 'consulta general' } });
    expect(sens).toBeNull();
    expect(directo).toBeNull();
  });

  it('mode insensitive en un campo que no es texto lanza', async () => {
    const err = await rechazo(db.servicio.findFirst({ where: { duracionMin: { equals: 30, mode: 'insensitive' } } }));
    expect(err.message).toMatch(/solo aplica a campos de texto/);
  });

  it('NOT (objeto y arreglo) excluye coincidencias', async () => {
    const todos = await db.servicio.findMany({ where: { clinicaId: esc.clinicas.A.id } });
    expect(todos).toHaveLength(3);

    const sinUno = await db.servicio.findMany({ where: { clinicaId: esc.clinicas.A.id, NOT: { id: esc.servicios.consultaA.id } } });
    expect(sinUno.map((s) => s.nombre).sort()).toEqual(['Cirugía', 'Vacunación']);

    const sinDos = await db.servicio.findMany({
      where: { clinicaId: esc.clinicas.A.id, NOT: [{ id: esc.servicios.consultaA.id }, { activo: false }] },
    });
    expect(sinDos.map((s) => s.nombre)).toEqual(['Cirugía']);
  });

  it('AND (arreglo y objeto) y OR', async () => {
    const a = esc.clinicas.A.id;
    expect(await db.servicio.count({ where: { AND: [{ clinicaId: a }, { activo: true }] } })).toBe(2);
    expect(await db.servicio.count({ where: { AND: { clinicaId: a, activo: false } } })).toBe(1);
    expect(await db.servicio.count({ where: { OR: [{ nombre: 'Cirugía' }, { nombre: 'Peluquería' }] } })).toBe(2);
    expect(await db.servicio.count({ where: { AND: [] } })).toBe(4);
    expect(await db.servicio.count({ where: { OR: [] } })).toBe(0);
  });

  it('in / not / lt / lte / gt / gte sobre números y decimales', async () => {
    expect(await db.servicio.count({ where: { duracionMin: { in: [20, 90] } } })).toBe(2);
    expect(await db.servicio.count({ where: { duracionMin: { in: [] } } })).toBe(0);
    expect(await db.servicio.count({ where: { duracionMin: { not: 30 } } })).toBe(2);
    expect(await db.servicio.count({ where: { duracionMin: { lt: 30 } } })).toBe(1);
    expect(await db.servicio.count({ where: { duracionMin: { lte: 30 } } })).toBe(3);
    expect(await db.servicio.count({ where: { duracionMin: { gt: 30 } } })).toBe(1);
    expect(await db.servicio.count({ where: { duracionMin: { gte: 30 } } })).toBe(3);
    expect(await db.servicio.count({ where: { precio: { gt: 50 } } })).toBe(2); // 60 y 350 (FakeDecimal)
    expect(await db.servicio.count({ where: { precio: { lte: 45.5 } } })).toBe(2);
    expect(await db.servicio.count({ where: { duracionMin: { gte: 30, lt: 90 } } })).toBe(2);
  });

  describe('fechas: límites exactos de lt / lte / gt / gte', () => {
    const t = (hhmm) => new Date(`2030-02-01T${hhmm}:00.000Z`);
    beforeEach(() => {
      crearCita(db, { ...sinFechas(esc), fechaHora: t('10:00') });
    });

    it.each([
      ['lt', '10:00', 0],
      ['lt', '10:01', 1],
      ['lte', '10:00', 1],
      ['lte', '09:59', 0],
      ['gt', '10:00', 0],
      ['gt', '09:59', 1],
      ['gte', '10:00', 1],
      ['gte', '10:01', 0],
    ])('fechaHora %s %s -> %i fila(s)', async (op, hhmm, esperadas) => {
      expect(await db.cita.count({ where: { fechaHora: { [op]: t(hhmm) } } })).toBe(esperadas);
    });

    it('acepta cadenas ISO como operando y como igualdad directa', async () => {
      expect(await db.cita.count({ where: { fechaHora: { gte: '2030-02-01T10:00:00Z' } } })).toBe(1);
      expect(await db.cita.count({ where: { fechaHora: t('10:00') } })).toBe(1);
      expect(await db.cita.count({ where: { fechaHora: t('10:01') } })).toBe(0);
    });
  });

  it('semántica SQL de NULL: comparar con null nunca coincide salvo equals/not null', async () => {
    const sinPrecio = crearServicio(db, esc.clinicas.A.id, { nombre: 'Sin precio', precio: null });
    expect(await db.servicio.count({ where: { precio: null } })).toBe(1);
    expect(await db.servicio.count({ where: { precio: { equals: null } } })).toBe(1);
    expect(await db.servicio.count({ where: { precio: { not: null } } })).toBe(4);
    expect(await db.servicio.count({ where: { precio: { gt: 0 } } })).toBe(4); // el NULL no entra
    expect(await db.servicio.count({ where: { precio: { not: 60 } } })).toBe(3); // `<> 60` también descarta NULL
    expect(await db.servicio.count({ where: { precio: { in: [60] } } })).toBe(1);
    expect(sinPrecio.precio).toBeNull();
  });

  it('un valor undefined en el where se ignora (igual que Prisma)', async () => {
    expect(await db.servicio.count({ where: { clinicaId: esc.clinicas.A.id, activo: undefined } })).toBe(3);
    expect(await db.servicio.count({ where: undefined })).toBe(4);
    expect(await db.servicio.count()).toBe(4);
  });

  it('un UUID mal formado en el where lanza P2023', async () => {
    const err = await rechazo(db.servicio.findFirst({ where: { id: 'no-uuid' } }));
    expect(err.code).toBe('P2023');
  });

  it('un tipo inválido en el where lanza (booleano como string)', async () => {
    const err = await rechazo(db.servicio.findMany({ where: { activo: 'true' } }));
    expect(err.name).toBe('PrismaClientValidationError');
    expect(err.message).toMatch(/activo debe ser booleano/);
  });

  it('un enum inválido en el where lanza (typo en el estado)', async () => {
    const err = await rechazo(db.cita.findMany({ where: { estado: { in: ['PENDIENTE', 'CONFIRMDA'] } } }));
    expect(err.message).toMatch(/no es un valor del enum/);
  });
});

describe('where: filtros por relación a-uno', () => {
  let citaF;
  let citaM;
  beforeEach(() => {
    citaF = crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T10:00:00Z' });
    citaM = crearCita(db, {
      ...datosCita(esc),
      mascotaId: esc.mascotas.michi.id,
      veterinarioId: esc.usuarios.vetA2.id,
      fechaHora: '2030-02-01T11:00:00Z',
    });
  });

  it('cita.mascota: { usuarioId } filtra por el dueño', async () => {
    const r = await db.cita.findMany({ where: { mascota: { usuarioId: esc.usuarios.cliente1.id } } });
    expect(r.map((c) => c.id)).toEqual([citaF.id]);
  });

  it('relaciones encadenadas: mascota.usuario.rol', async () => {
    const adminComoDueno = crearMascota(db, esc.usuarios.adminA.id, { nombre: 'Rara' });
    const delCliente = await db.mascota.findMany({ where: { usuario: { rol: 'CLIENTE' } }, orderBy: { nombre: 'asc' } });
    expect(delCliente.map((m) => m.nombre)).toEqual(['Firulais', 'Michi']);
    expect(await db.mascota.findFirst({ where: { id: adminComoDueno.id, usuario: { rol: 'CLIENTE' } } })).toBeNull();
  });

  it('cita.veterinario y cita.clinica', async () => {
    expect((await db.cita.findMany({ where: { veterinario: { email: esc.usuarios.vetA2.email } } })).map((c) => c.id)).toEqual([citaM.id]);
    expect(await db.cita.count({ where: { clinica: { estado: 'SUSPENDIDA' } } })).toBe(0);
    expect(await db.cita.count({ where: { clinica: { slug: 'clinica-norte' } } })).toBe(2);
  });

  it('usuario.clinica: filtra por la clínica del usuario; sin clínica no coincide', async () => {
    const r = await db.usuario.findMany({ where: { clinica: { estado: 'SUSPENDIDA' } } });
    expect(r.map((u) => u.id)).toEqual([esc.usuarios.adminS.id]);
    expect(await db.usuario.count({ where: { id: esc.usuarios.cliente1.id, clinica: { estado: 'ACTIVA' } } })).toBe(0);
    expect(await db.usuario.count({ where: { clinica: null } })).toBe(4); // superAdmin + cliente1 + cliente2 + clienteInactivo
  });

  it('un filtro de relación no cruza tenants: se combina con AND', async () => {
    const r = await db.cita.findMany({ where: { AND: [{ clinicaId: esc.clinicas.B.id }, { mascota: { usuarioId: esc.usuarios.cliente1.id } }] } });
    expect(r).toEqual([]);
  });
});

describe('select e include', () => {
  let cita;
  beforeEach(() => {
    cita = crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T10:00:00Z', motivo: 'vacuna' });
  });

  it('select devuelve solo los campos pedidos', async () => {
    const r = await db.servicio.findFirst({ where: { id: esc.servicios.consultaA.id }, select: { id: true, nombre: true, activo: false } });
    expect(r).toEqual({ id: esc.servicios.consultaA.id, nombre: 'Consulta general' });
  });

  it('select anidado en una relación (también con null si no existe)', async () => {
    const r = await db.usuario.findUnique({
      where: { id: esc.usuarios.adminA.id },
      select: { id: true, clinica: { select: { slug: true, estado: true } } },
    });
    expect(r).toEqual({ id: esc.usuarios.adminA.id, clinica: { slug: 'clinica-norte', estado: 'ACTIVA' } });

    const cliente = await db.usuario.findUnique({ where: { id: esc.usuarios.cliente1.id }, select: { clinica: { select: { slug: true } } } });
    expect(cliente).toEqual({ clinica: null });
  });

  it('include de varias relaciones, cada una con su select (contrato de CITA_INCLUDE)', async () => {
    const r = await db.cita.findFirst({
      where: { id: cita.id },
      include: {
        servicio: { select: { id: true, nombre: true } },
        veterinario: { select: { id: true, nombre: true } },
        mascota: { select: { id: true, nombre: true, especie: true } },
        clinica: { select: { id: true, nombre: true, slug: true } },
      },
    });
    expect(r.motivo).toBe('vacuna'); // los campos propios se conservan
    expect(Object.keys(r.servicio).sort()).toEqual(['id', 'nombre']);
    expect(r.veterinario).toEqual({ id: esc.usuarios.vetA1.id, nombre: 'Vet A1' });
    expect(Object.keys(r.mascota).sort()).toEqual(['especie', 'id', 'nombre']);
    expect(r.clinica.slug).toBe('clinica-norte');
    expect('password' in r.veterinario).toBe(false);
  });

  it('include: true devuelve la fila completa de la relación (con su Decimal)', async () => {
    const r = await db.cita.findFirst({ where: { id: cita.id }, include: { servicio: true } });
    expect(r.servicio.precio).toBeInstanceOf(FakeDecimal);
    expect(r.servicio.nombre).toBe('Consulta general');
  });

  it('create admite select e include', async () => {
    const r = await db.cita.create({ data: { ...datosCita(esc), fechaHora: '2030-03-01T10:00:00Z' }, include: { clinica: { select: { slug: true } } } });
    expect(r.clinica).toEqual({ slug: 'clinica-norte' });
    const s = await db.usuario.create({
      data: { nombre: 'Nuevo', email: 'nuevo@x.pe', password: 'h', rol: 'CLIENTE' },
      select: { id: true, email: true },
    });
    expect(Object.keys(s).sort()).toEqual(['email', 'id']);
  });

  it('findMany admite select e include', async () => {
    const r = await db.servicio.findMany({ where: { clinicaId: esc.clinicas.A.id }, select: { nombre: true }, orderBy: { nombre: 'asc' } });
    expect(r).toEqual([{ nombre: 'Cirugía' }, { nombre: 'Consulta general' }, { nombre: 'Vacunación' }]);
  });

  it('select + include a la vez lanza (Prisma también)', async () => {
    const err = await rechazo(db.cita.findFirst({ select: { id: true }, include: { clinica: true } }));
    expect(err.message).toMatch(/select e include no pueden usarse a la vez/);
  });

  it.each([
    ['select de un campo desconocido', () => db.servicio.findFirst({ select: { color: true } }), /campo desconocido "color"/],
    ['include de un campo escalar', () => db.servicio.findFirst({ include: { nombre: true } }), /no admite campos escalares/],
  ])('%s -> lanza', async (_nombre, operacion, patron) => {
    expect((await rechazo(operacion())).message).toMatch(patron);
  });
});

describe('orderBy', () => {
  it('asc/desc por texto con orden alfabético del español (acentos y mayúsculas)', async () => {
    const orden = async (dir) =>
      (await db.servicio.findMany({ where: { clinicaId: esc.clinicas.A.id }, orderBy: { nombre: dir } })).map((s) => s.nombre);
    expect(await orden('asc')).toEqual(['Cirugía', 'Consulta general', 'Vacunación']);
    expect(await orden('desc')).toEqual(['Vacunación', 'Consulta general', 'Cirugía']);

    crearServicio(db, esc.clinicas.A.id, { nombre: 'adopciones' });
    crearServicio(db, esc.clinicas.A.id, { nombre: 'Zoonosis' });
    expect((await orden('asc'))[0]).toBe('adopciones'); // no es orden por código de carácter (A..Z, a..z)
    expect((await orden('asc')).at(-1)).toBe('Zoonosis');
  });

  it('por fecha (getTime) y por número', async () => {
    const c2 = crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T12:00:00Z' });
    const c1 = crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T09:00:00Z' });
    const c3 = crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-02T08:00:00Z' });
    expect((await db.cita.findMany({ orderBy: { fechaHora: 'asc' } })).map((c) => c.id)).toEqual([c1.id, c2.id, c3.id]);
    expect((await db.cita.findMany({ orderBy: { fechaHora: 'desc' } })).map((c) => c.id)).toEqual([c3.id, c2.id, c1.id]);
    expect((await db.servicio.findMany({ orderBy: { duracionMin: 'desc' } }))[0].nombre).toBe('Cirugía');
  });

  it('arreglo de criterios: desempata por el siguiente', async () => {
    const r = await db.servicio.findMany({ orderBy: [{ duracionMin: 'asc' }, { nombre: 'desc' }] });
    expect(r.map((s) => s.nombre)).toEqual(['Vacunación', 'Peluquería', 'Consulta general', 'Cirugía']);
  });

  it('NULL va al final en asc y al principio en desc (como PostgreSQL)', async () => {
    crearServicio(db, esc.clinicas.A.id, { nombre: 'Sin precio', precio: null });
    expect((await db.servicio.findMany({ orderBy: { precio: 'asc' } })).at(-1).nombre).toBe('Sin precio');
    expect((await db.servicio.findMany({ orderBy: { precio: 'desc' } }))[0].nombre).toBe('Sin precio');
  });

  it('los enums se ordenan por su orden de declaración', async () => {
    crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T09:00:00Z', estado: 'CANCELADA' });
    crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T10:00:00Z', estado: 'PENDIENTE' });
    crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T11:00:00Z', estado: 'EN_CURSO' });
    expect((await db.cita.findMany({ orderBy: { estado: 'asc' } })).map((c) => c.estado)).toEqual(['PENDIENTE', 'EN_CURSO', 'CANCELADA']);
  });

  it('findFirst respeta orderBy', async () => {
    expect((await db.servicio.findFirst({ orderBy: { nombre: 'desc' } })).nombre).toBe('Vacunación');
  });

  it.each([
    ['orderBy por relación', { clinica: { nombre: 'asc' } }, noSoportado('orderBy por relación')],
    ['dirección distinta de asc/desc', { nombre: { sort: 'asc' } }, noSoportado('orderBy nombre')],
    ['campo desconocido', { color: 'asc' }, expect.objectContaining({ message: expect.stringContaining('campo desconocido "color"') })],
  ])('%s -> lanza', async (_nombre, orderBy, esperado) => {
    expect(await rechazo(db.servicio.findMany({ orderBy }))).toEqual(esperado);
  });
});

describe('findUnique', () => {
  it('por id, email, slug y clave compuesta clinicaId_nombre', async () => {
    expect((await db.usuario.findUnique({ where: { id: esc.usuarios.adminA.id } })).email).toBe('admin.a@vet.test');
    expect((await db.usuario.findUnique({ where: { email: 'admin.b@vet.test' } })).id).toBe(esc.usuarios.adminB.id);
    expect((await db.clinica.findUnique({ where: { slug: 'clinica-sur' } })).id).toBe(esc.clinicas.B.id);
    const s = await db.servicio.findUnique({ where: { clinicaId_nombre: { clinicaId: esc.clinicas.A.id, nombre: 'Cirugía' } } });
    expect(s.id).toBe(esc.servicios.cirugiaA.id);
  });

  it('devuelve null si no existe (y el email es sensible a mayúsculas)', async () => {
    expect(await db.usuario.findUnique({ where: { id: uuidNuevo() } })).toBeNull();
    expect(await db.usuario.findUnique({ where: { email: 'ADMIN.A@vet.test' } })).toBeNull();
  });

  it('por un campo NO único lanza', async () => {
    const err = await rechazo(db.servicio.findUnique({ where: { nombre: 'Cirugía' } }));
    expect(err.message).toMatch(/findUnique requiere un campo único/);
    expect((await rechazo(db.usuario.findUnique({ where: { rol: 'CLIENTE' } }))).message).toMatch(/findUnique requiere un campo único/);
    expect((await rechazo(db.usuario.findUnique({ where: {} }))).message).toMatch(/findUnique requiere un campo único/);
    expect((await rechazo(db.usuario.findUnique())).message).toMatch(/requiere "where"/);
  });

  it('un valor undefined o null en el campo único lanza (evita findUnique({ id: undefined }))', async () => {
    expect((await rechazo(db.usuario.findUnique({ where: { id: undefined } }))).message).toMatch(/requiere un campo único/);
    expect((await rechazo(db.usuario.findUnique({ where: { email: null } }))).message).toMatch(/no puede ser null/);
  });

  it('admite filtros adicionales junto a la clave única', async () => {
    expect(await db.usuario.findUnique({ where: { id: esc.usuarios.vetA1.id, activo: false } })).toBeNull();
    expect((await db.usuario.findUnique({ where: { id: esc.usuarios.vetA1.id, activo: true } })).id).toBe(esc.usuarios.vetA1.id);
  });

  it('admite select (incluida la relación)', async () => {
    const r = await db.usuario.findUnique({ where: { email: 'vet.b1@vet.test' }, select: { rol: true, clinica: { select: { estado: true } } } });
    expect(r).toEqual({ rol: 'VETERINARIO', clinica: { estado: 'ACTIVA' } });
  });
});

describe('unicidad (P2002)', () => {
  it('usuario.email duplicado -> PrismaClientKnownRequestError P2002 con meta.target', async () => {
    const err = await rechazo(db.usuario.create({ data: { nombre: 'X', email: 'admin.a@vet.test', password: 'h', rol: 'CLIENTE' } }));
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('PrismaClientKnownRequestError');
    expect(err.code).toBe('P2002');
    expect(err.meta.target).toEqual(['email']);
  });

  it('el email es sensible a mayúsculas (la app lo normaliza antes de llegar aquí)', async () => {
    const u = await db.usuario.create({ data: { nombre: 'X', email: 'ADMIN.A@vet.test', password: 'h', rol: 'CLIENTE' } });
    expect(u.id).toMatch(UUID_RE);
  });

  it('clinica.slug duplicado -> P2002', async () => {
    const err = await rechazo(db.clinica.create({ data: { nombre: 'Otra', slug: 'clinica-norte', direccion: 'd', latitud: 0, longitud: 0 } }));
    expect(err.code).toBe('P2002');
    expect(err.meta.target).toEqual(['slug']);
  });

  it('servicio (clinicaId, nombre): duplicado en la misma clínica -> P2002; en otra clínica o con otra capitalización -> OK', async () => {
    const dup = await rechazo(db.servicio.create({ data: { clinicaId: esc.clinicas.A.id, nombre: 'Cirugía', nombreIcono: 'Dog' } }));
    expect(dup.code).toBe('P2002');
    expect(dup.meta.target).toEqual(['clinica_id', 'nombre']);

    const otraClinica = await db.servicio.create({ data: { clinicaId: esc.clinicas.B.id, nombre: 'Cirugía', nombreIcono: 'Dog' } });
    const otraCapitalizacion = await db.servicio.create({ data: { clinicaId: esc.clinicas.A.id, nombre: 'CIRUGÍA', nombreIcono: 'Dog' } });
    expect(otraClinica.id).toBeDefined();
    expect(otraCapitalizacion.id).toBeDefined();
  });

  it('un duplicado no deja filas a medias', async () => {
    const antes = db.$tabla('servicio').length;
    await rechazo(db.servicio.create({ data: { clinicaId: esc.clinicas.A.id, nombre: 'Cirugía', nombreIcono: 'Dog' } }));
    expect(db.$tabla('servicio')).toHaveLength(antes);
  });

  it('$insert también respeta la unicidad (un fixture duplicado falla en el setup)', () => {
    expect(() => crearServicio(db, esc.clinicas.A.id, { nombre: 'Cirugía' })).toThrow(/Unique constraint failed/);
    expect(captura(() => crearUsuario(db, 'CLIENTE', { email: 'cliente1@vet.test' })).code).toBe('P2002');
  });

  it('updateMany que provoca un duplicado -> P2002 y no cambia nada', async () => {
    const err = await rechazo(
      db.servicio.updateMany({ where: { id: esc.servicios.vacunaAInactiva.id }, data: { nombre: 'Cirugía' } })
    );
    expect(err.code).toBe('P2002');
    expect(db.$tabla('servicio').find((s) => s.id === esc.servicios.vacunaAInactiva.id).nombre).toBe('Vacunación');
  });

  it('updateMany que mantiene su propio nombre no choca consigo mismo', async () => {
    const r = await db.servicio.updateMany({ where: { id: esc.servicios.cirugiaA.id }, data: { nombre: 'Cirugía', duracionMin: 120 } });
    expect(r).toEqual({ count: 1 });
  });
});

describe('claves foráneas (P2003)', () => {
  it('create de cita con FK inexistente -> P2003 (una por cada FK)', async () => {
    for (const fk of ['clinicaId', 'servicioId', 'veterinarioId', 'mascotaId']) {
      const err = await rechazo(db.cita.create({ data: { ...datosCita(esc), [fk]: uuidNuevo() } }));
      expect(err.code).toBe('P2003');
      expect(err.name).toBe('PrismaClientKnownRequestError');
    }
    expect(db.$tabla('cita')).toHaveLength(0);
  });

  it('create de servicio/mascota/usuario con FK inexistente -> P2003', async () => {
    expect((await rechazo(db.servicio.create({ data: { clinicaId: uuidNuevo(), nombre: 'Q', nombreIcono: 'Dog' } }))).code).toBe('P2003');
    expect((await rechazo(db.mascota.create({ data: { usuarioId: uuidNuevo(), nombre: 'Q', especie: 'Perro' } }))).code).toBe('P2003');
    expect((await rechazo(db.usuario.create({ data: { clinicaId: uuidNuevo(), nombre: 'Q', email: 'q@x.pe', password: 'h', rol: 'ADMIN_CLINICA' } }))).code).toBe('P2003');
  });

  it('un usuario sin clínica (clinicaId null) es válido', async () => {
    expect((await db.usuario.create({ data: { clinicaId: null, nombre: 'Q', email: 'q@x.pe', password: 'h', rol: 'CLIENTE' } })).clinicaId).toBeNull();
  });

  it('updateMany que apunta a una FK inexistente -> P2003 y no cambia nada', async () => {
    const cita = crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T10:00:00Z' });
    const err = await rechazo(db.cita.updateMany({ where: { id: cita.id }, data: { servicioId: uuidNuevo() } }));
    expect(err.code).toBe('P2003');
    expect(db.$tabla('cita')[0].servicioId).toBe(esc.servicios.consultaA.id);
  });

  describe('deleteMany de una fila referenciada (Restrict)', () => {
    beforeEach(() => {
      crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T10:00:00Z' });
    });

    it.each([
      ['servicio con citas', 'servicio', (e) => e.servicios.consultaA.id],
      ['usuario veterinario con citas', 'usuario', (e) => e.usuarios.vetA1.id],
      ['usuario dueño de mascotas', 'usuario', (e) => e.usuarios.cliente1.id],
      ['mascota con citas', 'mascota', (e) => e.mascotas.firulais.id],
      ['clínica con usuarios, servicios y citas', 'clinica', (e) => e.clinicas.A.id],
      ['clínica solo con usuarios y servicios', 'clinica', (e) => e.clinicas.S.id],
    ])('%s -> P2003 y no se borra nada', async (_nombre, modelo, id) => {
      const antes = db.$tabla(modelo).length;
      const err = await rechazo(db[modelo].deleteMany({ where: { id: id(esc) } }));
      expect(err.code).toBe('P2003');
      expect(db.$tabla(modelo)).toHaveLength(antes);
    });

    it('un deleteMany que incluye UNA fila referenciada falla entero (sentencia atómica)', async () => {
      const antes = db.$tabla('servicio').length;
      const err = await rechazo(db.servicio.deleteMany({ where: { clinicaId: esc.clinicas.A.id } }));
      expect(err.code).toBe('P2003');
      expect(db.$tabla('servicio')).toHaveLength(antes);
    });

    it('filas sin referencias sí se borran y devuelven { count }', async () => {
      expect(await db.servicio.deleteMany({ where: { id: esc.servicios.vacunaAInactiva.id } })).toEqual({ count: 1 });
      expect(await db.servicio.deleteMany({ where: { id: esc.servicios.vacunaAInactiva.id } })).toEqual({ count: 0 });
      expect(db.$tabla('servicio').map((s) => s.nombre).sort()).toEqual(['Cirugía', 'Consulta general', 'Peluquería']);
    });

    it('al borrar la cita se libera el servicio', async () => {
      expect(await db.cita.deleteMany({})).toEqual({ count: 1 });
      expect(await db.servicio.deleteMany({ where: { id: esc.servicios.consultaA.id } })).toEqual({ count: 1 });
    });
  });
});

describe('updateMany', () => {
  it('devuelve { count } y solo toca las filas que coinciden', async () => {
    const r = await db.servicio.updateMany({ where: { clinicaId: esc.clinicas.A.id }, data: { activo: false } });
    expect(r).toEqual({ count: 3 });
    expect(db.$tabla('servicio').filter((s) => !s.activo).map((s) => s.nombre).sort()).toEqual(['Cirugía', 'Consulta general', 'Vacunación']);
    expect(db.$tabla('servicio').find((s) => s.nombre === 'Peluquería').activo).toBe(true);
  });

  it('sin coincidencias devuelve { count: 0 }', async () => {
    expect(await db.servicio.updateMany({ where: { id: uuidNuevo() }, data: { activo: false } })).toEqual({ count: 0 });
  });

  it('refresca updatedAt (con el reloj) y deja createdAt igual', async () => {
    congelarReloj();
    try {
      const antes = db.$tabla('servicio').find((s) => s.id === esc.servicios.consultaA.id);
      moverReloj(new Date(AHORA.getTime() + 60000));
      await db.servicio.updateMany({ where: { id: antes.id }, data: { descripcion: 'nueva' } });
      const despues = db.$tabla('servicio').find((s) => s.id === antes.id);
      expect(despues.descripcion).toBe('nueva');
      expect(despues.updatedAt.getTime()).toBe(AHORA.getTime() + 60000);
      expect(despues.createdAt.getTime()).toBe(antes.createdAt.getTime());
    } finally {
      restaurarReloj();
    }
  });

  it('acepta { set: valor } y convierte el precio a FakeDecimal', async () => {
    await db.servicio.updateMany({ where: { id: esc.servicios.consultaA.id }, data: { precio: { set: 99.5 }, descripcion: { set: null } } });
    const fila = db.$tabla('servicio').find((s) => s.id === esc.servicios.consultaA.id);
    expect(fila.precio).toBeInstanceOf(FakeDecimal);
    expect(Number(fila.precio)).toBe(99.5);
    expect(fila.descripcion).toBeNull();
  });

  it('los valores undefined de data se ignoran; where vacío afecta a todas las filas', async () => {
    const r = await db.servicio.updateMany({ where: {}, data: { activo: undefined, duracionMin: 15 } });
    expect(r).toEqual({ count: 4 });
    expect(db.$tabla('servicio').every((s) => s.duracionMin === 15 && s.activo !== undefined)).toBe(true);
  });

  it('un campo Date se guarda como copia', async () => {
    const cita = crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T10:00:00Z' });
    const ahora = new Date('2030-02-01T10:05:00Z');
    await db.cita.updateMany({ where: { id: cita.id }, data: { estado: 'EN_CURSO', iniciadaEn: ahora } });
    ahora.setUTCFullYear(1999);
    expect(db.$tabla('cita')[0].iniciadaEn.toISOString()).toBe('2030-02-01T10:05:00.000Z');
    expect(db.$tabla('cita')[0].estado).toBe('EN_CURSO');
  });

  it.each([
    ['operador multiply', { duracionMin: { multiply: 5 } }, noSoportado('operadores de actualización')],
    ['relación anidada', { clinica: { connect: { id: 'x' } } }, noSoportado('updateMany con la relación')],
    ['campo desconocido', { color: 'rojo' }, expect.objectContaining({ message: expect.stringContaining('campo desconocido "color"') })],
    ['enum inválido', { estado: 'VOLANDO' }, expect.objectContaining({ message: expect.stringContaining('no es un valor del enum') })],
    ['null en campo obligatorio', { nombre: null }, expect.objectContaining({ message: expect.stringContaining('no admite null') })],
  ])('%s -> lanza', async (_nombre, data, esperado) => {
    const modelo = 'clinica' in data || 'estado' in data ? 'cita' : 'servicio';
    expect(await rechazo(db[modelo].updateMany({ where: {}, data }))).toEqual(esperado);
  });

  it('sin data lanza', async () => {
    expect((await rechazo(db.servicio.updateMany({ where: {} }))).message).toMatch(/requiere "data"/);
  });
});

describe('FakeDecimal (Prisma.Decimal)', () => {
  it('precio se guarda como FakeDecimal: toString/valueOf/toJSON dan string y Number() da el número', () => {
    const { precio } = db.$tabla('servicio').find((s) => s.id === esc.servicios.vacunaAInactiva.id);
    expect(precio).toBeInstanceOf(FakeDecimal);
    expect(typeof precio).toBe('object');
    expect(precio.toString()).toBe('45.5');
    expect(precio.valueOf()).toBe('45.5');
    expect(precio.toJSON()).toBe('45.5');
    expect(precio.toNumber()).toBe(45.5);
    expect(Number(precio)).toBe(45.5);
    expect(JSON.stringify({ precio })).toBe('{"precio":"45.5"}');
  });

  it('si la app no convirtiera con Number(), el JSON llevaría el precio como string', async () => {
    const [s] = await db.servicio.findMany({ where: { id: esc.servicios.consultaA.id } });
    expect(JSON.parse(JSON.stringify(s)).precio).toBe('60'); // string: por eso serializeServicio usa Number()
    expect(typeof JSON.parse(JSON.stringify({ ...s, precio: Number(s.precio) })).precio).toBe('number');
  });

  it('también aplica a latitud y longitud de la clínica', () => {
    const c = db.$tabla('clinica')[0];
    expect(c.latitud).toBeInstanceOf(FakeDecimal);
    expect(JSON.parse(JSON.stringify(c)).latitud).toBe('-12.1219');
  });

  it('redondea a la escala de la columna (precio Decimal(10,2))', () => {
    const s = crearServicio(db, esc.clinicas.A.id, { nombre: 'Redondeo', precio: 19.999 });
    expect(s.precio.toString()).toBe('20');
    expect(crearServicio(db, esc.clinicas.A.id, { nombre: 'Redondeo2', precio: '19.99' }).precio.toString()).toBe('19.99');
  });

  it('acepta un FakeDecimal como valor y rechaza lo que no es numérico', () => {
    expect(crearServicio(db, esc.clinicas.A.id, { nombre: 'D1', precio: new FakeDecimal(5) }).precio.toNumber()).toBe(5);
    expect(() => new FakeDecimal('abc')).toThrow(/Decimal inválido/);
    expect(() => new FakeDecimal('')).toThrow(/Decimal inválido/);
    expect(() => new FakeDecimal(true)).toThrow(/Decimal inválido/);
    expect(() => crearServicio(db, esc.clinicas.A.id, { nombre: 'D2', precio: {} })).toThrow(/debe ser número, string o Decimal/);
    expect(new FakeDecimal(1.5).toFixed(2)).toBe('1.50');
  });
});

describe('operaciones NO soportadas: fallan en voz alta', () => {
  it.each([
    ['cursor', () => db.servicio.findMany({ cursor: { id: 'x' } }), 'la opción "cursor"'],
    ['distinct', () => db.servicio.findMany({ distinct: ['nombre'] }), 'la opción "distinct"'],
    ['opción desconocida en findFirst', () => db.servicio.findFirst({ take: 1 }), 'la opción "take" en servicio.findFirst'],
    ['select en count', () => db.servicio.count({ select: { _all: true } }), 'la opción "select" en servicio.count'],
    ['include en updateMany', () => db.servicio.updateMany({ where: {}, data: {}, include: {} }), 'la opción "include" en servicio.updateMany'],
    ['data en deleteMany', () => db.servicio.deleteMany({ where: {}, data: {} }), 'la opción "data" en servicio.deleteMany'],
    ['notIn', () => db.servicio.findMany({ where: { nombre: { notIn: ['a'] } } }), 'el operador "notIn"'],
    ['some (relación a-muchos)', () => db.clinica.findMany({ where: { servicios: { some: {} } } }), 'filtros por la relación "servicios"'],
    ['historiaClinica en where', () => db.cita.findMany({ where: { historiaClinica: { is: null } } }), 'filtros por la relación "historiaClinica"'],
    ['include de historiaClinica', () => db.cita.findFirst({ include: { historiaClinica: true } }), 'select/include de "historiaClinica"'],
    ['select de una relación a-muchos', () => db.usuario.findFirst({ select: { mascotas: true } }), 'select/include de "mascotas"'],
    ['_count', () => db.usuario.findFirst({ include: { _count: true } }), 'select/include de "_count"'],
    ['where dentro de un include', () => db.cita.findFirst({ include: { clinica: { where: {} } } }), 'la opción "where" dentro de select/include'],
    ['update', () => db.servicio.update({ where: { id: 'x' }, data: {} }), 'servicio.update'],
    ['delete', () => db.servicio.delete({ where: { id: 'x' } }), 'servicio.delete'],
    ['upsert', () => db.usuario.upsert({}), 'usuario.upsert'],
    ['createMany', () => db.cita.createMany({ data: [] }), 'cita.createMany'],
    ['aggregate', () => db.cita.aggregate({}), 'cita.aggregate'],
    ['groupBy', () => db.cita.groupBy({}), 'cita.groupBy'],
    ['findFirstOrThrow', () => db.cita.findFirstOrThrow({}), 'cita.findFirstOrThrow'],
    ['findUniqueOrThrow', () => db.cita.findUniqueOrThrow({}), 'cita.findUniqueOrThrow'],
    ['historiaClinica: update', () => db.historiaClinica.update({ where: { id: 'x' }, data: {} }), 'historiaClinica.update'],
    ['historiaClinica: upsert', () => db.historiaClinica.upsert({}), 'historiaClinica.upsert'],
    ['$queryRawUnsafe', () => db.$queryRawUnsafe('SELECT 1'), '$queryRawUnsafe'],
    ['$executeRawUnsafe', () => db.$executeRawUnsafe('TRUNCATE x'), '$executeRawUnsafe'],
    ['$queryRaw sin plantilla', () => db.$queryRaw('SELECT 1'), '$queryRaw sin plantilla'],
  ])('%s -> lanza "fakePrisma: no soporta ..."', async (_nombre, operacion, que) => {
    const err = await rechazo(operacion());
    expect(err.message.startsWith('fakePrisma: no soporta ')).toBe(true);
    expect(err.message).toContain(que);
  });

  it('un campo desconocido en el where lanza (typo), también dentro de una relación', async () => {
    expect((await rechazo(db.servicio.findMany({ where: { clinicaID: 'x' } }))).message).toMatch(/campo desconocido "clinicaID"/);
    expect((await rechazo(db.cita.findMany({ where: { mascota: { duenoId: 'x' } } }))).message).toMatch(/campo desconocido "duenoId" en where de mascota/);
  });

  it('la validación de where/select/include ocurre aunque la tabla esté VACÍA (como la BD real)', async () => {
    db.$reset();
    expect((await rechazo(db.servicio.findMany({ where: { id: 'no-uuid' } }))).code).toBe('P2023');
    expect((await rechazo(db.cita.count({ where: { estado: 'VOLANDO' } }))).message).toMatch(/no es un valor del enum/);
    expect((await rechazo(db.servicio.findFirst({ where: { color: 'rojo' } }))).message).toMatch(/campo desconocido "color"/);
    expect((await rechazo(db.cita.findFirst({ include: { historiaClinica: true } }))).message).toMatch(/no soporta select\/include de "historiaClinica"/);
    expect((await rechazo(db.cita.findFirst({ select: { veterinario: { select: { mascotas: true } } } }))).message).toMatch(/de "mascotas"/);
    expect((await rechazo(db.servicio.updateMany({ where: { id: 'no-uuid' }, data: { activo: true } }))).code).toBe('P2023');
    expect((await rechazo(db.servicio.deleteMany({ where: { id: 'no-uuid' } }))).code).toBe('P2023');
  });

  it('opciones que no son un objeto lanzan', async () => {
    expect((await rechazo(db.servicio.findMany('x'))).message).toMatch(/espera un objeto de opciones/);
    expect((await rechazo(db.servicio.findMany({ where: [] }))).message).toMatch(/where inválido/);
    expect((await rechazo(db.cita.findMany({ where: { mascota: 'x' } }))).message).toMatch(/filtro inválido para la relación/);
  });

  it('create sin data lanza', async () => {
    expect((await rechazo(db.servicio.create({}))).message).toMatch(/requiere "data"/);
  });
});

describe('historiaClinica (una historia por cita)', () => {
  const FECHA = '2030-02-01T10:00:00Z';
  const nuevaCita = (over = {}) => crearCita(db, { ...sinFechas(esc), fechaHora: FECHA, ...over });

  it('create + findUnique({ where: { citaId } }) devuelve la historia (o null)', async () => {
    const cita = nuevaCita();
    const creada = await db.historiaClinica.create({ data: { citaId: cita.id, diagnostico: 'Otitis', receta: 'Gotas' } });
    expect(creada).toMatchObject({ citaId: cita.id, diagnostico: 'Otitis', receta: 'Gotas', observaciones: null });

    const hallada = await db.historiaClinica.findUnique({ where: { citaId: cita.id } });
    expect(hallada).toEqual(creada);
    expect(await db.historiaClinica.findUnique({ where: { citaId: uuidNuevo() } })).toBeNull();
    expect(await db.historiaClinica.findUnique({ where: { id: creada.id } })).toEqual(creada);
  });

  it('crearHistoria (fábrica): defaults y overrides', () => {
    const cita = nuevaCita();
    const h = crearHistoria(db, cita.id);
    expect(h).toMatchObject({ citaId: cita.id, diagnostico: 'Diagnóstico de prueba', receta: null, observaciones: null });
    const otra = crearHistoria(db, nuevaCita().id, { diagnostico: 'X', receta: 'R', observaciones: 'O' });
    expect(otra).toMatchObject({ diagnostico: 'X', receta: 'R', observaciones: 'O' });
  });

  it('findUnique exige un campo único (citaId o id): otro lanza', async () => {
    const err = await rechazo(db.historiaClinica.findUnique({ where: { diagnostico: 'x' } }));
    expect(err.message).toMatch(/findUnique requiere un campo único \(id, citaId\)/);
  });

  it('una segunda historia para la misma cita -> P2002 con target [cita_id]', async () => {
    const cita = nuevaCita();
    crearHistoria(db, cita.id);
    const viaCreate = await rechazo(db.historiaClinica.create({ data: { citaId: cita.id, diagnostico: 'Otra' } }));
    expect([viaCreate.name, viaCreate.code]).toEqual(['PrismaClientKnownRequestError', 'P2002']);
    expect(viaCreate.meta).toEqual({ modelName: 'HistoriaClinica', target: ['cita_id'] });
    const viaInsert = captura(() => crearHistoria(db, cita.id));
    expect(viaInsert.code).toBe('P2002');
    expect(db.$tabla('historiaClinica')).toHaveLength(1);
  });

  it('una cita inexistente -> P2003 (FK historias_clinicas_cita_id_fkey)', async () => {
    const err = await rechazo(db.historiaClinica.create({ data: { citaId: uuidNuevo(), diagnostico: 'Huérfana' } }));
    expect(err.code).toBe('P2003');
    expect(err.meta).toMatchObject({ modelName: 'HistoriaClinica', constraint: 'historias_clinicas_cita_id_fkey' });
    expect(db.$tabla('historiaClinica')).toEqual([]);
  });

  it('valida tipos: diagnóstico obligatorio y sin null; receta/observaciones admiten null', () => {
    const cita = nuevaCita();
    expect(() => db.$insert('historiaClinica', { citaId: cita.id })).toThrow(/falta el campo obligatorio "diagnostico"/);
    expect(() => db.$insert('historiaClinica', { citaId: cita.id, diagnostico: null })).toThrow(/diagnostico no admite null/);
    expect(() => db.$insert('historiaClinica', { citaId: cita.id, diagnostico: 'x', peso: 3 })).toThrow(/campo desconocido "peso"/);
    expect(() => db.$insert('historiaClinica', { citaId: cita.id, diagnostico: 'x', cita: { connect: { id: cita.id } } })).toThrow(
      /no soporta \$insert con la relación "cita"/
    );
    expect(db.$insert('historiaClinica', { citaId: cita.id, diagnostico: 'x', receta: null, observaciones: null })).toMatchObject({ receta: null });
  });

  describe('filtro por relación e include', () => {
    let citaFirulais;
    let citaMichi;
    let citaOtraClinica;
    beforeEach(() => {
      citaFirulais = nuevaCita();
      citaMichi = nuevaCita({ mascotaId: esc.mascotas.michi.id, fechaHora: '2030-02-02T10:00:00Z' });
      citaOtraClinica = crearCita(db, {
        clinicaId: esc.clinicas.B.id,
        servicioId: esc.servicios.peluqueriaB.id,
        veterinarioId: esc.usuarios.vetB1.id,
        mascotaId: esc.mascotas.firulais.id,
        fechaHora: '2030-02-03T10:00:00Z',
      });
      for (const c of [citaFirulais, citaMichi, citaOtraClinica]) crearHistoria(db, c.id, { diagnostico: `Dx ${c.id}` });
    });

    it('where: { cita: { mascotaId, clinicaId } } filtra por la relación a-uno', async () => {
      const mascotaClinica = await db.historiaClinica.findMany({
        where: { cita: { mascotaId: esc.mascotas.firulais.id, clinicaId: esc.clinicas.A.id } },
      });
      expect(mascotaClinica.map((h) => h.citaId)).toEqual([citaFirulais.id]);

      const mascota = await db.historiaClinica.findMany({ where: { cita: { mascotaId: esc.mascotas.firulais.id } } });
      expect(mascota.map((h) => h.citaId).sort()).toEqual([citaFirulais.id, citaOtraClinica.id].sort());
      expect(await db.historiaClinica.count({ where: { cita: { clinicaId: esc.clinicas.B.id } } })).toBe(1);
    });

    it('where: { cita: { estado, mascota: { usuarioId } } } (filtros anidados de dos niveles)', async () => {
      await db.cita.updateMany({ where: { id: citaFirulais.id }, data: { estado: 'COMPLETADA' } });
      const filas = await db.historiaClinica.findMany({
        where: { cita: { estado: 'COMPLETADA', mascota: { usuarioId: esc.usuarios.cliente1.id } } },
      });
      expect(filas.map((h) => h.citaId)).toEqual([citaFirulais.id]);
    });

    it('include: { cita: { select: { ..., servicio: { select } } } } proyecta la relación anidada', async () => {
      const [fila] = await db.historiaClinica.findMany({
        where: { citaId: citaFirulais.id },
        include: {
          cita: {
            select: {
              id: true,
              fechaHora: true,
              estado: true,
              clinica: { select: { id: true, nombre: true } },
              servicio: { select: { id: true, nombre: true, nombreIcono: true } },
              veterinario: { select: { id: true, nombre: true } },
            },
          },
        },
      });
      expect(fila.diagnostico).toBe(`Dx ${citaFirulais.id}`);
      expect(fila.cita).toEqual({
        id: citaFirulais.id,
        fechaHora: new Date(FECHA),
        estado: 'PENDIENTE',
        clinica: { id: esc.clinicas.A.id, nombre: esc.clinicas.A.nombre },
        servicio: { id: esc.servicios.consultaA.id, nombre: 'Consulta general', nombreIcono: esc.servicios.consultaA.nombreIcono },
        veterinario: { id: esc.usuarios.vetA1.id, nombre: esc.usuarios.vetA1.nombre },
      });
    });

    it('orderBy sobre campos propios (createdAt) funciona; por la relación cita lanza', async () => {
      const filas = await db.historiaClinica.findMany({ orderBy: { createdAt: 'desc' } });
      expect(filas).toHaveLength(3);
      const err = await rechazo(db.historiaClinica.findMany({ orderBy: { cita: { fechaHora: 'desc' } } }));
      expect(err.message).toContain('fakePrisma: no soporta orderBy por relación ("cita")');
    });

    it('la relación inversa cita.historiaClinica sigue sin soporte (where e include)', async () => {
      expect((await rechazo(db.cita.findMany({ where: { historiaClinica: { is: null } } }))).message).toContain('historiaClinica');
      expect((await rechazo(db.cita.findFirst({ include: { historiaClinica: true } }))).message).toContain('no soporta');
    });
  });

  it('updateMany({ where: { id, citaId }, data }) cambia solo la historia indicada y refresca updatedAt', async () => {
    const cita = nuevaCita();
    const otra = nuevaCita({ fechaHora: '2030-02-05T10:00:00Z' });
    const h = crearHistoria(db, cita.id, { receta: 'Vieja' });
    const hOtra = crearHistoria(db, otra.id);

    congelarReloj();
    try {
      const r = await db.historiaClinica.updateMany({
        where: { id: h.id, citaId: cita.id },
        data: { diagnostico: 'Nuevo', receta: null, observaciones: { set: 'Reposo' } },
      });
      expect(r).toEqual({ count: 1 });
      const [actual] = db.$tabla('historiaClinica').filter((f) => f.id === h.id);
      expect(actual).toMatchObject({ diagnostico: 'Nuevo', receta: null, observaciones: 'Reposo' });
      expect(actual.createdAt.getTime()).toBe(h.createdAt.getTime());
      expect(actual.updatedAt.toISOString()).toBe(AHORA.toISOString()); // refrescado con el reloj
      expect(actual.updatedAt.getTime()).toBeGreaterThan(h.updatedAt.getTime());
      expect(db.$tabla('historiaClinica').find((f) => f.id === hOtra.id)).toEqual(hOtra);
    } finally {
      restaurarReloj();
    }
    // sin coincidencia -> count 0 (la app lo traduce a 404)
    expect(await db.historiaClinica.updateMany({ where: { id: h.id, citaId: uuidNuevo() }, data: { diagnostico: 'X' } })).toEqual({ count: 0 });
  });

  it('updateMany no permite dejar el diagnóstico en null ni mover la historia a una cita con historia (P2002)', async () => {
    const cita = nuevaCita();
    const otra = nuevaCita({ fechaHora: '2030-02-05T10:00:00Z' });
    const h = crearHistoria(db, cita.id);
    crearHistoria(db, otra.id);
    expect((await rechazo(db.historiaClinica.updateMany({ where: { id: h.id }, data: { diagnostico: null } }))).message).toMatch(/no admite null/);
    expect((await rechazo(db.historiaClinica.updateMany({ where: { id: h.id }, data: { citaId: otra.id } }))).code).toBe('P2002');
    expect((await rechazo(db.historiaClinica.updateMany({ where: { id: h.id }, data: { citaId: uuidNuevo() } }))).code).toBe('P2003');
    expect(db.$tabla('historiaClinica').find((f) => f.id === h.id).citaId).toBe(cita.id);
  });

  it('deleteMany de la historia funciona; deleteMany de una cita CON historia -> P2003 (Restrict)', async () => {
    const cita = nuevaCita();
    const h = crearHistoria(db, cita.id);

    const err = await rechazo(db.cita.deleteMany({ where: { id: cita.id } }));
    expect(err.code).toBe('P2003');
    expect(err.meta).toMatchObject({ modelName: 'Cita', constraint: 'historias_clinicas_cita_id_fkey' });
    expect(db.$tabla('cita')).toHaveLength(1);

    expect(await db.historiaClinica.deleteMany({ where: { id: h.id } })).toEqual({ count: 1 });
    expect(await db.cita.deleteMany({ where: { id: cita.id } })).toEqual({ count: 1 });
  });

  it('una historia no referenciada por nadie se borra sin P2003; $reset y $tabla la incluyen', async () => {
    const cita = nuevaCita();
    crearHistoria(db, cita.id);
    expect(db.$tabla('historiaClinica')).toHaveLength(1);
    db.$reset();
    expect(db.$tabla('historiaClinica')).toEqual([]);
  });

  it('las salidas son copias y $failNext aplica al modelo', async () => {
    const cita = nuevaCita();
    const h = crearHistoria(db, cita.id);
    h.diagnostico = 'MUTADO';
    const leida = await db.historiaClinica.findUnique({ where: { citaId: cita.id } });
    expect(leida.diagnostico).toBe('Diagnóstico de prueba');
    leida.diagnostico = 'MUTADO';
    expect(db.$tabla('historiaClinica')[0].diagnostico).toBe('Diagnóstico de prueba');

    const error = new Error('boom');
    db.$failNext('historiaClinica', 'findMany', error);
    expect(await rechazo(db.historiaClinica.findMany({}))).toBe(error);
    expect(await db.historiaClinica.findMany({})).toHaveLength(1);
    db.$failNext('historiaClinica', 'create', errorPrisma('P2002', { target: ['cita_id'] }));
    expect((await rechazo(db.historiaClinica.create({ data: { citaId: uuidNuevo(), diagnostico: 'x' } }))).code).toBe('P2002');
  });

  it('$transaction: el rollback deshace la historia creada (y el cambio de la cita)', async () => {
    const cita = nuevaCita();
    const error = new Error('falla');
    const capturado = await rechazo(
      db.$transaction(async (tx) => {
        await tx.historiaClinica.create({ data: { citaId: cita.id, diagnostico: 'Temporal' } });
        await tx.cita.updateMany({ where: { id: cita.id }, data: { estado: 'COMPLETADA' } });
        expect(db.$tabla('historiaClinica')).toHaveLength(1);
        throw error;
      })
    );
    expect(capturado).toBe(error);
    expect(db.$tabla('historiaClinica')).toEqual([]);
    expect(db.$tabla('cita')[0].estado).toBe('PENDIENTE');
  });

  it('$transaction: confirma la historia si el callback termina bien', async () => {
    const cita = nuevaCita();
    await db.$transaction((tx) => tx.historiaClinica.create({ data: { citaId: cita.id, diagnostico: 'Definitiva' } }));
    expect(db.$tabla('historiaClinica').map((h) => h.diagnostico)).toEqual(['Definitiva']);
  });
});

describe('$transaction', () => {
  const datosServicio = (nombre) => ({ clinicaId: null, nombre, nombreIcono: 'Dog' });

  it('confirma: devuelve el valor del callback y conserva los cambios', async () => {
    const valor = await db.$transaction(async (tx) => {
      await tx.servicio.create({ data: { ...datosServicio('TX1'), clinicaId: esc.clinicas.A.id } });
      return 'listo';
    });
    expect(valor).toBe('listo');
    expect(db.$tabla('servicio').some((s) => s.nombre === 'TX1')).toBe(true);
  });

  it('el cliente transaccional y el db comparten datos y delegados (los espías aplican dentro)', async () => {
    const espia = jest.spyOn(db.servicio, 'count');
    await db.$transaction(async (tx) => {
      expect(await tx.servicio.count()).toBe(4);
      expect(tx.servicio).toBe(db.servicio);
    });
    expect(espia).toHaveBeenCalledTimes(1);
  });

  it('hace ROLLBACK de inserciones, actualizaciones y borrados si el callback lanza, y propaga el error', async () => {
    const error = new Error('falla a mitad');
    const antes = db.$tabla('servicio');

    const capturado = await rechazo(
      db.$transaction(async (tx) => {
        await tx.servicio.create({ data: { ...datosServicio('TX2'), clinicaId: esc.clinicas.A.id } });
        await tx.servicio.updateMany({ where: { id: esc.servicios.consultaA.id }, data: { activo: false } });
        await tx.servicio.deleteMany({ where: { id: esc.servicios.vacunaAInactiva.id } });
        expect(db.$tabla('servicio')).toHaveLength(4); // dentro de la transacción se ven los cambios
        throw error;
      })
    );

    expect(capturado).toBe(error);
    expect(db.$tabla('servicio')).toEqual(antes);
  });

  it('el rollback también se produce por un error de BD dentro de la transacción (P2002)', async () => {
    const err = await rechazo(
      db.$transaction(async (tx) => {
        await tx.servicio.create({ data: { ...datosServicio('TX3'), clinicaId: esc.clinicas.A.id } });
        await tx.servicio.create({ data: { ...datosServicio('TX3'), clinicaId: esc.clinicas.A.id } });
      })
    );
    expect(err.code).toBe('P2002');
    expect(db.$tabla('servicio').some((s) => s.nombre === 'TX3')).toBe(false);
  });

  it('cuenta las transacciones en $calls.transaction (también las que fallan)', async () => {
    expect(db.$calls.transaction).toBe(0);
    await db.$transaction(async () => {});
    await rechazo(db.$transaction(async () => { throw new Error('x'); }));
    expect(db.$calls.transaction).toBe(2);
  });

  it('acepta el segundo argumento de opciones (maxWait/timeout) sin efecto', async () => {
    await expect(db.$transaction(async () => 1, { maxWait: 5000, timeout: 10000 })).resolves.toBe(1);
  });

  it('las transacciones concurrentes se ejecutan EN SERIE: la segunda ve lo que confirmó la primera', async () => {
    const reservar = (nombre) =>
      db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${esc.usuarios.vetA1.id}, 0))`;
        const choque = await tx.servicio.findFirst({ where: { clinicaId: esc.clinicas.A.id, nombre: 'Turno' } });
        await new Promise((resolve) => setImmediate(resolve)); // cede el turno: sin cola la otra se colaría aquí
        if (choque) throw new Error(`${nombre}: ocupado`);
        return tx.servicio.create({ data: { clinicaId: esc.clinicas.A.id, nombre: 'Turno', nombreIcono: 'Dog' } });
      });

    const resultados = await Promise.allSettled([reservar('uno'), reservar('dos')]);
    expect(resultados.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect(db.$tabla('servicio').filter((s) => s.nombre === 'Turno')).toHaveLength(1);
  });

  it('una transacción fallida no bloquea a la siguiente', async () => {
    await rechazo(db.$transaction(async () => { throw new Error('x'); }));
    await expect(db.$transaction(async () => 'sigue')).resolves.toBe('sigue');
  });

  it('un rollback no pisa lo ya confirmado por transacciones anteriores', async () => {
    await db.$transaction((tx) => tx.servicio.create({ data: { ...datosServicio('Confirmada'), clinicaId: esc.clinicas.A.id } }));
    await rechazo(db.$transaction(async (tx) => {
      await tx.servicio.create({ data: { ...datosServicio('Descartada'), clinicaId: esc.clinicas.A.id } });
      throw new Error('x');
    }));
    const nombres = db.$tabla('servicio').map((s) => s.nombre);
    expect(nombres).toContain('Confirmada');
    expect(nombres).not.toContain('Descartada');
  });

  it('no admite transacciones anidadas ni el formato de arreglo', async () => {
    const anidada = await rechazo(db.$transaction(async (tx) => tx.$transaction(async () => {})));
    expect(anidada.message).toBe('fakePrisma: no soporta $transaction anidadas');
    const arreglo = await rechazo(db.$transaction([db.servicio.count()]));
    expect(arreglo.message).toContain('fakePrisma: no soporta $transaction con un arreglo');
  });
});

describe('$queryRaw', () => {
  it('registra { sql, values } con marcadores $1, $2... y devuelve [{}]', async () => {
    const vetId = esc.usuarios.vetA1.id;
    const r = await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${vetId}, ${0}))`;

    expect(r).toEqual([{}]);
    expect(db.$calls.queryRaw).toEqual([
      { sql: 'SELECT 1 FROM pg_advisory_xact_lock(hashtextextended($1, $2))', values: [vetId, 0] },
    ]);
  });

  it('una consulta sin parámetros se registra con values vacío; el registro acumula en orden', async () => {
    await db.$queryRaw`SELECT 1`;
    await db.$queryRaw`SELECT ${'x'}`;
    expect(db.$calls.queryRaw.map((c) => c.sql)).toEqual(['SELECT 1', 'SELECT $1']);
    expect(db.$calls.queryRaw[0].values).toEqual([]);
  });

  it('dentro de una transacción se registra en el mismo $calls', async () => {
    await db.$transaction((tx) => tx.$queryRaw`SELECT ${42}`);
    expect(db.$calls.queryRaw).toHaveLength(1);
    expect(db.$calls.queryRaw[0].values).toEqual([42]);
  });
});

describe('$failNext', () => {
  it('la siguiente llamada lanza el error indicado, UNA sola vez', async () => {
    const error = new Error('boom');
    db.$failNext('servicio', 'findMany', error);

    expect(await rechazo(db.servicio.findMany())).toBe(error);
    expect(await db.servicio.findMany()).toHaveLength(4); // la siguiente ya funciona
  });

  it('solo afecta a ese modelo y esa operación', async () => {
    db.$failNext('servicio', 'findMany', new Error('boom'));
    await expect(db.servicio.findFirst()).resolves.not.toBeNull();
    await expect(db.cita.findMany()).resolves.toEqual([]);
    await expect(db.servicio.count()).resolves.toBe(4);
    await expect(db.servicio.findMany()).rejects.toThrow('boom');
  });

  it('simula P2002/P2003 y errores de conexión con los constructores de errores', async () => {
    db.$failNext('usuario', 'create', errorPrisma('P2002', { target: ['email'] }));
    const p2002 = await rechazo(db.usuario.create({ data: { nombre: 'X', email: 'libre@x.pe', password: 'h', rol: 'CLIENTE' } }));
    expect([p2002.name, p2002.code, p2002.meta]).toEqual(['PrismaClientKnownRequestError', 'P2002', { target: ['email'] }]);
    expect(db.$tabla('usuario').some((u) => u.email === 'libre@x.pe')).toBe(false); // nada se escribió

    db.$failNext('servicio', 'deleteMany', errorPrisma('P2003'));
    expect((await rechazo(db.servicio.deleteMany({}))).code).toBe('P2003');

    db.$failNext('servicio', 'findMany', errorInicializacion());
    expect((await rechazo(db.servicio.findMany())).name).toBe('PrismaClientInitializationError');
  });

  it('varios fallos para la misma operación se consumen en orden (FIFO)', async () => {
    db.$failNext('cita', 'count', new Error('uno'));
    db.$failNext('cita', 'count', new Error('dos'));
    await expect(db.cita.count()).rejects.toThrow('uno');
    await expect(db.cita.count()).rejects.toThrow('dos');
    await expect(db.cita.count()).resolves.toBe(0);
  });

  it('sin error explícito lanza uno por defecto', async () => {
    db.$failNext('cita', 'count');
    await expect(db.cita.count()).rejects.toThrow('fallo simulado en cita.count');
  });

  it('funciona dentro de una transacción y provoca su rollback', async () => {
    db.$failNext('cita', 'create', new Error('boom'));
    const err = await rechazo(
      db.$transaction(async (tx) => {
        await tx.servicio.create({ data: { clinicaId: esc.clinicas.A.id, nombre: 'Previo', nombreIcono: 'Dog' } });
        await tx.cita.create({ data: datosCita(esc) });
      })
    );
    expect(err.message).toBe('boom');
    expect(db.$tabla('servicio').some((s) => s.nombre === 'Previo')).toBe(false);
  });

  it('$insert no consume el fallo pendiente (el setup no gasta los fallos de la prueba)', async () => {
    db.$failNext('servicio', 'create', new Error('boom'));
    crearServicio(db, esc.clinicas.A.id, { nombre: 'Setup' });
    await expect(db.servicio.create({ data: { clinicaId: esc.clinicas.A.id, nombre: 'App', nombreIcono: 'Dog' } })).rejects.toThrow('boom');
  });

  it.each([
    ['un modelo inexistente', ['perro', 'findMany']],
    ['una operación inexistente', ['servicio', 'findAll']],
    ['un método $', ['$transaction', 'call']],
    ['sin argumentos', []],
  ])('%s -> lanza de inmediato (no queda un fallo silencioso)', (_nombre, args) => {
    expect(() => db.$failNext(...args)).toThrow(/\$failNext\(.*no corresponde a ningún método/);
  });
});

describe('$reset', () => {
  it('vacía todas las tablas, $calls y los fallos pendientes', async () => {
    await db.$queryRaw`SELECT 1`;
    await db.$transaction(async () => {});
    db.$failNext('servicio', 'findMany', new Error('pendiente'));

    db.$reset();

    for (const modelo of ['usuario', 'clinica', 'servicio', 'mascota', 'cita', 'historiaClinica']) expect(db.$tabla(modelo)).toEqual([]);
    expect(db.$calls).toEqual({ queryRaw: [], transaction: 0 });
    await expect(db.servicio.findMany()).resolves.toEqual([]); // el fallo pendiente ya no existe
  });

  it('mantiene la identidad de $calls, de los delegados y de los espías', async () => {
    const calls = db.$calls;
    const delegado = db.cita;
    const espia = jest.spyOn(db.cita, 'updateMany').mockResolvedValue({ count: 0 });

    db.$reset();

    expect(db.$calls).toBe(calls);
    expect(db.cita).toBe(delegado);
    expect(await db.cita.updateMany({ where: {}, data: {} })).toEqual({ count: 0 });
    expect(espia).toHaveBeenCalledTimes(1);
  });

  it('tras $reset se puede reconstruir el escenario sin choques de unicidad', () => {
    db.$reset();
    expect(() => crearEscenario(db)).not.toThrow();
  });
});

describe('espías y estabilidad de la API', () => {
  it('jest.spyOn(db.cita, "updateMany") sustituye la operación para la app (count 0 -> CONFLICTO_ESTADO)', async () => {
    const espia = jest.spyOn(db.cita, 'updateMany').mockResolvedValueOnce({ count: 0 });
    expect(await db.cita.updateMany({ where: { id: 'x' }, data: { estado: 'CANCELADA' } })).toEqual({ count: 0 });
    expect(espia).toHaveBeenCalledWith({ where: { id: 'x' }, data: { estado: 'CANCELADA' } });
    // sin el mockResolvedValueOnce vuelve a la implementación real (UUID inválido en where -> P2023)
    expect((await rechazo(db.cita.updateMany({ where: { id: 'x' }, data: { estado: 'CANCELADA' } }))).code).toBe('P2023');
  });

  it('expone exactamente los modelos y los métodos $ del contrato', () => {
    for (const modelo of ['usuario', 'clinica', 'servicio', 'mascota', 'cita', 'historiaClinica']) {
      for (const op of ['findUnique', 'findFirst', 'findMany', 'count', 'create', 'updateMany', 'deleteMany']) {
        expect(typeof db[modelo][op]).toBe('function');
      }
    }
    for (const metodo of ['$reset', '$insert', '$tabla', '$failNext', '$transaction', '$queryRaw', '$connect', '$disconnect']) {
      expect(typeof db[metodo]).toBe('function');
    }
    expect(db.$calls).toEqual({ queryRaw: [], transaction: 0 });
  });

  it('$connect y $disconnect son no-op', async () => {
    await expect(db.$connect()).resolves.toBeUndefined();
    await expect(db.$disconnect()).resolves.toBeUndefined();
  });

  it('dos instancias del fake no comparten datos', async () => {
    const otra = createFakePrisma();
    expect(otra.$tabla('servicio')).toEqual([]);
    expect(db.$tabla('servicio')).toHaveLength(4);
  });
});

describe('fábricas (factories.js)', () => {
  it('crearUsuario exige clinicaId para ADMIN_CLINICA y VETERINARIO (null explícito sí se admite)', () => {
    expect(() => crearUsuario(db, 'ADMIN_CLINICA')).toThrow(/requiere clinicaId/);
    expect(() => crearUsuario(db, 'VETERINARIO', {})).toThrow(/requiere clinicaId/);
    expect(crearUsuario(db, 'ADMIN_CLINICA', { clinicaId: null }).clinicaId).toBeNull();
    expect(crearUsuario(db, 'CLIENTE').clinicaId).toBeNull();
  });

  it('crearUsuario usa la contraseña de demo (hash bcrypt) y emails únicos', () => {
    const a = crearUsuario(db, 'CLIENTE');
    const b = crearUsuario(db, 'CLIENTE');
    expect(a.password).toMatch(/^\$2[aby]\$04\$/); // coste 4
    expect(a.email).not.toBe(b.email);
  });

  it('crearCita calcula fechaFin con duracionMin (30 por defecto) y acepta Date o ISO', () => {
    const base = sinFechas(esc);
    const a = crearCita(db, { ...base, fechaHora: '2030-02-01T10:00:00Z' });
    const b = crearCita(db, { ...base, fechaHora: new Date('2030-02-01T11:00:00Z'), duracionMin: 90, modalidad: 'VIRTUAL', estado: 'CONFIRMADA', linkReunion: 'https://meet.jit.si/vetsaas-x' });
    expect(a.fechaFin.toISOString()).toBe('2030-02-01T10:30:00.000Z');
    expect(b.fechaFin.toISOString()).toBe('2030-02-01T12:30:00.000Z');
    expect(b).toMatchObject({ modalidad: 'VIRTUAL', estado: 'CONFIRMADA', linkReunion: 'https://meet.jit.si/vetsaas-x' });
    expect(a.linkReunion).toBeNull();
  });

  it('crearCita rechaza una fechaHora inválida y pasa los campos extra (motivo, iniciadaEn...)', () => {
    expect(() => crearCita(db, { ...sinFechas(esc), fechaHora: 'ayer' })).toThrow(/fechaHora inválida/);
    const c = crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T10:00:00Z', motivo: 'dolor', iniciadaEn: '2030-02-01T10:02:00Z' });
    expect(c.motivo).toBe('dolor');
    expect(c.iniciadaEn).toBeInstanceOf(Date);
  });

  it('crearClinica / crearServicio / crearMascota generan datos únicos y aplican overrides', () => {
    const c1 = crearClinica(db);
    const c2 = crearClinica(db, { estado: 'SUSPENDIDA' });
    expect(c1.slug).not.toBe(c2.slug);
    expect(c2.estado).toBe('SUSPENDIDA');
    expect(crearServicio(db, c1.id)).toMatchObject({ duracionMin: 30, nombreIcono: 'Stethoscope', activo: true });
    expect(Number(crearServicio(db, c1.id).precio)).toBe(60);
    expect(crearMascota(db, esc.usuarios.cliente1.id)).toMatchObject({ especie: 'Perro', raza: null });
  });
});

describe('escenario (escenario.js)', () => {
  it('expone la forma del contrato', () => {
    expect(Object.keys(esc.clinicas)).toEqual(['A', 'B', 'S']);
    expect(Object.keys(esc.usuarios)).toEqual([
      'superAdmin', 'adminA', 'adminB', 'adminS', 'vetA1', 'vetA2', 'vetAInactivo', 'vetB1', 'cliente1', 'cliente2', 'clienteInactivo',
    ]);
    expect(Object.keys(esc.servicios)).toEqual(['consultaA', 'vacunaAInactiva', 'cirugiaA', 'peluqueriaB']);
    expect(Object.keys(esc.mascotas)).toEqual(['firulais', 'michi', 'mascotaDeAdmin']);
  });

  it('refleja las reglas de multi-tenencia y estados', () => {
    expect(esc.clinicas.S.estado).toBe('SUSPENDIDA');
    expect([esc.clinicas.A.estado, esc.clinicas.B.estado]).toEqual(['ACTIVA', 'ACTIVA']);
    expect(esc.usuarios.superAdmin.clinicaId).toBeNull();
    expect(esc.usuarios.cliente1.clinicaId).toBeNull();
    expect(esc.usuarios.adminA.clinicaId).toBe(esc.clinicas.A.id);
    expect(esc.usuarios.vetB1.clinicaId).toBe(esc.clinicas.B.id);
    expect(esc.usuarios.adminS.clinicaId).toBe(esc.clinicas.S.id);
    expect(esc.usuarios.vetAInactivo.activo).toBe(false);
    expect(esc.usuarios.clienteInactivo.activo).toBe(false);
    expect(esc.usuarios.vetAInactivo.rol).toBe('VETERINARIO');
  });

  it('servicios con las duraciones, estados y nombres del plan', () => {
    expect(esc.servicios.consultaA).toMatchObject({ nombre: 'Consulta general', duracionMin: 30, activo: true, clinicaId: esc.clinicas.A.id });
    expect(esc.servicios.vacunaAInactiva).toMatchObject({ duracionMin: 20, activo: false, clinicaId: esc.clinicas.A.id });
    expect(esc.servicios.cirugiaA).toMatchObject({ duracionMin: 90, activo: true });
    expect(esc.servicios.peluqueriaB.clinicaId).toBe(esc.clinicas.B.id);
  });

  it('mascotas: firulais de cliente1, michi de cliente2 y una cuyo dueño es el admin', () => {
    expect(esc.mascotas.firulais.usuarioId).toBe(esc.usuarios.cliente1.id);
    expect(esc.mascotas.michi.usuarioId).toBe(esc.usuarios.cliente2.id);
    expect(esc.mascotas.mascotaDeAdmin.usuarioId).toBe(esc.usuarios.adminA.id);
  });

  it('las filas devueltas son copias de la BD (con el hash de la contraseña)', () => {
    esc.usuarios.adminA.nombre = 'MUTADO';
    expect(db.$tabla('usuario').find((u) => u.id === esc.usuarios.adminA.id).nombre).toBe('Admin A');
    expect(esc.usuarios.adminA.password).toMatch(/^\$2/);
  });
});

// ---------------------------------------------------------------------------
// Modelos y campos de la migración solicitudes_busqueda_logo (F1)
// ---------------------------------------------------------------------------

describe('campos nuevos y sus defaults', () => {
  it('clínica: plantilla CLASICA y logoClave null por defecto; acepta otra plantilla válida', () => {
    const c = db.$insert('clinica', { nombre: 'X', slug: 'x', direccion: 'd', latitud: 1, longitud: 2 });
    expect(c).toMatchObject({ plantilla: 'CLASICA', logoClave: null });
    const m = db.$insert('clinica', { nombre: 'Y', slug: 'y', direccion: 'd', latitud: 1, longitud: 2, plantilla: 'MOSAICO', logoClave: 'logos/a.png' });
    expect(m).toMatchObject({ plantilla: 'MOSAICO', logoClave: 'logos/a.png' });
  });

  it('clínica: una plantilla fuera del enum falla', () => {
    expect(() => db.$insert('clinica', { nombre: 'Z', slug: 'z', direccion: 'd', latitud: 1, longitud: 2, plantilla: 'MODERNA' })).toThrow(/no es un valor del enum/);
  });

  it('servicio: etiqueta null por defecto', () => {
    expect(esc.servicios.consultaA.etiqueta).toBeNull();
    expect(crearServicio(db, esc.clinicas.A.id, { etiqueta: 'CIRUGIA' }).etiqueta).toBe('CIRUGIA');
  });

  it('cita: origen CLIENTE y leidaEn/respondidaEn/motivoRechazo null por defecto', () => {
    const cita = crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T10:00:00Z' });
    expect(cita).toMatchObject({ origen: 'CLIENTE', leidaEn: null, respondidaEn: null, motivoRechazo: null });
  });

  it('cita: acepta origen CLINICA, RECHAZADA con motivo y fechas de lectura/respuesta (Date o ISO)', () => {
    const cita = crearCita(db, {
      ...sinFechas(esc),
      fechaHora: '2030-02-01T10:00:00Z',
      origen: 'CLINICA',
      estado: 'RECHAZADA',
      motivoRechazo: 'No atendemos ese día',
      leidaEn: '2030-01-30T09:00:00Z',
      respondidaEn: new Date('2030-01-30T09:05:00Z'),
    });
    expect(cita).toMatchObject({ origen: 'CLINICA', estado: 'RECHAZADA', motivoRechazo: 'No atendemos ese día' });
    expect(cita.leidaEn).toBeInstanceOf(Date);
    expect(cita.respondidaEn.toISOString()).toBe('2030-01-30T09:05:00.000Z');
  });

  it('cita: un origen fuera del enum falla', () => {
    expect(() => crearCita(db, { ...sinFechas(esc), fechaHora: '2030-02-01T10:00:00Z', origen: 'ROBOT' })).toThrow(/no es un valor del enum/);
  });

  it('where con RECHAZADA, `not` e `in` (se usarán al aceptar solicitudes: id: { not: id })', async () => {
    const base = { ...sinFechas(esc) };
    const a = crearCita(db, { ...base, fechaHora: '2030-02-01T10:00:00Z', estado: 'RECHAZADA' });
    const b = crearCita(db, { ...base, fechaHora: '2030-02-01T11:00:00Z', estado: 'CONFIRMADA' });
    const c = crearCita(db, { ...base, fechaHora: '2030-02-01T12:00:00Z', estado: 'PENDIENTE' });

    const sinA = await db.cita.findMany({ where: { id: { not: a.id } }, orderBy: { fechaHora: 'asc' } });
    expect(sinA.map((x) => x.id)).toEqual([b.id, c.id]);

    const vigentes = await db.cita.findMany({ where: { estado: { in: ['PENDIENTE', 'CONFIRMADA', 'EN_CURSO'] } }, orderBy: { fechaHora: 'asc' } });
    expect(vigentes.map((x) => x.id)).toEqual([b.id, c.id]);

    expect(await db.cita.count({ where: { estado: 'RECHAZADA' } })).toBe(1);
    expect(await db.cita.count({ where: { id: { not: b.id }, estado: { in: ['CONFIRMADA', 'PENDIENTE'] } } })).toBe(1);
    expect(await db.cita.count({ where: { estado: { in: [] } } })).toBe(0);
  });
});

describe('clinicaEspecialidad', () => {
  const tabla = () => db.clinicaEspecialidad;

  it('create devuelve id uuid, createdAt y los datos; findMany filtra con in / equals', async () => {
    const e = await tabla().create({ data: { clinicaId: esc.clinicas.A.id, etiqueta: 'DERMATOLOGIA' } });
    expect(e.id).toMatch(UUID_RE);
    expect(e.createdAt).toBeInstanceOf(Date);
    expect(e).toMatchObject({ clinicaId: esc.clinicas.A.id, etiqueta: 'DERMATOLOGIA' });

    await tabla().create({ data: { clinicaId: esc.clinicas.A.id, etiqueta: 'CIRUGIA' } });
    await tabla().create({ data: { clinicaId: esc.clinicas.B.id, etiqueta: 'CIRUGIA' } });

    const deA = await tabla().findMany({ where: { clinicaId: esc.clinicas.A.id }, orderBy: { etiqueta: 'asc' } });
    expect(deA.map((x) => x.etiqueta)).toEqual(['CIRUGIA', 'DERMATOLOGIA']);
    const porEtiqueta = await tabla().findMany({ where: { etiqueta: { in: ['CIRUGIA', 'EXOTICOS'] } } });
    expect(porEtiqueta).toHaveLength(2);
    expect(await tabla().count({ where: { etiqueta: 'CIRUGIA' } })).toBe(2);
    expect(await tabla().findFirst({ where: { clinicaId: esc.clinicas.B.id } })).toMatchObject({ etiqueta: 'CIRUGIA' });
  });

  it('@@unique([clinicaId, etiqueta]): repetirla en la misma clínica -> P2002 (target clinica_id, etiqueta); en otra clínica -> OK', async () => {
    await tabla().create({ data: { clinicaId: esc.clinicas.A.id, etiqueta: 'CIRUGIA' } });
    const err = await rechazo(tabla().create({ data: { clinicaId: esc.clinicas.A.id, etiqueta: 'CIRUGIA' } }));
    expect(err.name).toBe('PrismaClientKnownRequestError');
    expect(err.code).toBe('P2002');
    expect(err.meta.target).toEqual(['clinica_id', 'etiqueta']);
    expect(err.meta.modelName).toBe('ClinicaEspecialidad');
    expect((await tabla().create({ data: { clinicaId: esc.clinicas.B.id, etiqueta: 'CIRUGIA' } })).id).toBeDefined();
    expect(db.$tabla('clinicaEspecialidad')).toHaveLength(2);
  });

  it('findUnique por clinicaId_etiqueta (compuesta) o id; null si no existe', async () => {
    const e = await tabla().create({ data: { clinicaId: esc.clinicas.A.id, etiqueta: 'EXOTICOS' } });
    expect(await tabla().findUnique({ where: { clinicaId_etiqueta: { clinicaId: esc.clinicas.A.id, etiqueta: 'EXOTICOS' } } })).toMatchObject({ id: e.id });
    expect(await tabla().findUnique({ where: { id: e.id } })).toMatchObject({ etiqueta: 'EXOTICOS' });
    expect(await tabla().findUnique({ where: { clinicaId_etiqueta: { clinicaId: esc.clinicas.B.id, etiqueta: 'EXOTICOS' } } })).toBeNull();
    expect((await rechazo(tabla().findUnique({ where: { etiqueta: 'EXOTICOS' } }))).message).toMatch(/requiere un campo único/);
  });

  it('FK Restrict: crear con una clínica inexistente -> P2003; borrar una clínica con especialidades -> P2003', async () => {
    const err = await rechazo(tabla().create({ data: { clinicaId: uuidNuevo(), etiqueta: 'CIRUGIA' } }));
    expect(err.code).toBe('P2003');
    expect(err.meta.constraint).toBe('clinica_especialidades_clinica_id_fkey');

    await tabla().create({ data: { clinicaId: esc.clinicas.B.id, etiqueta: 'CIRUGIA' } });
    const borrar = await rechazo(db.clinica.deleteMany({ where: { id: esc.clinicas.B.id } }));
    expect(borrar.code).toBe('P2003');
    expect(borrar.meta.constraint).toBe('clinica_especialidades_clinica_id_fkey');
  });

  it('delete por campo único devuelve la fila borrada; si no existe lanza P2025', async () => {
    const e = await tabla().create({ data: { clinicaId: esc.clinicas.A.id, etiqueta: 'CIRUGIA' } });
    const borrada = await tabla().delete({ where: { clinicaId_etiqueta: { clinicaId: esc.clinicas.A.id, etiqueta: 'CIRUGIA' } } });
    expect(borrada.id).toBe(e.id);
    expect(db.$tabla('clinicaEspecialidad')).toEqual([]);

    const err = await rechazo(tabla().delete({ where: { id: e.id } }));
    expect(err.name).toBe('PrismaClientKnownRequestError');
    expect(err.code).toBe('P2025');
  });

  it('delete admite select y respeta $failNext', async () => {
    const e = await tabla().create({ data: { clinicaId: esc.clinicas.A.id, etiqueta: 'CIRUGIA' } });
    db.$failNext('clinicaEspecialidad', 'delete', errorInicializacion());
    expect((await rechazo(tabla().delete({ where: { id: e.id } }))).name).toBe('PrismaClientInitializationError');
    expect(await tabla().delete({ where: { id: e.id }, select: { etiqueta: true } })).toEqual({ etiqueta: 'CIRUGIA' });
  });

  it('deleteMany por clínica devuelve { count } (reemplazo de especialidades)', async () => {
    await tabla().create({ data: { clinicaId: esc.clinicas.A.id, etiqueta: 'CIRUGIA' } });
    await tabla().create({ data: { clinicaId: esc.clinicas.A.id, etiqueta: 'EXOTICOS' } });
    await tabla().create({ data: { clinicaId: esc.clinicas.B.id, etiqueta: 'CIRUGIA' } });
    expect(await tabla().deleteMany({ where: { clinicaId: esc.clinicas.A.id } })).toEqual({ count: 2 });
    expect(db.$tabla('clinicaEspecialidad')).toHaveLength(1);
  });

  it('include de la clínica (a-uno) funciona; la relación inversa clinica.especialidades NO está soportada', async () => {
    await tabla().create({ data: { clinicaId: esc.clinicas.A.id, etiqueta: 'CIRUGIA' } });
    const e = await tabla().findFirst({ include: { clinica: true } });
    expect(e.clinica.slug).toBe('clinica-norte');
    expect((await rechazo(db.clinica.findMany({ include: { especialidades: true } }))).message).toContain('select/include de "especialidades"');
    expect((await rechazo(db.clinica.findMany({ where: { especialidades: { some: {} } } }))).message).toContain('filtros por la relación "especialidades"');
  });

  it('una transacción que falla deshace las especialidades creadas', async () => {
    await rechazo(
      db.$transaction(async (tx) => {
        await tx.clinicaEspecialidad.create({ data: { clinicaId: esc.clinicas.A.id, etiqueta: 'CIRUGIA' } });
        throw new Error('boom');
      })
    );
    expect(db.$tabla('clinicaEspecialidad')).toEqual([]);
  });

  it('la fábrica crearClinicaEspecialidad no repite etiqueta en la misma clínica y acepta overrides', () => {
    const a = crearClinicaEspecialidad(db, esc.clinicas.A.id);
    const b = crearClinicaEspecialidad(db, esc.clinicas.A.id);
    expect(a.etiqueta).not.toBe(b.etiqueta);
    expect(crearClinicaEspecialidad(db, esc.clinicas.B.id, { etiqueta: 'EXOTICOS' }).etiqueta).toBe('EXOTICOS');
  });
});

describe('archivo (Bytes) y su driver `bd`', () => {
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const nuevo = (over = {}) => db.archivo.create({ data: { clave: 'logos/a.png', mime: 'image/png', tamano: PNG.length, contenido: PNG, ...over } });

  it('create guarda el contenido como Buffer con id uuid y createdAt', async () => {
    const a = await nuevo();
    expect(a.id).toMatch(UUID_RE);
    expect(a.createdAt).toBeInstanceOf(Date);
    expect(Buffer.isBuffer(a.contenido)).toBe(true);
    expect(a.contenido.equals(PNG)).toBe(true);
    expect(a).toMatchObject({ clave: 'logos/a.png', mime: 'image/png', tamano: PNG.length });
  });

  it('acepta Uint8Array y lo devuelve como Buffer', async () => {
    const a = await nuevo({ clave: 'logos/u.png', contenido: new Uint8Array([1, 2, 3]) });
    expect(Buffer.isBuffer(a.contenido)).toBe(true);
    expect([...a.contenido]).toEqual([1, 2, 3]);
  });

  it('rechaza un contenido que no sea binario (string, null, número) y exige tamano entero', async () => {
    expect((await rechazo(nuevo({ contenido: 'texto' }))).message).toMatch(/archivo\.contenido debe ser Buffer o Uint8Array/);
    expect((await rechazo(nuevo({ contenido: null }))).message).toMatch(/no admite null/);
    expect((await rechazo(nuevo({ contenido: 5 }))).message).toMatch(/debe ser Buffer/);
    expect((await rechazo(nuevo({ tamano: '11' }))).message).toMatch(/archivo\.tamano debe ser un entero/);
    expect((await rechazo(db.archivo.create({ data: { clave: 'x', mime: 'image/png', tamano: 1 } }))).message).toMatch(/falta el campo obligatorio "contenido"/);
  });

  it('copias: mutar el Buffer original, el devuelto o el de $tabla no altera la "BD"', async () => {
    const original = Buffer.from([9, 9, 9]);
    const creado = await nuevo({ contenido: original, tamano: 3 });
    original[0] = 0;
    creado.contenido[1] = 0;
    db.$tabla('archivo')[0].contenido[2] = 0;
    const leido = await db.archivo.findUnique({ where: { clave: 'logos/a.png' } });
    expect([...leido.contenido]).toEqual([9, 9, 9]);
    leido.contenido[0] = 1;
    expect([...(await db.archivo.findFirst({ where: { clave: 'logos/a.png' } })).contenido]).toEqual([9, 9, 9]);
  });

  it('findUnique por clave o id; findMany/findFirst/count con where simple (equals, in, not)', async () => {
    const a = await nuevo();
    await nuevo({ clave: 'logos/b.jpg', mime: 'image/jpeg' });
    expect(await db.archivo.findUnique({ where: { clave: 'logos/a.png' } })).toMatchObject({ id: a.id });
    expect(await db.archivo.findUnique({ where: { id: a.id } })).toMatchObject({ clave: 'logos/a.png' });
    expect(await db.archivo.findUnique({ where: { clave: 'logos/no.png' } })).toBeNull();
    expect((await db.archivo.findMany({ where: { mime: { in: ['image/jpeg', 'image/webp'] } } })).map((x) => x.clave)).toEqual(['logos/b.jpg']);
    expect((await db.archivo.findMany({ where: { clave: { not: 'logos/a.png' } } })).map((x) => x.clave)).toEqual(['logos/b.jpg']);
    expect(await db.archivo.findFirst({ where: { mime: 'image/png' } })).toMatchObject({ id: a.id });
    expect(await db.archivo.count()).toBe(2);
    expect(await db.archivo.count({ where: { mime: 'image/png' } })).toBe(1);
  });

  it('where por contenido compara los bytes (no la referencia)', async () => {
    await nuevo();
    expect(await db.archivo.count({ where: { contenido: Buffer.from(PNG) } })).toBe(1);
    expect(await db.archivo.count({ where: { contenido: Buffer.from([1]) } })).toBe(0);
  });

  it('select de contenido devuelve un Buffer', async () => {
    await nuevo();
    const r = await db.archivo.findUnique({ where: { clave: 'logos/a.png' }, select: { contenido: true, mime: true } });
    expect(Object.keys(r).sort()).toEqual(['contenido', 'mime']);
    expect(r.contenido.equals(PNG)).toBe(true);
  });

  it('clave única: repetirla -> P2002 (target clave)', async () => {
    await nuevo();
    const err = await rechazo(nuevo());
    expect(err.code).toBe('P2002');
    expect(err.meta.target).toEqual(['clave']);
    expect(err.meta.modelName).toBe('Archivo');
  });

  it('updateMany reemplaza el contenido (valor directo o { set })', async () => {
    await nuevo();
    expect(await db.archivo.updateMany({ where: { clave: 'logos/a.png' }, data: { contenido: Buffer.from([7]), tamano: 1 } })).toEqual({ count: 1 });
    expect(await db.archivo.updateMany({ where: { clave: 'logos/a.png' }, data: { mime: { set: 'image/webp' } } })).toEqual({ count: 1 });
    const a = await db.archivo.findUnique({ where: { clave: 'logos/a.png' } });
    expect([...a.contenido]).toEqual([7]);
    expect(a).toMatchObject({ tamano: 1, mime: 'image/webp' });
  });

  it('delete por clave o id; inexistente -> P2025; deleteMany devuelve { count }', async () => {
    const a = await nuevo();
    await nuevo({ clave: 'logos/b.png' });
    await nuevo({ clave: 'logos/c.png' });
    expect((await db.archivo.delete({ where: { clave: 'logos/a.png' } })).id).toBe(a.id);
    expect((await rechazo(db.archivo.delete({ where: { clave: 'logos/a.png' } }))).code).toBe('P2025');
    expect((await rechazo(db.archivo.delete({ where: { mime: 'x' } }))).message).toMatch(/requiere un campo único/);
    expect(await db.archivo.deleteMany({ where: { clave: { in: ['logos/b.png', 'logos/c.png'] } } })).toEqual({ count: 2 });
    expect(db.$tabla('archivo')).toEqual([]);
    expect(await db.archivo.deleteMany({ where: { clave: 'logos/b.png' } })).toEqual({ count: 0 });
  });

  it('$transaction: si falla, los bytes borrados o creados se restauran', async () => {
    await nuevo();
    await rechazo(
      db.$transaction(async (tx) => {
        await tx.archivo.delete({ where: { clave: 'logos/a.png' } });
        await tx.archivo.create({ data: { clave: 'logos/n.png', mime: 'image/png', tamano: 1, contenido: Buffer.from([1]) } });
        throw new Error('boom');
      })
    );
    const filas = db.$tabla('archivo');
    expect(filas.map((f) => f.clave)).toEqual(['logos/a.png']);
    expect(filas[0].contenido.equals(PNG)).toBe(true);
  });

  it('la fábrica crearArchivo genera un PNG mínimo con tamano coherente; $reset vacía la tabla', () => {
    const a = crearArchivo(db);
    expect(a.clave).toMatch(/^logos\/[0-9a-f-]{36}\.png$/);
    expect(a).toMatchObject({ mime: 'image/png', tamano: PNG_MINIMO.length });
    expect(a.contenido.equals(PNG_MINIMO)).toBe(true);

    const b = crearArchivo(db, { contenido: Buffer.from([1, 2]), mime: 'image/webp' });
    expect(b).toMatchObject({ tamano: 2, mime: 'image/webp' });

    db.$reset();
    expect(db.$tabla('archivo')).toEqual([]);
  });

  it('otros modelos siguen sin soportar delete (solo clinicaEspecialidad y archivo)', async () => {
    expect((await rechazo(db.clinica.delete({ where: { id: esc.clinicas.A.id } }))).message).toContain('fakePrisma: no soporta clinica.delete');
    expect((await rechazo(db.archivo.update({ where: { id: uuidNuevo() }, data: {} }))).message).toContain('archivo.update');
  });
});
