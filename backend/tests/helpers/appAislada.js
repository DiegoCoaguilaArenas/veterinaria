'use strict';

/**
 * Copia AISLADA de la app (y de su Prisma falso, su logger y sus límites) con variables de entorno a medida, para probar
 * configuraciones que cambian al cargar los módulos (LOGIN_MAX_INTENTOS, TRUST_PROXY, LOG_LEVEL...).
 *
 * El archivo de test debe tener antes `jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma())`.
 * Devuelve { app, db, logger, limites } de ESA copia: el escenario se siembra con `crearEscenario(db)` sobre el `db` devuelto.
 *
 * dotenv se simula: al borrar una variable, env.js la recargaría desde el .env del desarrollador y el resultado dependería
 * de su máquina. Las variables se restauran al terminar de cargar (el valor ya quedó leído por env.js).
 */
function crearAppAislada(variables = {}) {
  const respaldo = {};
  for (const [nombre, valor] of Object.entries(variables)) {
    respaldo[nombre] = process.env[nombre];
    if (valor === undefined) delete process.env[nombre];
    else process.env[nombre] = String(valor);
  }
  try {
    let copia;
    jest.isolateModules(() => {
      jest.doMock('dotenv', () => ({ config: jest.fn() }));
      copia = {
        db: require('../../src/config/prisma'),
        logger: require('../../src/config/logger').logger,
        limites: require('../../src/modules/auth/auth.limites'),
        app: require('../../src/app'),
      };
    });
    return copia;
  } finally {
    jest.dontMock('dotenv');
    for (const [nombre, valor] of Object.entries(respaldo)) {
      if (valor === undefined) delete process.env[nombre];
      else process.env[nombre] = valor;
    }
  }
}

module.exports = { crearAppAislada };
