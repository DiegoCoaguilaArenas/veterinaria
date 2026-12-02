'use strict';

// setupFiles: corre ANTES de cualquier require de `src` en cada archivo de test.
//
// Asignación INCONDICIONAL: src/config/env.js llama a dotenv.config() y dotenv no sobrescribe
// variables ya definidas, así que fijarlas aquí garantiza que un .env local (con una BD real
// o un JWT_SECRET distinto) nunca influya en las pruebas.
//
// El puerto 1 de DATABASE_URL hace que, si un test olvida el mock de Prisma, la consulta
// falle rápido (503 BASE_DE_DATOS_NO_DISPONIBLE) en lugar de tocar una base de datos real.
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://fake:fake@127.0.0.1:1/vetsaas_fake?schema=public',
  JWT_SECRET: 'jest-secreto-de-pruebas-0123456789',
  JWT_EXPIRES_IN: '1h',
  CORS_ORIGIN: 'http://localhost:5173',
  PORT: '3999',
  TELEMED_BASE_URL: 'https://meet.jit.si',
  DOCS_ENABLED: 'true',
  DOCS_SERVER_URL: '/api',
  // Chatbot: los valores por defecto de producción, fijados para que un .env local no los altere.
  CHAT_MAX_MENSAJES: '20',
  CHAT_VENTANA_MS: '60000',
  CHAT_MAX_SOCKETS_POR_USUARIO: '5',
  CHAT_ZONA_HORARIA: 'America/Lima',
  // Registros (pino): sin salida en las pruebas (los tests del logger crean el suyo con un destino propio).
  LOG_LEVEL: 'silent',
  // Límite de intentos fallidos de /auth: MUY alto para que las pruebas (y la colección Postman sobre el servidor fake,
  // que hace muchos logins fallidos a propósito desde la misma IP) no lo alcancen. Los tests del límite usan valores bajos.
  LOGIN_MAX_INTENTOS: '100000',
  LOGIN_VENTANA_MS: '900000',
  TRUST_PROXY: 'false',
  // Almacenamiento de logos en memoria (nunca toca el disco ni la BD en las pruebas ni en el servidor fake de Postman).
  STORAGE_DRIVER: 'memoria',
});
