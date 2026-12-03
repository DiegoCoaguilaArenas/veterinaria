'use strict';

// Sección 2 — Arquitectura interna, CRUD, códigos de estado y pruebas con Postman.

const path = require('path');
const fs = require('fs');
const { h1, h2, parrafo, lista, tabla, caja, codigo, nota, refTabla } = require('../../util');
const { ev, desde, peticion, recorte, imagen, capturaPostman } = require('../datos04');

const SERVICIO = 'backend/src/modules/servicios/servicio.service.js';
const RUTAS = 'backend/src/modules/servicios/servicio.routes.js';
const CONTROL = 'backend/src/modules/servicios/servicio.controller.js';

/** Fila «petición / esperado por la guía / obtenido» a partir del resultado real. */
const fila = (prefijo, descripcion, esperado) => {
  const p = peticion(prefijo);
  const ok = p.aserciones.every((a) => a.ok);
  return [descripcion, `\`${p.metodo} ${p.ruta.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')}\``, esperado, `${p.estado} ${p.textoEstado}`, ok ? 'Cumple' : 'Falla'];
};

/** Bloque con la respuesta real de una petición. */
const respuesta = (prefijo, max = 12) => {
  const p = peticion(prefijo);
  return codigo([`HTTP ${p.estado} ${p.textoEstado}`, ...(p.cuerpo ? recorte(p.cuerpo, max) : ['(sin cuerpo)'])]);
};

const swagger = path.join(__dirname, '..', 'capturas', 'swagger-servicios.png');

module.exports = [
  h1('Arquitectura interna de la API'),
  parrafo('Cada recurso es un módulo con la separación que pide la guía, ampliada con reglas y esquemas de validación:', { keepNext: true }),
  ...codigo([
    'React / Postman',
    '      |',
    '      v',
    'Express Router (servicio.routes.js)      sesión, rol, clínica y validación (middlewares)',
    '      |',
    '      v',
    'Controller (servicio.controller.js)      lee lo validado, llama al servicio y responde',
    '      |',
    '      v',
    'Service (servicio.service.js)            reglas de negocio y acceso a datos',
    '      |',
    '      v',
    'Fuente de datos: PostgreSQL con Prisma   (memoria en el modo de prueba)',
  ]),
  parrafo('**Rutas.** `servicio.routes.js` relaciona cada método con su controlador y encadena los middlewares. Ejemplo real de la ruta de registro:', { keepNext: true }),
  ...codigo(desde(RUTAS, '// Escritura: solo ADMIN_CLINICA', 8)),
  parrafo('**Registro del módulo** en `src/routes/index.js`:', { keepNext: true }),
  ...codigo(desde('backend/src/routes/index.js', "router.use('/servicios', servicioRoutes);", 1)),
  parrafo('**Controlador.** No contiene lógica de negocio ni accede a la base:', { keepNext: true }),
  ...codigo(desde(CONTROL, 'const crear = asyncHandler', 4)),

  h1('Implementación del CRUD: servicios'),
  parrafo(
    'La guía propone implementar el CRUD de productos con un arreglo en memoria y dejar la base de datos para la sesión siguiente. Clinipet ya usa **PostgreSQL con Prisma**, así que el servicio trabaja con la base real: las pruebas en Postman se hicieron contra ella, y las automáticas con Newman, sobre un almacenamiento en memoria con la misma lógica. Los archivos del módulo son:'
  ),
  ...codigo(['src/modules/servicios/', ...fs.readdirSync(path.join(__dirname, '../../../../backend/src/modules/servicios')).map((a, i, l) => `${i === l.length - 1 ? '└' : '├'}── ${a}`)]),
  parrafo('**Consultar** (listar y obtener uno). Todas las consultas filtran por la clínica del usuario, que sale del token y nunca del cuerpo:', { keepNext: true }),
  ...codigo(desde(SERVICIO, 'async function listar(tenantId', 14)),
  parrafo('**Crear.** Rechaza nombres repetidos dentro de la clínica (409):', { keepNext: true }),
  ...codigo(desde(SERVICIO, 'async function crear(tenantId', 4)),
  parrafo('**Actualizar parcialmente** (PATCH de estado) y **eliminar**. El borrado solo se permite si el servicio no tiene citas:', { keepNext: true }),
  ...codigo(desde(SERVICIO, 'async function cambiarEstado', 8)),
  ...codigo(desde(SERVICIO, 'const citas = await prisma.cita.count', 9)),
  parrafo('La validación de entradas se hace con **Zod** (la guía la deja para la sesión 6; el proyecto ya la tiene). Este es el esquema de registro:', { keepNext: true }),
  ...codigo(desde('backend/src/modules/servicios/servicio.schema.js', 'const crearServicioSchema', 11)),
  ...imagen(swagger, 'El recurso «Servicios» en la documentación interactiva de la API (Swagger UI), con sus métodos HTTP.', 15),

  h1('Códigos de estado HTTP'),
  parrafo(`La API usa los códigos de la guía y respuestas JSON con la misma estructura. La ${refTabla('codigos')} indica cuándo se emite cada uno; los marcados con la petición se observaron al ejecutar la colección.`, { keepNext: true }),
  ...tabla({
    clave: 'codigos',
    titulo: 'Códigos de estado usados por la API.',
    fuente: 8.5,
    columnas: [
      { t: 'Código', w: 10 },
      { t: 'Cuándo lo usa Clinipet', w: 66 },
      { t: 'Observado en', w: 24 },
    ],
    filas: [
      ['200', 'Consulta, actualización o inicio de sesión correctos.', 'Peticiones 01, 03, 04, 05'],
      ['201', 'Registro de un recurso.', 'Peticiones 02 y 18'],
      ['204', 'Eliminación correcta, sin cuerpo.', 'Peticiones 06 y 22'],
      ['400', 'Datos inválidos (`VALIDATION_ERROR`), con la lista de campos.', 'Peticiones 09 y 10'],
      ['401', 'Sin sesión o token inválido.', 'Petición 14'],
      ['403', 'El rol no permite la operación.', 'Petición 16'],
      ['404', 'El recurso no existe, o es de otra clínica.', 'Peticiones 07, 08, 11, 12'],
      ['409', 'Conflicto: nombre repetido, o servicio con citas.', 'Petición 13'],
      ['422', 'Datos válidos que no cumplen una regla de negocio (por ejemplo, fuera del horario).', 'No incluido en esta colección'],
      ['429 / 500', 'Demasiados intentos de acceso; error inesperado del servidor.', 'No incluido en esta colección'],
    ],
  }),
  parrafo('Respuesta correcta al registrar (201):', { keepNext: true }),
  ...respuesta('02', 13),
  parrafo('Respuesta de error de validación (400), que indica el campo que falla:', { keepNext: true }),
  ...respuesta('09', 14),

  h1('Pruebas de la API con Postman'),
  parrafo(
    'La colección «Clinipet - Sesión 4» (`docs/informe/sesion04/postman/`) reúne las peticiones numeradas de la guía y su entorno. Para repetirlas: iniciar el backend con `npm run dev`, importar los dos archivos en Postman, elegir el entorno y ejecutar las peticiones en orden. La 00 guarda el token y la 02 guarda el identificador del servicio creado, así que las demás no requieren copiar nada.'
  ),
  parrafo(`La ${refTabla('pruebas')} cruza las pruebas de la guía con el resultado real obtenido.`, { keepNext: true }),
  ...tabla({
    clave: 'pruebas',
    titulo: 'Pruebas pedidas por la guía y resultado obtenido (ejecución con Newman; en Postman se confirmaron los mismos códigos).',
    fuente: 8,
    columnas: [
      { t: 'Prueba', w: 26 },
      { t: 'Petición', w: 32 },
      { t: 'Esperado', w: 12 },
      { t: 'Obtenido', w: 18 },
      { t: 'Estado', w: 12 },
    ],
    filas: [
      fila('01', '1. Listar', '200'),
      fila('03', '2. Consultar uno', '200'),
      fila('02', '3. Registrar', '201'),
      fila('04', '4. Actualizar (PUT)', '200'),
      fila('05', 'Actualizar parcial (PATCH)', '200'),
      fila('06', '5. Eliminar', '200 o 204'),
      fila('08', '6. Consultar inexistente', '404'),
      fila('09', '6. Registrar sin nombre', '400'),
      fila('10', '6. Precio negativo', '400'),
      fila('11', '6. Actualizar inexistente', '404'),
      fila('12', '6. Eliminar inexistente', '404'),
      fila('13', 'Nombre repetido', '409'),
      fila('14', 'Sin sesión', '401'),
      fila('16', 'Rol sin permiso', '403'),
    ],
  }),
  parrafo('Resumen de la ejecución completa por consola (Newman):', { keepNext: true }),
  ...codigo(
    // Solo la tabla final de Newman (desde su primera línea de guiones).
    (() => {
      const l = fs.readFileSync(path.join(__dirname, '..', 'newman-salida.txt'), 'utf8').split(/\r?\n/);
      const cola = l.slice(-30);
      return cola.slice(cola.findIndex((x) => /^-{10,}/.test(x))).filter((x) => x.trim());
    })()
  ),

  h2('Capturas en Postman'),
  ...capturaPostman('p01'),
  ...capturaPostman('p02'),
  ...capturaPostman('p03'),
  ...capturaPostman('p04'),
  ...capturaPostman('p05'),
  ...capturaPostman('p06'),
  ...capturaPostman('p07'),
  ...capturaPostman('p08'),
  ...capturaPostman('p09'),
  ...capturaPostman('p10'),
  ...capturaPostman('p11'),
  ...capturaPostman('p12'),
  ...capturaPostman('p13'),

  h2('Segundo recurso con CRUD: mascotas'),
  parrafo('El trabajo autónomo pide un segundo recurso. `mascotas` tiene su módulo con rutas, controlador y servicio, y lo usa el cliente dueño de la mascota. Resultado real de sus peticiones:', { keepNext: true }),
  ...tabla({
    clave: 'mascotas',
    titulo: 'CRUD del recurso mascotas (rol CLIENTE).',
    fuente: 8,
    columnas: [
      { t: 'Operación', w: 26 },
      { t: 'Petición', w: 32 },
      { t: 'Esperado', w: 12 },
      { t: 'Obtenido', w: 18 },
      { t: 'Estado', w: 12 },
    ],
    filas: [fila('18', 'Crear', '201'), fila('19', 'Listar', '200'), fila('20', 'Consultar', '200'), fila('21', 'Actualizar', '200'), fila('22', 'Eliminar', '204')],
  }),
  ...capturaPostman('p14'),
  ...capturaPostman('p15'),
];
