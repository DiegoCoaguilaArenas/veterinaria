'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const validate = require('../../middlewares/validate');
const controller = require('./auth.controller');
const { limiteLogin, limiteRegistro, limiteCambioPassword } = require('./auth.limites');
const { registerSchema, loginSchema, cambiarPasswordSchema } = require('./auth.schema');

const router = Router();

// Los límites van ANTES de validar: cuentan también los cuerpos mal formados y no dependen de que el correo exista.
router.post('/register', limiteRegistro, validate({ body: registerSchema }), controller.register);
router.post('/login', limiteLogin, validate({ body: loginSchema }), controller.login);
router.get('/me', authenticate, controller.me);
router.patch('/password', authenticate, limiteCambioPassword, validate({ body: cambiarPasswordSchema }), controller.cambiarPassword);

module.exports = router;
