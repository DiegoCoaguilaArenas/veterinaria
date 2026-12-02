'use strict';

// Sección 5 — Flujos de diseño: estados de la cita y secuencia de dos solicitudes.

const { h1, h2, parrafo, lista, tabla, estado, figura2, refFig, refTabla } = require('../util2');
const { rutaPng } = require('../figuras2');

const EXI = estado('Existente');
const MOD = estado('Modificada');
const NUE = estado('Nueva');

module.exports = [
  h1('Flujos de diseño'),

  h2('Diagrama de estados de la cita'),
  parrafo(
    `La ${refFig('estados')} muestra el ciclo de vida propuesto de la cita. Se añade **RECHAZADA** y la solicitud PENDIENTE deja de ocupar el horario: solo ocupan horario ` +
      'CONFIRMADA y EN_CURSO (`ESTADOS_BLOQUEANTES`); `ESTADOS_VIGENTES` (PENDIENTE, CONFIRMADA y EN_CURSO) se usa donde sí cuenta una pendiente, como el asistente virtual y la baja de un veterinario.',
    { keepNext: true }
  ),
  parrafo(`La ${refTabla('transiciones')} detalla cada transición y la contrasta con el mapa actual (\`TRANSICIONES\` en \`cita.rules.js\`). Cualquier otra responde 422 \`TRANSICION_INVALIDA\`.`, { keepNext: true }),
  ...tabla({
    clave: 'transiciones',
    titulo: 'Transiciones de estado propuestas, por rol.',
    fuente: 8,
    columnas: [
      { t: 'Transición', w: 25 },
      { t: 'Roles', w: 18 },
      { t: 'Condición', w: 41 },
      { t: 'Frente a lo actual', w: 16, a: 'centro' },
    ],
    filas: [
      ['Creación por el cliente', 'CLIENTE', 'Nace PENDIENTE con origen CLIENTE.', MOD],
      ['Creación por el personal', 'ADMIN, VET', 'Nace CONFIRMADA con origen CLINICA; el veterinario solo puede asignársela a sí mismo.', NUE],
      ['PENDIENTE → CONFIRMADA (aceptar)', 'ADMIN, VET asignado', 'Antes de la hora (422 `SOLICITUD_VENCIDA`); revalida el solape con candado (409); veterinario activo.', MOD],
      ['PENDIENTE → RECHAZADA', 'ADMIN, VET asignado', 'Motivo obligatorio (5 a 500 caracteres).', NUE],
      ['PENDIENTE → CANCELADA', 'Solo CLIENTE', 'Antes de la hora; el personal ya no cancela, rechaza.', MOD],
      ['CONFIRMADA → CANCELADA', 'CLIENTE, ADMIN, VET', 'Antes de la hora.', EXI],
      ['CONFIRMADA → EN_CURSO', 'VET', 'Solo presencial; las virtuales usan `iniciar-virtual`.', EXI],
      ['CONFIRMADA → NO_ASISTIO', 'ADMIN, VET', 'Desde la hora de la cita.', EXI],
      ['EN_CURSO → COMPLETADA', 'VET', 'Sin condición adicional.', EXI],
    ],
    origen: 'docs/PLAN_MEJORAS.md, §B; lo «actual» se contrasta con cita.rules.js.',
  }),

  ...figura2({
    clave: 'estados',
    archivo: rutaPng('estados-cita'),
    titulo: 'Diagrama de estados de la cita propuesto, con las transiciones y los roles que las ejecutan. Estado: Propuesto.',
    alt: 'Diagrama de estados: PENDIENTE, CONFIRMADA, EN_CURSO, COMPLETADA, CANCELADA, NO_ASISTIO y RECHAZADA con transiciones numeradas',
    origen: 'docs/PLAN_MEJORAS.md, §B, y backend/src/modules/citas/cita.rules.js.',
  }),
  h2('Secuencia: dos solicitudes para el mismo hueco'),
  parrafo(
    `La ${refFig('secuencia')} recorre el caso que justifica la revalidación. Como la solicitud no ocupa horario, ambas se crean (201 PENDIENTE). ` +
      'Al aceptar la primera, el servicio toma el candado del veterinario (`pg_advisory_xact_lock`), revalida el solape y confirma; al aceptar la segunda, encuentra el hueco ocupado y responde 409.',
    { keepNext: true }
  ),
  ...figura2({
    clave: 'secuencia',
    archivo: rutaPng('secuencia-solicitudes'),
    titulo: 'Secuencia propuesta: dos solicitudes para el mismo hueco, aceptación de la primera y 409 en la segunda. Estado: Propuesto.',
    alt: 'Diagrama de secuencia con Cliente A, Cliente B, API, base de datos y veterinario',
    origen: 'docs/PLAN_MEJORAS.md, §B (revalidación al aceptar).',
  }),
  ...lista([
    '**Aceptar frente a cancelar:** la actualización se condiciona al estado (`updateMany` con `estado: PENDIENTE`); si otra petición cambió la cita, responde 409 `CONFLICTO_ESTADO`.',
    '**La segunda solicitud no se rechaza sola:** sigue PENDIENTE y la bandeja la marca «En conflicto» hasta que el veterinario decida; si la rechaza, el Cliente B ve «Rechazada» y el motivo en «Mis citas».',
  ]),
];
