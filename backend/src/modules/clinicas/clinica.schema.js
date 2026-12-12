'use strict';

const { z } = require('zod');
const { ICONOS } = require('../../constants/iconos');
const { CLAVES_ETIQUETAS, esEtiquetaValida } = require('../../constants/etiquetas');
const { ESTADO_CLINICA, PLANTILLA_FICHA } = require('../../constants/estados');
const { email } = require('../auth/auth.schema');
const { clinicaIdParamsSchema } = require('../servicios/servicio.schema');
const { SLUG_RE } = require('./clinica.rules');
const { MAX_TEXTO_BUSQUEDA, MAX_ETIQUETAS_ELEGIDAS } = require('./busqueda.rules');
const { camposPaginacion } = require('../../utils/paginacion');

// --- Piezas reutilizables ---------------------------------------------------

// Slug: se recorta y pasa a minúsculas ANTES de validar el formato (el orden importa).
const slug = z.string().trim().toLowerCase().min(3).max(80).regex(SLUG_RE);
const nombre = z.string().trim().min(2).max(120);
const direccion = z.string().trim().min(5).max(255);
const telefono = z.string().trim().min(6).max(30);
// Solo http(s): `.url()` acepta cualquier esquema (p. ej. javascript:), el regex lo bloquea.
const logoUrl = z
  .string()
  .trim()
  .url()
  .max(500)
  .regex(/^https?:\/\//i, 'La URL debe empezar por http:// o https://');
const colorHex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Debe ser un color hexadecimal con formato #RRGGBB');

const estado = z.enum(Object.values(ESTADO_CLINICA));
const plantilla = z.enum(Object.values(PLANTILLA_FICHA));

// --- Query / params ---------------------------------------------------------

// Los parámetros de query llegan como texto: se convierten a número ANTES de validar el rango.
// Vacío o ausente -> error (salvo radioKm, que tiene valor por defecto); "abc" -> NaN -> error.
const num = (esquema) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v), esquema);

const latitud = num(z.number().min(-90).max(90));
const longitud = num(z.number().min(-180).max(180));
const radioKm = num(z.number().min(1).max(50).default(10));

const cercanasQuerySchema = z.object({
  lat: latitud,
  lng: longitud,
  radioKm,
  icono: z.enum(ICONOS).optional(),
});

// ?etiquetas=DERMATOLOGIA,CIRUGIA -> ['DERMATOLOGIA', 'CIRUGIA']. Claves del catálogo (exactas), máx. 5 y sin
// repetir; cualquier otra cosa responde 400 (y entonces devuelve null: el error ya está reportado). Vacío
// (`etiquetas=`) equivale a no enviarlo.
const MAX_CSV_ETIQUETAS = 200;
const etiquetasCsv = z
  .string()
  .max(MAX_CSV_ETIQUETAS)
  .transform((valor, ctx) => {
    const claves = valor
      .split(',')
      .map((clave) => clave.trim())
      .filter((clave) => clave !== '');
    const invalidas = claves.filter((clave) => !esEtiquetaValida(clave));
    if (invalidas.length > 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Etiquetas no válidas. Opciones válidas: ${CLAVES_ETIQUETAS.join(', ')}` });
      return null;
    }
    if (new Set(claves).size !== claves.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'No puede haber etiquetas repetidas' });
      return null;
    }
    if (claves.length > MAX_ETIQUETAS_ELEGIDAS) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Máximo ${MAX_ETIQUETAS_ELEGIDAS} etiquetas` });
      return null;
    }
    return claves;
  });

// GET /public/clinicas/buscar. .strict(): un parámetro desconocido responde 400. Hace falta `q` (con texto) o
// `etiquetas`; `lat` y `lng` van juntos (sin ubicación no hay distancia); `radioKm` solo cuenta con ubicación.
const buscarQuerySchema = z
  .object({
    q: z.string().trim().max(MAX_TEXTO_BUSQUEDA).optional(),
    etiquetas: etiquetasCsv.optional(),
    lat: latitud.optional(),
    lng: longitud.optional(),
    radioKm,
  })
  .strict()
  .superRefine((valor, ctx) => {
    const etiquetasInvalidas = valor.etiquetas === null; // su error ya se reportó: no sumar el de "falta q o etiquetas"
    if (!etiquetasInvalidas && !valor.q && !(valor.etiquetas && valor.etiquetas.length > 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['q'], message: 'Indica q (qué necesita tu mascota) o etiquetas' });
    }
    if (valor.lat !== undefined && valor.lng === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lng'], message: 'Es obligatorio si se indica lat' });
    }
    if (valor.lng !== undefined && valor.lat === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['lat'], message: 'Es obligatorio si se indica lng' });
    }
  });

const slugParamsSchema = z.object({ slug });

const idParamsSchema = z.object({ id: z.string().uuid() });

// --- Cuerpos ----------------------------------------------------------------

// PUT parcial: lo omitido no cambia; `null` borra telefono y logoUrl. Lat/lng no se editan.
// .strict(): un clinicaId (u otro campo) en el body responde 400; el tenant sale del JWT.
const marcaSchema = z
  .object({
    nombre: nombre.optional(),
    direccion: direccion.optional(),
    telefono: telefono.nullable().optional(),
    logoUrl: logoUrl.nullable().optional(),
    colorPrimario: colorHex.optional(),
    colorSecundario: colorHex.optional(),
    plantilla: plantilla.optional(),
  })
  .strict();

// Cuerpo plano (sin objetos anidados): clínica + datos de su administrador inicial.
// Los colores no llevan default: si faltan se aplica el de la BD.
const crearClinicaSchema = z
  .object({
    nombre,
    slug: slug.optional(),
    direccion,
    telefono: telefono.optional(),
    latitud: z.number().min(-90).max(90),
    longitud: z.number().min(-180).max(180),
    logoUrl: logoUrl.optional(),
    colorPrimario: colorHex.optional(),
    colorSecundario: colorHex.optional(),
    adminNombre: z.string().trim().min(2).max(100),
    adminEmail: email,
    adminPassword: z.string().min(8).max(72),
    adminTelefono: telefono.optional(),
  })
  .strict();

const estadoClinicaSchema = z.object({ estado }).strict();

// PUT /clinicas/mia/especialidades: el conjunto COMPLETO (reemplaza al anterior; vacío las quita todas).
// .strict(): un clinicaId (u otro campo) responde 400; la clínica sale del token.
const especialidadesSchema = z
  .object({
    etiquetas: z
      .array(z.enum(CLAVES_ETIQUETAS))
      .max(MAX_ETIQUETAS_ELEGIDAS)
      .refine((claves) => new Set(claves).size === claves.length, 'No puede haber etiquetas repetidas'),
  })
  .strict();

const listarClinicasQuerySchema = z.object({ estado: estado.optional() });

// GET /public/clinicas: solo paginación.
const listarClinicasPublicasQuerySchema = z.object({ ...camposPaginacion() }).strict();

module.exports = {
  listarClinicasPublicasQuerySchema,
  slugParamsSchema,
  clinicaIdParamsSchema,
  cercanasQuerySchema,
  buscarQuerySchema,
  marcaSchema,
  especialidadesSchema,
  crearClinicaSchema,
  estadoClinicaSchema,
  listarClinicasQuerySchema,
  idParamsSchema,
  latitud,
  longitud,
};
