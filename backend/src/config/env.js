'use strict';

const net = require('net');
const path = require('path');
const dotenv = require('dotenv');
const { z } = require('zod');

// Carga backend/.env (si existe) sin importar desde dónde se ejecute el proceso.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const ALIAS_TRUST_PROXY = ['loopback', 'linklocal', 'uniquelocal'];

/** ¿Es un alias de Express o una IP / rango CIDR válido? (Express lanza una excepción con cualquier otro valor.) */
function esDireccionConfiable(texto) {
  if (ALIAS_TRUST_PROXY.includes(texto)) return true;
  const [ip, prefijo, ...resto] = texto.split('/');
  const version = net.isIP(ip);
  if (version === 0 || resto.length > 0) return false;
  if (prefijo === undefined) return true;
  return /^\d{1,3}$/.test(prefijo) && Number(prefijo) <= (version === 4 ? 32 : 128);
}

/** TRUST_PROXY: 'false' | 'true' | nº de saltos (entero) | lista separada por comas de IP, CIDR o alias de Express. */
function interpretarTrustProxy(valor) {
  const texto = valor.trim();
  if (texto === 'false') return false;
  if (texto === 'true') return true;
  if (/^\d+$/.test(texto)) return Number(texto);
  return texto.split(',').map((t) => t.trim());
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatoria'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET debe tener al menos 16 caracteres'),
  JWT_EXPIRES_IN: z.string().min(1).default('8h'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  TELEMED_BASE_URL: z.string().url().default('https://meet.jit.si'),
  // Documentación OpenAPI (Swagger UI en /api/docs y JSON en /api/docs.json). Si no se define,
  // se activa en development/test y se desactiva en production.
  DOCS_ENABLED: z.enum(['true', 'false']).optional(),
  // URL del servidor que anuncia el spec (servers[0].url): ruta relativa ('/api') o URL absoluta.
  DOCS_SERVER_URL: z
    .string()
    .min(1)
    .refine((v) => v.startsWith('/') || /^https?:\/\//.test(v), {
      message: 'DOCS_SERVER_URL debe empezar por "/" o por http:// / https://',
    })
    .default('/api'),
  // Chatbot asistente (Socket.io + REST). El límite de mensajes se comparte entre ambos canales.
  CHAT_MAX_MENSAJES: z.coerce.number().int().min(1).max(1000).default(20), // mensajes por usuario y ventana
  CHAT_VENTANA_MS: z.coerce.number().int().min(1000).default(60000), // duración de la ventana (ms)
  CHAT_MAX_SOCKETS_POR_USUARIO: z.coerce.number().int().min(1).max(50).default(5), // conexiones simultáneas
  // Zona horaria IANA con la que el asistente escribe las fechas; se valida con Intl para fallar al arrancar.
  CHAT_ZONA_HORARIA: z
    .string()
    .min(1)
    .refine(
      (zona) => {
        try {
          new Intl.DateTimeFormat('es-PE', { timeZone: zona });
          return true;
        } catch {
          return false;
        }
      },
      { message: 'CHAT_ZONA_HORARIA debe ser una zona horaria IANA válida (p. ej. America/Lima)' }
    )
    .default('America/Lima'),
  // Límite de intentos FALLIDOS en POST /auth/login (y, más laxo, en /auth/register y PATCH /auth/password): por clave
  // (IP del cliente + correo) y ventana. Superado el máximo responde 429 DEMASIADOS_INTENTOS con Retry-After.
  LOGIN_MAX_INTENTOS: z.coerce.number().int().min(1).max(100000).default(5), // intentos fallidos por clave y ventana
  LOGIN_VENTANA_MS: z.coerce.number().int().min(1000).default(15 * 60 * 1000), // duración de la ventana (ms): 15 min
  // Proxies de confianza delante de la API (valor de `app.set('trust proxy')`): decide de dónde sale `req.ip`.
  //   false (por defecto, desarrollo sin proxy) | nº de saltos (1 detrás de nginx/Render) | IP, CIDR o alias separados por comas.
  // `true` se admite pero NO es recomendable: confía en el X-Forwarded-For del cliente y permite falsear la IP.
  TRUST_PROXY: z
    .string()
    .min(1)
    .default('false')
    .superRefine((valor, ctx) => {
      const interpretado = interpretarTrustProxy(valor);
      const valido =
        typeof interpretado === 'boolean' ||
        (typeof interpretado === 'number' && interpretado <= 32) ||
        (Array.isArray(interpretado) && interpretado.every(esDireccionConfiable));
      if (!valido) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'TRUST_PROXY debe ser false, true, un número de saltos (0-32) o una lista de IP/CIDR/alias (loopback, linklocal, uniquelocal)',
        });
      }
    }),
  // Nivel de los registros (logger pino): fatal, error, warn, info (por defecto), debug, trace o silent (sin salida).
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Almacenamiento de los logos subidos: `local` (carpeta UPLOADS_DIR), `bd` (tabla `archivos` de PostgreSQL) o
  // `memoria` (solo pruebas). Docker y Render usan `bd`: el disco de un contenedor/servicio gratuito es efímero.
  STORAGE_DRIVER: z.enum(['local', 'bd', 'memoria']).default('local'),
  // Carpeta del driver `local` (relativa al directorio de trabajo o absoluta). Por defecto `backend/uploads`.
  UPLOADS_DIR: z.string().min(1).default(path.resolve(__dirname, '../../uploads')),
});

const resultado = envSchema.safeParse(process.env);

if (!resultado.success) {
  console.error('Configuración de entorno inválida:');
  for (const issue of resultado.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  console.error('Revisa tu archivo .env (usa .env.example como referencia).');
  process.exit(1);
}

const datos = resultado.data;

module.exports = Object.freeze({
  ...datos,
  // Siempre absoluta: el driver `local` comprueba que cada archivo quede dentro de esta carpeta.
  UPLOADS_DIR: path.resolve(datos.UPLOADS_DIR),
  // DOCS_ENABLED se exporta como booleano: valor explícito si lo hay; si no, activo salvo en producción.
  DOCS_ENABLED: datos.DOCS_ENABLED ? datos.DOCS_ENABLED === 'true' : datos.NODE_ENV !== 'production',
  // Valor ya interpretado para Express: false, true, número de saltos o arreglo de direcciones.
  TRUST_PROXY: interpretarTrustProxy(datos.TRUST_PROXY),
  // CORS_ORIGIN admite varios orígenes separados por coma.
  CORS_ORIGINS: datos.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean),
});
