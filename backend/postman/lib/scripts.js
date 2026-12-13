'use strict';

/**
 * Helpers que construyen los scripts de Postman (pre-request y tests) como ARRAYS DE LÍNEAS, que es
 * el formato `exec` del esquema de colección v2.1.0. Todo lo que devuelven es texto JavaScript que
 * se ejecuta dentro del sandbox de Postman/Newman (pm.*), no en Node.
 *
 * Convenciones del código generado:
 *  - `json` es el cuerpo de la respuesta ya parseado ({} si no es JSON); lo declara cada script de tests.
 *  - Las variables se LEEN con pm.variables.get y se ESCRIBEN con pm.collectionVariables.set.
 *  - Un request sin sus datos previos se salta con pm.execution.skipRequest() (Newman >= 6.1).
 */

const q = (texto) => JSON.stringify(texto);
const sangrar = (lineas, n = 2) => lineas.map((l) => ' '.repeat(n) + l);
const aLineas = (x) => (Array.isArray(x) ? x : [x]).flat();

// Variables de estado de la ejecución (colección). Se borran al inicio de cada pasada (00.1).
// `mascotaFicticiaId` y `uuidInexistente` son constantes con valor fijo: NO se borran.
const VARIABLES_ESTADO = Object.freeze([
  'runId',
  'nombreServicio',
  'nombreServicioMinus',
  'emailClienteNuevo',
  'fechaCitaA',
  'fechaSolape',
  'fechaCitaB',
  'fechaCitaV',
  'fechaPasada',
  'fechaMuyLejana',
  'rangoDesde',
  'rangoHasta',
  'tokenSuperAdmin',
  'tokenAdminPatitas',
  'tokenVet1Patitas',
  'tokenVet2Patitas',
  'tokenAdminWasi',
  'tokenVet1Wasi',
  'tokenCliente',
  'tokenClienteNuevo',
  'tokenManipulado',
  'clinicaPatitasId',
  'clinicaWasiId',
  'vetPatitasId',
  'vet2PatitasId',
  'vetWasiId',
  'clienteId',
  'servicioId',
  'servicioBorrableId',
  'servicioWasiId',
  'citaAId',
  'citaBId',
  'citaCId',
  'citaVId',
  'mensajeCredenciales',
  // Mascotas (carpetas 01 y 08): `mascotaId` ya NO es una variable de entorno que rellene el usuario;
  // la guarda el último request de la carpeta 01 (GET /mascotas del cliente: Firulais).
  'mascotaId',
  'mascotaPostmanId',
  // Clínicas (carpetas 09, 10 y 11)
  'clinicaPatitasSlug',
  'clinicaPatitasNombre',
  'colorPrimarioOriginal',
  'colorSecundarioOriginal',
  'emailAdminNuevo',
  'slugClinicaNueva',
  'tokenAdminNuevo',
  'clinicaNuevaId',
  // Veterinarios y historia clínica (carpetas 12 y 13). `servicioConsultaId` es "Consulta general" de
  // Patitas Felices (activo): el servicio de la pasada ya quedó inactivo al final de 06b.
  'veterinarioNuevoId',
  'emailVetNuevo',
  'tokenVetNuevo',
  'citaVetNuevoId',
  'citaHistoriaId',
  'servicioConsultaId',
  'adminPatitasId',
  'fechaCitaH',
  'fechaCitaVetNuevo',
  // Solicitudes y pacientes (carpeta 15): todo con la veterinaria 2, que ninguna otra carpeta usa para citas
  'fechaSolicitudA',
  'fechaSolicitudB',
  'fechaCitaStaff',
  'solicitudAId',
  'solicitudBId',
  'mascotaSolicitanteId',
  'citaStaffId',
  // Búsqueda por necesidad y especialidades (carpeta 16): conjuntos originales (JSON) que se restauran al final
  'especialidadesOriginalesPatitas',
  'especialidadesOriginalesWasi',
  'servicioEtiquetadoId',
  // Logo y plantilla (carpeta 17): la plantilla original se restaura al final; las rutas del logo subido sirven para comparar versiones
  'plantillaOriginalPatitas',
  'logoArchivoUrlPatitas',
  'logoArchivoUrlWasi',
  // Tienda (carpeta 18): productos y pedidos de la pasada
  'productoTiendaId',
  'productoTienda2Id',
  'productoWasiTiendaId',
  'pedidoAId',
  'pedidoBId',
  'pedidoCId',
  'pedidoDId',
  // Adopción (carpeta 19): mascotas, fotos y solicitudes de la pasada
  'mascotaAdopcionAId',
  'mascotaAdopcionBId',
  'mascotaAdopcionCId',
  'fotoAdopcion1Id',
  'fotoAdopcion2Id',
  'solicitudAdopcionAId',
  // Inicio, reseñas y plataforma (carpeta 23)
  'bannerPostmanId',
  'resenaId',
  'superAdminId',
  'invitacionId',
  'invitacion2Id',
  'tokenInvitacion',
  'usuarioInvitadoId',
  'solicitudAdopcionBId',
  'solicitudAdopcionCId',
  'solicitudAdopcionDId',
  // Mejora C3 (carpeta 19): la Mascota que se crea al aprobar la adopción
  'mascotaAdoptadaId',
  // Recomendaciones por especie (carpeta 22): las dos que crean las veterinarias de la pasada
  'recomendacionAId',
  'recomendacionBId',
]);

/** Variables con valor fijo (configuración): no las exige la guardia `exigir` ni las borra 00.1. */
const VARIABLES_CONSTANTES = Object.freeze({
  mascotaFicticiaId: '00000000-0000-4000-8000-000000000000',
  uuidInexistente: '11111111-1111-4111-8111-111111111111',
});

// ---------------------------------------------------------------------------
// Bloques básicos
// ---------------------------------------------------------------------------

/** pm.test('titulo', function () { ...lineas }); */
function prueba(titulo, ...lineas) {
  return [`pm.test(${q(titulo)}, function () {`, ...sangrar(aLineas(lineas)), '});'];
}

/** Línea que deja el cuerpo parseado en `json` (objeto vacío si no es JSON). */
const LEER_JSON = 'const json = (function () { try { return pm.response.json(); } catch (e) { return {}; } })();';

// ---------------------------------------------------------------------------
// Asserts reutilizables (post-respuesta)
// ---------------------------------------------------------------------------

/** Éxito: el status esperado (el envelope lo valida el script de la colección). */
function esperaOk(status) {
  return prueba(`El estado HTTP es ${status}`, `pm.expect(pm.response.code).to.equal(${status});`);
}

/** 204: sin cuerpo. */
function esperaSinCuerpo() {
  return [
    ...esperaOk(204),
    ...prueba('La respuesta no tiene cuerpo', "pm.expect(pm.response.text()).to.equal('');"),
  ];
}

/** Error: status esperado y `error.code` exacto (la API decide por código, no por el texto). */
function esperaError(status, code) {
  return [
    ...prueba(`El estado HTTP es ${status}`, `pm.expect(pm.response.code).to.equal(${status});`),
    ...prueba(
      `El código de error es ${code}`,
      `pm.expect(json.error && json.error.code, 'error.code de la respuesta').to.equal(${q(code)});`
    ),
  ];
}

/** `error.details` (errores de validación) menciona cada uno de los campos. */
function detallesIncluyen(campos) {
  return prueba(
    `Los detalles de validación señalan: ${campos.join(', ')}`,
    'const detalles = (json.error && json.error.details) || [];',
    'pm.expect(detalles, "error.details debe ser una lista").to.be.an("array");',
    'const campos = detalles.map(function (d) { return d.campo; });',
    ...campos.map((c) => `pm.expect(campos, "falta el campo ${c} en error.details").to.include(${q(c)});`)
  );
}

/** Guarda un valor (string) de la respuesta en una variable de colección para los siguientes pasos. */
function guardar(variable, expresion) {
  return prueba(
    `Guarda ${variable} para los pasos siguientes`,
    `const valor = ${expresion};`,
    `pm.expect(valor, "no se pudo leer ${variable} de la respuesta").to.be.a("string").and.not.empty;`,
    `pm.collectionVariables.set(${q(variable)}, valor);`
  );
}

/** Expresión JS que lee una variable (resuelve entorno y colección). */
const V = (nombre) => `pm.variables.get(${q(nombre)})`;

/** El arreglo `lista` (expresión JS) contiene (o no) un elemento con `id` igual a la variable. */
function listaIncluyeId(titulo, lista, variable) {
  return prueba(
    titulo,
    `const ids = ${lista}.map(function (x) { return x.id; });`,
    `pm.expect(ids).to.include(${V(variable)});`
  );
}

function listaNoIncluyeId(titulo, lista, variable) {
  return prueba(
    titulo,
    `const ids = ${lista}.map(function (x) { return x.id; });`,
    `pm.expect(ids).to.not.include(${V(variable)});`
  );
}

// ---------------------------------------------------------------------------
// Guardias (pre-request)
// ---------------------------------------------------------------------------

/**
 * Guardia anti ejecución parcial. Si falta alguna variable (token, id, `mascotaId`...) el request se
 * SALTA con un aviso en la consola en vez de fallar en cascada.
 */
function exigir(nombre, variables) {
  const lineas = [];
  if (variables.length > 0) {
    lineas.push(
      `const faltan = ${JSON.stringify(variables)}.filter(function (v) { return !pm.variables.get(v); });`,
      'if (faltan.length > 0) {',
      `  console.warn(${q(`SALTADO ${nombre}: falta `)} + faltan.join(", ") + ". Selecciona el entorno 'Clinipet - Local' y ejecuta la colección completa desde 00.1");`,
      '  pm.execution.skipRequest();',
      '}'
    );
  }
  return lineas;
}

// ---------------------------------------------------------------------------
// Inicialización (pre-request de 00.1)
// ---------------------------------------------------------------------------

/**
 * Deja la colección lista para una pasada limpia: borra el estado anterior y calcula los nombres
 * únicos (runId) y las fechas de las citas.
 *
 * Fechas: cada minuto usa un bloque horario distinto de 2 h (k = minuto mod 960 -> hasta 80 días
 * adelante), de modo que dos pasadas seguidas no se pisan entre sí aunque queden citas; todo en
 * UTC y dentro de la ventana de reserva (> 15 min y <= 90 días).
 */
function inicializacion() {
  return [
    '// 1) Estado de pasadas anteriores',
    `${JSON.stringify(VARIABLES_ESTADO)}.forEach(function (n) { pm.collectionVariables.unset(n); });`,
    '// Versiones anteriores pedían mascotaId en el ENTORNO: si queda una copia vieja taparía a la variable de la colección.',
    "pm.environment.unset('mascotaId');",
    '',
    '// 2) Nombres únicos de esta pasada',
    'const ahora = Date.now();',
    'const runId = ahora.toString(36);',
    "const nombreServicio = 'Postman ' + runId;",
    "pm.collectionVariables.set('runId', runId);",
    "pm.collectionVariables.set('nombreServicio', nombreServicio);",
    "pm.collectionVariables.set('nombreServicioMinus', nombreServicio.toLowerCase());",
    "pm.collectionVariables.set('emailClienteNuevo', 'postman.' + runId + '@vetsaas.test');",
    '// Clínica y administrador que crea la carpeta 11 (el slug solo admite minúsculas, dígitos y guiones)',
    "pm.collectionVariables.set('slugClinicaNueva', 'postman-' + runId);",
    "pm.collectionVariables.set('emailAdminNuevo', 'admin.' + runId + '@postman.test');",
    '// Veterinario que crea la carpeta 12 (queda INACTIVO al terminar la pasada)',
    "pm.collectionVariables.set('emailVetNuevo', 'vet.' + runId + '@postman.test');",
    '',
    '// 3) Fechas (UTC): bloque de 2 h distinto cada minuto, entre 3 y 83 días adelante',
    'const MIN = 60 * 1000;',
    'const HORA = 60 * MIN;',
    'const DIA = 24 * HORA;',
    'const k = Math.floor(ahora / MIN) % 960;',
    'const hoy = new Date(ahora);',
    'const medianoche = Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate());',
    'const t0 = medianoche + 3 * DIA + k * 2 * HORA;',
    'const iso = function (ms) { return new Date(ms).toISOString(); };',
    "pm.collectionVariables.set('fechaCitaA', iso(t0));",
    "pm.collectionVariables.set('fechaSolape', iso(t0 + 15 * MIN));",
    "pm.collectionVariables.set('fechaCitaB', iso(t0 + 30 * MIN));",
    "pm.collectionVariables.set('fechaCitaV', iso(t0 + 60 * MIN));",
    '// Carpeta 13: cuarto tramo de 30 min del bloque (A, B y V ocupan los tres primeros con la veterinaria 1)',
    "pm.collectionVariables.set('fechaCitaH', iso(t0 + 90 * MIN));",
    '// Carpeta 12: el veterinario es nuevo en cada pasada, así que su cita no puede chocar con nada',
    "pm.collectionVariables.set('fechaCitaVetNuevo', iso(t0));",
    '// Carpeta 15: la veterinaria 2 recibe dos solicitudes solapadas (A y B) y programa una cita para un paciente',
    "pm.collectionVariables.set('fechaSolicitudA', iso(t0));",
    "pm.collectionVariables.set('fechaSolicitudB', iso(t0 + 15 * MIN));",
    "pm.collectionVariables.set('fechaCitaStaff', iso(t0 + 60 * MIN));",
    "pm.collectionVariables.set('fechaPasada', iso(ahora - HORA));",
    "pm.collectionVariables.set('fechaMuyLejana', iso(ahora + 120 * DIA));",
    "pm.collectionVariables.set('rangoDesde', iso(t0 - HORA));",
    "pm.collectionVariables.set('rangoHasta', iso(t0 + 3 * HORA));",
  ];
}

// ---------------------------------------------------------------------------
// Script de tests a nivel de colección (corre tras CADA request no saltado)
// ---------------------------------------------------------------------------

function pruebasColeccion() {
  return [
    ...prueba('Responde en menos de 3000 ms', 'pm.expect(pm.response.responseTime).to.be.below(3000);'),
    ...prueba('El servidor no responde con error 5xx', 'pm.expect(pm.response.code).to.be.below(500);'),
    '',
    '// 204 no lleva cuerpo; /docs.json devuelve el spec OpenAPI crudo y el logo es una imagen (sin envelope { success, data }).',
    "const esImagen = (pm.response.headers.get('Content-Type') || '').indexOf('image/') === 0;",
    "const sinEnvelope = pm.response.code === 204 || pm.request.url.getPath().endsWith('/docs.json') || esImagen;",
    'if (!sinEnvelope) {',
    ...sangrar(
      prueba(
        'Formato estándar: JSON con success, message y data (o error.code)',
        "pm.expect(pm.response.headers.get('Content-Type') || '', 'Content-Type').to.include('application/json');",
        'const cuerpo = pm.response.json();',
        'if (pm.response.code < 400) {',
        '  pm.expect(cuerpo.success, "success").to.equal(true);',
        '  pm.expect(cuerpo.message, "message").to.be.a("string");',
        '  pm.expect(cuerpo, "data").to.have.property("data");',
        '} else {',
        '  pm.expect(cuerpo.success, "success").to.equal(false);',
        '  pm.expect(cuerpo.message, "message").to.be.a("string");',
        '  pm.expect(cuerpo.error && cuerpo.error.code, "error.code").to.be.a("string");',
        '}'
      )
    ),
    '}',
  ];
}

module.exports = {
  q,
  prueba,
  LEER_JSON,
  V,
  VARIABLES_ESTADO,
  VARIABLES_CONSTANTES,
  esperaOk,
  esperaSinCuerpo,
  esperaError,
  detallesIncluyen,
  guardar,
  listaIncluyeId,
  listaNoIncluyeId,
  exigir,
  inicializacion,
  pruebasColeccion,
};
