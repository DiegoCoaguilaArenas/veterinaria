jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración de la documentación OpenAPI montada en la app real (Express + swagger-ui-express):
//   - paridad entre las rutas que Express tiene registradas y las operaciones del spec,
//   - el spec dice la verdad sobre quién puede llamar a cada operación (roles, públicas vs protegidas),
//   - GET /api/docs.json, la Swagger UI y sus estáticos,
//   - DOCS_ENABLED y DOCS_SERVER_URL (con copias aisladas de la app: jest.isolateModules).
// Los contratos de respuesta (esquemas contra respuestas reales) están en docs.contrato.test.js.

const express = require('express');
const request = require('supertest');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const app = require('../../src/app');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearUsuario } = require('../helpers/factories');
const { congelarReloj, restaurarReloj } = require('../helpers/reloj');
const { listarRutas, normalizarRuta } = require('../helpers/rutasExpress');
const { crearEspecificacion, OPERACIONES_PUBLICAS } = require('../../src/docs/openapi');
const { ROLES } = require('../../src/constants/roles');

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
  // El EDITOR_CONTENIDO (cuenta de la plataforma sin clínica) no forma parte del escenario base: muchas pruebas cuentan sus usuarios.
  esc.usuarios.editor = crearUsuario(db, 'EDITOR_CONTENIDO', { nombre: 'Editor Contenido', email: 'editor@vet.test' });
});
afterEach(() => restaurarReloj());

// ---------------------------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------------------------

const METODOS_HTTP = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

/** El spec que debe servir la app (función pura; la app lo construye con el mismo serverUrl). */
const spec = crearEspecificacion({ serverUrl: '/api' });

/** Todas las operaciones del spec: { clave: 'GET /ruta', metodo: 'GET', ruta: '/ruta/{id}', op }. */
const operaciones = Object.entries(spec.paths).flatMap(([ruta, item]) =>
  METODOS_HTTP.filter((m) => item[m]).map((m) => ({
    clave: `${m.toUpperCase()} ${ruta}`,
    metodo: m.toUpperCase(),
    ruta,
    op: item[m],
  }))
);
const clavesSpec = operaciones.map((o) => o.clave);

/** Rutas reales de Express en la misma forma que el spec: { clave, metodo, ruta: '/ruta/{id}' }. */
const rutasExpress = listarRutas(app).map(({ metodo, ruta }) => {
  const rutaSpec = normalizarRuta(ruta);
  return { clave: `${metodo} ${rutaSpec}`, metodo, ruta: rutaSpec };
});
const clavesExpress = rutasExpress.map((r) => r.clave);

const ordenar = (lista) => [...lista].sort();

// Las 10 operaciones de veterinarios, historia clínica y cambio de contraseña (FASE 1 del plan).
const OPERACIONES_EQUIPO_E_HISTORIA = [
  'GET /veterinarios',
  'POST /veterinarios',
  'GET /veterinarios/{id}',
  'PUT /veterinarios/{id}',
  'PATCH /veterinarios/{id}/estado',
  'PATCH /auth/password',
  'GET /citas/{id}/historia',
  'POST /citas/{id}/historia',
  'PUT /citas/{id}/historia',
  'GET /mascotas/{id}/historial',
];

/** Un UUID cualquiera para rellenar los parámetros de ruta (los controles de acceso van antes de buscarlo). */
const UUID_CUALQUIERA = '3f9d2c1e-7b4a-4e8d-9c5f-1a2b3c4d5e6f';

/** URL real de una ruta del spec: prefijo /api y UUID en cada {parámetro}. */
const urlDe = (rutaSpec) => `/api${rutaSpec.replace(/\{\w+\}/g, UUID_CUALQUIERA)}`;

/** Roles -> usuario del escenario que lo representa. */
const USUARIO_DE_ROL = Object.freeze({
  [ROLES.SUPER_ADMIN]: 'superAdmin',
  [ROLES.ADMIN_CLINICA]: 'adminA',
  [ROLES.VETERINARIO]: 'vetA1',
  [ROLES.CLIENTE]: 'cliente1',
  [ROLES.EDITOR_CONTENIDO]: 'editor',
});
const TODOS_LOS_ROLES = Object.values(ROLES);

/** Token (firmado ahora, con el reloj ya congelado) de un usuario del escenario con ese rol. */
const bearerDeRol = (rol) => bearer(esc.usuarios[USUARIO_DE_ROL[rol]]);

/**
 * Lanza la operación del spec contra la app. `autorizacion`: valor de la cabecera Authorization
 * (omitido = sin token). Las que llevan cuerpo reciben `cuerpo` (por defecto `{}`).
 */
function pedir({ metodo, ruta }, { autorizacion, cuerpo = {} } = {}) {
  let req = api()[metodo.toLowerCase()](urlDe(ruta));
  if (autorizacion) req = req.set('Authorization', autorizacion);
  return ['POST', 'PUT', 'PATCH'].includes(metodo) ? req.send(cuerpo) : req;
}

/**
 * Crea una copia AISLADA de la app (registro de módulos propio, con su propio env.js) con las
 * variables de entorno indicadas (`undefined` = borrarla). Reinicia process.env al terminar, pase
 * lo que pase, para no contaminar a los demás tests del archivo.
 */
function appAislada(entorno) {
  const respaldo = {};
  for (const [nombre, valor] of Object.entries(entorno)) {
    respaldo[nombre] = process.env[nombre];
    if (valor === undefined) delete process.env[nombre];
    else process.env[nombre] = valor;
  }
  try {
    let aislada;
    jest.isolateModules(() => {
      // dotenv simulado: al borrar una variable (p. ej. DOCS_ENABLED) env.js la recargaría desde el
      // .env del desarrollador y el resultado dependería de su máquina.
      jest.doMock('dotenv', () => ({ config: jest.fn() }));
      aislada = require('../../src/app');
    });
    return aislada;
  } finally {
    jest.dontMock('dotenv');
    for (const [nombre, valor] of Object.entries(respaldo)) {
      if (valor === undefined) delete process.env[nombre];
      else process.env[nombre] = valor;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// 1. Paridad entre las rutas de Express y el spec
// ---------------------------------------------------------------------------------------------

describe('paridad entre las rutas de Express y el spec', () => {
  it('guardián: Express registra exactamente 123 rutas (sin contar /api/docs*)', () => {
    expect(rutasExpress).toHaveLength(123);
    // Si el helper dejara de ver los routers anidados (cambio de internos de Express) esto avisa.
    expect(clavesExpress).toEqual(
      expect.arrayContaining([
        'GET /health',
        'POST /auth/login',
        'POST /citas/{id}/iniciar-virtual',
        'GET /mascotas/{id}',
        'GET /public/clinicas/cercanas',
        'GET /public/clinicas/buscar',
        'GET /public/etiquetas',
        'GET /public/clinicas/{slug}',
        'GET /public/clinicas/{clinicaId}/veterinarios',
        'PATCH /clinicas/{id}/estado',
        'PUT /clinicas/mia/especialidades',
        // Logo (F2C): dos segmentos, no chocan con '/:slug' ni con '/cercanas' / '/buscar'.
        'POST /clinicas/mia/logo',
        'DELETE /clinicas/mia/logo',
        'GET /public/clinicas/{clinicaId}/logo',
        // Solicitudes y pacientes (F2A): '/citas/solicitudes' va antes que '/citas/{id}'.
        'GET /citas/solicitudes',
        'GET /citas/solicitudes/resumen',
        'PATCH /citas/{id}/leida',
        'GET /pacientes',
        'GET /pacientes/buscar',
        // Montadas con routers anidados y parámetros de montaje (mergeParams): /citas/:id/historia y /mascotas/:id/historial.
        'PATCH /auth/password',
        'GET /veterinarios/{id}',
        'PATCH /veterinarios/{id}/estado',
        'GET /citas/{id}/historia',
        'POST /citas/{id}/historia',
        'PUT /citas/{id}/historia',
        'GET /mascotas/{id}/historial',
      ])
    );
  });

  it('las 10 operaciones de veterinarios, historia clínica y cambio de contraseña están en el spec y en Express', () => {
    expect(OPERACIONES_EQUIPO_E_HISTORIA).toHaveLength(10);
    for (const clave of OPERACIONES_EQUIPO_E_HISTORIA) {
      expect(clavesSpec).toContain(clave);
      expect(clavesExpress).toContain(clave);
    }
  });

  // Las rutas dinámicas de /public/clinicas conviven: '/:slug' (un segmento) no se confunde con las de dos
  // segmentos y 'cercanas' y 'buscar' van antes que '/:slug'. Aquí solo se comprueba que existen como operaciones.
  it('las 7 operaciones de /public/clinicas y /public/etiquetas están en el spec y en Express', () => {
    const publicas = [
      'GET /public/clinicas/cercanas',
      'GET /public/clinicas/buscar',
      'GET /public/etiquetas',
      'GET /public/clinicas/{slug}',
      'GET /public/clinicas/{clinicaId}/servicios',
      'GET /public/clinicas/{clinicaId}/veterinarios',
      'GET /public/clinicas/{clinicaId}/logo',
    ];
    for (const clave of publicas) {
      expect(clavesSpec).toContain(clave);
      expect(clavesExpress).toContain(clave);
    }
  });

  // El chatbot REST (/chatbot/bienvenida y /chatbot/mensajes) es protegido y sin `authorize`: abierto a todos los roles.
  it('las 2 operaciones del chatbot están en el spec y en Express, y no restringen roles', () => {
    const chatbot = ['GET /chatbot/bienvenida', 'POST /chatbot/mensajes'];
    for (const clave of chatbot) {
      expect(clavesSpec).toContain(clave);
      expect(clavesExpress).toContain(clave);
      const op = operaciones.find((o) => o.clave === clave).op;
      expect(ordenar(op['x-roles'])).toEqual(ordenar(Object.values(ROLES)));
    }
  });

  it('el spec documenta exactamente 123 operaciones', () => {
    expect(operaciones).toHaveLength(123);
  });

  it('listarRutas no devuelve rutas duplicadas ni las de la propia documentación', () => {
    expect(new Set(clavesExpress).size).toBe(clavesExpress.length);
    for (const { ruta } of listarRutas(app)) expect(ruta).not.toMatch(/^\/api\/docs/);
  });

  it.each(rutasExpress.map((r) => [r.clave, r.metodo, r.ruta]))('%s está documentada en el spec', (_clave, metodo, ruta) => {
    expect(spec.paths[ruta]).toBeDefined();
    expect(spec.paths[ruta][metodo.toLowerCase()]).toBeDefined();
  });

  it.each(operaciones.map((o) => [o.clave]))('%s (spec) existe en Express', (clave) => {
    expect(clavesExpress).toContain(clave);
  });

  it('son exactamente las mismas operaciones en ambos sentidos (mismos nombres de parámetro incluidos)', () => {
    expect(ordenar(clavesExpress)).toEqual(ordenar(clavesSpec));
  });
});

// ---------------------------------------------------------------------------------------------
// 2. Roles: el x-roles del spec es el que aplica la app
// ---------------------------------------------------------------------------------------------

describe('roles: x-roles del spec frente a authorize de la app', () => {
  const conXRoles = operaciones.filter((o) => Array.isArray(o.op['x-roles']));
  const restringidas = conXRoles.filter((o) => o.op['x-roles'].length < TODOS_LOS_ROLES.length);

  it('guardián: 90 operaciones tienen x-roles restringido y todas usan roles con usuario en el escenario', () => {
    expect(restringidas).toHaveLength(90);
    for (const { op } of conXRoles) for (const rol of op['x-roles']) expect(USUARIO_DE_ROL[rol]).toBeDefined();
  });

  // Cada rol que NO figura en x-roles. Sin tenantScope (POST /citas, PATCH /citas/{id}/estado) o con él
  // (servicios, iniciar-virtual) la respuesta debe ser siempre 403 ROL_NO_PERMITIDO: authorize va primero
  // (ni SIN_CLINICA ni VALIDATION_ERROR ni 404).
  const noPermitidos = restringidas.flatMap((o) =>
    TODOS_LOS_ROLES.filter((rol) => !o.op['x-roles'].includes(rol)).map((rol) => [`${o.clave} con rol ${rol}`, o, rol])
  );

  it('cada operación restringida deja fuera al menos un rol', () => {
    expect(new Set(noPermitidos.map(([, o]) => o.clave)).size).toBe(90);
  });

  it('las 13 restringidas de mascotas y clínicas (FASE 2, especialidades y logo) están entre las restringidas', () => {
    const nuevas = [
      'GET /mascotas',
      'POST /mascotas',
      'GET /mascotas/{id}',
      'PUT /mascotas/{id}',
      'DELETE /mascotas/{id}',
      'GET /clinicas/mia',
      'PUT /clinicas/mia/marca',
      'GET /clinicas',
      'POST /clinicas',
      'PATCH /clinicas/{id}/estado',
      'PUT /clinicas/mia/especialidades',
      'POST /clinicas/mia/logo',
      'DELETE /clinicas/mia/logo',
    ];
    expect(ordenar(restringidas.map((o) => o.clave))).toEqual(expect.arrayContaining(ordenar(nuevas)));
    // Las 3 operaciones nuevas de /public/clinicas no llevan x-roles: son públicas.
    for (const clave of ['GET /public/clinicas/cercanas', 'GET /public/clinicas/{slug}', 'GET /public/clinicas/{clinicaId}/veterinarios']) {
      expect(conXRoles.map((o) => o.clave)).not.toContain(clave);
    }
  });

  // Roles exactos de las operaciones nuevas (veterinarios, historia clínica y cambio de contraseña).
  const ROLES_NUEVAS = {
    'GET /veterinarios': [ROLES.ADMIN_CLINICA],
    'POST /veterinarios': [ROLES.ADMIN_CLINICA],
    'GET /veterinarios/{id}': [ROLES.ADMIN_CLINICA],
    'PUT /veterinarios/{id}': [ROLES.ADMIN_CLINICA],
    'PATCH /veterinarios/{id}/estado': [ROLES.ADMIN_CLINICA],
    'GET /citas/{id}/historia': [ROLES.ADMIN_CLINICA, ROLES.VETERINARIO, ROLES.CLIENTE],
    'POST /citas/{id}/historia': [ROLES.VETERINARIO],
    'PUT /citas/{id}/historia': [ROLES.VETERINARIO],
    'GET /mascotas/{id}/historial': [ROLES.ADMIN_CLINICA, ROLES.VETERINARIO, ROLES.CLIENTE],
  };
  const nuevasRestringidas = restringidas.filter((o) => o.clave in ROLES_NUEVAS);

  it('las 9 restringidas de veterinarios e historia clínica (FASE 1) están entre las restringidas, con sus roles exactos', () => {
    expect(nuevasRestringidas.map((o) => o.clave).sort()).toEqual(Object.keys(ROLES_NUEVAS).sort());
    for (const { clave, op } of nuevasRestringidas) expect([clave, [...op['x-roles']].sort()]).toEqual([clave, [...ROLES_NUEVAS[clave]].sort()]);
    // SUPER_ADMIN (datos sensibles) queda fuera de toda la historia clínica y del equipo.
    for (const { op } of nuevasRestringidas) expect(op['x-roles']).not.toContain(ROLES.SUPER_ADMIN);
  });

  it('las 14 restringidas de la tienda tienen sus roles exactos (el VETERINARIO solo consulta)', () => {
    const ROLES_TIENDA = {
      'GET /productos': [ROLES.ADMIN_CLINICA, ROLES.VETERINARIO],
      'POST /productos': [ROLES.ADMIN_CLINICA],
      'GET /productos/{id}': [ROLES.ADMIN_CLINICA, ROLES.VETERINARIO],
      'PUT /productos/{id}': [ROLES.ADMIN_CLINICA],
      'PATCH /productos/{id}': [ROLES.ADMIN_CLINICA],
      'DELETE /productos/{id}': [ROLES.ADMIN_CLINICA],
      'POST /productos/{id}/imagen': [ROLES.ADMIN_CLINICA],
      'DELETE /productos/{id}/imagen': [ROLES.ADMIN_CLINICA],
      'POST /pedidos': [ROLES.CLIENTE],
      'GET /pedidos': [ROLES.CLIENTE, ROLES.ADMIN_CLINICA, ROLES.VETERINARIO],
      'GET /pedidos/resumen': [ROLES.ADMIN_CLINICA],
      'GET /pedidos/{id}': [ROLES.CLIENTE, ROLES.ADMIN_CLINICA, ROLES.VETERINARIO],
      'PATCH /pedidos/{id}/leido': [ROLES.ADMIN_CLINICA],
      'PATCH /pedidos/{id}/estado': [ROLES.CLIENTE, ROLES.ADMIN_CLINICA],
    };
    const tienda = restringidas.filter((o) => o.clave in ROLES_TIENDA);
    expect(tienda.map((o) => o.clave).sort()).toEqual(Object.keys(ROLES_TIENDA).sort());
    for (const { clave, op } of tienda) expect([clave, [...op['x-roles']].sort()]).toEqual([clave, [...ROLES_TIENDA[clave]].sort()]);
    // El SUPER_ADMIN no accede a la tienda (datos de clientes y de la clínica).
    for (const { op } of tienda) expect(op['x-roles']).not.toContain(ROLES.SUPER_ADMIN);
    // Ninguna operación que cambie la tienda es del VETERINARIO.
    for (const { clave, op } of tienda) if (clave !== 'GET /productos' && clave !== 'GET /productos/{id}' && clave !== 'GET /pedidos' && clave !== 'GET /pedidos/{id}') expect(op['x-roles']).not.toContain(ROLES.VETERINARIO);
  });

  it('las 13 restringidas de la adopción tienen sus roles exactos (el personal publica; solo el cliente solicita)', () => {
    const PERSONAL = [ROLES.ADMIN_CLINICA, ROLES.VETERINARIO];
    const ROLES_ADOPCION = {
      'GET /adopciones': PERSONAL,
      'POST /adopciones': PERSONAL,
      'GET /adopciones/{id}': PERSONAL,
      'PATCH /adopciones/{id}': PERSONAL,
      'DELETE /adopciones/{id}': PERSONAL,
      'POST /adopciones/{id}/fotos': PERSONAL,
      'PUT /adopciones/{id}/fotos/orden': PERSONAL,
      'DELETE /adopciones/{id}/fotos/{fotoId}': PERSONAL,
      'POST /adopciones/{id}/solicitudes': [ROLES.CLIENTE],
      'GET /solicitudes-adopcion': [ROLES.CLIENTE, ...PERSONAL],
      'GET /solicitudes-adopcion/resumen': PERSONAL,
      'PATCH /solicitudes-adopcion/{id}/leida': PERSONAL,
      'PATCH /solicitudes-adopcion/{id}/estado': [ROLES.CLIENTE, ...PERSONAL],
    };
    const adopcion = restringidas.filter((o) => o.clave in ROLES_ADOPCION);
    expect(adopcion.map((o) => o.clave).sort()).toEqual(Object.keys(ROLES_ADOPCION).sort());
    for (const { clave, op } of adopcion) expect([clave, [...op['x-roles']].sort()]).toEqual([clave, [...ROLES_ADOPCION[clave]].sort()]);
    // El SUPER_ADMIN no accede a la adopción (datos de adoptantes) y el CLIENTE nunca publica ni gestiona fotos.
    for (const { op } of adopcion) expect(op['x-roles']).not.toContain(ROLES.SUPER_ADMIN);
    for (const { clave, op } of adopcion) if (clave.includes('/adopciones') && !clave.includes('solicitudes')) expect(op['x-roles']).not.toContain(ROLES.CLIENTE);
  });

  it('PATCH /auth/password es para los cuatro roles: lleva x-roles completo y NO está entre las restringidas', () => {
    const operacion = operaciones.find((o) => o.clave === 'PATCH /auth/password');
    expect([...operacion.op['x-roles']].sort()).toEqual([...TODOS_LOS_ROLES].sort());
    expect(restringidas.map((o) => o.clave)).not.toContain('PATCH /auth/password');
  });

  it.each(noPermitidos)('%s -> 403 ROL_NO_PERMITIDO', async (_nombre, operacion, rol) => {
    const res = await pedir(operacion, { autorizacion: bearerDeRol(rol) });
    esperarError(res, 403, 'ROL_NO_PERMITIDO');
  });

  // En las rutas nuevas authorize va PRIMERO: un rol no permitido recibe 403 ROL_NO_PERMITIDO aunque el id de la ruta
  // no sea un UUID y el cuerpo sea inválido (validate iría después) y aunque no tenga clínica (SUPER_ADMIN: tenantScope
  // respondería SIN_CLINICA si fuera antes).
  const noPermitidosNuevas = nuevasRestringidas.flatMap((o) =>
    TODOS_LOS_ROLES.filter((rol) => !o.op['x-roles'].includes(rol)).map((rol) => [`${o.clave} con rol ${rol}`, o, rol])
  );

  it('las 9 operaciones nuevas dejan fuera algún rol (y hay casos de cada una)', () => {
    expect(new Set(noPermitidosNuevas.map(([, o]) => o.clave)).size).toBe(9);
  });

  it.each(noPermitidosNuevas)('%s: authorize va antes que validate y que tenantScope (id inválido y cuerpo con campos no permitidos)', async (_nombre, operacion, rol) => {
    const url = `/api${operacion.ruta.replace(/\{\w+\}/g, 'no-es-uuid')}`;
    let req = api()[operacion.metodo.toLowerCase()](url).set('Authorization', bearerDeRol(rol));
    if (['POST', 'PUT', 'PATCH'].includes(operacion.metodo)) req = req.send({ rol: 'SUPER_ADMIN', clinicaId: 'x', citaId: 'x' });

    esperarError(await req, 403, 'ROL_NO_PERMITIDO');
  });

  // Recíproco: los roles que el spec declara sí pasan la autorización (la petición vacía puede acabar
  // en 400/404/200, pero nunca en 401 ni en 403 ROL_NO_PERMITIDO, y nunca en un error interno).
  const permitidos = conXRoles.flatMap((o) => o.op['x-roles'].map((rol) => [`${o.clave} con rol ${rol}`, o, rol]));

  it.each(permitidos)('%s pasa la autorización', async (_nombre, operacion, rol) => {
    const res = await pedir(operacion, { autorizacion: bearerDeRol(rol) });
    expect(res.status).not.toBe(401);
    expect(res.status).toBeLessThan(500);
    if (res.status === 403) expect(res.body.error.code).not.toBe('ROL_NO_PERMITIDO');
    // Y el status que dio (200/400/404...) es uno de los que el spec documenta para esa operación.
    expect(Object.keys(operacion.op.responses)).toContain(String(res.status));
  });
});

// ---------------------------------------------------------------------------------------------
// 3. Operaciones públicas y protegidas: lo documentado como público lo es de verdad
// ---------------------------------------------------------------------------------------------

describe('operaciones públicas y protegidas (sin token)', () => {
  // Qué respuesta da cada operación pública con una petición inválida y sin token. Lo único que importa
  // es que NO sea 401: la validación (400) y la búsqueda (404) ocurren sin autenticar.
  const ESPERADO_PUBLICAS = {
    'GET /health': { status: 200 },
    'POST /auth/register': { status: 400, code: 'VALIDATION_ERROR' },
    'POST /auth/login': { status: 400, code: 'VALIDATION_ERROR' },
    'GET /public/clinicas/{clinicaId}/servicios': { status: 404, code: 'CLINICA_NO_ENCONTRADA' },
    // `pedir` rellena {slug} con un UUID, que cumple el formato de slug (a-f, 0-9 y guiones): pasa la
    // validación y la búsqueda no encuentra ninguna clínica con ese slug.
    'GET /public/clinicas/{slug}': { status: 404, code: 'CLINICA_NO_ENCONTRADA' },
    // Sin lat ni lng (obligatorios) la validación del query falla antes de buscar nada.
    'GET /public/clinicas/cercanas': { status: 400, code: 'VALIDATION_ERROR' },
    // Sin q ni etiquetas la validación del query falla antes de buscar nada.
    'GET /public/clinicas/buscar': { status: 400, code: 'VALIDATION_ERROR' },
    'GET /public/etiquetas': { status: 200 },
    // Listados generales de toda la plataforma: responden 200 sin token; el detalle de un producto inexistente, 404.
    'GET /public/clinicas': { status: 200 },
    'GET /public/recomendaciones': { status: 200 },
    'GET /public/productos': { status: 200 },
    'GET /public/productos/{id}': { status: 404, code: 'PRODUCTO_NO_ENCONTRADO' },
    'GET /public/clinicas/{clinicaId}/veterinarios': { status: 404, code: 'CLINICA_NO_ENCONTRADA' },
    // Sin `fecha` (obligatoria) la validación del query falla antes de buscar nada.
    'GET /public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad': { status: 400, code: 'VALIDATION_ERROR' },
    // El UUID de `pedir` no es de ninguna clínica: sin clínica no hay recomendaciones (404, sin pedir token).
    'GET /public/clinicas/{clinicaId}/recomendaciones': { status: 404, code: 'CLINICA_NO_ENCONTRADA' },
    // El UUID de `pedir` no es de ninguna clínica: sin clínica no hay logo (404, sin pedir token).
    'GET /public/clinicas/{clinicaId}/logo': { status: 404, code: 'LOGO_NO_ENCONTRADO' },
    // Tienda: sin clínica con ese id no hay catálogo ni imagen (404, sin pedir token).
    'GET /public/clinicas/{clinicaId}/productos': { status: 404, code: 'CLINICA_NO_ENCONTRADA' },
    'GET /public/clinicas/{clinicaId}/productos/{id}/imagen': { status: 404, code: 'IMAGEN_NO_ENCONTRADA' },
    // Adopción: el UUID de `pedir` no es de ninguna mascota (404 sin pedir token); el listado público responde 200.
    'GET /public/adopciones': { status: 200 },
    'GET /public/adopciones/{id}': { status: 404, code: 'MASCOTA_ADOPCION_NO_ENCONTRADA' },
    'GET /public/adopciones/{id}/fotos/{fotoId}': { status: 404, code: 'FOTO_NO_ENCONTRADA' },
    // Ficha informativa, banners, destacadas, reseñas, popularidad e invitaciones: públicas (404 o 200, nunca 401).
    'GET /public/clinicas/{clinicaId}/ficha-informativa': { status: 404, code: 'CLINICA_NO_ENCONTRADA' },
    'GET /public/banners': { status: 200 },
    'GET /public/clinicas/destacadas': { status: 200 },
    'GET /public/clinicas/{clinicaId}/resenas': { status: 404, code: 'CLINICA_NO_ENCONTRADA' },
    'GET /public/clinicas/populares': { status: 200 },
    // El UUID de `pedir` cumple el formato del token pero no es de ninguna invitación.
    'GET /public/invitaciones/{token}': { status: 404, code: 'INVITACION_NO_ENCONTRADA' },
    'POST /public/invitaciones/{token}/aceptar': { status: 400, code: 'VALIDATION_ERROR' },
  };

  it('guardián: 28 operaciones son públicas', () => {
    expect(OPERACIONES_PUBLICAS).toHaveLength(28);
  });

  it('el caso esperado de cada operación pública está definido (y no sobra ninguno)', () => {
    expect(ordenar(Object.keys(ESPERADO_PUBLICAS))).toEqual(ordenar(OPERACIONES_PUBLICAS));
  });

  it.each(OPERACIONES_PUBLICAS.map((c) => [c]))('%s responde sin token (no es 401)', async (clave) => {
    const operacion = operaciones.find((o) => o.clave === clave);
    const esperado = ESPERADO_PUBLICAS[clave];
    expect(operacion).toBeDefined();
    expect(esperado).toBeDefined();

    const res = await pedir(operacion); // sin Authorization; las que llevan cuerpo reciben `{}` (inválido)

    expect(res.status).not.toBe(401);
    if (esperado.code) esperarError(res, esperado.status, esperado.code);
    else expect(res.status).toBe(esperado.status);
  });

  const protegidas = operaciones.filter((o) => !OPERACIONES_PUBLICAS.includes(o.clave));

  it('guardián: 95 operaciones son protegidas (123 menos las 28 públicas)', () => {
    expect(protegidas).toHaveLength(95);
  });

  it('las 10 operaciones nuevas (veterinarios, historia clínica y cambio de contraseña) son todas protegidas', () => {
    for (const clave of OPERACIONES_EQUIPO_E_HISTORIA) {
      expect(protegidas.map((o) => o.clave)).toContain(clave);
      expect(OPERACIONES_PUBLICAS).not.toContain(clave);
    }
  });

  it.each(protegidas.map((o) => [o.clave, o]))('%s sin token -> 401 TOKEN_INVALIDO', async (_clave, operacion) => {
    esperarError(await pedir(operacion), 401, 'TOKEN_INVALIDO');
  });

  it('los endpoints de la documentación (docs.json, UI y estáticos) tampoco piden token', async () => {
    for (const ruta of ['/api/docs.json', '/api/docs/', '/api/docs/swagger-ui-init.js']) {
      const res = await api().get(ruta);
      expect(res.status).toBe(200);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// 4. GET /api/docs.json
// ---------------------------------------------------------------------------------------------

describe('GET /api/docs.json', () => {
  it('200 application/json con el documento OpenAPI 3.0.3 crudo (sin envoltorio { success, data })', async () => {
    const res = await api().get('/api/docs.json');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body).not.toHaveProperty('success');
    expect(res.body).not.toHaveProperty('data');
    expect(Object.keys(res.body.paths)).toHaveLength(92);
  });

  it('sirve exactamente el spec de crearEspecificacion con servers[0].url = "/api" (DOCS_SERVER_URL por defecto)', async () => {
    const res = await api().get('/api/docs.json');
    expect(res.body.servers).toEqual([{ url: '/api', description: 'Servidor actual' }]);
    expect(res.body).toEqual(spec);
  });

  it('es estable: dos peticiones devuelven el mismo documento (se construye una sola vez)', async () => {
    const a = await api().get('/api/docs.json');
    const b = await api().get('/api/docs.json');
    expect(b.body).toEqual(a.body);
  });
});

// ---------------------------------------------------------------------------------------------
// 5. Swagger UI
// ---------------------------------------------------------------------------------------------

describe('Swagger UI en /api/docs', () => {
  it('GET /api/docs (sin barra final) redirige a /api/docs/ para que carguen los estáticos relativos', async () => {
    const res = await api().get('/api/docs').redirects(0);
    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('/api/docs/');
  });

  it('GET /api/docs siguiendo la redirección -> 200 text/html con la Swagger UI', async () => {
    const res = await api().get('/api/docs').redirects(1);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.text).toContain('swagger-ui');
  });

  it('GET /api/docs/ -> 200 text/html con el título configurado y el script de inicialización', async () => {
    const res = await api().get('/api/docs/');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.text).toContain('swagger-ui');
    expect(res.text).toContain('<title>Clinipet API — Docs</title>');
    expect(res.text).toContain('swagger-ui-init.js');
  });

  it('GET /api/docs/swagger-ui-init.js -> 200 JavaScript con el spec y las opciones de la UI', async () => {
    const res = await api().get('/api/docs/swagger-ui-init.js');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
    expect(res.text).toContain('SwaggerUIBundle');
    expect(res.text).toContain('"openapi": "3.0.3"');
    expect(res.text).toContain('"persistAuthorization": true');
    expect(res.text).toContain('"docExpansion": "list"');
    expect(res.text).toContain('"url": "/api"');
  });

  it.each([
    ['/api/docs/swagger-ui.css', /text\/css/],
    ['/api/docs/swagger-ui-bundle.js', /javascript/],
  ])('el estático %s se sirve (200)', async (ruta, tipo) => {
    const res = await api().get(ruta);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(tipo);
  });

  it('no expone el package.json de swagger-ui-dist (404)', async () => {
    const res = await api().get('/api/docs/package.json');
    expect(res.status).toBe(404);
  });

  it('la documentación no interfiere con la API: /api/health y las rutas protegidas siguen igual', async () => {
    esperarExito(await api().get('/api/health'));
    esperarError(await api().get('/api/servicios'), 401, 'TOKEN_INVALIDO');
    esperarError(await api().get('/api/nope'), 404, 'RUTA_NO_ENCONTRADA');
  });
});

// ---------------------------------------------------------------------------------------------
// 6. DOCS_ENABLED
// ---------------------------------------------------------------------------------------------

describe('documentación desactivada (DOCS_ENABLED)', () => {
  describe("DOCS_ENABLED='false'", () => {
    let sinDocs;
    beforeAll(() => {
      sinDocs = appAislada({ DOCS_ENABLED: 'false' });
    });

    it('el entorno se reinicia tras crear la copia aislada', () => {
      expect(process.env.DOCS_ENABLED).toBe('true');
    });

    it.each(['/api/docs', '/api/docs/', '/api/docs.json', '/api/docs/swagger-ui-init.js', '/api/docs/swagger-ui.css'])(
      'GET %s -> 404 RUTA_NO_ENCONTRADA',
      async (ruta) => {
        const res = await request(sinDocs).get(ruta);
        esperarError(res, 404, 'RUTA_NO_ENCONTRADA');
        expect(res.body.message).toContain(ruta);
      }
    );

    it('/api/health sigue respondiendo 200', async () => {
      const res = await request(sinDocs).get('/api/health');
      expect(esperarExito(res)).toMatchObject({ status: 'ok' });
    });

    it('la bienvenida (GET /) anuncia la documentación como null', async () => {
      const res = await request(sinDocs).get('/');
      expect(esperarExito(res)).toEqual({ servicio: 'Clinipet API', salud: '/api/health', documentacion: null });
    });

    it('el resto de la API sigue montada (ruta protegida sin token -> 401, no 404)', async () => {
      esperarError(await request(sinDocs).get('/api/servicios'), 401, 'TOKEN_INVALIDO');
      esperarError(await request(sinDocs).post('/api/auth/login').send({}), 400, 'VALIDATION_ERROR');
    });

    it('listarRutas ve las mismas 123 rutas con y sin documentación (esta no es una ruta de negocio)', () => {
      expect(listarRutas(sinDocs)).toHaveLength(123);
    });

    it('las rutas nuevas (veterinarios, historia clínica y cambio de contraseña) siguen montadas sin documentación', async () => {
      esperarError(await request(sinDocs).get('/api/veterinarios'), 401, 'TOKEN_INVALIDO');
      esperarError(await request(sinDocs).patch('/api/auth/password').send({}), 401, 'TOKEN_INVALIDO');
      esperarError(await request(sinDocs).get(`/api/citas/${UUID_CUALQUIERA}/historia`), 401, 'TOKEN_INVALIDO');
      esperarError(await request(sinDocs).get(`/api/mascotas/${UUID_CUALQUIERA}/historial`), 401, 'TOKEN_INVALIDO');
    });
  });

  it('con DOCS_ENABLED desactivada no se llega a cargar docs.routes (no se construye el spec); activada, sí', () => {
    let cargas = 0;
    jest.doMock('../../src/docs/docs.routes', () => {
      cargas += 1;
      return express.Router();
    });
    try {
      appAislada({ DOCS_ENABLED: 'false' });
      expect(cargas).toBe(0);
      appAislada({ DOCS_ENABLED: 'true' });
      expect(cargas).toBe(1);
    } finally {
      jest.dontMock('../../src/docs/docs.routes');
    }
  });

  it('sin DOCS_ENABLED en producción la documentación NO se monta por defecto (404)', async () => {
    const produccion = appAislada({ NODE_ENV: 'production', DOCS_ENABLED: undefined });
    esperarError(await request(produccion).get('/api/docs.json'), 404, 'RUTA_NO_ENCONTRADA');
    esperarError(await request(produccion).get('/api/docs'), 404, 'RUTA_NO_ENCONTRADA');
    esperarExito(await request(produccion).get('/api/health'));
    expect(process.env.NODE_ENV).toBe('test');
    expect(process.env.DOCS_ENABLED).toBe('true');
  });

  it("DOCS_ENABLED='true' explícito la monta incluso en producción", async () => {
    const produccion = appAislada({ NODE_ENV: 'production', DOCS_ENABLED: 'true' });
    const res = await request(produccion).get('/api/docs.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
  });

  it('sin DOCS_ENABLED fuera de producción (test/development) sí se monta por defecto', async () => {
    for (const nodeEnv of ['test', 'development']) {
      const res = await request(appAislada({ NODE_ENV: nodeEnv, DOCS_ENABLED: undefined })).get('/api/docs.json');
      expect(res.status).toBe(200);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// 7. DOCS_SERVER_URL
// ---------------------------------------------------------------------------------------------

describe('DOCS_SERVER_URL', () => {
  it.each(['http://x.test/api', 'https://api.vetsaas.example/v1', '/otra/base'])(
    'servers[0].url del spec servido refleja DOCS_SERVER_URL=%s',
    async (url) => {
      const copia = appAislada({ DOCS_SERVER_URL: url });
      const res = await request(copia).get('/api/docs.json');

      expect(res.status).toBe(200);
      expect(res.body.servers).toEqual([{ url, description: 'Servidor actual' }]);
      expect(res.body).toEqual(crearEspecificacion({ serverUrl: url }));
      expect(process.env.DOCS_SERVER_URL).toBe('/api'); // el entorno se reinició
    }
  );

  it('la Swagger UI usa ese mismo servidor (swagger-ui-init.js lo incrusta)', async () => {
    const copia = appAislada({ DOCS_SERVER_URL: 'http://x.test/api' });
    const res = await request(copia).get('/api/docs/swagger-ui-init.js');
    expect(res.status).toBe(200);
    expect(res.text).toContain('"url": "http://x.test/api"');
    expect(res.text).not.toContain('"url": "/api"');
  });

  it('cambiar DOCS_SERVER_URL no cambia las rutas reales: la API sigue bajo /api', async () => {
    const copia = appAislada({ DOCS_SERVER_URL: 'http://x.test/api' });
    esperarExito(await request(copia).get('/api/health'));
  });
});

// ---------------------------------------------------------------------------------------------
// 8. El propio helper tests/helpers/rutasExpress.js (sobre una mini-app de prueba)
// ---------------------------------------------------------------------------------------------

describe('helper listarRutas / normalizarRuta', () => {
  const nulo = (_req, res) => res.end();

  /** App pequeña con los casos que importan: routers anidados, parámetros, '/', all y varios métodos. */
  function miniApp() {
    const mini = express();

    const nieto = express.Router({ mergeParams: true });
    nieto.get('/', nulo);
    nieto.put('/detalle/:detalleId', nulo);

    const v1 = express.Router();
    v1.get('/', nulo);
    v1.route('/items/:itemId').get(nulo).delete(nulo);
    v1.use('/nietos/:nietoId', nieto);

    const miembros = express.Router({ mergeParams: true });
    miembros.post('/', nulo);

    const enRaiz = express.Router();
    enRaiz.get('/sin-prefijo', nulo);

    const docs = express.Router();
    docs.get('/', nulo);
    docs.get('/otra', nulo);

    mini.get('/raiz', nulo);
    mini.route('/comodin').all(nulo); // route.all(): solo marca _all (no es un método concreto), no genera registros
    mini.use(express.json()); // middleware global (no es un router)
    mini.use('/api/v1', v1);
    mini.use('/api/grupos/:grupoId/miembros', miembros);
    mini.use('/', enRaiz);
    mini.get('/api/docs.json', nulo);
    mini.use('/api/docs', docs);
    mini.route('/doble').post(nulo).patch(nulo);
    return mini;
  }

  it('recorre routers anidados con su prefijo, los parámetros de montaje y un registro por método', () => {
    expect(ordenar(listarRutas(miniApp()).map((r) => `${r.metodo} ${r.ruta}`))).toEqual(
      ordenar([
        'GET /raiz',
        'GET /api/v1',
        'GET /api/v1/items/:itemId',
        'DELETE /api/v1/items/:itemId',
        'GET /api/v1/nietos/:nietoId',
        'PUT /api/v1/nietos/:nietoId/detalle/:detalleId',
        'POST /api/grupos/:grupoId/miembros',
        'GET /sin-prefijo',
        'POST /doble',
        'PATCH /doble',
      ])
    );
  });

  it('un router montado con "/" (fast_slash) no añade prefijo y una ruta "/" es el propio prefijo (sin barra final)', () => {
    const rutas = listarRutas(miniApp()).map((r) => r.ruta);
    expect(rutas).toContain('/sin-prefijo');
    expect(rutas).toContain('/api/v1');
    expect(rutas).not.toContain('/api/v1/');
  });

  it('excluye /api/docs, /api/docs/... y /api/docs.json pero no rutas parecidas', () => {
    const mini = miniApp();
    mini.get('/api/documentos', nulo);
    const rutas = listarRutas(mini).map((r) => r.ruta);
    expect(rutas).toContain('/api/documentos');
    expect(rutas.filter((r) => r.startsWith('/api/docs'))).toEqual([]);
  });

  it('devuelve métodos en mayúsculas y nunca "_ALL"', () => {
    for (const { metodo } of listarRutas(miniApp())) expect(metodo).toMatch(/^[A-Z]+$/);
    expect(listarRutas(miniApp()).some((r) => r.ruta === '/comodin')).toBe(false);
  });

  it('lanza un error claro si la app no es una app de Express 4 (sin _router)', () => {
    expect(() => listarRutas({})).toThrow(/Express 4/);
    expect(() => listarRutas(undefined)).toThrow(/Express 4/);
    expect(() => listarRutas(express())).toThrow(/Express 4/); // app sin ninguna ruta: _router aún no existe
  });

  describe('falla en vez de listar mal cuando no entiende la estructura', () => {
    const conCapa = (capa) => ({ _router: { stack: [capa] } });
    const router = (regexp, keys = []) => ({ name: 'router', regexp, keys, handle: { stack: [] } });

    it('regexp de montaje con construcciones que no sabe interpretar', () => {
      expect(() => listarRutas(conCapa(router(/^\/(a|b)\/?(?=\/|$)/i)))).toThrow(/regexp de montaje no soportado/);
    });

    it('más parámetros en el regexp que en layer.keys', () => {
      expect(() => listarRutas(conCapa(router(/^\/a(?:\/([^/]+?))\/?(?=\/|$)/i)))).toThrow(/más parámetros que layer\.keys/);
    });

    it('layer.keys con parámetros que el regexp no contiene', () => {
      expect(() => listarRutas(conCapa(router(/^\/a\/?(?=\/|$)/i, [{ name: 'x' }])))).toThrow(/no se encontraron todos los parámetros/);
    });

    it('rutas que no son texto (p. ej. una expresión regular)', () => {
      const capa = { route: { path: /^\/re$/, methods: { get: true } } };
      expect(() => listarRutas(conCapa(capa))).toThrow(/solo se admiten rutas de texto/);
    });

    it('una ruta con varios caminos (arreglo de textos) genera un registro por camino', () => {
      const capa = { route: { path: ['/a', '/b/:id'], methods: { get: true, post: false } } };
      expect(listarRutas(conCapa(capa))).toEqual([
        { metodo: 'GET', ruta: '/a' },
        { metodo: 'GET', ruta: '/b/:id' },
      ]);
    });
  });

  describe('normalizarRuta', () => {
    it.each([
      ['/api/health', '/health'],
      ['/api/servicios', '/servicios'],
      ['/api/servicios/:id', '/servicios/{id}'],
      ['/api/servicios/:id/estado', '/servicios/{id}/estado'],
      ['/api/public/clinicas/:clinicaId/servicios', '/public/clinicas/{clinicaId}/servicios'],
      ['/api/a/:x/b/:y_2', '/a/{x}/b/{y_2}'],
      ['/api', '/'],
      ['/otra/:x', '/otra/{x}'], // sin prefijo /api: solo cambian los parámetros
      ['/apix/foo', '/apix/foo'], // "/apix" no es el prefijo /api
    ])('%s -> %s', (entrada, esperada) => {
      expect(normalizarRuta(entrada)).toBe(esperada);
    });
  });
});
