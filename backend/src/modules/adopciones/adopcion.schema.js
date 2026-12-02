'use strict';

const { z } = require('zod');
const { CLAVES_ESPECIE } = require('../../constants/especies');
const { ESTADO_ADOPCION, SEXO_ADOPCION, TAMANO_ADOPCION, MAX_FOTOS_ADOPCION } = require('../../constants/tienda');
const { camposPaginacion } = require('../../utils/paginacion');
const { latitud, longitud } = require('../clinicas/clinica.schema');
const { ESTADOS_EDITABLES } = require('./adopcion.rules');

const uuid = z.string().uuid();

// --- Piezas reutilizables ---------------------------------------------------

const nombre = z.string().trim().min(2).max(80);
const especie = z.enum(CLAVES_ESPECIE);
const raza = z.string().trim().max(80).nullish();
const sexo = z.enum(Object.values(SEXO_ADOPCION));
const edadMeses = z.number().int().min(0).max(360);
const tamano = z.enum(Object.values(TAMANO_ADOPCION));
const descripcion = z.string().trim().min(10).max(2000);
const estadoSalud = z.string().trim().max(500).nullish();
const caracter = z.string().trim().max(500).nullish();

// --- Cuerpos ----------------------------------------------------------------

// .strict(): un clinicaId, estado o adoptadaEn en el cuerpo responde 400. La clínica sale del token; ADOPTADA solo se
// alcanza al aprobar una solicitud; las fotos se suben aparte.
const crearAdopcionSchema = z
  .object({
    nombre,
    especie,
    raza,
    sexo,
    edadMeses,
    tamano,
    descripcion,
    estadoSalud,
    vacunado: z.boolean().default(false),
    esterilizado: z.boolean().default(false),
    caracter,
  })
  .strict();

// PATCH = cambio parcial (al menos un campo). `estado` solo admite DISPONIBLE y EN_PROCESO.
const actualizarAdopcionSchema = z
  .object({
    nombre: nombre.optional(),
    especie: especie.optional(),
    raza,
    sexo: sexo.optional(),
    edadMeses: edadMeses.optional(),
    tamano: tamano.optional(),
    descripcion: descripcion.optional(),
    estadoSalud,
    vacunado: z.boolean().optional(),
    esterilizado: z.boolean().optional(),
    caracter,
    estado: z.enum(ESTADOS_EDITABLES).optional(),
  })
  .strict()
  .superRefine((valor, ctx) => {
    if (Object.values(valor).every((v) => v === undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Envía al menos un campo para modificar' });
    }
  });

// PUT /adopciones/:id/fotos/orden — la lista COMPLETA de ids de foto en el orden nuevo (el primero es la portada).
const ordenFotosSchema = z
  .object({
    fotoIds: z
      .array(uuid)
      .min(1)
      .max(MAX_FOTOS_ADOPCION)
      .refine((ids) => new Set(ids).size === ids.length, 'No repitas una foto'),
  })
  .strict();

// --- Query y parámetros -----------------------------------------------------

// GET /adopciones (panel)
const listarAdopcionesQuerySchema = z
  .object({
    estado: z.enum(Object.values(ESTADO_ADOPCION)).optional(),
    especie: especie.optional(),
    ...camposPaginacion(),
  })
  .strict();

// GET /public/adopciones — filtros y, con ubicación, orden por cercanía. `lat` y `lng` van juntos.
const listarAdopcionesPublicasQuerySchema = z
  .object({
    especie: especie.optional(),
    tamano: tamano.optional(),
    sexo: sexo.optional(),
    clinicaId: uuid.optional(),
    lat: latitud.optional(),
    lng: longitud.optional(),
    ...camposPaginacion(),
  })
  .strict()
  .superRefine((valor, ctx) => {
    if (valor.lat !== undefined && valor.lng === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lng'], message: 'Es obligatorio si se indica lat' });
    }
    if (valor.lng !== undefined && valor.lat === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lat'], message: 'Es obligatorio si se indica lng' });
    }
  });

const idParamsSchema = z.object({ id: uuid });
const fotoParamsSchema = z.object({ id: uuid, fotoId: uuid });

module.exports = {
  crearAdopcionSchema,
  actualizarAdopcionSchema,
  ordenFotosSchema,
  listarAdopcionesQuerySchema,
  listarAdopcionesPublicasQuerySchema,
  idParamsSchema,
  fotoParamsSchema,
};
