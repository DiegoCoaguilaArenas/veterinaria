'use strict';

// Express 4 no captura promesas rechazadas: este envoltorio reenvía el error a next().
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

module.exports = asyncHandler;
