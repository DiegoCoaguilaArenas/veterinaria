'use strict';

// Sección 2 — Modelo en Prisma, migraciones, base de datos, conexión y CRUD persistente.

const path = require('path');
const { h1, h2, parrafo, lista, tabla, caja, codigo, nota, refTabla } = require('../../util');
const { ev, leer, desde, imagen } = require('../datos05');

const SCHEMA = 'backend/prisma/schema.prisma';
const SERVICIO = 'backend/src/modules/productos/producto.service.js';
const capt = (f) => path.join(__dirname, '..', 'capturas', f);

/** Bloque completo de un modelo o enum del esquema (hasta su llave de cierre). */
const bloque = (inicio) => {
  const l = leer(SCHEMA).split('\n');
  const i = l.findIndex((x) => x.startsWith(inicio));
  if (i < 0) throw new Error(`s02: no está ${inicio}`);
  const fin = l.findIndex((x, k) => k > i && x === '}');
  return l.slice(i, fin + 1).filter((x) => !x.trim().startsWith('///'));
};

const MIGRACION = 'backend/prisma/migrations/20261124120000_tienda_adopcion/migration.sql';
const QUE = {
  init: 'Núcleo: clínicas, usuarios, servicios, mascotas, citas e historia clínica.',
  solicitudes_busqueda_logo: 'Solicitudes de reserva, búsqueda y logotipos.',
  tienda_adopcion: 'Productos, pedidos, adopción y favoritos (con sus `CHECK`).',
  horarios_veterinario: 'Horario de atención de cada veterinario.',
  recomendaciones: 'Recomendaciones por especie.',
};
const queHace = (nombre) => QUE[nombre.replace(/^\d+_/, '')] || '';

const tablasBd = ev.bd.tablas.filter((t) => t.tabla !== '_prisma_migrations');
const fkTienda = ev.bd.foraneas.filter((f) => ['productos', 'pedidos', 'pedido_items'].includes(f.tabla));
const NOMBRE_REGLA = { RESTRICT: 'Restrict', CASCADE: 'Cascade', 'SET NULL': 'SetNull', 'NO ACTION': 'NoAction' };

module.exports = [
  h1('Modelo en Prisma'),
  parrafo('Cada entidad es un `model` del esquema. Este es el modelo del recurso de la sesión, `Producto`:', { keepNext: true }),
  ...codigo(bloque('model Producto {')),
  parrafo('Elementos principales:', { keepNext: true }),
  ...tabla({
    clave: 'elementos',
    titulo: 'Elementos del modelo Producto.',
    fuente: 8.5,
    columnas: [
      { t: 'Elemento', w: 34 },
      { t: 'Función', w: 66 },
    ],
    filas: [
      ['`@id @default(uuid())`', 'Clave primaria UUID (la guía usa enteros autoincrementales).'],
      ['`@db.Decimal(10, 2)`', 'Precio exacto, sin errores de redondeo.'],
      ['`@default(...)`', 'Valor por defecto (`stock` 0, `activo` true).'],
      ['`@updatedAt`', 'Fecha de modificación automática.'],
      ['`@relation(..., onDelete: Restrict)`', 'Clave foránea que impide borrar registros con dependencias.'],
      ['`@@unique([clinicaId, nombre])`', 'Dos productos de una clínica no comparten nombre.'],
      ['`@map` / `@@map`', 'Nombres en la base en minúsculas con guion bajo.'],
    ],
  }),
  parrafo('Relación 1:N entre pedido y sus líneas, y entre producto y las líneas que lo contienen:', { keepNext: true }),
  ...codigo(bloque('model PedidoItem {')),
  parrafo('Las enumeraciones sustituyen a las tablas `Role` y `Category` del ejemplo:', { keepNext: true }),
  ...codigo([...bloque('enum Rol {'), ...bloque('enum CategoriaProducto {')]),

  h1('Migraciones'),
  parrafo(`Una migración registra y aplica un cambio de estructura. El proyecto tiene ${ev.bd.migraciones.length}, aplicadas en la base local:`, { keepNext: true }),
  ...tabla({
    clave: 'migraciones',
    titulo: 'Migraciones aplicadas (leídas de la tabla _prisma_migrations).',
    fuente: 8.5,
    columnas: [
      { t: 'Migración', w: 48 },
      { t: 'Qué crea', w: 52 },
    ],
    filas: ev.bd.migraciones.map((m) => [`\`${m.nombre}\``, queHace(m.nombre)]),
  }),
  parrafo('La guía crea la migración inicial con `npx prisma migrate dev --name init`. En Clinipet, tras clonar el repositorio basta con aplicar las existentes y generar el cliente:', { keepNext: true }),
  ...codigo(['npx prisma migrate deploy', 'npm run prisma:generate', 'npm run prisma:seed']),
  parrafo('Estado real de las migraciones (`npx prisma migrate status`):', { keepNext: true }),
  ...codigo(ev.estadoMigraciones.filter((l) => !/Update available|npm i |major|pris\.ly|[┌└│]/.test(l))),
  parrafo('Fragmento del SQL generado para la tabla de productos y de las reglas que la migración añade:', { keepNext: true }),
  ...codigo([
    ...desde(MIGRACION, 'CREATE TABLE "productos"', 15),
    ...desde(MIGRACION, 'ADD CONSTRAINT "productos_stock_no_negativo"', 2),
  ]),
  nota('Los `CHECK` (stock y precio no negativos) se escribieron a mano en el SQL: Prisma no los expresa en el esquema.'),

  h1('Base de datos'),
  parrafo(`Motor: **${ev.bd.motor}**. La base tiene ${tablasBd.length} tablas de la aplicación, más \`_prisma_migrations\` para el historial.`, { keepNext: true }),
  ...tabla({
    clave: 'tablas',
    titulo: 'Tablas creadas en PostgreSQL.',
    fuente: 8,
    columnas: [
      { t: 'Tabla', w: 36 },
      { t: 'Columnas', w: 14 },
      { t: 'Tabla', w: 36 },
      { t: 'Columnas', w: 14 },
    ],
    filas: Array.from({ length: Math.ceil(tablasBd.length / 2) }, (_, i) => {
      const a = tablasBd[i];
      const b = tablasBd[i + Math.ceil(tablasBd.length / 2)];
      return [`\`${a.tabla}\``, String(a.columnas), b ? `\`${b.tabla}\`` : '', b ? String(b.columnas) : ''];
    }),
  }),
  parrafo(`Hay ${ev.bd.foraneas.length} claves foráneas. Las de la tienda, con su regla de borrado, son:`, { keepNext: true }),
  ...tabla({
    clave: 'foraneas',
    titulo: 'Claves foráneas de la tienda (leídas de la base).',
    fuente: 8.5,
    columnas: [
      { t: 'Tabla', w: 24 },
      { t: 'Columna', w: 26 },
      { t: 'Referencia', w: 30 },
      { t: 'Borrado', w: 20 },
    ],
    filas: fkTienda.map((f) => [`\`${f.tabla}\``, `\`${f.columna}\``, `\`${f.referencia}\``, NOMBRE_REGLA[f.borrado] || f.borrado]),
  }),
  ...imagen(capt('studio-modelos.png'), 'Prisma Studio sobre la base local: modelos y número de registros de cada uno.', 13),
  ...imagen(capt('studio-productos.png'), 'Prisma Studio: registros de la tabla de productos (datos de demostración).', 15),

  h1('Conexión de Prisma con Node.js'),
  parrafo('La conexión se centraliza en un solo archivo, `src/config/prisma.js`, que usan todos los servicios:', { keepNext: true }),
  ...codigo(leer('backend/src/config/prisma.js').trimEnd().split('\n')),
  parrafo('Centralizarla evita crear un cliente por cada controlador, reutiliza la conexión y facilita el mantenimiento. En la guía (Prisma 7) este archivo además crea un adaptador de PostgreSQL; en Prisma 6 no hace falta.'),

  h1('CRUD persistente de productos'),
  parrafo(
    `La ${refTabla('crud')} compara los endpoints de la guía con los de Clinipet. Todos exigen sesión del personal de la clínica y cada uno solo accede a los productos de **su** clínica.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'crud',
    titulo: 'CRUD de productos.',
    fuente: 8.5,
    columnas: [
      { t: 'Guía', w: 28 },
      { t: 'Clinipet', w: 30 },
      { t: 'Operación de Prisma', w: 24 },
      { t: 'Rol', w: 18 },
    ],
    filas: [
      ['`GET /api/products`', '`GET /api/productos`', '`findMany`', 'Admin, veterinario'],
      ['`GET /api/products/:id`', '`GET /api/productos/:id` (nuevo)', '`findFirst`', 'Admin, veterinario'],
      ['`POST /api/products`', '`POST /api/productos`', '`create`', 'Admin'],
      ['`PUT /api/products/:id`', '`PUT /api/productos/:id` (nuevo)', '`updateMany`', 'Admin'],
      ['—', '`PATCH /api/productos/:id`', '`updateMany`', 'Admin'],
      ['`DELETE /api/products/:id`', '`DELETE /api/productos/:id`', '`deleteMany`', 'Admin'],
    ],
  }),
  parrafo('Se usa `findFirst`/`updateMany`/`deleteMany` en lugar de `findUnique`/`update`/`delete` para filtrar siempre por la clínica del usuario: un producto ajeno responde 404.'),
  parrafo('**Consultar uno** (añadido en esta sesión):', { keepNext: true }),
  ...codigo(desde(SERVICIO, 'async function obtener(tenantId, id)', 6)),
  parrafo('**Registrar:**', { keepNext: true }),
  ...codigo(desde(SERVICIO, 'async function crear(tenantId, datos)', 15)),
  parrafo('**Reemplazar** (añadido en esta sesión). Exige el producto completo para que un cuerpo incompleto no ponga el stock a cero:', { keepNext: true }),
  ...codigo(desde(SERVICIO, 'async function reemplazar(tenantId, id, datos)', 19)),
  parrafo('**Eliminar.** Un producto con pedidos no se borra, para conservar el historial:', { keepNext: true }),
  ...codigo(desde(SERVICIO, 'async function eliminar(tenantId, id)', 11)),
  parrafo('Los controladores son asíncronos y delegan en el servicio; los errores llegan al manejador central mediante `asyncHandler`:', { keepNext: true }),
  ...codigo(desde('backend/src/modules/productos/producto.controller.js', 'const obtener = asyncHandler', 4)),
];
