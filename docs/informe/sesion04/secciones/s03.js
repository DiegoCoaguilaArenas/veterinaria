'use strict';

// Sección 3 — Actividades, trabajo autónomo, repositorio, evidencias, diferencias, conclusiones y anexo (matriz).

const path = require('path');
const { h1, h2, parrafo, lista, tabla, codigo, nota, refTabla } = require('../../util');
const { ev, d, imagen, capturasPendientes } = require('../datos04');

const ROL = { SUPER_ADMIN: 'SA', ADMIN_CLINICA: 'AD', VETERINARIO: 'VE', CLIENTE: 'CL' };
const acceso = (e) => {
  if (e.publico) return 'Público';
  if (!e.roles) return 'Sesión';
  return e.roles.map((r) => ROL[r] || r).join(', ');
};

const porRecurso = new Map();
for (const e of ev.endpoints) {
  if (!porRecurso.has(e.etiqueta)) porRecurso.set(e.etiqueta, []);
  porRecurso.get(e.etiqueta).push(e);
}
const anexo = [];
let i = 0;
for (const [recurso, lista_] of porRecurso) {
  i += 1;
  anexo.push(
    ...tabla({
      clave: `matriz-${i}`,
      titulo: `Endpoints de «${recurso}».`,
      fuente: 7.5,
      columnas: [
        { t: 'Método', w: 9 },
        { t: 'Endpoint', w: 43 },
        { t: 'Operación', w: 36 },
        { t: 'Acceso', w: 12 },
      ],
      filas: lista_.map((e) => [e.metodo, `\`${e.ruta.replace(/\{(\w+)\}/g, ':$1')}\``, e.resumen, acceso(e)]),
    })
  );
}

const metodos = ev.endpoints.reduce((a, e) => ({ ...a, [e.metodo]: (a[e.metodo] || 0) + 1 }), {});
const pendientes = capturasPendientes().length;

module.exports = [
  h1('Actividades prácticas y trabajo autónomo'),
  h2('Actividades prácticas'),
  ...tabla({
    clave: 'actividades',
    titulo: 'Actividades prácticas de la guía.',
    fuente: 8.5,
    columnas: [
      { t: 'Actividad', w: 30 },
      { t: 'Resultado en Clinipet', w: 70 },
    ],
    filas: [
      ['1. Identificación de recursos', 'Tabla de recursos de la API, según el modelo de datos.'],
      ['2. Diseño de endpoints', `Matriz de ${ev.endpoints.length} operaciones del anexo (método, URL, operación y acceso).`],
      ['3. Implementación de CRUD', 'CRUD de `servicios`: GET, POST, PUT, PATCH y DELETE.'],
      ['4. Separación de responsabilidades', 'Rutas, controlador, servicio y esquema en cada módulo.'],
      ['5. Pruebas con Postman', `Colección «Clinipet - Sesión 4» (${ev.totales.peticiones} peticiones, ${ev.totales.aserciones} comprobaciones).`],
    ],
  }),
  h2('Trabajo autónomo'),
  ...tabla({
    clave: 'autonomo',
    titulo: 'Actividades de trabajo autónomo y su estado.',
    fuente: 8.5,
    columnas: [
      { t: 'N.º', w: 5 },
      { t: 'Actividad', w: 40 },
      { t: 'Estado', w: 55 },
    ],
    filas: [
      ['1', 'Completar la matriz de endpoints de todos los módulos.', 'Cumplido: anexo generado desde la especificación OpenAPI.'],
      ['2', 'CRUD de un segundo recurso.', 'Cumplido: `mascotas`.'],
      ['3', 'Organizar rutas, controladores y servicios.', 'Cumplido en todos los módulos.'],
      ['4', 'Respuestas JSON consistentes y códigos apropiados.', 'Cumplido: sección «Códigos de estado HTTP».'],
      ['5', 'Probar los endpoints con Postman.', pendientes ? `Colección lista y verificada con Newman; faltan ${pendientes} capturas de la aplicación de Postman.` : 'Cumplido: ver las capturas.'],
      ['6', 'Guardar las solicitudes en una colección.', 'Cumplido: `docs/informe/sesion04/postman/` (además, la colección completa de `backend/postman/`).'],
      ['7', 'Actualizar el repositorio GitHub.', 'Ver «Repositorio en GitHub».'],
    ],
  }),

  h1('Repositorio en GitHub'),
  parrafo(`El código está en \`github.com/DiegoCoaguilaArenas/veterinaria\`, rama \`main\`. Commits más recientes al generar este documento:`, { keepNext: true }),
  ...codigo(ev.git.commits),
  ...imagen(path.join(__dirname, '..', 'capturas', 'github.png'), 'Repositorio del proyecto en GitHub.', 14),
  nota('Los archivos de esta sesión (colección de Postman y este documento) se publican en el repositorio con un commit posterior a la captura.'),

  h1('Evidencias requeridas'),
  ...tabla({
    clave: 'evidencias',
    titulo: 'Evidencias requeridas por la guía (sección 9.1).',
    fuente: 8.5,
    columnas: [
      { t: 'N.º', w: 5 },
      { t: 'Evidencia', w: 20 },
      { t: 'Descripción', w: 30 },
      { t: 'Dónde verla', w: 45 },
    ],
    filas: [
      ['1', 'Matriz de endpoints', 'Recursos, métodos, URLs y operaciones.', 'Anexo y sección «Recursos de la API».'],
      ['2', 'CRUD funcional', 'Crear, consultar, actualizar y eliminar.', 'Secciones «Implementación del CRUD» y «Pruebas».'],
      ['3', 'Estructura modular', 'Rutas, controladores y servicios separados.', 'Sección «Arquitectura interna».'],
      ['4', 'Respuestas HTTP', 'Códigos de estado y JSON.', 'Sección «Códigos de estado HTTP».'],
      ['5', 'Colección Postman', 'Solicitudes de prueba.', '`docs/informe/sesion04/postman/` y sección «Pruebas».'],
      ['6', 'Repositorio GitHub', 'Código actualizado.', 'Sección «Repositorio en GitHub».'],
    ],
  }),

  h1('Diferencias con la guía y alcance'),
  ...lista([
    '**Persistencia.** La guía usa un arreglo en memoria y deja Prisma para la sesión 5; Clinipet ya usa PostgreSQL con Prisma. Las pruebas en Postman se ejecutaron contra esa base; las automáticas con Newman, con almacenamiento en memoria (modo de prueba) y las mismas rutas, controladores y servicios.',
    '**Eliminación con 204.** La guía responde 200 con un mensaje; Clinipet responde 204 sin contenido, que la propia tabla de códigos de la guía admite.',
    '**Validación con Zod** desde ahora (la guía la introduce en la sesión 6); los datos inválidos responden 400.',
    '**PATCH acotado.** En `servicios` la modificación parcial solo cambia el estado (`/estado`); el resto se reemplaza con PUT.',
    '**Seguridad.** Las operaciones exigen sesión y rol (la guía no los pide todavía), y cada clínica solo ve sus propios recursos.',
    '**CommonJS y nombres en español**, como se explicó en la sesión 3.',
  ]),
  h2('Lo que no se verificó'),
  ...lista([
    'La colección se ejecutó en la máquina de desarrollo (en local); no se probó contra un servidor desplegado.',
    ...(pendientes ? [`Faltan ${pendientes} capturas de la aplicación de Postman: aparecen como recuadros numerados.`] : []),
  ]),

  h1('Conclusiones'),
  ...lista([
    `La API de Clinipet identifica sus recursos y expone ${ev.endpoints.length} operaciones documentadas (${Object.entries(metodos).map(([m, n]) => `${n} ${m}`).join(', ')}).`,
    'El CRUD de `servicios` cubre los cinco métodos HTTP de la guía, y `mascotas` cumple el segundo recurso.',
    'La separación en rutas, controladores y servicios permite agregar recursos sin mezclar responsabilidades.',
    `Las ${ev.totales.peticiones} peticiones de la sesión respondieron con los códigos esperados (${ev.totales.aserciones} comprobaciones, ${ev.totales.fallidas} fallos), incluidos los errores controlados.`,
  ]),

  h1('Anexo: matriz de endpoints'),
  parrafo(
    `Matriz de las ${ev.endpoints.length} operaciones de la especificación OpenAPI (${d.openapi.operaciones} según el informe técnico). Acceso: **Público** no requiere sesión; **AD** administrador de clínica, **VE** veterinario, **CL** cliente, **SA** super administrador; **Sesión** cualquier usuario autenticado. Además existe \`GET /\` (bienvenida), fuera de la API de negocio.`
  ),
  ...anexo,
];
