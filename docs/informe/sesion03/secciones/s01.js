'use strict';

// Sección 1 — Presentación, objetivos y entorno.

const { h1, h2, parrafo, lista, tabla, caja, refTabla } = require('../../util');
const { ev, d } = require('../datos03');

const dep = ev.dependencias.dependencies;
const v = (s) => String(s).replace(/^[\^~]/, '');

module.exports = [
  h1('Presentación'),

  parrafo(
    'Este documento reúne las evidencias de la **Sesión 3: configuración del backend con Node.js, Express y estructura modular**, de la asignatura *Plataformas para el Desarrollo de Aplicaciones* (Unidad III, proyecto integrador). ' +
      'La guía de la sesión propone configurar el entorno del servidor, instalar las dependencias, organizar el código por módulos y comprobar que el servidor recibe y responde solicitudes HTTP. ' +
      'Usa como ejemplo un sistema de inventario y ventas, y pide a cada equipo adaptarla a su propio proyecto.'
  ),
  parrafo(
    '**Clinipet** es la plataforma web SaaS multi-clínica de gestión de citas veterinarias de este equipo (su nombre anterior era VetSaaS; el repositorio conserva ese nombre en su primer commit). ' +
      `Su backend ya estaba desarrollado más allá de lo que exige la sesión: tiene conexión a PostgreSQL, autenticación con JWT y ${d.openapi.operaciones} operaciones documentadas. ` +
      'Por eso el documento muestra cómo ese backend cumple cada punto de la guía, con evidencia real tomada de la ejecución, y explica las pocas diferencias de forma.'
  ),

  ...caja(
    'Cómo se obtuvo la evidencia',
    [
      `Las respuestas, las capturas y la recarga automática se tomaron con el backend en marcha (${'`npm run dev`'}), el ${new Date(ev.fecha).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Lima' })}, con Node.js ${ev.node} y npm ${ev.npm}.`,
      'Las capturas del navegador son de las rutas reales de la API; la del repositorio es la página pública de GitHub. Los resultados de consola se copian tal cual.',
    ],
    'info'
  ),

  h1('Objetivos'),
  parrafo('**Objetivo general.** Configurar un entorno de desarrollo backend con Node.js y Express, con una estructura modular que organice los componentes y funcionalidades de la aplicación.', { keepNext: true }),
  parrafo(`La ${refTabla('objetivos')} resume los siete objetivos específicos de la guía y dónde queda cumplido cada uno.`, { keepNext: true }),
  ...tabla({
    clave: 'objetivos',
    titulo: 'Objetivos específicos de la sesión y su cumplimiento.',
    fuente: 8.5,
    columnas: [
      { t: 'N.º', w: 5 },
      { t: 'Objetivo específico (guía)', w: 38 },
      { t: 'Cómo se cumple en Clinipet', w: 57 },
    ],
    filas: [
      ['1', 'Comprender Node.js como entorno de ejecución en el servidor.', `El backend corre sobre Node.js (${ev.node}); el proyecto declara \`engines.node >= 18\`.`],
      ['2', 'Instalar y configurar Express para un servidor HTTP.', `Express ${v(dep.express)} configurado en \`src/app.js\` y arrancado desde \`src/server.js\`.`],
      ['3', 'Inicializar el proyecto y gestionar dependencias con npm.', '`backend/package.json` con scripts, dependencias y `package-lock.json`.'],
      ['4', 'Implementar una estructura modular.', 'Carpeta `src/modules/` con 16 módulos; cada uno separa rutas, controlador, servicio, reglas y validación.'],
      ['5', 'Configurar rutas y endpoints iniciales.', '`GET /`, `GET /api/health` y las rutas de cada módulo bajo `/api`.'],
      ['6', 'Variables de entorno y buenas prácticas de seguridad.', '`.env` (no versionado), `.env.example`, `.gitignore`, `helmet`, CORS por origen y límite de intentos de acceso.'],
      ['7', 'Publicar el código en GitHub.', `Repositorio público con ${ev.git.commits.length} commits visibles y CI en verde (secciones «Repositorio» y «Evidencias»).`],
    ],
  }),

  h1('Entorno de desarrollo'),
  parrafo('La guía pide verificar que Node.js y npm estén instalados antes de empezar. Las versiones con las que se trabajó son:', { keepNext: true }),
  ...tabla({
    clave: 'entorno',
    titulo: 'Herramientas del entorno y paquetes principales del backend.',
    fuente: 8.5,
    columnas: [
      { t: 'Herramienta', w: 20 },
      { t: 'Versión', w: 18 },
      { t: 'Para qué se usa', w: 62 },
    ],
    negritaPrimera: true,
    filas: [
      ['Node.js', ev.node, 'Entorno de ejecución de JavaScript en el servidor.'],
      ['npm', ev.npm, 'Administrador de paquetes: instala y gestiona las dependencias.'],
      ['Git', ev.git.version.replace('git version ', ''), 'Control de versiones y publicación en GitHub.'],
      ['Express', v(dep.express), 'Framework para crear el servidor HTTP, las rutas y el middleware.'],
      ['cors', v(dep.cors), 'Controla las solicitudes de otros orígenes, como el frontend React.'],
      ['dotenv', v(dep.dotenv), 'Carga las variables de entorno desde el archivo `.env`.'],
    ],
  }),
  parrafo(
    'Las tres últimas filas son los paquetes que instala la guía. El backend usa además Prisma y PostgreSQL, Zod, JWT, `helmet`, Socket.io y otras dependencias propias del proyecto, que no pertenecen al alcance de esta sesión.'
  ),
];
