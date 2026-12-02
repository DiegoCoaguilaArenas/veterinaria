'use strict';

// Sección 6 — API propuesta (de 42 a 53 operaciones).

const { h1, parrafo, tabla, estado, refTabla } = require('../util2');
const d = require('../datos-hito1');

const NUE = estado('Nuevo');
const MOD = estado('Modificado');
const e = (s) => `\`${s}\``;

const operacionesNuevas = 11; // filas «Nuevo» de la tabla (cada una es una operación)

module.exports = [
  h1('API propuesta'),

  parrafo(
    `La API actual tiene **${d.openapi.operaciones} operaciones** (${d.openapi.publicas} públicas). La propuesta añade **${operacionesNuevas} nuevas** y modifica otras existentes: pasa a **${d.openapi.operaciones + operacionesNuevas} operaciones**, ` +
      `las públicas de ${d.openapi.publicas} a ${d.openapi.publicas + 3} (buscar, etiquetas y logotipo) y los tags de la documentación de ${d.openapi.tags} a ${d.openapi.tags + 1} («Pacientes»). ` +
      `El modelo \`Archivo\` no añade operaciones. La ${refTabla('api')} lista las nuevas y las modificadas.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'api',
    titulo: 'Endpoints nuevos y modificados (prefijo `/api`).',
    fuente: 8,
    columnas: [
      { t: 'Estado', w: 11, a: 'centro' },
      { t: 'Método y ruta', w: 29 },
      { t: 'Roles', w: 16 },
      { t: 'Descripción', w: 44 },
    ],
    filas: [
      [NUE, e('GET /citas/solicitudes'), 'VET (suyas), ADMIN (clínica)', 'Bandeja: solicitudes PENDIENTE con `leida`, `enConflicto` y `vencida`, por fecha, máximo 200.'],
      [NUE, e('GET /citas/solicitudes/resumen'), 'VET, ADMIN', 'Contadores `{ pendientes, noLeidas }`; lo que sondea el frontend.'],
      [NUE, e('PATCH /citas/:id/leida'), 'VET asignado', 'Marca la solicitud como leída (idempotente).'],      [NUE, e('GET /pacientes'), 'ADMIN, VET', 'Clientes con citas en la clínica, correo enmascarado y mascotas (máximo 100).'],
      [NUE, e('GET /pacientes/buscar'), 'ADMIN, VET', 'Búsqueda por correo exacto: nombre y mascotas, sin teléfono; 404 si no existe.'],
      [NUE, e('GET /public/clinicas/buscar'), 'Público', 'Búsqueda por necesidad (`q`, `etiquetas`, ubicación opcional): clínicas con distancia, coincidencias y relevancia.'],
      [NUE, e('GET /public/etiquetas'), 'Público', 'Catálogo de etiquetas `{ clave, nombre, icono }`.'],
      [NUE, e('GET /public/clinicas/:clinicaId/logo'), 'Público (ACTIVAS)', 'Devuelve el logotipo (PNG, JPEG o WebP) con cabeceras defensivas.'],
      [NUE, `${e('POST /clinicas/mia/logo')}, ${e('DELETE /clinicas/mia/logo')}`, 'ADMIN', 'Sube el logotipo (multipart, campo `logo`, hasta 1 MiB) o lo elimina (idempotente). Son 2 operaciones.'],
      [NUE, e('PUT /clinicas/mia/especialidades'), 'ADMIN', 'Define las especialidades: `{ etiquetas }`, hasta 5, sin duplicados.'],
      [MOD, e('POST /citas'), 'CLIENTE, ADMIN, VET', '`veterinarioId` opcional (el VET usa el suyo). Cliente: PENDIENTE; personal: CONFIRMADA.'],
      [MOD, e('PATCH /citas/:id/estado'), 'CLIENTE, ADMIN, VET', 'Añade `motivoRechazo`; RECHAZADA exige motivo; aceptar revalida el horario.'],
      [MOD, `${e('GET /citas')}, ${e('GET /citas/:id')}`, 'Según el rol', 'Añaden `origen`, `leidaEn`, `respondidaEn` y `motivoRechazo`.'],
      [MOD, e('PUT /clinicas/mia/marca'), 'ADMIN', 'Añade `plantilla`; un `logoUrl` no nulo borra el logotipo subido.'],
      [MOD, `${e('POST /servicios')}, ${e('PUT /servicios/:id')}`, 'ADMIN', 'Añaden la `etiqueta` opcional.'],
      [MOD, 'Respuestas de clínica', 'Según la ruta', 'Añaden `plantilla`, `logoArchivoUrl` y `especialidades`.'],
    ],
    origen: 'docs/PLAN_MEJORAS.md, §C.',
  }),

  parrafo(
    `**De 42 a 53 operaciones:** ${d.openapi.operaciones} actuales + ${operacionesNuevas} nuevas (3 de solicitudes, 2 de pacientes, 2 públicas de búsqueda y etiquetas, 3 de logotipo y 1 de especialidades) = **${d.openapi.operaciones + operacionesNuevas}**; las modificadas no cambian la cuenta. ` +
      'Cada endpoint nuevo o modificado exige actualizar a la vez Zod, OpenAPI, el catálogo de errores y los tests (hay pruebas de paridad que fallan si no coinciden).'
  ),
  parrafo('**Códigos de error nuevos:** `SOLICITUD_VENCIDA` (422), `SOLICITUD_DUPLICADA` (409), `PACIENTE_NO_ENCONTRADO` (404), `ARCHIVO_REQUERIDO` (400), `ARCHIVO_DEMASIADO_GRANDE` (413), `TIPO_ARCHIVO_NO_PERMITIDO` (415) y `LOGO_NO_ENCONTRADO` (404).'),
];
