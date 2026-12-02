'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { paginar, metaPaginacion } = require('../../utils/paginacion');
const { ROLES } = require('../../constants/roles');
const { ESTADO_CLINICA } = require('../../constants/estados');
const {
  ESTADO_ADOPCION,
  ESTADOS_ADOPCION_ABIERTOS,
  ESTADO_SOLICITUD_ADOPCION,
  MAX_SOLICITUDES_ADOPCION_PENDIENTES_CLIENTE,
  DIAS_SOLICITUD_ADOPCION_VENCIDA,
} = require('../../constants/tienda');
const { limiteVencimiento } = require('../../utils/vencimiento');
const { bloquearMascota, bloquearClienteAdopciones } = require('../adopciones/adopcion.bloqueos');
const rules = require('./solicitudAdopcion.rules');

// Reglas del módulo:
//  - El CLIENTE solo ve y cancela SUS solicitudes; el personal (ADMIN_CLINICA, VETERINARIO) ve las de las mascotas de su
//    clínica, que sale del token. Una solicitud ajena responde 404 (no se revela que existe).
//  - Una mascota abierta recibe VARIAS solicitudes y decide el personal. Al APROBAR una, la mascota pasa a ADOPTADA bajo
//    el candado de la mascota (solo una gana; la otra recibe 409) y las demás PENDIENTE NO se rechazan solas: salen «En
//    conflicto» en la bandeja.
//  - El contacto del cliente (correo, teléfono) solo lo recibe el personal de la clínica de la mascota.

const INCLUDE_MASCOTA = {
  mascotaAdopcion: {
    include: { clinica: { select: { id: true, nombre: true, slug: true } } },
  },
};
const INCLUDE_PERSONAL = {
  ...INCLUDE_MASCOTA,
  cliente: { select: { id: true, nombre: true, email: true, telefono: true } },
};

const solicitudNoEncontrada = () => new AppError(404, 'SOLICITUD_ADOPCION_NO_ENCONTRADA', 'La solicitud de adopción no existe');
const mascotaNoEncontrada = () =>
  new AppError(404, 'MASCOTA_ADOPCION_NO_ENCONTRADA', 'La mascota no existe o ya no está en adopción');
const mascotaNoDisponible = () =>
  new AppError(409, 'MASCOTA_NO_DISPONIBLE', 'Esta mascota ya fue adoptada y no admite más solicitudes');
const conflictoEstado = () =>
  new AppError(409, 'CONFLICTO_ESTADO', 'La solicitud cambió de estado mientras la modificabas. Recárgala e inténtalo de nuevo');

/** Convierte la decisión { permitido, status, code, mensaje, detalles } de las reglas en un AppError. */
function exigir(decision) {
  if (!decision.permitido) throw new AppError(decision.status, decision.code, decision.mensaje, decision.detalles);
}

const esPersonal = (user) => user.rol !== ROLES.CLIENTE;
const incluirSegunRol = (user) => (esPersonal(user) ? INCLUDE_PERSONAL : INCLUDE_MASCOTA);

/** Fragmento `where` con las solicitudes visibles para el usuario. */
function alcanceSolicitudes(user) {
  switch (user.rol) {
    case ROLES.CLIENTE:
      return { clienteId: user.id };
    case ROLES.ADMIN_CLINICA:
    case ROLES.VETERINARIO:
      assertTenant(user.clinicaId);
      return { mascotaAdopcion: { clinicaId: user.clinicaId } };
    default:
      throw new AppError(403, 'ROL_NO_PERMITIDO', 'Tu rol no tiene permiso para esta acción');
  }
}

/** Portadas (foto de orden 0) de varias mascotas en una sola consulta: { mascotaId: [foto] }. */
async function portadasPorMascota(mascotaIds) {
  const mapa = new Map(mascotaIds.map((id) => [id, []]));
  if (mascotaIds.length === 0) return mapa;
  const filas = await prisma.fotoAdopcion.findMany({ where: { mascotaAdopcionId: { in: mascotaIds }, orden: 0 } });
  for (const fila of filas) mapa.get(fila.mascotaAdopcionId).push(fila);
  return mapa;
}

async function serializarVarias(user, solicitudes) {
  const portadas = await portadasPorMascota([...new Set(solicitudes.map((s) => s.mascotaAdopcionId))]);
  return solicitudes.map((s) => rules.serializarSolicitud(s, portadas.get(s.mascotaAdopcionId), { paraPersonal: esPersonal(user) }));
}

// ---------------------------------------------------------------------------
// Crear (CLIENTE)
// ---------------------------------------------------------------------------

/**
 * POST /api/adopciones/:id/solicitudes — crea una solicitud PENDIENTE. Bajo el candado de la mascota (y el del cliente):
 *  - la mascota debe existir, estar abierta (DISPONIBLE o EN_PROCESO) y ser de una clínica activa (404 si no existe o está
 *    suspendida; 409 MASCOTA_NO_DISPONIBLE si ya está ADOPTADA);
 *  - un cliente no puede tener dos PENDIENTE para la misma mascota (409 SOLICITUD_ADOPCION_DUPLICADA);
 *  - máximo MAX_SOLICITUDES_ADOPCION_PENDIENTES_CLIENTE pendientes por cliente (409 LIMITE_SOLICITUDES_PENDIENTES).
 */
async function crear(user, mascotaId, { mensaje, telefonoContacto }) {
  const id = await prisma.$transaction(
    async (tx) => {
      await bloquearMascota(tx, mascotaId);
      await bloquearClienteAdopciones(tx, user.id);

      const mascota = await tx.mascotaAdopcion.findFirst({
        where: { id: mascotaId, clinica: { estado: ESTADO_CLINICA.ACTIVA } },
        select: { id: true, estado: true },
      });
      if (!mascota) throw mascotaNoEncontrada();
      if (!ESTADOS_ADOPCION_ABIERTOS.includes(mascota.estado)) throw mascotaNoDisponible();

      const pendiente = ESTADO_SOLICITUD_ADOPCION.PENDIENTE;
      if ((await tx.solicitudAdopcion.count({ where: { mascotaAdopcionId: mascotaId, clienteId: user.id, estado: pendiente } })) > 0) {
        throw new AppError(409, 'SOLICITUD_ADOPCION_DUPLICADA', 'Ya tienes una solicitud pendiente para esta mascota');
      }
      if ((await tx.solicitudAdopcion.count({ where: { clienteId: user.id, estado: pendiente } })) >= MAX_SOLICITUDES_ADOPCION_PENDIENTES_CLIENTE) {
        throw new AppError(
          409,
          'LIMITE_SOLICITUDES_PENDIENTES',
          `Ya tienes ${MAX_SOLICITUDES_ADOPCION_PENDIENTES_CLIENTE} solicitudes de adopción pendientes. Espera la respuesta de las clínicas o cancela alguna`
        );
      }

      const solicitud = await tx.solicitudAdopcion.create({
        data: { mascotaAdopcionId: mascotaId, clienteId: user.id, mensaje, telefonoContacto: telefonoContacto || null },
      });
      return solicitud.id;
    },
    { maxWait: 5000, timeout: 10000 }
  );
  return obtener(user, id);
}

// ---------------------------------------------------------------------------
// Consulta
// ---------------------------------------------------------------------------

/** GET /api/solicitudes-adopcion — { solicitudes, meta }: las del cliente o las de la clínica, de la más reciente a la más antigua. */
async function listar(user, { estado, pagina, limite }) {
  const where = { ...alcanceSolicitudes(user), ...(estado ? { estado } : {}) };
  const [total, solicitudes] = await Promise.all([
    prisma.solicitudAdopcion.count({ where }),
    prisma.solicitudAdopcion.findMany({
      where,
      include: incluirSegunRol(user),
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...paginar({ pagina, limite }),
    }),
  ]);
  return { solicitudes: await serializarVarias(user, solicitudes), meta: metaPaginacion(total, { pagina, limite }) };
}

/** Una solicitud visible para el usuario, serializada según su rol (404 si no la ve). */
async function obtener(user, id) {
  const solicitud = await prisma.solicitudAdopcion.findFirst({
    where: { AND: [{ id }, alcanceSolicitudes(user)] },
    include: incluirSegunRol(user),
  });
  if (!solicitud) throw solicitudNoEncontrada();
  const [serializada] = await serializarVarias(user, [solicitud]);
  return serializada;
}

/**
 * GET /api/solicitudes-adopcion/resumen — contadores de la insignia: pendientes, pendientes aún no leídas y pendientes
 * «vencidas» (sin respuesta pasados DIAS_SOLICITUD_ADOPCION_VENCIDA días; mejora C2).
 */
async function resumen(tenantId, ahora = new Date()) {
  assertTenant(tenantId);
  const pendientes = { estado: ESTADO_SOLICITUD_ADOPCION.PENDIENTE, mascotaAdopcion: { clinicaId: tenantId } };
  const [total, noLeidas, vencidas] = await Promise.all([
    prisma.solicitudAdopcion.count({ where: pendientes }),
    prisma.solicitudAdopcion.count({ where: { ...pendientes, leidaEn: null } }),
    prisma.solicitudAdopcion.count({ where: { ...pendientes, createdAt: { lt: limiteVencimiento(DIAS_SOLICITUD_ADOPCION_VENCIDA, ahora) } } }),
  ]);
  return { pendientes: total, noLeidas, vencidas };
}

/**
 * PATCH /api/solicitudes-adopcion/:id/leida — el personal marca la solicitud como vista. Idempotente: repetirlo no cambia nada
 * ni pisa la primera lectura. Una solicitud de otra clínica responde 404.
 */
async function marcarLeida(user, id) {
  const solicitud = await prisma.solicitudAdopcion.findFirst({ where: { AND: [{ id }, alcanceSolicitudes(user)] }, select: { id: true } });
  if (!solicitud) throw solicitudNoEncontrada();
  await prisma.solicitudAdopcion.updateMany({ where: { id, leidaEn: null }, data: { leidaEn: new Date() } });
  return obtener(user, id);
}

// ---------------------------------------------------------------------------
// Cambio de estado
// ---------------------------------------------------------------------------

/**
 * PATCH /api/solicitudes-adopcion/:id/estado — aplica el mapa TRANSICIONES de solicitudAdopcion.rules.js.
 *  - APROBADA: en una transacción con el candado de la mascota, la mascota pasa a ADOPTADA solo si sigue abierta (si otra
 *    solicitud ya ganó: 409 MASCOTA_NO_DISPONIBLE y no cambia nada) y la solicitud solo si sigue PENDIENTE (409
 *    CONFLICTO_ESTADO). Las demás solicitudes de esa mascota no se tocan: quedan «En conflicto».
 *  - RECHAZADA (con motivo) y CANCELADA (cliente): `updateMany` condicionado a que siga PENDIENTE.
 */
async function cambiarEstado(user, id, { estado, motivoRechazo }) {
  const solicitud = await prisma.solicitudAdopcion.findFirst({
    where: { AND: [{ id }, alcanceSolicitudes(user)] },
    include: { mascotaAdopcion: { select: { id: true, clinicaId: true, estado: true, nombre: true, especie: true, raza: true, edadMeses: true } } },
  });
  if (!solicitud) throw solicitudNoEncontrada();
  exigir(rules.puedeTransicionar({ solicitud, nuevoEstado: estado, user, motivoRechazo }));

  const ahora = new Date();
  const data = { estado };
  if (estado === ESTADO_SOLICITUD_ADOPCION.RECHAZADA) data.motivoRechazo = motivoRechazo;
  // Responder (aprobar o rechazar): se registra cuándo y se da por leída. Cancelar es del cliente, no es una respuesta.
  if (estado !== ESTADO_SOLICITUD_ADOPCION.CANCELADA) {
    data.respondidaEn = ahora;
    data.leidaEn = solicitud.leidaEn ?? ahora;
  }

  await prisma.$transaction(
    async (tx) => {
      if (estado === ESTADO_SOLICITUD_ADOPCION.APROBADA) {
        await bloquearMascota(tx, solicitud.mascotaAdopcionId);
        const { count: adoptadas } = await tx.mascotaAdopcion.updateMany({
          where: { id: solicitud.mascotaAdopcionId, clinicaId: solicitud.mascotaAdopcion.clinicaId, estado: { in: ESTADOS_ADOPCION_ABIERTOS } },
          data: { estado: ESTADO_ADOPCION.ADOPTADA, adoptadaEn: ahora },
        });
        if (adoptadas === 0) throw mascotaNoDisponible();
      }
      const { count } = await tx.solicitudAdopcion.updateMany({
        where: { id, estado: ESTADO_SOLICITUD_ADOPCION.PENDIENTE },
        data,
      });
      if (count === 0) throw conflictoEstado();
      // Mejora C3: la adopción aprobada se vuelve una Mascota del adoptante (ya puede reservar citas). Dentro de la misma
      // transacción, así que si algo falla no queda adoptada sin su mascota. Si ya tiene una con ese nombre y especie, no se duplica.
      if (estado === ESTADO_SOLICITUD_ADOPCION.APROBADA) await crearMascotaDelAdoptante(tx, solicitud, ahora);
    },
    { maxWait: 5000, timeout: 10000 }
  );

  return obtener(user, id);
}

/** Crea la Mascota del cliente a partir de la ficha de adopción, salvo que ya tenga una con el mismo nombre y especie. */
async function crearMascotaDelAdoptante(tx, solicitud, ahora) {
  const datos = rules.datosMascotaAdoptada(solicitud.mascotaAdopcion, ahora);
  const existente = await tx.mascota.findFirst({
    where: { usuarioId: solicitud.clienteId, nombre: datos.nombre, especie: datos.especie },
    select: { id: true },
  });
  if (!existente) await tx.mascota.create({ data: { usuarioId: solicitud.clienteId, ...datos } });
}

module.exports = { crear, listar, obtener, resumen, marcarLeida, cambiarEstado };
