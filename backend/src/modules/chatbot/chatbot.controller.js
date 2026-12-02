'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok } = require('../../utils/response');
const chatbotService = require('./chatbot.service');

// Controladores delgados: el usuario sale SIEMPRE del JWT (req.user); leen req.validated,
// delegan en el servicio (que aplica el cupo, el contexto y el motor) y responden con 200.

const bienvenida = asyncHandler(async (req, res) => {
  const data = await chatbotService.bienvenida({
    usuario: req.user,
    clinicaSlug: req.validated.query.clinicaSlug,
  });
  return ok(res, data, 'Bienvenida del asistente');
});

const mensaje = asyncHandler(async (req, res) => {
  const { texto, clinicaSlug } = req.validated.body;
  const data = await chatbotService.atender({ usuario: req.user, texto, clinicaSlug });
  return ok(res, data, 'Respuesta del asistente');
});

module.exports = { bienvenida, mensaje };
