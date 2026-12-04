'use strict';

// Sección 1 — Presentación, objetivos, fundamentos, base de datos y configuración de Prisma.

const path = require('path');
const { h1, h2, parrafo, lista, tabla, caja, codigo, nota, refTabla } = require('../../util');
const { ev, d, desde, leer, imagen, reiniciarFiguras } = require('../datos05');

reiniciarFiguras();

const dep = require('../../../../backend/package.json');
const v = (s) => String(s).replace(/^[\^~]/, '');
const fecha = new Date(ev.fecha).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Lima' });
const fig = (n) => path.join(__dirname, '..', '..', 'figuras', n);
const ENV_URL = leer('backend/.env.example').split('\n').find((l) => l.startsWith('DATABASE_URL='));

module.exports = [
  h1('Presentación'),
  parrafo(
    'Este documento corresponde a la **Sesión 5: base de datos, Prisma, relaciones y persistencia**, de la asignatura *Plataformas para el Desarrollo de Aplicaciones* (Unidad III, proyecto integrador). ' +
      'La guía usa como ejemplo un sistema de inventario y ventas; aquí se aplica a **Clinipet**, la plataforma SaaS multi-clínica de gestión veterinaria del equipo, cuya tienda (productos y pedidos) cumple el papel de ese sistema.'
  ),
  parrafo(
    'Clinipet usa **PostgreSQL** con **Prisma ORM** desde su primera versión, así que su CRUD no pasó por un arreglo en memoria. Para completar lo que pide la guía, en esta sesión se **añadieron al recurso productos la consulta por identificador (`GET /api/productos/:id`) y el reemplazo completo (`PUT /api/productos/:id`)**, con validación, documentación y pruebas.'
  ),
  ...caja(
    'Cómo se obtuvo la evidencia',
    [
      `La estructura de la base (tablas, claves foráneas y migraciones) se consultó directamente en la **base de datos PostgreSQL local** del equipo el ${fecha}, solo con lecturas; las capturas de Prisma Studio son de esa misma base.`,
      `Los códigos de respuesta de las tablas salen de ejecutar la colección de la sesión con Newman contra la API en modo de prueba (memoria): ${ev.totales.peticiones} peticiones, ${ev.totales.aserciones} comprobaciones, ${ev.totales.fallidas} fallos. Además, el equipo ejecutó la colección en la **aplicación de Postman** contra el backend arrancado con \`npm run dev\` y la base PostgreSQL local (4 de diciembre de 2026), incluido el reinicio del servidor: el Collection Runner informó **39 pruebas aprobadas, 0 fallidas y 0 errores**. De ahí salen las capturas de Postman y de la consola.`,
    ],
    'info'
  ),

  h1('Objetivos'),
  parrafo('**Objetivo general.** Implementar la persistencia de datos en una API REST con Prisma ORM y una base de datos relacional, estableciendo las relaciones necesarias del sistema.', { keepNext: true }),
  ...tabla({
    clave: 'objetivos',
    titulo: 'Objetivos específicos de la sesión y su cumplimiento.',
    fuente: 8.5,
    columnas: [
      { t: 'N.º', w: 5 },
      { t: 'Objetivo específico (guía)', w: 45 },
      { t: 'Dónde se cumple', w: 50 },
    ],
    filas: [
      ['1', 'Comprender un ORM y sus ventajas.', 'Sección «Fundamentos».'],
      ['2', 'Configurar Prisma en un proyecto Node.js.', 'Sección «Configuración de Prisma».'],
      ['3', 'Establecer la conexión con MySQL o PostgreSQL.', 'PostgreSQL; sección «Conexión de Prisma con Node.js».'],
      ['4', 'Diseñar modelos y relaciones en Prisma Schema.', 'Secciones «Base de datos» y «Modelo en Prisma».'],
      ['5', 'Crear tablas mediante migraciones.', 'Sección «Migraciones».'],
      ['6', 'Consultas y CRUD con Prisma Client.', 'Sección «CRUD persistente de productos».'],
      ['7', 'Reemplazar el almacenamiento temporal.', 'El proyecto persiste en PostgreSQL; ver «Prueba de persistencia».'],
      ['8', 'Comprobar el funcionamiento con Postman.', 'Secciones «Pruebas» y «Capturas».'],
    ],
  }),

  h1('Fundamentos'),
  parrafo('**Persistencia** es la capacidad de guardar información de forma permanente para recuperarla después. Un arreglo en memoria se pierde al reiniciar el servidor; una base de datos conserva los registros.', { keepNext: true }),
  ...tabla({
    clave: 'memoria',
    titulo: 'Memoria frente a base de datos.',
    fuente: 8.5,
    columnas: [
      { t: 'Almacenamiento en memoria', w: 50 },
      { t: 'Base de datos', w: 50 },
    ],
    filas: [
      ['Datos temporales.', 'Datos permanentes.'],
      ['Se pierden al reiniciar el servidor.', 'Se conservan tras el reinicio.'],
      ['No requiere conexión.', 'Requiere conexión (cadena `DATABASE_URL`).'],
      ['Útil para pruebas iniciales.', 'Necesario en una aplicación real.'],
    ],
  }),
  parrafo(
    'Un **ORM** (*Object-Relational Mapping*) permite trabajar con la base de datos usando objetos del lenguaje: en lugar de `SELECT * FROM productos`, se escribe `prisma.producto.findMany()` y el ORM genera la consulta. **Prisma** es el ORM de Clinipet; sus piezas son:'
  ),
  ...tabla({
    clave: 'prisma',
    titulo: 'Componentes de Prisma y su uso en el proyecto.',
    fuente: 8.5,
    columnas: [
      { t: 'Componente', w: 20 },
      { t: 'Para qué sirve', w: 40 },
      { t: 'En Clinipet', w: 40 },
    ],
    negritaPrimera: true,
    filas: [
      ['Prisma Schema', 'Definir modelos, campos y relaciones.', '`backend/prisma/schema.prisma`.'],
      ['Prisma Client', 'Consultar y modificar datos desde JavaScript.', 'Los servicios de cada módulo.'],
      ['Prisma Migrate', 'Aplicar cambios de estructura con historial.', '`backend/prisma/migrations/`.'],
      ['Prisma Studio', 'Ver y editar registros visualmente.', '`npx prisma studio` (capturas más abajo).'],
    ],
  }),
  parrafo('Se usa Prisma porque reduce el SQL escrito a mano, expresa las relaciones en el esquema, versiona los cambios de estructura y concentra el acceso a datos en los servicios.'),

  h1('Base de datos del sistema'),
  parrafo(`El modelo tiene ${d.bd.modelos} entidades y ${d.bd.enums} enumeraciones. La ${refTabla('entidades')} relaciona las entidades del ejemplo de la guía con las de Clinipet.`, { keepNext: true }),
  ...tabla({
    clave: 'entidades',
    titulo: 'Entidades de la guía y su equivalente en Clinipet.',
    fuente: 8.5,
    columnas: [
      { t: 'Guía', w: 18 },
      { t: 'Clinipet', w: 30 },
      { t: 'Observación', w: 52 },
    ],
    negritaPrimera: true,
    filas: [
      ['Role', 'Enumeración `Rol`', 'Cuatro roles fijos (SUPER_ADMIN, ADMIN_CLINICA, VETERINARIO, CLIENTE); no se administran como tabla.'],
      ['User', '`Usuario`', 'La contraseña se guarda cifrada con bcrypt.'],
      ['Category', 'Enumeración `CategoriaProducto`', 'Categorías fijas del producto.'],
      ['Product', '`Producto`', 'Pertenece a una clínica; nombre único por clínica.'],
      ['Movement', 'No existe', 'El stock se actualiza al confirmar o cancelar un pedido; no se guarda un historial de movimientos.'],
      ['Sale', '`Pedido`', 'Venta con recojo y pago en la clínica.'],
      ['SaleDetail', '`PedidoItem`', 'Copia nombre y precio del producto al momento del pedido.'],
    ],
  }),
  parrafo(`Las relaciones principales equivalentes a las de la guía se resumen en la ${refTabla('relaciones')}.`, { keepNext: true }),
  ...tabla({
    clave: 'relaciones',
    titulo: 'Relaciones principales de la tienda.',
    fuente: 8.5,
    columnas: [
      { t: 'Relación', w: 30 },
      { t: 'Card.', w: 8 },
      { t: 'Explicación', w: 62 },
    ],
    filas: [
      ['Clínica – Producto', '1:N', 'Cada clínica tiene su catálogo.'],
      ['Clínica – Pedido', '1:N', 'Los pedidos llegan a una clínica.'],
      ['Usuario – Pedido', '1:N', 'Un cliente puede hacer varios pedidos.'],
      ['Pedido – PedidoItem', '1:N', 'Un pedido tiene varias líneas.'],
      ['Producto – PedidoItem', '1:N', 'Un producto puede aparecer en muchos pedidos; con `Restrict` no se puede borrar si ya se pidió.'],
    ],
  }),
  ...imagen(fig('er.png'), 'Diagrama entidad-relación del núcleo (clínicas, usuarios, servicios, mascotas y citas).', 15.5),
  ...imagen(fig('er2.png'), 'Diagrama entidad-relación de la tienda, la adopción, los favoritos, los horarios y las recomendaciones (las referencias a figuras dentro del diagrama son las del informe técnico).', 15.5),

  h1('Configuración de Prisma'),
  parrafo(
    `La guía utiliza **Prisma 7** con adaptadores y módulos ES. Clinipet usa **Prisma ${v(dep.dependencies['@prisma/client'])}** con CommonJS, y se mantuvo así: cambiar de versión mayor obligaría a modificar el cliente, la conexión, las pruebas y el despliegue sin añadir funcionalidad. La ${refTabla('config')} muestra la equivalencia.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'config',
    titulo: 'Configuración de la guía frente a la del proyecto.',
    fuente: 8.5,
    columnas: [
      { t: 'Guía (Prisma 7)', w: 38 },
      { t: 'Clinipet (Prisma 6)', w: 62 },
    ],
    filas: [
      ['`npm install -D prisma@7` y `@prisma/client@7`', `\`prisma\` ${dep.devDependencies?.prisma || dep.dependencies.prisma} y \`@prisma/client\` ${dep.dependencies['@prisma/client']}.`],
      ['Adaptador `@prisma/adapter-pg`', 'No se necesita: en Prisma 6 el cliente se conecta con su propio motor.'],
      ['`prisma.config.ts` con la URL', 'No se usa; la URL está en el bloque `datasource` como `env("DATABASE_URL")`.'],
      ['Cliente generado en `generated/prisma`', 'Se genera en `node_modules/@prisma/client` (`npm run prisma:generate`).'],
      ['Base `inventario_ventas`', 'Base `vetsaas` en PostgreSQL.'],
      ['`npx prisma init`', 'El proyecto ya está inicializado (`prisma/schema.prisma`).'],
    ],
  }),
  parrafo('Bloques `generator` y `datasource` reales del esquema:', { keepNext: true }),
  ...codigo([...desde('backend/prisma/schema.prisma', 'generator client {', 3), ...desde('backend/prisma/schema.prisma', 'datasource db {', 4)]),
  parrafo('La cadena de conexión va en `.env`, que no se versiona. La plantilla `.env.example` muestra su forma (valores de ejemplo, no credenciales reales):', { keepNext: true }),
  ...codigo([ENV_URL]),
  nota('El archivo `.env` real no se muestra ni se sube al repositorio.'),
];
