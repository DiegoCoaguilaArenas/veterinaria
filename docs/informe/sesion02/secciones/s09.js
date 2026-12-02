'use strict';

// Sección 9 — Evidencia sugerida para la exposición.

const { h1, parrafo, listaNumerada, capturaRecuadro, refTabla, refFig } = require('../util2');

module.exports = [
  h1('Evidencia sugerida para la exposición'),
  parrafo('Orden recomendado en clase, con la pieza de este documento que se muestra en cada paso:', { keepNext: true, despues: 60 }),
  ...listaNumerada([
    `**Problema, alcance y requerimientos:** sección 1, ${refTabla('rf-nuevos')} (RF-45 a RF-63) y las reglas de la ${refTabla('reglas')}.`,
    `**Modelo de datos:** ${refFig('er-antes')} y ${refFig('er-despues')} (antes y después), con la ${refTabla('cambios')}.`,
    `**Arquitectura:** ${refFig('arquitectura')} y las decisiones de la ${refTabla('decisiones')} (sondeo y búsqueda determinista).`,
    `**Flujos:** ${refFig('estados')} (estados) y ${refFig('secuencia')} (dos solicitudes para el mismo hueco, 409 en la segunda).`,
    `**Interfaz y plan:** ${refFig('wireframes')} (plantillas), ${refTabla('consultas')} (buscador), ${refTabla('auditoria')} (confirmaciones), ${refTabla('fases')} y ${refTabla('cronograma')}.`,
  ]),
  parrafo('Opcional, para mostrar que lo propuesto se apoya en un sistema real: el sistema base funcionando (inicio de sesión y agenda existentes).', { keepNext: true }),
  ...capturaRecuadro(1, 'inicio de sesión y calendario de la agenda del sistema base funcionando (opcional)', { altoCm: 2.5 }),
];
