'use strict';

/**
 * Prisma FALSO en memoria para las pruebas HTTP (sin PostgreSQL). Se inyecta en la primera línea
 * de cada test de integración:
 *
 *   jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());
 *   const db = require('../../src/config/prisma'); // misma instancia que usa la app
 *   beforeEach(() => { db.$reset(); esc = crearEscenario(db); });
 *
 * Replica el esquema (prisma/schema.prisma) y SOLO las consultas que usa la app. Todo lo que no
 * esté soportado lanza `Error('fakePrisma: no soporta ...')` en vez de devolver datos erróneos.
 *
 * API pública (los métodos con `$` no chocan con los modelos):
 *   usuario | clinica | clinicaEspecialidad | servicio | mascota | cita | historiaClinica | archivo |
 *   producto | pedido | pedidoItem | mascotaAdopcion | fotoAdopcion | solicitudAdopcion | favoritoClinica | horarioVeterinario | recomendacion | fichaInformativa | banner | clinicaDestacada | resena | invitacion
 *                      -> delegados Prisma (objetos ESTABLES: se puede hacer
 *                      jest.spyOn(db.cita, 'updateMany') y el espía lo ve la app).
 *   $reset()           vacía las tablas, `$calls` y los fallos pendientes de $failNext.
 *   $insert(modelo, datos)  inserta fila aplicando los defaults del schema (id uuid,
 *                      createdAt/updatedAt, activo:true, estado, modalidad, colores, null en
 *                      opcionales). Respeta unicidad/FK/enums (como la BD). No consume $failNext.
 *                      Devuelve una COPIA de la fila.
 *   $tabla(modelo)     copia de todas las filas (orden de inserción).
 *   $calls             { queryRaw: [{ sql, values }], transaction: number }.
 *   $failNext(modelo, op, error)  la SIGUIENTE llamada a db[modelo][op] lanza `error` (una sola
 *                      vez; varias llamadas se encolan en orden). Útil para P2002/P2003, 500, 503.
 *   $transaction(fn)   instantánea del estado, ejecuta fn(tx) y restaura todo si fn lanza.
 *                      Las transacciones se EJECUTAN EN SERIE (cola): equivale a que el candado
 *                      pg_advisory_xact_lock ya hubiera serializado las reservas. No se admiten
 *                      anidadas (tx.$transaction lanza) ni el formato de arreglo de operaciones.
 *   $queryRaw`...`     registra { sql ($1, $2...), values } en $calls.queryRaw y devuelve [{}].
 *   $connect / $disconnect  no-op.
 *
 * Soportado (consultas findUnique/findFirst/findMany/count/create/updateMany/deleteMany, y `delete`
 * solo en clinicaEspecialidad y archivo):
 *   - findUnique solo con campo único: id, email (usuario), slug (clínica), clinicaId_nombre
 *     (servicio), clinicaId_etiqueta (clinicaEspecialidad), citaId (historiaClinica), clave
 *     (archivo). Otra clave o valor undefined/null -> lanza.
 *   - delete (solo clinicaEspecialidad y archivo): por campo único; si no existe lanza P2025 como Prisma.
 *   - where: AND (arreglo u objeto), OR, NOT; equals (con mode:'insensitive'), in, lt, lte, gt,
 *     gte, not; filtros por relación a-uno (mascota:{usuarioId}, usuario:{rol}, clinica:{...},
 *     cita:{mascotaId, clinicaId} en historiaClinica).
 *     Semántica SQL: comparar con NULL nunca coincide (salvo equals:null / not:null); un valor
 *     `undefined` en el where se IGNORA (igual que Prisma).
 *   - findMany admite `skip` y `take` (enteros >= 0; se aplican DESPUÉS de ordenar, como SQL: si paginas, ordena
 *     siempre con un desempate estable). `contains`, `startsWith` y `endsWith` en campos de texto (con
 *     mode:'insensitive' ignoran mayúsculas, no acentos, como PostgreSQL ILIKE).
 *   - updateMany admite `{ increment: n }` y `{ decrement: n }` en campos enteros (sobre el valor leído en ese momento).
 *   - orderBy objeto o arreglo, asc/desc (fechas por getTime, textos con localeCompare('es'),
 *     enums en orden de declaración, NULL al final en asc como PostgreSQL).
 *   - select / include anidados (a-uno) en findUnique, findFirst, findMany y create.
 *   - updateMany (data escalar o { set }) y deleteMany devuelven { count }; updateMany refresca
 *     updatedAt.
 *   - Validación de tipos como Prisma: campo desconocido, tipo/enum inválido, campo obligatorio
 *     ausente -> PrismaClientValidationError; UUID mal formado -> P2023.
 *
 * Fidelidad con la BD (replicada a mano del schema, no generada):
 *   - Unicidad (sensible a mayúsculas): usuario.email, clinica.slug, servicio(clinicaId,nombre),
 *     clinicaEspecialidad(clinicaId,etiqueta), archivo.clave,
 *     historiaClinica.citaId (una historia por cita; target ['cita_id'])
 *     -> error { name:'PrismaClientKnownRequestError', code:'P2002', meta:{ target } }.
 *   - FK Restrict: crear/actualizar una fila con FK inexistente, o borrar (deleteMany) una fila
 *     referenciada por otra -> P2003.
 *   - Bytes (archivo.contenido): acepta Buffer o Uint8Array y se guarda/devuelve como Buffer (copia).
 *   - Decimal: precio/latitud/longitud se guardan como FakeDecimal (toString/valueOf/toJSON dan
 *     STRING, como el Decimal de Prisma): si la app olvida Number(), el JSON saldría "60".
 *   - Todo lo que sale (resultados y $tabla) son COPIAS (clonarFila): mutarlo no altera la BD.
 *
 * Lanza explícitamente (no soportado): cursor, distinct,
 * some/every/none y cualquier relación a-muchos (citas, mascotas...) o inversa (cita.historiaClinica:
 * la historia se consulta desde su propio modelo), _count,
 * orderBy por relación, update, delete (salvo clinicaEspecialidad y archivo), upsert, createMany, aggregate, groupBy, *OrThrow,
 * $transaction anidada o con arreglo, $queryRawUnsafe/$executeRaw*.
 *
 * Límites (ver sección 8 del plan): no hay SQL real, collation de PostgreSQL ni concurrencia real;
 * longitudes VarChar y CHECK manuales no se validan.
 */

const crypto = require('crypto');

// ---------------------------------------------------------------------------
// Errores (misma forma que los de @prisma/client que inspecciona errorHandler)
// ---------------------------------------------------------------------------

/** Error conocido de Prisma: name 'PrismaClientKnownRequestError', code (P2002...), meta. */
function errorPrisma(code, meta, mensaje) {
  const err = new Error(mensaje || `Error simulado de Prisma (${code})`);
  err.name = 'PrismaClientKnownRequestError';
  err.code = code;
  err.meta = meta;
  err.clientVersion = 'fake';
  return err;
}

/** Error de conexión: errorHandler lo traduce a 503 BASE_DE_DATOS_NO_DISPONIBLE. */
function errorInicializacion(mensaje = "Can't reach database server (simulado)") {
  const err = new Error(mensaje);
  err.name = 'PrismaClientInitializationError';
  err.clientVersion = 'fake';
  return err;
}

/** Consulta mal formada (campo desconocido, tipo inválido...): Prisma lanza ValidationError. */
function errorValidacion(mensaje) {
  const err = new Error(`fakePrisma: ${mensaje}`);
  err.name = 'PrismaClientValidationError';
  return err;
}

/** Operación fuera del alcance del fake: falla en voz alta. */
const noSoporta = (que) => new Error(`fakePrisma: no soporta ${que}`);

// ---------------------------------------------------------------------------
// FakeDecimal (Prisma.Decimal): toString/valueOf/toJSON devuelven STRING
// ---------------------------------------------------------------------------

/** Marca de un cambio relativo de updateMany ({ increment: n } / { decrement: n }). */
class CambioRelativo {
  constructor(delta) {
    this.delta = delta;
  }
}

class FakeDecimal {
  constructor(valor, escala) {
    const numerico = typeof valor === 'number' || (typeof valor === 'string' && valor.trim() !== '');
    const n = valor instanceof FakeDecimal ? valor.toNumber() : numerico ? Number(valor) : NaN;
    if (!Number.isFinite(n)) throw errorValidacion(`valor Decimal inválido: ${String(valor)}`);
    this._n = escala === undefined ? n : Number(n.toFixed(escala));
  }

  toNumber() {
    return this._n;
  }

  toFixed(decimales) {
    return this._n.toFixed(decimales);
  }

  toString() {
    return String(this._n);
  }

  valueOf() {
    return this.toString();
  }

  toJSON() {
    return this.toString();
  }
}

// ---------------------------------------------------------------------------
// Esquema (espejo de prisma/schema.prisma)
// ---------------------------------------------------------------------------

const ROLES = ['SUPER_ADMIN', 'ADMIN_CLINICA', 'VETERINARIO', 'CLIENTE', 'EDITOR_CONTENIDO'];
const ESTADOS_CLINICA = ['ACTIVA', 'SUSPENDIDA'];
const MODALIDADES = ['PRESENCIAL', 'VIRTUAL'];
const ESTADOS_CITA = ['PENDIENTE', 'CONFIRMADA', 'EN_CURSO', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO', 'RECHAZADA'];
const ORIGENES_CITA = ['CLIENTE', 'CLINICA'];
const PLANTILLAS_FICHA = ['CLASICA', 'EDITORIAL', 'MOSAICO'];
const CATEGORIAS_RECOMENDACION = ['LIMPIEZA', 'CUIDADO', 'ALIMENTACION', 'COMPORTAMIENTO'];
const CATEGORIAS_PRODUCTO = ['ALIMENTO', 'ACCESORIO', 'HIGIENE', 'MEDICAMENTO_VENTA_LIBRE', 'OTRO'];
const ESTADOS_PEDIDO = ['PENDIENTE', 'CONFIRMADO', 'LISTO', 'ENTREGADO', 'CANCELADO', 'RECHAZADO'];
const METODOS_PAGO = ['EFECTIVO', 'YAPE_PLIN', 'TARJETA_EN_TIENDA'];
const ESTADOS_ADOPCION = ['DISPONIBLE', 'EN_PROCESO', 'ADOPTADA'];
const SEXOS_ADOPCION = ['MACHO', 'HEMBRA'];
const TAMANOS_ADOPCION = ['PEQUENO', 'MEDIANO', 'GRANDE'];
const ESTADOS_SOLICITUD_ADOPCION = ['PENDIENTE', 'APROBADA', 'RECHAZADA', 'CANCELADA'];

const campo = (tipo, extra = {}) => ({ tipo, ...extra });
const campoId = () => campo('uuid', { defecto: () => crypto.randomUUID() });
const campoFecha = () => campo('date', { defecto: () => new Date() });
const texto = () => campo('string');
const textoOpc = () => campo('string', { opcional: true });

const MODELOS = {
  clinica: {
    tabla: 'clinicas',
    campos: {
      id: campoId(),
      nombre: texto(),
      slug: texto(),
      direccion: texto(),
      telefono: textoOpc(),
      latitud: campo('decimal', { escala: 6 }),
      longitud: campo('decimal', { escala: 6 }),
      logoUrl: textoOpc(),
      logoClave: textoOpc(),
      plantilla: campo('enum', { valores: PLANTILLAS_FICHA, defecto: 'CLASICA' }),
      colorPrimario: campo('string', { defecto: '#0F766E' }),
      colorSecundario: campo('string', { defecto: '#F59E0B' }),
      estado: campo('enum', { valores: ESTADOS_CLINICA, defecto: 'ACTIVA' }),
      createdAt: campoFecha(),
      updatedAt: campoFecha(),
    },
    relaciones: {},
    noSoportadas: ['usuarios', 'servicios', 'citas', 'especialidades', 'productos', 'pedidos', 'mascotasAdopcion', 'favoritos', 'horarios', 'recomendaciones', 'fichaInformativa', 'destacada', 'resenas'],
    unicos: [['slug']],
  },
  clinicaEspecialidad: {
    tabla: 'clinica_especialidades',
    campos: {
      id: campoId(),
      clinicaId: campo('uuid'),
      etiqueta: texto(),
      createdAt: campoFecha(),
    },
    relaciones: { clinica: { modelo: 'clinica', fk: 'clinicaId' } },
    noSoportadas: [],
    unicos: [['clinicaId', 'etiqueta']],
    permiteDelete: true,
  },
  servicio: {
    tabla: 'servicios',
    campos: {
      id: campoId(),
      clinicaId: campo('uuid'),
      nombre: texto(),
      descripcion: textoOpc(),
      nombreIcono: texto(),
      duracionMin: campo('int', { defecto: 30 }),
      precio: campo('decimal', { opcional: true, escala: 2 }),
      etiqueta: textoOpc(),
      activo: campo('bool', { defecto: true }),
      createdAt: campoFecha(),
      updatedAt: campoFecha(),
    },
    relaciones: { clinica: { modelo: 'clinica', fk: 'clinicaId' } },
    noSoportadas: ['citas'],
    unicos: [['clinicaId', 'nombre']],
  },
  usuario: {
    tabla: 'usuarios',
    campos: {
      id: campoId(),
      clinicaId: campo('uuid', { opcional: true }),
      nombre: texto(),
      email: texto(),
      password: texto(),
      telefono: textoOpc(),
      rol: campo('enum', { valores: ROLES }),
      activo: campo('bool', { defecto: true }),
      createdAt: campoFecha(),
      updatedAt: campoFecha(),
    },
    relaciones: { clinica: { modelo: 'clinica', fk: 'clinicaId' } },
    noSoportadas: ['mascotas', 'citasComoVeterinario', 'pedidos', 'solicitudesAdopcion', 'favoritos', 'horarios', 'recomendaciones', 'resenas', 'invitacionesCreadas'],
    unicos: [['email']],
  },
  mascota: {
    tabla: 'mascotas',
    campos: {
      id: campoId(),
      usuarioId: campo('uuid'),
      nombre: texto(),
      especie: texto(),
      raza: textoOpc(),
      fechaNacimiento: campo('date', { opcional: true }),
      createdAt: campoFecha(),
      updatedAt: campoFecha(),
    },
    relaciones: { usuario: { modelo: 'usuario', fk: 'usuarioId' } },
    noSoportadas: ['citas'],
    unicos: [],
  },
  cita: {
    tabla: 'citas',
    campos: {
      id: campoId(),
      clinicaId: campo('uuid'),
      servicioId: campo('uuid'),
      veterinarioId: campo('uuid'),
      mascotaId: campo('uuid'),
      fechaHora: campo('date'),
      fechaFin: campo('date'),
      modalidad: campo('enum', { valores: MODALIDADES, defecto: 'PRESENCIAL' }),
      estado: campo('enum', { valores: ESTADOS_CITA, defecto: 'PENDIENTE' }),
      linkReunion: textoOpc(),
      motivo: textoOpc(),
      motivoCancelacion: textoOpc(),
      iniciadaEn: campo('date', { opcional: true }),
      origen: campo('enum', { valores: ORIGENES_CITA, defecto: 'CLIENTE' }),
      leidaEn: campo('date', { opcional: true }),
      respondidaEn: campo('date', { opcional: true }),
      motivoRechazo: textoOpc(),
      createdAt: campoFecha(),
      updatedAt: campoFecha(),
    },
    relaciones: {
      clinica: { modelo: 'clinica', fk: 'clinicaId' },
      servicio: { modelo: 'servicio', fk: 'servicioId' },
      veterinario: { modelo: 'usuario', fk: 'veterinarioId' },
      mascota: { modelo: 'mascota', fk: 'mascotaId' },
    },
    noSoportadas: ['historiaClinica', 'resena'], // relaciones inversas (a-uno opcional): sin soporte
    unicos: [],
  },
  historiaClinica: {
    tabla: 'historias_clinicas',
    campos: {
      id: campoId(),
      citaId: campo('uuid'),
      diagnostico: texto(),
      receta: textoOpc(),
      observaciones: textoOpc(),
      createdAt: campoFecha(),
      updatedAt: campoFecha(),
    },
    relaciones: { cita: { modelo: 'cita', fk: 'citaId' } },
    noSoportadas: [],
    unicos: [['citaId']],
  },
  // Sin FK: Clinica.logoClave lo referencia lógicamente por `clave`.
  archivo: {
    tabla: 'archivos',
    campos: {
      id: campoId(),
      clave: texto(),
      mime: texto(),
      tamano: campo('int'),
      contenido: campo('bytes'),
      createdAt: campoFecha(),
    },
    relaciones: {},
    noSoportadas: [],
    unicos: [['clave']],
    permiteDelete: true,
  },
};

// --- Tienda, adopción y favoritos -------------------------------------------------------------
Object.assign(MODELOS, {
  producto: {
    tabla: 'productos',
    campos: {
      id: campoId(),
      clinicaId: campo('uuid'),
      nombre: texto(),
      descripcion: textoOpc(),
      precio: campo('decimal', { escala: 2 }),
      stock: campo('int', { defecto: 0 }),
      categoria: campo('enum', { valores: CATEGORIAS_PRODUCTO, defecto: 'OTRO' }),
      imagenClave: textoOpc(),
      activo: campo('bool', { defecto: true }),
      createdAt: campoFecha(),
      updatedAt: campoFecha(),
    },
    relaciones: { clinica: { modelo: 'clinica', fk: 'clinicaId' } },
    noSoportadas: ['items'],
    unicos: [['clinicaId', 'nombre']],
  },
  pedido: {
    tabla: 'pedidos',
    campos: {
      id: campoId(),
      clinicaId: campo('uuid'),
      clienteId: campo('uuid'),
      estado: campo('enum', { valores: ESTADOS_PEDIDO, defecto: 'PENDIENTE' }),
      total: campo('decimal', { escala: 2 }),
      metodoPago: campo('enum', { valores: METODOS_PAGO, opcional: true }),
      notaCliente: textoOpc(),
      motivoRechazo: textoOpc(),
      motivoCancelacion: textoOpc(),
      leidoEn: campo('date', { opcional: true }),
      respondidoEn: campo('date', { opcional: true }),
      createdAt: campoFecha(),
      updatedAt: campoFecha(),
    },
    relaciones: {
      clinica: { modelo: 'clinica', fk: 'clinicaId' },
      cliente: { modelo: 'usuario', fk: 'clienteId' },
    },
    noSoportadas: ['items'],
    unicos: [],
  },
  pedidoItem: {
    tabla: 'pedido_items',
    campos: {
      id: campoId(),
      pedidoId: campo('uuid'),
      productoId: campo('uuid'),
      cantidad: campo('int'),
      precioUnitario: campo('decimal', { escala: 2 }),
      nombreProducto: texto(),
      createdAt: campoFecha(),
    },
    relaciones: {
      pedido: { modelo: 'pedido', fk: 'pedidoId' },
      producto: { modelo: 'producto', fk: 'productoId' },
    },
    noSoportadas: [],
    unicos: [],
  },
  mascotaAdopcion: {
    tabla: 'mascotas_adopcion',
    campos: {
      id: campoId(),
      clinicaId: campo('uuid'),
      nombre: texto(),
      especie: texto(),
      raza: textoOpc(),
      sexo: campo('enum', { valores: SEXOS_ADOPCION }),
      edadMeses: campo('int'),
      tamano: campo('enum', { valores: TAMANOS_ADOPCION }),
      descripcion: texto(),
      estadoSalud: textoOpc(),
      vacunado: campo('bool', { defecto: false }),
      esterilizado: campo('bool', { defecto: false }),
      caracter: textoOpc(),
      estado: campo('enum', { valores: ESTADOS_ADOPCION, defecto: 'DISPONIBLE' }),
      adoptadaEn: campo('date', { opcional: true }),
      createdAt: campoFecha(),
      updatedAt: campoFecha(),
    },
    relaciones: { clinica: { modelo: 'clinica', fk: 'clinicaId' } },
    noSoportadas: ['fotos', 'solicitudes'],
    unicos: [],
  },
  fotoAdopcion: {
    tabla: 'fotos_adopcion',
    campos: {
      id: campoId(),
      mascotaAdopcionId: campo('uuid'),
      clave: texto(),
      orden: campo('int'),
      createdAt: campoFecha(),
    },
    relaciones: { mascotaAdopcion: { modelo: 'mascotaAdopcion', fk: 'mascotaAdopcionId' } },
    noSoportadas: [],
    unicos: [],
  },
  solicitudAdopcion: {
    tabla: 'solicitudes_adopcion',
    campos: {
      id: campoId(),
      mascotaAdopcionId: campo('uuid'),
      clienteId: campo('uuid'),
      mensaje: texto(),
      telefonoContacto: textoOpc(),
      estado: campo('enum', { valores: ESTADOS_SOLICITUD_ADOPCION, defecto: 'PENDIENTE' }),
      motivoRechazo: textoOpc(),
      leidaEn: campo('date', { opcional: true }),
      respondidaEn: campo('date', { opcional: true }),
      createdAt: campoFecha(),
      updatedAt: campoFecha(),
    },
    relaciones: {
      mascotaAdopcion: { modelo: 'mascotaAdopcion', fk: 'mascotaAdopcionId' },
      cliente: { modelo: 'usuario', fk: 'clienteId' },
    },
    noSoportadas: [],
    unicos: [],
  },
  favoritoClinica: {
    tabla: 'favoritos_clinicas',
    campos: {
      id: campoId(),
      clienteId: campo('uuid'),
      clinicaId: campo('uuid'),
      createdAt: campoFecha(),
    },
    relaciones: {
      cliente: { modelo: 'usuario', fk: 'clienteId' },
      clinica: { modelo: 'clinica', fk: 'clinicaId' },
    },
    noSoportadas: [],
    unicos: [['clienteId', 'clinicaId']],
  },
  horarioVeterinario: {
    tabla: 'horarios_veterinario',
    campos: {
      id: campoId(),
      clinicaId: campo('uuid'),
      veterinarioId: campo('uuid'),
      diaSemana: campo('int', { opcional: true }),
      fecha: campo('date', { opcional: true }),
      libre: campo('bool', { defecto: false }),
      inicioMin: campo('int', { opcional: true }),
      finMin: campo('int', { opcional: true }),
      createdAt: campoFecha(),
    },
    relaciones: {
      clinica: { modelo: 'clinica', fk: 'clinicaId' },
      veterinario: { modelo: 'usuario', fk: 'veterinarioId' },
    },
    noSoportadas: [],
    unicos: [],
  },
  recomendacion: {
    tabla: 'recomendaciones',
    campos: {
      id: campoId(),
      clinicaId: campo('uuid'),
      autorId: campo('uuid'),
      especie: texto(),
      categoria: campo('enum', { valores: CATEGORIAS_RECOMENDACION }),
      titulo: texto(),
      contenido: texto(),
      activa: campo('bool', { defecto: true }),
      createdAt: campoFecha(),
      updatedAt: campoFecha(),
    },
    relaciones: {
      clinica: { modelo: 'clinica', fk: 'clinicaId' },
      autor: { modelo: 'usuario', fk: 'autorId' },
    },
    noSoportadas: [],
    unicos: [],
  },
  fichaInformativa: {
    tabla: 'fichas_informativas',
    campos: {
      id: campoId(),
      clinicaId: campo('uuid'),
      descripcion: textoOpc(),
      sitioWeb: textoOpc(),
      facebook: textoOpc(),
      instagram: textoOpc(),
      horarioTexto: textoOpc(),
      updatedAt: campoFecha(),
    },
    relaciones: { clinica: { modelo: 'clinica', fk: 'clinicaId' } },
    noSoportadas: [],
    unicos: [['clinicaId']],
  },
  invitacion: {
    tabla: 'invitaciones',
    campos: {
      id: campoId(),
      nombre: texto(),
      email: texto(),
      rol: campo('enum', { valores: ROLES }),
      tokenHash: texto(),
      expiraEn: campo('date'),
      aceptadaEn: campo('date', { opcional: true }),
      creadaPorId: campo('uuid'),
      createdAt: campoFecha(),
    },
    relaciones: { creadaPor: { modelo: 'usuario', fk: 'creadaPorId' } },
    noSoportadas: [],
    unicos: [['tokenHash']],
  },
  resena: {
    tabla: 'resenas',
    campos: {
      id: campoId(),
      clinicaId: campo('uuid'),
      clienteId: campo('uuid'),
      citaId: campo('uuid'),
      calificacion: campo('int'),
      comentario: textoOpc(),
      createdAt: campoFecha(),
      updatedAt: campoFecha(),
    },
    relaciones: {
      clinica: { modelo: 'clinica', fk: 'clinicaId' },
      cliente: { modelo: 'usuario', fk: 'clienteId' },
      cita: { modelo: 'cita', fk: 'citaId' },
    },
    noSoportadas: [],
    unicos: [['citaId']],
  },
  banner: {
    tabla: 'banners',
    campos: {
      id: campoId(),
      titulo: texto(),
      texto: textoOpc(),
      etiquetaBoton: textoOpc(),
      enlace: textoOpc(),
      estilo: campo('string', { defecto: 'PRIMARIO' }),
      orden: campo('int', { defecto: 0 }),
      activo: campo('bool', { defecto: true }),
      createdAt: campoFecha(),
      updatedAt: campoFecha(),
    },
    relaciones: {},
    noSoportadas: [],
    unicos: [],
  },
  clinicaDestacada: {
    tabla: 'clinicas_destacadas',
    campos: {
      id: campoId(),
      clinicaId: campo('uuid'),
      orden: campo('int'),
      createdAt: campoFecha(),
    },
    relaciones: { clinica: { modelo: 'clinica', fk: 'clinicaId' } },
    noSoportadas: [],
    unicos: [['clinicaId']],
  },
});

const NOMBRES_MODELOS = Object.keys(MODELOS);

// camelCase -> snake_case (nombre de columna en PostgreSQL, como en @map del schema)
const aColumna = (nombre) => nombre.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
const nombreModelo = (modelo) => modelo.charAt(0).toUpperCase() + modelo.slice(1);

// Quién referencia a cada modelo (para P2003 al borrar): REFERENCIAS.servicio = [{ modelo:'cita', fk:'servicioId', ... }]
const REFERENCIAS = Object.fromEntries(NOMBRES_MODELOS.map((m) => [m, []]));
for (const [modelo, def] of Object.entries(MODELOS)) {
  for (const rel of Object.values(def.relaciones)) {
    REFERENCIAS[rel.modelo].push({
      modelo,
      fk: rel.fk,
      constraint: `${def.tabla}_${aColumna(rel.fk)}_fkey`,
    });
  }
}

const OPERACIONES_NO_SOPORTADAS = [
  'update',
  'delete',
  'upsert',
  'createMany',
  'createManyAndReturn',
  'updateManyAndReturn',
  'findUniqueOrThrow',
  'findFirstOrThrow',
  'aggregate',
  'groupBy',
];

// ---------------------------------------------------------------------------
// Valores: validación/coerción de tipos, copias y comparación
// ---------------------------------------------------------------------------

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const describir = (valor) => (typeof valor === 'string' ? JSON.stringify(valor) : `${typeof valor} ${String(valor)}`);

/** Valida el valor contra el tipo del campo y lo devuelve en su forma canónica (Date, FakeDecimal...). */
function coaccionar(modelo, nombre, def, valor) {
  const donde = `${modelo}.${nombre}`;
  switch (def.tipo) {
    case 'uuid':
      if (typeof valor !== 'string') throw errorValidacion(`${donde} debe ser un UUID (string), recibió ${describir(valor)}`);
      if (!UUID_RE.test(valor)) {
        throw errorPrisma('P2023', { message: 'invalid uuid' }, `Inconsistent column data: UUID inválido en ${donde}: ${describir(valor)}`);
      }
      return valor.toLowerCase();
    case 'string':
      if (typeof valor !== 'string') throw errorValidacion(`${donde} debe ser string, recibió ${describir(valor)}`);
      return valor;
    case 'int':
      if (!Number.isInteger(valor)) throw errorValidacion(`${donde} debe ser un entero, recibió ${describir(valor)}`);
      return valor;
    case 'bytes':
      if (!Buffer.isBuffer(valor) && !(valor instanceof Uint8Array)) {
        throw errorValidacion(`${donde} debe ser Buffer o Uint8Array, recibió ${describir(valor)}`);
      }
      return Buffer.from(valor); // copia: la "BD" no comparte memoria con quien llama
    case 'bool':
      if (typeof valor !== 'boolean') throw errorValidacion(`${donde} debe ser booleano, recibió ${describir(valor)}`);
      return valor;
    case 'date': {
      const fecha = valor instanceof Date ? new Date(valor.getTime()) : typeof valor === 'string' ? new Date(valor) : null;
      if (!fecha || Number.isNaN(fecha.getTime())) {
        throw errorValidacion(`${donde} debe ser una fecha válida (Date o ISO-8601), recibió ${describir(valor)}`);
      }
      return fecha;
    }
    case 'decimal':
      if (typeof valor !== 'number' && typeof valor !== 'string' && !(valor instanceof FakeDecimal)) {
        throw errorValidacion(`${donde} debe ser número, string o Decimal, recibió ${describir(valor)}`);
      }
      return new FakeDecimal(valor, def.escala);
    case 'enum':
      if (!def.valores.includes(valor)) {
        throw errorValidacion(`${donde} = ${describir(valor)} no es un valor del enum (${def.valores.join(', ')})`);
      }
      return valor;
    default:
      throw new Error(`fakePrisma: tipo interno desconocido ${def.tipo}`);
  }
}

/** Como coaccionar, pero admite null solo en campos opcionales. */
function normalizar(modelo, nombre, def, valor) {
  if (valor === null) {
    if (!def.opcional) throw errorValidacion(`${modelo}.${nombre} no admite null`);
    return null;
  }
  return coaccionar(modelo, nombre, def, valor);
}

function clonarValor(valor) {
  if (valor instanceof Date) return new Date(valor.getTime());
  if (valor instanceof FakeDecimal) return new FakeDecimal(valor);
  if (Buffer.isBuffer(valor)) return Buffer.from(valor);
  return valor;
}

/** Copia de una fila: ninguna salida del fake comparte objetos mutables con la "BD". */
function clonarFila(fila) {
  const copia = {};
  for (const k of Object.keys(fila)) copia[k] = clonarValor(fila[k]);
  return copia;
}

const comparable = (def, valor, insensible) => {
  if (def.tipo === 'date') return valor.getTime();
  if (def.tipo === 'decimal') return valor.toNumber();
  if (def.tipo === 'bytes') return valor.toString('hex');
  return insensible && typeof valor === 'string' ? valor.toLowerCase() : valor;
};

/** Igualdad SQL-ish: null solo es igual a null. */
function iguales(def, a, b, insensible) {
  if (a === null || b === null) return a === b;
  return comparable(def, a, insensible) === comparable(def, b, insensible);
}

/** Orden (-1/0/1) de dos valores NO nulos. */
function comparar(def, a, b, insensible = false) {
  if (def.tipo === 'enum') return Math.sign(def.valores.indexOf(a) - def.valores.indexOf(b));
  const x = comparable(def, a, insensible);
  const y = comparable(def, b, insensible);
  if (def.tipo === 'string') return x.localeCompare(y, 'es');
  if (x < y) return -1;
  return x > y ? 1 : 0;
}

const esObjetoPlano = (v) =>
  v !== null &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  !(v instanceof Date) &&
  !(v instanceof FakeDecimal) &&
  !(v instanceof Uint8Array); // incluye Buffer: es el valor de un campo Bytes, no un filtro

// ---------------------------------------------------------------------------
// Filtros por campo (puros: no dependen del estado)
// ---------------------------------------------------------------------------

/**
 * Evalúa un filtro de operadores ({ equals, in, lt, not, mode... }) contra el valor de la fila.
 * No corta en el primer operador que falla: así, evaluarlo con valor null también VALIDA todos los
 * operandos (tipos, UUID, enums) aunque la tabla esté vacía (ver validarWhere).
 */
function evaluarFiltro(modelo, nombre, def, valor, filtro) {
  const { mode, ...operadores } = filtro;
  if (mode !== undefined && mode !== 'default' && mode !== 'insensitive') {
    throw errorValidacion(`mode inválido en ${modelo}.${nombre}: ${describir(mode)}`);
  }
  const insensible = mode === 'insensitive';
  if (insensible && def.tipo !== 'string') {
    throw errorValidacion(`mode:'insensitive' solo aplica a campos de texto (${modelo}.${nombre})`);
  }
  const operando = (v) => normalizar(modelo, nombre, def, v);

  const cumple = (op, bruto) => {
    switch (op) {
      case 'equals':
        return iguales(def, valor, operando(bruto), insensible);
      case 'not': {
        if (esObjetoPlano(bruto)) {
          const interno = evaluarFiltro(modelo, nombre, def, valor, mode === undefined ? bruto : { ...bruto, mode });
          return valor !== null && !interno;
        }
        const referencia = operando(bruto);
        if (referencia === null) return valor !== null;
        return valor !== null && !iguales(def, valor, referencia, insensible); // SQL: `col <> x` descarta los NULL
      }
      case 'in': {
        if (!Array.isArray(bruto)) throw errorValidacion(`${modelo}.${nombre}.in debe ser un arreglo`);
        const lista = bruto.map(operando);
        return valor !== null && lista.some((x) => x !== null && iguales(def, valor, x, insensible));
      }
      case 'lt':
      case 'lte':
      case 'gt':
      case 'gte': {
        const referencia = operando(bruto);
        if (valor === null || referencia === null) return false;
        const orden = comparar(def, valor, referencia, insensible);
        return { lt: orden < 0, lte: orden <= 0, gt: orden > 0, gte: orden >= 0 }[op];
      }
      case 'contains':
      case 'startsWith':
      case 'endsWith': {
        if (def.tipo !== 'string') throw errorValidacion(`${op} solo aplica a campos de texto (${modelo}.${nombre})`);
        const referencia = operando(bruto);
        if (valor === null || referencia === null) return false;
        const a = insensible ? valor.toLowerCase() : valor;
        const b = insensible ? referencia.toLowerCase() : referencia;
        return { contains: a.includes(b), startsWith: a.startsWith(b), endsWith: a.endsWith(b) }[op];
      }
      default:
        throw noSoporta(`el operador "${op}" en where (${modelo}.${nombre})`);
    }
  };

  let coincide = true;
  for (const [op, bruto] of Object.entries(operadores)) {
    if (bruto !== undefined && !cumple(op, bruto)) coincide = false;
  }
  return coincide;
}

/**
 * Valida la ESTRUCTURA y los valores de un where (campos conocidos, relaciones soportadas, tipos,
 * UUID, enums, operadores) antes de recorrer filas: como la BD real, una consulta mal formada
 * falla aunque la tabla esté vacía.
 */
function validarWhere(modelo, where) {
  if (where === undefined) return;
  if (!esObjetoPlano(where)) throw errorValidacion(`where inválido en ${modelo}: ${describir(where)}`);
  const def = MODELOS[modelo];
  for (const [clave, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (clave === 'AND' || clave === 'OR' || clave === 'NOT') {
      (Array.isArray(cond) ? cond : [cond]).forEach((w) => validarWhere(modelo, w));
    } else if (def.campos[clave]) {
      if (esObjetoPlano(cond)) evaluarFiltro(modelo, clave, def.campos[clave], null, cond);
      else normalizar(modelo, clave, def.campos[clave], cond);
    } else if (def.relaciones[clave]) {
      if (cond === null) continue;
      if (!esObjetoPlano(cond)) throw errorValidacion(`filtro inválido para la relación ${modelo}.${clave}`);
      validarWhere(def.relaciones[clave].modelo, cond);
    } else if (def.noSoportadas.includes(clave)) {
      throw noSoporta(`filtros por la relación "${clave}" (a-muchos o inversa) en ${modelo}`);
    } else {
      throw errorValidacion(`campo desconocido "${clave}" en where de ${modelo}`);
    }
  }
}

/**
 * Valida select/include (recursivamente, incluidos los anidados) ANTES de leer filas: como Prisma,
 * un select/include inválido falla aunque la tabla esté vacía. Solo se admiten relaciones a-uno.
 */
function validarProyeccion(modelo, opciones = {}) {
  const { select, include } = opciones;
  if (select && include) throw errorValidacion(`select e include no pueden usarse a la vez (${modelo})`);
  const def = MODELOS[modelo];

  for (const [tipo, mapa] of [['select', select], ['include', include]]) {
    if (!mapa) continue;
    if (!esObjetoPlano(mapa)) throw errorValidacion(`${tipo} inválido en ${modelo}`);
    for (const [nombre, valor] of Object.entries(mapa)) {
      if (!valor) continue;
      if (def.campos[nombre]) {
        if (tipo === 'include') throw errorValidacion(`include no admite campos escalares (${modelo}.${nombre})`);
        continue;
      }
      const rel = def.relaciones[nombre];
      if (!rel) {
        if (def.noSoportadas.includes(nombre) || nombre.startsWith('_')) {
          throw noSoporta(`select/include de "${nombre}" (relación a-muchos, inversa o _count) en ${modelo}`);
        }
        throw errorValidacion(`campo desconocido "${nombre}" en ${tipo} de ${modelo}`);
      }
      const anidado = valor === true ? {} : valor;
      if (!esObjetoPlano(anidado)) throw errorValidacion(`${tipo} inválido en ${modelo}.${nombre}`);
      for (const k of Object.keys(anidado)) {
        if (k !== 'select' && k !== 'include') throw noSoporta(`la opción "${k}" dentro de select/include de ${modelo}.${nombre}`);
      }
      validarProyeccion(rel.modelo, anidado);
    }
  }
}

// ---------------------------------------------------------------------------
// Fábrica
// ---------------------------------------------------------------------------

function createFakePrisma() {
  const vacio = () => Object.fromEntries(NOMBRES_MODELOS.map((m) => [m, []]));
  let estado = vacio(); // { usuario: [filas], clinica: [...], ... } (se reasigna al hacer rollback/reset)
  const calls = { queryRaw: [], transaction: 0 };
  const fallos = new Map(); // 'modelo.op' -> [errores pendientes]
  let turno = Promise.resolve(); // cola que serializa $transaction

  const clonarEstado = () => Object.fromEntries(NOMBRES_MODELOS.map((m) => [m, estado[m].map(clonarFila)]));

  function exigirModelo(modelo) {
    if (!MODELOS[modelo]) {
      throw errorValidacion(`modelo desconocido "${modelo}" (modelos: ${NOMBRES_MODELOS.join(', ')})`);
    }
    return MODELOS[modelo];
  }

  function consumirFallo(modelo, op) {
    const llave = `${modelo}.${op}`;
    const cola = fallos.get(llave);
    if (!cola) return;
    const error = cola.shift();
    if (cola.length === 0) fallos.delete(llave);
    throw error;
  }

  function validarOpciones(modelo, op, args, permitidas) {
    if (args === undefined) return {};
    if (!esObjetoPlano(args)) throw errorValidacion(`${modelo}.${op} espera un objeto de opciones`);
    for (const k of Object.keys(args)) {
      if (args[k] !== undefined && !permitidas.includes(k)) throw noSoporta(`la opción "${k}" en ${modelo}.${op}`);
    }
    if (permitidas.includes('select')) validarProyeccion(modelo, args);
    return args;
  }

  // --- where ---------------------------------------------------------------

  // Asume el where ya validado con validarWhere.
  function coincide(modelo, fila, where) {
    if (where === undefined) return true;
    const def = MODELOS[modelo];
    const lista = (cond) => (Array.isArray(cond) ? cond : [cond]);

    return Object.entries(where).every(([clave, cond]) => {
      if (cond === undefined) return true; // Prisma ignora los undefined
      if (clave === 'AND') return lista(cond).every((w) => coincide(modelo, fila, w));
      if (clave === 'OR') return lista(cond).some((w) => coincide(modelo, fila, w));
      if (clave === 'NOT') return !lista(cond).some((w) => coincide(modelo, fila, w));
      if (def.campos[clave]) return coincideCampo(modelo, clave, fila[clave], cond);
      const rel = def.relaciones[clave];
      const destino = estado[rel.modelo].find((r) => r.id === fila[rel.fk]);
      if (cond === null) return !destino;
      return Boolean(destino) && coincide(rel.modelo, destino, cond);
    });
  }

  function coincideCampo(modelo, nombre, valor, cond) {
    const def = MODELOS[modelo].campos[nombre];
    if (esObjetoPlano(cond)) return evaluarFiltro(modelo, nombre, def, valor, cond);
    return iguales(def, valor, normalizar(modelo, nombre, def, cond), false);
  }

  // --- orderBy -------------------------------------------------------------

  function ordenar(modelo, filas, orderBy) {
    if (orderBy === undefined) return filas;
    const def = MODELOS[modelo];
    const criterios = [];
    for (const item of Array.isArray(orderBy) ? orderBy : [orderBy]) {
      if (!esObjetoPlano(item)) throw errorValidacion(`orderBy inválido en ${modelo}`);
      for (const [nombre, dir] of Object.entries(item)) {
        if (!def.campos[nombre]) {
          if (def.relaciones[nombre] || def.noSoportadas.includes(nombre)) throw noSoporta(`orderBy por relación ("${nombre}") en ${modelo}`);
          throw errorValidacion(`campo desconocido "${nombre}" en orderBy de ${modelo}`);
        }
        if (dir !== 'asc' && dir !== 'desc') throw noSoporta(`orderBy ${nombre}: ${describir(dir)} (solo 'asc' | 'desc')`);
        criterios.push([nombre, def.campos[nombre], dir === 'asc' ? 1 : -1]);
      }
    }
    return [...filas].sort((a, b) => {
      for (const [nombre, campoDef, signo] of criterios) {
        const x = a[nombre];
        const y = b[nombre];
        if (x === null || y === null) {
          if (x === y) continue;
          return (x === null ? 1 : -1) * signo; // PostgreSQL: NULL es "mayor" (al final en asc)
        }
        const orden = comparar(campoDef, x, y);
        if (orden !== 0) return orden * signo;
      }
      return 0;
    });
  }

  // --- select / include ----------------------------------------------------

  // Asumen select/include ya validados con validarProyeccion.
  function proyectarRelacion(modelo, fila, nombre, opciones) {
    const rel = MODELOS[modelo].relaciones[nombre];
    const destino = estado[rel.modelo].find((r) => r.id === fila[rel.fk]);
    return destino ? proyectar(rel.modelo, destino, opciones === true ? {} : opciones) : null;
  }

  function proyectar(modelo, fila, { select, include } = {}) {
    if (!fila) return null;
    const def = MODELOS[modelo];

    if (select) {
      const salida = {};
      for (const [nombre, valor] of Object.entries(select)) {
        if (!valor) continue;
        salida[nombre] = def.campos[nombre] ? clonarValor(fila[nombre]) : proyectarRelacion(modelo, fila, nombre, valor);
      }
      return salida;
    }

    const salida = clonarFila(fila);
    for (const [nombre, valor] of Object.entries(include || {})) {
      if (valor) salida[nombre] = proyectarRelacion(modelo, fila, nombre, valor);
    }
    return salida;
  }

  // --- escritura: filas nuevas, cambios, unicidad y claves foráneas ---------

  function rechazarClavesAjenas(modelo, datos, contexto) {
    const def = MODELOS[modelo];
    for (const k of Object.keys(datos)) {
      if (def.campos[k]) continue;
      if (def.relaciones[k] || def.noSoportadas.includes(k)) {
        throw noSoporta(`${contexto} con la relación "${k}" (usa la clave foránea directamente)`);
      }
      throw errorValidacion(`campo desconocido "${k}" en ${contexto} de ${modelo}`);
    }
  }

  /** Fila completa (defaults + datos validados) para create/$insert. */
  function construirFila(modelo, datos, contexto) {
    if (!esObjetoPlano(datos)) throw errorValidacion(`${contexto} de ${modelo} requiere "data" (objeto)`);
    rechazarClavesAjenas(modelo, datos, contexto);
    const fila = {};
    for (const [nombre, def] of Object.entries(MODELOS[modelo].campos)) {
      let valor = datos[nombre];
      if (valor === undefined) {
        if (def.defecto !== undefined) valor = typeof def.defecto === 'function' ? def.defecto() : def.defecto;
        else if (def.opcional) valor = null;
        else throw errorValidacion(`falta el campo obligatorio "${nombre}" en ${contexto} de ${modelo}`);
      }
      fila[nombre] = normalizar(modelo, nombre, def, valor);
    }
    return fila;
  }

  /** Cambios de un updateMany: valores o { set: valor }; los demás operadores no están soportados. */
  function construirCambios(modelo, data) {
    if (!esObjetoPlano(data)) throw errorValidacion(`updateMany de ${modelo} requiere "data" (objeto)`);
    rechazarClavesAjenas(modelo, data, 'updateMany');
    const cambios = {};
    for (const [nombre, bruto] of Object.entries(data)) {
      let valor = bruto;
      if (esObjetoPlano(bruto)) {
        const operadores = Object.keys(bruto);
        const esRelativo = operadores.length === 1 && (operadores[0] === 'increment' || operadores[0] === 'decrement');
        if (operadores.length !== 1 || (operadores[0] !== 'set' && !esRelativo)) {
          throw noSoporta(`operadores de actualización (${operadores.join(', ')}) en ${modelo}.${nombre}`);
        }
        if (esRelativo) {
          const def = MODELOS[modelo].campos[nombre];
          const n = bruto[operadores[0]];
          if (def.tipo !== 'int' || !Number.isInteger(n)) {
            throw errorValidacion(`${operadores[0]} solo admite un entero sobre un campo entero (${modelo}.${nombre})`);
          }
          cambios[nombre] = new CambioRelativo(operadores[0] === 'increment' ? n : -n);
          continue;
        }
        valor = bruto.set;
      }
      if (valor === undefined) continue;
      cambios[nombre] = normalizar(modelo, nombre, MODELOS[modelo].campos[nombre], valor);
    }
    return cambios;
  }

  function verificarUnicos(modelo, fila, tabla, propioIndice = -1) {
    for (const columnas of [['id'], ...MODELOS[modelo].unicos]) {
      if (columnas.some((c) => fila[c] === null)) continue; // en SQL los NULL nunca chocan
      const choca = tabla.some((otra, i) => i !== propioIndice && columnas.every((c) => otra[c] === fila[c]));
      if (choca) {
        throw errorPrisma(
          'P2002',
          { modelName: nombreModelo(modelo), target: columnas.map(aColumna) },
          `Unique constraint failed on the fields: (${columnas.map((c) => `\`${c}\``).join(',')})`
        );
      }
    }
  }

  function verificarClavesForaneas(modelo, fila) {
    for (const rel of Object.values(MODELOS[modelo].relaciones)) {
      const valor = fila[rel.fk];
      if (valor === null || estado[rel.modelo].some((r) => r.id === valor)) continue;
      const constraint = `${MODELOS[modelo].tabla}_${aColumna(rel.fk)}_fkey`;
      throw errorPrisma(
        'P2003',
        { modelName: nombreModelo(modelo), field_name: `${constraint} (index)`, constraint },
        `Foreign key constraint violated on the constraint: \`${constraint}\``
      );
    }
  }

  function insertar(modelo, datos, contexto) {
    const fila = construirFila(modelo, datos, contexto);
    verificarUnicos(modelo, fila, estado[modelo]);
    verificarClavesForaneas(modelo, fila);
    estado[modelo].push(fila);
    return fila;
  }

  // --- where de findUnique ---------------------------------------------------

  function whereUnico(modelo, where) {
    if (!esObjetoPlano(where)) throw errorValidacion(`${modelo}.findUnique requiere "where"`);
    const unicos = MODELOS[modelo].unicos;
    const llavesUnicas = ['id', ...unicos.map((u) => u.join('_'))];
    const presentes = Object.keys(where).filter((k) => where[k] !== undefined);
    const llave = presentes.find((k) => llavesUnicas.includes(k));
    if (!llave) {
      throw errorValidacion(
        `${modelo}.findUnique requiere un campo único (${llavesUnicas.join(', ')}) con valor en where; recibió: ${presentes.join(', ') || '(nada)'}`
      );
    }
    if (where[llave] === null) throw errorValidacion(`${modelo}.findUnique: ${llave} no puede ser null`);
    // Clave compuesta ({ clinicaId_nombre: { clinicaId, nombre } }) -> campos sueltos
    if (!unicos.some((u) => u.length > 1 && u.join('_') === llave)) return where;
    const { [llave]: compuesta, ...resto } = where;
    if (!esObjetoPlano(compuesta)) throw errorValidacion(`${modelo}.findUnique: ${llave} debe ser un objeto`);
    return { ...resto, ...compuesta };
  }

  /** P2003 si alguna de las filas está referenciada por otra tabla (FK Restrict). */
  function exigirSinReferencias(modelo, filas) {
    for (const fila of filas) {
      for (const ref of REFERENCIAS[modelo]) {
        if (!estado[ref.modelo].some((otra) => otra[ref.fk] === fila.id)) continue;
        throw errorPrisma(
          'P2003',
          { modelName: nombreModelo(modelo), field_name: `${ref.constraint} (index)`, constraint: ref.constraint },
          `Foreign key constraint violated on the constraint: \`${ref.constraint}\``
        );
      }
    }
  }

  // --- delegados ---------------------------------------------------------------

  function crearDelegado(modelo) {
    const envolver = (op, fn) => async (args) => {
      consumirFallo(modelo, op); // $failNext
      return fn(args);
    };
    const filtrar = (where) => {
      validarWhere(modelo, where);
      return estado[modelo].filter((fila) => coincide(modelo, fila, where));
    };

    const delegado = {
      findUnique: envolver('findUnique', (args) => {
        const opciones = validarOpciones(modelo, 'findUnique', args, ['where', 'select', 'include']);
        const fila = filtrar(whereUnico(modelo, opciones.where))[0];
        return proyectar(modelo, fila, opciones);
      }),

      findFirst: envolver('findFirst', (args) => {
        const opciones = validarOpciones(modelo, 'findFirst', args, ['where', 'orderBy', 'select', 'include']);
        const fila = ordenar(modelo, filtrar(opciones.where), opciones.orderBy)[0];
        return proyectar(modelo, fila, opciones);
      }),

      findMany: envolver('findMany', (args) => {
        const opciones = validarOpciones(modelo, 'findMany', args, ['where', 'orderBy', 'select', 'include', 'skip', 'take']);
        for (const k of ['skip', 'take']) {
          const v = opciones[k];
          if (v !== undefined && !Number.isInteger(v)) {
            throw errorValidacion(`${k} debe ser un entero en ${modelo}.findMany, recibió ${describir(v)}`);
          }
          if (v !== undefined && v < 0) throw noSoporta(`${k} negativo en ${modelo}.findMany`);
        }
        const filas = ordenar(modelo, filtrar(opciones.where), opciones.orderBy);
        const desde = opciones.skip ?? 0;
        const hasta = opciones.take === undefined ? undefined : desde + opciones.take;
        return filas.slice(desde, hasta).map((fila) => proyectar(modelo, fila, opciones));
      }),

      count: envolver('count', (args) => {
        const opciones = validarOpciones(modelo, 'count', args, ['where']);
        return filtrar(opciones.where).length;
      }),

      create: envolver('create', (args) => {
        const opciones = validarOpciones(modelo, 'create', args, ['data', 'select', 'include']);
        const fila = insertar(modelo, opciones.data, 'create');
        return proyectar(modelo, fila, opciones);
      }),

      updateMany: envolver('updateMany', (args) => {
        const opciones = validarOpciones(modelo, 'updateMany', args, ['where', 'data']);
        const cambios = construirCambios(modelo, opciones.data);
        const tabla = estado[modelo];
        const objetivo = new Set(filtrar(opciones.where));

        const resultado = tabla.map((fila) => {
          if (!objetivo.has(fila)) return fila;
          const nueva = { ...fila };
          for (const [k, v] of Object.entries(cambios)) {
            if (v instanceof CambioRelativo) nueva[k] = nueva[k] === null ? null : nueva[k] + v.delta; // SQL: NULL + n = NULL
            else nueva[k] = clonarValor(v);
          }
          if (!('updatedAt' in cambios)) nueva.updatedAt = new Date();
          return nueva;
        });

        // Se valida todo antes de aplicar nada (la sentencia SQL es atómica).
        resultado.forEach((fila, i) => {
          if (fila === tabla[i]) return;
          verificarUnicos(modelo, fila, resultado, i);
          verificarClavesForaneas(modelo, fila);
        });
        estado[modelo] = resultado;
        return { count: objetivo.size };
      }),

      deleteMany: envolver('deleteMany', (args) => {
        const opciones = validarOpciones(modelo, 'deleteMany', args, ['where']);
        const objetivo = filtrar(opciones.where);
        exigirSinReferencias(modelo, objetivo);
        const ids = new Set(objetivo.map((fila) => fila.id));
        estado[modelo] = estado[modelo].filter((fila) => !ids.has(fila.id));
        return { count: objetivo.length };
      }),
    };

    // delete (por campo único): solo en los modelos marcados con permiteDelete.
    if (MODELOS[modelo].permiteDelete) {
      delegado.delete = envolver('delete', (args) => {
        const opciones = validarOpciones(modelo, 'delete', args, ['where', 'select']);
        const fila = filtrar(whereUnico(modelo, opciones.where))[0];
        if (!fila) {
          throw errorPrisma(
            'P2025',
            { modelName: nombreModelo(modelo), cause: 'Record to delete does not exist.' },
            'An operation failed because it depends on one or more records that were required but not found. Record to delete does not exist.'
          );
        }
        exigirSinReferencias(modelo, [fila]);
        const resultado = proyectar(modelo, fila, opciones);
        estado[modelo] = estado[modelo].filter((otra) => otra.id !== fila.id);
        return resultado;
      });
    }

    for (const op of OPERACIONES_NO_SOPORTADAS) {
      if (op === 'delete' && MODELOS[modelo].permiteDelete) continue;
      delegado[op] = async () => {
        throw noSoporta(`${modelo}.${op}`);
      };
    }
    return delegado;
  }

  const delegados = Object.fromEntries(NOMBRES_MODELOS.map((m) => [m, crearDelegado(m)]));

  // --- API pública --------------------------------------------------------------

  const fake = {
    ...delegados,
    $calls: calls,

    async $connect() {},
    async $disconnect() {},

    $reset() {
      estado = vacio();
      calls.queryRaw.length = 0;
      calls.transaction = 0;
      fallos.clear();
      turno = Promise.resolve();
    },

    $insert(modelo, datos) {
      exigirModelo(modelo);
      return clonarFila(insertar(modelo, datos, '$insert'));
    },

    $tabla(modelo) {
      exigirModelo(modelo);
      return estado[modelo].map(clonarFila);
    },

    $failNext(modelo, op, error) {
      if (!fake[modelo] || modelo.startsWith('$') || typeof fake[modelo][op] !== 'function') {
        throw new Error(`fakePrisma: $failNext(${String(modelo)}, ${String(op)}) no corresponde a ningún método de un modelo`);
      }
      const llave = `${modelo}.${op}`;
      if (!fallos.has(llave)) fallos.set(llave, []);
      fallos.get(llave).push(error === undefined ? new Error(`fakePrisma: fallo simulado en ${llave}`) : error);
    },

    $transaction(fn) {
      if (typeof fn !== 'function') {
        return Promise.reject(noSoporta('$transaction con un arreglo de operaciones (usa un callback)'));
      }
      // Cliente transaccional: mismos delegados y $queryRaw, sin $transaction (Prisma tampoco lo ofrece).
      const tx = Object.create(fake);
      tx.$transaction = () => Promise.reject(noSoporta('$transaction anidadas'));

      const ejecutar = async () => {
        calls.transaction += 1;
        const respaldo = clonarEstado();
        try {
          return await fn(tx);
        } catch (err) {
          estado = respaldo; // rollback
          throw err;
        }
      };
      const resultado = turno.then(ejecutar);
      turno = resultado.then(
        () => undefined,
        () => undefined
      );
      return resultado;
    },

    async $queryRaw(strings, ...values) {
      if (!Array.isArray(strings)) throw noSoporta('$queryRaw sin plantilla etiquetada (usa $queryRaw`SELECT ...`)');
      const sql = strings.reduce((acc, parte, i) => acc + parte + (i < values.length ? `$${i + 1}` : ''), '');
      calls.queryRaw.push({ sql, values });
      return [{}];
    },
  };

  for (const op of ['$queryRawUnsafe', '$executeRaw', '$executeRawUnsafe']) {
    fake[op] = async () => {
      throw noSoporta(op);
    };
  }

  return fake;
}

module.exports = { createFakePrisma, FakeDecimal, errorPrisma, errorInicializacion, clonarFila };
