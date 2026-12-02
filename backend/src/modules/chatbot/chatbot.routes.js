'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const validate = require('../../middlewares/validate');
const controller = require('./chatbot.controller');
const { mensajeChatbotSchema, bienvenidaQuerySchema } = require('./chatbot.schema');

// --- /api/chatbot -------------------------------------------------------------
// Orden de middlewares: authenticate -> validate. Sin `authorize`: el asistente es para todos los
// roles (cada rol recibe respuestas adaptadas a lo que puede hacer). La clínica del personal sale
// de su sesión; CLIENTE y SUPER_ADMIN pueden indicarla con `clinicaSlug`.
const router = Router();
router.use(authenticate);

// Bienvenida con sugerencias iniciales. No consume cupo de mensajes.
router.get('/bienvenida', validate({ query: bienvenidaQuerySchema }), controller.bienvenida);

// Un mensaje al asistente (cupo compartido con el chat por socket).
router.post('/mensajes', validate({ body: mensajeChatbotSchema }), controller.mensaje);

module.exports = router;
