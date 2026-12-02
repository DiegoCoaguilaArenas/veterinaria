'use strict';

// Sección 3 — Estructura modular, primer módulo y variables de entorno.

const path = require('path');
const { h1, h2, parrafo, lista, tabla, caja, codigo, figura, nota, refTabla } = require('../../util');
const { ev, leer, extracto, linea, arbol, archivosModulo, fig } = require('../datos03');

const CAPT = (f) => path.join(__dirname, '..', 'capturas', f);

const RUTAS = 'backend/src/routes/index.js';
const lImport = linea(RUTAS, "const productoRoutes = require('../modules/productos/producto.routes');");
const lUse = linea(RUTAS, "router.use('/productos', productoRoutes);");
const PR = 'backend/src/modules/productos/producto.routes.js';
const lLectura = linea(PR, '// Lectura: el personal');
const lApi = linea('backend/src/app.js', "app.use('/api', routes);");

const noComentarios = (rel) => leer(rel).split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'));
const envEjemplo = noComentarios('backend/.env.example').slice(0, 6);
const gitignoreBackend = noComentarios('backend/.gitignore');
const rutaEv = (r) => ev.rutas.find((x) => x.ruta === r);

module.exports = [
  h1('Estructura modular'),

  parrafo(
    'Una aplicación backend no debe concentrar todas sus rutas, operaciones y reglas de negocio en un solo archivo. La guía propone separar responsabilidades en carpetas (`config`, `middlewares`, `modules`, `routes`) y, dentro de cada módulo, en rutas, controlador y servicio. ' +
      `Clinipet sigue esa propuesta y la amplía con reglas puras y esquemas de validación. A continuación se muestra la estructura real del backend.`,
    { keepNext: true }
  ),
  ...codigo(arbol()),
  nota('Estructura real de `backend/`, generada leyendo las carpetas del proyecto (se omiten `node_modules`, `coverage` y `uploads`).'),

  parrafo(`La ${refTabla('responsabilidades')} relaciona cada componente de la guía con el archivo o carpeta que lo cumple en el proyecto.`, { keepNext: true }),
  ...tabla({
    clave: 'responsabilidades',
    titulo: 'Responsabilidad de cada componente y su equivalente en Clinipet.',
    fuente: 8.5,
    columnas: [
      { t: 'Componente', w: 16 },
      { t: 'Responsabilidad (guía)', w: 33 },
      { t: 'En Clinipet', w: 51 },
    ],
    negritaPrimera: true,
    filas: [
      ['config', 'Configuraciones y conexiones externas.', '`src/config/`: `env.js` (variables validadas), `prisma.js` (conexión a PostgreSQL) y `logger.js`.'],
      ['middlewares', 'Funciones intermedias que procesan las solicitudes.', '`src/middlewares/`: `authenticate`, `authorize`, `tenantScope`, `validate`, `notFound`, `errorHandler`, entre otros.'],
      ['modules', 'Funcionalidades principales del sistema.', '`src/modules/<módulo>/`, 16 módulos (`auth`, `clinicas`, `citas`, `productos`, ...).'],
      ['routes', 'Centraliza y registra las rutas de los módulos.', '`src/routes/index.js`, montado en `app.js` bajo `/api`.'],
      ['controllers', 'Reciben la solicitud HTTP y preparan la respuesta.', '`<módulo>.controller.js`. No acceden a la base de datos.'],
      ['services', 'Lógica de negocio y operaciones del sistema.', '`<módulo>.service.js`. No usan `req` ni `res`.'],
      ['(adicional)', 'No está en la guía.', '`<módulo>.rules.js` (reglas puras) y `<módulo>.schema.js` (validación con Zod).'],
      ['app.js', 'Configura Express y registra los componentes.', '`src/app.js`.'],
      ['server.js', 'Inicia el servidor HTTP.', '`src/server.js`.'],
    ],
  }),

  parrafo('Cada módulo repite el mismo patrón. Por ejemplo, el módulo `productos` contiene:', { keepNext: true }),
  ...codigo(['src/modules/productos/', ...archivosModulo('productos').map((a, i, arr) => `${i === arr.length - 1 ? '└' : '├'}── ${a}`)]),
  parrafo('El flujo de una solicitud es siempre `routes → controller → service → rules`, con la validación (`schema`) aplicada antes del controlador.'),

  h1('Primer módulo: productos'),
  parrafo(
    'La guía implementa un primer módulo de prueba (`products`) con una única ruta que responde un JSON, para entender cómo se organiza una funcionalidad. ' +
      'En Clinipet el equivalente es el módulo `productos` (la tienda de cada clínica), que además de la ruta de prueba ya tiene sus operaciones reales. Se registra en dos pasos, igual que en la guía.'
  ),
  parrafo(`**Paso 1.** \`src/routes/index.js\` importa el módulo (línea ${lImport}) y lo monta en \`/productos\` (línea ${lUse}):`, { keepNext: true }),
  ...codigo([...extracto(RUTAS, lImport, lImport), '// ...', ...extracto(RUTAS, lUse, lUse)]),
  parrafo(`**Paso 2.** \`src/app.js\` registra todas las rutas bajo el prefijo \`/api\` (línea ${lApi}), de modo que el módulo responde en \`/api/productos\`:`, { keepNext: true }),
  ...codigo(extracto('backend/src/app.js', lApi, lApi)),
  parrafo('La ruta de listado del módulo, tal como está en `producto.routes.js`, encadena los middlewares de seguridad antes del controlador:', { keepNext: true }),
  ...codigo(extracto(PR, lLectura, lLectura + 7)),

  parrafo(`La ${refTabla('rutas')} compara las direcciones que menciona la guía con las reales y muestra lo que respondió el servidor en la verificación.`, { keepNext: true }),
  ...tabla({
    clave: 'rutas',
    titulo: 'Rutas de verificación de la guía y sus equivalentes reales.',
    fuente: 8.5,
    columnas: [
      { t: 'Guía', w: 24 },
      { t: 'Clinipet', w: 30 },
      { t: 'Respuesta obtenida', w: 46 },
    ],
    filas: [
      ['`GET /`', '`GET /`', `${rutaEv('/').estado}: JSON «API de Clinipet funcionando».`],
      ['—', '`GET /api/health`', `${rutaEv('/api/health').estado}: estado, tiempo activo y fecha.`],
      ['`GET /api/products` (listado)', '`GET /api/public/etiquetas` (ruta pública de un módulo)', `${rutaEv('/api/public/etiquetas').estado}: catálogo de etiquetas de búsqueda.`],
      ['`GET /api/products` (listado)', '`GET /api/productos` (personal de la clínica)', `${rutaEv('/api/productos').estado}: exige iniciar sesión, como debe ser.`],
      ['—', '`GET /api/nope` (no existe)', `${rutaEv('/api/nope').estado}: JSON con el código \`RUTA_NO_ENCONTRADA\`.`],
    ],
  }),
  ...caja(
    'Por qué `/api/products` no existe en Clinipet',
    `En la guía la ruta de prueba es pública y devuelve un texto fijo. En Clinipet el listado de productos es una operación real: el módulo se llama \`productos\` y, para el personal de la clínica, exige un token de sesión. Si se abre \`/api/productos\` sin sesión, el servidor responde 401 (${fig('protegida')}), lo que confirma que el módulo está montado y protegido.`,
    'aviso'
  ),

  h1('Variables de entorno y seguridad básica'),
  parrafo(
    'Las variables de entorno separan la configuración del código fuente. La guía pide un archivo `.env` con el puerto, la conexión a la base de datos y la clave de seguridad, y que ese archivo no se publique en GitHub. ' +
      'Clinipet define estas variables en `backend/.env`, y publica una plantilla sin datos sensibles, `backend/.env.example`:',
    { keepNext: true }
  ),
  ...codigo(envEjemplo),
  nota('Primeras variables de `backend/.env.example`. Son valores de ejemplo, no credenciales reales; el archivo completo documenta cada variable. El `.env` real no se muestra.'),

  parrafo('Para que `.env` no llegue al repositorio, el `.gitignore` del backend contiene:', { keepNext: true }),
  ...codigo(gitignoreBackend),
  parrafo('Git confirma que los tres archivos `.env` locales (raíz, backend y frontend) están ignorados. Esta es la salida real de `git check-ignore -v`, que indica la regla que aplica a cada uno:', { keepNext: true }),
  ...codigo(ev.git.ignorados.map((l) => l.replace('\t', '  ->  '))),

  parrafo(`Además de mantener los secretos fuera de Git, el backend aplica otras medidas básicas de seguridad, resumidas en la ${refTabla('seguridad')}.`, { keepNext: true }),
  ...tabla({
    clave: 'seguridad',
    titulo: 'Medidas de seguridad básicas del backend.',
    fuente: 8.5,
    columnas: [
      { t: 'Medida', w: 28 },
      { t: 'Dónde está', w: 30 },
      { t: 'Qué hace', w: 42 },
    ],
    negritaPrimera: true,
    filas: [
      ['Secretos fuera de Git', '`.gitignore` y `.env.example`', 'El `.env` real no se versiona; la plantilla solo trae valores de ejemplo.'],
      ['Clave de firma de sesiones', '`JWT_SECRET` en `.env`', 'Firma los tokens JWT; debe ser larga y aleatoria.'],
      ['CORS por origen', '`CORS_ORIGIN` y `app.js`', 'Solo el frontend indicado puede llamar a la API desde el navegador.'],
      ['Cabeceras de seguridad', '`helmet` en `app.js`', 'Política de contenido estricta, sin cabecera `X-Powered-By`.'],
      ['Límite de intentos de acceso', '`auth.limites.js`', 'Bloquea temporalmente tras varios inicios de sesión fallidos.'],
      ['Validación de entradas', '`<módulo>.schema.js` (Zod)', 'Rechaza datos con formato incorrecto antes de llegar a la lógica.'],
    ],
  }),
];
