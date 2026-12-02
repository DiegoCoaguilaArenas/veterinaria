'use strict';

// Utilidades de «vencido» (mejora C2): una solicitud sin respuesta se MARCA como vencida pasados N días. Es un dato
// CALCULADO (nunca se guarda ni hay tarea programada): quien consulta lo calcula con la fecha de creación y el reloj.

const MS_POR_DIA = 24 * 60 * 60 * 1000;

/** Instante límite: lo creado ANTES de este momento ya superó `dias` días. */
const limiteVencimiento = (dias, ahora = new Date()) => new Date(ahora.getTime() - dias * MS_POR_DIA);

/** ¿La fecha (Date o ISO) supera `dias` días respecto de `ahora`? Justo en el límite todavía NO está vencida. */
const superaDias = (fecha, dias, ahora = new Date()) => new Date(fecha).getTime() < limiteVencimiento(dias, ahora).getTime();

module.exports = { MS_POR_DIA, limiteVencimiento, superaDias };
