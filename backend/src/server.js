'use strict';

const env = require('./config/env');
const { logger } = require('./config/logger');
const prisma = require('./config/prisma');
const app = require('./app');
const { crearServidorChat } = require('./modules/chatbot/chat.socket');

const server = app.listen(env.PORT, () => {
  logger.info(`API Clinipet escuchando en http://localhost:${env.PORT} (${env.NODE_ENV})`);
  if (env.DOCS_ENABLED) logger.info(`Swagger UI: http://localhost:${env.PORT}/api/docs`);
  logger.info(`Chat en tiempo real: ws://localhost:${env.PORT}/chat`);
});

// Chat en tiempo real (Socket.io, namespace /chat) sobre el MISMO servidor HTTP.
const chat = crearServidorChat(server);

// Cierre ordenado: desconecta el chat, deja de aceptar conexiones y libera el pool de Prisma.
async function apagar(senal) {
  logger.info(`${senal} recibido, cerrando servidor...`);
  // chat.cerrar() desconecta los sockets y cierra Socket.io y, con él, el servidor HTTP.
  chat.cerrar().then(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  // Si algo queda colgado, se fuerza la salida.
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGINT', () => apagar('SIGINT'));
process.on('SIGTERM', () => apagar('SIGTERM'));
process.on('unhandledRejection', (motivo) => {
  logger.error({ err: motivo }, 'Promesa rechazada sin manejar');
});
