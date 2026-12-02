'use strict';

// Estados y modalidades (coinciden con los enums de Prisma).

// Estados de la cita (enum estado_cita de Prisma).
//  PENDIENTE: solicitud de un CLIENTE que la clínica aún no responde (NO ocupa el horario).
//  RECHAZADA: la clínica respondió que no (estado final, con motivoRechazo).
const ESTADO_CITA = Object.freeze({
  PENDIENTE: 'PENDIENTE',
  CONFIRMADA: 'CONFIRMADA',
  EN_CURSO: 'EN_CURSO',
  COMPLETADA: 'COMPLETADA',
  CANCELADA: 'CANCELADA',
  NO_ASISTIO: 'NO_ASISTIO',
  RECHAZADA: 'RECHAZADA',
});

// Estados que OCUPAN el horario del veterinario. PENDIENTE (solicitud) ya no lo ocupa: varias solicitudes pueden
// coincidir en un mismo hueco y la clínica acepta una; CANCELADA, COMPLETADA, NO_ASISTIO y RECHAZADA lo liberan.
const ESTADOS_BLOQUEANTES = Object.freeze([ESTADO_CITA.CONFIRMADA, ESTADO_CITA.EN_CURSO]);

// Citas "vivas" (aún no terminadas ni respondidas en contra): incluyen las solicitudes PENDIENTE.
// Lo usan: desactivar veterinario (citas pendientes), las próximas citas del chatbot y SOLICITUD_DUPLICADA.
const ESTADOS_VIGENTES = Object.freeze([
  ESTADO_CITA.PENDIENTE,
  ESTADO_CITA.CONFIRMADA,
  ESTADO_CITA.EN_CURSO,
]);

// Quién originó la cita (enum origen_cita).
const ORIGEN_CITA = Object.freeze({
  CLIENTE: 'CLIENTE',
  CLINICA: 'CLINICA',
});

// Diseño de la ficha pública de la clínica (enum plantilla_ficha). CLASICA es el valor por defecto.
const PLANTILLA_FICHA = Object.freeze({
  CLASICA: 'CLASICA',
  EDITORIAL: 'EDITORIAL',
  MOSAICO: 'MOSAICO',
});

const ESTADO_CLINICA = Object.freeze({
  ACTIVA: 'ACTIVA',
  SUSPENDIDA: 'SUSPENDIDA',
});

const MODALIDAD = Object.freeze({
  PRESENCIAL: 'PRESENCIAL',
  VIRTUAL: 'VIRTUAL',
});

module.exports = {
  ESTADO_CITA,
  ESTADOS_BLOQUEANTES,
  ESTADOS_VIGENTES,
  ORIGEN_CITA,
  PLANTILLA_FICHA,
  ESTADO_CLINICA,
  MODALIDAD,
};
