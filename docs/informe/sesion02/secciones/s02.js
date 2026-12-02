'use strict';

// Sección 2 — Requerimientos (existentes y propuestos).

const { h1, h2, parrafo, tabla, nota, estado, refTabla } = require('../util2');
const d = require('../datos-hito1');

const r = d.reglas;
const e = (s) => `\`${s}\``;
const EXI = estado('Existente');
const PRO = estado('Propuesto');

// RF existentes agrupados por módulo (fuente: informe técnico, sección 5).
const RF_EXISTENTES = [
  ['Autenticación', 'RF-01 a RF-04', 'Registro de clientes, inicio de sesión con JWT, perfil y cambio de contraseña.'],
  ['Catálogo público', 'RF-05 a RF-08', 'Clínicas cercanas (radio e icono), ficha por slug, servicios y veterinarios activos.'],
  ['Clínicas', 'RF-09 a RF-13', 'Marca de la clínica propia; el super administrador lista, crea y suspende clínicas.'],
  ['Veterinarios', 'RF-14 a RF-18', 'Equipo de la clínica: listar, alta, edición y baja lógica.'],
  ['Servicios', 'RF-19 a RF-24', 'Catálogo con iconos de lista blanca: CRUD, activar o desactivar.'],
  ['Mascotas', 'RF-25 a RF-29', 'CRUD de las mascotas del cliente; el personal ve las de sus citas.'],
  ['Citas', 'RF-30 a RF-34', 'Reservar con control de solapes, listar, consultar, cambiar de estado, videollamada.'],
  ['Historia clínica', 'RF-35 a RF-38', 'Registrar, consultar y corregir (72 h) la historia; historial de la mascota.'],
  ['Asistente virtual', 'RF-39 a RF-41', 'Bienvenida, mensajes por REST y conversación en tiempo real (Socket.io).'],
  ['Interfaz React', 'RF-42 a RF-44', 'Marca de la clínica, sesión con rutas por rol y agenda en calendario.'],
];

// RF nuevos: [ID, requisito, rol, operación]
const RF_NUEVOS = [
  ['RF-45', 'Buscar clínicas por la necesidad de la mascota (texto y etiquetas), con distancia opcional.', 'Público', e('GET /public/clinicas/buscar')],
  ['RF-46', 'Consultar el catálogo cerrado de etiquetas.', 'Público', e('GET /public/etiquetas')],
  ['RF-47', 'Definir las especialidades de la clínica (hasta 5 etiquetas).', 'ADMIN', e('PUT /clinicas/mia/especialidades')],
  ['RF-48', 'Asignar una etiqueta opcional a cada servicio.', 'ADMIN', `${e('POST /servicios')}, ${e('PUT /servicios/:id')}`],
  ['RF-49', 'Enviar una solicitud de reserva: nace PENDIENTE y no ocupa horario.', 'CLIENTE', e('POST /citas')],
  ['RF-50', 'Ver la bandeja de solicitudes y el contador de pendientes y no leídas.', 'VET, ADMIN', `${e('GET /citas/solicitudes')}, ${e('GET /citas/solicitudes/resumen')}`],
  ['RF-51', 'Marcar una solicitud como leída.', 'VET asignado', e('PATCH /citas/:id/leida')],
  ['RF-52', 'Aceptar una solicitud revalidando el horario con candado (409 si se ocupó).', 'ADMIN, VET asignado', `${e('PATCH /citas/:id/estado')} (CONFIRMADA)`],
  ['RF-53', 'Rechazar una solicitud con motivo obligatorio.', 'ADMIN, VET asignado', `${e('PATCH /citas/:id/estado')} (RECHAZADA)`],
  ['RF-54', 'Consultar el estado de las solicitudes propias y el motivo de un rechazo.', 'CLIENTE', `${e('GET /citas')}, ${e('GET /citas/:id')}`],
  ['RF-55', 'Programar una cita ya confirmada para un paciente (origen CLINICA).', 'VET, ADMIN', `${e('POST /citas')} (veterinarioId opcional)`],
  ['RF-56', 'Listar pacientes de la clínica y buscar un cliente por correo exacto (sin teléfono).', 'ADMIN, VET', `${e('GET /pacientes')}, ${e('GET /pacientes/buscar')}`],
  ['RF-57', 'Ver las citas programadas por la clínica («Programada por la clínica»).', 'CLIENTE', `${e('GET /citas')} (campo origen)`],
  ['RF-58', 'Subir el logotipo (PNG, JPEG o WebP, hasta 1 MiB).', 'ADMIN', e('POST /clinicas/mia/logo')],
  ['RF-59', 'Eliminar el logotipo de la clínica.', 'ADMIN', e('DELETE /clinicas/mia/logo')],
  ['RF-60', 'Servir el logotipo de una clínica activa.', 'Público', e('GET /public/clinicas/:clinicaId/logo')],
  ['RF-61', 'Elegir la plantilla de la ficha (CLASICA, EDITORIAL o MOSAICO).', 'ADMIN', `${e('PUT /clinicas/mia/marca')} (plantilla)`],
  ['RF-62', 'Mostrar la ficha pública según la plantilla elegida.', 'Público', `${e('GET /public/clinicas/:slug')} + interfaz`],
  ['RF-63', 'Pedir confirmación previa en acciones con datos personales o efecto relevante.', 'Todos', 'Interfaz: `ConfirmDialog`'],
];

// RNF: [ID, categoría, requisito, estado]
const RNF = [
  ['RNF-01 a RNF-05', 'Seguridad y privacidad', `JWT HS256 (${r.jwtExpiraPorDefecto}) y bcryptjs (coste ${r.bcryptCoste}); el tenant sale del usuario autenticado y un recurso ajeno responde 404; Zod con \`.strict()\`, JSON de hasta ${r.jsonLimite} y CORS; el super administrador no lee historias clínicas; el asistente admite ${r.chatMaxMensajes} mensajes por minuto, ${r.chatMaxCaracteres} caracteres y ${r.chatMaxSockets} conexiones por usuario.`, EXI],
  ['RNF-06 a RNF-09', 'Integridad, rendimiento, usabilidad y mantenibilidad', `Reserva en transacción con candado por veterinario, claves foráneas Restrict y fechas en UTC; código inicial ≈ ${d.frontend.chunkInicialKbGzip} kB (gzip) con páginas bajo demanda; interfaz adaptable con estados de carga, éxito, error y vacío; capas rutas, controlador, servicio y reglas puras, con documentación y código en paridad por pruebas.`, EXI],
  ['RNF-10 a RNF-13', 'Portabilidad, observabilidad, documentación y escalabilidad', `Node.js, PostgreSQL y variables de entorno, con Docker y Render preparados; ruta \`/api/health\` y cierre ordenado; OpenAPI ${d.openapi.version} y colección Postman de ${d.newman.requests} requests; límite conocido: los contadores del chat viven en la memoria de cada proceso.`, EXI],
  ['RNF-14', 'Seguridad de subida', 'Archivos en memoria con límites (1 MiB, 1 archivo); tipo por magic bytes (PNG, JPEG, WebP); SVG y GIF rechazados; se ignora el nombre y el MIME declarados; cabeceras defensivas al servir.', PRO],
  ['RNF-15', 'Almacenamiento intercambiable', 'Interfaz `storage` con drivers `local`, `bd` y `memoria` (`STORAGE_DRIVER`); el servicio solo guarda la clave.', PRO],
  ['RNF-16', 'Notificaciones por sondeo', 'La bandeja se actualiza con una consulta ligera cada 60 s como máximo, sin estado en memoria del servidor.', PRO],
  ['RNF-17', 'Búsqueda determinista', 'Diccionario de sinónimos: mismo texto, mismo resultado, sin servicios externos ni IA generativa.', PRO],
];

module.exports = [
  h1('Requerimientos'),

  h2('Requerimientos funcionales existentes'),
  parrafo(
    `El sistema base cubre RF-01 a RF-44 (${refTabla('rf-exist')}); todos están implementados y probados. El detalle de cada uno (rol y endpoint) está en la sección 5 del informe técnico.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'rf-exist',
    titulo: 'Requerimientos funcionales existentes, por módulo (44 en total).',
    fuente: 8,
    columnas: [
      { t: 'Módulo', w: 16 },
      { t: 'IDs', w: 14, a: 'centro' },
      { t: 'Descripción resumida', w: 60 },
      { t: 'Estado', w: 10, a: 'centro' },
    ],
    negritaPrimera: true,
    filas: RF_EXISTENTES.map((f) => [...f, EXI]),
    origen: 'informe técnico, sección 5 (backend/src/modules y backend/src/docs/openapi).',
  }),

  h2('Requerimientos funcionales propuestos (RF-45 a RF-63)'),
  parrafo(
    `La ${refTabla('rf-nuevos')} lista los 19 requerimientos nuevos, todos en estado **Propuesto**, con el rol que los ejecuta y la operación que los atiende (prefijo \`/api\`; detalle en la sección 6).`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'rf-nuevos',
    titulo: 'Requerimientos funcionales propuestos (RF-45 a RF-63).',
    fuente: 8,
    columnas: [
      { t: 'ID', w: 7, a: 'centro' },
      { t: 'Requisito', w: 40 },
      { t: 'Rol', w: 12 },
      { t: 'Operación o endpoint', w: 31 },
      { t: 'Estado', w: 10, a: 'centro' },
    ],
    filas: RF_NUEVOS.map((f) => [...f, PRO]),
    origen: 'docs/PLAN_MEJORAS.md, §H y §C.',
  }),

  h2('Requerimientos no funcionales'),
  parrafo(
    `La ${refTabla('rnf')} resume por grupos los RNF-01 a RNF-13 del sistema base (detalle en la sección 5 del informe técnico) y añade los cuatro propuestos (RNF-14 a RNF-17).`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'rnf',
    titulo: 'Requerimientos no funcionales: existentes y propuestos.',
    fuente: 8,
    columnas: [
      { t: 'ID', w: 11, a: 'centro' },
      { t: 'Categoría', w: 17 },
      { t: 'Requisito', w: 61 },
      { t: 'Estado', w: 11, a: 'centro' },
    ],
    filas: RNF,
  }),

  h2('Reglas de negocio clave'),
  parrafo(`La ${refTabla('reglas')} contrasta las reglas que ya aplica el sistema con las que introduce la propuesta; una de ellas modifica una existente.`, { keepNext: true }),
  ...tabla({
    clave: 'reglas',
    titulo: 'Reglas de negocio existentes y propuestas.',
    fuente: 8,
    columnas: [
      { t: 'Regla', w: 54 },
      { t: 'Efecto o código', w: 28 },
      { t: 'Estado', w: 18, a: 'centro' },
    ],
    filas: [
      ['Solo se reserva con un servicio y un veterinario activos de la clínica.', '422 `SERVICIO_INACTIVO`, `VETERINARIO_INVALIDO`', EXI],
      ['La videollamada solo la inicia el veterinario asignado, en una cita virtual confirmada.', '403 `NO_ES_VETERINARIO_ASIGNADO`; 422', EXI],
      ['Dos citas del mismo veterinario no se cruzan (intervalo semiabierto).', '409 `HORARIO_NO_DISPONIBLE`', EXI],
      [`La cita empieza con más de ${r.antelacionMinMin} min de antelación y como máximo ${r.maxDiasAdelante} días adelante.`, '422 `FECHA_INVALIDA`', EXI],
      ['La cita PENDIENTE **no ocupa** el horario; solo lo ocupan CONFIRMADA y EN_CURSO (hoy también lo ocupa PENDIENTE).', 'Varias solicitudes para el mismo hueco', estado('Propuesto (modifica una existente)')],
      ['Aceptar revalida el horario con el candado del veterinario (409 si el hueco ya se ocupó); no se aceptan solicitudes vencidas.', '409 `HORARIO_NO_DISPONIBLE`; 422 `SOLICITUD_VENCIDA`', PRO],
      ['El cliente solo puede cancelar su cita PENDIENTE; el personal la rechaza (ya no la cancela).', '403 `ROL_NO_PERMITIDO` (mapa de transiciones)', PRO],
      ['Rechazar una solicitud exige un motivo de 5 a 500 caracteres.', '400 `VALIDATION_ERROR`', PRO],
      ['Al aceptar, las demás solicitudes solapadas no se rechazan solas: se marcan «En conflicto».', 'Campo `enConflicto`', PRO],
      ['No se admite una solicitud de la misma mascota con otra cita vigente solapada.', '409 `SOLICITUD_DUPLICADA`', PRO],
    ],
  }),
  nota('Vigente = PENDIENTE, CONFIRMADA o EN_CURSO; bloquea horario = CONFIRMADA o EN_CURSO (sección 5).'),
];
