'use strict';

const prisma = require('../../config/prisma');
const env = require('../../config/env');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { ROLES } = require('../../constants/roles');
const { ESTADO_CITA, ESTADO_CLINICA, ESTADOS_BLOQUEANTES, ESTADOS_VIGENTES } = require('../../constants/estados');
const rules = require('./cita.rules');
const disponibilidad = require('../disponibilidad/disponibilidad.service');

const { serializeCita } = rules;

// Campos relacionados que devuelve toda respuesta de cita (contrato del plan, sección 7).
// Se añade `clinica` (id, nombre, slug) para que el cliente sepa en qué clínica es cada cita.
const CITA_INCLUDE = {
  servicio: { select: { id: true, nombre: true, nombreIcono: true, duracionMin: true } },
  veterinario: { select: { id: true, nombre: true } },
  mascota: { select: { id: true, nombre: true, especie: true } },
  clinica: { select: { id: true, nombre: true, slug: true } },
};

// Bandeja del personal: además de lo anterior, el dueño de la mascota. Solo se lee su nombre y su
// email, y el email sale SIEMPRE enmascarado (nunca teléfono ni correo completo).
const SOLICITUD_INCLUDE = {
  ...CITA_INCLUDE,
  mascota: {
    select: { id: true, nombre: true, especie: true, usuario: { select: { nombre: true, email: true } } },
  },
};

// Candado por veterinario: serializa crear y aceptar citas que pasan a ocupar su horario.
// `SELECT 1 FROM ...` evita el error de Prisma al deserializar el tipo `void` de la función.
const bloquearVeterinario = (tx, veterinarioId) =>
  tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${veterinarioId}, 0))`;

const citaNoEncontrada = () => new AppError(404, 'CITA_NO_ENCONTRADA', 'La cita no existe');

const conflictoEstado = () =>
  new AppError(409, 'CONFLICTO_ESTADO', 'La cita cambió de estado mientras la modificabas. Recárgala e inténtalo de nuevo');

/** Convierte el resultado { permitido, status, code, mensaje } de las reglas en un AppError. */
function exigir(decision) {
  if (!decision.permitido) throw new AppError(decision.status, decision.code, decision.mensaje);
}

// ---------------------------------------------------------------------------
// Alcance por rol (qué citas puede ver/tocar cada usuario)
// ---------------------------------------------------------------------------

/**
 * Fragmento `where` de Prisma con las citas visibles para el usuario.
 *  - SUPER_ADMIN: todas (lectura global).
 *  - ADMIN_CLINICA: las de su clínica.
 *  - VETERINARIO: las asignadas a él. Con { escritura: true } alcanza toda la clínica, para que
 *    una cita de un compañero responda 403 NO_ES_VETERINARIO_ASIGNADO en vez de 404.
 *  - CLIENTE: las de sus mascotas.
 */
function alcanceCitas(user, { escritura = false } = {}) {
  switch (user.rol) {
    case ROLES.SUPER_ADMIN:
      if (escritura) throw new AppError(403, 'ROL_NO_PERMITIDO', 'Tu rol no puede modificar citas');
      return {};
    case ROLES.ADMIN_CLINICA:
      assertTenant(user.clinicaId);
      return { clinicaId: user.clinicaId };
    case ROLES.VETERINARIO:
      assertTenant(user.clinicaId);
      return escritura
        ? { clinicaId: user.clinicaId }
        : { clinicaId: user.clinicaId, veterinarioId: user.id };
    case ROLES.CLIENTE:
      return { mascota: { usuarioId: user.id } };
    default:
      throw new AppError(403, 'ROL_NO_PERMITIDO', 'Tu rol no tiene permiso para esta acción');
  }
}

// ---------------------------------------------------------------------------
// Crear cita
// ---------------------------------------------------------------------------

/**
 * Campos que Zod deja opcionales pero que dependen del rol: el CLIENTE debe indicar la clínica y,
 * junto con el ADMIN_CLINICA, el veterinario. El VETERINARIO usa el suyo.
 */
function exigirCamposPorRol(user, body) {
  const detalles = [];
  if (user.rol === ROLES.CLIENTE && !body.clinicaId) {
    detalles.push({ campo: 'clinicaId', mensaje: 'Este campo es obligatorio para clientes' });
  }
  if (user.rol !== ROLES.VETERINARIO && !body.veterinarioId) {
    detalles.push({ campo: 'veterinarioId', mensaje: 'Este campo es obligatorio' });
  }
  if (detalles.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', detalles);
  }
}

/** Paso 2 del plan: resolver el tenant según el rol de quien crea la cita. */
function resolverClinicaId(user, body) {
  if (user.rol === ROLES.CLIENTE) return body.clinicaId;
  // ADMIN_CLINICA y VETERINARIO (la ruta ya filtra los demás roles): siempre su propia clínica.
  assertTenant(user.clinicaId);
  if (body.clinicaId && body.clinicaId !== user.clinicaId) {
    throw new AppError(403, 'TENANT_MISMATCH', 'No puedes crear citas en otra clínica');
  }
  return user.clinicaId;
}

/**
 * Veterinario de la cita: el que indica el CLIENTE/ADMIN; el VETERINARIO solo puede agendar para sí
 * mismo (si envía otro id: 403 NO_ES_VETERINARIO_ASIGNADO).
 */
function resolverVeterinarioId(user, body) {
  if (user.rol !== ROLES.VETERINARIO) return body.veterinarioId;
  if (body.veterinarioId && body.veterinarioId !== user.id) {
    throw new AppError(403, 'NO_ES_VETERINARIO_ASIGNADO', 'Solo puedes crear citas asignadas a ti');
  }
  return user.id;
}

/**
 * Crea una cita aplicando las validaciones en el orden definido en el plan (sección 2):
 *  1. Zod (estructura)            -> ya hecho por el middleware validate (400)
 *     + campos obligatorios según el rol (400) y veterinario ajeno (403)
 *  2. Tenant según rol / clínica  -> 403 TENANT_MISMATCH, 404, 422 CLINICA_NO_DISPONIBLE
 *  3. Servicio de esa clínica     -> 404 SERVICIO_NO_ENCONTRADO, 422 SERVICIO_INACTIVO
 *  4. Veterinario válido          -> 422 VETERINARIO_INVALIDO
 *  5. Mascota                     -> 404 MASCOTA_NO_ENCONTRADA
 *  6. Fecha                       -> 422 FECHA_INVALIDA
 *     + solo el CLIENTE: dentro del horario del veterinario -> 422 FUERA_DE_HORARIO
 *  7. Transacción: choque con una cita que ya ocupa horario (CONFIRMADA / EN_CURSO) -> 409
 *     HORARIO_NO_DISPONIBLE; misma mascota con otra cita vigente solapada -> 409 SOLICITUD_DUPLICADA
 *
 * El CLIENTE envía una SOLICITUD (PENDIENTE, origen CLIENTE) que NO ocupa horario: no choca con otras
 * solicitudes. El personal (ADMIN_CLINICA / VETERINARIO) programa una cita CONFIRMADA (origen CLINICA)
 * que sí ocupa horario, así que se serializa con el candado del veterinario.
 */
async function crear(user, body) {
  exigirCamposPorRol(user, body);
  const veterinarioId = resolverVeterinarioId(user, body);
  const inicial = rules.estadoInicialPorRol(user.rol);
  if (!inicial) throw new AppError(403, 'ROL_NO_PERMITIDO', 'Tu rol no puede crear citas');

  // 2. Tenant
  const clinicaId = resolverClinicaId(user, body);
  // Clinica es el tenant raíz (no un recurso de tenant), por eso se busca por su propio id.
  const clinica = await prisma.clinica.findUnique({
    where: { id: clinicaId },
    select: { id: true, estado: true },
  });
  if (!clinica) throw new AppError(404, 'CLINICA_NO_ENCONTRADA', 'La clínica no existe');
  if (clinica.estado !== ESTADO_CLINICA.ACTIVA) {
    throw new AppError(422, 'CLINICA_NO_DISPONIBLE', 'La clínica no está disponible para reservar citas');
  }

  // 3. Servicio de ESA clínica (un id de otra clínica responde 404) y activo
  const servicio = await prisma.servicio.findFirst({
    where: { id: body.servicioId, clinicaId },
    select: { id: true, activo: true, duracionMin: true },
  });
  if (!servicio) throw new AppError(404, 'SERVICIO_NO_ENCONTRADO', 'El servicio no existe en esta clínica');
  if (!servicio.activo) {
    throw new AppError(422, 'SERVICIO_INACTIVO', 'El servicio no está disponible para reservas');
  }

  // 4. Veterinario: de esta clínica, con rol VETERINARIO y activo
  const veterinario = await prisma.usuario.findFirst({
    where: { id: veterinarioId, clinicaId, rol: ROLES.VETERINARIO, activo: true },
    select: { id: true },
  });
  if (!veterinario) {
    throw new AppError(422, 'VETERINARIO_INVALIDO', 'El veterinario no existe, no está activo o no pertenece a esta clínica');
  }

  // 5. Mascota: el CLIENTE solo reserva con las suyas; el personal programa citas para pacientes,
  //    es decir, para mascotas cuyo dueño sea un CLIENTE. La respuesta no revela nada del dueño.
  const filtroMascota =
    user.rol === ROLES.CLIENTE
      ? { id: body.mascotaId, usuarioId: user.id }
      : { id: body.mascotaId, usuario: { rol: ROLES.CLIENTE } };
  const mascota = await prisma.mascota.findFirst({ where: filtroMascota, select: { id: true } });
  if (!mascota) throw new AppError(404, 'MASCOTA_NO_ENCONTRADA', 'La mascota no existe');

  // 6. Fecha: > ahora + 15 min y <= ahora + 90 días
  const fechaHora = new Date(body.fechaHora);
  const evaluacion = rules.evaluarFechaReserva(fechaHora, new Date());
  if (!evaluacion.ok) throw new AppError(422, 'FECHA_INVALIDA', evaluacion.mensaje);

  // La duración se "congela" en fechaFin: cambiar luego el servicio no altera esta cita.
  const fechaFin = rules.calcularFin(fechaHora, servicio.duracionMin);
  const linkReunion = rules.linkParaModalidad(body.modalidad, env.TELEMED_BASE_URL);

  // 6b. Horario del veterinario: la SOLICITUD del cliente debe caer dentro de su horario (si lo definió).
  //     El personal puede programar fuera de horario (la interfaz le muestra antes un aviso que confirma).
  if (user.rol === ROLES.CLIENTE && !(await disponibilidad.estaDentroDeHorario(clinicaId, veterinario.id, fechaHora, fechaFin))) {
    throw new AppError(422, 'FUERA_DE_HORARIO', 'El veterinario no atiende en ese día y horario. Elige una hora dentro de su horario');
  }

  // 7. Transacción con control de solape.
  //
  // Una cita que OCUPA horario (la del personal, CONFIRMADA) se serializa por veterinario con
  // pg_advisory_xact_lock(hash(veterinarioId)): sin candado, dos peticiones simultáneas podrían leer
  // "no hay choque" a la vez e insertar ambas (doble reserva). La segunda transacción espera a que la
  // primera haga commit y entonces su chequeo de solape ya ve la cita recién creada. El candado se
  // libera solo al terminar la transacción. Una solicitud PENDIENTE no ocupa horario: no lo toma.
  const ocupaHorario = rules.bloqueaHorario(inicial.estado);
  const cita = await prisma.$transaction(
    async (tx) => {
      if (ocupaHorario) await bloquearVeterinario(tx, veterinario.id);

      // Choque con intervalos semiabiertos [inicio, fin): existente.fechaHora < nueva.fechaFin
      // Y existente.fechaFin > nueva.fechaHora (misma condición que rules.haySolape).
      // Solo bloquean CONFIRMADA y EN_CURSO: un hueco ocupado da 409 también a una solicitud.
      const choque = await tx.cita.findFirst({
        where: {
          clinicaId,
          veterinarioId: veterinario.id,
          estado: { in: [...ESTADOS_BLOQUEANTES] },
          fechaHora: { lt: fechaFin },
          fechaFin: { gt: fechaHora },
        },
        select: { id: true },
      });
      if (choque) {
        throw new AppError(409, 'HORARIO_NO_DISPONIBLE', 'El veterinario ya tiene una cita en ese horario');
      }

      // La misma mascota no puede tener dos citas vigentes (solicitud, confirmada o en curso) a la vez.
      const duplicada = await tx.cita.findFirst({
        where: {
          clinicaId,
          mascotaId: mascota.id,
          estado: { in: [...ESTADOS_VIGENTES] },
          fechaHora: { lt: fechaFin },
          fechaFin: { gt: fechaHora },
        },
        select: { id: true },
      });
      if (duplicada) {
        throw new AppError(409, 'SOLICITUD_DUPLICADA', 'Esta mascota ya tiene una cita o solicitud en ese horario');
      }

      return tx.cita.create({
        data: {
          clinicaId,
          servicioId: servicio.id,
          veterinarioId: veterinario.id,
          mascotaId: mascota.id,
          fechaHora,
          fechaFin,
          modalidad: body.modalidad,
          estado: inicial.estado,
          origen: inicial.origen,
          linkReunion,
          motivo: body.motivo || null,
        },
        include: CITA_INCLUDE,
      });
    },
    { maxWait: 5000, timeout: 10000 }
  );

  return serializeCita(cita, user);
}

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

/** GET /api/citas — por defecto la semana actual (UTC); alcance según el rol. */
async function listar(user, query) {
  const rango = rules.resolverRango({ desde: query.desde, hasta: query.hasta }, new Date());
  if (rango.error) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
      { campo: 'desde', mensaje: rango.error },
    ]);
  }
  const { desde, hasta } = rango;

  // Se compone con AND para que ningún filtro del cliente pueda pisar el alcance del rol
  // (p. ej. un veterinario pasando ?veterinarioId=<otro>).
  /** @type {import('@prisma/client').Prisma.CitaWhereInput[]} */
  const filtros = [
    alcanceCitas(user),
    // Citas que se SOLAPAN con [desde, hasta): así el calendario también muestra las que
    // empiezan antes del rango pero lo cruzan.
    { fechaHora: { lt: hasta }, fechaFin: { gt: desde } },
  ];
  if (query.estado) filtros.push({ estado: query.estado });
  if (query.veterinarioId) filtros.push({ veterinarioId: query.veterinarioId });
  // clinicaId solo aporta para SUPER_ADMIN y CLIENTE; al personal ya lo acota su clínica.
  if (query.clinicaId && (user.rol === ROLES.SUPER_ADMIN || user.rol === ROLES.CLIENTE)) {
    filtros.push({ clinicaId: query.clinicaId });
  }

  const citas = await prisma.cita.findMany({
    where: { AND: filtros },
    include: CITA_INCLUDE,
    orderBy: { fechaHora: 'asc' },
  });

  return {
    citas: citas.map((c) => serializeCita(c, user)),
    meta: { desde: desde.toISOString(), hasta: hasta.toISOString(), total: citas.length },
  };
}

/** GET /api/citas/:id — 404 si no existe o está fuera del alcance del usuario. */
async function obtener(user, id) {
  const cita = await prisma.cita.findFirst({
    where: { AND: [{ id }, alcanceCitas(user)] },
    include: CITA_INCLUDE,
  });
  if (!cita) throw citaNoEncontrada();
  return serializeCita(cita, user);
}

// ---------------------------------------------------------------------------
// Cambios de estado
// ---------------------------------------------------------------------------

/**
 * Aceptar una solicitud (PENDIENTE -> CONFIRMADA): la cita pasa a OCUPAR el horario, así que se
 * revalida todo bajo el candado del veterinario (dos aceptaciones solapadas no pueden coexistir):
 * veterinario activo (422), otra cita suya que ya ocupe el horario (409 HORARIO_NO_DISPONIBLE) y
 * actualización condicionada al estado leído (409 CONFLICTO_ESTADO si cambió entre medias).
 */
function aceptarConRevalidacion(cita, data) {
  return prisma.$transaction(
    async (tx) => {
      await bloquearVeterinario(tx, cita.veterinarioId);

      const veterinario = await tx.usuario.findFirst({
        where: { id: cita.veterinarioId, clinicaId: cita.clinicaId, rol: ROLES.VETERINARIO, activo: true },
        select: { id: true },
      });
      if (!veterinario) {
        throw new AppError(422, 'VETERINARIO_INVALIDO', 'El veterinario no existe, no está activo o no pertenece a esta clínica');
      }

      const choque = await tx.cita.findFirst({
        where: {
          id: { not: cita.id },
          clinicaId: cita.clinicaId,
          veterinarioId: cita.veterinarioId,
          estado: { in: [...ESTADOS_BLOQUEANTES] },
          fechaHora: { lt: cita.fechaFin },
          fechaFin: { gt: cita.fechaHora },
        },
        select: { id: true },
      });
      if (choque) {
        throw new AppError(409, 'HORARIO_NO_DISPONIBLE', 'El veterinario ya tiene una cita confirmada en ese horario');
      }

      const { count } = await tx.cita.updateMany({
        where: { id: cita.id, clinicaId: cita.clinicaId, estado: cita.estado },
        data,
      });
      if (count === 0) throw conflictoEstado();
    },
    { maxWait: 5000, timeout: 10000 }
  );
}

/** PATCH /api/citas/:id/estado — aplica el mapa TRANSICIONES de cita.rules.js. */
async function cambiarEstado(user, id, { estado, motivoCancelacion, motivoRechazo }) {
  // Alcance de escritura: el CLIENTE solo toca citas de sus mascotas; el personal, las de su clínica.
  const cita = await prisma.cita.findFirst({
    where: { AND: [{ id }, alcanceCitas(user, { escritura: true })] },
  });
  if (!cita) throw citaNoEncontrada();

  const ahora = new Date();
  exigir(rules.puedeTransicionar({ cita, nuevoEstado: estado, user, ahora }));

  const data = { estado };
  if (estado === ESTADO_CITA.CANCELADA) data.motivoCancelacion = motivoCancelacion || null;
  // Una cita presencial pasa a EN_CURSO cuando el vet la inicia: se registra el momento.
  if (estado === ESTADO_CITA.EN_CURSO) data.iniciadaEn = ahora;
  // Responder una solicitud (aceptar o rechazar): se registra cuándo y se da por leída.
  if (cita.estado === ESTADO_CITA.PENDIENTE && estado !== ESTADO_CITA.CANCELADA) {
    data.respondidaEn = ahora;
    data.leidaEn = cita.leidaEn ?? ahora;
  }
  if (estado === ESTADO_CITA.RECHAZADA) data.motivoRechazo = motivoRechazo;

  if (rules.entraEnBloqueo(cita.estado, estado)) {
    await aceptarConRevalidacion(cita, data);
  } else {
    // El where incluye el estado leído: si otra petición cambió la cita mientras tanto, no se pisa.
    const { count } = await prisma.cita.updateMany({
      where: { id, clinicaId: cita.clinicaId, estado: cita.estado },
      data,
    });
    if (count === 0) throw conflictoEstado();
  }

  const actualizada = await prisma.cita.findFirst({
    where: { id, clinicaId: cita.clinicaId },
    include: CITA_INCLUDE,
  });
  return serializeCita(actualizada, user);
}

/**
 * POST /api/citas/:id/iniciar-virtual — única vía para pasar una cita VIRTUAL a EN_CURSO.
 * `tenantId` = clínica del veterinario (viene de tenantScope).
 * Orden del plan: 404 -> 403 NO_ES_VETERINARIO_ASIGNADO -> 422 NO_ES_VIRTUAL ->
 * 422 TRANSICION_INVALIDA -> 422 FUERA_DE_VENTANA (lo decide rules.puedeIniciarVirtual).
 */
async function iniciarVirtual(tenantId, user, id) {
  assertTenant(tenantId);
  const cita = await prisma.cita.findFirst({ where: { id, clinicaId: tenantId } });
  if (!cita) throw citaNoEncontrada();

  const ahora = new Date();
  exigir(rules.puedeIniciarVirtual({ cita, user, ahora }));

  const { count } = await prisma.cita.updateMany({
    where: { id, clinicaId: tenantId, estado: ESTADO_CITA.CONFIRMADA },
    data: {
      estado: ESTADO_CITA.EN_CURSO,
      iniciadaEn: ahora,
      // Normalmente ya existe (se generó al crear); se regenera solo si faltara.
      linkReunion: cita.linkReunion || rules.generarLinkReunion(env.TELEMED_BASE_URL),
    },
  });
  if (count === 0) throw conflictoEstado();

  const actualizada = await prisma.cita.findFirst({
    where: { id, clinicaId: tenantId },
    include: CITA_INCLUDE,
  });
  return serializeCita(actualizada, user);
}

// ---------------------------------------------------------------------------
// Bandeja de solicitudes (ADMIN_CLINICA y VETERINARIO)
// ---------------------------------------------------------------------------

/**
 * Solicitudes que ve el usuario: el VETERINARIO las suyas; el ADMIN_CLINICA las de su clínica. El filtro
 * `veterinarioId` se compone con AND para que nunca amplíe el alcance del rol.
 */
function filtroSolicitudes(tenantId, user, veterinarioId) {
  const filtros = [{ clinicaId: tenantId, estado: ESTADO_CITA.PENDIENTE }];
  if (user.rol === ROLES.VETERINARIO) filtros.push({ veterinarioId: user.id });
  if (veterinarioId) filtros.push({ veterinarioId }); // AND: un veterinario que pide a otro no ve ninguna
  return filtros;
}

/** Dueño de la mascota como lo ve el personal: nombre y email enmascarado, nada más. */
function datosDelCliente(mascota) {
  const dueno = mascota.usuario; // la FK mascota -> usuario es obligatoria
  return { nombre: dueno.nombre, emailEnmascarado: rules.enmascararEmail(dueno.email) };
}

/**
 * GET /api/citas/solicitudes — citas PENDIENTE por fecha ascendente, con `leida`, `enConflicto` y
 * `vencida`, y el cliente (nombre + email enmascarado). Las vencidas se omiten salvo `incluirVencidas`.
 * Máximo LIMITE_SOLICITUDES: el recorte se hace aquí (en memoria) tras calcular los conflictos.
 */
async function listarSolicitudes(tenantId, user, { veterinarioId, incluirVencidas = false }) {
  assertTenant(tenantId);
  const ahora = new Date();
  const filtros = filtroSolicitudes(tenantId, user, veterinarioId);
  if (!incluirVencidas) filtros.push({ fechaHora: { gt: ahora } });

  const solicitudes = await prisma.cita.findMany({
    where: { AND: filtros },
    include: SOLICITUD_INCLUDE,
    orderBy: { fechaHora: 'asc' },
  });

  // Conflictos: contra las citas que ya ocupan el horario del mismo veterinario y entre solicitudes.
  let ocupadas = [];
  if (solicitudes.length > 0) {
    ocupadas = await prisma.cita.findMany({
      where: {
        clinicaId: tenantId,
        veterinarioId: { in: [...new Set(solicitudes.map((s) => s.veterinarioId))] },
        estado: { in: [...ESTADOS_BLOQUEANTES] },
        fechaHora: { lt: new Date(Math.max(...solicitudes.map((s) => s.fechaFin.getTime()))) },
        fechaFin: { gt: new Date(Math.min(...solicitudes.map((s) => s.fechaHora.getTime()))) },
      },
      select: { id: true, veterinarioId: true, fechaHora: true, fechaFin: true },
    });
  }
  const enConflicto = rules.marcarConflictos(solicitudes, ocupadas);

  const visibles = solicitudes.slice(0, rules.LIMITE_SOLICITUDES).map(({ mascota, ...cita }) => {
    const { usuario, ...mascotaPublica } = mascota;
    return {
      ...serializeCita({ ...cita, mascota: mascotaPublica }, user),
      leida: cita.leidaEn !== null,
      enConflicto: enConflicto.has(cita.id),
      vencida: rules.estaVencida(cita, ahora),
      cliente: datosDelCliente(mascota),
    };
  });

  return {
    solicitudes: visibles,
    meta: { total: solicitudes.length, limite: rules.LIMITE_SOLICITUDES },
  };
}

/** GET /api/citas/solicitudes/resumen — contadores de la insignia (solo solicitudes no vencidas). */
async function resumenSolicitudes(tenantId, user) {
  assertTenant(tenantId);
  const vigentes = [...filtroSolicitudes(tenantId, user), { fechaHora: { gt: new Date() } }];
  const [pendientes, noLeidas] = await Promise.all([
    prisma.cita.count({ where: { AND: vigentes } }),
    prisma.cita.count({ where: { AND: [...vigentes, { leidaEn: null }] } }),
  ]);
  return { pendientes, noLeidas };
}

/**
 * PATCH /api/citas/:id/leida — el veterinario asignado marca la solicitud como leída. Idempotente:
 * repetirlo (o hacerlo sobre una cita que ya no es PENDIENTE) no cambia nada y responde 200.
 * Otro veterinario de la clínica recibe 403 NO_ES_VETERINARIO_ASIGNADO; una cita de otra clínica, 404.
 */
async function marcarLeida(user, id) {
  const cita = await prisma.cita.findFirst({
    where: { AND: [{ id }, alcanceCitas(user, { escritura: true })] },
  });
  if (!cita) throw citaNoEncontrada();
  if (cita.veterinarioId !== user.id) {
    throw new AppError(403, 'NO_ES_VETERINARIO_ASIGNADO', 'No eres el veterinario asignado a esta cita');
  }

  // Condicionado a "PENDIENTE y sin leer": nunca pisa una lectura previa ni toca una cita ya respondida.
  await prisma.cita.updateMany({
    where: { id, clinicaId: cita.clinicaId, estado: ESTADO_CITA.PENDIENTE, leidaEn: null },
    data: { leidaEn: new Date() },
  });

  const actualizada = await prisma.cita.findFirst({
    where: { id, clinicaId: cita.clinicaId },
    include: CITA_INCLUDE,
  });
  return serializeCita(actualizada, user);
}

module.exports = {
  crear,
  listar,
  obtener,
  cambiarEstado,
  iniciarVirtual,
  listarSolicitudes,
  resumenSolicitudes,
  marcarLeida,
  serializeCita,
  alcanceCitas,
  exigir,
};
