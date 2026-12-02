'use strict';

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const routes = require('./routes');
const notFound = require('./middlewares/notFound');
const errorHandler = require('./middlewares/errorHandler');
const { requestLogger } = require('./middlewares/requestLogger');
const { ok } = require('./utils/response');

const app = express();

app.disable('x-powered-by');

// IP real del cliente (req.ip) detrás de nginx / Render: la usa el límite de intentos de /auth. Con proxy_pass de nginx hay
// 1 salto (TRUST_PROXY=1); sin proxy (desarrollo) es false y se ignora X-Forwarded-For para que nadie pueda falsear su IP.
app.set('trust proxy', env.TRUST_PROXY);

// Registro de cada petición (método, ruta, estado, duración, id). Va primero para medirlas todas, incluso las rechazadas.
app.use(requestLogger);

// Cabeceras de seguridad. La API solo devuelve JSON (y el logo binario, que fija sus propias cabeceras DESPUÉS de este
// middleware y por tanto las sustituye sin duplicarlas: CSP `default-src 'none'; sandbox` y CORP `cross-origin`), así que
// la CSP global es la más estricta posible. Swagger UI relaja la CSP solo en /api/docs (ver más abajo).
// Detrás de nginx (Docker), nginx añade X-Content-Type-Options, X-Frame-Options y Referrer-Policy: ver frontend/nginx.conf.
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { 'default-src': ["'none'"], 'frame-ancestors': ["'none'"], 'base-uri': ["'none'"], 'form-action': ["'none'"] },
    },
  })
);

// CORS: orígenes definidos en CORS_ORIGIN (separados por coma). '*' permite cualquiera
// (la API usa Authorization: Bearer, no cookies, así que no hay credenciales de por medio).
app.use(
  cors({
    origin: env.CORS_ORIGINS.includes('*') ? '*' : env.CORS_ORIGINS,
    // Cabeceras que un frontend en otro origen (desarrollo: 5173 -> 3000) puede leer: cuánto esperar tras un 429 y el id de petición.
    exposedHeaders: ['Retry-After', 'X-Request-Id'],
  })
);

app.use(express.json({ limit: '100kb' }));

// Página de bienvenida: confirma que el servidor responde y apunta a la salud y a la documentación.
// Está fuera de /api y no forma parte de la API de negocio (no se documenta en el spec OpenAPI).
app.get('/', (_req, res) =>
  ok(res, { servicio: 'Clinipet API', salud: '/api/health', documentacion: env.DOCS_ENABLED ? '/api/docs' : null }, 'API de Clinipet funcionando')
);

// Comprobación de vida (no consulta la base de datos).
app.get('/api/health', (_req, res) =>
  ok(res, { status: 'ok', uptime: Math.round(process.uptime()), timestamp: new Date().toISOString() }, 'Servicio operativo')
);

// Documentación OpenAPI (Swagger UI en /api/docs y JSON en /api/docs.json). Solo si DOCS_ENABLED
// (por defecto activa fuera de producción). Va ANTES del router /api para que no la capture el
// 404 y se carga aquí, no arriba, para no construir el spec cuando está desactivada.
if (env.DOCS_ENABLED) {
  // Swagger UI necesita scripts y estilos propios (y los inline que genera swagger-ui-express), imágenes/fuentes data: y
  // peticiones "Try it out" al servidor del spec (que puede ser una URL absoluta): CSP más laxa SOLO bajo /api/docs.
  app.use(
    '/api/docs',
    helmet.contentSecurityPolicy({
      useDefaults: false,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'", "'unsafe-inline'"],
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:', 'https:'],
        'font-src': ["'self'", 'data:'],
        'connect-src': ["'self'", 'http:', 'https:'],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'frame-ancestors': ["'none'"],
      },
    })
  );
  app.use('/api', require('./docs/docs.routes'));
}

app.use('/api', routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
