'use strict';

// Sección 3 — Pruebas, persistencia, capturas, buenas prácticas, actividades, problemas, evidencias y conclusiones.

const fs = require('fs');
const path = require('path');
const { h1, h2, parrafo, lista, tabla, codigo, nota, refTabla } = require('../../util');
const { ev, d, peticion, capturaPostman, capturasPendientes } = require('../datos05');

const sinIds = (r) => r.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id').replace(/\?q=.*/, '?q=…');
const fila = (prefijo, descripcion, esperado) => {
  const p = peticion(prefijo);
  const ok = p.aserciones.every((a) => a.ok);
  return [descripcion, `\`${p.metodo} ${sinIds(p.ruta)}\``, esperado, `${p.estado} ${p.textoEstado}`, ok ? 'Cumple' : 'Falla'];
};
const pendientes = capturasPendientes().length;

module.exports = [
  h1('Pruebas con Postman'),
  parrafo(
    'La colección «Clinipet - Sesión 5» (`docs/informe/sesion05/postman/`) reúne las pruebas de CRUD, persistencia e integridad referencial. Se ejecuta con el backend en marcha (`npm run dev`) y el entorno del mismo nombre.'
  ),
  parrafo(`La ${refTabla('pruebas')} muestra el resultado de cada prueba.`, { keepNext: true }),
  ...tabla({
    clave: 'pruebas',
    titulo: 'Pruebas de la sesión y resultado obtenido (ejecución con Newman).',
    fuente: 8,
    columnas: [
      { t: 'Prueba', w: 28 },
      { t: 'Petición', w: 32 },
      { t: 'Esperado', w: 10 },
      { t: 'Obtenido', w: 18 },
      { t: 'Estado', w: 12 },
    ],
    filas: [
      fila('01', 'Registrar', '201'),
      fila('02', 'Listar', '200'),
      fila('03', 'Consultar uno', '200'),
      fila('04', 'Actualizar (PUT)', '200'),
      fila('05', 'Actualizar parcial (PATCH)', '200'),
      fila('06', 'Eliminar', '204'),
      fila('07', 'Consultar el eliminado', '404'),
      fila('10', 'Consultar tras reiniciar', '200'),
      fila('11', 'Categoría inexistente', '400'),
      fila('12', 'Nombre repetido', '409'),
      fila('15', 'Pedido de un cliente', '201'),
      fila('16', 'Eliminar producto con pedidos', '409'),
    ],
  }),
  nota('En la ejecución con Newman no hay reinicio del servidor (la petición 10 se ejecuta seguida). La prueba de persistencia real es la manual de la siguiente sección.'),
  parrafo('Resumen de la ejecución completa por consola:', { keepNext: true }),
  ...codigo(
    (() => {
      const l = fs.readFileSync(path.join(__dirname, '..', 'newman-salida.txt'), 'utf8').split(/\r?\n/);
      const cola = l.slice(-30);
      return cola.slice(cola.findIndex((x) => /^-{10,}/.test(x))).filter((x) => x.trim());
    })()
  ),
  h2('Capturas del CRUD'),
  ...capturaPostman('p01'),
  ...capturaPostman('p02'),
  ...capturaPostman('p03'),
  ...capturaPostman('p04'),
  ...capturaPostman('p05'),
  ...capturaPostman('p06'),

  h1('Prueba de persistencia'),
  parrafo('Es la prueba que demuestra que los datos viven en la base y no en la memoria del servidor:', { keepNext: true }),
  ...lista(['Registrar un producto (petición 08).', 'Consultarlo (petición 09).', 'Detener el servidor con `Ctrl+C`.', 'Volver a ejecutar `npm run dev`.', 'Consultarlo de nuevo (petición 10): debe seguir ahí.']),
  ...capturaPostman('p07'),
  ...capturaPostman('p08'),
  ...capturaPostman('p09'),
  parrafo('**Resultado:** después de detener y volver a iniciar el servidor, la consulta devolvió **el mismo identificador y el mismo nombre** del producto registrado, y la comprobación «Es el mismo producto» pasó. El dato estaba en PostgreSQL, no en la memoria del proceso.'),

  h1('Integridad referencial'),
  parrafo('La base y la API impiden datos incoherentes: categorías que no existen, nombres repetidos y borrar productos que ya figuran en pedidos (la clave foránea `pedido_items → productos` es `Restrict`).'),
  ...capturaPostman('p10'),
  ...capturaPostman('p11'),
  ...capturaPostman('p12'),
  ...capturaPostman('p13'),

  h1('Buenas prácticas'),
  ...tabla({
    clave: 'practicas',
    titulo: 'Consideraciones técnicas de la guía y su cumplimiento.',
    fuente: 8.5,
    columnas: [
      { t: 'Práctica', w: 30 },
      { t: 'En Clinipet', w: 70 },
    ],
    negritaPrimera: true,
    filas: [
      ['Separación de responsabilidades', 'Controladores sin Prisma; servicios sin `req`/`res`.'],
      ['Variables de entorno', 'La cadena de conexión está en `.env`, fuera de Git.'],
      ['Integridad referencial', 'Claves foráneas `Restrict`, restricciones únicas y `CHECK`.'],
      ['Validación de datos', 'Zod rechaza datos inválidos antes de llegar a la base.'],
      ['Transacciones', 'Operaciones de varias tablas (por ejemplo confirmar un pedido y descontar stock) en una transacción con candado.'],
      ['Seguridad', 'Contraseñas con bcrypt; sesión con JWT; aislamiento por clínica.'],
      ['Control de migraciones', 'La carpeta `prisma/migrations` está en el repositorio.'],
    ],
  }),

  h1('Actividad práctica y trabajo autónomo'),
  h2('Actividad práctica en clase'),
  ...tabla({
    clave: 'actividad',
    titulo: 'Partes de la actividad práctica.',
    fuente: 8.5,
    columnas: [
      { t: 'Parte', w: 28 },
      { t: 'Resultado en Clinipet', w: 72 },
    ],
    negritaPrimera: true,
    filas: [
      ['A. Preparación', 'PostgreSQL con la base `vetsaas`, Prisma instalado y `.env` configurado.'],
      ['B. Modelo', 'Entidades, claves primarias y foráneas y relaciones en `schema.prisma`.'],
      ['C. Migraciones', 'Cinco migraciones aplicadas, cliente generado y tablas visibles en Prisma Studio.'],
      ['D. Implementación', '`src/config/prisma.js` y `producto.service.js` con Prisma Client; controladores asíncronos.'],
      ['E. Pruebas', 'CRUD, persistencia tras reiniciar e integridad referencial.'],
    ],
  }),
  h2('Trabajo autónomo'),
  ...tabla({
    clave: 'autonomo',
    titulo: 'Actividades de trabajo autónomo.',
    fuente: 8.5,
    columnas: [
      { t: 'N.º', w: 5 },
      { t: 'Actividad', w: 40 },
      { t: 'Estado', w: 55 },
    ],
    filas: [
      ['1', 'Revisar el modelo y ajustarlo.', 'Revisado; se mantiene el modelo del proyecto.'],
      ['2', 'Completar modelos y relaciones.', `Cumplido: ${d.bd.modelos} modelos.`],
      ['3', 'Verificar migraciones y tablas.', `Cumplido: ${ev.bd.migraciones.length} migraciones; estado «up to date».`],
      ['4', 'CRUD persistente de productos.', 'Cumplido, con `GET /:id` y `PUT` añadidos en esta sesión.'],
      ['5', 'Verificar la persistencia.', pendientes ? 'Colección lista; falta la verificación manual con reinicio (capturas).' : 'Cumplido: ver «Prueba de persistencia».'],
      ['6', 'Documentar problemas y soluciones.', 'Sección siguiente.'],
      ['7', 'Actualizar GitHub.', 'Repositorio `DiegoCoaguilaArenas/veterinaria`.'],
    ],
  }),

  h1('Problemas encontrados y soluciones'),
  ...tabla({
    clave: 'problemas',
    titulo: 'Problemas reales de esta etapa.',
    fuente: 8.5,
    columnas: [
      { t: 'Problema', w: 45 },
      { t: 'Solución', w: 55 },
    ],
    filas: [
      ['El recurso productos no tenía consulta por identificador ni `PUT`.', 'Se añadieron con validación, documentación OpenAPI, peticiones de Postman y pruebas automáticas.'],
      ['Las pruebas de paridad fallan si la API, la documentación y la colección no coinciden.', 'Se actualizaron las tres a la vez (96 operaciones).'],
      ['La guía usa Prisma 7 y el proyecto Prisma 6.', 'Se mantuvo Prisma 6 y se documentó la equivalencia.'],
      ['Prisma no expresa restricciones `CHECK`.', 'Se escribieron en el SQL de las migraciones y se prueban contra PostgreSQL real.'],
      ['Un producto con pedidos no puede borrarse.', 'Es intencional: se desactiva con `PATCH` para conservar el historial.'],
    ],
  }),

  h1('Evidencias requeridas'),
  ...tabla({
    clave: 'evidencias',
    titulo: 'Evidencias y entregables de la guía.',
    fuente: 8.5,
    columnas: [
      { t: 'N.º', w: 5 },
      { t: 'Evidencia', w: 22 },
      { t: 'Dónde verla', w: 73 },
    ],
    filas: [
      ['1', 'Modelo de datos', 'Diagramas ER y tabla de relaciones.'],
      ['2', 'schema.prisma', '`backend/prisma/schema.prisma`; fragmentos en «Modelo en Prisma».'],
      ['3', 'Migraciones', '`backend/prisma/migrations/`; sección «Migraciones».'],
      ['4', 'Base de datos', 'Tablas, claves foráneas y Prisma Studio.'],
      ['5', 'Conexión Prisma', '`src/config/prisma.js`.'],
      ['6', 'CRUD persistente', '`producto.service.js`.'],
      ['7', 'Pruebas Postman', 'Colección de la sesión y capturas.'],
      ['8', 'Prueba de persistencia', 'Sección «Prueba de persistencia».'],
      ['9', 'Repositorio GitHub', '`github.com/DiegoCoaguilaArenas/veterinaria`.'],
    ],
  }),

  h1('Diferencias con la guía y alcance'),
  ...lista([
    '**Prisma 6 y CommonJS** en lugar de Prisma 7 y módulos ES.',
    '**Identificadores UUID** en lugar de enteros autoincrementales.',
    '**Categoría y rol como enumeraciones**; no hay tabla de movimientos de inventario.',
    '**Seguridad desde ahora:** las operaciones exigen sesión y cada clínica solo ve sus datos.',
  ]),
  h2('Lo que no se verificó'),
  ...lista([
    'La ejecución con Newman fue contra la API en modo de prueba (memoria); la de Postman, contra PostgreSQL en la máquina de desarrollo.',
    ...(pendientes ? [`Faltan ${pendientes} capturas de Postman y de la consola: aparecen como recuadros numerados.`] : []),
    'No se probó contra un servidor desplegado.',
  ]),

  h1('Conclusiones'),
  ...lista([
    `Clinipet persiste su información en PostgreSQL con un modelo de ${d.bd.modelos} entidades y ${ev.bd.foraneas.length} claves foráneas, gestionado con ${ev.bd.migraciones.length} migraciones.`,
    'El CRUD de productos está completo (listar, consultar, registrar, reemplazar, modificar y eliminar) y respeta la integridad referencial.',
    'La conexión centralizada y la separación en capas permiten cambiar el acceso a datos sin tocar los controladores.',
  ]),
];
