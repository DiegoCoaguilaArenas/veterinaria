'use strict';

// Sección 4 — Verificación, actividades, repositorio, evidencias, diferencias y conclusiones.

const fs = require('fs');
const path = require('path');
const { h1, h2, parrafo, lista, tabla, caja, codigo, figura, nota, refTabla } = require('../../util');
const { RAIZ, ev, d, fig, ORDEN_FIGURAS, figura03, figurasUsadas } = require('../datos03');
figurasUsadas.length = 0; // el módulo se carga dos veces (ensayo y real)

const CAPT = (f) => path.join(__dirname, '..', 'capturas', f);
const rutaEv = (r) => ev.rutas.find((x) => x.ruta === r);

// Módulos con su archivo de rutas (se cuentan en disco para no afirmar de más).
const modulos = fs.readdirSync(path.join(RAIZ, 'backend/src/modules'));
const conRutas = modulos.filter((m) => fs.readdirSync(path.join(RAIZ, 'backend/src/modules', m)).some((f) => f.endsWith('.routes.js')));

const ultimoCi = ev.ci && ev.ci[0];
const ciOk = ev.ci && ev.ci.every((r) => r.estado === 'completed/success');

const elementos = [
  h1('Verificación del backend'),
  parrafo(
    `La guía pide comprobar siete puntos una vez configurado el proyecto. La ${refTabla('verificacion')} los recoge con el resultado real y la evidencia correspondiente; las pruebas se hicieron desde el navegador, con el backend en marcha mediante \`npm run dev\`.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'verificacion',
    titulo: 'Lista de verificación de la guía y resultado obtenido.',
    fuente: 8.5,
    columnas: [
      { t: 'N.º', w: 5 },
      { t: 'Comprobación', w: 25 },
      { t: 'Resultado', w: 46 },
      { t: 'Evidencia', w: 24 },
    ],
    filas: [
      ['1', 'El servidor inicia correctamente.', 'Cumple: la consola indica «API Clinipet escuchando en http://localhost:3000».', 'Sección «Servidor Express»'],
      ['2', 'La ruta principal responde por HTTP.', `Cumple: \`GET /\` responde ${rutaEv('/').estado}.`, `${fig('bienvenida')}`],
      ['3', 'La ruta de un módulo funciona.', `Cumple: \`/api/public/etiquetas\` responde ${rutaEv('/api/public/etiquetas').estado}; \`/api/productos\` responde ${rutaEv('/api/productos').estado} sin sesión.`, `${fig('etiquetas')} y ${fig('protegida')}`],
      ['4', 'Las respuestas están en formato JSON.', `Cumple: \`Content-Type: ${rutaEv('/').tipo}\` en todas las respuestas, incluidos los errores.`, `${fig('salud')} y ${fig('noexiste')}`],
      ['5', 'Los cambios se reflejan con la recarga automática.', 'Cumple: al guardar un archivo, `node --watch` reinicia el servidor.', 'Bloque de consola siguiente'],
      ['6', 'CORS está habilitado.', `Cumple: para el origen del frontend responde \`Access-Control-Allow-Origin: ${ev.cors.cors}\`.`, 'Bloque de consola siguiente'],
      ['7', 'El proyecto tiene estructura modular.', `Cumple: ${modulos.length} módulos en \`src/modules/\`.`, 'Sección «Estructura modular»'],
    ],
  }),

  h2('Capturas de las respuestas'),
  ...figura03({ clave: 'bienvenida', archivo: CAPT('01-bienvenida.png'), titulo: 'Respuesta de `GET http://localhost:3000/` en el navegador: la ruta principal.', anchoCm: 13 }),
  ...figura03({ clave: 'salud', archivo: CAPT('02-salud.png'), titulo: 'Respuesta de `GET http://localhost:3000/api/health`: comprobación de vida de la API.', anchoCm: 13 }),
  ...figura03({ clave: 'etiquetas', archivo: CAPT('03-ruta-publica-etiquetas.png'), titulo: 'Respuesta de `GET http://localhost:3000/api/public/etiquetas`: ruta pública de un módulo (JSON).', anchoCm: 13 }),
  ...figura03({ clave: 'protegida', archivo: CAPT('04-ruta-protegida-401.png'), titulo: 'Respuesta de `GET http://localhost:3000/api/productos` sin sesión: 401, el módulo está montado y protegido.', anchoCm: 13 }),
  ...figura03({ clave: 'noexiste', archivo: CAPT('05-ruta-inexistente-404.png'), titulo: 'Respuesta de `GET http://localhost:3000/api/nope`: una ruta inexistente responde 404 en JSON.', anchoCm: 13 }),
  ...figura03({ clave: 'swagger', archivo: CAPT('06-swagger.png'), titulo: 'Documentación interactiva de la API (Swagger UI) en `http://localhost:3000/api/docs`.', anchoCm: 14 }),

  h2('Recarga automática y CORS'),
  parrafo('Para comprobar la recarga se guardó `src/app.js` sin cambiar su contenido (solo su fecha de modificación). Esta es la salida real de la consola:', { keepNext: true }),
  ...codigo(ev.recarga),
  parrafo('Para comprobar CORS se envió una petición con el origen del frontend en la cabecera `Origin`. Resultado real:', { keepNext: true }),
  ...codigo(['GET /api/health', 'Origin: http://localhost:5173', '', `${ev.cors.estado}`, `Access-Control-Allow-Origin: ${ev.cors.cors}`]),

  h1('Actividades y trabajo autónomo'),
  h2('Actividades prácticas'),
  ...tabla({
    clave: 'actividades',
    titulo: 'Actividades prácticas de la guía y su resultado.',
    fuente: 8.5,
    columnas: [
      { t: 'Actividad', w: 30 },
      { t: 'Resultado esperado', w: 28 },
      { t: 'Resultado en Clinipet', w: 42 },
    ],
    filas: [
      ['1. Configuración del proyecto', 'Proyecto Node.js inicializado y dependencias instaladas.', '`backend/package.json` con Express, cors y dotenv instalados (más las del proyecto).'],
      ['2. Implementación del servidor', 'Servidor HTTP en el puerto 3000.', '`src/app.js` y `src/server.js`; arranca con `npm run dev`.'],
      ['3. Estructura modular', 'Backend organizado y listo para la API.', `${modulos.length} módulos en \`src/modules/\`, con \`config\`, \`middlewares\` y \`routes\`.`],
      ['4. Primera ruta de la API', 'Endpoint que responda en JSON.', '`GET /`, `GET /api/health` y las rutas de cada módulo.'],
      ['5. Publicación en GitHub', 'Código disponible en GitHub.', '`github.com/DiegoCoaguilaArenas/veterinaria`, rama `main`.'],
    ],
  }),

  h2('Trabajo autónomo'),
  ...tabla({
    clave: 'autonomo',
    titulo: 'Actividades de trabajo autónomo y su estado.',
    fuente: 8.5,
    columnas: [
      { t: 'N.º', w: 5 },
      { t: 'Actividad', w: 36 },
      { t: 'Estado y detalle', w: 59 },
    ],
    filas: [
      ['1', 'Completar la estructura según los módulos del Hito 1.', `Cumplido. El backend tiene ${modulos.length} módulos: los del Hito 1 y los ampliados después (tienda, adopción, horarios y recomendaciones).`],
      ['2', 'Crear los archivos iniciales de rutas.', `Cumplido: ${conRutas.length} de ${modulos.length} módulos tienen su archivo \`*.routes.js\`.`],
      ['3', 'Configurar las variables de entorno.', 'Cumplido: `.env` local, `.env.example` versionado y `.env` ignorado por Git.'],
      ['4', 'Verificar que el servidor inicia.', 'Cumplido: `npm run dev` y las verificaciones de este documento.'],
      ['5', 'Al menos una ruta de prueba por módulo principal.', `Superado: las rutas son reales y están documentadas (${d.openapi.operaciones} operaciones en Swagger) y probadas (${d.backend.suites} suites y ${d.backend.tests} pruebas automáticas).`],
      ['6', 'Actualizar el README con instalación y ejecución.', '`backend/README.md`: secciones «Instalación y ejecución» y «Verificación rápida».'],
      ['7', 'Publicar los cambios en GitHub.', 'Cumplido: ver la sección siguiente.'],
    ],
  }),

  h1('Repositorio en GitHub'),
  parrafo(
    `El código está publicado en el repositorio \`${ev.git.remoto.split(/\s+/)[1].replace('https://github.com/', '').replace('.git', '')}\`, en la rama \`main\`. La ${fig('github')} muestra la página del repositorio y sus commits. Los últimos commits son:`,
    { keepNext: true }
  ),
  ...codigo(ev.git.commits),
  ...figura03({ clave: 'github', archivo: CAPT('07-github.png'), titulo: 'Página del repositorio en GitHub: carpetas del proyecto, commits y estado de la integración continua.', anchoCm: 14 }),
  parrafo(
    `El repositorio versiona ${ev.git.archivos} archivos y deja fuera los secretos y los generados (\`.env\`, \`node_modules\`, \`uploads\`, \`coverage\`). El archivo \`.env\` no está en el repositorio, como comprobó \`git check-ignore\`.`
  ),

  h2('Integración continua'),
  ...(ultimoCi
    ? [
        parrafo(
          `Cada \`push\` ejecuta el flujo de GitHub Actions (\`.github/workflows/ci.yml\`). ${ev.ci.length} ejecuciones consultadas en la API de GitHub; ${ciOk ? 'todas terminaron con éxito' : 'revisar: no todas terminaron con éxito'}. La ${refTabla('ci')} detalla la última (ejecución ${ultimoCi.numero}, commit \`${ultimoCi.commit}\`).`,
          { keepNext: true }
        ),
        ...tabla({
          clave: 'ci',
          titulo: `Trabajos de la última ejecución del CI en GitHub (ejecución ${ultimoCi.numero}).`,
          fuente: 8.5,
          columnas: [
            { t: 'Trabajo', w: 56 },
            { t: 'Resultado', w: 22 },
            { t: 'Duración', w: 22 },
          ],
          filas: ultimoCi.jobs.map((j) => [j.nombre, j.resultado === 'success' ? 'Éxito' : j.resultado, `${j.segundos} s`]),
          origen: 'API pública de GitHub Actions.',
        }),
      ]
    : [parrafo('No se pudo consultar el estado de la integración continua en la API de GitHub al generar este documento.')]),

  h1('Evidencias requeridas'),
  parrafo(`La ${refTabla('evidencias')} corresponde a la tabla «Evidencias requeridas» de la guía (sección 6.1).`, { keepNext: true }),
  ...tabla({
    clave: 'evidencias',
    titulo: 'Evidencias requeridas de la sesión y dónde verlas.',
    fuente: 8.5,
    columnas: [
      { t: 'N.º', w: 5 },
      { t: 'Evidencia', w: 18 },
      { t: 'Descripción (guía)', w: 27 },
      { t: 'Dónde verla', w: 40 },
      { t: 'Estado', w: 10 },
    ],
    filas: [
      ['1', 'Proyecto backend', 'Proyecto Node.js inicializado y dependencias instaladas.', '`backend/package.json`; secciones «Inicialización del proyecto» y «Entorno».', 'Cumple'],
      ['2', 'Servidor Express', 'Servidor HTTP funcionando correctamente.', `Secciones «Servidor Express» y «Verificación»; ${fig('bienvenida')} y ${fig('salud')}.`, 'Cumple'],
      ['3', 'Estructura modular', 'Carpetas y archivos según las funcionalidades.', 'Sección «Estructura modular» (árbol real de `backend/`).', 'Cumple'],
      ['4', 'Rutas de prueba', 'Al menos una ruta funcional por módulo principal.', `${fig('etiquetas')}, ${fig('protegida')} y ${conRutas.length} archivos de rutas (uno por módulo).`, 'Cumple'],
      ['5', 'Variables de entorno', '`.env`, `.env.example` y `.gitignore` bien configurados.', 'Sección «Variables de entorno y seguridad básica».', 'Cumple'],
      ['6', 'Repositorio GitHub', 'Código fuente actualizado y disponible.', `\`github.com/DiegoCoaguilaArenas/veterinaria\`; ${fig('github')}.`, 'Cumple'],
      ['7', 'README', 'Instrucciones de instalación y ejecución.', '`backend/README.md` («Instalación y ejecución» y «Verificación rápida»).', 'Cumple'],
    ],
  }),

  h1('Diferencias con la guía y dificultades'),
  h2('Diferencias respecto a la guía'),
  ...lista([
    '**Módulos CommonJS en lugar de módulos ES.** La guía indica `"type": "module"` con `import/export`. El backend usa CommonJS (`require`) porque Prisma, Jest y las más de 8000 pruebas automáticas están preparados para él; cambiarlo no aportaría funcionalidad.',
    '**`node --watch` en lugar de Nodemon.** Hace lo mismo (reiniciar al guardar) y viene incluido en Node.js, sin una dependencia más.',
    '**Nombres en español.** El módulo se llama `productos` y no `products`; la conexión está en `config/prisma.js` y el manejo de errores en `middlewares/errorHandler.js`. Las rutas de negocio cuelgan de `/api`.',
    '**Mayor alcance.** La guía no exige base de datos, autenticación ni CRUD; Clinipet ya los tiene. Esta sesión se documentó sobre esa base, sin recortarla.',
  ]),
  h2('Dificultades encontradas'),
  ...lista([
    '**La ruta principal no existía.** El backend solo tenía `/api/health`. Se añadió `GET /` con una prueba automática, y se excluyó de la prueba que compara las rutas de Express con la documentación OpenAPI, porque no forma parte de la API de negocio.',
    '**Faltaba el repositorio.** El proyecto no estaba bajo control de versiones. Se creó el repositorio, se comprobó que no entraran archivos con secretos y se publicó en GitHub.',
    '**Cambio de nombre del producto.** A mitad del trabajo, la plataforma pasó de llamarse VetSaaS a Clinipet. Se actualizó la marca visible en el código, la documentación y las capturas; los identificadores técnicos internos (por ejemplo, el nombre del paquete en `package.json`) se conservaron.',
    '**Las rutas de verificación de la guía no coinciden con las reales.** `/api/products` no existe; su equivalente es `/api/productos`, que exige sesión. Se documentó la equivalencia en el README y en este documento.',
  ]),
  h2('Lo que no se verificó'),
  ...lista([
    'El despliegue en un servicio de nube (Render y Neon): no forma parte de esta sesión y no se ha realizado.',
    'La conexión a la base de datos en esta verificación: las rutas probadas no consultan la base. Las pruebas contra PostgreSQL real corren en el CI y se ejecutaron en la máquina de desarrollo, pero no se repitieron como parte de esta sesión.',
  ]),

  h1('Conclusiones'),
  ...lista([
    'El backend de Clinipet cumple los siete objetivos específicos de la guía y las siete evidencias requeridas, con evidencia real de ejecución.',
    'La estructura modular (`routes → controller → service → rules`, con validación previa) separa las responsabilidades y permite agregar funcionalidades sin tocar las existentes.',
    'Las variables de entorno y el `.gitignore` mantienen los secretos fuera del repositorio, que ya está publicado y con la integración continua en verde.',
    'Las diferencias con la guía (CommonJS, `node --watch`, nombres en español) son deliberadas y no restan funcionalidad: se documentan en el README del backend y en este informe.',
  ]),
];

// Las referencias «Figura N» del texto usan el orden fijo de ORDEN_FIGURAS: debe coincidir con el orden real de inserción.
if (JSON.stringify(figurasUsadas) !== JSON.stringify(ORDEN_FIGURAS)) {
  throw new Error(`Orden de figuras: el texto supone ${ORDEN_FIGURAS.join(', ')} pero el documento inserta ${figurasUsadas.join(', ')}`);
}

module.exports = elementos;
