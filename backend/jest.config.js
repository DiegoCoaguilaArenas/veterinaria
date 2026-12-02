'use strict';

// Configuración de Jest para `npm test` (sin PostgreSQL: la BD se sustituye por tests/helpers/fakePrisma.js).
// La suite opcional contra PostgreSQL real usa jest.db.config.js (npm run test:integration).
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  // Equivale a '<rootDir>/tests/{unit,integration}/**/*.test.js'. Se escriben dos patrones porque en
  // Windows Jest escapa la llave ("tests\{unit,...}") y el patrón con llaves no encuentra ningún test.
  testMatch: ['<rootDir>/tests/unit/**/*.test.js', '<rootDir>/tests/integration/**/*.test.js'],
  setupFiles: ['<rootDir>/tests/setup/env.js'],
  clearMocks: true,
  restoreMocks: true,
  testTimeout: 10000,
  collectCoverageFrom: ['src/**/*.js', '!src/server.js', '!src/config/prisma.js'],
  coverageReporters: ['text', 'text-summary', 'lcov', 'html'],
  // Si un umbral no se alcanza se AÑADEN tests; no se baja el umbral.
  coverageThreshold: {
    global: { statements: 85, branches: 75, functions: 85, lines: 85 },
    './src/modules/citas/cita.rules.js': { statements: 95, branches: 95, functions: 100, lines: 95 },
    './src/modules/clinicas/clinica.rules.js': { statements: 95, branches: 95, functions: 100, lines: 95 },
    './src/modules/clinicas/busqueda.rules.js': { statements: 95, branches: 95, functions: 100, lines: 95 },
    './src/modules/historias/historia.rules.js': { statements: 95, branches: 95, functions: 100, lines: 95 },
    './src/modules/**/*.service.js': { statements: 85, branches: 75, lines: 85 },
    // Motor del chatbot (puro): se exige cobertura casi total; limitador.js se añadirá con su propia suite.
    './src/modules/chatbot/motor.js': { statements: 100, branches: 95, functions: 100, lines: 100 },
    './src/modules/chatbot/normalizar.js': { statements: 100, branches: 95, functions: 100, lines: 100 },
    './src/modules/chatbot/limitador.js': { statements: 100, branches: 95, functions: 100, lines: 100 },
    // Almacenamiento y subida de archivos (F2C): seguridad (path-traversal, tipos, límites) con cobertura total.
    './src/storage/*.js': { statements: 100, branches: 95, functions: 100, lines: 100 },
    './src/middlewares/subirArchivo.js': { statements: 100, branches: 95, functions: 100, lines: 100 },
    './src/utils/sesion.js': { statements: 100, branches: 95, functions: 100, lines: 100 },
    // Endurecimiento: registros (sin datos sensibles) y límite de intentos fallidos de /auth. Cobertura casi total.
    './src/config/logger.js': { statements: 100, branches: 95, functions: 100, lines: 100 },
    './src/middlewares/requestLogger.js': { statements: 100, branches: 95, functions: 100, lines: 100 },
    './src/middlewares/limiteIntentos.js': { statements: 100, branches: 95, functions: 100, lines: 100 },
    './src/modules/auth/auth.limites.js': { statements: 100, branches: 95, functions: 100, lines: 100 },
    // Capa Socket.io del chatbot: se prueba contra un servidor efímero real (chat.socket.test.js).
    './src/modules/chatbot/chat.socket.js': { statements: 100, branches: 90, functions: 100, lines: 100 },
  },
};
