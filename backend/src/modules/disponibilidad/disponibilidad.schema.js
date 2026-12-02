'use strict';

const { z } = require('zod');
const { SOLO_FECHA, esDiaReal } = require('../../utils/time');
const { MAX_BLOQUES_POR_DIA, MAX_EXCEPCIONES } = require('../../constants/horario');
const rules = require('./disponibilidad.rules');

const uuid = z.string().uuid();

// 'HH:MM' en 24 h (el fin puede ser '24:00').
const hora = z.string().refine((v) => rules.horaAMinutos(v) !== null, 'Debe tener el formato HH:MM (00:00 a 24:00)');

const bloqueSchema = z.object({ inicio: hora, fin: hora }).strict();

const bloqueSemanaSchema = z
  .object({ diaSemana: z.number().int().min(0).max(6), inicio: hora, fin: hora })
  .strict();

const fechaSchema = z
  .string()
  .regex(SOLO_FECHA)
  .refine(esDiaReal, 'La fecha indicada no existe');

const excepcionSchema = z
  .object({
    fecha: fechaSchema,
    libre: z.boolean().default(false),
    bloques: z.array(bloqueSchema).max(MAX_BLOQUES_POR_DIA).default([]),
  })
  .strict()
  .superRefine((valor, ctx) => {
    if (valor.libre && valor.bloques.length > 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['bloques'], message: 'Un día libre no lleva horas' });
    }
    if (!valor.libre && valor.bloques.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bloques'],
        message: 'Indica al menos un bloque, o marca el día como libre',
      });
    }
  });

const aInterno = (b) => ({ inicioMin: rules.horaAMinutos(b.inicio), finMin: rules.horaAMinutos(b.fin) });

// PUT /api/disponibilidad/veterinarios/:id — reemplaza TODO el horario del veterinario.
// `semana`: bloques de la semana tipo (vacía = sin semana tipo). `excepciones`: fechas puntuales.
const guardarHorarioSchema = z
  .object({
    semana: z.array(bloqueSemanaSchema).max(7 * MAX_BLOQUES_POR_DIA),
    excepciones: z.array(excepcionSchema).max(MAX_EXCEPCIONES),
  })
  .strict()
  .superRefine((valor, ctx) => {
    // Bloques de cada día de la semana: máximo 2, sin solaparse, horas válidas.
    for (let dia = 0; dia <= 6; dia += 1) {
      const delDia = valor.semana.filter((b) => b.diaSemana === dia);
      if (delDia.length === 0) continue;
      const error = rules.validarBloquesDia(delDia.map(aInterno));
      if (error) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['semana'], message: `Día ${dia}: ${error}` });
      }
    }
    // Excepciones: una sola entrada por fecha y bloques válidos.
    const vistas = new Set();
    valor.excepciones.forEach((e, i) => {
      if (vistas.has(e.fecha)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['excepciones', i, 'fecha'], message: 'Fecha repetida' });
      }
      vistas.add(e.fecha);
      const error = rules.validarBloquesDia(e.bloques.map(aInterno));
      if (error) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['excepciones', i, 'bloques'], message: error });
    });
  });

const veterinarioIdParamsSchema = z.object({ id: uuid });

// GET /api/public/clinicas/:clinicaId/veterinarios/:id/disponibilidad?fecha=YYYY-MM-DD
const publicaParamsSchema = z.object({ clinicaId: uuid, id: uuid });
const publicaQuerySchema = z.object({ fecha: fechaSchema }).strict();

module.exports = {
  guardarHorarioSchema,
  veterinarioIdParamsSchema,
  publicaParamsSchema,
  publicaQuerySchema,
  aInterno,
};
