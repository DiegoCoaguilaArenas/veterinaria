jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Servicio del chatbot (src/modules/chatbot/chatbot.service.js) con el motor REAL y el fake de Prisma:
// aislamiento de clínica y de dueño, citas por rol, rango y estados, límite de mensajes y errores.
// Reloj congelado: AHORA = lunes 2030-01-14T12:00:00Z (el limitador usa el reloj real: ver «cupo»).

const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa el servicio
const env = require('../../src/config/env');
const servicio = require('../../src/modules/chatbot/chatbot.service');
const { NECESITA_CLINICA, MAX_PROXIMAS_CITAS_PERSONAL, formatearFecha } = require('../../src/modules/chatbot/intenciones');
const { crearEscenario } = require('../helpers/escenario');
const { crearCita, crearUsuario, crearMascota } = require('../helpers/factories');
const { AHORA, congelarReloj, restaurarReloj, enMin, enDias } = require('../helpers/reloj');

const { atender, bienvenida, resolverContexto, fuentesReales, exigirCupo, reiniciarLimitador } = servicio;

const MS_DIA = 24 * 60 * 60 * 1000;
const MAX = env.CHAT_MAX_MENSAJES;

let esc;
beforeEach(async () => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
  reiniciarLimitador();
  // Teléfonos distintos para poder comprobar de qué clínica sale cada dato.
  await db.clinica.updateMany({ where: { id: esc.clinicas.A.id }, data: { telefono: '+51 111 000 111' } });
  await db.clinica.updateMany({ where: { id: esc.clinicas.B.id }, data: { telefono: '+51 222 000 222' } });
});
afterEach(() => restaurarReloj());

const A = () => esc.clinicas.A;
const B = () => esc.clinicas.B;
const TEL_A = '+51 111 000 111';
const TEL_B = '+51 222 000 222';

/** Cita en la clínica A (con vetA1, Consulta general y Firulais) salvo que `over` diga otra cosa. */
function cita(over = {}) {
  return crearCita(db, {
    clinicaId: esc.clinicas.A.id,
    servicioId: esc.servicios.consultaA.id,
    veterinarioId: esc.usuarios.vetA1.id,
    mascotaId: esc.mascotas.firulais.id,
    fechaHora: enDias(2),
    estado: 'CONFIRMADA',
    ...over,
  });
}

/** Citas de cliente2 (Michi, Cirugía, vetA2): NUNCA deben verse desde cliente1. */
const citaAjena = (over = {}) =>
  cita({ servicioId: esc.servicios.cirugiaA.id, veterinarioId: esc.usuarios.vetA2.id, mascotaId: esc.mascotas.michi.id, ...over });

const preguntar = (usuario, texto, clinicaSlug) => atender({ usuario, texto, clinicaSlug });

const lineas = (texto) => texto.split('\n').filter((l) => l.startsWith('• '));

const errorApp = (status, code) => expect.objectContaining({ name: 'AppError', status, code });

describe('exports', () => {
  it('expone la API que usan el socket y el REST', () => {
    for (const nombre of ['atender', 'bienvenida', 'resolverContexto', 'exigirCupo', 'reiniciarLimitador']) {
      expect(typeof servicio[nombre]).toBe('function');
    }
    expect(Object.keys(fuentesReales).sort()).toEqual(['mascotasDe', 'proximasCitas', 'serviciosActivos', 'veterinariosActivos']);
    expect(typeof servicio.limitador.consumir).toBe('function');
    expect(servicio.SELECT_CHAT).toEqual({ id: true, slug: true, nombre: true, direccion: true, telefono: true });
  });
});

// ---------------------------------------------------------------------------
describe('resolverContexto', () => {
  it('CLIENTE con slug: devuelve la clínica con SOLO los campos del chat', async () => {
    const clinica = await resolverContexto(esc.usuarios.cliente1, 'clinica-sur');
    expect(clinica).toEqual({ id: B().id, slug: 'clinica-sur', nombre: 'Clínica Sur', direccion: B().direccion, telefono: TEL_B });
  });

  it('CLIENTE sin slug (o con slug vacío): null', async () => {
    expect(await resolverContexto(esc.usuarios.cliente1, undefined)).toBeNull();
    expect(await resolverContexto(esc.usuarios.cliente1, '')).toBeNull();
  });

  it('SUPER_ADMIN: con slug la clínica, sin slug null', async () => {
    expect(await resolverContexto(esc.usuarios.superAdmin, 'clinica-norte')).toMatchObject({ id: A().id, slug: 'clinica-norte' });
    expect(await resolverContexto(esc.usuarios.superAdmin)).toBeNull();
  });

  it.each(['adminA', 'vetA1'])('personal (%s): SIEMPRE su clínica, el slug (ajeno, inexistente o ausente) se ignora', async (clave) => {
    const usuario = esc.usuarios[clave];
    for (const slug of [undefined, 'clinica-sur', 'clinica-suspendida', 'no-existe']) {
      expect(await resolverContexto(usuario, slug)).toMatchObject({ id: A().id, slug: 'clinica-norte', telefono: TEL_A });
    }
  });

  it.each([
    ['slug inexistente', 'cliente1', 'no-existe'],
    ['clínica suspendida', 'cliente1', 'clinica-suspendida'],
    ['clínica suspendida (SUPER_ADMIN)', 'superAdmin', 'clinica-suspendida'],
    ['slug inexistente (SUPER_ADMIN)', 'superAdmin', 'no-existe'],
    ['personal de una clínica suspendida', 'adminS', undefined],
  ])('404 CLINICA_NO_ENCONTRADA: %s', async (_n, clave, slug) => {
    await expect(resolverContexto(esc.usuarios[clave], slug)).rejects.toEqual(errorApp(404, 'CLINICA_NO_ENCONTRADA'));
    await expect(resolverContexto(esc.usuarios[clave], slug)).rejects.toThrow('La clínica no existe o no está disponible');
  });

  it('personal sin clínica (dato corrupto): TENANT_REQUERIDO, nunca consulta sin filtro', async () => {
    const huerfano = crearUsuario(db, 'VETERINARIO', { clinicaId: null });
    const espia = jest.spyOn(db.clinica, 'findFirst');
    await expect(resolverContexto(huerfano, 'clinica-norte')).rejects.toEqual(errorApp(500, 'TENANT_REQUERIDO'));
    expect(espia).not.toHaveBeenCalled();
  });

  it('la clínica se busca solo por ACTIVA: una clínica reactivada vuelve a verse', async () => {
    await expect(resolverContexto(esc.usuarios.cliente1, 'clinica-suspendida')).rejects.toBeDefined();
    await db.clinica.updateMany({ where: { id: esc.clinicas.S.id }, data: { estado: 'ACTIVA' } });
    await expect(resolverContexto(esc.usuarios.cliente1, 'clinica-suspendida')).resolves.toMatchObject({ slug: 'clinica-suspendida' });
  });
});

// ---------------------------------------------------------------------------
describe('fuentesReales', () => {
  it('serviciosActivos: solo los activos de ESA clínica, con { nombre, duracionMin, precio } (precio numérico)', async () => {
    expect(await fuentesReales.serviciosActivos(A().id)).toEqual([
      { nombre: 'Cirugía', duracionMin: 90, precio: 350 },
      { nombre: 'Consulta general', duracionMin: 30, precio: 60 },
    ]);
    expect(await fuentesReales.serviciosActivos(B().id)).toEqual([{ nombre: 'Peluquería', duracionMin: 30, precio: 40 }]);
  });

  it('serviciosActivos: una clínica suspendida o sin id falla (el servicio reutilizado la valida)', async () => {
    await expect(fuentesReales.serviciosActivos(esc.clinicas.S.id)).rejects.toEqual(errorApp(404, 'CLINICA_NO_ENCONTRADA'));
    await expect(fuentesReales.serviciosActivos(undefined)).rejects.toEqual(errorApp(500, 'TENANT_REQUERIDO'));
  });

  it('veterinariosActivos: solo los veterinarios activos de esa clínica, solo el nombre', async () => {
    expect(await fuentesReales.veterinariosActivos(A().id)).toEqual([{ nombre: 'Vet A1' }, { nombre: 'Vet A2' }]);
    expect(await fuentesReales.veterinariosActivos(B().id)).toEqual([{ nombre: 'Vet B1' }]);
  });

  it('mascotasDe: solo las del dueño, solo { nombre, especie }', async () => {
    expect(await fuentesReales.mascotasDe(esc.usuarios.cliente1.id)).toEqual([{ nombre: 'Firulais', especie: 'Perro' }]);
    expect(await fuentesReales.mascotasDe(esc.usuarios.cliente2.id)).toEqual([{ nombre: 'Michi', especie: 'Gato' }]);
    expect(await fuentesReales.mascotasDe(crearUsuario(db, 'CLIENTE').id)).toEqual([]);
  });

  describe('proximasCitas', () => {
    it('devuelve la forma que espera el motor, sin ids ni enlace de reunión', async () => {
      cita({ fechaHora: enDias(2), modalidad: 'VIRTUAL', linkReunion: 'https://meet.jit.si/secreto' });
      const [c] = await fuentesReales.proximasCitas(esc.usuarios.cliente1, AHORA);
      expect(c).toEqual({
        fechaHora: new Date(enDias(2)),
        estado: 'CONFIRMADA',
        modalidad: 'VIRTUAL',
        servicio: { nombre: 'Consulta general' },
        mascota: { nombre: 'Firulais' },
        veterinario: { nombre: 'Vet A1' },
      });
      expect(JSON.stringify(c)).not.toContain('secreto');
    });

    it('solo estados bloqueantes (PENDIENTE, CONFIRMADA, EN_CURSO), ordenadas por fecha', async () => {
      cita({ fechaHora: enDias(6), estado: 'PENDIENTE' });
      cita({ fechaHora: enDias(3), estado: 'COMPLETADA' });
      cita({ fechaHora: enDias(4), estado: 'CANCELADA' });
      cita({ fechaHora: enDias(5), estado: 'NO_ASISTIO' });
      cita({ fechaHora: enDias(2), estado: 'CONFIRMADA' });
      cita({ fechaHora: enDias(1), estado: 'PENDIENTE' });
      const citas = await fuentesReales.proximasCitas(esc.usuarios.cliente1, AHORA);
      expect(citas.map((c) => c.fechaHora.toISOString())).toEqual([enDias(1), enDias(2), enDias(6)]);
      expect(citas.map((c) => c.estado)).toEqual(['PENDIENTE', 'CONFIRMADA', 'PENDIENTE']);
    });

    it('ignora las ya terminadas, pero incluye la que está EN_CURSO (empezó antes de ahora y no ha terminado)', async () => {
      cita({ fechaHora: enMin(-120), estado: 'CONFIRMADA' }); // terminó hace 90 min
      const enCurso = cita({ fechaHora: enMin(-10), estado: 'EN_CURSO' });
      const citas = await fuentesReales.proximasCitas(esc.usuarios.cliente1, AHORA);
      expect(citas).toHaveLength(1);
      expect(citas[0].fechaHora).toEqual(enCurso.fechaHora);
      expect(citas[0].estado).toBe('EN_CURSO');
    });

    it('CLIENTE: ventana de 90 días (89 días y 23 h 59 min entra; 90 días justos y 91 no)', async () => {
      const antesDelLimite = new Date(AHORA.getTime() + 90 * MS_DIA - 60 * 1000);
      cita({ fechaHora: antesDelLimite });
      cita({ fechaHora: new Date(AHORA.getTime() + 90 * MS_DIA) });
      cita({ fechaHora: enDias(91) });
      const citas = await fuentesReales.proximasCitas(esc.usuarios.cliente1, AHORA);
      expect(citas.map((c) => c.fechaHora)).toEqual([antesDelLimite]);
    });

    it('CLIENTE: solo las de SUS mascotas (de cualquier clínica); nunca las de otro dueño', async () => {
      cita({ fechaHora: enDias(3) });
      cita({
        clinicaId: B().id,
        servicioId: esc.servicios.peluqueriaB.id,
        veterinarioId: esc.usuarios.vetB1.id,
        fechaHora: enDias(1),
      });
      citaAjena({ fechaHora: enDias(1) });
      const citas = await fuentesReales.proximasCitas(esc.usuarios.cliente1, AHORA);
      expect(citas.map((c) => c.servicio.nombre)).toEqual(['Peluquería', 'Consulta general']);
      expect(citas.every((c) => c.mascota.nombre === 'Firulais')).toBe(true);
      const deOtro = await fuentesReales.proximasCitas(esc.usuarios.cliente2, AHORA);
      expect(deOtro.map((c) => c.mascota.nombre)).toEqual(['Michi']);
    });

    it('VETERINARIO: solo las suyas y en 7 días (6 días entra; 8 no)', async () => {
      cita({ fechaHora: enDias(6) });
      cita({ fechaHora: enDias(8) });
      citaAjena({ fechaHora: enDias(1) }); // de vetA2
      const citas = await fuentesReales.proximasCitas(esc.usuarios.vetA1, AHORA);
      expect(citas.map((c) => c.fechaHora.toISOString())).toEqual([enDias(6)]);
      expect(citas[0].veterinario.nombre).toBe('Vet A1');
    });

    it('ADMIN_CLINICA: las de su clínica (de todos los vets), nunca las de otra', async () => {
      cita({ fechaHora: enDias(1) });
      citaAjena({ fechaHora: enDias(2) });
      cita({
        clinicaId: B().id,
        servicioId: esc.servicios.peluqueriaB.id,
        veterinarioId: esc.usuarios.vetB1.id,
        mascotaId: esc.mascotas.michi.id,
        fechaHora: enDias(1),
      });
      expect((await fuentesReales.proximasCitas(esc.usuarios.adminA, AHORA)).map((c) => c.veterinario.nombre)).toEqual(['Vet A1', 'Vet A2']);
      expect((await fuentesReales.proximasCitas(esc.usuarios.adminB, AHORA)).map((c) => c.veterinario.nombre)).toEqual(['Vet B1']);
    });

    it(`el personal recibe como máximo ${MAX_PROXIMAS_CITAS_PERSONAL} citas`, async () => {
      for (let i = 0; i < 8; i += 1) cita({ fechaHora: enDias(1, 8 + i) });
      const citas = await fuentesReales.proximasCitas(esc.usuarios.adminA, AHORA);
      expect(citas).toHaveLength(MAX_PROXIMAS_CITAS_PERSONAL);
      expect(citas.map((c) => c.fechaHora.toISOString())).toEqual([8, 9, 10, 11, 12].map((h) => enDias(1, h)));
    });

    it('SUPER_ADMIN no tiene citas propias: [] sin consultar la BD (su alcance en el listado es global)', async () => {
      cita({ fechaHora: enDias(1) });
      const espia = jest.spyOn(db.cita, 'findMany');
      expect(await fuentesReales.proximasCitas(esc.usuarios.superAdmin, AHORA)).toEqual([]);
      expect(espia).not.toHaveBeenCalled();
    });
  });
});

// ---------------------------------------------------------------------------
describe('atender: aislamiento de clínica', () => {
  it('el cliente que tiene citas en A y consulta con el slug de B ve SOLO datos de B', async () => {
    cita({ fechaHora: enDias(2) }); // cliente1 es paciente de A
    const cliente = esc.usuarios.cliente1;

    const servicios = await preguntar(cliente, '¿Qué servicios ofrecen?', 'clinica-sur');
    expect(servicios.intencion).toBe('servicios_clinica');
    expect(servicios.texto).toContain('Clínica Sur');
    expect(servicios.texto).toContain('Peluquería — 30 min — S/ 40.00');
    for (const ajeno of ['Consulta general', 'Cirugía', 'Vacunación', 'Clínica Norte']) expect(servicios.texto).not.toContain(ajeno);
    expect(servicios.clinica).toEqual({ slug: 'clinica-sur', nombre: 'Clínica Sur' });

    const ubicacion = await preguntar(cliente, '¿Dónde están ubicados? ¿Cuál es el teléfono?', 'clinica-sur');
    expect(ubicacion.intencion).toBe('ubicacion_clinica');
    expect(ubicacion.texto).toContain(B().direccion);
    expect(ubicacion.texto).toContain(TEL_B);
    expect(ubicacion.texto).not.toContain(A().direccion);
    expect(ubicacion.texto).not.toContain(TEL_A);

    const equipo = await preguntar(cliente, '¿Quién atiende?', 'clinica-sur');
    expect(equipo.intencion).toBe('veterinarios_clinica');
    expect(equipo.texto).toContain('Vet B1');
    expect(equipo.texto).not.toMatch(/Vet A/);
  });

  it('con el slug de A el mismo cliente ve el catálogo de A (solo servicios activos) y su dirección', async () => {
    const servicios = await preguntar(esc.usuarios.cliente1, 'servicios y precios', 'clinica-norte');
    expect(servicios.texto).toContain('Consulta general — 30 min — S/ 60.00');
    expect(servicios.texto).toContain('Cirugía — 90 min — S/ 350.00');
    expect(servicios.texto).not.toContain('Vacunación'); // inactivo
    expect(servicios.texto).not.toContain('Peluquería');

    const equipo = await preguntar(esc.usuarios.cliente1, 'quién atiende', 'clinica-norte');
    expect(equipo.texto).toContain('Vet A1');
    expect(equipo.texto).toContain('Vet A2');
    expect(equipo.texto).not.toContain('Vet A Inactivo');
    expect(equipo.texto).not.toContain('Vet B1');
  });

  it('sin slug, las preguntas que necesitan clínica piden abrir una (y no consultan servicios)', async () => {
    const espia = jest.spyOn(db.servicio, 'findMany');
    const r = await preguntar(esc.usuarios.cliente1, '¿Qué servicios ofrecen?');
    expect(r.intencion).toBe('servicios_clinica');
    expect(r.texto).toBe(NECESITA_CLINICA);
    expect(r.clinica).toBeNull();
    expect(r.acciones).toEqual([{ etiqueta: 'Buscar clínicas', ruta: '/' }]);
    expect(espia).not.toHaveBeenCalled();
  });

  it.each(['adminA', 'vetA1'])('el personal (%s) que envía el slug de OTRA clínica recibe la suya', async (clave) => {
    const usuario = esc.usuarios[clave];
    const servicios = await preguntar(usuario, '¿Qué servicios tenemos?', 'clinica-sur');
    expect(servicios.clinica).toEqual({ slug: 'clinica-norte', nombre: 'Clínica Norte' });
    expect(servicios.texto).toContain('Consulta general');
    expect(servicios.texto).not.toContain('Peluquería');

    const ubicacion = await preguntar(usuario, 'dirección y teléfono', 'clinica-sur');
    expect(ubicacion.texto).toContain(A().direccion);
    expect(ubicacion.texto).toContain(TEL_A);
    expect(ubicacion.texto).not.toContain(TEL_B);
  });

  it('el personal sin slug también usa su clínica (el contexto no depende del slug)', async () => {
    const r = await preguntar(esc.usuarios.adminB, '¿Qué servicios tenemos?');
    expect(r.clinica.slug).toBe('clinica-sur');
    expect(r.texto).toContain('Peluquería');
    expect(r.texto).not.toContain('Consulta general');
  });

  it('SUPER_ADMIN con slug ve esa clínica; sin slug, nada', async () => {
    const con = await preguntar(esc.usuarios.superAdmin, '¿Qué servicios ofrecen?', 'clinica-sur');
    expect(con.texto).toContain('Peluquería');
    const sin = await preguntar(esc.usuarios.superAdmin, '¿Qué servicios ofrecen?');
    expect(sin.texto).toBe(NECESITA_CLINICA);
  });

  it.each([
    ['inexistente', 'cliente1', 'no-existe'],
    ['suspendida', 'cliente1', 'clinica-suspendida'],
    ['suspendida (SUPER_ADMIN)', 'superAdmin', 'clinica-suspendida'],
  ])('clínica %s: 404 CLINICA_NO_ENCONTRADA', async (_n, clave, slug) => {
    await expect(preguntar(esc.usuarios[clave], 'hola', slug)).rejects.toEqual(errorApp(404, 'CLINICA_NO_ENCONTRADA'));
  });

  it('el personal de una clínica suspendida recibe 404 (su sesión también se bloquea en el handshake)', async () => {
    await expect(preguntar(esc.usuarios.adminS, 'hola')).rejects.toEqual(errorApp(404, 'CLINICA_NO_ENCONTRADA'));
  });

  it('una clínica que se suspende a mitad de la conversación deja de responder', async () => {
    expect((await preguntar(esc.usuarios.cliente1, 'hola', 'clinica-norte')).intencion).toBe('saludo');
    await db.clinica.updateMany({ where: { id: A().id }, data: { estado: 'SUSPENDIDA' } });
    await expect(preguntar(esc.usuarios.cliente1, 'hola', 'clinica-norte')).rejects.toEqual(errorApp(404, 'CLINICA_NO_ENCONTRADA'));
  });
});

// ---------------------------------------------------------------------------
describe('atender: datos del dueño', () => {
  it('«mis mascotas»: sus mascotas y nunca las de otro dueño', async () => {
    const r1 = await preguntar(esc.usuarios.cliente1, 'mis mascotas');
    expect(r1.intencion).toBe('mis_mascotas');
    expect(r1.texto).toContain('Firulais — Perro');
    for (const ajeno of ['Michi', 'RaraAvis']) expect(r1.texto).not.toContain(ajeno);

    const r2 = await preguntar(esc.usuarios.cliente2, 'mis mascotas');
    expect(r2.texto).toContain('Michi — Gato');
    expect(r2.texto).not.toContain('Firulais');
  });

  it('un cliente sin mascotas lo ve explícito; con varias, las lista todas', async () => {
    const nuevo = crearUsuario(db, 'CLIENTE');
    expect((await preguntar(nuevo, 'mis mascotas')).texto).toContain('Todavía no tienes mascotas');

    crearMascota(db, esc.usuarios.cliente1.id, { nombre: 'Luna', especie: 'Gato' });
    const r = await preguntar(esc.usuarios.cliente1, 'mis mascotas');
    expect(lineas(r.texto)).toEqual(['• Firulais — Perro', '• Luna — Gato']);
  });

  it('el slug no cambia las mascotas del dueño', async () => {
    const r = await preguntar(esc.usuarios.cliente1, 'mis mascotas', 'clinica-sur');
    expect(r.texto).toContain('Firulais');
    expect(r.clinica.slug).toBe('clinica-sur');
  });

  it('«¿cuál es mi próxima cita?»: la suya (la más cercana en estado bloqueante), no la de otro dueño', async () => {
    cita({ fechaHora: enDias(5, 9), estado: 'PENDIENTE' });
    cita({ fechaHora: enDias(3, 10), estado: 'CONFIRMADA' });
    cita({ fechaHora: enDias(1, 10), estado: 'CANCELADA' });
    cita({ fechaHora: enDias(2, 10), estado: 'COMPLETADA' });
    cita({ fechaHora: enMin(-300), estado: 'CONFIRMADA' }); // pasada
    cita({ fechaHora: enDias(120), estado: 'CONFIRMADA' }); // fuera de los 90 días
    citaAjena({ fechaHora: enDias(1, 9) }); // de cliente2: más cercana, pero ajena

    const r = await preguntar(esc.usuarios.cliente1, '¿Cuál es mi próxima cita?');
    expect(r.intencion).toBe('proxima_cita');
    expect(r.texto).toContain('Tu próxima cita');
    expect(r.texto).toContain(formatearFecha(new Date(enDias(3, 10))));
    expect(r.texto).toContain('Consulta general');
    expect(r.texto).toContain('Firulais');
    expect(r.texto).toContain('Vet A1');
    expect(lineas(r.texto)).toHaveLength(1);
    for (const ajeno of ['Michi', 'Cirugía', 'Vet A2', formatearFecha(new Date(enDias(1, 9)))]) expect(r.texto).not.toContain(ajeno);
  });

  it('sin citas vigentes (solo canceladas, completadas, pasadas o lejanas) lo dice', async () => {
    cita({ fechaHora: enDias(1), estado: 'CANCELADA' });
    cita({ fechaHora: enDias(2), estado: 'COMPLETADA' });
    cita({ fechaHora: enMin(-600), estado: 'PENDIENTE' });
    cita({ fechaHora: enDias(100), estado: 'PENDIENTE' });
    const r = await preguntar(esc.usuarios.cliente1, 'mi próxima cita');
    expect(r.texto).toContain('No tienes citas próximas');
  });

  it('el cliente ve su cita aunque sea de otra clínica distinta de la del contexto', async () => {
    cita({ fechaHora: enDias(2) });
    const r = await preguntar(esc.usuarios.cliente1, 'mi próxima cita', 'clinica-sur');
    expect(r.texto).toContain('Consulta general');
  });

  it('el veterinario ve solo SUS citas de los próximos 7 días', async () => {
    cita({ fechaHora: enDias(1, 9) });
    cita({ fechaHora: enDias(8) }); // fuera de la semana
    citaAjena({ fechaHora: enDias(1, 10) }); // de vetA2
    const r = await preguntar(esc.usuarios.vetA1, '¿Cuál es mi próxima cita?');
    expect(r.intencion).toBe('proxima_cita');
    expect(r.texto).toContain('Próximas citas tuyas');
    expect(lineas(r.texto)).toHaveLength(1);
    expect(r.texto).toContain(formatearFecha(new Date(enDias(1, 9))));
    expect(r.texto).toContain('Firulais');
    for (const ajeno of ['Michi', 'Cirugía', formatearFecha(new Date(enDias(8)))]) expect(r.texto).not.toContain(ajeno);
  });

  it('el administrador ve las de su clínica (todos los vets), máximo 5, y nunca las de otra clínica', async () => {
    for (let i = 0; i < 4; i += 1) cita({ fechaHora: enDias(1, 8 + i) });
    for (let i = 0; i < 3; i += 1) citaAjena({ fechaHora: enDias(2, 8 + i) });
    cita({
      clinicaId: B().id,
      servicioId: esc.servicios.peluqueriaB.id,
      veterinarioId: esc.usuarios.vetB1.id,
      fechaHora: enDias(1, 7),
    });

    const r = await preguntar(esc.usuarios.adminA, 'mi agenda de hoy');
    expect(r.intencion).toBe('proxima_cita');
    expect(r.texto).toContain('Próximas citas de la clínica Clínica Norte');
    expect(lineas(r.texto)).toHaveLength(MAX_PROXIMAS_CITAS_PERSONAL);
    expect(r.texto).toContain('Vet A1');
    expect(r.texto).toContain('Vet A2'); // la 5.ª cita ya es de vetA2 (martes siguiente)
    for (const ajeno of ['Peluquería', 'Vet B1']) expect(r.texto).not.toContain(ajeno);

    const otra = await preguntar(esc.usuarios.adminB, 'mi agenda de hoy');
    expect(otra.texto).toContain('Peluquería');
    expect(otra.texto).not.toContain('Consulta general');
  });

  it('el personal sin citas lo dice con la ventana de 7 días', async () => {
    const r = await preguntar(esc.usuarios.vetA1, 'mis citas');
    expect(r.texto).toBe('No hay citas en los próximos 7 días.');
  });

  it('SUPER_ADMIN: «próxima cita» no está permitida para su rol y no consulta citas', async () => {
    cita({ fechaHora: enDias(1) });
    const espia = jest.spyOn(db.cita, 'findMany');
    const r = await preguntar(esc.usuarios.superAdmin, '¿Cuál es mi próxima cita?');
    expect(r.intencion).toBe('no_entendido');
    expect(espia).not.toHaveBeenCalled();
  });

  it('«mis mascotas» con un veterinario no está permitida: no consulta mascotas', async () => {
    const espia = jest.spyOn(db.mascota, 'findMany');
    const r = await preguntar(esc.usuarios.vetA1, 'mis mascotas');
    expect(r.intencion).toBe('no_entendido');
    expect(espia).not.toHaveBeenCalled();
  });

  it('usa `ahora` indicado (y el reloj actual si se omite)', async () => {
    cita({ fechaHora: enDias(2) });
    const pasado = await atender({ usuario: esc.usuarios.cliente1, texto: 'mi próxima cita', ahora: new Date(enDias(3)) });
    expect(pasado.texto).toContain('No tienes citas próximas');
    const actual = await atender({ usuario: esc.usuarios.cliente1, texto: 'mi próxima cita' });
    expect(actual.texto).toContain('Tu próxima cita');
  });

  it('las fechas salen en la zona horaria del chat (America/Lima, UTC-5)', async () => {
    cita({ fechaHora: enDias(2, 15) }); // 15:00 UTC = 10:00 en Lima
    const r = await preguntar(esc.usuarios.cliente1, 'mi próxima cita');
    expect(r.texto).toMatch(/10:00/);
    expect(r.texto).toContain(formatearFecha(new Date(enDias(2, 15))));
  });
});

// ---------------------------------------------------------------------------
describe('atender: respuesta', () => {
  it('devuelve la forma pública del motor (intencion, texto, sugerencias, acciones, clinica)', async () => {
    const r = await preguntar(esc.usuarios.cliente1, 'hola', 'clinica-norte');
    expect(Object.keys(r).sort()).toEqual(['acciones', 'clinica', 'intencion', 'sugerencias', 'texto']);
    expect(r.intencion).toBe('saludo');
    expect(r.texto).toContain('Clínica Norte');
    expect(r.sugerencias.length).toBeGreaterThan(0);
    expect(r.sugerencias.length).toBeLessThanOrEqual(4);
  });

  it('las acciones de reservar apuntan a la página de la clínica del contexto', async () => {
    const r = await preguntar(esc.usuarios.cliente1, '¿Cómo reservo una cita?', 'clinica-sur');
    expect(r.acciones).toContainEqual({ etiqueta: 'Reservar una cita', ruta: '/c/clinica-sur/reservar' });
  });

  it('un mensaje médico recibe el descargo y el teléfono de SU clínica si es urgencia', async () => {
    const r = await preguntar(esc.usuarios.cliente1, 'mi perro tiene una emergencia, convulsiona', 'clinica-sur');
    expect(r.intencion).toBe('consejo_medico');
    expect(r.texto).toContain('No puedo dar diagnósticos');
    expect(r.texto).toContain(TEL_B);
    expect(r.texto).not.toContain(TEL_A);
  });

  it('el texto del usuario nunca aparece en ninguna respuesta', async () => {
    const marca = 'zq9x7wmarker';
    const usuario = esc.usuarios.cliente1;
    cita({ fechaHora: enDias(2) });
    const textos = [
      marca,
      `${marca} servicios`,
      `${marca} mis mascotas`,
      `${marca} próxima cita`,
      `${marca} vomita`,
      `${marca} dirección`,
      `${marca} quién atiende`,
      `hola ${marca}`,
    ];
    for (const texto of textos) {
      const r = await atender({ usuario, texto, clinicaSlug: 'clinica-norte' });
      expect(JSON.stringify(r)).not.toContain(marca);
      reiniciarLimitador();
    }
  });
});

// ---------------------------------------------------------------------------
describe('cupo (límite de mensajes)', () => {
  it('el mensaje max+1 lanza 429 DEMASIADOS_MENSAJES con reintentarEnSeg', async () => {
    const usuario = esc.usuarios.cliente1;
    for (let i = 0; i < MAX; i += 1) expect((await preguntar(usuario, 'hola')).intencion).toBe('saludo');

    const error = await preguntar(usuario, 'hola').catch((e) => e);
    expect(error).toMatchObject({
      name: 'AppError',
      status: 429,
      code: 'DEMASIADOS_MENSAJES',
      message: 'Has enviado demasiados mensajes; espera un momento antes de seguir',
    });
    expect(Number.isInteger(error.details.reintentarEnSeg)).toBe(true);
    expect(error.details.reintentarEnSeg).toBeGreaterThanOrEqual(1);
    expect(error.details.reintentarEnSeg).toBeLessThanOrEqual(env.CHAT_VENTANA_MS / 1000);
    expect(Object.keys(error.details)).toEqual(['reintentarEnSeg']);
  });

  it('el rechazo no consulta la BD ni responde nada', async () => {
    const usuario = esc.usuarios.cliente1;
    for (let i = 0; i < MAX; i += 1) await preguntar(usuario, 'hola');
    const espia = jest.spyOn(db.clinica, 'findFirst');
    await expect(preguntar(usuario, 'hola', 'clinica-norte')).rejects.toEqual(errorApp(429, 'DEMASIADOS_MENSAJES'));
    expect(espia).not.toHaveBeenCalled();
  });

  it('el cupo es por usuario: agotar el de uno no afecta a otro', async () => {
    for (let i = 0; i < MAX; i += 1) await preguntar(esc.usuarios.cliente1, 'hola');
    await expect(preguntar(esc.usuarios.cliente1, 'hola')).rejects.toEqual(errorApp(429, 'DEMASIADOS_MENSAJES'));

    expect((await preguntar(esc.usuarios.cliente2, 'hola')).intencion).toBe('saludo');
    expect((await preguntar(esc.usuarios.adminA, 'hola')).intencion).toBe('saludo');
    for (let i = 1; i < MAX; i += 1) await preguntar(esc.usuarios.cliente2, 'hola');
    await expect(preguntar(esc.usuarios.cliente2, 'hola')).rejects.toEqual(errorApp(429, 'DEMASIADOS_MENSAJES'));
  });

  it('el cupo se comparte entre llamadas (atender + exigirCupo del otro canal)', async () => {
    const usuario = esc.usuarios.cliente1;
    for (let i = 0; i < MAX / 2; i += 1) await preguntar(usuario, 'hola');
    for (let i = 0; i < MAX / 2; i += 1) exigirCupo(usuario.id);
    expect(() => exigirCupo(usuario.id)).toThrow(expect.objectContaining({ status: 429, code: 'DEMASIADOS_MENSAJES' }));
    await expect(preguntar(usuario, 'hola')).rejects.toEqual(errorApp(429, 'DEMASIADOS_MENSAJES'));
  });

  it('exigirCupo no devuelve nada mientras hay cupo', () => {
    expect(exigirCupo(esc.usuarios.cliente1.id)).toBeUndefined();
  });

  it('bienvenida NO consume cupo', async () => {
    const usuario = esc.usuarios.cliente1;
    for (let i = 0; i < MAX + 5; i += 1) await bienvenida({ usuario, clinicaSlug: 'clinica-norte' });
    for (let i = 0; i < MAX; i += 1) await preguntar(usuario, 'hola');
    await expect(preguntar(usuario, 'hola')).rejects.toEqual(errorApp(429, 'DEMASIADOS_MENSAJES'));
  });

  it('atender consume el cupo PRIMERO: aunque el contexto falle (404), el intento cuenta', async () => {
    const usuario = esc.usuarios.cliente1;
    for (let i = 0; i < MAX; i += 1) {
      await expect(preguntar(usuario, 'hola', 'no-existe')).rejects.toEqual(errorApp(404, 'CLINICA_NO_ENCONTRADA'));
    }
    // El siguiente ya es 429 (no 404): el cupo se descontó antes de resolver la clínica.
    await expect(preguntar(usuario, 'hola', 'no-existe')).rejects.toEqual(errorApp(429, 'DEMASIADOS_MENSAJES'));
  });

  it('atender consume el cupo aunque una fuente falle', async () => {
    const usuario = esc.usuarios.cliente1;
    for (let i = 0; i < MAX; i += 1) {
      db.$failNext('mascota', 'findMany', new Error('BD caída'));
      await expect(preguntar(usuario, 'mis mascotas')).rejects.toThrow('BD caída');
    }
    await expect(preguntar(usuario, 'mis mascotas')).rejects.toEqual(errorApp(429, 'DEMASIADOS_MENSAJES'));
  });

  it('reintentarEnSeg se redondea hacia arriba y nunca baja de 1', () => {
    const espia = jest.spyOn(servicio.limitador, 'consumir');
    const segundos = (ms) => {
      espia.mockReturnValueOnce({ ok: false, reintentarEnMs: ms });
      try {
        exigirCupo('u');
      } catch (e) {
        return e.details.reintentarEnSeg;
      }
      return null;
    };
    expect(segundos(30000)).toBe(30);
    expect(segundos(29001)).toBe(30);
    expect(segundos(1500)).toBe(2);
    expect(segundos(1)).toBe(1);
    expect(segundos(0)).toBe(1);
  });

  it('reiniciarLimitador devuelve el cupo completo', async () => {
    const usuario = esc.usuarios.cliente1;
    for (let i = 0; i < MAX; i += 1) await preguntar(usuario, 'hola');
    await expect(preguntar(usuario, 'hola')).rejects.toBeDefined();
    reiniciarLimitador();
    expect((await preguntar(usuario, 'hola')).intencion).toBe('saludo');
  });
});

// ---------------------------------------------------------------------------
describe('errores de las fuentes', () => {
  const usuarioCon = (clave) => esc.usuarios[clave];

  it.each([
    ['servicio', 'findMany', 'cliente1', '¿Qué servicios ofrecen?', 'clinica-norte'],
    ['usuario', 'findMany', 'cliente1', '¿Quién atiende?', 'clinica-norte'],
    ['mascota', 'findMany', 'cliente1', 'mis mascotas', undefined],
    ['cita', 'findMany', 'cliente1', 'mi próxima cita', undefined],
    ['cita', 'findMany', 'vetA1', 'mi próxima cita', undefined],
    ['clinica', 'findFirst', 'cliente1', 'hola', 'clinica-norte'],
    ['clinica', 'findFirst', 'adminA', 'hola', undefined],
  ])('si falla %s.%s (%s: «%s») la promesa se rechaza con el error original', async (modelo, operacion, clave, texto, slug) => {
    const fallo = new Error(`fallo de ${modelo}.${operacion}`);
    db.$failNext(modelo, operacion, fallo);
    await expect(preguntar(usuarioCon(clave), texto, slug)).rejects.toBe(fallo);
  });

  it('el fallo es puntual: el siguiente mensaje funciona', async () => {
    db.$failNext('mascota', 'findMany', new Error('puntual'));
    await expect(preguntar(esc.usuarios.cliente1, 'mis mascotas')).rejects.toThrow('puntual');
    expect((await preguntar(esc.usuarios.cliente1, 'mis mascotas')).texto).toContain('Firulais');
  });

  it('bienvenida también propaga el error de la BD', async () => {
    const fallo = new Error('sin BD');
    db.$failNext('clinica', 'findFirst', fallo);
    await expect(bienvenida({ usuario: esc.usuarios.cliente1, clinicaSlug: 'clinica-norte' })).rejects.toBe(fallo);
  });
});

// ---------------------------------------------------------------------------
describe('bienvenida', () => {
  it('cliente con clínica: intención bienvenida, nombre de la clínica y sugerencias del rol', async () => {
    const r = await bienvenida({ usuario: esc.usuarios.cliente1, clinicaSlug: 'clinica-sur' });
    expect(r.intencion).toBe('bienvenida');
    expect(r.texto).toContain('Clínica Sur');
    expect(r.clinica).toEqual({ slug: 'clinica-sur', nombre: 'Clínica Sur' });
    expect(r.sugerencias).toContain('¿Qué servicios ofrecen?');
  });

  it('sin slug: sin clínica y con las sugerencias iniciales sin clínica', async () => {
    const r = await bienvenida({ usuario: esc.usuarios.cliente1 });
    expect(r.intencion).toBe('bienvenida');
    expect(r.clinica).toBeNull();
    expect(r.sugerencias).toContain('Mis mascotas');
  });

  it('personal: su clínica aunque envíe otro slug; SUPER_ADMIN: según el slug', async () => {
    const admin = await bienvenida({ usuario: esc.usuarios.adminA, clinicaSlug: 'clinica-sur' });
    expect(admin.clinica.slug).toBe('clinica-norte');
    expect(admin.sugerencias).toContain('¿Qué servicios tenemos?');

    const sa = await bienvenida({ usuario: esc.usuarios.superAdmin });
    expect(sa.clinica).toBeNull();
    expect((await bienvenida({ usuario: esc.usuarios.superAdmin, clinicaSlug: 'clinica-sur' })).clinica.slug).toBe('clinica-sur');
  });

  it('clínica suspendida o inexistente: 404 CLINICA_NO_ENCONTRADA', async () => {
    await expect(bienvenida({ usuario: esc.usuarios.cliente1, clinicaSlug: 'clinica-suspendida' })).rejects.toEqual(
      errorApp(404, 'CLINICA_NO_ENCONTRADA')
    );
    await expect(bienvenida({ usuario: esc.usuarios.cliente1, clinicaSlug: 'no-existe' })).rejects.toEqual(
      errorApp(404, 'CLINICA_NO_ENCONTRADA')
    );
    await expect(bienvenida({ usuario: esc.usuarios.adminS })).rejects.toEqual(errorApp(404, 'CLINICA_NO_ENCONTRADA'));
  });

  it('no consulta servicios, mascotas ni citas', async () => {
    const espias = [jest.spyOn(db.servicio, 'findMany'), jest.spyOn(db.mascota, 'findMany'), jest.spyOn(db.cita, 'findMany')];
    await bienvenida({ usuario: esc.usuarios.cliente1, clinicaSlug: 'clinica-norte' });
    for (const espia of espias) expect(espia).not.toHaveBeenCalled();
  });
});
