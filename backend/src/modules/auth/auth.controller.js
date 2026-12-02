'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created } = require('../../utils/response');
const authService = require('./auth.service');

const register = asyncHandler(async (req, res) => {
  const data = await authService.register(req.validated.body);
  return created(res, data, 'Cuenta creada correctamente');
});

const login = asyncHandler(async (req, res) => {
  const data = await authService.login(req.validated.body);
  return ok(res, data, 'Inicio de sesión exitoso');
});

const me = asyncHandler(async (req, res) => {
  const data = await authService.me(req.user.id);
  return ok(res, data, 'Perfil obtenido');
});

const cambiarPassword = asyncHandler(async (req, res) => {
  const data = await authService.cambiarPassword(req.user.id, req.validated.body);
  return ok(res, data, 'Contraseña actualizada');
});

module.exports = { register, login, me, cambiarPassword };
