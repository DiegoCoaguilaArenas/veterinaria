'use strict';

// Sección 2 — Inicialización del proyecto y servidor Express.

const { h1, h2, parrafo, tabla, codigo, nota, refTabla } = require('../../util');
const { ev, extracto, linea } = require('../datos03');

const dep = ev.dependencias.dependencies;
const scripts = ev.dependencias.scripts;
const v = (s) => String(s).replace(/^[\^~]/, '');

// Fragmentos REALES de src/app.js: la línea de cada uno se busca por su texto, para que el documento nunca cite código inexistente.
const APP = 'backend/src/app.js';
const iExpress = linea(APP, "const express = require('express');");
const cabecera = extracto(APP, iExpress, iExpress + 8);
const lApp = linea(APP, 'const app = express();');
const lJson = linea(APP, 'app.use(express.json(');
const lBienvenida = linea(APP, "app.get('/'");
const lRutas = linea(APP, "app.use('/api', routes);");
const lNotFound = linea(APP, 'app.use(notFound);');

const bienvenida = extracto(APP, lBienvenida - 2, lBienvenida + 3);
const arranque = extracto('backend/src/server.js', 1, 13);

const logArranque = [
  '> vetsaas-backend@1.0.0 dev',
  '> node --watch src/server.js',
  '',
  ...ev.recarga.filter((l) => l.includes('INFO')).map((l) => l.replace(/^\d\d:\d\d:\d\d /, '')),
];

module.exports = [
  h1('Inicialización del proyecto'),

  parrafo('La guía indica crear una carpeta independiente para el backend, inicializar npm e instalar las dependencias principales con estos comandos:', { keepNext: true }),
  ...codigo([
    'mkdir backend',
    'cd backend',
    'npm init -y',
    'npm install express cors dotenv',
    'npm install -D nodemon',
  ]),
  parrafo(
    `El backend de Clinipet ya estaba inicializado en la carpeta \`backend/\` y su \`package.json\` cubre esos mismos paquetes. La ${refTabla('equivalencias')} compara lo que pide la guía con lo que hay en el proyecto.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'equivalencias',
    titulo: 'Paquetes y scripts de la guía frente al proyecto.',
    fuente: 8.5,
    columnas: [
      { t: 'Guía', w: 26 },
      { t: 'Proyecto (backend/package.json)', w: 40 },
      { t: 'Observación', w: 34 },
    ],
    filas: [
      ['`express`', `\`express\` ${dep.express}`, 'Igual.'],
      ['`cors`', `\`cors\` ${dep.cors}`, 'Igual. Se configura con el origen del frontend (`CORS_ORIGIN`).'],
      ['`dotenv`', `\`dotenv\` ${dep.dotenv}`, 'Igual. Se carga en `src/config/env.js`.'],
      ['`nodemon` (desarrollo)', '`node --watch` (incluido en Node.js)', 'Misma función, sin una dependencia más.'],
      ['`"type": "module"` (import/export)', 'CommonJS (`require`)', 'Diferencia deliberada; se explica en la sección de diferencias.'],
      ['`"start": "node src/server.js"`', `\`"start": "${scripts.start}"\``, 'Igual.'],
      ['`"dev": "nodemon src/server.js"`', `\`"dev": "${scripts.dev}"\``, 'Recarga automática al guardar.'],
    ],
  }),
  parrafo('Los scripts de ejecución del `package.json` real son estos (el archivo tiene además los de Prisma, pruebas y Postman):', { keepNext: true }),
  ...codigo([
    '"scripts": {',
    `  "dev": "${scripts.dev}",`,
    `  "start": "${scripts.start}",`,
    `  "start:prod": "${scripts['start:prod']}",`,
    `  "test": "${scripts.test}",`,
    `  "lint": "${scripts.lint}"`,
    '}',
  ]),

  h1('Servidor Express'),
  parrafo(
    'La guía separa la configuración de la aplicación (`src/app.js`) del arranque del servidor (`src/server.js`). Clinipet conserva esa separación: `app.js` crea y configura Express y `server.js` solo lo pone a escuchar, lo que permite probar la aplicación sin abrir un puerto.'
  ),

  h2('Configuración de la aplicación: src/app.js'),
  parrafo('Fragmento real de las importaciones y de la creación de la aplicación:', { keepNext: true }),
  ...codigo([...cabecera.slice(0, 5), '// ...', ...extracto(APP, lApp, lApp)]),
  parrafo(
    `Después se registran los middlewares y las rutas, en este orden: el registro de peticiones, \`helmet\` (cabeceras de seguridad), \`cors\` y \`express.json\` (línea ${lJson}); la página de bienvenida (línea ${lBienvenida}); la documentación; las rutas de la API bajo \`/api\` (línea ${lRutas}); y al final el manejo de rutas inexistentes y de errores (línea ${lNotFound}).`
  ),
  parrafo('La ruta principal, equivalente a la «Ruta principal» de la guía, responde con un JSON de confirmación:', { keepNext: true }),
  ...codigo(bienvenida),

  h2('Arranque del servidor: src/server.js'),
  ...codigo(arranque.slice(0, 11)),
  parrafo('El puerto sale de la variable de entorno `PORT` (3000 por defecto), como indica la guía. Al ejecutar `npm run dev` la consola muestra:', { keepNext: true }),
  ...codigo(logArranque),
  nota('Resultado de `npm run dev` en la máquina de desarrollo. El nombre `vetsaas-backend` es el del paquete en `package.json`, un identificador técnico que se conserva.'),
];
