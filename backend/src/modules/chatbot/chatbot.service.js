'use strict';

/**
 * Servicio del chatbot: une el motor (puro) con los datos reales, aplicando el aislamiento de
 * tenant y de dueño y el límite de mensajes. Lo usan por igual el REST y el socket.
 *
 * Reglas de aislamiento:
 *   - El PERSONAL (ADMIN_CLINICA / VETERINARIO) siempre conversa en SU clínica (la del usuario
 *     cargado desde la BD): un `clinicaSlug` enviado se IGNORA.
 *   - CLIENTE y SUPER_ADMIN pueden indicar la clínica con `clinicaSlug` (solo ACTIVAS: una
 *     suspendida o inexistente es 404, igual que en el catálogo público). Sin slug no hay clínica.
 *   - Los datos personales salen de los servicios existentes, que ya filtran por dueño/alcance:
 *     `mascotaService.listar(usuarioId)` y `citaService.listar(usuario)` (alcanceCitas).
 *   - Las fuentes solo devuelven los campos que el motor necesita (nunca ids ajenos, enlaces de
 *     reunión ni datos de contacto de personas).
 */

const env = require('../../config/env');
const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { addDays } = require('../../utils/time');
const { ROLES } = require('../../constants/roles');
const { ESTADO_CLINICA, ESTADOS_VIGENTES } = require('../../constants/estados');
const servicioService = require('../servicios/servicio.service');
const clinicaService = require('../clinicas/clinica.service');
const mascotaService = require('../mascotas/mascota.service');
const citaService = require('../citas/cita.service');
const motor = require('./motor');
const { crearLimitador } = require('./limitador');
const {
  DIAS_PROXIMAS_CITAS_CLIENTE,
  DIAS_PROXIMAS_CITAS_PERSONAL,
  MAX_PROXIMAS_CITAS_PERSONAL,
} = require('./intenciones');

// Datos de la clínica que el motor puede mostrar.
const SELECT_CHAT = { id: true, slug: true, nombre: true, direccion: true, telefono: true };

const PERSONAL = [ROLES.ADMIN_CLINICA, ROLES.VETERINARIO];

// Límite de mensajes por usuario, compartido entre REST y socket (un único contador por proceso).
const limitador = crearLimitador({ max: env.CHAT_MAX_MENSAJES, ventanaMs: env.CHAT_VENTANA_MS });

// --- Límite de mensajes ----------------------------------------------------------

/**
 * Consume un mensaje del cupo del usuario.
 * @throws {AppError} 429 DEMASIADOS_MENSAJES con details { reintentarEnSeg } (segundos, redondeados hacia arriba, >= 1).
 */
function exigirCupo(usuarioId) {
  const { ok, reintentarEnMs } = limitador.consumir(usuarioId);
  if (!ok) {
    throw new AppError(429, 'DEMASIADOS_MENSAJES', 'Has enviado demasiados mensajes; espera un momento antes de seguir', {
      reintentarEnSeg: Math.max(1, Math.ceil(reintentarEnMs / 1000)),
    });
  }
}

/** Vacía los contadores (solo para las pruebas). */
function reiniciarLimitador() {
  limitador.reiniciar();
}

// --- Contexto -------------------------------------------------------------------

/**
 * Clínica de la conversación ({ id, slug, nombre, direccion, telefono }) o null si no hay.
 * @throws {AppError} 404 CLINICA_NO_ENCONTRADA si la clínica no existe o no está ACTIVA.
 */
async function resolverContexto(usuario, clinicaSlug) {
  let clinica = null;
  if (PERSONAL.includes(usuario.rol)) {
    // Clinica es el tenant raíz: se busca por su propio id (el del usuario, nunca el del mensaje).
    clinica = await prisma.clinica.findFirst({
      where: { id: assertTenant(usuario.clinicaId), estado: ESTADO_CLINICA.ACTIVA },
      select: SELECT_CHAT,
    });
  } else if (clinicaSlug) {
    clinica = await prisma.clinica.findFirst({
      where: { slug: clinicaSlug, estado: ESTADO_CLINICA.ACTIVA },
      select: SELECT_CHAT,
    });
  } else {
    return null;
  }
  if (!clinica) throw new AppError(404, 'CLINICA_NO_ENCONTRADA', 'La clínica no existe o no está disponible');
  return clinica;
}

// --- Fuentes de datos reales ---------------------------------------------------------

const fuentesReales = Object.freeze({
  /** Servicios activos de la clínica (el servicio ya valida que la clínica esté ACTIVA). */
  async serviciosActivos(clinicaId) {
    const servicios = await servicioService.listarPublicos(clinicaId);
    return servicios.map((s) => ({ nombre: s.nombre, duracionMin: s.duracionMin, precio: s.precio }));
  },

  /** Veterinarios activos de la clínica. */
  async veterinariosActivos(clinicaId) {
    const veterinarios = await clinicaService.listarVeterinarios(clinicaId);
    return veterinarios.map((v) => ({ nombre: v.nombre }));
  },

  /** Mascotas del dueño (siempre las del usuario autenticado). */
  async mascotasDe(usuarioId) {
    const mascotas = await mascotaService.listar(usuarioId);
    return mascotas.map((m) => ({ nombre: m.nombre, especie: m.especie }));
  },

  /**
   * Próximas citas del usuario dentro de su alcance (cliente: las de sus mascotas, 90 días; vet:
   * las suyas; admin: las de su clínica; personal: 7 días), solo PENDIENTE / CONFIRMADA / EN_CURSO,
   * ordenadas por fecha y recortadas a MAX_PROXIMAS_CITAS_PERSONAL. El SUPER_ADMIN no tiene citas
   * propias (su alcance en el listado es global): devuelve [] sin consultar.
   */
  async proximasCitas(usuario, ahora) {
    if (usuario.rol === ROLES.SUPER_ADMIN) return [];
    const dias = usuario.rol === ROLES.CLIENTE ? DIAS_PROXIMAS_CITAS_CLIENTE : DIAS_PROXIMAS_CITAS_PERSONAL;
    const { citas } = await citaService.listar(usuario, { desde: ahora, hasta: addDays(ahora, dias) });
    return citas
      .filter((c) => ESTADOS_VIGENTES.includes(c.estado))
      .slice(0, MAX_PROXIMAS_CITAS_PERSONAL)
      .map((c) => ({
        fechaHora: c.fechaHora,
        estado: c.estado,
        modalidad: c.modalidad,
        servicio: { nombre: c.servicio.nombre },
        mascota: { nombre: c.mascota.nombre },
        veterinario: { nombre: c.veterinario.nombre },
      }));
  },
});

// --- Casos de uso ----------------------------------------------------------------

/**
 * Responde a un mensaje. Consume el cupo PRIMERO (aunque luego falle el contexto o una fuente).
 * @returns {Promise<{ intencion, texto, sugerencias, acciones, clinica }>}
 * @throws {AppError} 429 DEMASIADOS_MENSAJES, 404 CLINICA_NO_ENCONTRADA; cualquier otro error de
 *   una fuente (BD) se propaga tal cual (el REST/socket lo traducen a ERROR_INTERNO).
 */
async function atender({ usuario, texto, clinicaSlug, ahora = new Date() }) {
  exigirCupo(usuario.id);
  const clinica = await resolverContexto(usuario, clinicaSlug);
  return motor.responder({
    texto,
    contexto: { usuario: { id: usuario.id, rol: usuario.rol, clinicaId: usuario.clinicaId }, clinica, ahora },
    fuentes: fuentesReales,
  });
}

/**
 * Respuesta de bienvenida (intención `bienvenida`). NO consume cupo.
 * @throws {AppError} 404 CLINICA_NO_ENCONTRADA
 */
async function bienvenida({ usuario, clinicaSlug }) {
  const clinica = await resolverContexto(usuario, clinicaSlug);
  return motor.bienvenida({
    contexto: { usuario: { id: usuario.id, rol: usuario.rol, clinicaId: usuario.clinicaId }, clinica, ahora: new Date() },
  });
}

module.exports = {
  SELECT_CHAT,
  limitador,
  exigirCupo,
  reiniciarLimitador,
  resolverContexto,
  fuentesReales,
  atender,
  bienvenida,
};
