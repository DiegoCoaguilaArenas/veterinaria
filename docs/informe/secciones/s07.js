'use strict';

// Sección 7 — Diseño de base de datos y modelo de entidades.

const { h1, h2, parrafo, lista, tabla, figura, caja, capturaRecuadro, refTabla, refFigura } = require('../util');
const { rutaPng } = require('../figuras');
const d = require('../datos');

module.exports = [
  h1('Diseño de base de datos y modelo de entidades'),

  h2('Modelo relacional'),
  parrafo(
    `El modelo se define en \`backend/prisma/schema.prisma\` y se materializa en PostgreSQL con migraciones de Prisma: **${d.bd.modelos} modelos** ` +
      `y **${d.bd.enums} enumeraciones**, por encima del mínimo de cuatro entidades del enunciado (las mejoras v2 añadieron las especialidades y los archivos, y la ampliación, la tienda, la adopción y los favoritos). ` +
      `La ${refFigura('er')} muestra las entidades, sus claves y las cardinalidades: clínica → servicio, especialidad y cita son 1 : N; clínica → usuario, 1 : 0..N (solo el personal pertenece a una clínica); ` +
      'servicio, veterinario (`veterinarioId`, de la misma clínica) y mascota → cita, 1 : N; cliente → mascota, 1 : N; y cita → historia clínica, 1 : 0..1 (`citaId` único). ' +
      'La clínica se guarda también en la cita para consultar por inquilino, y no se elimina un servicio ni una mascota con citas. La relación clínica — archivo es lógica (`logoClave`, sin clave foránea). ' +
      `La ${refFigura('er2')} añade las siete entidades de la ampliación: clínica → producto y pedido son 1 : N; cliente → pedido, 1 : N; pedido → ítem y producto → ítem, 1 : N (el ítem copia nombre y precio, y un producto con pedidos se desactiva, no se borra); ` +
      'clínica → mascota en adopción, 1 : N; mascota → foto (de 0 a 4) y mascota → solicitud, 1 : N; cliente → solicitud, 1 : N; y cliente — clínica favorita, N : M con `(clienteId, clinicaId)` único. ' +
      'La misma figura añade dos entidades más: **HorarioVeterinario** (clínica → bloque y veterinario → bloque, 1 : N; una fila es un bloque de la semana tipo o de una fecha concreta) y **Recomendacion** (clínica → recomendación y usuario autor → recomendación, 1 : N).'
  ),
  ...figura({
    clave: 'er',
    archivo: rutaPng('er'),
    titulo: 'Diagrama entidad-relación de Clinipet (8 entidades).',
    anchoCm: 16,
    alt: 'Diagrama entidad-relación con Clinica, ClinicaEspecialidad, Archivo, Servicio, Usuario, Mascota, Cita e HistoriaClinica y sus cardinalidades',
  }),
  ...figura({
    clave: 'er2',
    archivo: rutaPng('er2'),
    titulo: 'Entidades de la tienda, la adopción, los favoritos, los horarios y las recomendaciones (9 entidades).',
    anchoCm: 15.5,
    alt: 'Diagrama entidad-relación con Producto, Pedido, PedidoItem, MascotaAdopcion, FotoAdopcion, SolicitudAdopcion, FavoritoClinica, HorarioVeterinario y Recomendacion y sus cardinalidades',
  }),

  h2('Entidades y enumeraciones'),
  parrafo(
    `La ${refTabla('entidades')} resume cada entidad (claves primarias UUID) con sus claves foráneas, únicos e índices, y la ${refTabla('enums')}, los tipos enumerados.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'entidades',
    titulo: 'Entidades del modelo de datos.',
    fuente: 8,
    columnas: [
      { t: 'Entidad (tabla)', w: 16 },
      { t: 'Propósito', w: 31 },
      { t: 'Claves foráneas', w: 18 },
      { t: 'Únicos', w: 12 },
      { t: 'Índices', w: 23 },
    ],
    filas: [
      ['**Clinica** (`clinicas`)', 'Inquilino raíz: contacto, ubicación, logotipo (`logoUrl` o `logoClave`, que tiene prioridad), colores, plantilla de ficha y estado.', '—', '`slug`', '`(estado, latitud, longitud)`'],
      ['**ClinicaEspecialidad** (`clinica_especialidades`)', 'Tabla puente: una etiqueta del catálogo cerrado por especialidad (máximo 5, validado en la API).', '`clinicaId` → Clinica', '`(clinicaId, etiqueta)`', '`(etiqueta)`'],
      ['**Servicio** (`servicios`)', 'Catálogo de cada clínica: nombre, icono, duración, precio y etiqueta opcionales, y estado.', '`clinicaId` → Clinica', '`(clinicaId, nombre)`', '`(clinicaId, activo)`'],
      ['**Usuario** (`usuarios`)', 'Los cuatro roles; contraseña como hash bcrypt; `clinicaId` es nulo para el super administrador y los clientes.', '`clinicaId?` → Clinica', '`email`', '`(clinicaId, rol, activo)`'],
      ['**Mascota** (`mascotas`)', 'Mascota de un cliente (especie, raza y fecha de nacimiento); sin clínica propia.', '`usuarioId` → Usuario', '—', '`(usuarioId)`'],
      [
        '**Cita** (`citas`)',
        'Reserva con inicio y fin, modalidad, estado, origen (cliente o clínica), enlace de videollamada, motivos (cita, cancelación, rechazo) y marcas de lectura y respuesta.',
        ['`clinicaId` → Clinica', '`servicioId` → Servicio', '`veterinarioId` → Usuario', '`mascotaId` → Mascota'],
        '—',
        ['`(clinicaId, fechaHora)`', '`(veterinarioId, fechaHora, fechaFin)`', '`(veterinarioId, estado)`', '`(mascotaId, fechaHora)`', '`(clinicaId, estado)`', '`(servicioId)`'],
      ],
      ['**HistoriaClinica** (`historias_clinicas`)', 'Diagnóstico, receta y observaciones de una cita; una por cita.', '`citaId` → Cita', '`citaId`', '—'],
      ['**Archivo** (`archivos`)', 'Contenido binario (`BYTEA`), tipo y tamaño de las imágenes (logotipos, productos y fotos de adopción) del driver `bd`; sin clave foránea (se referencia por `clave`).', '—', '`clave`', '—'],
      ['**Producto** (`productos`)', 'Artículo de la tienda de una clínica: nombre, descripción, precio, stock, categoría, imagen opcional y estado.', '`clinicaId` → Clinica', '`(clinicaId, nombre)`', '`(clinicaId, activo, categoria)`'],
      ['**Pedido** (`pedidos`)', 'Pedido de recojo y pago en la clínica: estado, total calculado por el servidor, método de pago, nota y motivos (rechazo, cancelación), con marcas de lectura y respuesta.', ['`clinicaId` → Clinica', '`clienteId` → Usuario'], '—', ['`(clinicaId, estado, createdAt)`', '`(clienteId, createdAt)`']],
      ['**PedidoItem** (`pedido_items`)', 'Línea del pedido con copia del nombre y del precio del producto al pedir.', ['`pedidoId` → Pedido', '`productoId` → Producto'], '—', ['`(pedidoId)`', '`(productoId)`']],
      ['**MascotaAdopcion** (`mascotas_adopcion`)', 'Animal en adopción de una clínica: especie, raza, sexo, tamaño, edad en meses, vacunado, esterilizado, estado y fecha de adopción.', '`clinicaId` → Clinica', '—', ['`(clinicaId, estado)`', '`(estado, especie)`']],
      ['**FotoAdopcion** (`fotos_adopcion`)', 'Hasta 4 fotos por mascota; el orden 0 es la portada.', '`mascotaAdopcionId` → MascotaAdopcion', '—', '`(mascotaAdopcionId, orden)`'],
      ['**SolicitudAdopcion** (`solicitudes_adopcion`)', 'Solicitud de un cliente para adoptar: mensaje, teléfono opcional, estado y motivo de rechazo, con marcas de lectura y respuesta.', ['`mascotaAdopcionId` → MascotaAdopcion', '`clienteId` → Usuario'], '—', ['`(mascotaAdopcionId, estado)`', '`(clienteId, createdAt)`']],
      ['**FavoritoClinica** (`favoritos_clinicas`)', 'Clínicas favoritas de un cliente (máximo 100).', ['`clienteId` → Usuario', '`clinicaId` → Clinica'], '`(clienteId, clinicaId)`', '`(clinicaId)`'],
      ['**HorarioVeterinario** (`horarios_veterinario`)', 'Bloque de atención de un veterinario: de la semana tipo (`diaSemana`, 0 = domingo) o de una fecha concreta (`fecha`, con `libre` para un día sin atención); horas en minutos desde la medianoche.', ['`clinicaId` → Clinica', '`veterinarioId` → Usuario'], '—', ['`(veterinarioId, diaSemana)`', '`(veterinarioId, fecha)`', '`(clinicaId)`']],
      ['**Recomendacion** (`recomendaciones`)', 'Consejo de una clínica para una especie y una categoría, escrito por un miembro de su personal (autor): título, texto plano y estado activo.', ['`clinicaId` → Clinica', '`autorId` → Usuario'], '—', ['`(clinicaId, especie, categoria, activa)`', '`(autorId)`']],
    ],
    origen: `backend/prisma/schema.prisma y migración ${d.bd.nombreMigracion}. En total hay ${d.bd.indicesUnicos} restricciones de unicidad secundarias y ${d.bd.indices} índices no únicos, verificados en las migraciones.`,
  }),
  ...tabla({
    clave: 'enums',
    titulo: 'Tipos enumerados.',
    fuente: 8,
    columnas: [
      { t: 'Enumeración', w: 19 },
      { t: 'Valores', w: 59 },
      { t: 'Uso', w: 22 },
    ],
    negritaPrimera: true,
    filas: [
      ['`Rol`', '`SUPER_ADMIN`, `ADMIN_CLINICA`, `VETERINARIO`, `CLIENTE`', '`Usuario.rol`'],
      ['`EstadoClinica`', '`ACTIVA`, `SUSPENDIDA`', '`Clinica.estado`'],
      ['`Modalidad`', '`PRESENCIAL`, `VIRTUAL`', '`Cita.modalidad`'],
      ['`EstadoCita`', '`PENDIENTE`, `CONFIRMADA`, `EN_CURSO`, `COMPLETADA`, `CANCELADA`, `NO_ASISTIO`, `RECHAZADA`', '`Cita.estado`'],
      ['`OrigenCita`', '`CLIENTE` (solicitud), `CLINICA` (cita del personal)', '`Cita.origen`'],
      ['`PlantillaFicha`', '`CLASICA`, `EDITORIAL`, `MOSAICO`', '`Clinica.plantilla`'],
      ['`CategoriaProducto`', '`ALIMENTO`, `ACCESORIO`, `HIGIENE`, `MEDICAMENTO_VENTA_LIBRE`, `OTRO`', '`Producto.categoria`'],
      ['`EstadoPedido`', '`PENDIENTE`, `CONFIRMADO`, `LISTO`, `ENTREGADO`, `CANCELADO`, `RECHAZADO`', '`Pedido.estado`'],
      ['`MetodoPagoPedido`', '`EFECTIVO`, `YAPE_PLIN`, `TARJETA_EN_TIENDA`', '`Pedido.metodoPago`'],
      ['`EstadoAdopcion`', '`DISPONIBLE`, `EN_PROCESO`, `ADOPTADA`', '`MascotaAdopcion.estado`'],
      ['`SexoAdopcion` y `TamanoAdopcion`', '`MACHO`, `HEMBRA` · `PEQUENO`, `MEDIANO`, `GRANDE`', '`MascotaAdopcion`'],
      ['`EstadoSolicitudAdopcion`', '`PENDIENTE`, `APROBADA`, `RECHAZADA`, `CANCELADA`', '`SolicitudAdopcion.estado`'],
      ['`CategoriaRecomendacion`', '`LIMPIEZA`, `CUIDADO`, `ALIMENTACION`, `COMPORTAMIENTO`', '`Recomendacion.categoria`'],
    ],
  }),

  h2('Decisiones de diseño'),
  ...lista([
    '**UUID** como clave primaria (no adivinables) y **`onDelete: Restrict`** con bajas lógicas (`activo`, `estado`): nada se borra en cascada y las citas nunca se eliminan. Fechas `Timestamptz(3)` en UTC; importes y coordenadas con `Decimal`.',
    '**Intervalo semiabierto `[fechaHora, fechaFin)`**: `fechaFin` se persiste al reservar (inicio más duración del servicio), así que cambiar la duración después no altera las citas existentes y dos citas contiguas no chocan.',
    '**Candado transaccional contra dobles reservas**: crear una cita que ocupa horario y aceptar una solicitud usan una transacción con `pg_advisory_xact_lock` por veterinario y una consulta de solape sobre los estados que bloquean (**solo confirmada y en curso**). Dos aceptaciones simultáneas se serializan: una responde 200 y la otra 409.',
    '**`etiqueta` como `VarChar` con lista blanca, no enum** (catálogo en `constants/etiquetas.js`): una etiqueta nueva no exige migración. Las especialidades van en una **tabla puente**, con unicidad `(clinicaId, etiqueta)`; el máximo de 5 lo valida la API bajo un candado por clínica.',
    '**`Archivo` con `BYTEA` y sin clave foránea:** el logotipo (hasta 1 MiB) vive en PostgreSQL para sobrevivir a reinicios en un disco efímero; la clínica guarda solo la clave, así que mover un archivo entre drivers no toca el modelo (la integridad la mantiene el servicio).',
    '**`clinicaId` nulable en `Usuario` y mascota sin `clinicaId`:** «el personal debe tener clínica» se aplica en el servicio y en el seed (sin `CHECK` en la migración), y el personal ve la mascota solo a través de las citas de su clínica. El correo es único global (en minúsculas) y el nombre de un servicio, único dentro de su clínica.',
    '**Tienda y adopción sin pasarela de pagos:** el pedido se paga en la clínica, así que el servidor calcula el total, copia nombre y precio en cada ítem y descuenta el stock **al confirmar** (se devuelve al cancelar un pedido confirmado o listo, bajo candado `pg_advisory_xact_lock` por clínica). Una solicitud de adopción aprobada marca la mascota como adoptada y crea la `Mascota` del adoptante; los candados `adopcion:<id>` evitan dos aprobaciones. Los `CHECK` de stock, precios, cantidad y edad (5) viven solo en el SQL de la migración.',
    '**Horario en minutos y en una sola tabla:** `HorarioVeterinario` guarda cada bloque como minutos desde la medianoche (en la zona fija `America/Lima`, sin zona por clínica) y distingue la semana tipo (`diaSemana`) de las fechas especiales (`fecha`, `libre`) con `CHECK` en el SQL de la migración (día XOR fecha, día de 0 a 6, y «libre» sin horas o bloque con 0 ≤ inicio < fin ≤ 1440). Una excepción reemplaza la semana tipo de ese día y un veterinario sin ninguna fila no tiene restricciones; guardar borra y recrea todas sus filas en una transacción con el candado `horario:<id>`.',
    '**Recomendaciones con la especie como `VarChar`:** `Recomendacion.especie` guarda una clave del catálogo de especies de la plataforma (como la adopción), así que una especie nueva no exige migración; la categoría sí es un enumerado. Solo el autor (veterinario) y el administrador las modifican y la vista pública nunca incluye al autor.',
    '**Índices según las consultas reales:** agenda, solapes por veterinario, bandeja de solicitudes, historial por mascota, estados, búsqueda por estado y coordenadas, y especialidades por etiqueta.',
  ]),

  h2('Migraciones y datos de prueba'),
  parrafo(
    `Prisma Migrate versiona el esquema en ${d.bd.migraciones} migraciones. La inicial (\`${d.bd.nombreMigracion}\`) crea enumerados, tablas, índices y claves foráneas; ` +
      `la segunda (\`${d.bd.nombreMigracionV2}\`) añade \`OrigenCita\`, \`PlantillaFicha\`, el valor \`RECHAZADA\`, las columnas nuevas, y las tablas \`clinica_especialidades\` y \`archivos\` (las solicitudes existentes quedan pendientes); ` +
      `la tercera (\`${d.bd.nombreMigracionV3}\`) crea las siete tablas de la tienda, la adopción y los favoritos, sus siete enumerados, sus índices y los ${d.bd.checks} \`CHECK\`; la cuarta (\`${d.bd.nombreMigracionV4}\`) crea \`horarios_veterinario\` con ${d.bd.checksHorarios} \`CHECK\`; y la quinta (\`${d.bd.nombreMigracionV5}\`) crea \`recomendaciones\`, su enumerado y ${d.bd.checksRecomendaciones} \`CHECK\`. **Las dos últimas están escritas a mano; se aplicaron con \`migrate deploy\` en la PostgreSQL local y sus suites de \`tests/db\` (CHECK, claves foráneas y candado) pasaron en verde el 27-11.** ` +
      'Se aplican con `prisma migrate dev` en desarrollo y `prisma migrate deploy` en un entorno desplegado (los contenedores lo hacen al arrancar); se verificaron con `migrate deploy` sobre una base con datos y con `migrate diff`, sin diferencias con el esquema. ' +
      'El `seed` (`prisma/seed.js`, idempotente) carga un super administrador, dos clínicas (Lima y Cusco, con colores, plantilla y especialidades distintos), cada una con un administrador, dos veterinarios y su catálogo etiquetado (6 y 7 servicios), y un cliente con una mascota, además de productos, pedidos de ejemplo, mascotas en adopción con fotos y solicitudes, y ${d.ext2.seedRecomendaciones} recomendaciones por especie (una oculta por clínica); son datos públicos y **solo sirven para desarrollo**.'
  ),
  ...caja(
    'Qué se verificó contra PostgreSQL',
    [
      `La API se ejecutó contra un **PostgreSQL local real** (inicio de sesión y listado de servicios con aislamiento, en Swagger UI) y la suite \`tests/db\` **sí se ejecutó** contra ${d.backend.testsDb.motor}: ${d.backend.testsDb.suites} suites y ${d.backend.testsDb.tests} pruebas ${d.backend.testsDb.resultado} (concurrencia al aceptar solicitudes, al confirmar pedidos con la última unidad y al aprobar adopciones, restricciones y \`CHECK\` de la tienda, y logos en BD). ` +
        '`npm test` usa un Prisma simulado: lo que depende del motor real (candados, restricciones, SQL de la migración) lo cubren `tests/db` y `migrate deploy`.',
    ],
    'ok'
  ),
  parrafo(`La captura siguiente muestra las tablas creadas (${d.bd.modelos} más la de migraciones de Prisma).`, { keepNext: true }),
  ...capturaRecuadro(13, 'tablas de la base de datos vetsaas listadas en pgAdmin o con \\dt en psql', { altoCm: 2.5 }),
];
