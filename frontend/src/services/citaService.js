import api, { unwrap, unwrapConMeta } from './api';

/*
 * Endpoints de Citas (contrato real: backend/src/docs/openapi/rutas/citas.js).
 * Todas devuelven el `data` del envelope (salvo `listarSolicitudes`, que devuelve `{ data, meta }`).
 * `config` permite pasar `{ signal }` para cancelar.
 *
 * Formas devueltas
 * ----------------
 * Cita (listarCitas / obtenerCita / crearCita / cambiarEstadoCita / marcarLeida / iniciarVirtual):
 *   {
 *     id, clinicaId, servicioId, veterinarioId, mascotaId,
 *     fechaHora, fechaFin,                       // ISO 8601 en UTC
 *     modalidad: 'PRESENCIAL' | 'VIRTUAL',
 *     estado: 'PENDIENTE' | 'CONFIRMADA' | 'EN_CURSO' | 'COMPLETADA' | 'CANCELADA' | 'NO_ASISTIO' | 'RECHAZADA',
 *     linkReunion,                               // string | null (el CLIENTE solo lo ve con la cita EN_CURSO)
 *     motivo, motivoCancelacion, iniciadaEn,     // string | null
 *     origen: 'CLIENTE' | 'CLINICA',             // CLINICA = programada por el personal (nace CONFIRMADA)
 *     leidaEn,                                   // ISO | null: el veterinario asignado abrió la solicitud
 *     respondidaEn,                              // ISO | null: la clínica aceptó o rechazó
 *     motivoRechazo,                             // string | null: solo en citas RECHAZADA
 *     createdAt, updatedAt,
 *     servicio: { id, nombre, nombreIcono, duracionMin },
 *     veterinario: { id, nombre },
 *     mascota: { id, nombre, especie },
 *     clinica: { id, nombre, slug },
 *   }
 *
 * SolicitudItem (elementos de la bandeja, `listarSolicitudes`): una Cita PENDIENTE más
 *   {
 *     leida: boolean,        // el veterinario asignado ya la abrió (leidaEn != null)
 *     enConflicto: boolean,  // se solapa con una cita CONFIRMADA/EN_CURSO o con otra solicitud del mismo veterinario (solo aviso)
 *     vencida: boolean,      // la hora ya pasó: solo se puede rechazar (aceptar da 422 SOLICITUD_VENCIDA)
 *     cliente: { nombre, emailEnmascarado },  // nunca teléfono ni correo completo
 *   }
 *
 * ResumenSolicitudes (`resumenSolicitudes`): { pendientes: number, noLeidas: number } (solo no vencidas).
 */

/**
 * Citas con el alcance del rol del usuario.
 * params: { desde, hasta } (ISO), estado?, veterinarioId?, clinicaId? (solo SUPER_ADMIN).
 * Sin rango el backend devuelve la semana actual (máx. 366 días por consulta).
 * @returns {Promise<object[]>} Cita[]
 */
export const listarCitas = (params = {}, config = {}) => api.get('/citas', { ...config, params }).then(unwrap);

/** @returns {Promise<object>} Cita. 404 CITA_NO_ENCONTRADA si no existe o está fuera del alcance del rol. */
export const obtenerCita = (id, config = {}) => api.get(`/citas/${id}`, config).then(unwrap);

/**
 * Crea una cita. El resultado depende del rol del usuario autenticado:
 *  - CLIENTE: envía una SOLICITUD -> `estado: 'PENDIENTE'`, `origen: 'CLIENTE'` (no ocupa el horario).
 *  - ADMIN_CLINICA / VETERINARIO: programa una cita -> `estado: 'CONFIRMADA'`, `origen: 'CLINICA'`.
 *
 * payload (sin campos desconocidos; el backend rechaza lo que no figure aquí con 400):
 *   {
 *     clinicaId?,        // OBLIGATORIO para el CLIENTE; el personal NO lo envía (usa la de su token)
 *     veterinarioId?,    // OBLIGATORIO para CLIENTE y ADMIN_CLINICA; el VETERINARIO puede omitirlo (usa el suyo;
 *                        // el de otro da 403 NO_ES_VETERINARIO_ASIGNADO)
 *     mascotaId,         // el CLIENTE solo las suyas; el personal la de un paciente (ver pacienteService)
 *     servicioId,
 *     fechaHora,         // ISO 8601 CON zona horaria; más de 15 min de antelación y como máximo 90 días
 *     modalidad?,        // 'PRESENCIAL' (defecto) | 'VIRTUAL'
 *     motivo?,           // hasta 500 caracteres
 *   }
 * Errores relevantes: 409 HORARIO_NO_DISPONIBLE (hay una CONFIRMADA/EN_CURSO que se solapa) y
 * 409 SOLICITUD_DUPLICADA (la mascota ya tiene una cita vigente solapada), 422 (SERVICIO_INACTIVO,
 * VETERINARIO_INVALIDO, FECHA_INVALIDA, CLINICA_NO_DISPONIBLE), 404 (CLINICA/SERVICIO/MASCOTA_NO_ENCONTRADO),
 * 403 (NO_ES_VETERINARIO_ASIGNADO, TENANT_MISMATCH).
 * @returns {Promise<object>} Cita
 */
export const crearCita = (payload) => api.post('/citas', payload).then(unwrap);

/**
 * PATCH /citas/:id/estado. Transiciones permitidas: ver `utils/accionesCita.js` (espejo de cita.rules.js).
 * @param {string} id
 * @param {string} estado  'CONFIRMADA' | 'RECHAZADA' | 'CANCELADA' | 'EN_CURSO' | 'COMPLETADA' | 'NO_ASISTIO'
 * @param {string} [motivoCancelacion]  solo se guarda si `estado` es 'CANCELADA'
 * Para RECHAZADA usa `rechazarSolicitud` (el motivo es obligatorio).
 * Errores: 403 ROL_NO_PERMITIDO / NO_ES_VETERINARIO_ASIGNADO, 404, 409 CONFLICTO_ESTADO / HORARIO_NO_DISPONIBLE,
 * 422 TRANSICION_INVALIDA / SOLICITUD_VENCIDA / VETERINARIO_INVALIDO.
 * @returns {Promise<object>} Cita
 */
export const cambiarEstadoCita = (id, estado, motivoCancelacion) =>
  api.patch(`/citas/${id}/estado`, { estado, motivoCancelacion }).then(unwrap);

/** Cancela una cita (CONFIRMADA, o PENDIENTE solo el CLIENTE; antes de la hora). `motivo` es opcional. */
export const cancelarCita = (id, motivo) => cambiarEstadoCita(id, 'CANCELADA', motivo || undefined);

/** Solo VETERINARIO asignado. Devuelve la cita en EN_CURSO con `linkReunion`. */
export const iniciarVirtual = (id) => api.post(`/citas/${id}/iniciar-virtual`).then(unwrap);

// --- Solicitudes (bandeja del personal) ------------------------------------------------------

/**
 * Bandeja de solicitudes (citas PENDIENTE) ordenada por fecha ascendente. Solo ADMIN_CLINICA
 * (toda la clínica) y VETERINARIO (las suyas); el resto de roles recibe 403.
 * @param {{ veterinarioId?: string, incluirVencidas?: boolean }} [filtros]
 *   `veterinarioId` solo tiene efecto para el ADMIN; las vencidas se omiten salvo `incluirVencidas: true`.
 * @returns {Promise<{ data: object[], meta: { total: number, limite: number } }>}
 *   `data`: SolicitudItem[] (ver arriba); `meta.total` > `data.length` indica que se aplicó el tope (200).
 */
export const listarSolicitudes = ({ veterinarioId, incluirVencidas } = {}, config = {}) => {
  const params = {};
  if (veterinarioId) params.veterinarioId = veterinarioId;
  if (incluirVencidas) params.incluirVencidas = true;
  return api.get('/citas/solicitudes', { ...config, params }).then(unwrapConMeta);
};

/**
 * Contadores de la insignia «Solicitudes» (consulta ligera, pensada para sondeo).
 * @returns {Promise<{ pendientes: number, noLeidas: number }>}
 */
export const resumenSolicitudes = (config = {}) => api.get('/citas/solicitudes/resumen', config).then(unwrap);

/**
 * Solo el VETERINARIO asignado: marca la solicitud como leída (idempotente; 200 aunque ya no sea PENDIENTE).
 * Errores: 403 ROL_NO_PERMITIDO (el ADMIN no marca) / NO_ES_VETERINARIO_ASIGNADO, 404.
 * @returns {Promise<object>} Cita con `leidaEn` informado
 */
export const marcarLeida = (id) => api.patch(`/citas/${id}/leida`).then(unwrap);

/**
 * Acepta una solicitud (PENDIENTE -> CONFIRMADA). ADMIN_CLINICA o VETERINARIO asignado.
 * El servidor revalida el horario: 409 HORARIO_NO_DISPONIBLE (otra cita confirmada se solapa),
 * 409 CONFLICTO_ESTADO (cambió mientras tanto), 422 SOLICITUD_VENCIDA (la hora ya pasó),
 * 422 VETERINARIO_INVALIDO (el veterinario ya no está activo).
 * @returns {Promise<object>} Cita CONFIRMADA con `respondidaEn`
 */
export const aceptarSolicitud = (id) => cambiarEstadoCita(id, 'CONFIRMADA');

/**
 * Rechaza una solicitud (PENDIENTE -> RECHAZADA) con motivo OBLIGATORIO de 5 a 500 caracteres
 * (400 VALIDATION_ERROR si falta o no cumple). ADMIN_CLINICA o VETERINARIO asignado; el cliente verá el motivo.
 * @returns {Promise<object>} Cita RECHAZADA con `motivoRechazo` y `respondidaEn`
 */
export const rechazarSolicitud = (id, motivoRechazo) =>
  api.patch(`/citas/${id}/estado`, { estado: 'RECHAZADA', motivoRechazo: motivoRechazo?.trim() }).then(unwrap);
