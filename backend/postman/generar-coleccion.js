'use strict';

/**
 * Generador de la colección Postman (esquema v2.1.0) y del entorno "Clinipet - Local".
 *
 *   npm run postman:build     escribe los dos JSON de esta carpeta (salida DETERMINISTA: sin fechas ni
 *                             ids aleatorios, así que dos ejecuciones dan archivos idénticos)
 *
 * Los JSON generados se versionan; tests/unit/postman.coleccion.test.js falla si no coinciden con lo
 * que produce este archivo ("ejecuta npm run postman:build").
 *
 * Modelo: cada request declara su rol (token propio, nunca uno "heredado"), el status esperado y,
 * en errores, el `error.code` exacto. Un pre-request `exigir` salta el request si faltan sus datos
 * previos (token, ids...), de modo que una ejecución parcial no produce falsos rojos.
 */

const fs = require('fs');
const path = require('path');
const S = require('./lib/scripts');
const { FIXTURES, rutaFixture, asegurarFixtures } = require('./lib/fixtures');
const horarios = require('./lib/horarios');
const recomendaciones = require('./lib/recomendaciones');
const contenido = require('./lib/contenido');

const ESQUEMA = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
const ID_COLECCION = '6f1d3c52-8a4e-4b7a-9d1c-5e2b7a0c4d11';
const ID_ENTORNO = '2b9e6a14-3c7d-4f58-a1e0-7d4c8b9f5a22';
const ID_MASCOTA_FICTICIA = S.VARIABLES_CONSTANTES.mascotaFicticiaId;

// ---------------------------------------------------------------------------
// Roles: variable del token y etiqueta que aparece en el nombre del request
// ---------------------------------------------------------------------------

const ROLES = Object.freeze({
  superAdmin: { token: 'tokenSuperAdmin', email: 'emailSuperAdmin' },
  adminPatitas: { token: 'tokenAdminPatitas', email: 'emailAdminPatitas' },
  vet1Patitas: { token: 'tokenVet1Patitas', email: 'emailVet1Patitas' },
  vet2Patitas: { token: 'tokenVet2Patitas', email: 'emailVet2Patitas' },
  adminWasi: { token: 'tokenAdminWasi', email: 'emailAdminWasi' },
  vet1Wasi: { token: 'tokenVet1Wasi', email: 'emailVet1Wasi' },
  cliente: { token: 'tokenCliente', email: 'emailCliente' },
  clienteNuevo: { token: 'tokenClienteNuevo', email: null },
  // Administrador de la clínica que crea la carpeta 11 (su correo se calcula en 00.1: emailAdminNuevo).
  adminNuevo: { token: 'tokenAdminNuevo', email: null },
  // Veterinario que da de alta la carpeta 12 (su correo se calcula en 00.1: emailVetNuevo).
  vetNuevo: { token: 'tokenVetNuevo', email: 'emailVetNuevo' },
});

// Correos que calcula 00.1 en cada pasada: son ESTADO (la guardia `exigir` sí los exige).
const EMAILS_DE_PASADA = ['emailClienteNuevo', 'emailAdminNuevo', 'emailVetNuevo'];

// Variables de CONFIGURACIÓN (entorno o constantes): la guardia `exigir` no las exige.
// `mascotaId` ya no es configuración: es estado (la guarda el último request de la carpeta 01).
const ES_CONFIGURACION = (nombre) =>
  nombre === 'baseUrl' ||
  nombre === 'passwordSeed' ||
  (nombre.startsWith('email') && !EMAILS_DE_PASADA.includes(nombre)) ||
  Object.prototype.hasOwnProperty.call(S.VARIABLES_CONSTANTES, nombre);

// ---------------------------------------------------------------------------
// Constructores
// ---------------------------------------------------------------------------

/**
 * Especificación de un request (aún sin número). Campos:
 *   desc, metodo, ruta (con {{vars}} y query opcional), rol (clave de ROLES | null = sin auth),
 *   tokenLiteral (bearer fijo, p. ej. 'abc.def.ghi'), headers, body | bodyRaw,
 *   status, code (si es un error), tests (líneas extra), requiere (variables extra de las pruebas),
 *   produce (variables que el propio pre-request calcula), pre (líneas de pre-request),
 *   nota (descripción del request).
 */
const req = (spec) => spec;

/** Extrae los nombres {{variable}} de un texto. */
function variablesEn(texto) {
  const encontradas = new Set();
  for (const m of texto.matchAll(/\{\{([A-Za-z0-9_]+)\}\}/g)) encontradas.add(m[1]);
  return [...encontradas];
}

function construirUrl(ruta) {
  const [camino, ...resto] = ruta.split('?');
  const consulta = resto.join('?');
  const url = {
    raw: `{{baseUrl}}${ruta}`,
    host: ['{{baseUrl}}'],
    path: camino.split('/').filter(Boolean),
  };
  if (consulta) {
    url.query = consulta.split('&').map((par) => {
      const i = par.indexOf('=');
      return { key: par.slice(0, i), value: par.slice(i + 1) };
    });
  }
  return url;
}

function construirAuth(spec) {
  if (spec.tokenLiteral) {
    return { type: 'bearer', bearer: [{ key: 'token', value: spec.tokenLiteral, type: 'string' }] };
  }
  if (!spec.rol) return { type: 'noauth' };
  const { token } = ROLES[spec.rol];
  return { type: 'bearer', bearer: [{ key: 'token', value: `{{${token}}}`, type: 'string' }] };
}

const script = (listen, exec) => ({ listen, script: { type: 'text/javascript', exec } });

function construirRequest(spec, numero) {
  if (spec.rol && !ROLES[spec.rol]) throw new Error(`Rol desconocido: ${spec.rol}`);
  const etiqueta = spec.tokenLiteral ? 'token falso' : spec.rol || 'público';
  const nombre = `${numero} ${spec.desc} (${etiqueta}) → ${spec.status}`;

  const auth = construirAuth(spec);
  const headers = [...(spec.headers || [])];
  let body;
  if (spec.formdata) {
    // multipart: Postman/Newman fijan solos el Content-Type con su boundary (no se declara aquí).
    body = { mode: 'formdata', formdata: spec.formdata.map((f) => ({ key: f.key, type: 'file', src: rutaFixture(f.archivo) })) };
  } else if (spec.body !== undefined || spec.bodyRaw !== undefined) {
    headers.unshift({ key: 'Content-Type', value: 'application/json' });
    body = {
      mode: 'raw',
      raw: spec.bodyRaw !== undefined ? spec.bodyRaw : JSON.stringify(spec.body, null, 2),
      options: { raw: { language: 'json' } },
    };
  }

  const request = {
    auth,
    method: spec.metodo,
    header: headers.map((h) => ({ key: h.key, value: h.value, type: 'text' })),
    url: construirUrl(spec.ruta),
  };
  if (body) request.body = body;
  if (spec.nota) request.description = spec.nota;

  // Variables que el request necesita para tener sentido (todas las {{x}} de estado + las de los tests).
  const textoRequest = JSON.stringify({ ruta: spec.ruta, body: spec.body, bodyRaw: spec.bodyRaw, headers: spec.headers, auth });
  const produce = new Set(spec.produce || []);
  const necesarias = new Set(['baseUrl']);
  for (const v of [...variablesEn(textoRequest), ...(spec.requiere || [])]) {
    if (!ES_CONFIGURACION(v) && !produce.has(v)) necesarias.add(v);
  }
  const preRequest = [...S.exigir(nombre, [...necesarias]), ...(spec.pre || [])];

  let esperado;
  if (spec.code) esperado = S.esperaError(spec.status, spec.code);
  else if (spec.status === 204) esperado = S.esperaSinCuerpo();
  else esperado = S.esperaOk(spec.status);

  const tests = [S.LEER_JSON, ...esperado, ...(spec.tests || [])];

  return {
    name: nombre,
    event: [script('prerequest', preRequest), script('test', tests)],
    request,
  };
}

function construirCarpeta(prefijo, nombre, descripcion, specs, contadores) {
  const items = specs.map((spec, i) => {
    contadores.total += 1;
    return construirRequest(spec, `${prefijo}.${i + 1}`);
  });
  return { name: `${prefijo} ${nombre}`, description: descripcion, item: items };
}

// ---------------------------------------------------------------------------
// Atajos para los cuerpos y los asserts que se repiten
// ---------------------------------------------------------------------------

const { V } = S;

const login = (emailVar) => ({ email: `{{${emailVar}}}`, password: '{{passwordSeed}}' });

/** Cuerpo de POST /citas. Los parámetros sobrescriben los valores por defecto. */
const cuerpoCita = (sobre = {}) => ({
  clinicaId: '{{clinicaPatitasId}}',
  veterinarioId: '{{vetPatitasId}}',
  mascotaId: '{{mascotaFicticiaId}}',
  servicioId: '{{servicioId}}',
  fechaHora: '{{fechaCitaA}}',
  ...sobre,
});

const cuerpoServicio = (sobre = {}) => ({ nombre: '{{nombreServicio}}', nombreIcono: 'Stethoscope', ...sobre });

const REGEX_JWT = '/^[\\w-]+\\.[\\w-]+\\.[\\w-]+$/';

/** Asserts de un login correcto + guardado del token (y opcionalmente de un id). */
function testsLogin({ rol, emailVar, tokenVar, guardarId, clinica }) {
  const lineas = [
    ...S.prueba(
      `Devuelve un JWT y el perfil ${rol} sin contraseña`,
      `pm.expect(json.data.token, "token").to.match(${REGEX_JWT});`,
      `pm.expect(json.data.usuario.rol).to.equal(${S.q(rol)});`,
      `pm.expect(json.data.usuario.email).to.equal(${V(emailVar)});`,
      'pm.expect(json.data.usuario).to.not.have.property("password");'
    ),
  ];
  if (clinica === 'ninguna') {
    lineas.push(
      ...S.prueba('El usuario no pertenece a ninguna clínica (global)', 'pm.expect(json.data.usuario.clinicaId).to.equal(null);')
    );
  } else if (clinica) {
    lineas.push(
      ...S.prueba(
        `El usuario pertenece a la clínica ${clinica.nombre}`,
        `pm.expect(json.data.usuario.clinicaId).to.equal(${V(clinica.variable)});`
      )
    );
  }
  lineas.push(...S.guardar(tokenVar, 'json.data.token'));
  for (const g of [].concat(guardarId || [])) lineas.push(...S.guardar(g.variable, g.expresion));
  return lineas;
}

const loginRol = (desc, rol, rolApi, { guardarId, clinica, requiere } = {}) =>
  req({
    desc,
    metodo: 'POST',
    ruta: '/auth/login',
    rol: null,
    body: login(ROLES[rol].email),
    status: 200,
    requiere,
    tests: testsLogin({ rol: rolApi, emailVar: ROLES[rol].email, tokenVar: ROLES[rol].token, guardarId, clinica }),
  });

/** GET/DELETE/... de un recurso con un 404 de servicio inexistente (aislamiento entre clínicas). */
const SERVICIO_404 = { status: 404, code: 'SERVICIO_NO_ENCONTRADO' };

// ---------------------------------------------------------------------------
// Carpetas
// ---------------------------------------------------------------------------

function carpetaSistema() {
  return [
    req({
      desc: 'Comprobación de vida del servidor',
      metodo: 'GET',
      ruta: '/health',
      rol: null,
      status: 200,
      nota:
        'Primer request de la colección: su pre-request borra el estado anterior y calcula los nombres únicos y las fechas de la pasada (runId, bloque horario).',
      pre: S.inicializacion(),
      tests: S.prueba('El servicio informa status "ok"', 'pm.expect(json.data.status).to.equal("ok");'),
    }),
    req({
      desc: 'Documento OpenAPI (docs.json)',
      metodo: 'GET',
      ruta: '/docs.json',
      rol: null,
      status: 200,
      nota: 'Requiere DOCS_ENABLED=true (por defecto activo fuera de producción).',
      tests: S.prueba(
        'Es un OpenAPI 3.0.3 con 92 rutas y las 123 operaciones documentadas',
        'pm.expect(json.openapi).to.equal("3.0.3");',
        'pm.expect(Object.keys(json.paths)).to.have.lengthOf(92);',
        'const metodos = ["get", "post", "put", "patch", "delete"];',
        'const operaciones = Object.keys(json.paths).reduce(function (n, ruta) {',
        '  return n + metodos.filter(function (m) { return json.paths[ruta][m]; }).length;',
        '}, 0);',
        'pm.expect(operaciones).to.equal(123);'
      ),
    }),
  ];
}

function carpetaAuth() {
  return [
    req({
      desc: 'Registrar un cliente nuevo',
      metodo: 'POST',
      ruta: '/auth/register',
      rol: null,
      body: { nombre: 'Cliente Postman', email: '{{emailClienteNuevo}}', password: '{{passwordSeed}}' },
      status: 201,
      tests: [
        ...S.prueba(
          'Se crea un CLIENTE global y no se expone la contraseña',
          'const u = json.data.usuario;',
          'pm.expect(u.rol).to.equal("CLIENTE");',
          'pm.expect(u.clinicaId).to.equal(null);',
          'pm.expect(u).to.not.have.property("password");',
          `pm.expect(u.email).to.equal(${V('emailClienteNuevo')});`
        ),
        ...S.guardar('tokenClienteNuevo', 'json.data.token'),
      ],
    }),
    req({
      desc: 'Registrar el mismo correo otra vez',
      metodo: 'POST',
      ruta: '/auth/register',
      rol: null,
      body: { nombre: 'Cliente Postman', email: '{{emailClienteNuevo}}', password: '{{passwordSeed}}' },
      status: 409,
      code: 'EMAIL_DUPLICADO',
    }),
    req({
      desc: 'Registro con datos inválidos',
      metodo: 'POST',
      ruta: '/auth/register',
      rol: null,
      body: { nombre: 'A', email: 'no-es-email', password: '123' },
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['nombre', 'email', 'password']),
    }),
    req({
      desc: 'Registro intentando elegir el rol SUPER_ADMIN',
      metodo: 'POST',
      ruta: '/auth/register',
      rol: null,
      body: { nombre: 'Cliente Postman', email: '{{emailClienteNuevo}}', password: '{{passwordSeed}}', rol: 'SUPER_ADMIN' },
      status: 400,
      code: 'VALIDATION_ERROR',
      nota: 'El esquema es estricto: un campo "rol" en el registro público se rechaza.',
      tests: S.detallesIncluyen(['rol']),
    }),
    req({
      desc: 'Login con contraseña incorrecta',
      metodo: 'POST',
      ruta: '/auth/login',
      rol: null,
      body: { email: '{{emailAdminPatitas}}', password: 'Incorrecta999' },
      status: 401,
      code: 'CREDENCIALES_INVALIDAS',
      tests: S.guardar('mensajeCredenciales', 'json.message'),
    }),
    req({
      desc: 'Login con un correo que no existe',
      metodo: 'POST',
      ruta: '/auth/login',
      rol: null,
      body: { email: 'nadie.existe@vetsaas.test', password: '{{passwordSeed}}' },
      status: 401,
      code: 'CREDENCIALES_INVALIDAS',
      tests: S.prueba(
        'El mensaje es idéntico al de la contraseña incorrecta (no revela qué correos existen)',
        `pm.expect(json.message).to.equal(${V('mensajeCredenciales')});`
      ),
    }),
    loginRol('Login del superadministrador', 'superAdmin', 'SUPER_ADMIN', { clinica: 'ninguna' }),
    loginRol('Login del administrador de Patitas Felices', 'adminPatitas', 'ADMIN_CLINICA', {
      guardarId: [
        { variable: 'clinicaPatitasId', expresion: 'json.data.usuario.clinicaId' },
        // Lo usa la carpeta 12 (un administrador de la clínica no es un veterinario: 404).
        { variable: 'adminPatitasId', expresion: 'json.data.usuario.id' },
      ],
    }),
    loginRol('Login de la veterinaria 1 de Patitas Felices', 'vet1Patitas', 'VETERINARIO', {
      guardarId: { variable: 'vetPatitasId', expresion: 'json.data.usuario.id' },
      clinica: { nombre: 'Patitas Felices', variable: 'clinicaPatitasId' },
      requiere: ['clinicaPatitasId'],
    }),
    loginRol('Login del veterinario 2 de Patitas Felices', 'vet2Patitas', 'VETERINARIO', {
      guardarId: { variable: 'vet2PatitasId', expresion: 'json.data.usuario.id' },
      clinica: { nombre: 'Patitas Felices', variable: 'clinicaPatitasId' },
      requiere: ['clinicaPatitasId'],
    }),
    loginRol('Login del administrador de Wasi Mascotas', 'adminWasi', 'ADMIN_CLINICA', {
      guardarId: { variable: 'clinicaWasiId', expresion: 'json.data.usuario.clinicaId' },
    }),
    loginRol('Login del veterinario 1 de Wasi Mascotas', 'vet1Wasi', 'VETERINARIO', {
      guardarId: { variable: 'vetWasiId', expresion: 'json.data.usuario.id' },
      clinica: { nombre: 'Wasi Mascotas', variable: 'clinicaWasiId' },
      requiere: ['clinicaWasiId'],
    }),
    loginRol('Login del cliente del seed', 'cliente', 'CLIENTE', {
      guardarId: { variable: 'clienteId', expresion: 'json.data.usuario.id' },
      clinica: 'ninguna',
    }),
    req({
      desc: 'Perfil propio (/auth/me)',
      metodo: 'GET',
      ruta: '/auth/me',
      rol: 'vet1Patitas',
      status: 200,
      requiere: ['vetPatitasId'],
      tests: [
        ...S.prueba(
          'Devuelve el perfil del token con su clínica',
          `pm.expect(json.data.id).to.equal(${V('vetPatitasId')});`,
          'pm.expect(json.data.rol).to.equal("VETERINARIO");',
          'pm.expect(json.data.clinica.slug).to.equal("patitas-felices");',
          'pm.expect(json.data).to.not.have.property("password");'
        ),
        // El slug lo usan las carpetas 09 y 10 (GET /public/clinicas/{slug}).
        ...S.guardar('clinicaPatitasSlug', 'json.data.clinica.slug'),
      ],
    }),
    req({
      desc: 'Perfil propio sin token',
      metodo: 'GET',
      ruta: '/auth/me',
      rol: null,
      status: 401,
      code: 'TOKEN_INVALIDO',
    }),
    // Último request de la carpeta 01 (no renumera los anteriores): ya no hay que copiar el id de Firulais
    // a mano desde Prisma Studio; la colección lo pide a la API.
    req({
      desc: 'Listar las mascotas del cliente (guarda el id de Firulais)',
      metodo: 'GET',
      ruta: '/mascotas',
      rol: 'cliente',
      status: 200,
      requiere: ['clienteId'],
      nota:
        'Guarda mascotaId: la mascota "Firulais" del seed (o la primera del cliente si no existe). Las carpetas 06b y 08 lo usan; ya no se rellena a mano en el entorno.',
      tests: [
        ...S.prueba(
          'Devuelve solo mascotas del cliente, con los 8 campos de la API',
          'pm.expect(json.data).to.be.an("array").that.is.not.empty;',
          `pm.expect(json.data.every(function (m) { return m.usuarioId === ${V('clienteId')}; })).to.equal(true);`,
          'json.data.forEach(function (m) {',
          '  pm.expect(Object.keys(m).sort()).to.eql(["createdAt", "especie", "fechaNacimiento", "id", "nombre", "raza", "updatedAt", "usuarioId"]);',
          '});'
        ),
        ...S.guardar(
          'mascotaId',
          '(json.data.find(function (m) { return m.nombre === "Firulais"; }) || json.data[0] || {}).id'
        ),
      ],
    }),
  ];
}

function carpetaServicios() {
  return [
    req({
      desc: 'Lista blanca de iconos',
      metodo: 'GET',
      ruta: '/servicios/iconos',
      rol: 'cliente',
      status: 200,
      tests: S.prueba('Incluye el icono Stethoscope', 'pm.expect(json.data).to.be.an("array").that.includes("Stethoscope");'),
    }),
    req({
      desc: 'Listar los servicios de Patitas Felices',
      metodo: 'GET',
      ruta: '/servicios',
      rol: 'adminPatitas',
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: S.prueba(
        'Todos son de la clínica del administrador y está "Consulta general"',
        'pm.expect(json.data).to.be.an("array").that.is.not.empty;',
        `pm.expect(json.data.every(function (s) { return s.clinicaId === ${V('clinicaPatitasId')}; })).to.equal(true);`,
        'pm.expect(json.data.some(function (s) { return s.nombre === "Consulta general"; })).to.equal(true);'
      ),
    }),
    req({
      desc: 'Crear un servicio',
      metodo: 'POST',
      ruta: '/servicios',
      rol: 'adminPatitas',
      body: cuerpoServicio({ descripcion: 'Creado por Postman', duracionMin: 45, precio: 75.5 }),
      status: 201,
      requiere: ['clinicaPatitasId'],
      tests: [
        ...S.prueba(
          'El servicio queda activo, con precio numérico y en la clínica del token',
          'const s = json.data;',
          `pm.expect(s.nombre).to.equal(${V('nombreServicio')});`,
          'pm.expect(s.precio).to.be.a("number").and.equal(75.5);',
          'pm.expect(s.duracionMin).to.equal(45);',
          'pm.expect(s.activo).to.equal(true);',
          `pm.expect(s.clinicaId).to.equal(${V('clinicaPatitasId')});`
        ),
        ...S.guardar('servicioId', 'json.data.id'),
      ],
    }),
    req({
      desc: 'Crear un servicio con nombre repetido (sin distinguir mayúsculas)',
      metodo: 'POST',
      ruta: '/servicios',
      rol: 'adminPatitas',
      body: cuerpoServicio({ nombre: '{{nombreServicioMinus}}' }),
      status: 409,
      code: 'SERVICIO_DUPLICADO',
    }),
    req({
      desc: 'Crear un servicio indicando clinicaId en el cuerpo',
      metodo: 'POST',
      ruta: '/servicios',
      rol: 'adminPatitas',
      body: cuerpoServicio({ nombre: '{{nombreServicio}} intruso', clinicaId: '{{clinicaWasiId}}' }),
      status: 400,
      code: 'VALIDATION_ERROR',
      nota: 'El tenant sale del token, nunca del cuerpo: un campo "clinicaId" se rechaza.',
      tests: S.detallesIncluyen(['clinicaId']),
    }),
    req({
      desc: 'Crear un servicio con datos inválidos',
      metodo: 'POST',
      ruta: '/servicios',
      rol: 'adminPatitas',
      body: { nombre: 'A', nombreIcono: 'Unicornio', duracionMin: 7, precio: -1 },
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['nombre', 'nombreIcono', 'duracionMin', 'precio']),
    }),
    req({
      desc: 'Crear un servicio con cuerpo vacío',
      metodo: 'POST',
      ruta: '/servicios',
      rol: 'adminPatitas',
      body: {},
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['nombre', 'nombreIcono']),
    }),
    req({
      desc: 'Crear un servicio con más de 2 decimales de precio',
      metodo: 'POST',
      ruta: '/servicios',
      rol: 'adminPatitas',
      body: cuerpoServicio({ nombre: '{{nombreServicio}} decimales', precio: 10.555 }),
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['precio']),
    }),
    req({
      desc: 'Obtener el servicio creado',
      metodo: 'GET',
      ruta: '/servicios/{{servicioId}}',
      rol: 'adminPatitas',
      status: 200,
      tests: S.prueba('Es el servicio pedido', `pm.expect(json.data.id).to.equal(${V('servicioId')});`),
    }),
    req({
      desc: 'Listar solo los servicios activos',
      metodo: 'GET',
      ruta: '/servicios?activo=true',
      rol: 'adminPatitas',
      status: 200,
      requiere: ['servicioId'],
      tests: [
        ...S.listaIncluyeId('El listado incluye el servicio creado', 'json.data', 'servicioId'),
        ...S.prueba('Todos están activos', 'pm.expect(json.data.every(function (s) { return s.activo === true; })).to.equal(true);'),
      ],
    }),
    req({
      desc: 'Filtro activo con un valor inválido',
      metodo: 'GET',
      ruta: '/servicios?activo=quizas',
      rol: 'adminPatitas',
      status: 400,
      code: 'VALIDATION_ERROR',
    }),
    req({
      desc: 'Obtener un servicio con id que no es UUID',
      metodo: 'GET',
      ruta: '/servicios/no-es-uuid',
      rol: 'adminPatitas',
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['id']),
    }),
    req({
      desc: 'Reemplazar el servicio (PUT)',
      metodo: 'PUT',
      ruta: '/servicios/{{servicioId}}',
      rol: 'adminPatitas',
      body: cuerpoServicio({ nombre: '{{nombreServicio}} (editado)', nombreIcono: 'HeartPulse' }),
      status: 200,
      nota: 'PUT reemplaza: los opcionales omitidos (descripcion, precio) quedan en null y duracionMin vuelve a 30.',
      tests: [
        ...S.prueba(
          'Los datos se reemplazan y lo omitido vuelve a su valor por defecto',
          'const s = json.data;',
          `pm.expect(s.nombre).to.equal(${V('nombreServicio')} + " (editado)");`,
          'pm.expect(s.nombreIcono).to.equal("HeartPulse");',
          'pm.expect(s.descripcion).to.equal(null);',
          'pm.expect(s.precio).to.equal(null);',
          'pm.expect(s.duracionMin).to.equal(30);'
        ),
        ...S.guardar('nombreServicio', 'json.data.nombre'),
      ],
    }),
    req({
      desc: 'Reemplazar con el nombre de otro servicio',
      metodo: 'PUT',
      ruta: '/servicios/{{servicioId}}',
      rol: 'adminPatitas',
      body: cuerpoServicio({ nombre: 'Consulta general' }),
      status: 409,
      code: 'SERVICIO_DUPLICADO',
    }),
    req({
      desc: 'Desactivar el servicio',
      metodo: 'PATCH',
      ruta: '/servicios/{{servicioId}}/estado',
      rol: 'adminPatitas',
      body: { activo: false },
      status: 200,
      tests: S.prueba(
        'Queda inactivo y el mensaje lo confirma',
        'pm.expect(json.data.activo).to.equal(false);',
        'pm.expect(json.message).to.equal("Servicio desactivado");'
      ),
    }),
    req({
      desc: 'Catálogo público sin el servicio inactivo',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasId}}/servicios',
      rol: null,
      status: 200,
      requiere: ['servicioId'],
      tests: S.listaNoIncluyeId('El catálogo público no muestra el servicio inactivo', 'json.data', 'servicioId'),
    }),
    req({
      desc: 'Reservar con el servicio inactivo',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: cuerpoCita(),
      status: 422,
      code: 'SERVICIO_INACTIVO',
      nota: 'Falla antes de llegar a la mascota, por eso basta un UUID ficticio.',
    }),
    req({
      desc: 'Reactivar el servicio',
      metodo: 'PATCH',
      ruta: '/servicios/{{servicioId}}/estado',
      rol: 'adminPatitas',
      body: { activo: true },
      status: 200,
      tests: S.prueba(
        'Queda activo y el mensaje lo confirma',
        'pm.expect(json.data.activo).to.equal(true);',
        'pm.expect(json.message).to.equal("Servicio activado");'
      ),
    }),
    req({
      desc: 'Catálogo público con el servicio reactivado',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasId}}/servicios',
      rol: null,
      status: 200,
      requiere: ['servicioId'],
      tests: S.listaIncluyeId('El catálogo público vuelve a mostrar el servicio', 'json.data', 'servicioId'),
    }),
    req({
      desc: 'Crear un servicio para borrarlo',
      metodo: 'POST',
      ruta: '/servicios',
      rol: 'adminPatitas',
      body: cuerpoServicio({ nombre: '{{nombreServicio}} borrable' }),
      status: 201,
      tests: S.guardar('servicioBorrableId', 'json.data.id'),
    }),
    req({
      desc: 'Eliminar el servicio sin citas',
      metodo: 'DELETE',
      ruta: '/servicios/{{servicioBorrableId}}',
      rol: 'adminPatitas',
      status: 204,
    }),
    req({
      desc: 'Obtener el servicio eliminado',
      metodo: 'GET',
      ruta: '/servicios/{{servicioBorrableId}}',
      rol: 'adminPatitas',
      ...SERVICIO_404,
    }),
  ];
}

function carpetaAislamiento() {
  return [
    req({
      desc: 'Leer un servicio de otra clínica',
      metodo: 'GET',
      ruta: '/servicios/{{servicioId}}',
      rol: 'adminWasi',
      ...SERVICIO_404,
      nota: 'Un recurso de otra clínica responde 404 (no se revela que existe).',
    }),
    req({
      desc: 'Modificar un servicio de otra clínica',
      metodo: 'PUT',
      ruta: '/servicios/{{servicioId}}',
      rol: 'adminWasi',
      body: cuerpoServicio({ nombre: '{{nombreServicio}} hackeado' }),
      ...SERVICIO_404,
    }),
    req({
      desc: 'Cambiar el estado de un servicio de otra clínica',
      metodo: 'PATCH',
      ruta: '/servicios/{{servicioId}}/estado',
      rol: 'adminWasi',
      body: { activo: false },
      ...SERVICIO_404,
    }),
    req({
      desc: 'Eliminar un servicio de otra clínica',
      metodo: 'DELETE',
      ruta: '/servicios/{{servicioId}}',
      rol: 'adminWasi',
      ...SERVICIO_404,
    }),
    req({
      desc: 'El dueño del servicio lo sigue viendo intacto',
      metodo: 'GET',
      ruta: '/servicios/{{servicioId}}',
      rol: 'adminPatitas',
      status: 200,
      tests: S.prueba(
        'Nombre y estado no cambiaron tras los intentos de la otra clínica',
        `pm.expect(json.data.nombre).to.equal(${V('nombreServicio')});`,
        'pm.expect(json.data.activo).to.equal(true);'
      ),
    }),
    req({
      desc: 'Listar los servicios de Wasi Mascotas',
      metodo: 'GET',
      ruta: '/servicios',
      rol: 'adminWasi',
      status: 200,
      requiere: ['clinicaWasiId', 'servicioId'],
      tests: [
        ...S.listaNoIncluyeId('No aparece el servicio de Patitas Felices', 'json.data', 'servicioId'),
        ...S.prueba(
          'Todos son de la clínica de Wasi',
          'pm.expect(json.data).to.be.an("array").that.is.not.empty;',
          `pm.expect(json.data.every(function (s) { return s.clinicaId === ${V('clinicaWasiId')}; })).to.equal(true);`
        ),
        ...S.guardar('servicioWasiId', 'json.data[0].id'),
      ],
    }),
  ];
}

function carpetaAutorizacion() {
  const TOKEN_INVALIDO = { status: 401, code: 'TOKEN_INVALIDO' };
  const ROL_NO_PERMITIDO = { status: 403, code: 'ROL_NO_PERMITIDO' };
  const nuevoServicio = cuerpoServicio({ nombre: '{{nombreServicio}} no autorizado' });
  return [
    req({ desc: 'Listar servicios sin token', metodo: 'GET', ruta: '/servicios', rol: null, ...TOKEN_INVALIDO }),
    req({
      desc: 'Listar servicios con un token mal formado',
      metodo: 'GET',
      ruta: '/servicios',
      tokenLiteral: 'abc.def.ghi',
      ...TOKEN_INVALIDO,
    }),
    req({
      desc: 'Listar servicios con un token con la firma alterada',
      metodo: 'GET',
      ruta: '/servicios',
      tokenLiteral: '{{tokenManipulado}}',
      produce: ['tokenManipulado'],
      requiere: ['tokenAdminPatitas'],
      pre: [
        "if (pm.variables.get('tokenAdminPatitas')) {",
        "  pm.collectionVariables.set('tokenManipulado', pm.variables.get('tokenAdminPatitas') + 'x');",
        '}',
      ],
      nota: 'El pre-request añade una "x" al token del administrador: la firma deja de ser válida.',
      ...TOKEN_INVALIDO,
    }),
    req({
      desc: 'Listar servicios con la cabecera Authorization sin "Bearer"',
      metodo: 'GET',
      ruta: '/servicios',
      rol: null,
      headers: [{ key: 'Authorization', value: '{{tokenAdminPatitas}}' }],
      ...TOKEN_INVALIDO,
    }),
    req({ desc: 'Listar servicios siendo cliente', metodo: 'GET', ruta: '/servicios', rol: 'cliente', ...ROL_NO_PERMITIDO }),
    req({
      desc: 'Crear un servicio siendo cliente',
      metodo: 'POST',
      ruta: '/servicios',
      rol: 'cliente',
      body: nuevoServicio,
      ...ROL_NO_PERMITIDO,
    }),
    req({
      desc: 'Crear un servicio siendo veterinaria',
      metodo: 'POST',
      ruta: '/servicios',
      rol: 'vet1Patitas',
      body: nuevoServicio,
      ...ROL_NO_PERMITIDO,
    }),
    req({
      desc: 'Eliminar un servicio siendo veterinaria',
      metodo: 'DELETE',
      ruta: '/servicios/{{servicioId}}',
      rol: 'vet1Patitas',
      ...ROL_NO_PERMITIDO,
    }),
    req({ desc: 'Listar servicios siendo superadministrador', metodo: 'GET', ruta: '/servicios', rol: 'superAdmin', ...ROL_NO_PERMITIDO }),
    req({
      desc: 'Listar servicios siendo veterinaria (permitido)',
      metodo: 'GET',
      ruta: '/servicios',
      rol: 'vet1Patitas',
      status: 200,
      requiere: ['servicioId'],
      tests: S.listaIncluyeId('La veterinaria ve los servicios de su clínica', 'json.data', 'servicioId'),
    }),
  ];
}

function carpetaPublico() {
  return [
    req({
      desc: 'Catálogo público de Patitas Felices',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasId}}/servicios',
      rol: null,
      status: 200,
      tests: S.prueba(
        'Cada servicio expone solo los campos públicos',
        'pm.expect(json.data).to.be.an("array").that.is.not.empty;',
        'const esperadas = ["descripcion", "duracionMin", "etiqueta", "id", "nombre", "nombreIcono", "precio"];',
        'json.data.forEach(function (s) { pm.expect(Object.keys(s).sort()).to.eql(esperadas); });'
      ),
    }),
    req({
      desc: 'Catálogo público de Wasi Mascotas',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaWasiId}}/servicios',
      rol: null,
      status: 200,
      requiere: ['servicioId'],
      tests: [
        ...S.prueba(
          'Tiene "Rayos X" y no "Peluquería y baño" (cada clínica su catálogo)',
          'const nombres = json.data.map(function (s) { return s.nombre; });',
          'pm.expect(nombres).to.include("Rayos X");',
          'pm.expect(nombres).to.not.include("Peluquería y baño");'
        ),
        ...S.listaNoIncluyeId('No incluye servicios de otra clínica', 'json.data', 'servicioId'),
      ],
    }),
    req({
      desc: 'Catálogo público de una clínica que no existe',
      metodo: 'GET',
      ruta: '/public/clinicas/{{uuidInexistente}}/servicios',
      rol: null,
      status: 404,
      code: 'CLINICA_NO_ENCONTRADA',
    }),
    req({
      desc: 'Listar las clínicas activas (inicio y directorio)',
      metodo: 'GET',
      ruta: '/public/clinicas?limite=50',
      rol: null,
      status: 200,
      tests: S.prueba(
        'Trae las clínicas activas con la vista pública (sin estado ni coordenadas)',
        'pm.expect(json.data).to.be.an("array").that.is.not.empty;',
        'json.data.forEach(function (c) { pm.expect(c).to.have.property("slug"); pm.expect(c).to.not.have.property("estado"); pm.expect(c).to.not.have.property("latitud"); });',
        'pm.expect(json.meta.total).to.be.at.least(1);'
      ),
    }),
    req({
      desc: 'Listar los consejos de todas las clínicas',
      metodo: 'GET',
      ruta: '/public/recomendaciones?limite=50',
      rol: null,
      status: 200,
      tests: S.prueba(
        'Cada consejo trae su clínica y nunca el autor',
        'pm.expect(json.data).to.be.an("array");',
        'json.data.forEach(function (r) { pm.expect(r.clinica).to.have.property("slug"); pm.expect(r).to.not.have.property("autorId"); pm.expect(r).to.not.have.property("autor"); });'
      ),
    }),
    req({
      desc: 'Listar los productos de todas las clínicas',
      metodo: 'GET',
      ruta: '/public/productos?limite=50',
      rol: null,
      status: 200,
      tests: S.prueba(
        'Cada producto trae su clínica y no expone datos internos',
        'pm.expect(json.data).to.be.an("array");',
        'json.data.forEach(function (p) { pm.expect(p.clinica).to.have.property("slug"); pm.expect(p).to.not.have.property("imagenClave"); pm.expect(p).to.not.have.property("activo"); });'
      ),
    }),
    req({
      desc: 'Detalle público de un producto que no existe',
      metodo: 'GET',
      ruta: '/public/productos/{{uuidInexistente}}',
      rol: null,
      status: 404,
      code: 'PRODUCTO_NO_ENCONTRADO',
    }),
    req({
      desc: 'Catálogo público con un id que no es UUID',
      metodo: 'GET',
      ruta: '/public/clinicas/abc/servicios',
      rol: null,
      status: 400,
      code: 'VALIDATION_ERROR',
    }),
  ];
}

function carpetaCitasValidaciones() {
  return [
    req({
      desc: 'Reservar siendo veterinaria con una mascota que no existe',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'vet1Patitas',
      body: cuerpoCita({ clinicaId: undefined, veterinarioId: undefined }),
      status: 404,
      code: 'MASCOTA_NO_ENCONTRADA',
      nota: 'La veterinaria ya puede programar citas (para sí misma): sin veterinarioId ni clinicaId usa los suyos y falla al buscar la mascota.',
    }),
    req({
      desc: 'Reservar siendo veterinaria para otra veterinaria',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'vet1Patitas',
      body: cuerpoCita({ clinicaId: undefined, veterinarioId: '{{vet2PatitasId}}' }),
      status: 403,
      code: 'NO_ES_VETERINARIO_ASIGNADO',
      nota: 'Un veterinario solo programa citas asignadas a sí mismo.',
    }),
    req({
      desc: 'Reservar siendo superadministrador',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'superAdmin',
      body: cuerpoCita(),
      status: 403,
      code: 'ROL_NO_PERMITIDO',
    }),
    req({
      desc: 'Reservar como cliente sin indicar la clínica',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: (({ clinicaId, ...resto }) => resto)(cuerpoCita()),
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['clinicaId']),
    }),
    req({
      desc: 'Reservar enviando un campo no permitido (estado)',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: cuerpoCita({ estado: 'CONFIRMADA' }),
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['estado']),
    }),
    req({
      desc: 'Reservar con una fecha sin zona horaria',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: cuerpoCita({ fechaHora: '2030-01-01T10:00:00' }),
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['fechaHora']),
    }),
    req({
      desc: 'Reservar en una clínica que no existe',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: cuerpoCita({ clinicaId: '{{uuidInexistente}}' }),
      status: 404,
      code: 'CLINICA_NO_ENCONTRADA',
    }),
    req({
      desc: 'Reservar en otra clínica siendo administrador',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'adminPatitas',
      body: cuerpoCita({ clinicaId: '{{clinicaWasiId}}' }),
      status: 403,
      code: 'TENANT_MISMATCH',
    }),
    req({
      desc: 'Reservar con un servicio de otra clínica',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: cuerpoCita({ servicioId: '{{servicioWasiId}}' }),
      ...SERVICIO_404,
    }),
    req({
      desc: 'Reservar con un veterinario de otra clínica',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: cuerpoCita({ veterinarioId: '{{vetWasiId}}' }),
      status: 422,
      code: 'VETERINARIO_INVALIDO',
    }),
    req({
      desc: 'Reservar con una mascota que no existe',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: cuerpoCita(),
      status: 404,
      code: 'MASCOTA_NO_ENCONTRADA',
      nota: 'Todo es válido salvo la mascota: confirma el orden de validación (clínica, servicio, veterinario, mascota).',
    }),
    req({
      desc: 'Obtener una cita que no existe',
      metodo: 'GET',
      ruta: '/citas/{{uuidInexistente}}',
      rol: 'cliente',
      status: 404,
      code: 'CITA_NO_ENCONTRADA',
    }),
    req({
      desc: 'Listar citas con una fecha inexistente',
      metodo: 'GET',
      ruta: '/citas?desde=2030-02-31',
      rol: 'cliente',
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['desde']),
    }),
    req({
      desc: 'Listar citas con el rango invertido',
      metodo: 'GET',
      ruta: '/citas?desde=2030-03-10&hasta=2030-03-01',
      rol: 'cliente',
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['desde']),
    }),
    req({
      desc: 'Iniciar una videollamada siendo administrador',
      metodo: 'POST',
      ruta: '/citas/{{uuidInexistente}}/iniciar-virtual',
      rol: 'adminPatitas',
      status: 403,
      code: 'ROL_NO_PERMITIDO',
    }),
    req({
      desc: 'Listar las citas de la semana actual',
      metodo: 'GET',
      ruta: '/citas',
      rol: 'cliente',
      status: 200,
      tests: S.prueba(
        'Devuelve una lista con el rango (meta) y su total',
        'pm.expect(json.data).to.be.an("array");',
        'pm.expect(json.meta.desde).to.be.a("string");',
        'pm.expect(json.meta.hasta).to.be.a("string");',
        'pm.expect(json.meta.total).to.equal(json.data.length);'
      ),
    }),
  ];
}

function carpetaCitasFlujo() {
  const bodyCita = (fecha, extra = {}) =>
    cuerpoCita({ mascotaId: '{{mascotaId}}', fechaHora: fecha, motivo: 'Cita creada por Postman', ...extra });
  const estado = (valor, extra = {}) => ({ estado: valor, ...extra });
  // Toda la carpeta depende de la mascota que guardó 01.16 (la guardia normal salta el request si falta).
  const m = { requiere: ['mascotaId'] };
  const TRANSICION_INVALIDA = { status: 422, code: 'TRANSICION_INVALIDA' };
  const NO_ES_VET = { status: 403, code: 'NO_ES_VETERINARIO_ASIGNADO' };
  const CITA_404 = { status: 404, code: 'CITA_NO_ENCONTRADA' };
  const RANGO = '?desde={{rangoDesde}}&hasta={{rangoHasta}}';

  const listaCitas = (desc, rol, extraQuery, tests) =>
    req({ desc, metodo: 'GET', ruta: `/citas${RANGO}${extraQuery}`, rol, status: 200, ...m, tests });
  const incluyeCitas = (variables) =>
    variables.flatMap((v) => S.listaIncluyeId(`El listado incluye la cita ${v}`, 'json.data', v));

  return [
    req({
      desc: 'Reservar con una fecha pasada',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: bodyCita('{{fechaPasada}}'),
      status: 422,
      code: 'FECHA_INVALIDA',
      ...m,
      tests: S.prueba(
        'La mascota guardada en 01.16 pertenece al cliente (no se rechaza por mascota)',
        'pm.expect(json.error && json.error.code, "mascotaId no pertenece al cliente: revisa 01.16").to.not.equal("MASCOTA_NO_ENCONTRADA");'
      ),
    }),
    req({
      desc: 'Reservar con más de 90 días de anticipación',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: bodyCita('{{fechaMuyLejana}}'),
      status: 422,
      code: 'FECHA_INVALIDA',
      ...m,
    }),
    req({
      desc: 'Reservar la cita A (presencial)',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: bodyCita('{{fechaCitaA}}'),
      status: 201,
      ...m,
      nota: 'Cita A: 30 minutos desde T0 con la veterinaria 1.',
      tests: [
        ...S.prueba(
          'Queda PENDIENTE, presencial, sin enlace y con duración de 30 minutos',
          'const c = json.data;',
          'pm.expect(c.estado).to.equal("PENDIENTE");',
          'pm.expect(c.modalidad).to.equal("PRESENCIAL");',
          'pm.expect(c.linkReunion).to.equal(null);',
          `pm.expect(c.veterinarioId).to.equal(${V('vetPatitasId')});`,
          'pm.expect((new Date(c.fechaFin) - new Date(c.fechaHora)) / 60000).to.equal(30);'
        ),
        ...S.guardar('citaAId', 'json.data.id'),
      ],
    }),
    req({
      desc: 'Reservar solapando con la cita A (la misma mascota ya tiene una solicitud)',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'adminPatitas',
      body: bodyCita('{{fechaSolape}}'),
      status: 409,
      code: 'SOLICITUD_DUPLICADA',
      ...m,
      nota:
        'La cita A todavía es una solicitud PENDIENTE: no ocupa el horario de la veterinaria (no es HORARIO_NO_DISPONIBLE), pero la misma mascota no puede tener dos citas vigentes a la vez.',
    }),
    req({
      desc: 'Reservar la cita B justo al terminar la A (contigua)',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'adminPatitas',
      body: bodyCita('{{fechaCitaB}}'),
      status: 201,
      ...m,
      nota: 'Los intervalos son semiabiertos: una cita que empieza cuando otra termina NO es un solape.',
      tests: [
        ...S.prueba(
          'Programada por la clínica: queda CONFIRMADA con origen CLINICA',
          'pm.expect(json.data.estado).to.equal("CONFIRMADA");',
          'pm.expect(json.data.origen).to.equal("CLINICA");'
        ),
        ...S.guardar('citaBId', 'json.data.id'),
      ],
    }),
    req({
      desc: 'Reservar la cita virtual V',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: bodyCita('{{fechaCitaV}}', { modalidad: 'VIRTUAL' }),
      status: 201,
      ...m,
      tests: [
        ...S.prueba(
          'Es virtual y el cliente aún no ve el enlace de la reunión',
          'pm.expect(json.data.modalidad).to.equal("VIRTUAL");',
          'pm.expect(json.data.linkReunion).to.equal(null);'
        ),
        ...S.guardar('citaVId', 'json.data.id'),
      ],
    }),
    req({
      desc: 'El administrador ve el enlace de la cita virtual',
      metodo: 'GET',
      ruta: '/citas/{{citaVId}}',
      rol: 'adminPatitas',
      status: 200,
      ...m,
      tests: S.prueba(
        'El enlace es una URL con una sala vetsaas-<uuid>',
        'pm.expect(json.data.linkReunion).to.be.a("string");',
        'pm.expect(json.data.linkReunion).to.match(/^http/);',
        'pm.expect(json.data.linkReunion).to.include("vetsaas-");'
      ),
    }),
    req({
      desc: 'Otro cliente consulta la cita A',
      metodo: 'GET',
      ruta: '/citas/{{citaAId}}',
      rol: 'clienteNuevo',
      ...CITA_404,
      ...m,
    }),
    req({
      desc: 'Otra clínica consulta la cita A',
      metodo: 'GET',
      ruta: '/citas/{{citaAId}}',
      rol: 'adminWasi',
      ...CITA_404,
      ...m,
    }),
    req({
      desc: 'Confirmar la cita A siendo otra veterinaria',
      metodo: 'PATCH',
      ruta: '/citas/{{citaAId}}/estado',
      rol: 'vet2Patitas',
      body: estado('CONFIRMADA'),
      ...NO_ES_VET,
      ...m,
    }),
    req({
      desc: 'Confirmar la cita A (veterinaria asignada)',
      metodo: 'PATCH',
      ruta: '/citas/{{citaAId}}/estado',
      rol: 'vet1Patitas',
      body: estado('CONFIRMADA'),
      status: 200,
      ...m,
      tests: S.prueba(
        'Queda CONFIRMADA y registra cuándo se respondió y se leyó la solicitud',
        'pm.expect(json.data.estado).to.equal("CONFIRMADA");',
        'pm.expect(json.data.origen).to.equal("CLIENTE");',
        'pm.expect(json.data.respondidaEn).to.be.a("string");',
        'pm.expect(json.data.leidaEn).to.be.a("string");'
      ),
    }),
    req({
      desc: 'Reservar solapando con la cita A ya confirmada',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'adminPatitas',
      body: bodyCita('{{fechaSolape}}'),
      status: 409,
      code: 'HORARIO_NO_DISPONIBLE',
      ...m,
      nota: 'Ahora A está CONFIRMADA: T0 + 15 min cae dentro de ella (T0 a T0 + 30 min) con la misma veterinaria y sí ocupa el horario.',
    }),
    req({
      desc: 'Completar la cita A siendo cliente sin haberla iniciado',
      metodo: 'PATCH',
      ruta: '/citas/{{citaAId}}/estado',
      rol: 'cliente',
      body: estado('COMPLETADA'),
      ...TRANSICION_INVALIDA,
      ...m,
    }),
    req({
      desc: 'Marcar inasistencia antes de la hora de la cita A',
      metodo: 'PATCH',
      ruta: '/citas/{{citaAId}}/estado',
      rol: 'adminPatitas',
      body: estado('NO_ASISTIO'),
      ...TRANSICION_INVALIDA,
      ...m,
    }),
    req({
      desc: 'Iniciar la cita A presencial',
      metodo: 'PATCH',
      ruta: '/citas/{{citaAId}}/estado',
      rol: 'vet1Patitas',
      body: estado('EN_CURSO'),
      status: 200,
      ...m,
      tests: S.prueba(
        'Queda EN_CURSO y registra cuándo se inició',
        'pm.expect(json.data.estado).to.equal("EN_CURSO");',
        'pm.expect(json.data.iniciadaEn).to.not.equal(null);'
      ),
    }),
    req({
      desc: 'Completar la cita A',
      metodo: 'PATCH',
      ruta: '/citas/{{citaAId}}/estado',
      rol: 'vet1Patitas',
      body: estado('COMPLETADA'),
      status: 200,
      ...m,
      tests: S.prueba('Queda COMPLETADA', 'pm.expect(json.data.estado).to.equal("COMPLETADA");'),
    }),
    req({
      desc: 'Cancelar la cita A ya completada',
      metodo: 'PATCH',
      ruta: '/citas/{{citaAId}}/estado',
      rol: 'cliente',
      body: estado('CANCELADA'),
      ...TRANSICION_INVALIDA,
      ...m,
      nota: 'COMPLETADA es un estado final: no tiene transiciones de salida.',
    }),
    req({
      desc: 'Cancelar la cita B (con motivo)',
      metodo: 'PATCH',
      ruta: '/citas/{{citaBId}}/estado',
      rol: 'cliente',
      body: estado('CANCELADA', { motivoCancelacion: 'Cancelada desde Postman' }),
      status: 200,
      ...m,
      tests: S.prueba(
        'Queda CANCELADA con su motivo',
        'pm.expect(json.data.estado).to.equal("CANCELADA");',
        'pm.expect(json.data.motivoCancelacion).to.equal("Cancelada desde Postman");'
      ),
    }),
    req({
      desc: 'Reservar la cita C en el hueco que dejó la B',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: bodyCita('{{fechaCitaB}}'),
      status: 201,
      ...m,
      nota: 'Una cita CANCELADA libera el horario de la veterinaria.',
      tests: S.guardar('citaCId', 'json.data.id'),
    }),
    req({
      desc: 'Iniciar la cita virtual V con PATCH sin confirmarla',
      metodo: 'PATCH',
      ruta: '/citas/{{citaVId}}/estado',
      rol: 'vet1Patitas',
      body: estado('EN_CURSO'),
      ...TRANSICION_INVALIDA,
      ...m,
    }),
    req({
      desc: 'Confirmar la cita virtual V',
      metodo: 'PATCH',
      ruta: '/citas/{{citaVId}}/estado',
      rol: 'vet1Patitas',
      body: estado('CONFIRMADA'),
      status: 200,
      ...m,
      tests: S.prueba('Queda CONFIRMADA', 'pm.expect(json.data.estado).to.equal("CONFIRMADA");'),
    }),
    req({
      desc: 'Iniciar la videollamada de V siendo otra veterinaria',
      metodo: 'POST',
      ruta: '/citas/{{citaVId}}/iniciar-virtual',
      rol: 'vet2Patitas',
      ...NO_ES_VET,
      ...m,
    }),
    req({
      desc: 'Iniciar la videollamada de V fuera de la ventana de 15 minutos',
      metodo: 'POST',
      ruta: '/citas/{{citaVId}}/iniciar-virtual',
      rol: 'vet1Patitas',
      status: 422,
      code: 'FUERA_DE_VENTANA',
      ...m,
      nota: 'La cita está a más de 2 días: la sala solo se abre desde 15 minutos antes (el caso de éxito no es reproducible sin esperar).',
    }),
    req({
      desc: 'Iniciar la videollamada de una cita presencial',
      metodo: 'POST',
      ruta: '/citas/{{citaAId}}/iniciar-virtual',
      rol: 'vet1Patitas',
      status: 422,
      code: 'NO_ES_VIRTUAL',
      ...m,
    }),
    listaCitas('Listar el rango como cliente', 'cliente', '', [
      ...incluyeCitas(['citaAId', 'citaBId', 'citaCId', 'citaVId']),
    ]),
    listaCitas('Listar el rango como la otra veterinaria', 'vet2Patitas', '', [
      ...S.listaNoIncluyeId('No ve la cita A (es de otra veterinaria)', 'json.data', 'citaAId'),
      ...S.prueba(
        'Todas las citas que ve son suyas',
        `pm.expect(json.data.every(function (c) { return c.veterinarioId === ${V('vet2PatitasId')}; })).to.equal(true);`
      ),
    ]),
    listaCitas('Listar el rango como administrador de otra clínica', 'adminWasi', '', [
      ...['citaAId', 'citaBId', 'citaCId', 'citaVId'].flatMap((v) =>
        S.listaNoIncluyeId(`No ve la cita ${v}`, 'json.data', v)
      ),
      ...S.prueba(
        'Todas las citas que ve son de su clínica',
        `pm.expect(json.data.every(function (c) { return c.clinicaId === ${V('clinicaWasiId')}; })).to.equal(true);`
      ),
    ]),
    listaCitas('Listar el rango como superadministrador', 'superAdmin', '', incluyeCitas(['citaAId'])),
    listaCitas('Listar el rango filtrando por estado COMPLETADA', 'vet1Patitas', '&estado=COMPLETADA', [
      ...incluyeCitas(['citaAId']),
      ...S.prueba(
        'Todas están COMPLETADA',
        'pm.expect(json.data.every(function (c) { return c.estado === "COMPLETADA"; })).to.equal(true);'
      ),
    ]),
    req({
      desc: 'Cancelar la cita virtual V (limpieza)',
      metodo: 'PATCH',
      ruta: '/citas/{{citaVId}}/estado',
      rol: 'cliente',
      body: estado('CANCELADA', { motivoCancelacion: 'Limpieza de Postman' }),
      status: 200,
      ...m,
      tests: S.prueba('Queda CANCELADA', 'pm.expect(json.data.estado).to.equal("CANCELADA");'),
    }),
    req({
      desc: 'Cancelar la cita C (limpieza)',
      metodo: 'PATCH',
      ruta: '/citas/{{citaCId}}/estado',
      rol: 'cliente',
      body: estado('CANCELADA', { motivoCancelacion: 'Limpieza de Postman' }),
      status: 200,
      ...m,
      tests: S.prueba('Queda CANCELADA', 'pm.expect(json.data.estado).to.equal("CANCELADA");'),
    }),
    req({
      desc: 'Eliminar el servicio que ya tiene citas',
      metodo: 'DELETE',
      ruta: '/servicios/{{servicioId}}',
      rol: 'adminPatitas',
      status: 409,
      code: 'SERVICIO_CON_CITAS',
      ...m,
      nota: 'Con citas asociadas solo se puede desactivar.',
    }),
    req({
      desc: 'Desactivar el servicio (queda inactivo)',
      metodo: 'PATCH',
      ruta: '/servicios/{{servicioId}}/estado',
      rol: 'adminPatitas',
      body: { activo: false },
      status: 200,
      ...m,
      tests: S.prueba('Queda inactivo', 'pm.expect(json.data.activo).to.equal(false);'),
    }),
  ];
}

function carpetaErroresGlobales() {
  return [
    req({
      desc: 'Ruta que no existe',
      metodo: 'GET',
      ruta: '/no-existe',
      rol: null,
      status: 404,
      code: 'RUTA_NO_ENCONTRADA',
    }),
    req({
      desc: 'Cuerpo JSON mal formado',
      metodo: 'POST',
      ruta: '/auth/login',
      rol: null,
      bodyRaw: '{"email": ',
      status: 400,
      code: 'JSON_INVALIDO',
    }),
  ];
}

// ---------------------------------------------------------------------------
// Mascotas y clínicas (carpetas 08 a 11)
// ---------------------------------------------------------------------------

const MASCOTA_404 = { status: 404, code: 'MASCOTA_NO_ENCONTRADA' };
const CLINICA_404 = { status: 404, code: 'CLINICA_NO_ENCONTRADA' };
const ROL_NO_PERMITIDO_403 = { status: 403, code: 'ROL_NO_PERMITIDO' };
const CLINICA_SUSPENDIDA_403 = { status: 403, code: 'CLINICA_SUSPENDIDA' };

// Coordenadas de las clínicas del seed (las del servidor de prueba y las de prisma/seed.js).
const LIMA = 'lat=-12.1219&lng=-77.0297';
const CUSCO = 'lat=-13.5167&lng=-71.9788';
const AREQUIPA = 'lat=-16.3989&lng=-71.535';

const CAMPOS_MASCOTA = '["createdAt", "especie", "fechaNacimiento", "id", "nombre", "raza", "updatedAt", "usuarioId"]';
// La ficha pública por slug: los 10 campos públicos + las especialidades (claves del catálogo de etiquetas).
const CAMPOS_CLINICA_FICHA =
  '["colorPrimario", "colorSecundario", "direccion", "especialidades", "id", "logoArchivoUrl", "logoUrl", "nombre", "plantilla", "slug", "telefono"]';

/** Cuerpo de POST/PUT /mascotas. */
const cuerpoMascota = (sobre = {}) => ({ nombre: 'Postman {{runId}}', especie: 'Perro', ...sobre });

/** Cuerpo de POST /clinicas (plano: clínica + datos de su administrador inicial). */
const cuerpoClinica = (sobre = {}) => ({
  nombre: 'Clínica Postman {{runId}}',
  slug: '{{slugClinicaNueva}}',
  direccion: 'Calle Mercaderes 123, Arequipa',
  telefono: '+51 54 123456',
  latitud: -16.3989,
  longitud: -71.535,
  adminNombre: 'Admin Postman',
  adminEmail: '{{emailAdminNuevo}}',
  adminPassword: '{{passwordSeed}}',
  ...sobre,
});

/** El listado `json.data` incluye (o no) la clínica de la variable; las clínicas se identifican por `id`. */
const cercanasIncluye = (titulo, variable) => S.listaIncluyeId(titulo, 'json.data', variable);
const cercanasNoIncluye = (titulo, variable) => S.listaNoIncluyeId(titulo, 'json.data', variable);

function carpetaMascotas() {
  const conPostman = { requiere: ['mascotaPostmanId'] };
  // Firulais (mascotaId) solo la ve el personal de una clínica donde tenga alguna cita: el flujo 06b la creó en Patitas.
  const conCitas = { requiere: ['mascotaId', 'citaAId'] };
  return [
    req({
      desc: 'Crear una mascota',
      metodo: 'POST',
      ruta: '/mascotas',
      rol: 'cliente',
      body: cuerpoMascota({ raza: 'Mestizo', fechaNacimiento: '2020-05-10' }),
      status: 201,
      requiere: ['clienteId'],
      tests: [
        ...S.prueba(
          'Queda a nombre del cliente del token, con los 8 campos de la API y la fecha como YYYY-MM-DD',
          'const m = json.data;',
          `pm.expect(m.nombre).to.equal(\`Postman \${${V('runId')}}\`);`,
          'pm.expect(m.especie).to.equal("Perro");',
          'pm.expect(m.raza).to.equal("Mestizo");',
          'pm.expect(m.fechaNacimiento).to.equal("2020-05-10");',
          `pm.expect(m.usuarioId).to.equal(${V('clienteId')});`,
          `pm.expect(Object.keys(m).sort()).to.eql(${CAMPOS_MASCOTA});`,
          'pm.expect(json.message).to.equal("Mascota creada");'
        ),
        ...S.guardar('mascotaPostmanId', 'json.data.id'),
      ],
    }),
    req({
      desc: 'Crear una mascota con fecha de nacimiento futura',
      metodo: 'POST',
      ruta: '/mascotas',
      rol: 'cliente',
      body: cuerpoMascota({ nombre: 'Futura', fechaNacimiento: '2999-12-31' }),
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['fechaNacimiento']),
    }),
    req({
      desc: 'Crear una mascota indicando usuarioId en el cuerpo',
      metodo: 'POST',
      ruta: '/mascotas',
      rol: 'cliente',
      body: cuerpoMascota({ nombre: 'Intrusa', usuarioId: '{{clienteId}}' }),
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: ['clienteId'],
      nota: 'El dueño sale del token, nunca del cuerpo: un campo "usuarioId" se rechaza.',
      tests: S.detallesIncluyen(['usuarioId']),
    }),
    req({
      desc: 'Crear una mascota con cuerpo vacío',
      metodo: 'POST',
      ruta: '/mascotas',
      rol: 'cliente',
      body: {},
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['nombre', 'especie']),
    }),
    req({
      desc: 'Crear una mascota siendo administrador de clínica',
      metodo: 'POST',
      ruta: '/mascotas',
      rol: 'adminPatitas',
      body: cuerpoMascota(),
      ...ROL_NO_PERMITIDO_403,
    }),
    req({
      desc: 'Listar las mascotas sin token',
      metodo: 'GET',
      ruta: '/mascotas',
      rol: null,
      status: 401,
      code: 'TOKEN_INVALIDO',
    }),
    req({
      desc: 'Listar las mascotas del cliente',
      metodo: 'GET',
      ruta: '/mascotas',
      rol: 'cliente',
      status: 200,
      requiere: ['mascotaId', 'mascotaPostmanId', 'clienteId'],
      tests: [
        ...S.listaIncluyeId('Incluye a Firulais', 'json.data', 'mascotaId'),
        ...S.listaIncluyeId('Incluye la mascota creada por Postman', 'json.data', 'mascotaPostmanId'),
        ...S.prueba(
          'Todas son del cliente',
          `pm.expect(json.data.every(function (m) { return m.usuarioId === ${V('clienteId')}; })).to.equal(true);`
        ),
      ],
    }),
    req({
      desc: 'Listar las mascotas de otro cliente (no ve las ajenas)',
      metodo: 'GET',
      ruta: '/mascotas',
      rol: 'clienteNuevo',
      status: 200,
      requiere: ['mascotaId', 'mascotaPostmanId'],
      tests: [
        ...S.listaNoIncluyeId('No ve a Firulais', 'json.data', 'mascotaId'),
        ...S.listaNoIncluyeId('No ve la mascota creada por Postman', 'json.data', 'mascotaPostmanId'),
      ],
    }),
    req({
      desc: 'Obtener la mascota creada',
      metodo: 'GET',
      ruta: '/mascotas/{{mascotaPostmanId}}',
      rol: 'cliente',
      status: 200,
      tests: S.prueba(
        'Es la mascota pedida',
        `pm.expect(json.data.id).to.equal(${V('mascotaPostmanId')});`,
        'pm.expect(json.data.nombre).to.be.a("string");',
        'pm.expect(json.message).to.equal("Mascota obtenida");'
      ),
    }),
    req({
      desc: 'Obtener una mascota con id que no es UUID',
      metodo: 'GET',
      ruta: '/mascotas/no-es-uuid',
      rol: 'cliente',
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['id']),
    }),
    req({
      desc: 'Obtener la mascota de otro dueño',
      metodo: 'GET',
      ruta: '/mascotas/{{mascotaPostmanId}}',
      rol: 'clienteNuevo',
      ...MASCOTA_404,
      nota: 'La mascota de otro dueño responde 404 (no se revela que existe).',
    }),
    req({
      desc: 'Modificar la mascota de otro dueño',
      metodo: 'PUT',
      ruta: '/mascotas/{{mascotaPostmanId}}',
      rol: 'clienteNuevo',
      body: cuerpoMascota({ nombre: 'Robada {{runId}}' }),
      ...MASCOTA_404,
    }),
    req({
      desc: 'Eliminar la mascota de otro dueño',
      metodo: 'DELETE',
      ruta: '/mascotas/{{mascotaPostmanId}}',
      rol: 'clienteNuevo',
      ...MASCOTA_404,
    }),
    req({
      desc: 'Reemplazar la mascota (PUT)',
      metodo: 'PUT',
      ruta: '/mascotas/{{mascotaPostmanId}}',
      rol: 'cliente',
      body: cuerpoMascota({ nombre: 'Postman {{runId}} editada', especie: 'Gato' }),
      status: 200,
      nota: 'PUT reemplaza: los opcionales omitidos (raza, fechaNacimiento) quedan en null.',
      tests: S.prueba(
        'Los datos se reemplazan, lo omitido queda en null y nada cambió por los intentos del otro dueño',
        'const m = json.data;',
        `pm.expect(m.id).to.equal(${V('mascotaPostmanId')});`,
        `pm.expect(m.nombre).to.equal(\`Postman \${${V('runId')}} editada\`);`,
        'pm.expect(m.especie).to.equal("Gato");',
        'pm.expect(m.raza).to.equal(null);',
        'pm.expect(m.fechaNacimiento).to.equal(null);',
        'pm.expect(json.message).to.equal("Mascota actualizada");'
      ),
    }),
    req({
      desc: 'Reemplazar la mascota con una fecha futura',
      metodo: 'PUT',
      ruta: '/mascotas/{{mascotaPostmanId}}',
      rol: 'cliente',
      body: cuerpoMascota({ fechaNacimiento: '2999-12-31' }),
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['fechaNacimiento']),
    }),
    req({
      desc: 'Ver a Firulais siendo administrador de la clínica donde tiene citas',
      metodo: 'GET',
      ruta: '/mascotas/{{mascotaId}}',
      rol: 'adminPatitas',
      status: 200,
      ...conCitas,
      nota: 'El personal puede leer una mascota solo si tiene alguna cita en su clínica (las citas de 06b son en Patitas Felices).',
      tests: S.prueba('Es la mascota pedida', `pm.expect(json.data.id).to.equal(${V('mascotaId')});`),
    }),
    req({
      desc: 'Ver a Firulais siendo veterinaria de la clínica donde tiene citas',
      metodo: 'GET',
      ruta: '/mascotas/{{mascotaId}}',
      rol: 'vet1Patitas',
      status: 200,
      ...conCitas,
      tests: S.prueba('Es la mascota pedida', `pm.expect(json.data.id).to.equal(${V('mascotaId')});`),
    }),
    req({
      desc: 'Ver a Firulais siendo administrador de otra clínica (sin citas allí)',
      metodo: 'GET',
      ruta: '/mascotas/{{mascotaId}}',
      rol: 'adminWasi',
      ...MASCOTA_404,
      ...conCitas,
      nota: 'Sin citas en su clínica, el personal recibe 404 (nunca 403): no se revela que la mascota existe.',
    }),
    req({
      desc: 'Ver una mascota siendo superadministrador',
      metodo: 'GET',
      ruta: '/mascotas/{{mascotaId}}',
      rol: 'superAdmin',
      ...ROL_NO_PERMITIDO_403,
      requiere: ['mascotaId'],
    }),
    req({
      desc: 'Eliminar a Firulais, que ya tiene citas',
      metodo: 'DELETE',
      ruta: '/mascotas/{{mascotaId}}',
      rol: 'cliente',
      status: 409,
      code: 'MASCOTA_CON_CITAS',
      requiere: ['citaAId'],
      nota: 'Una mascota con citas (aunque estén canceladas o completadas) no puede eliminarse.',
    }),
    req({
      desc: 'Eliminar la mascota creada (limpieza)',
      metodo: 'DELETE',
      ruta: '/mascotas/{{mascotaPostmanId}}',
      rol: 'cliente',
      status: 204,
      ...conPostman,
    }),
    req({
      desc: 'Obtener la mascota eliminada',
      metodo: 'GET',
      ruta: '/mascotas/{{mascotaPostmanId}}',
      rol: 'cliente',
      ...MASCOTA_404,
    }),
  ];
}

function carpetaClinicasPublicas() {
  return [
    req({
      desc: 'Obtener la clínica por su slug',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasSlug}}',
      rol: null,
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: S.prueba(
        'Expone los 8 campos públicos y las especialidades (sin estado ni coordenadas)',
        'const c = json.data;',
        `pm.expect(c.id).to.equal(${V('clinicaPatitasId')});`,
        `pm.expect(c.slug).to.equal(${V('clinicaPatitasSlug')});`,
        `pm.expect(Object.keys(c).sort()).to.eql(${CAMPOS_CLINICA_FICHA});`,
        'pm.expect(c.especialidades).to.be.an("array");',
        'pm.expect(c.colorPrimario).to.match(/^#[0-9A-Fa-f]{6}$/);'
      ),
    }),
    req({
      desc: 'Obtener una clínica con un slug que no existe',
      metodo: 'GET',
      ruta: '/public/clinicas/clinica-que-no-existe',
      rol: null,
      ...CLINICA_404,
    }),
    req({
      desc: 'Obtener una clínica con un slug de formato inválido',
      metodo: 'GET',
      ruta: '/public/clinicas/slug_invalido',
      rol: null,
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['slug']),
    }),
    req({
      desc: 'Buscar clínicas cercanas sin indicar la ubicación',
      metodo: 'GET',
      ruta: '/public/clinicas/cercanas',
      rol: null,
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['lat', 'lng']),
    }),
    req({
      desc: 'Buscar clínicas cercanas a Lima (radio de 10 km)',
      metodo: 'GET',
      ruta: `/public/clinicas/cercanas?${LIMA}&radioKm=10`,
      rol: null,
      status: 200,
      requiere: ['clinicaPatitasId', 'clinicaWasiId'],
      nota: 'Patitas Felices (Lima) entra; Wasi Mascotas (Cusco, a unos 570 km) no. No se asume cuántas clínicas más haya en la base de datos.',
      tests: [
        ...cercanasIncluye('Incluye Patitas Felices', 'clinicaPatitasId'),
        ...cercanasNoIncluye('No incluye Wasi Mascotas (Cusco)', 'clinicaWasiId'),
        ...S.prueba(
          'Cada una trae su distancia (número, dentro del radio) y están ordenadas de la más cercana a la más lejana',
          'json.data.forEach(function (c) {',
          '  pm.expect(c.distanciaKm).to.be.a("number").and.within(0, 10);',
          '  pm.expect(c.latitud).to.be.a("number");',
          '  pm.expect(c.longitud).to.be.a("number");',
          '  pm.expect(c).to.not.have.property("estado");',
          '});',
          'const distancias = json.data.map(function (c) { return c.distanciaKm; });',
          'pm.expect(distancias).to.eql(distancias.slice().sort(function (a, b) { return a - b; }));',
          'pm.expect(json.meta.radioKm).to.equal(10);',
          'pm.expect(json.meta.total).to.equal(json.data.length);',
          'pm.expect(json.meta.limite).to.equal(50);'
        ),
      ],
    }),
    req({
      desc: 'Buscar clínicas cercanas sin radio (usa 10 km por defecto)',
      metodo: 'GET',
      ruta: `/public/clinicas/cercanas?${LIMA}`,
      rol: null,
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: [
        ...cercanasIncluye('Incluye Patitas Felices', 'clinicaPatitasId'),
        ...S.prueba('El radio por defecto es 10 km', 'pm.expect(json.meta.radioKm).to.equal(10);'),
      ],
    }),
    req({
      desc: 'Buscar clínicas cercanas a Cusco con el icono Scan (rayos X)',
      metodo: 'GET',
      ruta: `/public/clinicas/cercanas?${CUSCO}&radioKm=10&icono=Scan`,
      rol: null,
      status: 200,
      requiere: ['clinicaWasiId', 'clinicaPatitasId'],
      tests: [
        ...cercanasIncluye('Incluye Wasi Mascotas (tiene un servicio activo con ese icono)', 'clinicaWasiId'),
        ...cercanasNoIncluye('No incluye Patitas Felices (Lima)', 'clinicaPatitasId'),
      ],
    }),
    req({
      desc: 'Buscar clínicas cercanas a Lima con el icono Scan (ninguna lo ofrece)',
      metodo: 'GET',
      ruta: `/public/clinicas/cercanas?${LIMA}&radioKm=10&icono=Scan`,
      rol: null,
      status: 200,
      requiere: ['clinicaPatitasId'],
      nota: 'Patitas Felices está en el radio pero su catálogo no tiene un servicio activo con el icono Scan: el filtro la excluye.',
      tests: cercanasNoIncluye('No incluye Patitas Felices', 'clinicaPatitasId'),
    }),
    req({
      desc: 'Buscar clínicas cercanas con una latitud fuera de rango',
      metodo: 'GET',
      ruta: '/public/clinicas/cercanas?lat=100&lng=-77.0297',
      rol: null,
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['lat']),
    }),
    req({
      desc: 'Buscar clínicas cercanas con un radio mayor al máximo (50 km)',
      metodo: 'GET',
      ruta: `/public/clinicas/cercanas?${LIMA}&radioKm=51`,
      rol: null,
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['radioKm']),
    }),
    req({
      desc: 'Buscar clínicas cercanas con un icono que no existe',
      metodo: 'GET',
      ruta: `/public/clinicas/cercanas?${LIMA}&icono=Unicornio`,
      rol: null,
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['icono']),
    }),
    req({
      desc: 'Listar los veterinarios de Patitas Felices',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasId}}/veterinarios',
      rol: null,
      status: 200,
      requiere: ['vetPatitasId', 'vet2PatitasId'],
      tests: [
        ...S.listaIncluyeId('Incluye a la veterinaria 1', 'json.data', 'vetPatitasId'),
        ...S.listaIncluyeId('Incluye al veterinario 2', 'json.data', 'vet2PatitasId'),
        ...S.prueba(
          'Solo expone id y nombre (sin correo ni contraseña)',
          'pm.expect(json.data).to.be.an("array").that.is.not.empty;',
          'json.data.forEach(function (v) { pm.expect(Object.keys(v).sort()).to.eql(["id", "nombre"]); });'
        ),
      ],
    }),
    req({
      desc: 'Listar los veterinarios de Wasi Mascotas',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaWasiId}}/veterinarios',
      rol: null,
      status: 200,
      requiere: ['vetWasiId', 'vetPatitasId'],
      tests: [
        ...S.listaIncluyeId('Incluye a su veterinario', 'json.data', 'vetWasiId'),
        ...S.listaNoIncluyeId('No incluye al personal de otra clínica', 'json.data', 'vetPatitasId'),
      ],
    }),
    req({
      desc: 'Listar los veterinarios de una clínica que no existe',
      metodo: 'GET',
      ruta: '/public/clinicas/{{uuidInexistente}}/veterinarios',
      rol: null,
      ...CLINICA_404,
    }),
  ];
}

function carpetaMiClinica() {
  const COLORES_TEMPORALES = { colorPrimario: '#112233', colorSecundario: '#AABBCC' };
  return [
    req({
      desc: 'Ver mi clínica siendo administrador',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'adminPatitas',
      status: 200,
      requiere: ['clinicaPatitasId', 'clinicaPatitasSlug'],
      nota: 'Guarda el nombre y los colores originales: la carpeta los restaura al terminar (idempotencia).',
      tests: [
        ...S.prueba(
          'Es la clínica del token, ACTIVA, con coordenadas numéricas',
          'const c = json.data;',
          `pm.expect(c.id).to.equal(${V('clinicaPatitasId')});`,
          `pm.expect(c.slug).to.equal(${V('clinicaPatitasSlug')});`,
          'pm.expect(c.estado).to.equal("ACTIVA");',
          'pm.expect(c.latitud).to.be.a("number");',
          'pm.expect(c.longitud).to.be.a("number");',
          'pm.expect(c.colorPrimario).to.match(/^#[0-9A-Fa-f]{6}$/);',
          'pm.expect(c.colorSecundario).to.match(/^#[0-9A-Fa-f]{6}$/);'
        ),
        ...S.guardar('clinicaPatitasNombre', 'json.data.nombre'),
        ...S.guardar('colorPrimarioOriginal', 'json.data.colorPrimario'),
        ...S.guardar('colorSecundarioOriginal', 'json.data.colorSecundario'),
      ],
    }),
    req({
      desc: 'Ver mi clínica siendo veterinaria',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'vet1Patitas',
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: S.prueba('Es la clínica de la veterinaria', `pm.expect(json.data.id).to.equal(${V('clinicaPatitasId')});`),
    }),
    req({
      desc: 'Ver mi clínica siendo cliente',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'cliente',
      ...ROL_NO_PERMITIDO_403,
    }),
    req({
      desc: 'Ver mi clínica siendo superadministrador',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'superAdmin',
      ...ROL_NO_PERMITIDO_403,
    }),
    req({
      desc: 'Ver mi clínica sin token',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: null,
      status: 401,
      code: 'TOKEN_INVALIDO',
    }),
    req({
      desc: 'Cambiar los colores de la marca',
      metodo: 'PUT',
      ruta: '/clinicas/mia/marca',
      rol: 'adminPatitas',
      body: COLORES_TEMPORALES,
      status: 200,
      requiere: ['colorPrimarioOriginal', 'colorSecundarioOriginal', 'clinicaPatitasNombre', 'clinicaPatitasId'],
      nota: 'PUT parcial: solo cambia lo enviado. Los colores originales se restauran más abajo.',
      tests: S.prueba(
        'Cambian los colores y lo omitido (nombre) no se toca',
        'const c = json.data;',
        `pm.expect(c.id).to.equal(${V('clinicaPatitasId')});`,
        'pm.expect(c.colorPrimario).to.equal("#112233");',
        'pm.expect(c.colorSecundario).to.equal("#AABBCC");',
        `pm.expect(c.nombre).to.equal(${V('clinicaPatitasNombre')});`,
        'pm.expect(json.message).to.equal("Marca actualizada");'
      ),
    }),
    req({
      desc: 'La marca nueva se ve en el catálogo público',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasSlug}}',
      rol: null,
      status: 200,
      tests: S.prueba(
        'El catálogo público muestra los colores nuevos',
        'pm.expect(json.data.colorPrimario).to.equal("#112233");',
        'pm.expect(json.data.colorSecundario).to.equal("#AABBCC");'
      ),
    }),
    req({
      desc: 'La clínica de otra marca no se ve afectada',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'adminWasi',
      status: 200,
      requiere: ['clinicaWasiId'],
      tests: S.prueba(
        'Sigue siendo la clínica de Wasi y no tiene los colores de la prueba',
        `pm.expect(json.data.id).to.equal(${V('clinicaWasiId')});`,
        'pm.expect(json.data.colorPrimario).to.not.equal("#112233");',
        'pm.expect(json.data.colorSecundario).to.not.equal("#AABBCC");'
      ),
    }),
    req({
      desc: 'Cambiar la marca con un color inválido',
      metodo: 'PUT',
      ruta: '/clinicas/mia/marca',
      rol: 'adminPatitas',
      body: { colorPrimario: '#12345G' },
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['colorPrimario']),
    }),
    req({
      desc: 'Cambiar la marca con un logo que no es http(s)',
      metodo: 'PUT',
      ruta: '/clinicas/mia/marca',
      rol: 'adminPatitas',
      body: { logoUrl: 'javascript:alert(1)' },
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['logoUrl']),
    }),
    req({
      desc: 'Cambiar la marca con un cuerpo vacío',
      metodo: 'PUT',
      ruta: '/clinicas/mia/marca',
      rol: 'adminPatitas',
      body: {},
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['body']),
    }),
    req({
      desc: 'Cambiar la marca indicando clinicaId en el cuerpo',
      metodo: 'PUT',
      ruta: '/clinicas/mia/marca',
      rol: 'adminPatitas',
      body: { colorPrimario: '#445566', clinicaId: '{{clinicaWasiId}}' },
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: ['clinicaWasiId'],
      nota: 'El tenant sale del token: un administrador no puede tocar la marca de otra clínica.',
      tests: S.detallesIncluyen(['clinicaId']),
    }),
    req({
      desc: 'Cambiar la marca siendo veterinaria',
      metodo: 'PUT',
      ruta: '/clinicas/mia/marca',
      rol: 'vet1Patitas',
      body: COLORES_TEMPORALES,
      ...ROL_NO_PERMITIDO_403,
    }),
    req({
      desc: 'Restaurar los colores originales de la marca',
      metodo: 'PUT',
      ruta: '/clinicas/mia/marca',
      rol: 'adminPatitas',
      body: { colorPrimario: '{{colorPrimarioOriginal}}', colorSecundario: '{{colorSecundarioOriginal}}' },
      status: 200,
      nota: 'Deja la clínica del seed como estaba: la colección se puede ejecutar muchas veces sin acumular cambios.',
      tests: S.prueba(
        'Los colores vuelven a ser los originales',
        `pm.expect(json.data.colorPrimario).to.equal(${V('colorPrimarioOriginal')});`,
        `pm.expect(json.data.colorSecundario).to.equal(${V('colorSecundarioOriginal')});`
      ),
    }),
    req({
      desc: 'El catálogo público vuelve a mostrar los colores originales',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasSlug}}',
      rol: null,
      status: 200,
      requiere: ['colorPrimarioOriginal', 'colorSecundarioOriginal'],
      tests: S.prueba(
        'Colores restaurados',
        `pm.expect(json.data.colorPrimario).to.equal(${V('colorPrimarioOriginal')});`,
        `pm.expect(json.data.colorSecundario).to.equal(${V('colorSecundarioOriginal')});`
      ),
    }),
  ];
}

function carpetaSuperAdmin() {
  const suspender = { estado: 'SUSPENDIDA' };
  return [
    req({
      desc: 'Listar todas las clínicas',
      metodo: 'GET',
      ruta: '/clinicas',
      rol: 'superAdmin',
      status: 200,
      requiere: ['clinicaPatitasId', 'clinicaWasiId'],
      nota: 'Sin paginación: devuelve todas y meta.total las cuenta.',
      tests: [
        ...S.listaIncluyeId('Incluye Patitas Felices', 'json.data', 'clinicaPatitasId'),
        ...S.listaIncluyeId('Incluye Wasi Mascotas', 'json.data', 'clinicaWasiId'),
        ...S.prueba(
          'Cada clínica trae su estado y coordenadas numéricas, y meta.total las cuenta',
          'json.data.forEach(function (c) {',
          '  pm.expect(["ACTIVA", "SUSPENDIDA"]).to.include(c.estado);',
          '  pm.expect(c.latitud).to.be.a("number");',
          '  pm.expect(c.longitud).to.be.a("number");',
          '});',
          'pm.expect(json.meta.total).to.equal(json.data.length);'
        ),
      ],
    }),
    req({
      desc: 'Listar solo las clínicas suspendidas',
      metodo: 'GET',
      ruta: '/clinicas?estado=SUSPENDIDA',
      rol: 'superAdmin',
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: [
        ...S.listaNoIncluyeId('No incluye Patitas Felices (activa)', 'json.data', 'clinicaPatitasId'),
        ...S.prueba(
          'Todas están SUSPENDIDA',
          'pm.expect(json.data.every(function (c) { return c.estado === "SUSPENDIDA"; })).to.equal(true);'
        ),
      ],
    }),
    req({
      desc: 'Listar clínicas con un estado inválido',
      metodo: 'GET',
      ruta: '/clinicas?estado=BORRADA',
      rol: 'superAdmin',
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['estado']),
    }),
    req({
      desc: 'Listar clínicas siendo administrador de clínica',
      metodo: 'GET',
      ruta: '/clinicas',
      rol: 'adminPatitas',
      ...ROL_NO_PERMITIDO_403,
    }),
    req({
      desc: 'Crear una clínica siendo administrador de clínica',
      metodo: 'POST',
      ruta: '/clinicas',
      rol: 'adminPatitas',
      body: cuerpoClinica(),
      ...ROL_NO_PERMITIDO_403,
    }),
    req({
      desc: 'Suspender una clínica siendo administrador de clínica',
      metodo: 'PATCH',
      ruta: '/clinicas/{{clinicaWasiId}}/estado',
      rol: 'adminPatitas',
      body: suspender,
      requiere: ['clinicaWasiId'],
      ...ROL_NO_PERMITIDO_403,
    }),
    req({
      desc: 'Crear una clínica con su administrador inicial',
      metodo: 'POST',
      ruta: '/clinicas',
      rol: 'superAdmin',
      body: cuerpoClinica(),
      status: 201,
      nota:
        'Crea una clínica en Arequipa y su administrador en una sola transacción. La carpeta termina SUSPENDIENDO la clínica para que no aparezca en búsquedas posteriores.',
      tests: [
        ...S.prueba(
          'Clínica ACTIVA con el slug pedido y su administrador sin contraseña',
          'const c = json.data.clinica;',
          'const a = json.data.admin;',
          `pm.expect(c.slug).to.equal(${V('slugClinicaNueva')});`,
          'pm.expect(c.estado).to.equal("ACTIVA");',
          'pm.expect(c.latitud).to.be.a("number").and.closeTo(-16.3989, 0.0001);',
          'pm.expect(c.longitud).to.be.a("number").and.closeTo(-71.535, 0.0001);',
          'pm.expect(a.rol).to.equal("ADMIN_CLINICA");',
          'pm.expect(a.clinicaId).to.equal(c.id);',
          `pm.expect(a.email).to.equal(${V('emailAdminNuevo')});`,
          'pm.expect(a).to.not.have.property("password");',
          'pm.expect(json.message).to.equal("Clínica creada");'
        ),
        ...S.guardar('clinicaNuevaId', 'json.data.clinica.id'),
      ],
    }),
    req({
      desc: 'Crear una clínica con un slug que ya existe',
      metodo: 'POST',
      ruta: '/clinicas',
      rol: 'superAdmin',
      body: cuerpoClinica({ adminEmail: 'otro.{{runId}}@postman.test' }),
      status: 409,
      code: 'SLUG_DUPLICADO',
      requiere: ['clinicaNuevaId'],
    }),
    req({
      desc: 'Crear una clínica con un slug reservado',
      metodo: 'POST',
      ruta: '/clinicas',
      rol: 'superAdmin',
      body: cuerpoClinica({ slug: 'cercanas', adminEmail: 'reservado.{{runId}}@postman.test' }),
      status: 422,
      code: 'SLUG_RESERVADO',
    }),
    req({
      desc: 'Crear una clínica con el correo de un usuario que ya existe',
      metodo: 'POST',
      ruta: '/clinicas',
      rol: 'superAdmin',
      body: cuerpoClinica({ slug: '{{slugClinicaNueva}}-correo', adminEmail: '{{emailAdminPatitas}}' }),
      status: 409,
      code: 'EMAIL_DUPLICADO',
    }),
    req({
      desc: 'Crear una clínica con datos inválidos',
      metodo: 'POST',
      ruta: '/clinicas',
      rol: 'superAdmin',
      body: { nombre: 'A', latitud: 100, adminEmail: 'no-es-email', adminPassword: '123' },
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['nombre', 'direccion', 'latitud', 'longitud', 'adminNombre', 'adminEmail', 'adminPassword']),
    }),
    req({
      desc: 'Iniciar sesión como el administrador de la clínica nueva',
      metodo: 'POST',
      ruta: '/auth/login',
      rol: null,
      body: { email: '{{emailAdminNuevo}}', password: '{{passwordSeed}}' },
      status: 200,
      requiere: ['clinicaNuevaId'],
      tests: [
        ...S.prueba(
          'Devuelve un JWT y un ADMIN_CLINICA de la clínica recién creada',
          `pm.expect(json.data.token, "token").to.match(${REGEX_JWT});`,
          'pm.expect(json.data.usuario.rol).to.equal("ADMIN_CLINICA");',
          `pm.expect(json.data.usuario.email).to.equal(${V('emailAdminNuevo')});`,
          `pm.expect(json.data.usuario.clinicaId).to.equal(${V('clinicaNuevaId')});`,
          'pm.expect(json.data.usuario).to.not.have.property("password");'
        ),
        ...S.guardar(ROLES.adminNuevo.token, 'json.data.token'),
      ],
    }),
    req({
      desc: 'El administrador nuevo ve su propia clínica',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'adminNuevo',
      status: 200,
      requiere: ['clinicaNuevaId', 'slugClinicaNueva'],
      tests: S.prueba(
        'Es la clínica creada, ACTIVA',
        `pm.expect(json.data.id).to.equal(${V('clinicaNuevaId')});`,
        `pm.expect(json.data.slug).to.equal(${V('slugClinicaNueva')});`,
        'pm.expect(json.data.estado).to.equal("ACTIVA");'
      ),
    }),
    req({
      desc: 'La clínica nueva ya está en el catálogo público',
      metodo: 'GET',
      ruta: '/public/clinicas/{{slugClinicaNueva}}',
      rol: null,
      status: 200,
      requiere: ['clinicaNuevaId'],
      tests: S.prueba('Es la clínica creada', `pm.expect(json.data.id).to.equal(${V('clinicaNuevaId')});`),
    }),
    req({
      desc: 'Buscar clínicas cercanas a Arequipa con la clínica nueva activa',
      metodo: 'GET',
      ruta: `/public/clinicas/cercanas?${AREQUIPA}&radioKm=5`,
      rol: null,
      status: 200,
      requiere: ['clinicaNuevaId'],
      tests: [
        ...cercanasIncluye('Aparece la clínica nueva', 'clinicaNuevaId'),
        ...S.prueba(
          'Está en el punto de búsqueda (distancia casi 0)',
          `const c = json.data.find(function (x) { return x.id === ${V('clinicaNuevaId')}; });`,
          'pm.expect(c.distanciaKm).to.be.a("number").and.below(0.1);'
        ),
      ],
    }),
    req({
      desc: 'Suspender la clínica nueva',
      metodo: 'PATCH',
      ruta: '/clinicas/{{clinicaNuevaId}}/estado',
      rol: 'superAdmin',
      body: suspender,
      status: 200,
      nota: 'Se queda SUSPENDIDA al terminar la colección: así no contamina las búsquedas de las siguientes ejecuciones.',
      tests: S.prueba(
        'Queda SUSPENDIDA y el mensaje lo confirma',
        `pm.expect(json.data.id).to.equal(${V('clinicaNuevaId')});`,
        'pm.expect(json.data.estado).to.equal("SUSPENDIDA");',
        'pm.expect(json.message).to.equal("Clínica suspendida");'
      ),
    }),
    req({
      desc: 'La clínica suspendida desaparece del catálogo público',
      metodo: 'GET',
      ruta: '/public/clinicas/{{slugClinicaNueva}}',
      rol: null,
      requiere: ['clinicaNuevaId'],
      ...CLINICA_404,
    }),
    req({
      desc: 'La clínica suspendida deja de aparecer entre las cercanas',
      metodo: 'GET',
      ruta: `/public/clinicas/cercanas?${AREQUIPA}&radioKm=5`,
      rol: null,
      status: 200,
      requiere: ['clinicaNuevaId'],
      tests: cercanasNoIncluye('Ya no aparece la clínica suspendida', 'clinicaNuevaId'),
    }),
    req({
      desc: 'La clínica suspendida no muestra sus veterinarios',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaNuevaId}}/veterinarios',
      rol: null,
      ...CLINICA_404,
    }),
    req({
      desc: 'Su administrador ya no puede iniciar sesión',
      metodo: 'POST',
      ruta: '/auth/login',
      rol: null,
      body: { email: '{{emailAdminNuevo}}', password: '{{passwordSeed}}' },
      requiere: ['clinicaNuevaId'],
      ...CLINICA_SUSPENDIDA_403,
    }),
    req({
      desc: 'Su token anterior tampoco sirve (la suspensión es inmediata)',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'adminNuevo',
      ...CLINICA_SUSPENDIDA_403,
    }),
    req({
      desc: 'Suspender una clínica que no existe',
      metodo: 'PATCH',
      ruta: '/clinicas/{{uuidInexistente}}/estado',
      rol: 'superAdmin',
      body: suspender,
      ...CLINICA_404,
    }),
    req({
      desc: 'Cambiar el estado de una clínica con un valor inválido',
      metodo: 'PATCH',
      ruta: '/clinicas/{{clinicaNuevaId}}/estado',
      rol: 'superAdmin',
      body: { estado: 'BORRADA' },
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['estado']),
    }),
  ];
}

// ---------------------------------------------------------------------------
// Veterinarios (equipo), cambio de contraseña e historia clínica (carpetas 12 y 13)
// ---------------------------------------------------------------------------

const VET_404 = { status: 404, code: 'VETERINARIO_NO_ENCONTRADO' };
const CITA_404_LECTURA = { status: 404, code: 'CITA_NO_ENCONTRADA' };
const HISTORIA_404 = { status: 404, code: 'HISTORIA_NO_ENCONTRADA' };
const TOKEN_INVALIDO_401 = { status: 401, code: 'TOKEN_INVALIDO' };
const NO_ES_VETERINARIO_403 = { status: 403, code: 'NO_ES_VETERINARIO_ASIGNADO' };
const HISTORIA_NO_PERMITIDA_422 = { status: 422, code: 'HISTORIA_NO_PERMITIDA' };

// Contraseña que fija el veterinario nuevo al cambiarla (carpeta 12; solo existe en la base de la prueba).
const PASSWORD_NUEVA_VET = 'NuevaClave2026';

const CAMPOS_VETERINARIO = '["activo", "clinicaId", "createdAt", "email", "id", "nombre", "rol", "telefono", "updatedAt"]';
const CAMPOS_HISTORIA = '["citaId", "createdAt", "diagnostico", "editableHasta", "id", "observaciones", "receta", "updatedAt"]';
const CAMPOS_ENTRADA_HISTORIAL =
  '["cita", "citaId", "createdAt", "diagnostico", "editableHasta", "id", "observaciones", "receta", "updatedAt"]';
const CAMPOS_CITA_HISTORIAL = '["clinica", "estado", "fechaHora", "id", "servicio", "veterinario"]';

/** Cuerpo de POST/PUT /veterinarios. */
const cuerpoVeterinario = (sobre = {}) => ({
  nombre: 'Vet Postman {{runId}}',
  email: '{{emailVetNuevo}}',
  password: '{{passwordSeed}}',
  telefono: '+51 999 000 111',
  ...sobre,
});

/** Cuerpo de POST/PUT /citas/{id}/historia. */
const cuerpoHistoria = (sobre = {}) => ({
  diagnostico: 'Gastroenteritis leve',
  receta: 'Dieta blanda y suero oral',
  observaciones: 'Control en 7 días',
  ...sobre,
});

/** Asserts de un veterinario devuelto por la API (forma pública, sin contraseña, de Patitas Felices). */
const esVeterinarioDePatitas = (titulo, extra = []) =>
  S.prueba(
    titulo,
    'const v = json.data;',
    `pm.expect(Object.keys(v).sort()).to.eql(${CAMPOS_VETERINARIO});`,
    'pm.expect(v).to.not.have.property("password");',
    'pm.expect(v.rol).to.equal("VETERINARIO");',
    `pm.expect(v.clinicaId).to.equal(${V('clinicaPatitasId')});`,
    ...extra
  );

function carpetaVeterinarios() {
  const estado = (valor, extra = {}) => ({ estado: valor, ...extra });
  const activo = (valor) => ({ activo: valor });
  const loginNuevo = (desc, password, extra) =>
    req({ desc, metodo: 'POST', ruta: '/auth/login', rol: null, body: { email: '{{emailVetNuevo}}', password }, ...extra });
  const clinicaPatitas = { nombre: 'Patitas Felices', variable: 'clinicaPatitasId' };

  return [
    req({
      desc: 'Listar el equipo de veterinarios de Patitas Felices',
      metodo: 'GET',
      ruta: '/veterinarios',
      rol: 'adminPatitas',
      status: 200,
      requiere: ['clinicaPatitasId', 'vetPatitasId', 'vet2PatitasId'],
      nota: 'Incluye activos e inactivos, sin paginación. No se asume cuántos veterinarios más haya en la base de datos.',
      tests: [
        ...S.listaIncluyeId('Incluye a la veterinaria 1', 'json.data', 'vetPatitasId'),
        ...S.listaIncluyeId('Incluye al veterinario 2', 'json.data', 'vet2PatitasId'),
        ...S.prueba(
          'Todos son veterinarios de su clínica, con los 9 campos públicos y sin contraseña',
          'pm.expect(json.data).to.be.an("array").that.is.not.empty;',
          'json.data.forEach(function (v) {',
          `  pm.expect(Object.keys(v).sort()).to.eql(${CAMPOS_VETERINARIO});`,
          '  pm.expect(v).to.not.have.property("password");',
          '  pm.expect(v.rol).to.equal("VETERINARIO");',
          `  pm.expect(v.clinicaId).to.equal(${V('clinicaPatitasId')});`,
          '});',
          'pm.expect(json.meta.total).to.equal(json.data.length);',
          'pm.expect(json.message).to.equal("Veterinarios obtenidos");'
        ),
      ],
    }),
    req({
      desc: 'Ver un veterinario de otra clínica',
      metodo: 'GET',
      ruta: '/veterinarios/{{vetPatitasId}}',
      rol: 'adminWasi',
      ...VET_404,
      nota: 'Un veterinario de otra clínica responde 404 (nunca 403): no se revela que existe.',
    }),
    req({ desc: 'Listar el equipo siendo veterinaria', metodo: 'GET', ruta: '/veterinarios', rol: 'vet1Patitas', ...ROL_NO_PERMITIDO_403 }),
    req({ desc: 'Listar el equipo siendo cliente', metodo: 'GET', ruta: '/veterinarios', rol: 'cliente', ...ROL_NO_PERMITIDO_403 }),
    req({ desc: 'Listar el equipo sin token', metodo: 'GET', ruta: '/veterinarios', rol: null, ...TOKEN_INVALIDO_401 }),
    req({
      desc: 'Dar de alta un veterinario',
      metodo: 'POST',
      ruta: '/veterinarios',
      rol: 'adminPatitas',
      body: cuerpoVeterinario(),
      status: 201,
      requiere: ['clinicaPatitasId'],
      nota: 'El rol (VETERINARIO) y la clínica salen siempre del token del administrador, nunca del cuerpo. El veterinario queda inactivo al final de la carpeta.',
      tests: [
        ...esVeterinarioDePatitas('Queda activo, en la clínica del token, sin contraseña y con los datos enviados', [
          `pm.expect(v.nombre).to.equal(\`Vet Postman \${${V('runId')}}\`);`,
          `pm.expect(v.email).to.equal(${V('emailVetNuevo')});`,
          'pm.expect(v.telefono).to.equal("+51 999 000 111");',
          'pm.expect(v.activo).to.equal(true);',
          'pm.expect(json.message).to.equal("Veterinario creado");',
        ]),
        ...S.guardar('veterinarioNuevoId', 'json.data.id'),
      ],
    }),
    req({
      desc: 'Dar de alta un veterinario siendo veterinaria',
      metodo: 'POST',
      ruta: '/veterinarios',
      rol: 'vet1Patitas',
      body: cuerpoVeterinario({ email: 'intruso.{{runId}}@postman.test' }),
      ...ROL_NO_PERMITIDO_403,
    }),
    req({
      desc: 'Dar de alta un veterinario con un correo que ya existe',
      metodo: 'POST',
      ruta: '/veterinarios',
      rol: 'adminPatitas',
      body: cuerpoVeterinario(),
      status: 409,
      code: 'EMAIL_DUPLICADO',
      requiere: ['veterinarioNuevoId'],
    }),
    req({
      desc: 'Dar de alta un veterinario con datos inválidos y un rol en el cuerpo',
      metodo: 'POST',
      ruta: '/veterinarios',
      rol: 'adminPatitas',
      body: cuerpoVeterinario({ nombre: 'A', email: 'no-es-email', password: '1234567', rol: 'ADMIN_CLINICA' }),
      status: 400,
      code: 'VALIDATION_ERROR',
      nota: 'El esquema es estricto: el rol es siempre VETERINARIO, no se elige en el cuerpo.',
      tests: S.detallesIncluyen(['nombre', 'email', 'password', 'rol']),
    }),
    req({
      desc: 'Dar de alta un veterinario indicando clinicaId en el cuerpo',
      metodo: 'POST',
      ruta: '/veterinarios',
      rol: 'adminPatitas',
      body: cuerpoVeterinario({ email: 'otra.{{runId}}@postman.test', clinicaId: '{{clinicaWasiId}}' }),
      status: 400,
      code: 'VALIDATION_ERROR',
      nota: 'El tenant sale del token: un administrador no puede dar de alta personal en otra clínica.',
      tests: S.detallesIncluyen(['clinicaId']),
    }),
    req({
      desc: 'El veterinario nuevo aparece en el catálogo público de su clínica',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasId}}/veterinarios',
      rol: null,
      status: 200,
      requiere: ['veterinarioNuevoId'],
      tests: S.listaIncluyeId('El catálogo público incluye al veterinario activo recién creado', 'json.data', 'veterinarioNuevoId'),
    }),
    req({
      desc: 'Ver el veterinario creado',
      metodo: 'GET',
      ruta: '/veterinarios/{{veterinarioNuevoId}}',
      rol: 'adminPatitas',
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: esVeterinarioDePatitas('Es el veterinario pedido', [
        `pm.expect(v.id).to.equal(${V('veterinarioNuevoId')});`,
        'pm.expect(json.message).to.equal("Veterinario obtenido");',
      ]),
    }),
    req({
      desc: 'Ver el veterinario creado siendo administrador de otra clínica',
      metodo: 'GET',
      ruta: '/veterinarios/{{veterinarioNuevoId}}',
      rol: 'adminWasi',
      ...VET_404,
    }),
    req({
      desc: 'Modificar el veterinario creado siendo administrador de otra clínica',
      metodo: 'PUT',
      ruta: '/veterinarios/{{veterinarioNuevoId}}',
      rol: 'adminWasi',
      body: cuerpoVeterinario({ nombre: 'Robado {{runId}}' }),
      ...VET_404,
    }),
    req({
      desc: 'Desactivar el veterinario creado siendo administrador de otra clínica',
      metodo: 'PATCH',
      ruta: '/veterinarios/{{veterinarioNuevoId}}/estado',
      rol: 'adminWasi',
      body: activo(false),
      ...VET_404,
    }),
    req({
      desc: 'Ver un veterinario con id que no es UUID',
      metodo: 'GET',
      ruta: '/veterinarios/no-es-uuid',
      rol: 'adminPatitas',
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['id']),
    }),
    req({
      desc: 'Ver el id del administrador de la clínica como si fuera un veterinario',
      metodo: 'GET',
      ruta: '/veterinarios/{{adminPatitasId}}',
      rol: 'adminPatitas',
      ...VET_404,
      nota: 'Solo existen como veterinarios los usuarios con rol VETERINARIO de la clínica: un administrador (aunque sea de la misma clínica) responde 404.',
    }),
    req({
      desc: 'Ver el id de un cliente como si fuera un veterinario',
      metodo: 'GET',
      ruta: '/veterinarios/{{clienteId}}',
      rol: 'adminPatitas',
      ...VET_404,
      nota: 'Un cliente tampoco es un veterinario de la clínica: 404.',
    }),
    req({
      desc: 'Desactivar a un veterinario siendo veterinaria',
      metodo: 'PATCH',
      ruta: '/veterinarios/{{vet2PatitasId}}/estado',
      rol: 'vet1Patitas',
      body: activo(false),
      ...ROL_NO_PERMITIDO_403,
    }),
    req({
      desc: 'Reemplazar el veterinario (PUT sin teléfono ni contraseña)',
      metodo: 'PUT',
      ruta: '/veterinarios/{{veterinarioNuevoId}}',
      rol: 'adminPatitas',
      body: { nombre: 'Vet Postman {{runId}} (editado)', email: '{{emailVetNuevo}}' },
      status: 200,
      requiere: ['clinicaPatitasId'],
      nota: 'PUT reemplaza: el teléfono omitido queda en null. La contraseña es opcional: si se omite, no cambia.',
      tests: esVeterinarioDePatitas('Cambia el nombre, el teléfono omitido queda en null y sigue activo', [
        `pm.expect(v.id).to.equal(${V('veterinarioNuevoId')});`,
        `pm.expect(v.nombre).to.equal(\`Vet Postman \${${V('runId')}} (editado)\`);`,
        'pm.expect(v.telefono).to.equal(null);',
        'pm.expect(v.activo).to.equal(true);',
        'pm.expect(json.message).to.equal("Veterinario actualizado");',
      ]),
    }),
    req({
      desc: 'Reemplazar el veterinario con el correo de otro usuario',
      metodo: 'PUT',
      ruta: '/veterinarios/{{veterinarioNuevoId}}',
      rol: 'adminPatitas',
      body: { nombre: 'Vet Postman {{runId}}', email: '{{emailAdminPatitas}}' },
      status: 409,
      code: 'EMAIL_DUPLICADO',
    }),
    req({
      desc: 'Reemplazar el veterinario con una contraseña demasiado corta',
      metodo: 'PUT',
      ruta: '/veterinarios/{{veterinarioNuevoId}}',
      rol: 'adminPatitas',
      body: { nombre: 'Vet Postman {{runId}}', email: '{{emailVetNuevo}}', password: '123' },
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['password']),
    }),
    req({
      desc: 'Iniciar sesión como el veterinario nuevo',
      metodo: 'POST',
      ruta: '/auth/login',
      rol: null,
      body: login(ROLES.vetNuevo.email),
      status: 200,
      requiere: ['clinicaPatitasId', 'veterinarioNuevoId'],
      nota: 'La contraseña inicial es la que eligió el administrador: el PUT sin contraseña no la cambió.',
      tests: [
        ...testsLogin({
          rol: 'VETERINARIO',
          emailVar: ROLES.vetNuevo.email,
          tokenVar: ROLES.vetNuevo.token,
          clinica: clinicaPatitas,
        }),
        ...S.prueba('Es el veterinario dado de alta', `pm.expect(json.data.usuario.id).to.equal(${V('veterinarioNuevoId')});`),
      ],
    }),
    req({
      desc: 'Cambiar la contraseña con una contraseña actual incorrecta',
      metodo: 'PATCH',
      ruta: '/auth/password',
      rol: 'vetNuevo',
      body: { passwordActual: 'Incorrecta999', passwordNueva: PASSWORD_NUEVA_VET },
      status: 400,
      code: 'VALIDATION_ERROR',
      nota: 'Es un 400 y no un 401 a propósito: el frontend cierra la sesión ante cualquier 401.',
      tests: S.detallesIncluyen(['passwordActual']),
    }),
    req({
      desc: 'Cambiar la contraseña por la misma que ya tiene',
      metodo: 'PATCH',
      ruta: '/auth/password',
      rol: 'vetNuevo',
      body: { passwordActual: '{{passwordSeed}}', passwordNueva: '{{passwordSeed}}' },
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['passwordNueva']),
    }),
    req({
      desc: 'Cambiar la contraseña por una de menos de 8 caracteres',
      metodo: 'PATCH',
      ruta: '/auth/password',
      rol: 'vetNuevo',
      body: { passwordActual: '{{passwordSeed}}', passwordNueva: '1234567' },
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['passwordNueva']),
    }),
    req({
      desc: 'Cambiar la contraseña sin token',
      metodo: 'PATCH',
      ruta: '/auth/password',
      rol: null,
      body: { passwordActual: '{{passwordSeed}}', passwordNueva: PASSWORD_NUEVA_VET },
      ...TOKEN_INVALIDO_401,
    }),
    req({
      desc: 'Cambiar la contraseña',
      metodo: 'PATCH',
      ruta: '/auth/password',
      rol: 'vetNuevo',
      body: { passwordActual: '{{passwordSeed}}', passwordNueva: PASSWORD_NUEVA_VET },
      status: 200,
      tests: S.prueba(
        'Responde con el perfil del usuario (sin contraseña) y el mensaje de confirmación',
        `pm.expect(json.data.id).to.equal(${V('veterinarioNuevoId')});`,
        'pm.expect(json.data.rol).to.equal("VETERINARIO");',
        'pm.expect(json.data).to.not.have.property("password");',
        'pm.expect(json.message).to.equal("Contraseña actualizada");'
      ),
    }),
    loginNuevo('Iniciar sesión con la contraseña anterior', '{{passwordSeed}}', { status: 401, code: 'CREDENCIALES_INVALIDAS' }),
    req({
      desc: 'Iniciar sesión con la contraseña nueva',
      metodo: 'POST',
      ruta: '/auth/login',
      rol: null,
      body: { email: '{{emailVetNuevo}}', password: PASSWORD_NUEVA_VET },
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: testsLogin({
        rol: 'VETERINARIO',
        emailVar: ROLES.vetNuevo.email,
        tokenVar: ROLES.vetNuevo.token,
        clinica: clinicaPatitas,
      }),
    }),
    req({
      desc: 'Listar los servicios activos de Patitas Felices (guarda Consulta general)',
      metodo: 'GET',
      ruta: '/servicios?activo=true',
      rol: 'adminPatitas',
      status: 200,
      nota: 'El servicio de la pasada ya quedó inactivo al final de 06b: las carpetas 12 y 13 reservan con "Consulta general" del seed (30 minutos).',
      tests: [
        ...S.prueba(
          'Todos están activos y está "Consulta general"',
          'pm.expect(json.data.every(function (s) { return s.activo === true; })).to.equal(true);',
          'pm.expect(json.data.some(function (s) { return s.nombre === "Consulta general"; })).to.equal(true);'
        ),
        ...S.guardar('servicioConsultaId', '(json.data.find(function (s) { return s.nombre === "Consulta general"; }) || {}).id'),
      ],
    }),
    req({
      desc: 'Reservar una cita con el veterinario nuevo',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: cuerpoCita({
        veterinarioId: '{{veterinarioNuevoId}}',
        mascotaId: '{{mascotaId}}',
        servicioId: '{{servicioConsultaId}}',
        fechaHora: '{{fechaCitaVetNuevo}}',
        motivo: 'Cita con el veterinario nuevo (Postman)',
      }),
      status: 201,
      tests: [
        ...S.prueba(
          'Queda PENDIENTE con el veterinario nuevo',
          'pm.expect(json.data.estado).to.equal("PENDIENTE");',
          `pm.expect(json.data.veterinarioId).to.equal(${V('veterinarioNuevoId')});`
        ),
        ...S.guardar('citaVetNuevoId', 'json.data.id'),
      ],
    }),
    req({
      desc: 'Desactivar al veterinario con una cita pendiente',
      metodo: 'PATCH',
      ruta: '/veterinarios/{{veterinarioNuevoId}}/estado',
      rol: 'adminPatitas',
      body: activo(false),
      status: 409,
      code: 'VETERINARIO_CON_CITAS_PENDIENTES',
      requiere: ['citaVetNuevoId'],
      nota: 'Un veterinario con citas PENDIENTE, CONFIRMADA o EN_CURSO no se puede desactivar: hay que cancelarlas o reasignarlas antes.',
      tests: S.prueba(
        'El detalle informa cuántas citas tiene pendientes',
        'pm.expect(json.error.details && json.error.details.citasPendientes, "error.details.citasPendientes").to.equal(1);'
      ),
    }),
    req({
      desc: 'Cancelar la cita del veterinario nuevo',
      metodo: 'PATCH',
      ruta: '/citas/{{citaVetNuevoId}}/estado',
      rol: 'cliente',
      body: estado('CANCELADA', { motivoCancelacion: 'Limpieza de Postman' }),
      status: 200,
      tests: S.prueba('Queda CANCELADA', 'pm.expect(json.data.estado).to.equal("CANCELADA");'),
    }),
    req({
      desc: 'Desactivar al veterinario sin citas pendientes',
      metodo: 'PATCH',
      ruta: '/veterinarios/{{veterinarioNuevoId}}/estado',
      rol: 'adminPatitas',
      body: activo(false),
      status: 200,
      tests: S.prueba(
        'Queda inactivo (baja lógica) y el mensaje lo confirma',
        `pm.expect(json.data.id).to.equal(${V('veterinarioNuevoId')});`,
        'pm.expect(json.data.activo).to.equal(false);',
        'pm.expect(json.data).to.not.have.property("password");',
        'pm.expect(json.message).to.equal("Veterinario desactivado");'
      ),
    }),
    req({
      desc: 'Repetir la desactivación (mismo estado)',
      metodo: 'PATCH',
      ruta: '/veterinarios/{{veterinarioNuevoId}}/estado',
      rol: 'adminPatitas',
      body: activo(false),
      status: 200,
      tests: S.prueba('Sigue inactivo: repetir el mismo estado no es un error', 'pm.expect(json.data.activo).to.equal(false);'),
    }),
    req({
      desc: 'Reactivar al veterinario',
      metodo: 'PATCH',
      ruta: '/veterinarios/{{veterinarioNuevoId}}/estado',
      rol: 'adminPatitas',
      body: activo(true),
      status: 200,
      tests: S.prueba(
        'Queda activo y el mensaje lo confirma',
        'pm.expect(json.data.activo).to.equal(true);',
        'pm.expect(json.message).to.equal("Veterinario activado");'
      ),
    }),
    req({
      desc: 'Desactivar al veterinario otra vez (queda inactivo al terminar)',
      metodo: 'PATCH',
      ruta: '/veterinarios/{{veterinarioNuevoId}}/estado',
      rol: 'adminPatitas',
      body: activo(false),
      status: 200,
      nota: 'El veterinario de cada pasada se queda INACTIVO: no aparece en el catálogo público ni se puede reservar con él.',
      tests: S.prueba('Queda inactivo', 'pm.expect(json.data.activo).to.equal(false);'),
    }),
    loginNuevo('El veterinario inactivo no puede iniciar sesión', PASSWORD_NUEVA_VET, { status: 403, code: 'USUARIO_INACTIVO' }),
    req({
      desc: 'El token anterior del veterinario inactivo deja de servir',
      metodo: 'GET',
      ruta: '/auth/me',
      rol: 'vetNuevo',
      status: 401,
      code: 'USUARIO_INACTIVO',
    }),
    req({
      desc: 'El veterinario inactivo desaparece del catálogo público',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasId}}/veterinarios',
      rol: null,
      status: 200,
      requiere: ['veterinarioNuevoId', 'vetPatitasId'],
      tests: [
        ...S.listaNoIncluyeId('No incluye al veterinario inactivo', 'json.data', 'veterinarioNuevoId'),
        ...S.listaIncluyeId('Sigue incluyendo a la veterinaria 1', 'json.data', 'vetPatitasId'),
      ],
    }),
    req({
      desc: 'Reservar con el veterinario inactivo',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: cuerpoCita({
        veterinarioId: '{{veterinarioNuevoId}}',
        mascotaId: '{{mascotaId}}',
        servicioId: '{{servicioConsultaId}}',
        fechaHora: '{{fechaCitaVetNuevo}}',
      }),
      status: 422,
      code: 'VETERINARIO_INVALIDO',
    }),
    req({
      desc: 'El administrador sigue viendo al veterinario inactivo en su equipo',
      metodo: 'GET',
      ruta: '/veterinarios',
      rol: 'adminPatitas',
      status: 200,
      requiere: ['veterinarioNuevoId'],
      tests: [
        ...S.listaIncluyeId('El listado del equipo incluye al veterinario inactivo', 'json.data', 'veterinarioNuevoId'),
        ...S.prueba(
          'Aparece como inactivo',
          `const v = json.data.find(function (x) { return x.id === ${V('veterinarioNuevoId')}; });`,
          'pm.expect(v.activo).to.equal(false);'
        ),
      ],
    }),
  ];
}

function carpetaHistoria() {
  const estado = (valor) => ({ estado: valor });
  const requiereFirulais = ['vetPatitasId', 'clinicaPatitasId', 'mascotaId'];
  const historial = (desc, rol, status, tests, extra = {}) =>
    req({ desc, metodo: 'GET', ruta: '/mascotas/{{mascotaId}}/historial', rol, status, tests, ...extra });
  const verHistoria = (desc, rol, tests) =>
    req({ desc, metodo: 'GET', ruta: '/citas/{{citaHistoriaId}}/historia', rol, status: 200, tests });
  const historiaDeLaCita = (titulo, extra = []) =>
    S.prueba(
      titulo,
      'const h = json.data;',
      `pm.expect(h.citaId).to.equal(${V('citaHistoriaId')});`,
      `pm.expect(Object.keys(h).sort()).to.eql(${CAMPOS_HISTORIA});`,
      ...extra
    );
  const entradaDeLaCita = (titulo) =>
    S.prueba(
      titulo,
      `const e = json.data.find(function (x) { return x.citaId === ${V('citaHistoriaId')}; });`,
      'pm.expect(e, "el historial no incluye la historia de esta pasada").to.be.an("object");',
      `pm.expect(Object.keys(e).sort()).to.eql(${CAMPOS_ENTRADA_HISTORIAL});`,
      `pm.expect(Object.keys(e.cita).sort()).to.eql(${CAMPOS_CITA_HISTORIAL});`,
      `pm.expect(e.cita.id).to.equal(${V('citaHistoriaId')});`,
      'pm.expect(e.cita.estado).to.equal("COMPLETADA");',
      `pm.expect(e.cita.veterinario.id).to.equal(${V('vetPatitasId')});`,
      `pm.expect(e.cita.clinica.id).to.equal(${V('clinicaPatitasId')});`,
      'pm.expect(e.diagnostico).to.equal("Gastroenteritis leve (revisado)");',
      'pm.expect(json.meta.total).to.equal(json.data.length);',
      'pm.expect(json.message).to.equal("Historial clínico obtenido");'
    );
  const ordenDescendente = S.prueba(
    'Las entradas van de la cita más reciente a la más antigua',
    'const fechas = json.data.map(function (x) { return new Date(x.cita.fechaHora).getTime(); });',
    'pm.expect(fechas).to.eql(fechas.slice().sort(function (a, b) { return b - a; }));'
  );

  return [
    req({
      desc: 'Reservar la cita para la historia clínica (presencial)',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: cuerpoCita({
        mascotaId: '{{mascotaId}}',
        servicioId: '{{servicioConsultaId}}',
        fechaHora: '{{fechaCitaH}}',
        motivo: 'Consulta con historia clínica (Postman)',
      }),
      status: 201,
      nota: 'Cuarto tramo de 30 minutos del bloque horario, con la veterinaria 1. Acaba COMPLETADA (no bloquea el horario). La historia se registra con una cita presencial: iniciar-virtual solo funciona desde 15 minutos antes de la hora.',
      tests: [
        ...S.prueba(
          'Queda PENDIENTE y presencial con la veterinaria 1',
          'pm.expect(json.data.estado).to.equal("PENDIENTE");',
          'pm.expect(json.data.modalidad).to.equal("PRESENCIAL");',
          `pm.expect(json.data.veterinarioId).to.equal(${V('vetPatitasId')});`
        ),
        ...S.guardar('citaHistoriaId', 'json.data.id'),
      ],
    }),
    req({
      desc: 'Registrar la historia con la cita PENDIENTE',
      metodo: 'POST',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'vet1Patitas',
      body: cuerpoHistoria(),
      ...HISTORIA_NO_PERMITIDA_422,
      nota: 'La historia solo se registra con la cita EN_CURSO o COMPLETADA.',
    }),
    req({
      desc: 'Confirmar la cita de la historia',
      metodo: 'PATCH',
      ruta: '/citas/{{citaHistoriaId}}/estado',
      rol: 'vet1Patitas',
      body: estado('CONFIRMADA'),
      status: 200,
      tests: S.prueba('Queda CONFIRMADA', 'pm.expect(json.data.estado).to.equal("CONFIRMADA");'),
    }),
    req({
      desc: 'Registrar la historia con la cita CONFIRMADA',
      metodo: 'POST',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'vet1Patitas',
      body: cuerpoHistoria(),
      ...HISTORIA_NO_PERMITIDA_422,
    }),
    req({
      desc: 'Iniciar la cita de la historia (presencial)',
      metodo: 'PATCH',
      ruta: '/citas/{{citaHistoriaId}}/estado',
      rol: 'vet1Patitas',
      body: estado('EN_CURSO'),
      status: 200,
      nota: 'Una cita presencial confirmada pasa a EN_CURSO con PATCH estado: no exige estar dentro de la ventana de 15 minutos (a diferencia de iniciar-virtual).',
      tests: S.prueba('Queda EN_CURSO', 'pm.expect(json.data.estado).to.equal("EN_CURSO");'),
    }),
    req({
      desc: 'Registrar la historia siendo otra veterinaria',
      metodo: 'POST',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'vet2Patitas',
      body: cuerpoHistoria(),
      ...NO_ES_VETERINARIO_403,
    }),
    req({
      desc: 'Registrar la historia siendo administrador',
      metodo: 'POST',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'adminPatitas',
      body: cuerpoHistoria(),
      ...ROL_NO_PERMITIDO_403,
      nota: 'Solo el veterinario asignado registra la historia; el administrador solo la lee.',
    }),
    req({
      desc: 'Registrar la historia siendo cliente',
      metodo: 'POST',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'cliente',
      body: cuerpoHistoria(),
      ...ROL_NO_PERMITIDO_403,
    }),
    req({
      desc: 'Registrar la historia siendo superadministrador',
      metodo: 'POST',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'superAdmin',
      body: cuerpoHistoria(),
      ...ROL_NO_PERMITIDO_403,
      nota: 'Las historias son datos sensibles: el superadministrador no accede a ellas.',
    }),
    req({
      desc: 'Registrar la historia con un diagnóstico demasiado corto',
      metodo: 'POST',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'vet1Patitas',
      body: cuerpoHistoria({ diagnostico: 'ab' }),
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['diagnostico']),
    }),
    req({
      desc: 'Registrar la historia indicando citaId en el cuerpo',
      metodo: 'POST',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'vet1Patitas',
      body: cuerpoHistoria({ citaId: '{{citaAId}}' }),
      status: 400,
      code: 'VALIDATION_ERROR',
      nota: 'La cita sale de la URL: un campo "citaId" en el cuerpo se rechaza.',
      tests: S.detallesIncluyen(['citaId']),
    }),
    req({
      desc: 'Registrar la historia de la cita EN_CURSO',
      metodo: 'POST',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'vet1Patitas',
      body: cuerpoHistoria(),
      status: 201,
      tests: historiaDeLaCita('Queda ligada a la cita, con sus 8 campos y 72 horas para editarla', [
        'pm.expect(h.diagnostico).to.equal("Gastroenteritis leve");',
        'pm.expect(h.receta).to.equal("Dieta blanda y suero oral");',
        'pm.expect(h.observaciones).to.equal("Control en 7 días");',
        'pm.expect(new Date(h.editableHasta) - new Date(h.createdAt)).to.equal(72 * 60 * 60 * 1000);',
        'pm.expect(json.message).to.equal("Historia clínica registrada");',
      ]),
    }),
    req({
      desc: 'Registrar la historia otra vez',
      metodo: 'POST',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'vet1Patitas',
      body: cuerpoHistoria(),
      status: 409,
      code: 'HISTORIA_YA_EXISTE',
      nota: 'Una cita tiene como máximo una historia: para cambiarla se usa PUT.',
    }),
    req({
      desc: 'El cliente no ve la historia mientras la cita está EN_CURSO',
      metodo: 'GET',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'cliente',
      ...HISTORIA_404,
      nota: 'Hasta que la cita se completa, lo que hay es un borrador del veterinario: el cliente recibe 404.',
    }),
    historial(
      'El historial del cliente no incluye la historia mientras la cita está EN_CURSO',
      'cliente',
      200,
      S.prueba(
        'No aparece la historia de la cita en curso (el cliente solo ve las de citas COMPLETADA)',
        `pm.expect(json.data.map(function (x) { return x.citaId; })).to.not.include(${V('citaHistoriaId')});`,
        'pm.expect(json.data.every(function (x) { return x.cita.estado === "COMPLETADA"; })).to.equal(true);'
      ),
      { requiere: ['mascotaId', 'citaHistoriaId'] }
    ),
    verHistoria('La veterinaria ve su borrador con la cita EN_CURSO', 'vet1Patitas', [
      ...historiaDeLaCita('Es la historia registrada', ['pm.expect(json.message).to.equal("Historia clínica obtenida");']),
    ]),
    req({
      desc: 'Reemplazar la historia (PUT)',
      metodo: 'PUT',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'vet1Patitas',
      body: { diagnostico: 'Gastroenteritis leve (revisado)', receta: 'Dieta blanda por 3 días' },
      status: 200,
      nota: 'PUT reemplaza: las observaciones omitidas quedan en null. Se puede editar durante 72 horas desde que se registró.',
      tests: historiaDeLaCita('Cambian el diagnóstico y la receta; lo omitido queda en null', [
        'pm.expect(h.diagnostico).to.equal("Gastroenteritis leve (revisado)");',
        'pm.expect(h.receta).to.equal("Dieta blanda por 3 días");',
        'pm.expect(h.observaciones).to.equal(null);',
        'pm.expect(json.message).to.equal("Historia clínica actualizada");',
      ]),
    }),
    req({
      desc: 'Reemplazar la historia siendo otra veterinaria',
      metodo: 'PUT',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'vet2Patitas',
      body: cuerpoHistoria(),
      ...NO_ES_VETERINARIO_403,
    }),
    req({
      desc: 'Reemplazar la historia de una cita que no tiene',
      metodo: 'PUT',
      ruta: '/citas/{{citaAId}}/historia',
      rol: 'vet1Patitas',
      body: cuerpoHistoria(),
      ...HISTORIA_404,
      nota: 'La cita A está COMPLETADA pero nadie registró su historia.',
    }),
    req({
      desc: 'Ver la historia de una cita que no tiene',
      metodo: 'GET',
      ruta: '/citas/{{citaAId}}/historia',
      rol: 'vet1Patitas',
      ...HISTORIA_404,
    }),
    req({
      desc: 'Completar la cita de la historia',
      metodo: 'PATCH',
      ruta: '/citas/{{citaHistoriaId}}/estado',
      rol: 'vet1Patitas',
      body: estado('COMPLETADA'),
      status: 200,
      nota: 'COMPLETADA no bloquea el horario: la colección se puede repetir.',
      tests: S.prueba('Queda COMPLETADA', 'pm.expect(json.data.estado).to.equal("COMPLETADA");'),
    }),
    verHistoria('El cliente ve el diagnóstico con la cita COMPLETADA', 'cliente', [
      ...historiaDeLaCita('Ve la versión actualizada de la historia', [
        'pm.expect(h.diagnostico).to.equal("Gastroenteritis leve (revisado)");',
        'pm.expect(h.receta).to.equal("Dieta blanda por 3 días");',
      ]),
    ]),
    verHistoria('El administrador ve la historia de su clínica', 'adminPatitas', historiaDeLaCita('Es la historia de la cita')),
    verHistoria('La veterinaria asignada ve la historia', 'vet1Patitas', historiaDeLaCita('Es la historia de la cita')),
    req({
      desc: 'Otra veterinaria no ve la historia de una cita ajena',
      metodo: 'GET',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'vet2Patitas',
      ...CITA_404_LECTURA,
    }),
    req({
      desc: 'El administrador de otra clínica no ve la historia',
      metodo: 'GET',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'adminWasi',
      ...CITA_404_LECTURA,
      nota: 'Una historia de otra clínica responde 404 (no se revela que existe).',
    }),
    req({
      desc: 'Otro cliente no ve la historia de una mascota ajena',
      metodo: 'GET',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'clienteNuevo',
      ...CITA_404_LECTURA,
    }),
    req({
      desc: 'El superadministrador no ve la historia',
      metodo: 'GET',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: 'superAdmin',
      ...ROL_NO_PERMITIDO_403,
    }),
    req({
      desc: 'Ver la historia sin token',
      metodo: 'GET',
      ruta: '/citas/{{citaHistoriaId}}/historia',
      rol: null,
      ...TOKEN_INVALIDO_401,
    }),
    historial(
      'Historial de Firulais como cliente (solo citas COMPLETADA)',
      'cliente',
      200,
      [
        ...entradaDeLaCita('Incluye la historia de esta pasada, con el resumen de su cita'),
        ...S.prueba(
          'Solo hay historias de citas COMPLETADA',
          'pm.expect(json.data.every(function (x) { return x.cita.estado === "COMPLETADA"; })).to.equal(true);'
        ),
        ...ordenDescendente,
      ],
      { requiere: requiereFirulais }
    ),
    historial(
      'Historial de Firulais como administrador de la clínica',
      'adminPatitas',
      200,
      [
        ...entradaDeLaCita('Incluye la historia de esta pasada'),
        ...S.prueba(
          'Todas las historias son de citas de su clínica',
          `pm.expect(json.data.every(function (x) { return x.cita.clinica.id === ${V('clinicaPatitasId')}; })).to.equal(true);`
        ),
        ...ordenDescendente,
      ],
      { requiere: requiereFirulais }
    ),
    historial('Historial de Firulais como la veterinaria asignada', 'vet1Patitas', 200, entradaDeLaCita('Incluye la historia de esta pasada'), {
      requiere: requiereFirulais,
    }),
    historial(
      'Historial de Firulais como otra veterinaria de la clínica',
      'vet2Patitas',
      200,
      entradaDeLaCita('Ve también las historias de sus compañeros: el historial es de la clínica'),
      { requiere: requiereFirulais }
    ),
    historial('Historial de Firulais como administrador de otra clínica', 'adminWasi', 404, undefined, {
      ...MASCOTA_404,
      requiere: ['mascotaId', 'citaHistoriaId'],
      nota: 'Sin citas de la mascota en su clínica, el personal recibe 404 (nunca 403).',
    }),
    historial('Historial de Firulais como otro cliente', 'clienteNuevo', 404, undefined, {
      ...MASCOTA_404,
      requiere: ['mascotaId', 'citaHistoriaId'],
    }),
    historial('Historial de Firulais como superadministrador', 'superAdmin', 403, undefined, {
      ...ROL_NO_PERMITIDO_403,
      requiere: ['mascotaId'],
    }),
    req({
      desc: 'Historial de una mascota que no existe',
      metodo: 'GET',
      ruta: '/mascotas/{{uuidInexistente}}/historial',
      rol: 'cliente',
      ...MASCOTA_404,
    }),
    req({
      desc: 'Registrar la historia de una cita CANCELADA',
      metodo: 'POST',
      ruta: '/citas/{{citaBId}}/historia',
      rol: 'vet1Patitas',
      body: cuerpoHistoria(),
      ...HISTORIA_NO_PERMITIDA_422,
      nota: 'La cita B (06b) quedó CANCELADA: no admite historia.',
    }),
  ];
}

// ---------------------------------------------------------------------------
// 14 Chatbot (REST del asistente; el canal Socket.io se prueba con postman/probar-chat.js)
// ---------------------------------------------------------------------------

function carpetaChatbot() {
  // Se usa al cliente de esta pasada (registrado en 01): tiene su PROPIO cupo de mensajes (20/min por
  // usuario, compartido con el socket), así que ni el script de chat ni las repeticiones lo agotan.
  // Solo 3 de los 4 POST consumen cupo: el de `texto` vacío lo rechaza la validación antes del servicio.
  const mensaje = (desc, texto, extra = {}) =>
    req({
      desc,
      metodo: 'POST',
      ruta: '/chatbot/mensajes',
      rol: 'clienteNuevo',
      body: { texto, clinicaSlug: '{{clinicaPatitasSlug}}' },
      ...extra,
    });
  const intencion = (id) =>
    S.prueba(
      `La intención es ${id}`,
      `pm.expect(json.data.intencion).to.equal(${S.q(id)});`,
      'pm.expect(json.data.texto, "texto").to.be.a("string").and.not.empty;'
    );
  const formaRespuesta = S.prueba(
    'La respuesta trae sugerencias (máx. 4), acciones (máx. 3) y la clínica de la conversación',
    'pm.expect(json.data.sugerencias).to.be.an("array").with.length.of.at.most(4);',
    'pm.expect(json.data.acciones).to.be.an("array").with.length.of.at.most(3);',
    'json.data.acciones.forEach(function (a) { pm.expect(a.ruta.charAt(0), "ruta de la acción").to.equal("/"); });',
    `pm.expect(json.data.clinica && json.data.clinica.slug).to.equal(${V('clinicaPatitasSlug')});`
  );

  return [
    req({
      desc: 'Bienvenida del asistente en la clínica',
      metodo: 'GET',
      ruta: '/chatbot/bienvenida?clinicaSlug={{clinicaPatitasSlug}}',
      rol: 'clienteNuevo',
      status: 200,
      nota: 'No consume cupo de mensajes.',
      tests: [...intencion('bienvenida'), ...formaRespuesta],
    }),
    mensaje('Preguntar por los servicios de la clínica', '¿Qué servicios ofrecen?', {
      status: 200,
      nota: 'Consume 1 mensaje del cupo del usuario (20 por minuto).',
      tests: [
        ...intencion('servicios_clinica'),
        ...S.prueba('Lista el catálogo real de la clínica', 'pm.expect(json.data.texto).to.include("Consulta general");'),
        ...formaRespuesta,
      ],
    }),
    mensaje('Consulta médica: descargo y sin diagnóstico', 'Mi perro vomita desde ayer', {
      status: 200,
      nota: 'Consume 1 mensaje del cupo. El bot nunca diagnostica: responde con un descargo fijo.',
      tests: [
        ...intencion('consejo_medico'),
        ...S.prueba('Incluye el descargo (no da diagnósticos)', 'pm.expect(json.data.texto.toLowerCase()).to.include("diagn");'),
        ...formaRespuesta,
      ],
    }),
    mensaje('Mensaje vacío', '', {
      status: 400,
      code: 'VALIDATION_ERROR',
      nota: 'Lo rechaza la validación: no consume cupo.',
      tests: S.detallesIncluyen(['texto']),
    }),
    req({
      desc: 'Mensaje en una clínica que no existe',
      metodo: 'POST',
      ruta: '/chatbot/mensajes',
      rol: 'clienteNuevo',
      body: { texto: 'hola', clinicaSlug: 'clinica-que-no-existe' },
      status: 404,
      code: 'CLINICA_NO_ENCONTRADA',
      nota: 'Consume 1 mensaje del cupo (se descuenta antes de resolver la clínica).',
    }),
    req({
      desc: 'Bienvenida sin token',
      metodo: 'GET',
      ruta: '/chatbot/bienvenida',
      rol: null,
      ...TOKEN_INVALIDO_401,
    }),
  ];
}

// ---------------------------------------------------------------------------
// 15 Solicitudes de cita (bandeja del personal) y pacientes
// ---------------------------------------------------------------------------

const SOLICITUDES_DESCRIPCION =
  'Una solicitud es una cita PENDIENTE del cliente que NO ocupa el horario. Con la veterinaria 2: dos clientes piden huecos solapados (ambas se crean), ' +
  'la veterinaria ve el contador y la bandeja (con el cliente enmascarado y el aviso de conflicto), abre la primera, la acepta (revalida el horario) y la segunda ' +
  'da 409 al aceptarla, así que la rechaza con motivo. Después busca a un paciente por correo exacto, le programa una cita confirmada (origen CLINICA) y el cliente la ve. ' +
  'Incluye el aislamiento entre clínicas (404) y los roles sin acceso (403). Se limpia sola: la cita confirmada se cancela al final.';

function carpetaSolicitudes() {
  const SOLICITUD_404 = { status: 404, code: 'CITA_NO_ENCONTRADA' };
  const ROL_403 = { status: 403, code: 'ROL_NO_PERMITIDO' };
  // Cuerpo de una solicitud a la veterinaria 2 (la única que ninguna otra carpeta usa para citas).
  const solicitud = (mascota, fecha, extra = {}) =>
    cuerpoCita({
      veterinarioId: '{{vet2PatitasId}}',
      mascotaId: mascota,
      servicioId: '{{servicioConsultaId}}',
      fechaHora: fecha,
      motivo: 'Solicitud creada por Postman',
      ...extra,
    });
  const estado = (valor, extra = {}) => ({ estado: valor, ...extra });
  const m = { requiere: ['mascotaId', 'servicioConsultaId', 'vet2PatitasId'] };
  // La mascota del segundo cliente (la de la pasada) la crea 15.2.
  const m2 = { requiere: ['mascotaSolicitanteId', 'servicioConsultaId', 'vet2PatitasId'] };
  const sinDatosPersonales = (variable) =>
    S.prueba(
      'No expone el correo completo ni el teléfono del cliente',
      'const texto = JSON.stringify(json);',
      `pm.expect(texto).to.not.include(${V(variable)});`,
      'pm.expect(texto).to.not.include("telefono");',
      'pm.expect(texto).to.not.include("password");'
    );

  return [
    req({
      desc: 'El cliente solicita una cita con la veterinaria 2 (solicitud A)',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: solicitud('{{mascotaId}}', '{{fechaSolicitudA}}'),
      status: 201,
      ...m,
      nota: 'Un CLIENTE crea una SOLICITUD: nace PENDIENTE, origen CLIENTE, sin leer ni responder, y no ocupa el horario.',
      tests: [
        ...S.prueba(
          'Queda PENDIENTE, de origen CLIENTE y sin leer ni responder',
          'const c = json.data;',
          'pm.expect(c.estado).to.equal("PENDIENTE");',
          'pm.expect(c.origen).to.equal("CLIENTE");',
          'pm.expect(c.leidaEn).to.equal(null);',
          'pm.expect(c.respondidaEn).to.equal(null);',
          'pm.expect(c.motivoRechazo).to.equal(null);',
          `pm.expect(c.veterinarioId).to.equal(${V('vet2PatitasId')});`
        ),
        ...S.guardar('solicitudAId', 'json.data.id'),
      ],
    }),
    req({
      desc: 'Un segundo cliente registra una mascota para su solicitud',
      metodo: 'POST',
      ruta: '/mascotas',
      rol: 'clienteNuevo',
      body: { nombre: 'Solicitante {{runId}}', especie: 'Gato' },
      status: 201,
      tests: S.guardar('mascotaSolicitanteId', 'json.data.id'),
    }),
    req({
      desc: 'El segundo cliente solicita el hueco solapado (solicitud B)',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'clienteNuevo',
      body: solicitud('{{mascotaSolicitanteId}}', '{{fechaSolicitudB}}'),
      status: 201,
      ...m2,
      nota: 'T0 + 15 min cae dentro de la solicitud A con la misma veterinaria: como las PENDIENTE no ocupan horario, ambas se crean.',
      tests: [
        ...S.prueba('Queda PENDIENTE aunque se solape con la solicitud A', 'pm.expect(json.data.estado).to.equal("PENDIENTE");'),
        ...S.guardar('solicitudBId', 'json.data.id'),
      ],
    }),
    req({
      desc: 'Repetir la solicitud B con la misma mascota',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'clienteNuevo',
      body: solicitud('{{mascotaSolicitanteId}}', '{{fechaSolicitudB}}'),
      status: 409,
      code: 'SOLICITUD_DUPLICADA',
      ...m2,
      nota: 'La misma mascota no puede tener dos citas vigentes a la vez.',
    }),
    req({
      desc: 'La veterinaria 2 consulta el resumen de solicitudes',
      metodo: 'GET',
      ruta: '/citas/solicitudes/resumen',
      rol: 'vet2Patitas',
      status: 200,
      tests: S.prueba(
        'Cuenta al menos las dos solicitudes nuevas, sin leer',
        'pm.expect(json.data.pendientes).to.be.at.least(2);',
        'pm.expect(json.data.noLeidas).to.be.at.least(2);',
        'pm.expect(json.data.noLeidas).to.be.at.most(json.data.pendientes);'
      ),
    }),
    req({
      desc: 'La veterinaria 2 abre la bandeja de solicitudes',
      metodo: 'GET',
      ruta: '/citas/solicitudes',
      rol: 'vet2Patitas',
      status: 200,
      requiere: ['solicitudAId', 'solicitudBId', 'emailCliente'],
      tests: [
        ...S.listaIncluyeId('Incluye la solicitud A', 'json.data', 'solicitudAId'),
        ...S.listaIncluyeId('Incluye la solicitud B', 'json.data', 'solicitudBId'),
        ...S.prueba(
          'Marca A y B en conflicto entre sí y sin leer; todas son PENDIENTE de la veterinaria 2',
          `const a = json.data.find(function (x) { return x.id === ${V('solicitudAId')}; });`,
          `const b = json.data.find(function (x) { return x.id === ${V('solicitudBId')}; });`,
          'pm.expect(a.enConflicto).to.equal(true);',
          'pm.expect(b.enConflicto).to.equal(true);',
          'pm.expect(a.leida).to.equal(false);',
          'pm.expect(a.vencida).to.equal(false);',
          `pm.expect(json.data.every(function (x) { return x.estado === "PENDIENTE" && x.veterinarioId === ${V('vet2PatitasId')}; })).to.equal(true);`
        ),
        ...S.prueba(
          'Muestra al cliente solo con su nombre y el correo enmascarado',
          `const a = json.data.find(function (x) { return x.id === ${V('solicitudAId')}; });`,
          'pm.expect(Object.keys(a.cliente).sort()).to.eql(["emailEnmascarado", "nombre"]);',
          'pm.expect(a.cliente.emailEnmascarado).to.match(/^.\\*\\*\\*@/);'
        ),
        ...sinDatosPersonales('emailCliente'),
      ],
    }),
    req({
      desc: 'El administrador de Patitas ve las solicitudes de toda su clínica',
      metodo: 'GET',
      ruta: '/citas/solicitudes?veterinarioId={{vet2PatitasId}}',
      rol: 'adminPatitas',
      status: 200,
      requiere: ['solicitudAId', 'solicitudBId'],
      tests: [
        ...S.listaIncluyeId('Incluye la solicitud A', 'json.data', 'solicitudAId'),
        ...S.listaIncluyeId('Incluye la solicitud B', 'json.data', 'solicitudBId'),
      ],
    }),
    req({
      desc: 'La veterinaria 1 no ve las solicitudes de la veterinaria 2',
      metodo: 'GET',
      ruta: '/citas/solicitudes',
      rol: 'vet1Patitas',
      status: 200,
      requiere: ['solicitudAId', 'solicitudBId'],
      tests: [
        ...S.listaNoIncluyeId('No ve la solicitud A', 'json.data', 'solicitudAId'),
        ...S.listaNoIncluyeId('No ve la solicitud B', 'json.data', 'solicitudBId'),
      ],
    }),
    req({
      desc: 'El administrador de otra clínica no ve las solicitudes de Patitas',
      metodo: 'GET',
      ruta: '/citas/solicitudes',
      rol: 'adminWasi',
      status: 200,
      requiere: ['solicitudAId', 'solicitudBId'],
      tests: [
        ...S.listaNoIncluyeId('No ve la solicitud A', 'json.data', 'solicitudAId'),
        ...S.listaNoIncluyeId('No ve la solicitud B', 'json.data', 'solicitudBId'),
      ],
    }),
    req({
      desc: 'Consultar la bandeja siendo cliente',
      metodo: 'GET',
      ruta: '/citas/solicitudes',
      rol: 'cliente',
      ...ROL_403,
    }),
    req({
      desc: 'Consultar el resumen siendo superadministrador',
      metodo: 'GET',
      ruta: '/citas/solicitudes/resumen',
      rol: 'superAdmin',
      ...ROL_403,
    }),
    req({
      desc: 'Bandeja con un veterinarioId que no es UUID',
      metodo: 'GET',
      ruta: '/citas/solicitudes?veterinarioId=no-es-uuid',
      rol: 'adminPatitas',
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['veterinarioId']),
    }),
    req({
      desc: 'Marcar la solicitud A como leída siendo la veterinaria 1',
      metodo: 'PATCH',
      ruta: '/citas/{{solicitudAId}}/leida',
      rol: 'vet1Patitas',
      status: 403,
      code: 'NO_ES_VETERINARIO_ASIGNADO',
    }),
    req({
      desc: 'Marcar la solicitud A como leída siendo administrador',
      metodo: 'PATCH',
      ruta: '/citas/{{solicitudAId}}/leida',
      rol: 'adminPatitas',
      ...ROL_403,
      nota: 'Solo el veterinario asignado marca una solicitud como leída.',
    }),
    req({
      desc: 'Marcar la solicitud A como leída siendo otra clínica',
      metodo: 'PATCH',
      ruta: '/citas/{{solicitudAId}}/leida',
      rol: 'vet1Wasi',
      ...SOLICITUD_404,
    }),
    req({
      desc: 'La veterinaria 2 marca la solicitud A como leída',
      metodo: 'PATCH',
      ruta: '/citas/{{solicitudAId}}/leida',
      rol: 'vet2Patitas',
      status: 200,
      tests: S.prueba(
        'Sigue PENDIENTE y ya tiene fecha de lectura',
        'pm.expect(json.data.estado).to.equal("PENDIENTE");',
        'pm.expect(json.data.leidaEn).to.be.a("string");'
      ),
    }),
    req({
      desc: 'Marcar otra vez la solicitud A como leída (idempotente)',
      metodo: 'PATCH',
      ruta: '/citas/{{solicitudAId}}/leida',
      rol: 'vet2Patitas',
      status: 200,
      tests: S.prueba('Sigue leída y PENDIENTE', 'pm.expect(json.data.leidaEn).to.be.a("string");', 'pm.expect(json.data.estado).to.equal("PENDIENTE");'),
    }),
    req({
      desc: 'Rechazar la solicitud B sin indicar el motivo',
      metodo: 'PATCH',
      ruta: '/citas/{{solicitudBId}}/estado',
      rol: 'vet2Patitas',
      body: estado('RECHAZADA'),
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['motivoRechazo']),
    }),
    req({
      desc: 'Cancelar la solicitud B siendo administrador',
      metodo: 'PATCH',
      ruta: '/citas/{{solicitudBId}}/estado',
      rol: 'adminPatitas',
      body: estado('CANCELADA'),
      ...ROL_403,
      nota: 'El personal ya no cancela una solicitud pendiente: la rechaza con motivo. Solo el cliente puede retirarla.',
    }),
    req({
      desc: 'Aceptar la solicitud A siendo otra clínica',
      metodo: 'PATCH',
      ruta: '/citas/{{solicitudAId}}/estado',
      rol: 'adminWasi',
      body: estado('CONFIRMADA'),
      ...SOLICITUD_404,
    }),
    req({
      desc: 'La veterinaria 2 acepta la solicitud A',
      metodo: 'PATCH',
      ruta: '/citas/{{solicitudAId}}/estado',
      rol: 'vet2Patitas',
      body: estado('CONFIRMADA'),
      status: 200,
      tests: S.prueba(
        'Queda CONFIRMADA y registra cuándo se respondió',
        'pm.expect(json.data.estado).to.equal("CONFIRMADA");',
        'pm.expect(json.data.origen).to.equal("CLIENTE");',
        'pm.expect(json.data.respondidaEn).to.be.a("string");',
        'pm.expect(json.data.leidaEn).to.be.a("string");'
      ),
    }),
    req({
      desc: 'Solicitar el hueco que ya ocupa la solicitud A confirmada',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'clienteNuevo',
      body: solicitud('{{mascotaSolicitanteId}}', '{{fechaSolicitudA}}'),
      status: 409,
      code: 'HORARIO_NO_DISPONIBLE',
      ...m2,
      nota: 'Una cita CONFIRMADA sí ocupa el horario: ya no se puede solicitar ese hueco.',
    }),
    req({
      desc: 'La veterinaria 2 acepta la solicitud B, que se solapa con la A ya confirmada',
      metodo: 'PATCH',
      ruta: '/citas/{{solicitudBId}}/estado',
      rol: 'vet2Patitas',
      body: estado('CONFIRMADA'),
      status: 409,
      code: 'HORARIO_NO_DISPONIBLE',
      nota: 'Aceptar revalida el horario bajo el candado del veterinario: la segunda solicitud solapada no se puede confirmar.',
    }),
    req({
      desc: 'La veterinaria 2 rechaza la solicitud B con motivo',
      metodo: 'PATCH',
      ruta: '/citas/{{solicitudBId}}/estado',
      rol: 'vet2Patitas',
      body: estado('RECHAZADA', { motivoRechazo: 'Ese horario ya se confirmó; te proponemos otro' }),
      status: 200,
      tests: S.prueba(
        'Queda RECHAZADA con su motivo',
        'pm.expect(json.data.estado).to.equal("RECHAZADA");',
        'pm.expect(json.data.motivoRechazo).to.equal("Ese horario ya se confirmó; te proponemos otro");',
        'pm.expect(json.data.respondidaEn).to.be.a("string");'
      ),
    }),
    req({
      desc: 'El segundo cliente ve su solicitud rechazada con el motivo',
      metodo: 'GET',
      ruta: '/citas/{{solicitudBId}}',
      rol: 'clienteNuevo',
      status: 200,
      tests: S.prueba(
        'Está RECHAZADA y muestra el motivo',
        'pm.expect(json.data.estado).to.equal("RECHAZADA");',
        'pm.expect(json.data.motivoRechazo).to.be.a("string").and.not.empty;'
      ),
    }),
    req({
      desc: 'Rechazar una solicitud que ya está rechazada',
      metodo: 'PATCH',
      ruta: '/citas/{{solicitudBId}}/estado',
      rol: 'vet2Patitas',
      body: estado('RECHAZADA', { motivoRechazo: 'Otra vez el mismo rechazo' }),
      status: 422,
      code: 'TRANSICION_INVALIDA',
      nota: 'RECHAZADA es un estado final.',
    }),
    req({
      desc: 'La veterinaria 2 busca a un paciente por su correo exacto',
      metodo: 'GET',
      ruta: '/pacientes/buscar?email={{emailCliente}}',
      rol: 'vet2Patitas',
      status: 200,
      requiere: ['clienteId', 'mascotaId'],
      tests: [
        ...S.prueba(
          'Devuelve el id, el nombre y las mascotas, sin correo ni teléfono',
          `pm.expect(json.data.id).to.equal(${V('clienteId')});`,
          'pm.expect(Object.keys(json.data).sort()).to.eql(["id", "mascotas", "nombre"]);',
          `pm.expect(json.data.mascotas.map(function (x) { return x.id; })).to.include(${V('mascotaId')});`
        ),
        ...sinDatosPersonales('emailCliente'),
      ],
    }),
    req({
      desc: 'Buscar un paciente con un correo que no existe',
      metodo: 'GET',
      ruta: '/pacientes/buscar?email=nadie.postman@vetsaas.test',
      rol: 'vet2Patitas',
      status: 404,
      code: 'PACIENTE_NO_ENCONTRADO',
    }),
    req({
      desc: 'Buscar un paciente con un correo mal formado',
      metodo: 'GET',
      ruta: '/pacientes/buscar?email=no-es-un-correo',
      rol: 'adminPatitas',
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['email']),
    }),
    req({
      desc: 'Buscar un paciente siendo cliente',
      metodo: 'GET',
      ruta: '/pacientes/buscar?email={{emailCliente}}',
      rol: 'cliente',
      ...ROL_403,
    }),
    req({
      desc: 'Listar los pacientes de la clínica',
      metodo: 'GET',
      ruta: '/pacientes',
      rol: 'vet2Patitas',
      status: 200,
      requiere: ['clienteId'],
      tests: [
        ...S.listaIncluyeId('Incluye al cliente (ya tiene citas en la clínica)', 'json.data', 'clienteId'),
        ...S.prueba(
          'Cada paciente trae solo id, nombre, correo enmascarado y mascotas',
          'json.data.forEach(function (p) {',
          '  pm.expect(Object.keys(p).sort()).to.eql(["emailEnmascarado", "id", "mascotas", "nombre"]);',
          '  pm.expect(p.emailEnmascarado).to.include("***");',
          '});'
        ),
        ...sinDatosPersonales('emailCliente'),
      ],
    }),
    req({
      desc: 'Listar los pacientes filtrando por nombre',
      metodo: 'GET',
      ruta: '/pacientes?q=zzz-no-existe',
      rol: 'adminPatitas',
      status: 200,
      tests: S.prueba('Sin coincidencias devuelve una lista vacía', 'pm.expect(json.data).to.eql([]);'),
    }),
    req({
      desc: 'Listar los pacientes siendo cliente',
      metodo: 'GET',
      ruta: '/pacientes',
      rol: 'cliente',
      ...ROL_403,
    }),
    req({
      desc: 'Listar los pacientes siendo superadministrador',
      metodo: 'GET',
      ruta: '/pacientes',
      rol: 'superAdmin',
      ...ROL_403,
    }),
    req({
      desc: 'La veterinaria 2 programa una cita para el paciente',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'vet2Patitas',
      body: {
        mascotaId: '{{mascotaId}}',
        servicioId: '{{servicioConsultaId}}',
        fechaHora: '{{fechaCitaStaff}}',
        motivo: 'Control programado por la clínica',
      },
      status: 201,
      ...m,
      requiere: ['mascotaId', 'servicioConsultaId', 'vet2PatitasId', 'fechaCitaStaff'],
      nota: 'Sin clinicaId ni veterinarioId: la veterinaria agenda para sí misma en su clínica. Nace CONFIRMADA con origen CLINICA.',
      tests: [
        ...S.prueba(
          'Queda CONFIRMADA, de origen CLINICA y asignada a la veterinaria 2',
          'pm.expect(json.data.estado).to.equal("CONFIRMADA");',
          'pm.expect(json.data.origen).to.equal("CLINICA");',
          `pm.expect(json.data.veterinarioId).to.equal(${V('vet2PatitasId')});`
        ),
        ...S.guardar('citaStaffId', 'json.data.id'),
      ],
    }),
    req({
      desc: 'La veterinaria 2 programa una cita asignada a la veterinaria 1',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'vet2Patitas',
      body: solicitud('{{mascotaId}}', '{{fechaCitaStaff}}', { veterinarioId: '{{vetPatitasId}}' }),
      status: 403,
      code: 'NO_ES_VETERINARIO_ASIGNADO',
      ...m,
    }),
    req({
      desc: 'La clínica no puede programar una cita en el hueco de otra confirmada',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'adminPatitas',
      body: solicitud('{{mascotaSolicitanteId}}', '{{fechaCitaStaff}}'),
      status: 409,
      code: 'HORARIO_NO_DISPONIBLE',
      ...m2,
      requiere: ['mascotaSolicitanteId', 'servicioConsultaId', 'vet2PatitasId', 'citaStaffId'],
    }),
    req({
      desc: 'El cliente ve la cita programada por la clínica',
      metodo: 'GET',
      ruta: '/citas/{{citaStaffId}}',
      rol: 'cliente',
      status: 200,
      tests: S.prueba(
        'Es una cita CONFIRMADA programada por la clínica',
        'pm.expect(json.data.estado).to.equal("CONFIRMADA");',
        'pm.expect(json.data.origen).to.equal("CLINICA");',
        'pm.expect(json.data).to.not.have.property("cliente");'
      ),
    }),
    req({
      desc: 'El cliente cancela la cita programada por la clínica (limpieza)',
      metodo: 'PATCH',
      ruta: '/citas/{{citaStaffId}}/estado',
      rol: 'cliente',
      body: estado('CANCELADA', { motivoCancelacion: 'Limpieza de Postman' }),
      status: 200,
      tests: S.prueba('Queda CANCELADA', 'pm.expect(json.data.estado).to.equal("CANCELADA");'),
    }),
    req({
      desc: 'El cliente cancela la solicitud A ya confirmada (limpieza)',
      metodo: 'PATCH',
      ruta: '/citas/{{solicitudAId}}/estado',
      rol: 'cliente',
      body: estado('CANCELADA', { motivoCancelacion: 'Limpieza de Postman' }),
      status: 200,
      tests: S.prueba('Queda CANCELADA', 'pm.expect(json.data.estado).to.equal("CANCELADA");'),
    }),
    req({
      desc: 'Una vez cancelada, la solicitud A sale de la bandeja y del resumen',
      metodo: 'GET',
      ruta: '/citas/solicitudes',
      rol: 'vet2Patitas',
      status: 200,
      requiere: ['solicitudAId', 'solicitudBId'],
      tests: [
        ...S.listaNoIncluyeId('Ya no incluye la solicitud A', 'json.data', 'solicitudAId'),
        ...S.listaNoIncluyeId('Ya no incluye la solicitud B (rechazada)', 'json.data', 'solicitudBId'),
      ],
    }),
  ];
}


// ---------------------------------------------------------------------------
// 16 Búsqueda por necesidad, etiquetas y especialidades
// ---------------------------------------------------------------------------

const BUSQUEDA_DESCRIPCION =
  'Catálogo de etiquetas, especialidades de la clínica (PUT /clinicas/mia/especialidades, solo ADMIN_CLINICA) y búsqueda pública por necesidad ' +
  '(GET /public/clinicas/buscar): texto natural, chips de servicio, ubicación y los casos sin interpretación. Cubre la validación (400), los roles ' +
  '(403) y el aislamiento entre clínicas, y la etiqueta de los servicios. Se limpia sola: restaura las especialidades originales de Patitas y Wasi ' +
  'y elimina el servicio que crea.';

function carpetaBusqueda() {
  const BUSCAR = '/public/clinicas/buscar';
  const ESPECIALIDADES = '/clinicas/mia/especialidades';
  const TEMPORALES = '["DERMATOLOGIA", "CARDIOLOGIA"]'; // orden del catálogo
  const ROL_403 = { status: 403, code: 'ROL_NO_PERMITIDO' };
  const VALIDACION_400 = { status: 400, code: 'VALIDATION_ERROR' };
  const paraPatitas = { requiere: ['clinicaPatitasId', 'clinicaPatitasSlug'] };
  // Busca la clínica por id dentro de json.data (las búsquedas no asumen cuántas clínicas más haya en la BD).
  const clinicaEn = (variable) => `const c = json.data.find(function (x) { return x.id === ${V(variable)}; });`;
  const sinDatosInternos = [
    'const texto = JSON.stringify(json);',
    'pm.expect(texto).to.not.include("latitud");',
    'pm.expect(texto).to.not.include("estado");',
    'pm.expect(texto).to.not.include("raices");',
    'pm.expect(texto).to.not.include("frases");',
  ];
  const conServicio = (nombre) => ({ nombre, nombreIcono: 'Activity', etiqueta: 'NUTRICION' });

  return [
    req({
      desc: 'Listar las etiquetas del catálogo',
      metodo: 'GET',
      ruta: '/public/etiquetas',
      rol: null,
      status: 200,
      tests: S.prueba(
        'Cada etiqueta trae solo clave, nombre e icono (sin raíces ni frases del diccionario)',
        'pm.expect(json.data).to.be.an("array");',
        'pm.expect(json.data.length).to.be.at.least(18);',
        'json.data.forEach(function (e) { pm.expect(Object.keys(e)).to.eql(["clave", "nombre", "icono"]); });',
        'const claves = json.data.map(function (e) { return e.clave; });',
        'pm.expect(claves).to.include.members(["DERMATOLOGIA", "CIRUGIA", "IMAGENES", "ODONTOLOGIA"]);',
        'pm.expect(JSON.stringify(json)).to.not.include("raices");',
        'pm.expect(JSON.stringify(json)).to.not.include("frases");'
      ),
    }),
    req({
      desc: 'La administradora de Patitas lee sus especialidades (las guarda para restaurarlas)',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'adminPatitas',
      status: 200,
      ...paraPatitas,
      tests: S.prueba(
        'Trae `especialidades`: una lista de claves del catálogo (máx. 5)',
        'const e = json.data.especialidades;',
        'pm.expect(e).to.be.an("array");',
        'pm.expect(e.length).to.be.at.most(5);',
        'e.forEach(function (c) { pm.expect(c).to.match(/^[A-Z_]+$/); });',
        'pm.collectionVariables.set("especialidadesOriginalesPatitas", JSON.stringify(e));'
      ),
    }),
    req({
      desc: 'El administrador de Wasi lee sus especialidades (las guarda para restaurarlas)',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'adminWasi',
      status: 200,
      requiere: ['clinicaWasiId'],
      tests: S.prueba(
        'Trae sus especialidades y no las de Patitas',
        'const e = json.data.especialidades;',
        'pm.expect(e).to.be.an("array");',
        `pm.expect(json.data.id).to.equal(${V('clinicaWasiId')});`,
        'pm.collectionVariables.set("especialidadesOriginalesWasi", JSON.stringify(e));'
      ),
    }),
    req({
      desc: 'La administradora de Patitas define sus especialidades',
      metodo: 'PUT',
      ruta: ESPECIALIDADES,
      rol: 'adminPatitas',
      body: { etiquetas: ['CARDIOLOGIA', 'DERMATOLOGIA'] },
      status: 200,
      requiere: ['especialidadesOriginalesPatitas'],
      nota: 'Reemplaza el conjunto completo. Responde con las claves en el orden del catálogo, no en el enviado. Más abajo se restauran las originales.',
      tests: S.prueba(
        'Devuelve las claves resultantes en el orden del catálogo',
        `pm.expect(json.data).to.eql(${TEMPORALES});`,
        'pm.expect(json.message).to.equal("Especialidades actualizadas");'
      ),
    }),
    req({
      desc: 'Las especialidades nuevas se leen en mi clínica (administradora)',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'adminPatitas',
      status: 200,
      ...paraPatitas,
      tests: S.prueba('Mi clínica trae exactamente las especialidades definidas', `pm.expect(json.data.especialidades).to.eql(${TEMPORALES});`),
    }),
    req({
      desc: 'Las especialidades nuevas se leen en mi clínica (veterinaria)',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'vet1Patitas',
      status: 200,
      ...paraPatitas,
      tests: S.prueba('La veterinaria de la misma clínica también las ve', `pm.expect(json.data.especialidades).to.eql(${TEMPORALES});`),
    }),
    req({
      desc: 'Las especialidades nuevas se ven en la ficha pública por slug',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasSlug}}',
      rol: null,
      status: 200,
      ...paraPatitas,
      tests: S.prueba(
        'La ficha pública trae las especialidades (y sigue sin estado ni coordenadas)',
        `pm.expect(json.data.especialidades).to.eql(${TEMPORALES});`,
        `pm.expect(Object.keys(json.data).sort()).to.eql(${CAMPOS_CLINICA_FICHA});`
      ),
    }),
    req({
      desc: 'Las clínicas cercanas no traen las especialidades',
      metodo: 'GET',
      ruta: `/public/clinicas/cercanas?${LIMA}&radioKm=10`,
      rol: null,
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: S.prueba(
        'Ningún resultado de /cercanas lleva `especialidades` (solo la ficha por slug)',
        'pm.expect(json.data).to.be.an("array").that.is.not.empty;',
        'json.data.forEach(function (c) { pm.expect(c).to.not.have.property("especialidades"); });'
      ),
    }),
    req({
      desc: 'Buscar por texto natural: «mi perro se rasca mucho»',
      metodo: 'GET',
      ruta: `${BUSCAR}?q=ZZUNICO%20mi%20perro%20se%20rasca%20mucho`,
      rol: null,
      status: 200,
      ...paraPatitas,
      nota: 'Se entiende DERMATOLOGIA (diccionario de sinónimos, sin tildes ni mayúsculas). Patitas la declara como especialidad. El texto escrito NUNCA vuelve en la respuesta.',
      tests: [
        ...S.prueba(
          'Interpreta DERMATOLOGIA y Patitas lleva «Se especializa en Dermatología»',
          'pm.expect(json.meta.sinInterpretacion).to.equal(false);',
          'pm.expect(json.meta.interpretacion).to.eql([{ clave: "DERMATOLOGIA", nombre: "Dermatología" }]);',
          'pm.expect(json.meta.limite).to.equal(50);',
          'pm.expect(json.meta.total).to.equal(json.data.length);',
          clinicaEn('clinicaPatitasId'),
          'pm.expect(c, "Patitas debe aparecer").to.be.an("object");',
          'pm.expect(c.coincidencias).to.deep.include({ tipo: "ESPECIALIDAD", etiqueta: "DERMATOLOGIA", texto: "Se especializa en Dermatología" });',
          'pm.expect(c.relevancia).to.be.at.least(3);',
          'pm.expect(c.distanciaKm).to.equal(null);',
          'pm.expect(Object.keys(c).sort()).to.eql(["coincidencias", "colorPrimario", "colorSecundario", "direccion", "distanciaKm", "id", "logoArchivoUrl", "logoUrl", "nombre", "plantilla", "relevancia", "slug", "telefono"].sort());'
        ),
        ...S.prueba(
          'Todas las clínicas devueltas coinciden con DERMATOLOGIA, vienen ordenadas por relevancia y no se devuelve el texto escrito',
          'json.data.forEach(function (c) {',
          '  pm.expect(c.coincidencias.length).to.be.at.least(1);',
          '  c.coincidencias.forEach(function (m) { pm.expect(m.etiqueta).to.equal("DERMATOLOGIA"); });',
          '});',
          'const relevancias = json.data.map(function (c) { return c.relevancia; });',
          'pm.expect(relevancias).to.eql(relevancias.slice().sort(function (a, b) { return b - a; }));',
          'pm.expect(pm.response.text()).to.not.include("ZZUNICO");',
          ...sinDatosInternos
        ),
      ],
    }),
    req({
      desc: 'Buscar por chip de servicio: Diagnóstico por imágenes',
      metodo: 'GET',
      ruta: `${BUSCAR}?etiquetas=IMAGENES`,
      rol: null,
      status: 200,
      requiere: ['clinicaWasiId'],
      nota: 'Wasi ofrece «Rayos X» (servicio activo con la etiqueta IMAGENES): la coincidencia es de tipo SERVICIO.',
      tests: S.prueba(
        'Wasi aparece con «Ofrece el servicio …» y los datos del servicio',
        'pm.expect(json.meta.interpretacion).to.eql([{ clave: "IMAGENES", nombre: "Diagnóstico por imágenes" }]);',
        clinicaEn('clinicaWasiId'),
        'pm.expect(c, "Wasi debe aparecer").to.be.an("object");',
        'const m = c.coincidencias.find(function (x) { return x.tipo === "SERVICIO"; });',
        'pm.expect(m, "debe haber una coincidencia de servicio").to.be.an("object");',
        'pm.expect(m.etiqueta).to.equal("IMAGENES");',
        'pm.expect(m.texto).to.equal("Ofrece el servicio " + m.servicio.nombre);',
        'pm.expect(m.servicio.id).to.be.a("string").and.not.empty;',
        'pm.expect(c.coincidencias.length).to.be.at.most(4);'
      ),
    }),
    req({
      desc: 'Buscar por chip de servicio con ubicación (Cusco, 10 km)',
      metodo: 'GET',
      ruta: `${BUSCAR}?etiquetas=IMAGENES&${CUSCO}&radioKm=10`,
      rol: null,
      status: 200,
      requiere: ['clinicaWasiId', 'clinicaPatitasId'],
      nota: 'Con lat/lng solo cuentan las clínicas dentro del radio: Wasi (Cusco) entra y Patitas (Lima, a ~570 km) no. distanciaKm pasa a ser un número.',
      tests: S.prueba(
        'Incluye a Wasi con su distancia dentro del radio y no incluye a Patitas',
        clinicaEn('clinicaWasiId'),
        'pm.expect(c, "Wasi debe aparecer").to.be.an("object");',
        'pm.expect(c.distanciaKm).to.be.a("number").and.within(0, 10);',
        `pm.expect(json.data.map(function (x) { return x.id; })).to.not.include(${V('clinicaPatitasId')});`
      ),
    }),
    req({
      desc: 'Buscar con un chip y un texto: el chip tiene prioridad',
      metodo: 'GET',
      ruta: `${BUSCAR}?q=se%20rasca%20mucho&etiquetas=ODONTOLOGIA`,
      rol: null,
      status: 200,
      tests: S.prueba(
        'meta.interpretacion lista primero el chip y luego lo deducido del texto',
        'pm.expect(json.meta.interpretacion.map(function (e) { return e.clave; })).to.eql(["ODONTOLOGIA", "DERMATOLOGIA"]);',
        'pm.expect(json.meta.sinInterpretacion).to.equal(false);'
      ),
    }),
    req({
      desc: 'Buscar un texto sin ninguna necesidad reconocible',
      metodo: 'GET',
      ruta: `${BUSCAR}?q=quiero%20comprar%20una%20bicicleta`,
      rol: null,
      status: 200,
      nota: 'No es un error: 200 con la lista vacía y sinInterpretacion.',
      tests: S.prueba(
        'data vacío y meta.sinInterpretacion true',
        'pm.expect(json.data).to.eql([]);',
        'pm.expect(json.meta).to.eql({ total: 0, limite: 50, interpretacion: [], sinInterpretacion: true });'
      ),
    }),
    req({
      desc: 'Buscar sin q ni etiquetas',
      metodo: 'GET',
      ruta: BUSCAR,
      rol: null,
      ...VALIDACION_400,
      tests: S.detallesIncluyen(['q']),
    }),
    req({
      desc: 'Buscar con una etiqueta que no existe',
      metodo: 'GET',
      ruta: `${BUSCAR}?etiquetas=NO_EXISTE`,
      rol: null,
      ...VALIDACION_400,
      tests: S.detallesIncluyen(['etiquetas']),
    }),
    req({
      desc: 'Buscar con etiquetas repetidas',
      metodo: 'GET',
      ruta: `${BUSCAR}?etiquetas=CIRUGIA,CIRUGIA`,
      rol: null,
      ...VALIDACION_400,
      tests: S.detallesIncluyen(['etiquetas']),
    }),
    req({
      desc: 'Buscar con más de 5 etiquetas',
      metodo: 'GET',
      ruta: `${BUSCAR}?etiquetas=VACUNACION,DERMATOLOGIA,ODONTOLOGIA,TRAUMATOLOGIA,IMAGENES,EMERGENCIAS`,
      rol: null,
      ...VALIDACION_400,
      tests: S.detallesIncluyen(['etiquetas']),
    }),
    req({
      desc: 'Buscar con lat pero sin lng',
      metodo: 'GET',
      ruta: `${BUSCAR}?q=piel&lat=-12.1219`,
      rol: null,
      ...VALIDACION_400,
      tests: S.detallesIncluyen(['lng']),
    }),
    req({
      desc: 'Definir especialidades siendo veterinaria',
      metodo: 'PUT',
      ruta: ESPECIALIDADES,
      rol: 'vet1Patitas',
      body: { etiquetas: ['FELINOS'] },
      ...ROL_403,
    }),
    req({
      desc: 'Definir especialidades siendo cliente',
      metodo: 'PUT',
      ruta: ESPECIALIDADES,
      rol: 'cliente',
      body: { etiquetas: ['FELINOS'] },
      ...ROL_403,
    }),
    req({
      desc: 'Definir especialidades sin token',
      metodo: 'PUT',
      ruta: ESPECIALIDADES,
      rol: null,
      body: { etiquetas: ['FELINOS'] },
      status: 401,
      code: 'TOKEN_INVALIDO',
    }),
    req({
      desc: 'Definir más de 5 especialidades',
      metodo: 'PUT',
      ruta: ESPECIALIDADES,
      rol: 'adminPatitas',
      body: { etiquetas: ['VACUNACION', 'DERMATOLOGIA', 'ODONTOLOGIA', 'TRAUMATOLOGIA', 'IMAGENES', 'EMERGENCIAS'] },
      ...VALIDACION_400,
      tests: S.detallesIncluyen(['etiquetas']),
    }),
    req({
      desc: 'Definir especialidades repetidas',
      metodo: 'PUT',
      ruta: ESPECIALIDADES,
      rol: 'adminPatitas',
      body: { etiquetas: ['CIRUGIA', 'CIRUGIA'] },
      ...VALIDACION_400,
      tests: S.detallesIncluyen(['etiquetas']),
    }),
    req({
      desc: 'Definir una especialidad que no existe en el catálogo',
      metodo: 'PUT',
      ruta: ESPECIALIDADES,
      rol: 'adminPatitas',
      body: { etiquetas: ['CIRUGIA', 'NO_EXISTE'] },
      ...VALIDACION_400,
      tests: S.detallesIncluyen(['etiquetas.1']),
    }),
    req({
      desc: 'Definir especialidades sin el campo etiquetas',
      metodo: 'PUT',
      ruta: ESPECIALIDADES,
      rol: 'adminPatitas',
      body: {},
      ...VALIDACION_400,
      tests: S.detallesIncluyen(['etiquetas']),
    }),
    req({
      desc: 'Definir especialidades enviando un clinicaId',
      metodo: 'PUT',
      ruta: ESPECIALIDADES,
      rol: 'adminPatitas',
      body: { etiquetas: [], clinicaId: '{{clinicaWasiId}}' },
      ...VALIDACION_400,
      requiere: ['clinicaWasiId'],
      nota: 'La clínica sale del token: el cuerpo no admite clinicaId (.strict).',
      tests: S.detallesIncluyen(['clinicaId']),
    }),
    req({
      desc: 'El administrador de Wasi define SUS especialidades',
      metodo: 'PUT',
      ruta: ESPECIALIDADES,
      rol: 'adminWasi',
      body: { etiquetas: ['FELINOS'] },
      status: 200,
      requiere: ['especialidadesOriginalesWasi'],
      nota: 'Solo toca las de Wasi (la clínica sale del token). Más abajo se restauran las originales.',
      tests: S.prueba('Wasi queda con FELINOS', 'pm.expect(json.data).to.eql(["FELINOS"]);'),
    }),
    req({
      desc: 'Las especialidades de Patitas no cambiaron (aislamiento entre clínicas)',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasSlug}}',
      rol: null,
      status: 200,
      ...paraPatitas,
      tests: S.prueba(
        'Patitas conserva las suyas y no tiene FELINOS',
        `pm.expect(json.data.especialidades).to.eql(${TEMPORALES});`,
        'pm.expect(json.data.especialidades).to.not.include("FELINOS");'
      ),
    }),
    req({
      desc: 'Crear un servicio con etiqueta',
      metodo: 'POST',
      ruta: '/servicios',
      rol: 'adminPatitas',
      body: conServicio('Postman etiqueta {{runId}}'),
      status: 201,
      nota: 'La etiqueta es opcional y de un catálogo cerrado. Este servicio se elimina al final de la carpeta.',
      tests: [
        ...S.prueba(
          'El servicio expone su etiqueta',
          'pm.expect(json.data.etiqueta).to.equal("NUTRICION");',
          'pm.expect(json.data.nombreIcono).to.equal("Activity");'
        ),
        ...S.guardar('servicioEtiquetadoId', 'json.data.id'),
      ],
    }),
    req({
      desc: 'Crear un servicio con una etiqueta que no existe',
      metodo: 'POST',
      ruta: '/servicios',
      rol: 'adminPatitas',
      body: { nombre: 'Postman etiqueta mala {{runId}}', nombreIcono: 'Activity', etiqueta: 'NO_EXISTE' },
      ...VALIDACION_400,
      tests: S.detallesIncluyen(['etiqueta']),
    }),
    req({
      desc: 'El catálogo público muestra la etiqueta del servicio',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasId}}/servicios',
      rol: null,
      status: 200,
      requiere: ['servicioEtiquetadoId'],
      tests: S.prueba(
        'El servicio nuevo sale con su etiqueta',
        `const s = json.data.find(function (x) { return x.id === ${V('servicioEtiquetadoId')}; });`,
        'pm.expect(s, "el servicio debe estar en el catálogo").to.be.an("object");',
        'pm.expect(s.etiqueta).to.equal("NUTRICION");'
      ),
    }),
    req({
      desc: 'Buscar por la etiqueta del servicio nuevo',
      metodo: 'GET',
      ruta: `${BUSCAR}?etiquetas=NUTRICION`,
      rol: null,
      status: 200,
      requiere: ['servicioEtiquetadoId', 'clinicaPatitasId'],
      tests: S.prueba(
        'Patitas aparece con «Ofrece el servicio» del servicio recién creado',
        clinicaEn('clinicaPatitasId'),
        'pm.expect(c, "Patitas debe aparecer").to.be.an("object");',
        `const m = c.coincidencias.find(function (x) { return x.tipo === "SERVICIO" && x.servicio.id === ${V('servicioEtiquetadoId')}; });`,
        'pm.expect(m, "debe haber una coincidencia con el servicio nuevo").to.be.an("object");',
        'pm.expect(m.etiqueta).to.equal("NUTRICION");',
        'pm.expect(m.texto).to.equal("Ofrece el servicio " + m.servicio.nombre);'
      ),
    }),
    req({
      desc: 'Reemplazar el servicio sin etiqueta la deja en null',
      metodo: 'PUT',
      ruta: '/servicios/{{servicioEtiquetadoId}}',
      rol: 'adminPatitas',
      body: { nombre: 'Postman etiqueta {{runId}}', nombreIcono: 'Activity' },
      status: 200,
      nota: 'PUT es un reemplazo completo: lo omitido (descripcion, precio, etiqueta) queda en null.',
      tests: S.prueba('La etiqueta vuelve a null', 'pm.expect(json.data.etiqueta).to.equal(null);'),
    }),
    req({
      desc: 'Eliminar el servicio con etiqueta (limpieza)',
      metodo: 'DELETE',
      ruta: '/servicios/{{servicioEtiquetadoId}}',
      rol: 'adminPatitas',
      status: 204,
    }),
    req({
      desc: 'Restaurar las especialidades originales de Wasi',
      metodo: 'PUT',
      ruta: ESPECIALIDADES,
      rol: 'adminWasi',
      bodyRaw: '{ "etiquetas": {{especialidadesOriginalesWasi}} }',
      status: 200,
      tests: S.prueba(
        'Wasi recupera exactamente sus especialidades originales',
        `pm.expect(JSON.stringify(json.data)).to.equal(${V('especialidadesOriginalesWasi')});`
      ),
    }),
    req({
      desc: 'Restaurar las especialidades originales de Patitas',
      metodo: 'PUT',
      ruta: ESPECIALIDADES,
      rol: 'adminPatitas',
      bodyRaw: '{ "etiquetas": {{especialidadesOriginalesPatitas}} }',
      status: 200,
      tests: S.prueba(
        'Patitas recupera exactamente sus especialidades originales',
        `pm.expect(JSON.stringify(json.data)).to.equal(${V('especialidadesOriginalesPatitas')});`
      ),
    }),
    req({
      desc: 'Comprobar que Patitas quedó como estaba (idempotencia)',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'adminPatitas',
      status: 200,
      requiere: ['especialidadesOriginalesPatitas'],
      tests: S.prueba(
        'Las especialidades son las del principio de la carpeta',
        `pm.expect(JSON.stringify(json.data.especialidades)).to.equal(${V('especialidadesOriginalesPatitas')});`
      ),
    }),
  ];
}

// ---------------------------------------------------------------------------
// 17 Logo y plantilla
// ---------------------------------------------------------------------------

const LOGO_DESCRIPCION =
  'Subida del logo de la clínica (POST /clinicas/mia/logo, multipart/form-data, campo "logo"), su descarga pública (GET /public/clinicas/{id}/logo), ' +
  'el borrado idempotente y la plantilla de la ficha (PUT /clinicas/mia/marca). Cubre el tipo por contenido (SVG y texto renombrado: 415), el límite de ' +
  '1 MiB (413), los roles (403) y el aislamiento entre clínicas. Los archivos de prueba salen de backend/postman/fixtures (los genera "npm run postman:build"): ' +
  'si usas el Runner de Postman, fija como Working directory la carpeta backend. Se limpia sola: borra los logos que sube y restaura la plantilla y el logoUrl originales.';

function carpetaLogo() {
  const LOGO = '/clinicas/mia/logo';
  const MARCA = '/clinicas/mia/marca';
  const PUBLICO = '/public/clinicas/{{clinicaPatitasId}}/logo';
  const ROL_403 = { status: 403, code: 'ROL_NO_PERMITIDO' };
  const paraPatitas = { requiere: ['clinicaPatitasId', 'clinicaPatitasSlug'] };
  const subir = (archivo, campo = 'logo') => ({ metodo: 'POST', ruta: LOGO, formdata: [{ key: campo, archivo }] });
  const bytesDe = (nombre) => FIXTURES[nombre].length;
  const REGEX_RUTA_LOGO = (variableId) =>
    `new RegExp("^/public/clinicas/" + ${V(variableId)} + "/logo\\\\?v=[0-9a-f]{8}$")`;
  const cabecerasDeLogo = (tipo, extension) =>
    S.prueba(
      `Sirve ${tipo} con las cabeceras de seguridad y de caché`,
      `pm.expect(pm.response.headers.get("Content-Type")).to.equal("${tipo}");`,
      'pm.expect(pm.response.headers.get("X-Content-Type-Options")).to.equal("nosniff");',
      'pm.expect(pm.response.headers.get("Content-Security-Policy")).to.equal("default-src \'none\'; sandbox");',
      `pm.expect(pm.response.headers.get("Content-Disposition")).to.equal('inline; filename="logo.${extension}"');`,
      'pm.expect(pm.response.headers.get("Cache-Control")).to.equal("public, max-age=31536000, immutable");',
      'pm.expect(pm.response.headers.get("Cross-Origin-Resource-Policy")).to.equal("cross-origin");'
    );

  return [
    req({
      desc: 'Ver mi clínica (guarda la plantilla original)',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'adminPatitas',
      status: 200,
      ...paraPatitas,
      nota: 'La plantilla original se restaura al final de la carpeta (idempotencia).',
      tests: [
        ...S.prueba(
          'Trae plantilla y logoArchivoUrl, y nunca la clave interna del archivo',
          'const c = json.data;',
          'pm.expect(["CLASICA", "EDITORIAL", "MOSAICO"]).to.include(c.plantilla);',
          'pm.expect(c).to.have.property("logoArchivoUrl");',
          'pm.expect(JSON.stringify(json)).to.not.include("logoClave");'
        ),
        ...S.guardar('plantillaOriginalPatitas', 'json.data.plantilla'),
      ],
    }),
    req({
      desc: 'Borrar el logo subido antes de empezar (idempotente)',
      metodo: 'DELETE',
      ruta: LOGO,
      rol: 'adminPatitas',
      status: 200,
      nota: 'Deja la clínica sin logo subido aunque una pasada anterior se hubiera interrumpido. Responde 200 aunque no hubiera nada que borrar.',
      tests: S.prueba(
        'Sin logo subido',
        'pm.expect(json.data.logoArchivoUrl).to.equal(null);',
        'pm.expect(json.message).to.equal("Logo eliminado");'
      ),
    }),
    req({
      desc: 'Pedir el logo de una clínica sin logo subido',
      metodo: 'GET',
      ruta: PUBLICO,
      rol: null,
      status: 404,
      code: 'LOGO_NO_ENCONTRADO',
      requiere: ['clinicaPatitasId'],
    }),
    req({
      desc: 'Subir un PNG como administrador',
      ...subir('logo.png'),
      rol: 'adminPatitas',
      status: 200,
      ...paraPatitas,
      tests: [
        ...S.prueba(
          'La clínica trae logoArchivoUrl con ?v= y logoUrl en null (son excluyentes)',
          'const c = json.data;',
          `pm.expect(c.id).to.equal(${V('clinicaPatitasId')});`,
          `pm.expect(c.logoArchivoUrl).to.match(${REGEX_RUTA_LOGO('clinicaPatitasId')});`,
          'pm.expect(c.logoUrl).to.equal(null);',
          'pm.expect(json.message).to.equal("Logo actualizado");',
          'pm.expect(JSON.stringify(json)).to.not.include("logoClave");',
          'pm.expect(JSON.stringify(json)).to.not.include("logos/");'
        ),
        ...S.guardar('logoArchivoUrlPatitas', 'json.data.logoArchivoUrl'),
      ],
    }),
    req({
      desc: 'Descargar el logo sin token (imagen con cabeceras de seguridad)',
      metodo: 'GET',
      ruta: PUBLICO,
      rol: null,
      status: 200,
      requiere: ['clinicaPatitasId'],
      nota: 'El cuerpo es la imagen, no JSON: el script de la colección no le exige el envelope.',
      tests: [
        ...cabecerasDeLogo('image/png', 'png'),
        ...S.prueba('Los bytes son los del PNG subido', `pm.expect(pm.response.stream.length).to.equal(${bytesDe('logo.png')});`),
      ],
    }),
    req({
      desc: 'Descargar el logo con ?v= (la versión solo sirve para la caché)',
      metodo: 'GET',
      ruta: `${PUBLICO}?v=00000000`,
      rol: null,
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: S.prueba(
        'Se ignora ?v= y sirve el mismo logo',
        'pm.expect(pm.response.headers.get("Content-Type")).to.equal("image/png");',
        `pm.expect(pm.response.stream.length).to.equal(${bytesDe('logo.png')});`
      ),
    }),
    req({
      desc: 'La ficha pública trae la misma ruta del logo',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasSlug}}',
      rol: null,
      status: 200,
      requiere: ['logoArchivoUrlPatitas'],
      tests: S.prueba(
        'logoArchivoUrl de la ficha es el que devolvió la subida',
        `pm.expect(json.data.logoArchivoUrl).to.equal(${V('logoArchivoUrlPatitas')});`,
        'pm.expect(JSON.stringify(json)).to.not.include("logoClave");'
      ),
    }),
    req({
      desc: 'Reemplazar el logo por un JPEG',
      ...subir('logo-2.jpg'),
      rol: 'adminPatitas',
      status: 200,
      requiere: ['clinicaPatitasId', 'logoArchivoUrlPatitas'],
      nota: 'El tipo sale de los bytes, no de la extensión. El archivo anterior se borra del almacén.',
      tests: [
        ...S.prueba(
          'La versión (?v=) cambia al reemplazar el logo',
          'const c = json.data;',
          `pm.expect(c.logoArchivoUrl).to.match(${REGEX_RUTA_LOGO('clinicaPatitasId')});`,
          `pm.expect(c.logoArchivoUrl).to.not.equal(${V('logoArchivoUrlPatitas')});`
        ),
        ...S.guardar('logoArchivoUrlPatitas', 'json.data.logoArchivoUrl'),
      ],
    }),
    req({
      desc: 'Descargar el logo reemplazado (ahora JPEG)',
      metodo: 'GET',
      ruta: PUBLICO,
      rol: null,
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: [
        ...cabecerasDeLogo('image/jpeg', 'jpg'),
        ...S.prueba('Los bytes son los del JPEG', `pm.expect(pm.response.stream.length).to.equal(${bytesDe('logo-2.jpg')});`),
      ],
    }),
    req({
      desc: 'Subir un archivo de más de 1 MiB',
      ...subir('logo-grande.png'),
      rol: 'adminPatitas',
      status: 413,
      code: 'ARCHIVO_DEMASIADO_GRANDE',
    }),
    req({
      desc: 'Subir un SVG (no se admite)',
      ...subir('logo.svg'),
      rol: 'adminPatitas',
      status: 415,
      code: 'TIPO_ARCHIVO_NO_PERMITIDO',
      nota: 'El SVG puede llevar scripts: solo se admiten PNG, JPEG y WebP.',
    }),
    req({
      desc: 'Subir un texto renombrado a .png',
      ...subir('no-es-imagen.png'),
      rol: 'adminPatitas',
      status: 415,
      code: 'TIPO_ARCHIVO_NO_PERMITIDO',
      nota: 'Newman declara image/png por la extensión; el servidor ignora el nombre y el tipo declarado y mira los primeros bytes.',
    }),
    req({
      desc: 'Subir sin ningún archivo',
      metodo: 'POST',
      ruta: LOGO,
      rol: 'adminPatitas',
      body: {},
      status: 400,
      code: 'ARCHIVO_REQUERIDO',
    }),
    req({
      desc: 'Subir el archivo en un campo distinto de "logo"',
      ...subir('logo.png', 'foto'),
      rol: 'adminPatitas',
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['foto']),
    }),
    req({
      desc: 'Subir un logo siendo veterinaria',
      ...subir('logo.png'),
      rol: 'vet1Patitas',
      ...ROL_403,
    }),
    req({
      desc: 'Subir un logo siendo cliente',
      ...subir('logo.png'),
      rol: 'cliente',
      ...ROL_403,
    }),
    req({
      desc: 'Subir un logo sin token',
      ...subir('logo.png'),
      rol: null,
      status: 401,
      code: 'TOKEN_INVALIDO',
    }),
    req({
      desc: 'Aislamiento: el administrador de Wasi sube SU logo',
      ...subir('logo.png'),
      rol: 'adminWasi',
      status: 200,
      requiere: ['clinicaWasiId'],
      tests: [
        ...S.prueba(
          'La clínica cambiada es la de Wasi, no la de Patitas',
          'const c = json.data;',
          `pm.expect(c.id).to.equal(${V('clinicaWasiId')});`,
          `pm.expect(c.logoArchivoUrl).to.match(${REGEX_RUTA_LOGO('clinicaWasiId')});`
        ),
        ...S.guardar('logoArchivoUrlWasi', 'json.data.logoArchivoUrl'),
      ],
    }),
    req({
      desc: 'Aislamiento: el logo de Patitas no cambió con la subida de Wasi',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasSlug}}',
      rol: null,
      status: 200,
      requiere: ['logoArchivoUrlPatitas', 'logoArchivoUrlWasi'],
      tests: S.prueba(
        'Cada clínica conserva su propio logo',
        `pm.expect(json.data.logoArchivoUrl).to.equal(${V('logoArchivoUrlPatitas')});`,
        `pm.expect(json.data.logoArchivoUrl).to.not.equal(${V('logoArchivoUrlWasi')});`
      ),
    }),
    req({
      desc: 'Borrar el logo de Wasi',
      metodo: 'DELETE',
      ruta: LOGO,
      rol: 'adminWasi',
      status: 200,
      requiere: ['clinicaWasiId'],
      tests: S.prueba(
        'Wasi queda sin logo subido',
        `pm.expect(json.data.id).to.equal(${V('clinicaWasiId')});`,
        'pm.expect(json.data.logoArchivoUrl).to.equal(null);'
      ),
    }),
    req({
      desc: 'Borrar el logo siendo veterinaria',
      metodo: 'DELETE',
      ruta: LOGO,
      rol: 'vet1Patitas',
      ...ROL_403,
    }),
    req({
      desc: 'Borrar el logo sin token',
      metodo: 'DELETE',
      ruta: LOGO,
      rol: null,
      status: 401,
      code: 'TOKEN_INVALIDO',
    }),
    req({
      desc: 'Un logoUrl no nulo borra el logo subido (son excluyentes)',
      metodo: 'PUT',
      ruta: MARCA,
      rol: 'adminPatitas',
      body: { logoUrl: 'https://cdn.vetsaas.test/logo-postman.png' },
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: S.prueba(
        'Queda el logo por URL y el subido desaparece',
        'pm.expect(json.data.logoUrl).to.equal("https://cdn.vetsaas.test/logo-postman.png");',
        'pm.expect(json.data.logoArchivoUrl).to.equal(null);'
      ),
    }),
    req({
      desc: 'El logo subido ya no se sirve (solo queda la URL)',
      metodo: 'GET',
      ruta: PUBLICO,
      rol: null,
      status: 404,
      code: 'LOGO_NO_ENCONTRADO',
      requiere: ['clinicaPatitasId'],
    }),
    req({
      desc: 'Quitar el logoUrl de la prueba (restaura el original)',
      metodo: 'PUT',
      ruta: MARCA,
      rol: 'adminPatitas',
      body: { logoUrl: null },
      status: 200,
      tests: S.prueba('Sin logo por URL', 'pm.expect(json.data.logoUrl).to.equal(null);'),
    }),
    req({
      desc: 'Borrar el logo de Patitas dos veces (idempotente): primero subir',
      ...subir('logo.png'),
      rol: 'adminPatitas',
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: S.prueba('Tiene logo subido', `pm.expect(json.data.logoArchivoUrl).to.match(${REGEX_RUTA_LOGO('clinicaPatitasId')});`),
    }),
    req({
      desc: 'Borrar el logo de Patitas',
      metodo: 'DELETE',
      ruta: LOGO,
      rol: 'adminPatitas',
      status: 200,
      tests: S.prueba('Sin logo subido', 'pm.expect(json.data.logoArchivoUrl).to.equal(null);'),
    }),
    req({
      desc: 'Borrar el logo de Patitas otra vez (idempotente)',
      metodo: 'DELETE',
      ruta: LOGO,
      rol: 'adminPatitas',
      status: 200,
      nota: 'Repetir el borrado no es un error: responde 200 con la clínica sin logo.',
      tests: S.prueba('Sigue sin logo subido', 'pm.expect(json.data.logoArchivoUrl).to.equal(null);'),
    }),
    req({
      desc: 'Pedir el logo tras borrarlo',
      metodo: 'GET',
      ruta: PUBLICO,
      rol: null,
      status: 404,
      code: 'LOGO_NO_ENCONTRADO',
      requiere: ['clinicaPatitasId'],
    }),
    req({
      desc: 'Pedir el logo de una clínica que no existe',
      metodo: 'GET',
      ruta: '/public/clinicas/{{uuidInexistente}}/logo',
      rol: null,
      status: 404,
      code: 'LOGO_NO_ENCONTRADO',
    }),
    req({
      desc: 'Pedir el logo con un id que no es UUID',
      metodo: 'GET',
      ruta: '/public/clinicas/no-es-uuid/logo',
      rol: null,
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['clinicaId']),
    }),
    req({
      desc: 'Cambiar la plantilla de la ficha a MOSAICO',
      metodo: 'PUT',
      ruta: MARCA,
      rol: 'adminPatitas',
      body: { plantilla: 'MOSAICO' },
      status: 200,
      requiere: ['plantillaOriginalPatitas', 'clinicaPatitasId'],
      nota: 'PUT parcial: solo cambia la plantilla. La original se restaura más abajo.',
      tests: S.prueba(
        'La plantilla cambia y lo demás no se toca',
        'pm.expect(json.data.plantilla).to.equal("MOSAICO");',
        `pm.expect(json.data.id).to.equal(${V('clinicaPatitasId')});`
      ),
    }),
    req({
      desc: 'La plantilla nueva se ve en la ficha pública',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaPatitasSlug}}',
      rol: null,
      status: 200,
      tests: S.prueba('La ficha pública trae plantilla MOSAICO', 'pm.expect(json.data.plantilla).to.equal("MOSAICO");'),
    }),
    req({
      desc: 'La plantilla también viaja en la búsqueda de clínicas cercanas',
      metodo: 'GET',
      ruta: `/public/clinicas/cercanas?${LIMA}`,
      rol: null,
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: S.prueba(
        'Patitas aparece con su plantilla y sin clave interna',
        `const c = json.data.find(function (x) { return x.id === ${V('clinicaPatitasId')}; });`,
        'pm.expect(c, "Patitas debe estar en /cercanas").to.be.an("object");',
        'pm.expect(c.plantilla).to.equal("MOSAICO");',
        'pm.expect(c).to.have.property("logoArchivoUrl");',
        'pm.expect(JSON.stringify(json)).to.not.include("logoClave");'
      ),
    }),
    req({
      desc: 'La plantilla de Wasi no cambia',
      metodo: 'GET',
      ruta: '/clinicas/mia',
      rol: 'adminWasi',
      status: 200,
      requiere: ['clinicaWasiId'],
      tests: S.prueba('Wasi sigue con su plantilla (no es MOSAICO)', 'pm.expect(json.data.plantilla).to.not.equal("MOSAICO");'),
    }),
    req({
      desc: 'Cambiar la plantilla a un valor que no existe',
      metodo: 'PUT',
      ruta: MARCA,
      rol: 'adminPatitas',
      body: { plantilla: 'FUTURISTA' },
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['plantilla']),
    }),
    req({
      desc: 'Restaurar la plantilla original',
      metodo: 'PUT',
      ruta: MARCA,
      rol: 'adminPatitas',
      body: { plantilla: '{{plantillaOriginalPatitas}}' },
      status: 200,
      requiere: ['plantillaOriginalPatitas'],
      tests: S.prueba('Vuelve la plantilla de antes', `pm.expect(json.data.plantilla).to.equal(${V('plantillaOriginalPatitas')});`),
    }),
  ];
}

const TIENDA_DESCRIPCION =
  'Tienda de la clínica: el administrador de Patitas Felices crea y modifica productos y su imagen (multipart), el veterinario solo consulta, ' +
  'el catálogo público solo muestra los activos, y el cliente hace pedidos para recoger y pagar en la clínica (el total lo calcula el servidor). ' +
  'Confirmar un pedido descuenta el stock y cancelarlo lo devuelve; el stock insuficiente da 409. Todos los pedidos de la pasada acaban en un estado ' +
  'final y los productos quedan INACTIVOS (los que se pidieron no se pueden borrar), así que la carpeta se puede repetir.';

function carpetaTienda() {
  const PROD = '/productos';
  const PEDIDOS = '/pedidos';
  const PUB = '/public/clinicas/{{clinicaPatitasId}}/productos';
  const paraPatitas = { requiere: ['clinicaPatitasId', 'runId'] };
  const ROL_403 = { status: 403, code: 'ROL_NO_PERMITIDO' };
  const subir = (archivo, campo = 'imagen') => ({
    metodo: 'POST',
    ruta: `${PROD}/{{productoTiendaId}}/imagen`,
    formdata: [{ key: campo, archivo }],
  });
  const lineas = (...pares) => ({
    items: pares.map(([variable, cantidad]) => ({ productoId: `{{${variable}}}`, cantidad })),
  });
  const PA = 'productoTiendaId';
  const PB = 'productoTienda2Id';
  const enLista = (variable) => `json.data.find(function (p) { return p.id === ${V(variable)}; })`;
  const cabecerasImagen = (tipo, extension) =>
    S.prueba(
      `Sirve ${tipo} con las cabeceras de seguridad y de caché`,
      `pm.expect(pm.response.headers.get("Content-Type")).to.equal("${tipo}");`,
      'pm.expect(pm.response.headers.get("X-Content-Type-Options")).to.equal("nosniff");',
      'pm.expect(pm.response.headers.get("Content-Security-Policy")).to.equal("default-src \'none\'; sandbox");',
      `pm.expect(pm.response.headers.get("Content-Disposition")).to.equal('inline; filename="producto.${extension}"');`,
      'pm.expect(pm.response.headers.get("Cache-Control")).to.equal("public, max-age=31536000, immutable");',
      'pm.expect(pm.response.headers.get("Cross-Origin-Resource-Policy")).to.equal("cross-origin");'
    );
  const estadoPedido = (estado) => S.prueba(`El pedido queda ${estado}`, `pm.expect(json.data.estado).to.equal(${S.q(estado)});`);
  const stockDe = (variable, esperado) =>
    S.prueba(
      `El stock del producto es ${esperado}`,
      `const p = ${enLista(variable)};`,
      'pm.expect(p, "el producto debe estar en la lista").to.be.an("object");',
      `pm.expect(p.stock).to.equal(${esperado});`
    );
  const crearPedido = (desc, variable, cantidad, guardarEn) =>
    req({
      desc,
      metodo: 'POST',
      ruta: PEDIDOS,
      rol: 'cliente',
      body: lineas([variable, cantidad]),
      status: 201,
      requiere: [variable],
      tests: [...estadoPedido('PENDIENTE'), ...S.guardar(guardarEn, 'json.data.id')],
    });
  const cambiar = (desc, variableId, rol, body, status, extra = {}) =>
    req({
      desc,
      metodo: 'PATCH',
      ruta: `${PEDIDOS}/{{${variableId}}}/estado`,
      rol,
      body,
      status,
      requiere: [variableId],
      ...extra,
    });

  return [
    // --- Catálogo (ADMIN_CLINICA gestiona; VETERINARIO solo consulta) -----------------------------
    req({
      desc: 'Crear el producto A (alimento, stock 5)',
      metodo: 'POST',
      ruta: PROD,
      rol: 'adminPatitas',
      body: { nombre: 'Tienda {{runId}} A', descripcion: 'Producto de prueba A', precio: 10.1, stock: 5, categoria: 'ALIMENTO' },
      status: 201,
      ...paraPatitas,
      tests: [
        ...S.prueba(
          'Producto de la clínica del token, con precio numérico y sin imagen',
          'pm.expect(json.data.clinicaId).to.equal(' + V('clinicaPatitasId') + ');',
          'pm.expect(json.data.precio).to.equal(10.1);',
          'pm.expect(json.data).to.include({ stock: 5, categoria: "ALIMENTO", activo: true });',
          'pm.expect(json.data.imagenUrl).to.equal(null);',
          'pm.expect(JSON.stringify(json)).to.not.include("imagenClave");'
        ),
        ...S.guardar(PA, 'json.data.id'),
      ],
    }),
    req({
      desc: 'Crear el producto B (accesorio, stock 2)',
      metodo: 'POST',
      ruta: PROD,
      rol: 'adminPatitas',
      body: { nombre: 'Tienda {{runId}} B', precio: 3, stock: 2, categoria: 'ACCESORIO' },
      status: 201,
      ...paraPatitas,
      tests: S.guardar(PB, 'json.data.id'),
    }),
    req({
      desc: 'Crear un producto con el mismo nombre en mayúsculas',
      metodo: 'POST',
      ruta: PROD,
      rol: 'adminPatitas',
      body: { nombre: 'TIENDA {{runId}} A', precio: 1 },
      status: 409,
      code: 'PRODUCTO_DUPLICADO',
      nota: 'El nombre es único por clínica sin distinguir mayúsculas. El runId solo tiene minúsculas y dígitos, así que "TIENDA ... A" difiere solo en la caja.',
      requiere: ['runId'],
    }),
    req({
      desc: 'Crear un producto con clinicaId en el cuerpo (la clínica sale del token)',
      metodo: 'POST',
      ruta: PROD,
      rol: 'adminPatitas',
      body: { nombre: 'Intruso {{runId}}', precio: 1, clinicaId: '{{clinicaWasiId}}' },
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: ['clinicaWasiId', 'runId'],
      tests: S.detallesIncluyen(['clinicaId']),
    }),
    req({
      desc: 'Crear un producto con precio de 3 decimales',
      metodo: 'POST',
      ruta: PROD,
      rol: 'adminPatitas',
      body: { nombre: 'Decimales {{runId}}', precio: 1.234 },
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: ['runId'],
      tests: S.detallesIncluyen(['precio']),
    }),
    req({
      desc: 'El veterinario intenta crear un producto',
      metodo: 'POST',
      ruta: PROD,
      rol: 'vet1Patitas',
      body: { nombre: 'Del veterinario {{runId}}', precio: 1 },
      ...ROL_403,
      requiere: ['runId'],
    }),
    req({
      desc: 'Listar mis productos filtrando por el runId de la pasada',
      metodo: 'GET',
      ruta: `${PROD}?q={{runId}}`,
      rol: 'adminPatitas',
      status: 200,
      ...paraPatitas,
      tests: S.prueba(
        'Están los dos productos y la meta de paginación es coherente',
        `pm.expect(${enLista(PA)}, "producto A").to.be.an("object");`,
        `pm.expect(${enLista(PB)}, "producto B").to.be.an("object");`,
        'pm.expect(json.data.length).to.equal(2);',
        'pm.expect(json.meta).to.eql({ total: 2, pagina: 1, limite: 12, paginas: 1 });'
      ),
      requiere: [PA, PB, 'runId'],
    }),
    req({
      desc: 'Listar con paginación (limite 1, página 2)',
      metodo: 'GET',
      ruta: `${PROD}?q={{runId}}&limite=1&pagina=2`,
      rol: 'adminPatitas',
      status: 200,
      requiere: ['runId'],
      tests: S.prueba('Una sola fila y la meta indica 2 páginas', 'pm.expect(json.data.length).to.equal(1);', 'pm.expect(json.meta).to.eql({ total: 2, pagina: 2, limite: 1, paginas: 2 });'),
    }),
    req({
      desc: 'Listar con un límite fuera de rango',
      metodo: 'GET',
      ruta: `${PROD}?limite=500`,
      rol: 'adminPatitas',
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['limite']),
    }),
    req({
      desc: 'El veterinario consulta los productos (solo lectura)',
      metodo: 'GET',
      ruta: `${PROD}?q={{runId}}`,
      rol: 'vet1Patitas',
      status: 200,
      requiere: [PA, 'runId'],
      tests: S.prueba('Ve los productos de su clínica', `pm.expect(${enLista(PA)}).to.be.an("object");`),
    }),
    req({ desc: 'El cliente intenta listar los productos del panel', metodo: 'GET', ruta: PROD, rol: 'cliente', ...ROL_403 }),
    req({
      desc: 'Consultar un producto por su id (el veterinario también puede)',
      metodo: 'GET',
      ruta: `${PROD}/{{${PA}}}`,
      rol: 'vet1Patitas',
      status: 200,
      requiere: [PA],
      tests: S.prueba('Devuelve el producto pedido', `pm.expect(json.data.id).to.equal(${V(PA)});`),
    }),
    req({
      desc: 'Otra clínica intenta consultar el producto A',
      metodo: 'GET',
      ruta: `${PROD}/{{${PA}}}`,
      rol: 'adminWasi',
      status: 404,
      code: 'PRODUCTO_NO_ENCONTRADO',
      requiere: [PA],
    }),
    req({
      desc: 'Reemplazar un producto sin enviar el stock (el PUT exige el producto completo)',
      metodo: 'PUT',
      ruta: `${PROD}/{{${PA}}}`,
      rol: 'adminPatitas',
      body: { nombre: 'Producto incompleto', precio: 10, categoria: 'OTRO', activo: true },
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: [PA],
      tests: S.detallesIncluyen(['stock']),
    }),
    req({
      desc: 'Otra clínica intenta reemplazar el producto A',
      metodo: 'PUT',
      ruta: `${PROD}/{{${PA}}}`,
      rol: 'adminWasi',
      body: { nombre: 'Ajeno', precio: 1, stock: 1, categoria: 'OTRO', activo: true },
      status: 404,
      code: 'PRODUCTO_NO_ENCONTRADO',
      requiere: [PA],
    }),
    req({
      desc: 'Otra clínica intenta modificar el producto A',
      metodo: 'PATCH',
      ruta: `${PROD}/{{${PA}}}`,
      rol: 'adminWasi',
      body: { precio: 1 },
      status: 404,
      code: 'PRODUCTO_NO_ENCONTRADO',
      requiere: [PA],
    }),
    req({
      desc: 'Modificar solo la descripción del producto A (el resto no cambia)',
      metodo: 'PATCH',
      ruta: `${PROD}/{{${PA}}}`,
      rol: 'adminPatitas',
      body: { descripcion: 'Descripción actualizada' },
      status: 200,
      requiere: [PA],
      tests: S.prueba('Cambia la descripción y conserva precio y stock', 'pm.expect(json.data.descripcion).to.equal("Descripción actualizada");', 'pm.expect(json.data.precio).to.equal(10.1);', 'pm.expect(json.data.stock).to.equal(5);'),
    }),
    req({
      desc: 'Modificar con un cuerpo vacío',
      metodo: 'PATCH',
      ruta: `${PROD}/{{${PA}}}`,
      rol: 'adminPatitas',
      body: {},
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: [PA],
    }),

    // --- Imagen del producto (multipart) -----------------------------------------------------------
    req({
      desc: 'Subir un PNG como imagen del producto A',
      ...subir('logo.png'),
      rol: 'adminPatitas',
      status: 200,
      requiere: [PA, 'clinicaPatitasId'],
      tests: S.prueba(
        'imagenUrl apunta a la ruta pública del producto',
        `pm.expect(json.data.imagenUrl).to.match(new RegExp("^/public/clinicas/" + ${V('clinicaPatitasId')} + "/productos/" + ${V(PA)} + "/imagen\\\\?v=[0-9a-f]{8}$"));`,
        'pm.expect(JSON.stringify(json)).to.not.include("imagenClave");'
      ),
    }),
    req({
      desc: 'Subir un SVG (se rechaza por sus bytes)',
      ...subir('logo.svg'),
      rol: 'adminPatitas',
      status: 415,
      code: 'TIPO_ARCHIVO_NO_PERMITIDO',
      requiere: [PA],
    }),
    req({
      desc: 'Subir un texto renombrado .png',
      ...subir('no-es-imagen.png'),
      rol: 'adminPatitas',
      status: 415,
      code: 'TIPO_ARCHIVO_NO_PERMITIDO',
      requiere: [PA],
    }),
    req({
      desc: 'Subir un archivo de más de 1 MiB',
      ...subir('logo-grande.png'),
      rol: 'adminPatitas',
      status: 413,
      code: 'ARCHIVO_DEMASIADO_GRANDE',
      requiere: [PA],
    }),
    req({
      desc: 'Subir el archivo en un campo que no es `imagen`',
      ...subir('logo.png', 'logo'),
      rol: 'adminPatitas',
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: [PA],
    }),
    req({
      desc: 'El veterinario intenta subir una imagen',
      ...subir('logo.png'),
      rol: 'vet1Patitas',
      ...ROL_403,
      requiere: [PA],
    }),
    req({
      desc: 'Otra clínica intenta subir una imagen al producto A',
      ...subir('logo.png'),
      rol: 'adminWasi',
      status: 404,
      code: 'PRODUCTO_NO_ENCONTRADO',
      requiere: [PA],
    }),

    // --- Catálogo público (sin token) -----------------------------------------------------------------
    req({
      desc: 'Ver la tienda pública de la clínica',
      metodo: 'GET',
      ruta: `${PUB}?q={{runId}}`,
      rol: null,
      status: 200,
      requiere: ['clinicaPatitasId', PA, 'runId'],
      tests: S.prueba(
        'Muestra los productos activos con imagenUrl y sin datos internos',
        `const a = ${enLista(PA)};`,
        'pm.expect(a, "producto A").to.be.an("object");',
        'pm.expect(a.imagenUrl).to.be.a("string");',
        'pm.expect(a).to.not.have.property("clinicaId");',
        'pm.expect(a).to.not.have.property("activo");',
        'pm.expect(json.meta.total).to.equal(2);'
      ),
    }),
    req({
      desc: 'Ver el detalle público del producto A con su clínica',
      metodo: 'GET',
      ruta: `/public/productos/{{${PA}}}`,
      rol: null,
      status: 200,
      requiere: ['clinicaPatitasId', PA],
      tests: S.prueba(
        'Devuelve el producto con la clínica que lo vende',
        'pm.expect(json.data.clinica.id).to.equal(pm.variables.get("clinicaPatitasId"));',
        'pm.expect(json.data).to.not.have.property("activo");',
        'pm.expect(json.data).to.not.have.property("imagenClave");'
      ),
    }),
    req({
      desc: 'Descargar la imagen del producto sin token',
      metodo: 'GET',
      ruta: `${PUB}/{{${PA}}}/imagen`,
      rol: null,
      status: 200,
      requiere: ['clinicaPatitasId', PA],
      nota: 'El cuerpo es la imagen, no JSON: el script de la colección no le exige el envelope.',
      tests: [...cabecerasImagen('image/png', 'png'), ...S.prueba('Los bytes son los del PNG subido', `pm.expect(pm.response.stream.length).to.equal(${FIXTURES['logo.png'].length});`)],
    }),
    req({
      desc: 'Pedir la imagen con el id de producto de otra clínica',
      metodo: 'GET',
      ruta: '/public/clinicas/{{clinicaWasiId}}/productos/{{' + PA + '}}/imagen',
      rol: null,
      status: 404,
      code: 'IMAGEN_NO_ENCONTRADA',
      requiere: ['clinicaWasiId', PA],
    }),
    req({
      desc: 'Pedir la tienda de una clínica que no existe',
      metodo: 'GET',
      ruta: '/public/clinicas/{{uuidInexistente}}/productos',
      rol: null,
      status: 404,
      code: 'CLINICA_NO_ENCONTRADA',
    }),

    // --- Pedidos del cliente ------------------------------------------------------------------------------
    req({ desc: 'Hacer un pedido sin iniciar sesión', metodo: 'POST', ruta: PEDIDOS, rol: null, body: lineas([PA, 1]), status: 401, code: 'TOKEN_INVALIDO', requiere: [PA] }),
    req({ desc: 'El administrador intenta hacer un pedido (solo el cliente pide)', metodo: 'POST', ruta: PEDIDOS, rol: 'adminPatitas', body: lineas([PA, 1]), ...ROL_403, requiere: [PA] }),
    req({
      desc: 'Hacer el pedido A: 3 del producto A y 2 del producto B',
      metodo: 'POST',
      ruta: PEDIDOS,
      rol: 'cliente',
      body: { ...lineas([PA, 3], [PB, 2]), notaCliente: 'Paso el sábado', metodoPago: 'YAPE_PLIN' },
      status: 201,
      requiere: [PA, PB],
      tests: [
        ...S.prueba(
          'Pedido PENDIENTE con el total calculado por el servidor y vista del cliente (sin contacto)',
          'pm.expect(json.data.estado).to.equal("PENDIENTE");',
          'pm.expect(json.data.total).to.equal(36.3);',
          'pm.expect(json.data.metodoPago).to.equal("YAPE_PLIN");',
          'pm.expect(json.data.items.length).to.equal(2);',
          'pm.expect(json.data.codigo).to.equal(json.data.id.slice(0, 8).toUpperCase());',
          'pm.expect(json.data).to.not.have.property("cliente");',
          'pm.expect(json.data).to.not.have.property("leido");'
        ),
        ...S.guardar('pedidoAId', 'json.data.id'),
      ],
    }),
    req({
      desc: 'Pedir más unidades de las que hay en stock',
      metodo: 'POST',
      ruta: PEDIDOS,
      rol: 'cliente',
      body: lineas([PB, 3]),
      status: 409,
      code: 'STOCK_INSUFICIENTE',
      requiere: [PB],
      tests: S.prueba('details trae lo solicitado y lo disponible', 'const d = json.error.details[0];', 'pm.expect(d).to.include({ solicitado: 3, disponible: 2 });'),
    }),
    req({
      desc: 'Intentar fijar el precio desde el cliente',
      metodo: 'POST',
      ruta: PEDIDOS,
      rol: 'cliente',
      body: { items: [{ productoId: '{{' + PA + '}}', cantidad: 1, precio: 0.01 }] },
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: [PA],
    }),
    req({
      desc: 'Crear un producto en OTRA clínica (Wasi) para probar el pedido mixto',
      metodo: 'POST',
      ruta: PROD,
      rol: 'adminWasi',
      body: { nombre: 'Tienda {{runId}} Wasi', precio: 5, stock: 4 },
      status: 201,
      requiere: ['runId'],
      tests: S.guardar('productoWasiTiendaId', 'json.data.id'),
    }),
    req({
      desc: 'Pedido con productos de dos clínicas',
      metodo: 'POST',
      ruta: PEDIDOS,
      rol: 'cliente',
      body: lineas([PA, 1], ['productoWasiTiendaId', 1]),
      status: 422,
      code: 'PEDIDO_MULTICLINICA',
      requiere: [PA, 'productoWasiTiendaId'],
    }),
    req({
      desc: 'Pedido con un producto que no existe',
      metodo: 'POST',
      ruta: PEDIDOS,
      rol: 'cliente',
      body: lineas(['uuidInexistente', 1]),
      status: 422,
      code: 'PRODUCTO_NO_DISPONIBLE',
    }),
    req({
      desc: 'Un pedido PENDIENTE no descuenta stock',
      metodo: 'GET',
      ruta: `${PROD}?q={{runId}}`,
      rol: 'adminPatitas',
      status: 200,
      requiere: [PA, PB, 'runId'],
      tests: [...stockDe(PA, 5), ...stockDe(PB, 2)],
    }),
    req({
      desc: 'El cliente ve sus pedidos (sin datos de contacto)',
      metodo: 'GET',
      ruta: PEDIDOS,
      rol: 'cliente',
      status: 200,
      requiere: ['pedidoAId'],
      tests: S.prueba(
        'Incluye el pedido A y ninguna fila trae el contacto',
        `const p = json.data.find(function (x) { return x.id === ${V('pedidoAId')}; });`,
        'pm.expect(p, "pedido A").to.be.an("object");',
        'json.data.forEach(function (x) { pm.expect(x).to.not.have.property("cliente"); });',
        'pm.expect(json.meta).to.have.keys(["total", "pagina", "limite", "paginas"]);'
      ),
    }),
    req({
      desc: 'El administrador ve los pedidos de su clínica con el contacto del cliente',
      metodo: 'GET',
      ruta: `${PEDIDOS}?estado=PENDIENTE`,
      rol: 'adminPatitas',
      status: 200,
      requiere: ['pedidoAId'],
      tests: S.prueba(
        'El pedido A trae leido=false y el correo del cliente',
        `const p = json.data.find(function (x) { return x.id === ${V('pedidoAId')}; });`,
        'pm.expect(p, "pedido A").to.be.an("object");',
        'pm.expect(p.leido).to.equal(false);',
        `pm.expect(p.cliente.email).to.equal(${V('emailCliente')});`,
        'pm.expect(p.cliente).to.not.have.property("password");'
      ),
    }),
    req({
      desc: 'El veterinario consulta los pedidos (solo lectura)',
      metodo: 'GET',
      ruta: PEDIDOS,
      rol: 'vet1Patitas',
      status: 200,
      requiere: ['pedidoAId'],
      tests: S.prueba('Ve los pedidos de su clínica', `pm.expect(json.data.some(function (x) { return x.id === ${V('pedidoAId')}; })).to.equal(true);`),
    }),
    req({
      desc: 'Contadores de la insignia de pedidos',
      metodo: 'GET',
      ruta: `${PEDIDOS}/resumen`,
      rol: 'adminPatitas',
      status: 200,
      tests: S.prueba('Hay al menos un pendiente sin leer', 'pm.expect(json.data.pendientes).to.be.at.least(1);', 'pm.expect(json.data.noLeidos).to.be.at.least(1);'),
    }),
    req({ desc: 'El veterinario no tiene la insignia de pedidos', metodo: 'GET', ruta: `${PEDIDOS}/resumen`, rol: 'vet1Patitas', ...ROL_403 }),
    req({
      desc: 'Otra clínica pide el pedido A',
      metodo: 'GET',
      ruta: `${PEDIDOS}/{{pedidoAId}}`,
      rol: 'adminWasi',
      status: 404,
      code: 'PEDIDO_NO_ENCONTRADO',
      requiere: ['pedidoAId'],
    }),
    req({
      desc: 'Marcar el pedido A como leído',
      metodo: 'PATCH',
      ruta: `${PEDIDOS}/{{pedidoAId}}/leido`,
      rol: 'adminPatitas',
      status: 200,
      requiere: ['pedidoAId'],
      tests: S.prueba('Queda leído', 'pm.expect(json.data.leido).to.equal(true);'),
    }),
    req({ desc: 'El veterinario intenta marcar el pedido como leído', metodo: 'PATCH', ruta: `${PEDIDOS}/{{pedidoAId}}/leido`, rol: 'vet1Patitas', ...ROL_403, requiere: ['pedidoAId'] }),

    // --- Estados: confirmar descuenta, cancelar devuelve ---------------------------------------------
    cambiar('El veterinario intenta confirmar el pedido', 'pedidoAId', 'vet1Patitas', { estado: 'CONFIRMADO' }, 403, { code: 'ROL_NO_PERMITIDO' }),
    cambiar('El cliente intenta confirmar su propio pedido', 'pedidoAId', 'cliente', { estado: 'CONFIRMADO' }, 403, { code: 'ROL_NO_PERMITIDO' }),
    cambiar('Rechazar sin motivo', 'pedidoAId', 'adminPatitas', { estado: 'RECHAZADO' }, 400, { code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['motivoRechazo']) }),
    cambiar('Confirmar el pedido A (descuenta el stock)', 'pedidoAId', 'adminPatitas', { estado: 'CONFIRMADO' }, 200, {
      tests: [...estadoPedido('CONFIRMADO'), ...S.prueba('Queda leído y con fecha de respuesta', 'pm.expect(json.data.leido).to.equal(true);', 'pm.expect(json.data.respondidoEn).to.be.a("string");')],
    }),
    req({
      desc: 'El stock bajó con la confirmación',
      metodo: 'GET',
      ruta: `${PROD}?q={{runId}}`,
      rol: 'adminPatitas',
      status: 200,
      requiere: [PA, PB, 'runId'],
      tests: [...stockDe(PA, 2), ...stockDe(PB, 0)],
    }),
    cambiar('Confirmar otra vez el mismo pedido', 'pedidoAId', 'adminPatitas', { estado: 'CONFIRMADO' }, 422, { code: 'TRANSICION_INVALIDA' }),
    cambiar('El cliente intenta cancelar un pedido ya confirmado', 'pedidoAId', 'cliente', { estado: 'CANCELADO' }, 403, { code: 'ROL_NO_PERMITIDO' }),
    cambiar('Cancelar un pedido confirmado sin motivo', 'pedidoAId', 'adminPatitas', { estado: 'CANCELADO' }, 400, { code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['motivoCancelacion']) }),
    cambiar('Cancelar el pedido confirmado con motivo (devuelve el stock)', 'pedidoAId', 'adminPatitas', { estado: 'CANCELADO', motivoCancelacion: 'El cliente no pudo pasar' }, 200, {
      tests: [...estadoPedido('CANCELADO'), ...S.prueba('Guarda el motivo', 'pm.expect(json.data.motivoCancelacion).to.equal("El cliente no pudo pasar");')],
    }),
    req({
      desc: 'El stock volvió a su valor inicial',
      metodo: 'GET',
      ruta: `${PROD}?q={{runId}}`,
      rol: 'adminPatitas',
      status: 200,
      requiere: [PA, PB, 'runId'],
      tests: [...stockDe(PA, 5), ...stockDe(PB, 2)],
    }),
    crearPedido('Hacer el pedido B (1 del producto A)', PA, 1, 'pedidoBId'),
    cambiar('Confirmar el pedido B', 'pedidoBId', 'adminPatitas', { estado: 'CONFIRMADO' }, 200, { tests: estadoPedido('CONFIRMADO') }),
    cambiar('Dejar el pedido B listo para recoger', 'pedidoBId', 'adminPatitas', { estado: 'LISTO' }, 200, { tests: estadoPedido('LISTO') }),
    cambiar('Entregar el pedido B', 'pedidoBId', 'adminPatitas', { estado: 'ENTREGADO' }, 200, { tests: estadoPedido('ENTREGADO') }),
    cambiar('Cancelar un pedido ya entregado', 'pedidoBId', 'adminPatitas', { estado: 'CANCELADO', motivoCancelacion: 'ya se entregó' }, 422, { code: 'TRANSICION_INVALIDA' }),
    crearPedido('Hacer el pedido C (1 del producto B)', PB, 1, 'pedidoCId'),
    cambiar('El cliente cancela su pedido pendiente', 'pedidoCId', 'cliente', { estado: 'CANCELADO' }, 200, { tests: estadoPedido('CANCELADO') }),
    cambiar('Cancelar otra vez el pedido ya cancelado', 'pedidoCId', 'cliente', { estado: 'CANCELADO' }, 422, { code: 'TRANSICION_INVALIDA' }),
    cambiar('Otro usuario intenta cancelar el pedido (el cliente de la pasada no es su dueño)', 'pedidoCId', 'clienteNuevo', { estado: 'CANCELADO' }, 404, { code: 'PEDIDO_NO_ENCONTRADO' }),
    crearPedido('Hacer el pedido D (1 del producto A)', PA, 1, 'pedidoDId'),
    cambiar('Rechazar el pedido D con motivo', 'pedidoDId', 'adminPatitas', { estado: 'RECHAZADO', motivoRechazo: 'Producto en revisión de calidad' }, 200, {
      tests: [...estadoPedido('RECHAZADO'), ...S.prueba('Guarda el motivo del rechazo', 'pm.expect(json.data.motivoRechazo).to.equal("Producto en revisión de calidad");')],
    }),
    req({
      desc: 'El cliente ve el motivo del rechazo',
      metodo: 'GET',
      ruta: `${PEDIDOS}/{{pedidoDId}}`,
      rol: 'cliente',
      status: 200,
      requiere: ['pedidoDId'],
      tests: S.prueba('Estado RECHAZADO con motivo y sin contacto', 'pm.expect(json.data.estado).to.equal("RECHAZADO");', 'pm.expect(json.data.motivoRechazo).to.be.a("string");', 'pm.expect(json.data).to.not.have.property("cliente");'),
    }),

    // --- Reemplazo completo (PUT): al final, para no alterar los precios y stocks que comprueban los pedidos ---
    req({
      desc: 'Reemplazar el producto A completo (PUT)',
      metodo: 'PUT',
      ruta: `${PROD}/{{${PA}}}`,
      rol: 'adminPatitas',
      body: { nombre: 'Producto reemplazado {{runId}}', precio: 15.5, stock: 7, categoria: 'ACCESORIO', activo: true },
      status: 200,
      requiere: [PA, 'runId'],
      tests: S.prueba(
        'Quedan los datos enviados y la descripción omitida en null',
        'pm.expect(json.data.precio).to.equal(15.5);',
        'pm.expect(json.data.stock).to.equal(7);',
        'pm.expect(json.data.descripcion).to.equal(null);'
      ),
    }),

    // --- Limpieza: sin imagen, productos inactivos y el de Wasi borrado ---------------------------------
    req({
      desc: 'Quitar la imagen del producto A',
      metodo: 'DELETE',
      ruta: `${PROD}/{{${PA}}}/imagen`,
      rol: 'adminPatitas',
      status: 200,
      requiere: [PA],
      tests: S.prueba('Sin imagen', 'pm.expect(json.data.imagenUrl).to.equal(null);'),
    }),
    req({
      desc: 'Pedir la imagen que ya no existe',
      metodo: 'GET',
      ruta: `${PUB}/{{${PA}}}/imagen`,
      rol: null,
      status: 404,
      code: 'IMAGEN_NO_ENCONTRADA',
      requiere: ['clinicaPatitasId', PA],
    }),
    req({
      desc: 'Eliminar el producto A (tiene pedidos: no se puede)',
      metodo: 'DELETE',
      ruta: `${PROD}/{{${PA}}}`,
      rol: 'adminPatitas',
      status: 409,
      code: 'PRODUCTO_CON_PEDIDOS',
      requiere: [PA],
    }),
    req({
      desc: 'Desactivar el producto A',
      metodo: 'PATCH',
      ruta: `${PROD}/{{${PA}}}`,
      rol: 'adminPatitas',
      body: { activo: false },
      status: 200,
      requiere: [PA],
      tests: S.prueba('Queda inactivo', 'pm.expect(json.data.activo).to.equal(false);'),
    }),
    req({
      desc: 'Desactivar el producto B',
      metodo: 'PATCH',
      ruta: `${PROD}/{{${PB}}}`,
      rol: 'adminPatitas',
      body: { activo: false },
      status: 200,
      requiere: [PB],
    }),
    req({
      desc: 'La tienda pública ya no muestra los productos desactivados',
      metodo: 'GET',
      ruta: `${PUB}?q={{runId}}`,
      rol: null,
      status: 200,
      requiere: ['clinicaPatitasId', 'runId'],
      tests: S.prueba('Lista vacía', 'pm.expect(json.data).to.eql([]);', 'pm.expect(json.meta.total).to.equal(0);'),
    }),
    req({
      desc: 'Pedir un producto desactivado',
      metodo: 'POST',
      ruta: PEDIDOS,
      rol: 'cliente',
      body: lineas([PA, 1]),
      status: 422,
      code: 'PRODUCTO_NO_DISPONIBLE',
      requiere: [PA],
    }),
    req({
      desc: 'Eliminar el producto de Wasi (nunca se pidió)',
      metodo: 'DELETE',
      ruta: `${PROD}/{{productoWasiTiendaId}}`,
      rol: 'adminWasi',
      status: 204,
      requiere: ['productoWasiTiendaId'],
    }),
  ];
}

const ADOPCION_DESCRIPCION =
  'Adopción de mascotas: el personal de Patitas Felices (administrador y veterinario) publica mascotas con hasta 4 fotos (multipart, de una en una), las reordena y elige la portada; ' +
  'el público las ve sin sesión (solo las abiertas); el cliente solicita adoptar (sin duplicados pendientes) y el personal aprueba o rechaza. Al aprobar una solicitud la mascota ' +
  'pasa a ADOPTADA bajo candado (solo una gana) y las demás quedan «en conflicto» sin rechazarse solas. Las mascotas de la pasada acaban ADOPTADAS (no se listan) o eliminadas, y todas ' +
  'las solicitudes en un estado final: la carpeta se puede repetir.';

function carpetaAdopcion() {
  const AD = '/adopciones';
  const SOL = '/solicitudes-adopcion';
  const PUB = '/public/adopciones';
  const ROL_403 = { status: 403, code: 'ROL_NO_PERMITIDO' };
  const A = 'mascotaAdopcionAId';
  const B = 'mascotaAdopcionBId';
  const C = 'mascotaAdopcionCId';
  const F1 = 'fotoAdopcion1Id';
  const F2 = 'fotoAdopcion2Id';
  const S1 = 'solicitudAdopcionAId';
  const S2 = 'solicitudAdopcionBId';
  const S3 = 'solicitudAdopcionCId';
  const S4 = 'solicitudAdopcionDId';
  const MENSAJE = 'Tengo jardín y mucho tiempo para dedicarle. Ya tuve perros y vivo con mi familia.';
  const ficha = (nombre, sobre = {}) => ({
    nombre,
    especie: 'PERRO',
    raza: 'Mestiza',
    sexo: 'HEMBRA',
    edadMeses: 18,
    tamano: 'MEDIANO',
    descripcion: 'Mascota de prueba de la colección Postman: cariñosa y juguetona.',
    vacunado: true,
    ...sobre,
  });
  const subir = (variable, archivo, campo = 'foto') => ({
    metodo: 'POST',
    ruta: `${AD}/{{${variable}}}/fotos`,
    formdata: [{ key: campo, archivo }],
  });
  const enLista = (variable) => `json.data.find(function (x) { return x.id === ${V(variable)}; })`;
  const cabecerasFoto = (tipo, extension) =>
    S.prueba(
      `Sirve ${tipo} con las cabeceras de seguridad y de caché`,
      `pm.expect(pm.response.headers.get("Content-Type")).to.equal("${tipo}");`,
      'pm.expect(pm.response.headers.get("X-Content-Type-Options")).to.equal("nosniff");',
      'pm.expect(pm.response.headers.get("Content-Security-Policy")).to.equal("default-src \'none\'; sandbox");',
      `pm.expect(pm.response.headers.get("Content-Disposition")).to.equal('inline; filename="foto.${extension}"');`,
      'pm.expect(pm.response.headers.get("Cache-Control")).to.equal("public, max-age=31536000, immutable");',
      'pm.expect(pm.response.headers.get("Cross-Origin-Resource-Policy")).to.equal("cross-origin");'
    );
  const estadoSolicitud = (estado) => S.prueba(`La solicitud queda ${estado}`, `pm.expect(json.data.estado).to.equal(${S.q(estado)});`);
  const solicitar = (desc, variableMascota, rol, guardarEn, extra = {}) =>
    req({
      desc,
      metodo: 'POST',
      ruta: `${AD}/{{${variableMascota}}}/solicitudes`,
      rol,
      body: { mensaje: MENSAJE, telefonoContacto: '+51 999 111 222' },
      status: 201,
      requiere: [variableMascota],
      tests: [...estadoSolicitud('PENDIENTE'), ...(guardarEn ? S.guardar(guardarEn, 'json.data.id') : [])],
      ...extra,
    });
  const cambiar = (desc, variableId, rol, body, status, extra = {}) =>
    req({ desc, metodo: 'PATCH', ruta: `${SOL}/{{${variableId}}}/estado`, rol, body, status, requiere: [variableId], ...extra });
  const ficharPublica = (desc, ruta, tests, extra = {}) =>
    req({ desc, metodo: 'GET', ruta, rol: null, status: 200, tests, ...extra });

  return [
    // --- Mascotas (personal: ADMIN_CLINICA y VETERINARIO) ---------------------------------------------
    req({
      desc: 'Publicar la mascota A como administrador',
      metodo: 'POST',
      ruta: AD,
      rol: 'adminPatitas',
      body: ficha('Adopción {{runId}} A'),
      status: 201,
      requiere: ['clinicaPatitasId', 'runId'],
      tests: [
        ...S.prueba(
          'Nace DISPONIBLE en la clínica del token, sin fotos y sin solicitudes',
          `pm.expect(json.data.clinicaId).to.equal(${V('clinicaPatitasId')});`,
          'pm.expect(json.data).to.include({ estado: "DISPONIBLE", especieNombre: "Perro", solicitudesPendientes: 0, portadaUrl: null });',
          'pm.expect(json.data.fotos).to.eql([]);',
          'pm.expect(json.data.adoptadaEn).to.equal(null);'
        ),
        ...S.guardar(A, 'json.data.id'),
      ],
    }),
    req({
      desc: 'El veterinario también publica (mascota B)',
      metodo: 'POST',
      ruta: AD,
      rol: 'vet1Patitas',
      body: ficha('Adopción {{runId}} B', { especie: 'GATO', sexo: 'MACHO', tamano: 'PEQUENO', edadMeses: 4 }),
      status: 201,
      requiere: ['runId'],
      tests: S.guardar(B, 'json.data.id'),
    }),
    req({
      desc: 'Publicar con un estado en el cuerpo (ADOPTADA solo se alcanza al aprobar)',
      metodo: 'POST',
      ruta: AD,
      rol: 'adminPatitas',
      body: ficha('Intruso {{runId}}', { estado: 'ADOPTADA' }),
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: ['runId'],
      tests: S.detallesIncluyen(['estado']),
    }),
    req({
      desc: 'Publicar con una edad fuera de rango',
      metodo: 'POST',
      ruta: AD,
      rol: 'adminPatitas',
      body: ficha('Vieja {{runId}}', { edadMeses: 400 }),
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: ['runId'],
      tests: S.detallesIncluyen(['edadMeses']),
    }),
    req({ desc: 'El cliente intenta publicar una mascota', metodo: 'POST', ruta: AD, rol: 'cliente', body: ficha('Del cliente {{runId}}'), ...ROL_403, requiere: ['runId'] }),
    req({
      desc: 'Listar las mascotas de mi clínica',
      metodo: 'GET',
      ruta: `${AD}?limite=50`,
      rol: 'adminPatitas',
      status: 200,
      requiere: [A, B],
      tests: S.prueba(
        'Están A y B, con fotos, portada y meta',
        `pm.expect(${enLista(A)}, "mascota A").to.be.an("object");`,
        `pm.expect(${enLista(B)}, "mascota B").to.be.an("object");`,
        'pm.expect(json.meta).to.have.keys(["total", "pagina", "limite", "paginas"]);',
        'json.data.forEach(function (m) { pm.expect(m).to.have.property("fotos"); pm.expect(m).to.not.have.property("clave"); });'
      ),
    }),
    req({
      desc: 'El veterinario ve las mascotas de la clínica',
      metodo: 'GET',
      ruta: `${AD}?especie=GATO&limite=50`,
      rol: 'vet1Patitas',
      status: 200,
      requiere: [B],
      tests: S.prueba('Ve la mascota B (gato) y no la A (perro)', `pm.expect(${enLista(B)}).to.be.an("object");`, `pm.expect(${enLista(A)}).to.equal(undefined);`),
    }),
    req({
      desc: 'Otra clínica pide la mascota A del panel',
      metodo: 'GET',
      ruta: `${AD}/{{${A}}}`,
      rol: 'adminWasi',
      status: 404,
      code: 'MASCOTA_ADOPCION_NO_ENCONTRADA',
      requiere: [A],
    }),
    req({
      desc: 'Modificar solo la edad y las vacunas de la mascota A',
      metodo: 'PATCH',
      ruta: `${AD}/{{${A}}}`,
      rol: 'adminPatitas',
      body: { edadMeses: 19, esterilizado: true },
      status: 200,
      requiere: [A],
      tests: S.prueba('Cambia lo enviado y conserva el resto', 'pm.expect(json.data).to.include({ edadMeses: 19, esterilizado: true, vacunado: true });'),
    }),
    req({
      desc: 'Fijar el estado ADOPTADA a mano',
      metodo: 'PATCH',
      ruta: `${AD}/{{${A}}}`,
      rol: 'adminPatitas',
      body: { estado: 'ADOPTADA' },
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: [A],
    }),
    req({ desc: 'Modificar con un cuerpo vacío', metodo: 'PATCH', ruta: `${AD}/{{${A}}}`, rol: 'adminPatitas', body: {}, status: 400, code: 'VALIDATION_ERROR', requiere: [A] }),
    req({
      desc: 'El veterinario marca la mascota A «en proceso»',
      metodo: 'PATCH',
      ruta: `${AD}/{{${A}}}`,
      rol: 'vet1Patitas',
      body: { estado: 'EN_PROCESO' },
      status: 200,
      requiere: [A],
      tests: S.prueba('Queda EN_PROCESO', 'pm.expect(json.data.estado).to.equal("EN_PROCESO");'),
    }),
    ficharPublica(
      'El catálogo público muestra la mascota «en proceso» sin datos internos',
      `${PUB}?clinicaId={{clinicaPatitasId}}&limite=50`,
      S.prueba(
        'Aparece A con estado EN_PROCESO y tarjeta corta (sin descripción ni clinicaId)',
        `const a = ${enLista(A)};`,
        'pm.expect(a, "mascota A").to.be.an("object");',
        'pm.expect(a.estado).to.equal("EN_PROCESO");',
        'pm.expect(a).to.not.have.property("descripcion");',
        'pm.expect(a).to.not.have.property("clinicaId");',
        'pm.expect(a.clinica.slug).to.be.a("string");'
      ),
      { requiere: ['clinicaPatitasId', A] }
    ),
    req({
      desc: 'Volver a marcarla DISPONIBLE',
      metodo: 'PATCH',
      ruta: `${AD}/{{${A}}}`,
      rol: 'adminPatitas',
      body: { estado: 'DISPONIBLE' },
      status: 200,
      requiere: [A],
      tests: S.prueba('Queda DISPONIBLE', 'pm.expect(json.data.estado).to.equal("DISPONIBLE");'),
    }),

    // --- Fotos (multipart, de una en una) ---------------------------------------------------------------
    req({
      desc: 'Subir un PNG: primera foto, queda de portada',
      ...subir(A, 'logo.png'),
      rol: 'adminPatitas',
      status: 200,
      requiere: [A],
      tests: [
        ...S.prueba(
          'Una foto con orden 0 y la portada apunta a ella',
          'pm.expect(json.data.fotos.length).to.equal(1);',
          'pm.expect(json.data.fotos[0].orden).to.equal(0);',
          'pm.expect(json.data.portadaUrl).to.equal(json.data.fotos[0].url);',
          `pm.expect(json.data.fotos[0].url).to.match(new RegExp("^/public/adopciones/" + ${V(A)} + "/fotos/[0-9a-f-]{36}\\\\?v=[0-9a-f]{8}$"));`,
          'pm.expect(JSON.stringify(json)).to.not.include("clave");'
        ),
        ...S.guardar(F1, 'json.data.fotos[0].id'),
      ],
    }),
    req({
      desc: 'Subir un JPEG: segunda foto',
      ...subir(A, 'logo-2.jpg'),
      rol: 'vet1Patitas',
      status: 200,
      requiere: [A],
      tests: [...S.prueba('Dos fotos, la nueva con orden 1', 'pm.expect(json.data.fotos.length).to.equal(2);', 'pm.expect(json.data.fotos[1].orden).to.equal(1);'), ...S.guardar(F2, 'json.data.fotos[1].id')],
    }),
    req({ desc: 'Subir un SVG (se rechaza por sus bytes)', ...subir(A, 'logo.svg'), rol: 'adminPatitas', status: 415, code: 'TIPO_ARCHIVO_NO_PERMITIDO', requiere: [A] }),
    req({ desc: 'Subir un texto renombrado .png', ...subir(A, 'no-es-imagen.png'), rol: 'adminPatitas', status: 415, code: 'TIPO_ARCHIVO_NO_PERMITIDO', requiere: [A] }),
    req({ desc: 'Subir un archivo de más de 1 MiB', ...subir(A, 'logo-grande.png'), rol: 'adminPatitas', status: 413, code: 'ARCHIVO_DEMASIADO_GRANDE', requiere: [A] }),
    req({ desc: 'Subir la foto en un campo que no es `foto`', ...subir(A, 'logo.png', 'imagen'), rol: 'adminPatitas', status: 400, code: 'VALIDATION_ERROR', requiere: [A] }),
    req({ desc: 'El cliente intenta subir una foto', ...subir(A, 'logo.png'), rol: 'cliente', ...ROL_403, requiere: [A] }),
    req({ desc: 'Otra clínica intenta subir una foto a la mascota A', ...subir(A, 'logo.png'), rol: 'adminWasi', status: 404, code: 'MASCOTA_ADOPCION_NO_ENCONTRADA', requiere: [A] }),
    req({
      desc: 'Elegir la segunda foto como portada (reordenar)',
      metodo: 'PUT',
      ruta: `${AD}/{{${A}}}/fotos/orden`,
      rol: 'vet1Patitas',
      body: { fotoIds: [`{{${F2}}}`, `{{${F1}}}`] },
      status: 200,
      requiere: [A, F1, F2],
      tests: S.prueba(
        'La foto 2 es ahora la portada',
        `pm.expect(json.data.fotos[0].id).to.equal(${V(F2)});`,
        `pm.expect(json.data.fotos[1].id).to.equal(${V(F1)});`,
        'pm.expect(json.data.portadaUrl).to.equal(json.data.fotos[0].url);'
      ),
    }),
    req({
      desc: 'Reordenar con una lista incompleta',
      metodo: 'PUT',
      ruta: `${AD}/{{${A}}}/fotos/orden`,
      rol: 'adminPatitas',
      body: { fotoIds: [`{{${F1}}}`] },
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: [A, F1],
      tests: S.detallesIncluyen(['fotoIds']),
    }),
    req({ desc: 'Subir la tercera foto', ...subir(A, 'logo.png'), rol: 'adminPatitas', status: 200, requiere: [A], tests: S.prueba('Tres fotos', 'pm.expect(json.data.fotos.length).to.equal(3);') }),
    req({ desc: 'Subir la cuarta foto', ...subir(A, 'logo.png'), rol: 'adminPatitas', status: 200, requiere: [A], tests: S.prueba('Cuatro fotos (el máximo)', 'pm.expect(json.data.fotos.length).to.equal(4);') }),
    req({ desc: 'Subir la quinta foto (supera el máximo)', ...subir(A, 'logo.png'), rol: 'adminPatitas', status: 409, code: 'LIMITE_FOTOS', requiere: [A] }),
    req({
      desc: 'Eliminar una foto: las demás se renumeran',
      metodo: 'DELETE',
      ruta: `${AD}/{{${A}}}/fotos/{{${F2}}}`,
      rol: 'adminPatitas',
      status: 200,
      requiere: [A, F2],
      tests: S.prueba(
        'Quedan 3 fotos con orden 0, 1 y 2 y la foto borrada ya no está',
        'pm.expect(json.data.fotos.map(function (f) { return f.orden; })).to.eql([0, 1, 2]);',
        `pm.expect(json.data.fotos.some(function (f) { return f.id === ${V(F2)}; })).to.equal(false);`
      ),
    }),
    req({
      desc: 'Eliminar una foto que no existe',
      metodo: 'DELETE',
      ruta: `${AD}/{{${A}}}/fotos/{{uuidInexistente}}`,
      rol: 'adminPatitas',
      status: 404,
      code: 'FOTO_NO_ENCONTRADA',
      requiere: [A],
    }),

    // --- Catálogo público (sin token) -----------------------------------------------------------------------
    ficharPublica(
      'Ver la ficha pública de la mascota A',
      `${PUB}/{{${A}}}`,
      S.prueba(
        'Ficha completa, galería de 3 fotos y clínica con teléfono; sin datos de clientes',
        `pm.expect(json.data.id).to.equal(${V(A)});`,
        'pm.expect(json.data.fotos.length).to.equal(3);',
        'pm.expect(json.data.clinica).to.have.property("telefono");',
        'pm.expect(json.data.descripcion).to.be.a("string");',
        'pm.expect(JSON.stringify(json)).to.not.include("solicitud");'
      ),
      { requiere: [A] }
    ),
    ficharPublica(
      'Descargar una foto de la mascota sin token',
      `${PUB}/{{${A}}}/fotos/{{${F1}}}`,
      [...cabecerasFoto('image/png', 'png'), ...S.prueba('Los bytes son los del PNG subido', `pm.expect(pm.response.stream.length).to.equal(${FIXTURES['logo.png'].length});`)],
      { requiere: [A, F1], nota: 'El cuerpo es la imagen, no JSON: el script de la colección no le exige el envelope.' }
    ),
    req({
      desc: 'Pedir la foto con el id de otra mascota',
      metodo: 'GET',
      ruta: `${PUB}/{{${B}}}/fotos/{{${F1}}}`,
      rol: null,
      status: 404,
      code: 'FOTO_NO_ENCONTRADA',
      requiere: [B, F1],
    }),
    req({ desc: 'Ver una mascota que no existe', metodo: 'GET', ruta: `${PUB}/{{uuidInexistente}}`, rol: null, status: 404, code: 'MASCOTA_ADOPCION_NO_ENCONTRADA' }),
    ficharPublica(
      'Listar ordenando por cercanía (con lat y lng)',
      `${PUB}?clinicaId={{clinicaPatitasId}}&lat=-12.1219&lng=-77.0297&limite=50`,
      S.prueba(
        'Cada mascota trae distanciaKm y la lista está ordenada de menor a mayor',
        'json.data.forEach(function (m) { pm.expect(m.distanciaKm).to.be.a("number"); });',
        'const d = json.data.map(function (m) { return m.distanciaKm; });',
        'pm.expect(d).to.eql(d.slice().sort(function (a, b) { return a - b; }));',
        `pm.expect(${enLista(A)}).to.be.an("object");`
      ),
      { requiere: ['clinicaPatitasId', A] }
    ),
    req({ desc: 'Listar con lat sin lng', metodo: 'GET', ruta: `${PUB}?lat=-12.1219`, rol: null, status: 400, code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['lng']) }),
    ficharPublica(
      'Filtrar por especie GATO: no aparece la mascota A (perro)',
      `${PUB}?clinicaId={{clinicaPatitasId}}&especie=GATO&limite=50`,
      S.prueba('Ningún resultado es un perro y A no está', 'json.data.forEach(function (m) { pm.expect(m.especie).to.equal("GATO"); });', `pm.expect(${enLista(A)}).to.equal(undefined);`),
      { requiere: ['clinicaPatitasId', A] }
    ),

    // --- Solicitudes del cliente --------------------------------------------------------------------------------
    req({ desc: 'Solicitar sin iniciar sesión', metodo: 'POST', ruta: `${AD}/{{${A}}}/solicitudes`, rol: null, body: { mensaje: MENSAJE }, status: 401, code: 'TOKEN_INVALIDO', requiere: [A] }),
    req({ desc: 'El administrador intenta solicitar (solo el cliente solicita)', metodo: 'POST', ruta: `${AD}/{{${A}}}/solicitudes`, rol: 'adminPatitas', body: { mensaje: MENSAJE }, ...ROL_403, requiere: [A] }),
    req({
      desc: 'Solicitar con un mensaje demasiado corto',
      metodo: 'POST',
      ruta: `${AD}/{{${A}}}/solicitudes`,
      rol: 'cliente',
      body: { mensaje: 'corto' },
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: [A],
      tests: S.detallesIncluyen(['mensaje']),
    }),
    req({
      desc: 'Intentar fijar el estado desde el cliente',
      metodo: 'POST',
      ruta: `${AD}/{{${A}}}/solicitudes`,
      rol: 'cliente',
      body: { mensaje: MENSAJE, estado: 'APROBADA' },
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: [A],
    }),
    solicitar('El cliente solicita adoptar la mascota A', A, 'cliente', S1, {
      tests: [
        ...estadoSolicitud('PENDIENTE'),
        ...S.prueba(
          'Vista del cliente: su teléfono y la mascota, sin contacto del personal ni marcas internas',
          'pm.expect(json.data.telefonoContacto).to.equal("+51 999 111 222");',
          `pm.expect(json.data.mascota.id).to.equal(${V(A)});`,
          'pm.expect(json.data).to.not.have.property("cliente");',
          'pm.expect(json.data).to.not.have.property("leida");',
          'pm.expect(json.data).to.not.have.property("enConflicto");'
        ),
        ...S.guardar(S1, 'json.data.id'),
      ],
    }),
    req({
      desc: 'Solicitar otra vez la misma mascota (duplicada)',
      metodo: 'POST',
      ruta: `${AD}/{{${A}}}/solicitudes`,
      rol: 'cliente',
      body: { mensaje: MENSAJE },
      status: 409,
      code: 'SOLICITUD_ADOPCION_DUPLICADA',
      requiere: [A],
    }),
    solicitar('Otro cliente solicita la misma mascota A (varias solicitudes por mascota)', A, 'clienteNuevo', S2),
    req({
      desc: 'Solicitar una mascota que no existe',
      metodo: 'POST',
      ruta: `${AD}/{{uuidInexistente}}/solicitudes`,
      rol: 'cliente',
      body: { mensaje: MENSAJE },
      status: 404,
      code: 'MASCOTA_ADOPCION_NO_ENCONTRADA',
    }),
    req({
      desc: 'El cliente ve sus solicitudes (sin datos de contacto)',
      metodo: 'GET',
      ruta: SOL,
      rol: 'cliente',
      status: 200,
      requiere: [S1],
      tests: S.prueba(
        'Incluye la solicitud A y ninguna fila trae el contacto',
        `pm.expect(${enLista(S1)}, "solicitud").to.be.an("object");`,
        'json.data.forEach(function (x) { pm.expect(x).to.not.have.property("cliente"); });',
        'pm.expect(json.meta).to.have.keys(["total", "pagina", "limite", "paginas"]);'
      ),
    }),
    req({
      desc: 'El administrador ve la bandeja con el contacto de los adoptantes',
      metodo: 'GET',
      ruta: `${SOL}?estado=PENDIENTE&limite=50`,
      rol: 'adminPatitas',
      status: 200,
      requiere: [S1, S2],
      tests: S.prueba(
        'Las solicitudes A y B vienen sin leer, sin conflicto y con el correo del cliente',
        `const a = ${enLista(S1)};`,
        `const b = ${enLista(S2)};`,
        'pm.expect(a, "solicitud A").to.be.an("object");',
        'pm.expect(b, "solicitud B").to.be.an("object");',
        'pm.expect(a).to.include({ leida: false, enConflicto: false });',
        `pm.expect(a.cliente.email).to.equal(${V('emailCliente')});`,
        'pm.expect(a.cliente).to.not.have.property("password");'
      ),
    }),
    req({
      desc: 'El veterinario ve la bandeja de su clínica',
      metodo: 'GET',
      ruta: `${SOL}?estado=PENDIENTE&limite=50`,
      rol: 'vet1Patitas',
      status: 200,
      requiere: [S1],
      tests: S.prueba('Ve la solicitud A', `pm.expect(${enLista(S1)}).to.be.an("object");`),
    }),
    req({
      desc: 'Otra clínica no ve las solicitudes de Patitas',
      metodo: 'GET',
      ruta: `${SOL}?limite=50`,
      rol: 'adminWasi',
      status: 200,
      requiere: [S1],
      tests: S.prueba('La solicitud A no aparece', `pm.expect(${enLista(S1)}).to.equal(undefined);`),
    }),
    req({
      desc: 'Contadores de la insignia de solicitudes de adopción',
      metodo: 'GET',
      ruta: `${SOL}/resumen`,
      rol: 'adminPatitas',
      status: 200,
      tests: S.prueba('Hay al menos dos pendientes sin leer', 'pm.expect(json.data.pendientes).to.be.at.least(2);', 'pm.expect(json.data.noLeidas).to.be.at.least(2);'),
    }),
    req({ desc: 'El veterinario también tiene la insignia', metodo: 'GET', ruta: `${SOL}/resumen`, rol: 'vet1Patitas', status: 200 }),
    req({ desc: 'El cliente no tiene la insignia del panel', metodo: 'GET', ruta: `${SOL}/resumen`, rol: 'cliente', ...ROL_403 }),
    req({
      desc: 'El administrador marca la solicitud A como leída',
      metodo: 'PATCH',
      ruta: `${SOL}/{{${S1}}}/leida`,
      rol: 'adminPatitas',
      status: 200,
      requiere: [S1],
      tests: S.prueba('Queda leída', 'pm.expect(json.data.leida).to.equal(true);'),
    }),
    req({
      desc: 'El veterinario marca la solicitud B como leída',
      metodo: 'PATCH',
      ruta: `${SOL}/{{${S2}}}/leida`,
      rol: 'vet1Patitas',
      status: 200,
      requiere: [S2],
      tests: S.prueba('Queda leída', 'pm.expect(json.data.leida).to.equal(true);'),
    }),
    req({ desc: 'El cliente intenta marcar una solicitud como leída', metodo: 'PATCH', ruta: `${SOL}/{{${S1}}}/leida`, rol: 'cliente', ...ROL_403, requiere: [S1] }),
    req({ desc: 'Otra clínica intenta marcarla como leída', metodo: 'PATCH', ruta: `${SOL}/{{${S1}}}/leida`, rol: 'adminWasi', status: 404, code: 'SOLICITUD_ADOPCION_NO_ENCONTRADA', requiere: [S1] }),

    // --- Estados: aprobar (solo una gana), rechazar y cancelar -----------------------------------------------------
    cambiar('El cliente intenta aprobar su propia solicitud', S1, 'cliente', { estado: 'APROBADA' }, 403, { code: 'ROL_NO_PERMITIDO' }),
    cambiar('Rechazar sin motivo', S1, 'adminPatitas', { estado: 'RECHAZADA' }, 400, { code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['motivoRechazo']) }),
    cambiar('Otra clínica intenta aprobar la solicitud A', S1, 'adminWasi', { estado: 'APROBADA' }, 404, { code: 'SOLICITUD_ADOPCION_NO_ENCONTRADA' }),
    cambiar('Aprobar la solicitud A: la mascota pasa a ADOPTADA', S1, 'adminPatitas', { estado: 'APROBADA' }, 200, {
      tests: [
        ...estadoSolicitud('APROBADA'),
        ...S.prueba(
          'Queda leída, con fecha de respuesta y la mascota ADOPTADA',
          'pm.expect(json.data.leida).to.equal(true);',
          'pm.expect(json.data.respondidaEn).to.be.a("string");',
          'pm.expect(json.data.mascota.estado).to.equal("ADOPTADA");',
          'pm.expect(json.data.enConflicto).to.equal(false);'
        ),
      ],
    }),
    cambiar('Aprobar la solicitud B de la misma mascota (ya adoptada)', S2, 'adminPatitas', { estado: 'APROBADA' }, 409, { code: 'MASCOTA_NO_DISPONIBLE' }),
    req({
      desc: 'La solicitud B queda PENDIENTE y «en conflicto» (no se rechazó sola)',
      metodo: 'GET',
      ruta: `${SOL}?estado=PENDIENTE&limite=50`,
      rol: 'adminPatitas',
      status: 200,
      requiere: [S2],
      tests: S.prueba('B sigue PENDIENTE con enConflicto true', `const b = ${enLista(S2)};`, 'pm.expect(b, "solicitud B").to.be.an("object");', 'pm.expect(b.enConflicto).to.equal(true);'),
    }),
    ficharPublica(
      'La mascota adoptada ya no sale en el catálogo público',
      `${PUB}?clinicaId={{clinicaPatitasId}}&limite=50`,
      S.prueba('A no aparece', `pm.expect(${enLista(A)}).to.equal(undefined);`),
      { requiere: ['clinicaPatitasId', A] }
    ),
    req({ desc: 'Ver la ficha pública de la mascota adoptada', metodo: 'GET', ruta: `${PUB}/{{${A}}}`, rol: null, status: 404, code: 'MASCOTA_ADOPCION_NO_ENCONTRADA', requiere: [A] }),
    ficharPublica(
      'Las fotos de una mascota adoptada siguen sirviéndose (el panel las muestra)',
      `${PUB}/{{${A}}}/fotos/{{${F1}}}`,
      cabecerasFoto('image/png', 'png'),
      { requiere: [A, F1] }
    ),
    req({
      desc: 'Solicitar una mascota ya adoptada',
      metodo: 'POST',
      ruta: `${AD}/{{${A}}}/solicitudes`,
      rol: 'clienteNuevo',
      body: { mensaje: MENSAJE },
      status: 409,
      code: 'MASCOTA_NO_DISPONIBLE',
      requiere: [A],
    }),
    req({
      desc: 'Cambiar el estado de una mascota ya adoptada',
      metodo: 'PATCH',
      ruta: `${AD}/{{${A}}}`,
      rol: 'adminPatitas',
      body: { estado: 'DISPONIBLE' },
      status: 409,
      code: 'MASCOTA_NO_DISPONIBLE',
      requiere: [A],
    }),
    req({
      desc: 'Corregir la descripción de una mascota adoptada (sí se puede)',
      metodo: 'PATCH',
      ruta: `${AD}/{{${A}}}`,
      rol: 'adminPatitas',
      body: { descripcion: 'Ya encontró hogar: historial conservado en el panel.' },
      status: 200,
      requiere: [A],
      tests: S.prueba('Sigue ADOPTADA con la nueva descripción', 'pm.expect(json.data.estado).to.equal("ADOPTADA");', 'pm.expect(json.data.adoptadaEn).to.be.a("string");'),
    }),
    req({
      desc: 'Eliminar una mascota con solicitudes (se conserva el historial)',
      metodo: 'DELETE',
      ruta: `${AD}/{{${A}}}`,
      rol: 'adminPatitas',
      status: 409,
      code: 'MASCOTA_CON_SOLICITUDES',
      requiere: [A],
    }),
    cambiar('Cancelar una solicitud ya aprobada', S1, 'cliente', { estado: 'CANCELADA' }, 422, { code: 'TRANSICION_INVALIDA' }),
    cambiar('Otro cliente intenta cancelar la solicitud A', S1, 'clienteNuevo', { estado: 'CANCELADA' }, 404, { code: 'SOLICITUD_ADOPCION_NO_ENCONTRADA' }),
    cambiar('Rechazar con motivo la solicitud «en conflicto»', S2, 'adminPatitas', { estado: 'RECHAZADA', motivoRechazo: 'Otra familia fue aprobada primero' }, 200, {
      tests: [...estadoSolicitud('RECHAZADA'), ...S.prueba('Guarda el motivo', 'pm.expect(json.data.motivoRechazo).to.equal("Otra familia fue aprobada primero");')],
    }),
    req({
      desc: 'El adoptante rechazado ve el motivo',
      metodo: 'GET',
      ruta: `${SOL}?estado=RECHAZADA&limite=50`,
      rol: 'clienteNuevo',
      status: 200,
      requiere: [S2],
      tests: S.prueba('Estado RECHAZADA con motivo y sin contacto', `const s = ${enLista(S2)};`, 'pm.expect(s, "solicitud").to.be.an("object");', 'pm.expect(s.motivoRechazo).to.be.a("string");', 'pm.expect(s).to.not.have.property("cliente");'),
    }),

    // --- Cancelar y volver a solicitar (mascota C) ----------------------------------------------------------------
    req({
      desc: 'Publicar la mascota C (flujo de cancelación)',
      metodo: 'POST',
      ruta: AD,
      rol: 'adminPatitas',
      body: ficha('Adopción {{runId}} C', { especie: 'CONEJO', tamano: 'PEQUENO', edadMeses: 10 }),
      status: 201,
      requiere: ['runId'],
      tests: S.guardar(C, 'json.data.id'),
    }),
    solicitar('El cliente solicita la mascota C', C, 'cliente', S3),
    cambiar('El cliente cancela su solicitud pendiente', S3, 'cliente', { estado: 'CANCELADA' }, 200, {
      tests: [...estadoSolicitud('CANCELADA'), ...S.prueba('No es una respuesta de la clínica: respondidaEn null', 'pm.expect(json.data.respondidaEn).to.equal(null);', 'pm.expect(json.data).to.not.have.property("cliente");')],
    }),
    cambiar('Cancelar otra vez la solicitud ya cancelada', S3, 'cliente', { estado: 'CANCELADA' }, 422, { code: 'TRANSICION_INVALIDA' }),
    solicitar('Tras cancelar, el cliente puede volver a solicitar la mascota C', C, 'cliente', S4),
    cambiar('El veterinario aprueba la solicitud: la mascota C pasa a ADOPTADA', S4, 'vet1Patitas', { estado: 'APROBADA' }, 200, {
      tests: [...estadoSolicitud('APROBADA'), ...S.prueba('La mascota queda ADOPTADA', 'pm.expect(json.data.mascota.estado).to.equal("ADOPTADA");')],
    }),
    // Mejora C3: al aprobar, el adoptante recibe la mascota en «Mis mascotas» (y ya puede reservar citas con ella).
    req({
      desc: 'La adopción aprobada ya es una mascota del cliente en «Mis mascotas»',
      metodo: 'GET',
      ruta: '/mascotas',
      rol: 'cliente',
      status: 200,
      requiere: ['runId'],
      tests: S.prueba(
        'Está con su especie legible, su raza y una fecha de nacimiento aproximada',
        'const m = json.data.find(function (x) { return x.nombre === "Adopción " + pm.variables.get("runId") + " C"; });',
        'pm.expect(m, "la mascota adoptada debe estar en Mis mascotas").to.be.an("object");',
        'pm.expect(m).to.include({ especie: "Conejo", raza: "Mestiza" });',
        'pm.expect(m.fechaNacimiento).to.match(/^\\d{4}-\\d{2}-\\d{2}$/);',
        'pm.collectionVariables.set("mascotaAdoptadaId", m.id);'
      ),
    }),
    req({ desc: 'Se quita esa mascota de prueba del cliente (nunca tuvo citas) para poder repetir la pasada', metodo: 'DELETE', ruta: '/mascotas/{{mascotaAdoptadaId}}', rol: 'cliente', status: 204, requiere: ['mascotaAdoptadaId'] }),

    // --- Limpieza: la mascota B se elimina con sus fotos ---------------------------------------------------------------
    req({ desc: 'Subir una foto a la mascota B', ...subir(B, 'logo-2.jpg'), rol: 'vet1Patitas', status: 200, requiere: [B], tests: S.prueba('Una foto', 'pm.expect(json.data.fotos.length).to.equal(1);') }),
    req({ desc: 'Eliminar la mascota B (sin solicitudes) junto con su foto', metodo: 'DELETE', ruta: `${AD}/{{${B}}}`, rol: 'vet1Patitas', status: 204, requiere: [B] }),
    req({ desc: 'La mascota B ya no existe', metodo: 'GET', ruta: `${AD}/{{${B}}}`, rol: 'adminPatitas', status: 404, code: 'MASCOTA_ADOPCION_NO_ENCONTRADA', requiere: [B] }),
    req({ desc: 'Eliminar la mascota B otra vez', metodo: 'DELETE', ruta: `${AD}/{{${B}}}`, rol: 'adminPatitas', status: 404, code: 'MASCOTA_ADOPCION_NO_ENCONTRADA', requiere: [B] }),
  ];
}


const FAVORITOS_DESCRIPCION =
  'Mejoras C2 y C4. Favoritos: el cliente marca y quita clínicas favoritas (idempotente, solo clínicas activas, nunca ve las de otro) y los demás roles reciben 403; ' +
  'la carpeta termina sin favoritos para poder repetirse. Vencidos: los contadores y las bandejas del personal traen la marca calculada (vencido en pedidos, vencida en solicitudes de adopción) ' +
  'y el cliente nunca la recibe; el vencimiento real (7 y 30 días) se prueba en los tests de Jest porque aquí no se pueden retroceder fechas.';

function carpetaFavoritos() {
  const FAV = '/favoritos';
  const ROL_403 = { status: 403, code: 'ROL_NO_PERMITIDO' };
  const sinCamposInternos = [
    'pm.expect(c).to.not.have.property("estado");',
    'pm.expect(c).to.not.have.property("latitud");',
    'pm.expect(c).to.not.have.property("logoClave");',
  ];
  const lista = 'json.data';
  const marcar = (desc, variable, extra = {}) =>
    req({ desc, metodo: 'POST', ruta: `${FAV}/{{${variable}}}`, rol: 'cliente', status: 200, requiere: [variable], ...extra });
  const quitar = (desc, variable) => req({ desc, metodo: 'DELETE', ruta: `${FAV}/{{${variable}}}`, rol: 'cliente', status: 204, requiere: [variable] });

  return [
    // --- Favoritos del cliente -------------------------------------------------------------------------------
    req({
      desc: 'Empieza con la lista de favoritos (puede traer los del seed)',
      metodo: 'GET',
      ruta: FAV,
      rol: 'cliente',
      status: 200,
      tests: S.prueba('Es una lista', 'pm.expect(json.data).to.be.an("array");'),
    }),
    marcar('Marcar Patitas Felices como favorita', 'clinicaPatitasId', {
      tests: S.prueba(
        'Devuelve la clínica con su forma pública (sin estado ni coordenadas)',
        `pm.expect(json.data.id).to.equal(${V('clinicaPatitasId')});`,
        'const c = json.data;',
        ...sinCamposInternos
      ),
    }),
    marcar('Marcarla otra vez es idempotente (200 sin duplicar)', 'clinicaPatitasId'),
    marcar('Marcar Wasi Mascotas como favorita', 'clinicaWasiId'),
    req({
      desc: 'La lista trae las dos, cada una una sola vez',
      metodo: 'GET',
      ruta: FAV,
      rol: 'cliente',
      status: 200,
      requiere: ['clinicaPatitasId', 'clinicaWasiId'],
      tests: [
        ...S.listaIncluyeId('Incluye Patitas Felices', lista, 'clinicaPatitasId'),
        ...S.listaIncluyeId('Incluye Wasi Mascotas', lista, 'clinicaWasiId'),
        ...S.prueba(
          'Ninguna clínica se repite',
          'const ids = json.data.map(function (x) { return x.id; });',
          'pm.expect(new Set(ids).size).to.equal(ids.length);'
        ),
      ],
    }),
    req({ desc: 'Una clínica inexistente no se puede marcar', metodo: 'POST', ruta: `${FAV}/{{uuidInexistente}}`, rol: 'cliente', status: 404, code: 'CLINICA_NO_ENCONTRADA' }),
    req({
      desc: 'Un id que no es UUID se rechaza',
      metodo: 'POST',
      ruta: `${FAV}/no-es-uuid`,
      rol: 'cliente',
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['clinicaId']),
    }),
    req({ desc: 'Sin token no se puede marcar', metodo: 'POST', ruta: `${FAV}/{{clinicaPatitasId}}`, rol: null, status: 401, code: 'TOKEN_INVALIDO' }),
    req({ desc: 'El administrador no tiene favoritos (marcar)', metodo: 'POST', ruta: `${FAV}/{{clinicaPatitasId}}`, rol: 'adminPatitas', ...ROL_403 }),
    req({ desc: 'El veterinario no tiene favoritos (listar)', metodo: 'GET', ruta: FAV, rol: 'vet1Patitas', ...ROL_403 }),
    req({ desc: 'El superadministrador no tiene favoritos (quitar)', metodo: 'DELETE', ruta: `${FAV}/{{clinicaPatitasId}}`, rol: 'superAdmin', ...ROL_403 }),
    quitar('Quitar Patitas Felices de los favoritos', 'clinicaPatitasId'),
    quitar('Quitarla otra vez también responde 204 (idempotente)', 'clinicaPatitasId'),
    req({
      desc: 'Patitas ya no está y Wasi sigue',
      metodo: 'GET',
      ruta: FAV,
      rol: 'cliente',
      status: 200,
      requiere: ['clinicaPatitasId', 'clinicaWasiId'],
      tests: [...S.listaNoIncluyeId('Ya no incluye Patitas Felices', lista, 'clinicaPatitasId'), ...S.listaIncluyeId('Sigue incluyendo Wasi Mascotas', lista, 'clinicaWasiId')],
    }),
    quitar('Limpieza: quitar Wasi Mascotas', 'clinicaWasiId'),
    req({
      desc: 'Termina sin favoritos de la prueba',
      metodo: 'GET',
      ruta: FAV,
      rol: 'cliente',
      status: 200,
      requiere: ['clinicaPatitasId', 'clinicaWasiId'],
      tests: [...S.listaNoIncluyeId('No incluye Patitas', lista, 'clinicaPatitasId'), ...S.listaNoIncluyeId('No incluye Wasi', lista, 'clinicaWasiId')],
    }),

    // --- Vencidos (mejora C2): la marca calculada solo la ve el personal -------------------------------------
    req({
      desc: 'Contadores de pedidos: traen cuántos están vencidos',
      metodo: 'GET',
      ruta: '/pedidos/resumen',
      rol: 'adminPatitas',
      status: 200,
      tests: S.prueba('vencidos es un entero no negativo y nunca supera a los pendientes', 'pm.expect(json.data.vencidos).to.be.a("number").and.at.least(0);', 'pm.expect(json.data.vencidos).to.be.at.most(json.data.pendientes);'),
    }),
    req({
      desc: 'Contadores de solicitudes de adopción: traen cuántas están vencidas',
      metodo: 'GET',
      ruta: '/solicitudes-adopcion/resumen',
      rol: 'vet1Patitas',
      status: 200,
      tests: S.prueba('vencidas es un entero no negativo y nunca supera a las pendientes', 'pm.expect(json.data.vencidas).to.be.a("number").and.at.least(0);', 'pm.expect(json.data.vencidas).to.be.at.most(json.data.pendientes);'),
    }),
    req({
      desc: 'La bandeja de pedidos del personal marca cada pedido con vencido',
      metodo: 'GET',
      ruta: '/pedidos?limite=50',
      rol: 'adminPatitas',
      status: 200,
      tests: S.prueba('Todos traen vencido (booleano)', 'json.data.forEach(function (p) { pm.expect(p.vencido, "vencido de " + p.codigo).to.be.a("boolean"); });'),
    }),
    req({
      desc: 'El cliente no recibe la marca vencido en sus pedidos',
      metodo: 'GET',
      ruta: '/pedidos?limite=50',
      rol: 'cliente',
      status: 200,
      tests: S.prueba('Ninguno trae vencido', 'json.data.forEach(function (p) { pm.expect(p).to.not.have.property("vencido"); });'),
    }),
    req({
      desc: 'La bandeja de solicitudes de adopción marca cada una con vencida',
      metodo: 'GET',
      ruta: '/solicitudes-adopcion?limite=50',
      rol: 'adminPatitas',
      status: 200,
      tests: S.prueba('Todas traen vencida (booleano)', 'json.data.forEach(function (s) { pm.expect(s.vencida, "vencida de " + s.id).to.be.a("boolean"); });'),
    }),
    req({
      desc: 'El cliente no recibe la marca vencida en sus solicitudes',
      metodo: 'GET',
      ruta: '/solicitudes-adopcion?limite=50',
      rol: 'cliente',
      status: 200,
      tests: S.prueba('Ninguna trae vencida', 'json.data.forEach(function (s) { pm.expect(s).to.not.have.property("vencida"); });'),
    }),
  ];
}

// ---------------------------------------------------------------------------
// Armado
// ---------------------------------------------------------------------------

function armar() {
  const contadores = { total: 0 };
  const carpetas = [
    construirCarpeta('00', 'Sistema', 'Comprobaciones básicas: el servidor responde y la documentación OpenAPI está publicada. El primer request inicializa la pasada.', carpetaSistema(), contadores),
    construirCarpeta('01', 'Autenticación', 'Registro, login de cada rol del seed (guarda los tokens e ids) y perfil. Incluye los errores de credenciales y validación.', carpetaAuth(), contadores),
    construirCarpeta('02', 'Servicios (CRUD)', 'Ciclo de vida de un servicio como administrador de Patitas Felices: crear, validar, consultar, reemplazar, activar/desactivar y eliminar.', carpetaServicios(), contadores),
    construirCarpeta('03', 'Aislamiento entre clínicas', 'El administrador de Wasi Mascotas no puede ver ni tocar los servicios de Patitas Felices (404, sin revelar que existen).', carpetaAislamiento(), contadores),
    construirCarpeta('04', 'Autorización por rol', 'Tokens ausentes o inválidos (401) y roles sin permiso (403).', carpetaAutorizacion(), contadores),
    construirCarpeta('05', 'Catálogo público', 'Servicios activos de cada clínica sin autenticación.', carpetaPublico(), contadores),
    construirCarpeta('06a', 'Citas: validaciones', 'Reglas que fallan antes de llegar a la mascota, por lo que bastan identificadores ficticios.', carpetaCitasValidaciones(), contadores),
    construirCarpeta('06b', 'Citas: flujo completo', 'Reservas reales, solapes, máquina de estados, videollamada y listados con Firulais, la mascota del cliente del seed que guarda 01.16 en mascotaId.', carpetaCitasFlujo(), contadores),
    construirCarpeta('07', 'Errores globales', 'Ruta inexistente y JSON roto.', carpetaErroresGlobales(), contadores),
    construirCarpeta('08', 'Mascotas', 'CRUD de mascotas del cliente, aislamiento entre dueños (404), lectura por el personal solo si la mascota tiene citas en su clínica y borrado bloqueado con citas (409). Se limpia sola.', carpetaMascotas(), contadores),
    construirCarpeta('09', 'Clínicas públicas', 'Sin autenticación: clínica por slug, búsqueda de clínicas cercanas (distancia, radio, icono) y veterinarios de una clínica.', carpetaClinicasPublicas(), contadores),
    construirCarpeta('10', 'Mi clínica y marca', 'El personal consulta su clínica y el administrador cambia su marca; al final restaura los colores originales para poder repetirse.', carpetaMiClinica(), contadores),
    construirCarpeta('11', 'Super admin', 'El superadministrador lista, crea (con su administrador) y suspende clínicas. La clínica creada queda SUSPENDIDA al terminar para no contaminar las búsquedas de las siguientes ejecuciones.', carpetaSuperAdmin(), contadores),
    construirCarpeta('12', 'Veterinarios (equipo)', 'El administrador de Patitas Felices da de alta, edita y desactiva a un veterinario; el veterinario nuevo inicia sesión y cambia su contraseña (PATCH /auth/password). Aislamiento entre clínicas (404), baja lógica bloqueada con citas pendientes (409) y efectos de la baja. El veterinario de cada pasada queda INACTIVO al terminar.', carpetaVeterinarios(), contadores),
    construirCarpeta('13', 'Historia clínica', 'Una cita presencial con la veterinaria 1 pasa a EN_CURSO y se registra, edita y consulta su historia clínica (solo el veterinario asignado escribe; el cliente solo la ve con la cita COMPLETADA; otra clínica y el superadministrador no acceden). Incluye el historial clínico de Firulais. La cita acaba COMPLETADA.', carpetaHistoria(), contadores),
    construirCarpeta('14', 'Chatbot', 'Asistente de preguntas frecuentes (REST): bienvenida, respuesta con datos de la clínica, descargo ante una consulta médica, validación (400), clínica inexistente (404) y token ausente (401). Usa al cliente de la pasada, con su propio cupo de mensajes. El canal Socket.io se prueba con npm run chat:test.', carpetaChatbot(), contadores),
    construirCarpeta('15', 'Solicitudes y pacientes', SOLICITUDES_DESCRIPCION, carpetaSolicitudes(), contadores),
    construirCarpeta('16', 'Búsqueda por necesidad y especialidades', BUSQUEDA_DESCRIPCION, carpetaBusqueda(), contadores),
    construirCarpeta('17', 'Logo y plantilla', LOGO_DESCRIPCION, carpetaLogo(), contadores),
    construirCarpeta('18', 'Tienda: productos y pedidos', TIENDA_DESCRIPCION, carpetaTienda(), contadores),
    construirCarpeta('19', 'Adopción: mascotas, fotos y solicitudes', ADOPCION_DESCRIPCION, carpetaAdopcion(), contadores),
    construirCarpeta('20', 'Favoritos y vencidos', FAVORITOS_DESCRIPCION, carpetaFavoritos(), contadores),
    construirCarpeta('21', 'Horarios de veterinarios', horarios.DESCRIPCION, horarios.carpetaHorarios({ req, S }), contadores),
    construirCarpeta('22', 'Recomendaciones por especie', recomendaciones.DESCRIPCION, recomendaciones.carpetaRecomendaciones({ req, S }), contadores),
    construirCarpeta('23', 'Inicio, reseñas y plataforma', contenido.DESCRIPCION, contenido.carpetaContenido({ req, S }), contadores),
  ];

  const coleccion = {
    info: {
      _postman_id: ID_COLECCION,
      name: 'Clinipet API',
      description:
        'Pruebas automáticas del backend de Clinipet (plataforma veterinaria multi-clínica).\n\n' +
        'Cómo usarla: importa esta colección y el entorno "Clinipet - Local", selecciona el entorno ' +
        'y ejecuta la colección COMPLETA desde 00.1 con el Runner (1 iteración, en orden); no hay que rellenar ningún id a mano. ' +
        'Cada request declara su autenticación y sus tests; el estado (tokens, ids, fechas, la mascota Firulais) ' +
        'se guarda en variables de la colección. Las carpetas 17, 18 y 19 suben archivos (multipart): si usas el Runner de Postman, fija como Working directory la carpeta backend ' +
        '(los archivos de prueba están en postman/fixtures; los crea npm run postman:build). Archivo generado por backend/postman/generar-coleccion.js: no lo edites a mano.',
      schema: ESQUEMA,
    },
    auth: { type: 'noauth' },
    event: [script('test', S.pruebasColeccion())],
    variable: [
      ...S.VARIABLES_ESTADO.map((key) => ({ key, value: '', type: 'string' })),
      ...Object.entries(S.VARIABLES_CONSTANTES).map(([key, value]) => ({ key, value, type: 'string' })),
    ],
    item: carpetas,
  };
  return { coleccion, contadores };
}

function construirColeccion() {
  return armar().coleccion;
}

function construirEntorno() {
  const valor = (key, value, type = 'default') => ({ key, value, type, enabled: true });
  return {
    id: ID_ENTORNO,
    name: 'Clinipet - Local',
    values: [
      valor('baseUrl', 'http://localhost:3000/api'),
      // Contraseña de DESARROLLO de todas las cuentas del seed (ya es pública en el README).
      valor('passwordSeed', 'Demo1234', 'secret'),
      valor('emailSuperAdmin', 'superadmin@vetsaas.test'),
      valor('emailAdminPatitas', 'admin.patitas@vetsaas.test'),
      valor('emailVet1Patitas', 'vet1.patitas@vetsaas.test'),
      valor('emailVet2Patitas', 'vet2.patitas@vetsaas.test'),
      valor('emailAdminWasi', 'admin.wasi@vetsaas.test'),
      valor('emailVet1Wasi', 'vet1.wasi@vetsaas.test'),
      valor('emailCliente', 'cliente@vetsaas.test'),
    ],
    _postman_variable_scope: 'environment',
  };
}

const { contadores: CONTADORES } = armar();
const TOTAL_REQUESTS = CONTADORES.total;

const ARCHIVO_COLECCION = path.join(__dirname, 'Clinipet.postman_collection.json');
const ARCHIVO_ENTORNO = path.join(__dirname, 'Clinipet-Local.postman_environment.json');

const serializar = (obj) => `${JSON.stringify(obj, null, 2)}\n`;

function escribir() {
  asegurarFixtures(); // archivos que sube la carpeta 17 (el mayor, de 1 MiB + 1 byte, no se versiona)
  fs.writeFileSync(ARCHIVO_COLECCION, serializar(construirColeccion()), 'utf8');
  fs.writeFileSync(ARCHIVO_ENTORNO, serializar(construirEntorno()), 'utf8');
}

module.exports = {
  construirColeccion,
  construirEntorno,
  serializar,
  TOTAL_REQUESTS,
  ARCHIVO_COLECCION,
  ARCHIVO_ENTORNO,
  ID_MASCOTA_FICTICIA,
};

if (require.main === module) {
  escribir();
  console.log(`Colección escrita: ${TOTAL_REQUESTS} requests.`);
  console.log(`  ${path.relative(process.cwd(), ARCHIVO_COLECCION)}`);
  console.log(`  ${path.relative(process.cwd(), ARCHIVO_ENTORNO)}`);
}
