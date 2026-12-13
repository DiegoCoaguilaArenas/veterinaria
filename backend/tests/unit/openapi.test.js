'use strict';

// Especificación OpenAPI (src/docs/openapi): validez, cabecera, cobertura de las 83 operaciones,
// catálogo de errores frente al código fuente, paridad con los esquemas Zod y enums/transiciones.
//
// NO carga la app de Express ni Prisma: solo el módulo puro `crearEspecificacion` y los esquemas /
// constantes que el spec importa. La paridad con las rutas REALES de Express y los contratos de
// respuesta se prueban aparte (tests de integración de la documentación).

const fs = require('fs');
const path = require('path');
const SwaggerParser = require('@apidevtools/swagger-parser');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');

const pkg = require('../../package.json');
const { crearEspecificacion, OPERACIONES_PUBLICAS } = require('../../src/docs/openapi');
const { CATALOGO_ERRORES, respuestaError } = require('../../src/docs/openapi/errores');
const { resolverRef, descripcionRoles, exito, cuerpoJson, respuestaExito } = require('../../src/docs/openapi/utils');
const { CREDENCIALES_SEED, IDS, tokenEjemplo } = require('../../src/docs/openapi/ejemplos');

const { ROLES } = require('../../src/constants/roles');
const { ICONOS } = require('../../src/constants/iconos');
const { SLUG_RE, SLUGS_RESERVADOS, LIMITE_CERCANAS } = require('../../src/modules/clinicas/clinica.rules');
const { ESTADO_CITA, ESTADO_CLINICA, MODALIDAD, ORIGEN_CITA } = require('../../src/constants/estados');
const {
  TRANSICIONES,
  ANTELACION_MINIMA_MIN,
  MAX_DIAS_ADELANTE,
  VENTANA_INICIO_VIRTUAL_MIN,
  MOTIVO_RECHAZO_MIN,
  MOTIVO_RECHAZO_MAX,
  LIMITE_SOLICITUDES,
} = require('../../src/modules/citas/cita.rules');
const { registerSchema, loginSchema, cambiarPasswordSchema } = require('../../src/modules/auth/auth.schema');
const {
  crearVeterinarioSchema,
  actualizarVeterinarioSchema,
  estadoVeterinarioSchema,
  idParamsSchema: idVeterinarioSchema,
} = require('../../src/modules/veterinarios/veterinario.schema');
const { mensajeChatbotSchema, bienvenidaQuerySchema } = require('../../src/modules/chatbot/chatbot.schema');
const { IDS_INTENCION } = require('../../src/modules/chatbot/intenciones');
const { historiaSchema, idParamsSchema: idHistoriaSchema } = require('../../src/modules/historias/historia.schema');
const {
  VENTANA_EDICION_HORAS,
  ESTADOS_CON_HISTORIA,
  MAX_TEXTO_HISTORIA,
} = require('../../src/modules/historias/historia.rules');
const {
  crearServicioSchema,
  actualizarServicioSchema,
  estadoServicioSchema,
  listarServiciosQuerySchema,
  idParamsSchema: idServicioSchema,
  clinicaIdParamsSchema,
} = require('../../src/modules/servicios/servicio.schema');
const {
  crearCitaSchema,
  cambiarEstadoSchema,
  listarCitasQuerySchema,
  listarSolicitudesQuerySchema,
  idParamsSchema: idCitaSchema,
} = require('../../src/modules/citas/cita.schema');
const { listarPacientesQuerySchema, buscarPacienteQuerySchema } = require('../../src/modules/pacientes/paciente.schema');
const {
  crearProductoSchema,
  actualizarProductoSchema,
  reemplazarProductoSchema,
  listarProductosQuerySchema,
  listarProductosPublicosQuerySchema,
  idParamsSchema: idProductoSchema,
  clinicaIdParamsSchema: clinicaIdProductosSchema,
  imagenPublicaParamsSchema,
} = require('../../src/modules/productos/producto.schema');
const {
  crearAdopcionSchema,
  actualizarAdopcionSchema,
  ordenFotosSchema,
  listarAdopcionesQuerySchema,
  listarAdopcionesPublicasQuerySchema,
  idParamsSchema: idAdopcionSchema,
  fotoParamsSchema,
} = require('../../src/modules/adopciones/adopcion.schema');
const {
  crearSolicitudSchema,
  cambiarEstadoSolicitudSchema,
  listarSolicitudesQuerySchema: listarSolicitudesAdopcionQuerySchema,
  idParamsSchema: idSolicitudAdopcionSchema,
} = require('../../src/modules/solicitudesAdopcion/solicitudAdopcion.schema');
const {
  crearPedidoSchema,
  cambiarEstadoPedidoSchema,
  listarPedidosQuerySchema,
  idParamsSchema: idPedidoSchema,
} = require('../../src/modules/pedidos/pedido.schema');
const {
  crearMascotaSchema,
  actualizarMascotaSchema,
  idParamsSchema: idMascotaSchema,
} = require('../../src/modules/mascotas/mascota.schema');
const { clinicaIdParamsSchema: clinicaIdFavoritoSchema } = require('../../src/modules/favoritos/favorito.schema');
const {
  crearRecomendacionSchema,
  actualizarRecomendacionSchema,
  listarRecomendacionesQuerySchema,
  listarRecomendacionesPublicasQuerySchema,
  idParamsSchema: idRecomendacionSchema,
  clinicaIdParamsSchema: clinicaIdRecomendacionesSchema,
} = require('../../src/modules/recomendaciones/recomendacion.schema');
const {
  guardarFichaSchema,
  idParamsSchema: idFichaSchema,
  clinicaIdParamsSchema: clinicaIdFichaSchema,
} = require('../../src/modules/fichaInformativa/ficha.schema');
const {
  crearBannerSchema,
  actualizarBannerSchema,
  destacadasSchema,
  destacadasPublicasQuerySchema,
  idParamsSchema: idBannerSchema,
} = require('../../src/modules/inicio/inicio.schema');
const {
  crearResenaSchema,
  actualizarResenaSchema,
  listarResenasQuerySchema,
  popularesQuerySchema,
  idParamsSchema: idResenaSchema,
  clinicaIdParamsSchema: clinicaIdResenasSchema,
} = require('../../src/modules/resenas/resena.schema');
const {
  crearInvitacionSchema,
  estadoUsuarioSchema,
  aceptarInvitacionSchema,
  idParamsSchema: idPlataformaSchema,
  tokenParamsSchema,
} = require('../../src/modules/plataforma/plataforma.schema');
const {
  guardarHorarioSchema,
  veterinarioIdParamsSchema: idHorarioSchema,
  publicaParamsSchema: disponibilidadPublicaParamsSchema,
  publicaQuerySchema: disponibilidadPublicaQuerySchema,
} = require('../../src/modules/disponibilidad/disponibilidad.schema');
const {
  slugParamsSchema,
  cercanasQuerySchema,
  buscarQuerySchema,
  marcaSchema,
  especialidadesSchema,
  crearClinicaSchema,
  estadoClinicaSchema,
  listarClinicasQuerySchema,
  listarClinicasPublicasQuerySchema,
  idParamsSchema: idClinicaSchema,
} = require('../../src/modules/clinicas/clinica.schema');

// ---------------------------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------------------------

const spec = crearEspecificacion();

const METODOS_HTTP = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

/** Todas las operaciones del spec: { clave: 'GET /ruta', metodo: 'GET', ruta, op }. */
const operaciones = Object.entries(spec.paths).flatMap(([ruta, item]) =>
  METODOS_HTTP.filter((m) => item[m]).map((m) => ({
    clave: `${m.toUpperCase()} ${ruta}`,
    metodo: m.toUpperCase(),
    ruta,
    op: item[m],
  }))
);
const porClave = Object.fromEntries(operaciones.map((o) => [o.clave, o]));

/** Las 14 operaciones de la tienda (productos y pedidos) y las 53 anteriores: inventario de la API implementada. */
const OPERACIONES_TIENDA = [
  'GET /productos',
  'POST /productos',
  'GET /productos/{id}',
  'PUT /productos/{id}',
  'PATCH /productos/{id}',
  'DELETE /productos/{id}',
  'POST /productos/{id}/imagen',
  'DELETE /productos/{id}/imagen',
  'GET /public/clinicas/{clinicaId}/productos',
  'GET /public/clinicas/{clinicaId}/productos/{id}/imagen',
  'POST /pedidos',
  'GET /pedidos',
  'GET /pedidos/resumen',
  'GET /pedidos/{id}',
  'PATCH /pedidos/{id}/leido',
  'PATCH /pedidos/{id}/estado',
];

const OPERACIONES_ADOPCION = [
  'GET /adopciones',
  'POST /adopciones',
  'GET /adopciones/{id}',
  'PATCH /adopciones/{id}',
  'DELETE /adopciones/{id}',
  'POST /adopciones/{id}/fotos',
  'PUT /adopciones/{id}/fotos/orden',
  'DELETE /adopciones/{id}/fotos/{fotoId}',
  'GET /public/adopciones',
  'GET /public/adopciones/{id}',
  'GET /public/adopciones/{id}/fotos/{fotoId}',
  'POST /adopciones/{id}/solicitudes',
  'GET /solicitudes-adopcion',
  'GET /solicitudes-adopcion/resumen',
  'PATCH /solicitudes-adopcion/{id}/leida',
  'PATCH /solicitudes-adopcion/{id}/estado',
];

const OPERACIONES_FAVORITOS = ['GET /favoritos', 'POST /favoritos/{clinicaId}', 'DELETE /favoritos/{clinicaId}'];

/** Recomendaciones por especie (Fase C de PLAN_HORARIOS_RECOMENDACIONES): 4 protegidas y 1 pública. */
/** Listados públicos generales (toda la plataforma) y detalle público de un producto. */
const OPERACIONES_GENERALES = [
  'GET /public/clinicas',
  'GET /public/recomendaciones',
  'GET /public/productos',
  'GET /public/productos/{id}',
];

const OPERACIONES_RECOMENDACIONES = [
  'GET /recomendaciones',
  'POST /recomendaciones',
  'PATCH /recomendaciones/{id}',
  'DELETE /recomendaciones/{id}',
  'GET /public/clinicas/{clinicaId}/recomendaciones',
];

/** Disponibilidad del veterinario (Fase B de PLAN_HORARIOS_RECOMENDACIONES): 2 protegidas y 1 pública. */
const OPERACIONES_DISPONIBILIDAD = [
  'GET /disponibilidad/veterinarios/{id}',
  'PUT /disponibilidad/veterinarios/{id}',
  'GET /public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad',
];

/** Ficha informativa, contenido del inicio, reseñas con popularidad y cuentas de la plataforma (23 operaciones, 7 públicas). */
const OPERACIONES_CONTENIDO = [
  'GET /public/clinicas/{clinicaId}/ficha-informativa',
  'GET /clinicas/{id}/ficha-informativa',
  'PUT /clinicas/{id}/ficha-informativa',
  'GET /public/banners',
  'GET /public/clinicas/destacadas',
  'GET /banners',
  'POST /banners',
  'PATCH /banners/{id}',
  'DELETE /banners/{id}',
  'GET /destacados/clinicas',
  'PUT /destacados/clinicas',
  'GET /public/clinicas/{clinicaId}/resenas',
  'GET /public/clinicas/populares',
  'POST /resenas',
  'GET /resenas/mias',
  'PATCH /resenas/{id}',
  'DELETE /resenas/{id}',
  'GET /plataforma/usuarios',
  'PATCH /plataforma/usuarios/{id}/estado',
  'POST /plataforma/invitaciones',
  'DELETE /plataforma/invitaciones/{id}',
  'GET /public/invitaciones/{token}',
  'POST /public/invitaciones/{token}/aceptar',
];
const PUBLICAS_CONTENIDO = OPERACIONES_CONTENIDO.filter((clave) => clave.includes(' /public/'));

const OPERACIONES_ESPERADAS = [
  'GET /health',
  'POST /auth/register',
  'POST /auth/login',
  'GET /auth/me',
  'PATCH /auth/password',
  'GET /clinicas/mia',
  'PUT /clinicas/mia/marca',
  'PUT /clinicas/mia/especialidades',
  'POST /clinicas/mia/logo',
  'DELETE /clinicas/mia/logo',
  'GET /clinicas',
  'POST /clinicas',
  'PATCH /clinicas/{id}/estado',
  'GET /veterinarios',
  'POST /veterinarios',
  'GET /veterinarios/{id}',
  'PUT /veterinarios/{id}',
  'PATCH /veterinarios/{id}/estado',
  'GET /servicios/iconos',
  'GET /servicios',
  'GET /servicios/{id}',
  'POST /servicios',
  'PUT /servicios/{id}',
  'PATCH /servicios/{id}/estado',
  'DELETE /servicios/{id}',
  'GET /public/clinicas/cercanas',
  'GET /public/clinicas/buscar',
  'GET /public/etiquetas',
  'GET /public/clinicas/{slug}',
  'GET /public/clinicas/{clinicaId}/servicios',
  'GET /public/clinicas/{clinicaId}/veterinarios',
  'GET /public/clinicas/{clinicaId}/logo',
  'GET /mascotas',
  'POST /mascotas',
  'GET /mascotas/{id}',
  'PUT /mascotas/{id}',
  'DELETE /mascotas/{id}',
  'POST /citas',
  'GET /citas',
  'GET /citas/{id}',
  'PATCH /citas/{id}/estado',
  'POST /citas/{id}/iniciar-virtual',
  'GET /citas/solicitudes',
  'GET /citas/solicitudes/resumen',
  'PATCH /citas/{id}/leida',
  'GET /pacientes',
  'GET /pacientes/buscar',
  'GET /citas/{id}/historia',
  'POST /citas/{id}/historia',
  'PUT /citas/{id}/historia',
  'GET /mascotas/{id}/historial',
  'GET /chatbot/bienvenida',
  'POST /chatbot/mensajes',
  ...OPERACIONES_TIENDA,
  ...OPERACIONES_ADOPCION,
  ...OPERACIONES_FAVORITOS,
  ...OPERACIONES_DISPONIBILIDAD,
  ...OPERACIONES_RECOMENDACIONES,
  ...OPERACIONES_GENERALES,
  ...OPERACIONES_CONTENIDO,
];

const PUBLICAS_ESPERADAS = [
  ...OPERACIONES_GENERALES,
  ...PUBLICAS_CONTENIDO,
  'GET /health',
  'POST /auth/register',
  'POST /auth/login',
  'GET /public/clinicas/cercanas',
  'GET /public/clinicas/buscar',
  'GET /public/etiquetas',
  'GET /public/clinicas/{slug}',
  'GET /public/clinicas/{clinicaId}/servicios',
  'GET /public/clinicas/{clinicaId}/veterinarios',
  'GET /public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad',
  'GET /public/clinicas/{clinicaId}/recomendaciones',
  'GET /public/clinicas/{clinicaId}/logo',
  'GET /public/clinicas/{clinicaId}/productos',
  'GET /public/clinicas/{clinicaId}/productos/{id}/imagen',
  'GET /public/adopciones',
  'GET /public/adopciones/{id}',
  'GET /public/adopciones/{id}/fotos/{fotoId}',
];

/** Las 3 operaciones públicas añadidas con el módulo de clínicas. */
const PUBLICAS_NUEVAS = [
  'GET /public/clinicas/cercanas',
  'GET /public/clinicas/{slug}',
  'GET /public/clinicas/{clinicaId}/veterinarios',
];

const resolver = (objeto) => resolverRef(spec, objeto);

const ordenar = (lista) => [...lista].sort();

/** Respuestas de la operación con las referencias ($ref) ya resueltas: [[status, respuesta]]. */
const respuestasDe = (op) => Object.entries(op.responses).map(([status, r]) => [Number(status), resolver(r)]);

/** Esquema JSON del cuerpo de la petición (resuelto) o undefined si no hay cuerpo. */
const esquemaCuerpo = (op) => {
  const contenido = op.requestBody && op.requestBody.content['application/json'];
  return contenido ? resolver(contenido.schema) : undefined;
};

/** Parámetros de la operación (resueltos) del tipo indicado ('query' o 'path'). */
const parametrosDe = (op, donde) => (op.parameters || []).map(resolver).filter((p) => p.in === donde);

/** Recorre cualquier estructura y llama a `fn(valor, ruta)` en cada nodo. */
function recorrer(nodo, fn, ruta = '$') {
  fn(nodo, ruta);
  if (Array.isArray(nodo)) nodo.forEach((v, i) => recorrer(v, fn, `${ruta}[${i}]`));
  else if (nodo && typeof nodo === 'object') Object.entries(nodo).forEach(([k, v]) => recorrer(v, fn, `${ruta}.${k}`));
}

// ---------------------------------------------------------------------------------------------
// Validez del documento
// ---------------------------------------------------------------------------------------------

describe('validez del documento OpenAPI', () => {
  it('SwaggerParser.validate lo acepta (sobre un clon: validate muta el documento)', async () => {
    await expect(SwaggerParser.validate(structuredClone(spec))).resolves.toBeDefined();
  });

  it('es serializable a JSON sin pérdidas (sin undefined ni valores no JSON)', () => {
    expect(JSON.parse(JSON.stringify(spec))).toEqual(spec);
    // toEqual ignora las propiedades undefined: se buscan a mano (JSON las descartaría).
    const invalidos = [];
    recorrer(spec, (nodo, ruta) => {
      const tipo = typeof nodo;
      if (nodo === undefined || tipo === 'function' || tipo === 'symbol' || tipo === 'bigint') invalidos.push(ruta);
      if (tipo === 'number' && !Number.isFinite(nodo)) invalidos.push(ruta);
    });
    expect(invalidos).toEqual([]);
  });

  it('ningún $ref lleva propiedades hermanas (en OpenAPI 3.0 se ignorarían)', () => {
    const conHermanas = [];
    recorrer(spec, (nodo, ruta) => {
      if (nodo && typeof nodo === 'object' && !Array.isArray(nodo) && '$ref' in nodo && Object.keys(nodo).length > 1) {
        conHermanas.push(ruta);
      }
    });
    expect(conHermanas).toEqual([]);
  });

  it('cada llamada devuelve un objeto independiente (mutar uno no afecta a otro)', () => {
    const a = crearEspecificacion();
    const b = crearEspecificacion();
    a.paths['/health'].get.summary = 'MUTADO';
    a.components.schemas.Error.description = 'MUTADO';
    expect(b.paths['/health'].get.summary).not.toBe('MUTADO');
    expect(b.components.schemas.Error.description).not.toBe('MUTADO');
    expect(spec.paths['/health'].get.summary).not.toBe('MUTADO');
  });

  it('es pura: no lee variables de entorno (DOCS_SERVER_URL no influye)', () => {
    const anterior = process.env.DOCS_SERVER_URL;
    process.env.DOCS_SERVER_URL = 'http://otro.test/api';
    try {
      expect(crearEspecificacion().servers[0].url).toBe('/api');
    } finally {
      process.env.DOCS_SERVER_URL = anterior;
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Cabecera, seguridad y tags
// ---------------------------------------------------------------------------------------------

describe('cabecera del documento', () => {
  it('es OpenAPI 3.0.3', () => {
    expect(spec.openapi).toBe('3.0.3');
  });

  it('info: título, versión del package.json y descripción', () => {
    expect(spec.info.title).toBe('Clinipet API — Plataforma multi-clínica veterinaria');
    expect(spec.info.version).toBe(pkg.version);
    expect(spec.info.description.length).toBeGreaterThan(500);
  });

  it('servers[0].url es "/api" por defecto y refleja serverUrl', () => {
    expect(spec.servers).toEqual([{ url: '/api', description: 'Servidor actual' }]);
    expect(crearEspecificacion({ serverUrl: '/x' }).servers[0].url).toBe('/x');
    expect(crearEspecificacion({ serverUrl: 'http://x.test/api' }).servers[0].url).toBe('http://x.test/api');
  });

  it('bearerAuth: http bearer JWT, y es la seguridad global', () => {
    expect(spec.components.securitySchemes.bearerAuth).toMatchObject({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' });
    expect(spec.security).toEqual([{ bearerAuth: [] }]);
  });

  it('tags en el orden pedido y todas las operaciones usan tags declarados', () => {
    expect(spec.tags.map((t) => t.name)).toEqual([
      'Sistema',
      'Autenticación',
      'Clínicas',
      'Veterinarios',
      'Servicios',
      'Catálogo público',
      'Mascotas',
      'Citas',
      'Pacientes',
      'Productos',
      'Pedidos',
      'Adopciones',
      'Solicitudes de adopción',
      'Favoritos',
      'Disponibilidad',
      'Recomendaciones',
      'Inicio',
      'Reseñas',
      'Plataforma',
      'Historia clínica',
      'Chatbot',
    ]);
    for (const t of spec.tags) expect(t.description).toBeTruthy();
    const declarados = new Set(spec.tags.map((t) => t.name));
    for (const { op } of operaciones) for (const t of op.tags) expect(declarados.has(t)).toBe(true);
  });

  it('info.description explica cómo autenticarse paso a paso', () => {
    const d = spec.info.description;
    expect(d).toContain('POST /auth/login');
    expect(d).toContain('data.token');
    expect(d).toContain('Authorize');
    expect(d).toMatch(/sin\*\* el prefijo `Bearer`/);
    expect(d).toContain('JWT_EXPIRES_IN');
  });

  it('info.description lista las credenciales del seed (contraseña incluida)', () => {
    const d = spec.info.description;
    expect(d).toContain('Demo1234');
    for (const c of Object.values(CREDENCIALES_SEED)) expect(d).toContain(c.email);
    // Al menos las 5 cuentas pedidas: super admin, admin de cada clínica, un veterinario y el cliente.
    for (const email of [
      'superadmin@vetsaas.test',
      'admin.patitas@vetsaas.test',
      'vet1.patitas@vetsaas.test',
      'admin.wasi@vetsaas.test',
      'cliente@vetsaas.test',
    ]) {
      expect(d).toContain(email);
    }
  });

  it('info.description explica de dónde sale cada id (sin Prisma Studio)', () => {
    const d = spec.info.description;
    expect(d).not.toMatch(/prisma studio/i);
    expect(d).toMatch(/mascotaId.*GET \/mascotas.*CLIENTE/);
    expect(d).toMatch(/veterinarioId.*GET \/public\/clinicas\/\{clinicaId\}\/veterinarios/);
    // El ADMIN_CLINICA también obtiene el veterinarioId de GET /veterinarios (equipo completo).
    expect(d).toMatch(/veterinarioId.*ADMIN_CLINICA.*GET \/veterinarios/);
    expect(d).toMatch(/citaId.*GET \/citas/);
    expect(d).toMatch(/clinicaId.*GET \/public\/clinicas\/\{slug\}.*cercanas/);
  });

  it('info.description avisa de que no hay paginación y de los slugs reservados "cercanas" y "buscar"', () => {
    const d = spec.info.description;
    expect(d).toContain('Sin paginación');
    expect(d).toContain(String(LIMITE_CERCANAS));
    expect(d).toContain('slugs reservados');
    expect(d).toContain('GET /public/clinicas/buscar');
  });

  it('info.description resume el formato de respuestas y el criterio de códigos HTTP', () => {
    const d = spec.info.description;
    for (const termino of ['"success": true', '"success": false', 'error.code', '400', '401', '403', '404', '409', '422', 'ISO 8601']) {
      expect(d).toContain(termino);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Inventario de operaciones
// ---------------------------------------------------------------------------------------------

describe('inventario de operaciones', () => {
  it('documenta exactamente 92 paths y 123 operaciones', () => {
    expect(Object.keys(spec.paths)).toHaveLength(92);
    expect(operaciones).toHaveLength(123);
  });

  it('las 123 operaciones son exactamente las implementadas en el backend', () => {
    expect(ordenar(operaciones.map((o) => o.clave))).toEqual(ordenar(OPERACIONES_ESPERADAS));
  });

  it('operationId y summary son únicos', () => {
    const ids = operaciones.map((o) => o.op.operationId);
    const resumenes = operaciones.map((o) => o.op.summary);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(resumenes).size).toBe(resumenes.length);
  });

  it('operationId tiene formato camelCase', () => {
    for (const { op } of operaciones) expect(op.operationId).toMatch(/^[a-z][A-Za-z0-9]*$/);
  });

  it('OPERACIONES_PUBLICAS son las 28 públicas y solo ellas llevan `security: []`', () => {
    expect(ordenar(OPERACIONES_PUBLICAS)).toEqual(ordenar(PUBLICAS_ESPERADAS));
    const conSeguridadVacia = operaciones.filter((o) => Array.isArray(o.op.security) && o.op.security.length === 0);
    expect(ordenar(conSeguridadVacia.map((o) => o.clave))).toEqual(ordenar(PUBLICAS_ESPERADAS));
  });

  it('OPERACIONES_PUBLICAS está congelada', () => {
    expect(Object.isFrozen(OPERACIONES_PUBLICAS)).toBe(true);
  });
});

describe.each(operaciones.map((o) => [o.clave, o]))('operación %s', (_clave, { clave, ruta, op }) => {
  const esPublica = PUBLICAS_ESPERADAS.includes(clave);

  it('tiene tags, summary, description y operationId', () => {
    expect(op.tags.length).toBeGreaterThan(0);
    expect(typeof op.summary).toBe('string');
    expect(op.summary.length).toBeGreaterThan(5);
    expect(typeof op.description).toBe('string');
    expect(op.description.length).toBeGreaterThan(40);
    expect(typeof op.operationId).toBe('string');
  });

  if (esPublica) {
    it('es pública: security [], sin x-roles, y su descripción dice que no requiere token', () => {
      expect(op.security).toEqual([]);
      expect(op['x-roles']).toBeUndefined();
      expect(op.description).toContain('público (no requiere token)');
    });
  } else {
    it('es protegida: hereda bearer, tiene x-roles válidos y la descripción empieza por "**Roles:**"', () => {
      expect(op.security).toBeUndefined(); // hereda la seguridad global (bearerAuth)
      expect(Array.isArray(op['x-roles'])).toBe(true);
      expect(op['x-roles'].length).toBeGreaterThan(0);
      for (const rol of op['x-roles']) expect(Object.values(ROLES)).toContain(rol);
      expect(new Set(op['x-roles']).size).toBe(op['x-roles'].length);
      expect(op.description.startsWith('**Roles:**')).toBe(true);
      // La línea de roles menciona cada rol de x-roles.
      const primeraLinea = op.description.split('\n')[0];
      for (const rol of op['x-roles']) expect(primeraLinea).toContain(rol);
    });

    it('documenta 401 (TOKEN_INVALIDO y USUARIO_INACTIVO), 403, 500 y 503', () => {
      const respuestas = Object.fromEntries(respuestasDe(op));
      expect(Object.keys(respuestas[401].content['application/json'].examples)).toEqual(
        expect.arrayContaining(['TOKEN_INVALIDO', 'USUARIO_INACTIVO'])
      );
      expect(respuestas[403]).toBeDefined();
      expect(respuestas[500]).toBeDefined();
      expect(respuestas[503]).toBeDefined();
    });
  }

  it('toda respuesta de error trae `examples` cuya clave es un código del catálogo emitido con ese status', () => {
    const errores = respuestasDe(op).filter(([status]) => status >= 400);
    // /health no consulta la base de datos ni valida nada: es la única operación sin respuestas de error.
    if (clave === 'GET /health') expect(errores).toHaveLength(0);
    else expect(errores.length).toBeGreaterThan(0);

    for (const [status, respuesta] of errores) {
      expect(typeof respuesta.description).toBe('string');
      const contenido = respuesta.content['application/json'];
      expect(contenido.schema).toBeDefined();
      const ejemplos = Object.entries(contenido.examples);
      expect(ejemplos.length).toBeGreaterThan(0);

      for (const [codigo, ejemplo] of ejemplos) {
        expect(CATALOGO_ERRORES[codigo]).toBeDefined();
        expect(CATALOGO_ERRORES[codigo].status).toContain(status);
        expect(typeof ejemplo.summary).toBe('string');
        expect(ejemplo.value.success).toBe(false);
        expect(typeof ejemplo.value.message).toBe('string');
        expect(ejemplo.value.message.length).toBeGreaterThan(0);
        expect(ejemplo.value.error.code).toBe(codigo);
      }
    }
  });

  it('las respuestas de éxito traen un ejemplo del sobre { success:true, data, message }', () => {
    const exitos = respuestasDe(op).filter(([status]) => status < 300);
    expect(exitos.length).toBeGreaterThan(0);

    for (const [status, respuesta] of exitos) {
      expect(typeof respuesta.description).toBe('string');
      if (status === 204) {
        expect(respuesta.content).toBeUndefined();
        continue;
      }
      if (!respuesta.content['application/json']) {
        // Respuesta binaria (el logo): no hay sobre JSON; se documentan los tipos image/* y las cabeceras.
        expect(Object.keys(respuesta.content).every((tipo) => tipo.startsWith('image/'))).toBe(true);
        expect(Object.keys(respuesta.headers)).toEqual(
          expect.arrayContaining(['X-Content-Type-Options', 'Content-Security-Policy', 'Cache-Control', 'Cross-Origin-Resource-Policy'])
        );
        continue;
      }
      const contenido = respuesta.content['application/json'];
      expect(contenido.schema).toBeDefined();
      for (const ejemplo of Object.values(contenido.examples)) {
        expect(ejemplo.value.success).toBe(true);
        expect(ejemplo.value).toHaveProperty('data');
        expect(typeof ejemplo.value.message).toBe('string');
      }
    }
  });

  it('solo documenta un éxito (2xx) y los status declarados son los esperados', () => {
    const exitos = Object.keys(op.responses).filter((s) => Number(s) < 300);
    expect(exitos).toHaveLength(1);
    for (const s of Object.keys(op.responses)) {
      expect([200, 201, 204, 400, 401, 403, 404, 409, 410, 413, 415, 422, 429, 500, 503]).toContain(Number(s));
    }
  });

  // iniciar-virtual y leida son POST/PATCH sin cuerpo: la acción lo dice la propia ruta.
  const sinCuerpo = clave.endsWith('/iniciar-virtual') || clave.endsWith('/leida') || clave.endsWith('/leido') || clave === 'POST /favoritos/{clinicaId}';
  const CAMPO_MULTIPART = { 'POST /clinicas/mia/logo': 'logo', 'POST /productos/{id}/imagen': 'imagen', 'POST /adopciones/{id}/fotos': 'foto' }[clave];
  if (CAMPO_MULTIPART) {
    it(`cuerpo multipart (no JSON): requestBody obligatorio con el campo binario \`${CAMPO_MULTIPART}\`, y documenta 400, 413 y 415`, () => {
      expect(op.requestBody.required).toBe(true);
      expect(Object.keys(op.requestBody.content)).toEqual(['multipart/form-data']);
      const esquema = resolver(op.requestBody.content['multipart/form-data'].schema);
      expect(esquema.required).toEqual([CAMPO_MULTIPART]);
      expect(esquema.properties[CAMPO_MULTIPART]).toMatchObject({ type: 'string', format: 'binary' });
      expect(Object.keys(esquema.properties)).toEqual([CAMPO_MULTIPART]);

      const respuestas = Object.fromEntries(respuestasDe(op));
      expect(Object.keys(respuestas[400].content['application/json'].examples)).toEqual(
        expect.arrayContaining(['ARCHIVO_REQUERIDO', 'VALIDATION_ERROR'])
      );
      expect(Object.keys(respuestas[413].content['application/json'].examples)).toEqual(['ARCHIVO_DEMASIADO_GRANDE', 'PAYLOAD_DEMASIADO_GRANDE']);
      expect(Object.keys(respuestas[415].content['application/json'].examples)).toEqual(['TIPO_ARCHIVO_NO_PERMITIDO']);
    });
  } else if (['POST', 'PUT', 'PATCH'].some((m) => clave.startsWith(m)) && !sinCuerpo) {
    it('con cuerpo JSON: requestBody obligatorio con ejemplos, y documenta 400 (VALIDATION_ERROR y JSON_INVALIDO) y 413', () => {
      expect(op.requestBody.required).toBe(true);
      const contenido = op.requestBody.content['application/json'];
      expect(contenido.schema).toBeDefined();
      expect(Object.keys(contenido.examples).length).toBeGreaterThan(0);

      const respuestas = Object.fromEntries(respuestasDe(op));
      expect(Object.keys(respuestas[400].content['application/json'].examples)).toEqual(
        expect.arrayContaining(['VALIDATION_ERROR', 'JSON_INVALIDO'])
      );
      expect(respuestas[413]).toBeDefined();
    });
  } else {
    it('sin cuerpo: no declara requestBody ni 413', () => {
      expect(op.requestBody).toBeUndefined();
      expect(op.responses[413]).toBeUndefined();
    });
  }

  it('cada {parámetro} de la ruta está declarado como parámetro de ruta obligatorio con formato uuid (salvo el slug)', () => {
    const enRuta = [...ruta.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    const declarados = parametrosDe(op, 'path');
    expect(ordenar(declarados.map((p) => p.name))).toEqual(ordenar(enRuta));
    for (const p of declarados) {
      expect(p.required).toBe(true);
      // {slug} es la única excepción: es un texto con `pattern`, no un UUID.
      if (p.name === 'slug') {
        expect(p.schema).toMatchObject({ type: 'string', pattern: SLUG_RE.source });
        expect(p.schema.format).toBeUndefined();
      } else if (p.name === 'token') {
        // El token de una invitación es base64url (no un UUID).
        expect(p.schema).toMatchObject({ type: 'string', pattern: '^[A-Za-z0-9_-]{20,64}$' });
        expect(p.schema.format).toBeUndefined();
      } else {
        expect(p.schema).toMatchObject({ type: 'string', format: 'uuid' });
      }
      expect(typeof p.description).toBe('string');
    }
    if (enRuta.length > 0) expect(op.responses[400]).toBeDefined();
  });

  it('los parámetros tienen name, in, description y schema', () => {
    for (const p of (op.parameters || []).map(resolver)) {
      expect(['path', 'query']).toContain(p.in);
      expect(typeof p.name).toBe('string');
      expect(typeof p.description).toBe('string');
      expect(p.schema).toBeDefined();
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Ejemplos coherentes con sus propios esquemas (Ajv)
// ---------------------------------------------------------------------------------------------

describe('los ejemplos cumplen los esquemas del propio documento', () => {
  const ajv = new Ajv({ strict: false, allErrors: true, multipleOfPrecision: 9 });
  addFormats(ajv);
  ajv.addFormat('password', true);
  ajv.addSchema({ $id: 'openapi', components: spec.components });

  const compilar = (schema) =>
    ajv.compile(JSON.parse(JSON.stringify(schema).replace(/"#\/components\//g, '"openapi#/components/')));

  const casos = [];
  for (const { clave, op } of operaciones) {
    if (op.requestBody && op.requestBody.content['application/json']) {
      const contenido = op.requestBody.content['application/json'];
      for (const [nombre, ejemplo] of Object.entries(contenido.examples)) {
        casos.push([`${clave} petición "${nombre}"`, contenido.schema, ejemplo.value]);
      }
    }
    for (const [status, respuesta] of respuestasDe(op)) {
      if (!respuesta.content || !respuesta.content['application/json']) continue; // 204 o binaria (logo)
      const contenido = respuesta.content['application/json'];
      for (const [nombre, ejemplo] of Object.entries(contenido.examples)) {
        casos.push([`${clave} respuesta ${status} "${nombre}"`, contenido.schema, ejemplo.value]);
      }
    }
  }

  it('hay una cantidad razonable de ejemplos', () => {
    expect(casos.length).toBeGreaterThan(80);
  });

  it.each(casos)('%s', (_nombre, schema, valor) => {
    const validar = compilar(schema);
    const valido = validar(valor);
    if (!valido) throw new Error(JSON.stringify(validar.errors, null, 2));
    expect(valido).toBe(true);
  });

  it('los esquemas compuestos de componentes aceptan las entidades de ejemplo (sin password en Usuario)', () => {
    const validarUsuario = compilar({ $ref: '#/components/schemas/Usuario' });
    const usuario = resolver({ $ref: '#/components/schemas/AuthRespuesta' });
    expect(usuario).toBeDefined();
    expect(validarUsuario({ ...casos.find((c) => c[0].startsWith('GET /auth/me'))[2].data })).toBe(true);
    expect(validarUsuario({ ...casos.find((c) => c[0].startsWith('GET /auth/me'))[2].data, password: 'x' })).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------
// Catálogo de errores frente al código fuente
// ---------------------------------------------------------------------------------------------

describe('catálogo de errores frente al código fuente', () => {
  /** Códigos de error que aparecen como clave de `examples` en alguna respuesta de error (status >= 400). */
  function codigosDeErrorUsados() {
    const usados = new Set();
    for (const { op } of operaciones) {
      for (const [status, respuesta] of respuestasDe(op)) {
        if (status < 400) continue;
        for (const codigo of Object.keys(respuesta.content['application/json'].examples)) usados.add(codigo);
      }
    }
    return usados;
  }

  const RAIZ_SRC = path.resolve(__dirname, '../../src');
  const DIR_DOCS = path.join(RAIZ_SRC, 'docs');

  function listarJs(dir, acumulado = []) {
    for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
      const ruta = path.join(dir, entrada.name);
      if (ruta === DIR_DOCS) continue; // la documentación no cuenta como fuente de errores
      if (entrada.isDirectory()) listarJs(ruta, acumulado);
      else if (entrada.name.endsWith('.js')) acumulado.push(ruta);
    }
    return acumulado;
  }

  const archivos = listarJs(RAIZ_SRC).map((ruta) => ({
    nombre: path.relative(RAIZ_SRC, ruta).replace(/\\/g, '/'),
    texto: fs.readFileSync(ruta, 'utf8'),
  }));
  const fuenteCompleta = archivos.map((a) => a.texto).join('\n');

  // AppError(status, 'CODIGO' ...), denegar(status, 'CODIGO' ...) y fail(res, status, 'CODIGO' ...).
  // Admite saltos de línea tras el paréntesis (llamadas multilínea como la de tenant.js).
  const PATRON_ERROR = /(?:AppError|denegar|fail)\(\s*(?:res,\s*)?(\d{3}),\s*'([A-Z_]+)'/g;

  const pares = new Map(); // "401 TOKEN_INVALIDO" -> [archivos]
  for (const { nombre, texto } of archivos) {
    for (const m of texto.matchAll(PATRON_ERROR)) {
      const clave = `${m[1]} ${m[2]}`;
      pares.set(clave, [...(pares.get(clave) || []), nombre]);
    }
  }
  const listaPares = [...pares.keys()].sort().map((p) => {
    const [status, codigo] = p.split(' ');
    return [p, Number(status), codigo];
  });

  it('el análisis del código fuente encuentra los errores esperados (guardián contra una regex que no captura nada)', () => {
    expect(archivos.length).toBeGreaterThan(20);
    expect(listaPares.length).toBeGreaterThanOrEqual(35);
    // Un par de muestras de módulos distintos (middlewares, servicios, reglas y manejador de errores).
    for (const par of ['401 TOKEN_INVALIDO', '409 SERVICIO_DUPLICADO', '422 FUERA_DE_VENTANA', '503 BASE_DE_DATOS_NO_DISPONIBLE']) {
      expect(pares.has(par)).toBe(true);
    }
    // Llamadas multilínea: la regex las debe capturar.
    expect(pares.has('500 TENANT_REQUERIDO')).toBe(true);
    expect(pares.has('409 SERVICIO_CON_CITAS')).toBe(true);
  });

  it.each(listaPares)('el código fuente emite %s y está en el catálogo con ese status', (_par, status, codigo) => {
    expect(CATALOGO_ERRORES[codigo]).toBeDefined();
    expect(CATALOGO_ERRORES[codigo].status).toContain(status);
  });

  it('no hay llamadas de error con código dinámico salvo las conocidas (el análisis no se deja nada sin ver)', () => {
    // Llamadas cuyo status o código no es un literal: el catálogo las cubre a mano.
    const DINAMICAS_CONOCIDAS = [
      /^AppError\(decision\.status, decision\.code/, // cita.service.js: traduce la decisión de cita.rules.js
      /^fail\(res, err\.status, err\.code/, // errorHandler.js: AppError ya construido
      /^fail\(res, err\.status, 'PETICION_INVALIDA'/, // errorHandler.js: 4xx de Express/body-parser
      /^fail\(res, status, code, message, details\)/, // response.js: definición del helper
    ];
    const sticky = new RegExp(PATRON_ERROR.source, 'y');
    const sinCapturar = [];
    for (const { nombre, texto } of archivos) {
      for (const m of texto.matchAll(/\b(?:AppError|denegar|fail)\(/g)) {
        sticky.lastIndex = m.index;
        if (sticky.test(texto)) continue;
        const fragmento = texto.slice(m.index, m.index + 80);
        if (!DINAMICAS_CONOCIDAS.some((re) => re.test(fragmento))) {
          sinCapturar.push(`${nombre}: ${fragmento.split('\n')[0]}`);
        }
      }
    }
    expect(sinCapturar).toEqual([]);
  });

  it('todo status del catálogo (salvo PETICION_INVALIDA) lo emite realmente el código fuente', () => {
    const noEmitidos = [];
    for (const [codigo, entrada] of Object.entries(CATALOGO_ERRORES)) {
      if (codigo === 'PETICION_INVALIDA') continue; // status dinámico (cualquier 4xx de Express)
      for (const status of entrada.status) if (!pares.has(`${status} ${codigo}`)) noEmitidos.push(`${status} ${codigo}`);
    }
    expect(noEmitidos).toEqual([]);
  });

  it.each(Object.keys(CATALOGO_ERRORES))('el código %s del catálogo aparece como literal en el código fuente', (codigo) => {
    expect(fuenteCompleta).toContain(`'${codigo}'`);
  });

  it('PETICION_INVALIDA (status dinámico) está en el catálogo y es un 4xx', () => {
    expect(CATALOGO_ERRORES.PETICION_INVALIDA.status.length).toBeGreaterThan(0);
    for (const s of CATALOGO_ERRORES.PETICION_INVALIDA.status) expect(s >= 400 && s < 500).toBe(true);
  });

  it('cada entrada del catálogo es completa y sus mensajes están en español', () => {
    for (const [codigo, entrada] of Object.entries(CATALOGO_ERRORES)) {
      expect(codigo).toMatch(/^[A-Z][A-Z_]+$/);
      expect(Array.isArray(entrada.status)).toBe(true);
      expect(entrada.status.length).toBeGreaterThan(0);
      for (const s of entrada.status) expect(Number.isInteger(s) && s >= 400 && s < 600).toBe(true);
      expect(typeof entrada.mensaje).toBe('string');
      expect(entrada.mensaje.length).toBeGreaterThan(0);
      expect(typeof entrada.cuando).toBe('string');
      expect(entrada.cuando.length).toBeGreaterThan(0);
    }
  });

  it('el enum de Error.error.code son exactamente las claves del catálogo', () => {
    expect(ordenar(spec.components.schemas.Error.properties.error.properties.code.enum)).toEqual(
      ordenar(Object.keys(CATALOGO_ERRORES))
    );
  });

  it('todo código de los ejemplos de las operaciones pertenece al catálogo (y viceversa se usa al menos uno de cada grupo)', () => {
    const usados = codigosDeErrorUsados();
    for (const codigo of usados) expect(CATALOGO_ERRORES[codigo]).toBeDefined();
    // Los códigos propios de cada módulo deben aparecer en alguna operación.
    for (const codigo of [
      'CREDENCIALES_INVALIDAS', 'EMAIL_DUPLICADO', 'SERVICIO_DUPLICADO', 'SERVICIO_CON_CITAS', 'HORARIO_NO_DISPONIBLE',
      'FECHA_INVALIDA', 'CONFLICTO_ESTADO', 'TRANSICION_INVALIDA', 'FUERA_DE_VENTANA', 'NO_ES_VIRTUAL', 'TENANT_MISMATCH',
      'NO_ES_VETERINARIO_ASIGNADO', 'CLINICA_NO_ENCONTRADA', 'CLINICA_NO_DISPONIBLE', 'SERVICIO_INACTIVO',
      'VETERINARIO_INVALIDO', 'MASCOTA_NO_ENCONTRADA', 'CITA_NO_ENCONTRADA', 'SERVICIO_NO_ENCONTRADO',
      'SLUG_DUPLICADO', 'SLUG_RESERVADO', 'MASCOTA_CON_CITAS', 'SOLICITUD_VENCIDA', 'SOLICITUD_DUPLICADA', 'PACIENTE_NO_ENCONTRADO',
      'VETERINARIO_NO_ENCONTRADO', 'VETERINARIO_CON_CITAS_PENDIENTES', 'HISTORIA_NO_ENCONTRADA', 'HISTORIA_YA_EXISTE',
      'HISTORIA_NO_PERMITIDA', 'HISTORIA_NO_EDITABLE', 'DEMASIADOS_MENSAJES',
    ]) {
      expect(usados.has(codigo)).toBe(true);
    }
  });

  it('los errores de cualquier ruta (Prisma, ruta inexistente, tenant interno) quedan solo en el catálogo global', () => {
    const usados = codigosDeErrorUsados();
    for (const codigo of ['DUPLICADO', 'NO_ENCONTRADO', 'EN_USO', 'PETICION_INVALIDA', 'RUTA_NO_ENCONTRADA', 'TENANT_REQUERIDO']) {
      expect(CATALOGO_ERRORES[codigo]).toBeDefined();
      expect(usados.has(codigo)).toBe(false);
    }
  });

  it('USUARIO_INACTIVO es 403 en el login y 401 en authenticate / me (según el código real)', () => {
    expect(CATALOGO_ERRORES.USUARIO_INACTIVO.status).toEqual([401, 403]);
    expect(porClave['POST /auth/login'].op.responses[403].content['application/json'].examples.USUARIO_INACTIVO).toBeDefined();
    expect(resolver(porClave['GET /auth/me'].op.responses[401]).content['application/json'].examples.USUARIO_INACTIVO).toBeDefined();
  });
});

// ---------------------------------------------------------------------------------------------
// Paridad con los esquemas Zod
// ---------------------------------------------------------------------------------------------

describe('paridad con los esquemas Zod', () => {
  const CUERPOS = [
    ['POST /auth/register', registerSchema],
    ['POST /auth/login', loginSchema],
    ['POST /servicios', crearServicioSchema],
    ['PUT /servicios/{id}', actualizarServicioSchema],
    ['PATCH /servicios/{id}/estado', estadoServicioSchema],
    ['POST /citas', crearCitaSchema],
    ['PATCH /citas/{id}/estado', cambiarEstadoSchema],
    ['POST /mascotas', crearMascotaSchema],
    ['PUT /mascotas/{id}', actualizarMascotaSchema],
    ['PUT /clinicas/mia/marca', marcaSchema],
    ['PUT /clinicas/mia/especialidades', especialidadesSchema],
    ['POST /clinicas', crearClinicaSchema],
    ['PATCH /clinicas/{id}/estado', estadoClinicaSchema],
    ['POST /veterinarios', crearVeterinarioSchema],
    ['PUT /veterinarios/{id}', actualizarVeterinarioSchema],
    ['PATCH /veterinarios/{id}/estado', estadoVeterinarioSchema],
    ['PATCH /auth/password', cambiarPasswordSchema],
    ['POST /citas/{id}/historia', historiaSchema],
    ['PUT /citas/{id}/historia', historiaSchema],
    ['POST /chatbot/mensajes', mensajeChatbotSchema],
    ['POST /productos', crearProductoSchema],
    ['PUT /productos/{id}', reemplazarProductoSchema],
    ['PATCH /productos/{id}', actualizarProductoSchema],
    ['POST /pedidos', crearPedidoSchema],
    ['PATCH /pedidos/{id}/estado', cambiarEstadoPedidoSchema],
    ['POST /adopciones', crearAdopcionSchema],
    ['PATCH /adopciones/{id}', actualizarAdopcionSchema],
    ['PUT /adopciones/{id}/fotos/orden', ordenFotosSchema],
    ['POST /adopciones/{id}/solicitudes', crearSolicitudSchema],
    ['PATCH /solicitudes-adopcion/{id}/estado', cambiarEstadoSolicitudSchema],
    ['PUT /disponibilidad/veterinarios/{id}', guardarHorarioSchema],
    ['POST /recomendaciones', crearRecomendacionSchema],
    ['PATCH /recomendaciones/{id}', actualizarRecomendacionSchema],
    ['PUT /clinicas/{id}/ficha-informativa', guardarFichaSchema],
    ['POST /banners', crearBannerSchema],
    ['PATCH /banners/{id}', actualizarBannerSchema],
    ['PUT /destacados/clinicas', destacadasSchema],
    ['POST /resenas', crearResenaSchema],
    ['PATCH /resenas/{id}', actualizarResenaSchema],
    ['POST /plataforma/invitaciones', crearInvitacionSchema],
    ['PATCH /plataforma/usuarios/{id}/estado', estadoUsuarioSchema],
    ['POST /public/invitaciones/{token}/aceptar', aceptarInvitacionSchema],
  ];

  const QUERIES = [
    ['GET /servicios', listarServiciosQuerySchema],
    ['GET /citas', listarCitasQuerySchema],
    ['GET /citas/solicitudes', listarSolicitudesQuerySchema],
    ['GET /pacientes', listarPacientesQuerySchema],
    ['GET /pacientes/buscar', buscarPacienteQuerySchema],
    ['GET /public/clinicas/cercanas', cercanasQuerySchema],
    ['GET /public/clinicas/buscar', buscarQuerySchema],
    ['GET /clinicas', listarClinicasQuerySchema],
    ['GET /public/clinicas', listarClinicasPublicasQuerySchema],
    ['GET /public/recomendaciones', listarRecomendacionesPublicasQuerySchema],
    ['GET /public/productos', listarProductosPublicosQuerySchema],
    ['GET /chatbot/bienvenida', bienvenidaQuerySchema],
    ['GET /productos', listarProductosQuerySchema],
    ['GET /public/clinicas/{clinicaId}/productos', listarProductosPublicosQuerySchema],
    ['GET /pedidos', listarPedidosQuerySchema],
    ['GET /adopciones', listarAdopcionesQuerySchema],
    ['GET /public/adopciones', listarAdopcionesPublicasQuerySchema],
    ['GET /solicitudes-adopcion', listarSolicitudesAdopcionQuerySchema],
    ['GET /public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad', disponibilidadPublicaQuerySchema],
    ['GET /recomendaciones', listarRecomendacionesQuerySchema],
    ['GET /public/clinicas/{clinicaId}/recomendaciones', listarRecomendacionesPublicasQuerySchema],
    ['GET /public/clinicas/destacadas', destacadasPublicasQuerySchema],
    ['GET /public/clinicas/{clinicaId}/resenas', listarResenasQuerySchema],
    ['GET /public/clinicas/populares', popularesQuerySchema],
  ];

  const PARAMETROS_RUTA = [
    ['GET /servicios/{id}', idServicioSchema],
    ['PUT /servicios/{id}', idServicioSchema],
    ['PATCH /servicios/{id}/estado', idServicioSchema],
    ['DELETE /servicios/{id}', idServicioSchema],
    ['GET /public/clinicas/{clinicaId}/servicios', clinicaIdParamsSchema],
    ['GET /citas/{id}', idCitaSchema],
    ['PATCH /citas/{id}/estado', idCitaSchema],
    ['PATCH /citas/{id}/leida', idCitaSchema],
    ['POST /citas/{id}/iniciar-virtual', idCitaSchema],
    ['GET /mascotas/{id}', idMascotaSchema],
    ['PUT /mascotas/{id}', idMascotaSchema],
    ['DELETE /mascotas/{id}', idMascotaSchema],
    ['GET /public/clinicas/{slug}', slugParamsSchema], // excepción: slug (texto con pattern), no UUID
    ['GET /public/clinicas/{clinicaId}/veterinarios', clinicaIdParamsSchema],
    ['GET /public/clinicas/{clinicaId}/logo', clinicaIdParamsSchema],
    ['PATCH /clinicas/{id}/estado', idClinicaSchema],
    ['GET /veterinarios/{id}', idVeterinarioSchema],
    ['PUT /veterinarios/{id}', idVeterinarioSchema],
    ['PATCH /veterinarios/{id}/estado', idVeterinarioSchema],
    ['GET /citas/{id}/historia', idHistoriaSchema],
    ['POST /citas/{id}/historia', idHistoriaSchema],
    ['PUT /citas/{id}/historia', idHistoriaSchema],
    ['GET /mascotas/{id}/historial', idHistoriaSchema],
    ['POST /favoritos/{clinicaId}', clinicaIdFavoritoSchema],
    ['DELETE /favoritos/{clinicaId}', clinicaIdFavoritoSchema],
    ['GET /disponibilidad/veterinarios/{id}', idHorarioSchema],
    ['PUT /disponibilidad/veterinarios/{id}', idHorarioSchema],
    ['GET /public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad', disponibilidadPublicaParamsSchema],
    ['PATCH /recomendaciones/{id}', idRecomendacionSchema],
    ['DELETE /recomendaciones/{id}', idRecomendacionSchema],
    ['GET /public/clinicas/{clinicaId}/recomendaciones', clinicaIdRecomendacionesSchema],
    ['GET /public/clinicas/{clinicaId}/ficha-informativa', clinicaIdFichaSchema],
    ['GET /clinicas/{id}/ficha-informativa', idFichaSchema],
    ['PUT /clinicas/{id}/ficha-informativa', idFichaSchema],
    ['PATCH /banners/{id}', idBannerSchema],
    ['DELETE /banners/{id}', idBannerSchema],
    ['PATCH /resenas/{id}', idResenaSchema],
    ['DELETE /resenas/{id}', idResenaSchema],
    ['GET /public/clinicas/{clinicaId}/resenas', clinicaIdResenasSchema],
    ['PATCH /plataforma/usuarios/{id}/estado', idPlataformaSchema],
    ['DELETE /plataforma/invitaciones/{id}', idPlataformaSchema],
    ['GET /public/invitaciones/{token}', tokenParamsSchema],
    ['POST /public/invitaciones/{token}/aceptar', tokenParamsSchema],
    ['GET /productos/{id}', idProductoSchema],
    ['PUT /productos/{id}', idProductoSchema],
    ['PATCH /productos/{id}', idProductoSchema],
    ['DELETE /productos/{id}', idProductoSchema],
    ['POST /productos/{id}/imagen', idProductoSchema],
    ['DELETE /productos/{id}/imagen', idProductoSchema],
    ['GET /public/clinicas/{clinicaId}/productos', clinicaIdProductosSchema],
    ['GET /public/productos/{id}', idProductoSchema],
    ['GET /public/clinicas/{clinicaId}/productos/{id}/imagen', imagenPublicaParamsSchema],
    ['GET /pedidos/{id}', idPedidoSchema],
    ['PATCH /pedidos/{id}/leido', idPedidoSchema],
    ['PATCH /pedidos/{id}/estado', idPedidoSchema],
    ['GET /adopciones/{id}', idAdopcionSchema],
    ['PATCH /adopciones/{id}', idAdopcionSchema],
    ['DELETE /adopciones/{id}', idAdopcionSchema],
    ['POST /adopciones/{id}/fotos', idAdopcionSchema],
    ['PUT /adopciones/{id}/fotos/orden', idAdopcionSchema],
    ['DELETE /adopciones/{id}/fotos/{fotoId}', fotoParamsSchema],
    ['GET /public/adopciones/{id}', idAdopcionSchema],
    ['GET /public/adopciones/{id}/fotos/{fotoId}', fotoParamsSchema],
    ['POST /adopciones/{id}/solicitudes', idAdopcionSchema],
    ['PATCH /solicitudes-adopcion/{id}/leida', idSolicitudAdopcionSchema],
    ['PATCH /solicitudes-adopcion/{id}/estado', idSolicitudAdopcionSchema],
  ];

  /** Quita las envolturas de Zod (optional, nullable, default, effects) y dice si hay default. */
  function desenvolver(tipo) {
    let actual = tipo;
    let esDefault = false;
    let defecto;
    for (;;) {
      const nombre = actual._def.typeName;
      if (nombre === 'ZodOptional' || nombre === 'ZodNullable') actual = actual._def.innerType;
      else if (nombre === 'ZodDefault') {
        esDefault = true;
        defecto = actual._def.defaultValue();
        actual = actual._def.innerType;
      } else if (nombre === 'ZodEffects') actual = actual._def.schema;
      else break;
    }
    return { base: actual, esDefault, defecto };
  }

  /** Compara una propiedad del spec con el tipo Zod del mismo campo (límites, formato, enum, null, default). */
  function compararCampo(tipoZod, propiedad) {
    const p = resolver(propiedad);
    const { base, esDefault, defecto } = desenvolver(tipoZod);
    const nombre = base._def.typeName;

    expect(p.nullable === true).toBe(tipoZod.isNullable());
    expect('default' in p).toBe(esDefault);
    if (esDefault) expect(p.default).toEqual(defecto);

    if (nombre === 'ZodString') {
      const checks = base._def.checks;
      const valor = (tipo) => (checks.find((c) => c.kind === tipo) || {}).value;
      expect(p.type).toBe('string');
      expect(p.minLength).toBe(valor('min'));
      expect(p.maxLength).toBe(valor('max'));
      const formatoEsperado = checks.some((c) => c.kind === 'email')
        ? 'email'
        : checks.some((c) => c.kind === 'uuid')
          ? 'uuid'
          : checks.some((c) => c.kind === 'datetime')
            ? 'date-time'
            : undefined;
      // `password` es solo una pista de la UI (no hay equivalente en Zod).
      if (formatoEsperado || p.format !== 'password') expect(p.format).toBe(formatoEsperado);
    } else if (nombre === 'ZodNumber') {
      const checks = base._def.checks;
      const valor = (tipo) => (checks.find((c) => c.kind === tipo) || {}).value;
      expect(p.type).toBe(checks.some((c) => c.kind === 'int') ? 'integer' : 'number');
      expect(p.minimum).toBe(valor('min'));
      expect(p.maximum).toBe(valor('max'));
      expect(p.multipleOf).toBe(valor('multipleOf'));
    } else if (nombre === 'ZodBoolean') {
      expect(p.type).toBe('boolean');
    } else if (nombre === 'ZodEnum') {
      expect(p.type).toBe('string');
      // OpenAPI 3.0: un enum `nullable` debe incluir null entre sus valores.
      expect(p.enum).toEqual(p.nullable ? [...base.options, null] : base.options);
    } else if (nombre === 'ZodArray') {
      expect(p.type).toBe('array');
      expect(p.maxItems).toBe(base._def.maxLength === null ? undefined : base._def.maxLength.value);
      expect(p.minItems).toBe(base._def.minLength === null ? undefined : base._def.minLength.value);
      compararCampo(base._def.type, p.items);
    } else if (nombre === 'ZodObject') {
      // Objeto anidado (una línea del pedido): mismos campos, mismos obligatorios, strict y cada campo igual.
      expect(p.type).toBe('object');
      expect(base._def.unknownKeys).toBe('strict');
      expect(p.additionalProperties).toBe(false);
      expect(ordenar(Object.keys(p.properties))).toEqual(ordenar(Object.keys(base.shape)));
      expect(ordenar(p.required || [])).toEqual(
        ordenar(Object.entries(base.shape).filter(([, c]) => !c.isOptional()).map(([n]) => n))
      );
      for (const [campo, tipo] of Object.entries(base.shape)) compararCampo(tipo, p.properties[campo]);
    } else if (nombre === 'ZodUnion') {
      // Filtros de fecha del listado (YYYY-MM-DD o ISO con zona): texto libre con ejemplos.
      expect(p.type).toBe('string');
    } else {
      throw new Error(`Tipo Zod sin comparar: ${nombre}`);
    }
  }

  it('todas las operaciones con cuerpo, query o parámetros de ruta tienen su comparación con Zod', () => {
    const conCuerpo = operaciones.filter((o) => o.op.requestBody && o.op.requestBody.content['application/json']).map((o) => o.clave);
    expect(ordenar(conCuerpo)).toEqual(ordenar(CUERPOS.map(([c]) => c)));

    const conQuery = operaciones.filter((o) => parametrosDe(o.op, 'query').length > 0).map((o) => o.clave);
    expect(ordenar(conQuery)).toEqual(ordenar(QUERIES.map(([c]) => c)));

    const conRuta = operaciones.filter((o) => parametrosDe(o.op, 'path').length > 0).map((o) => o.clave);
    expect(ordenar(conRuta)).toEqual(ordenar(PARAMETROS_RUTA.map(([c]) => c)));
  });

  // Un esquema con superRefine es un ZodEffects: la forma (campos, strict) está en el objeto interno.
  const objetoDe = (zod) => (zod._def.typeName === 'ZodEffects' ? zod._def.schema : zod);

  describe.each(CUERPOS)('cuerpo de %s', (clave, zodCompleto) => {
    const zod = objetoDe(zodCompleto);
    const { op } = porClave[clave];
    const esquema = esquemaCuerpo(op);

    it('mismos campos que el esquema Zod', () => {
      expect(ordenar(Object.keys(esquema.properties))).toEqual(ordenar(Object.keys(zod.shape)));
    });

    it('mismos campos obligatorios (required) que el esquema Zod', () => {
      const requeridosZod = Object.entries(zod.shape)
        .filter(([, campo]) => !campo.isOptional())
        .map(([nombre]) => nombre);
      expect(ordenar(esquema.required || [])).toEqual(ordenar(requeridosZod));
    });

    it('additionalProperties:false si y solo si el esquema Zod es .strict()', () => {
      expect(zod._def.unknownKeys).toBe('strict');
      expect(esquema.additionalProperties).toBe(false);
      expect(esquema.type).toBe('object');
    });

    it('cada campo coincide con Zod en tipo, límites, formato, enum, null y valor por defecto', () => {
      for (const [campo, tipo] of Object.entries(zod.shape)) {
        try {
          compararCampo(tipo, esquema.properties[campo]);
        } catch (error) {
          error.message = `Campo "${campo}": ${error.message}`;
          throw error;
        }
      }
    });

    it('todos los ejemplos de la petición pasan el esquema Zod', () => {
      const ejemplos = Object.entries(op.requestBody.content['application/json'].examples);
      expect(ejemplos.length).toBeGreaterThan(0);
      for (const [nombre, ejemplo] of ejemplos) {
        const resultado = zodCompleto.safeParse(ejemplo.value);
        if (!resultado.success) {
          throw new Error(`El ejemplo "${nombre}" no pasa Zod: ${JSON.stringify(resultado.error.issues)}`);
        }
      }
    });
  });

  describe.each(QUERIES)('parámetros de query de %s', (clave, zodCompleto) => {
    const zod = objetoDe(zodCompleto);
    const { op } = porClave[clave];
    const parametros = parametrosDe(op, 'query');

    it('mismos parámetros que el esquema Zod y ninguno es obligatorio', () => {
      expect(ordenar(parametros.map((p) => p.name))).toEqual(ordenar(Object.keys(zod.shape)));
      const requeridosZod = Object.entries(zod.shape)
        .filter(([, campo]) => !campo.isOptional())
        .map(([nombre]) => nombre);
      expect(ordenar(parametros.filter((p) => p.required).map((p) => p.name))).toEqual(ordenar(requeridosZod));
    });

    it('cada parámetro coincide con Zod en tipo, formato y enum', () => {
      for (const p of parametros) {
        try {
          compararCampo(zod.shape[p.name], p.schema);
        } catch (error) {
          error.message = `Parámetro "${p.name}": ${error.message}`;
          throw error;
        }
      }
    });
  });

  describe.each(PARAMETROS_RUTA)('parámetros de ruta de %s', (clave, zod) => {
    it('coinciden con el esquema Zod (nombre y UUID)', () => {
      const parametros = parametrosDe(porClave[clave].op, 'path');
      expect(ordenar(parametros.map((p) => p.name))).toEqual(ordenar(Object.keys(zod.shape)));
      for (const p of parametros) compararCampo(zod.shape[p.name], p.schema);
    });
  });

  it('los parámetros reutilizables sin Zod propio (ClinicaId*) mantienen nombre y UUID', () => {
    expect(spec.components.parameters.ClinicaIdPath.name).toBe('clinicaId');
    expect(spec.components.parameters.ClinicaIdQuery.schema.format).toBe('uuid');
  });
});

// ---------------------------------------------------------------------------------------------
// Enums, constantes de negocio y transiciones
// ---------------------------------------------------------------------------------------------

describe('enums y reglas de negocio importados del código', () => {
  const schemas = spec.components.schemas;

  it('los enums del spec son exactamente los de src/constants', () => {
    expect(schemas.NombreIcono.enum).toEqual([...ICONOS]);
    expect(schemas.EstadoCita.enum).toEqual(Object.values(ESTADO_CITA));
    expect(schemas.Modalidad.enum).toEqual(Object.values(MODALIDAD));
    expect(schemas.Usuario.properties.rol.enum).toEqual(Object.values(ROLES));
    expect(schemas.ClinicaDeUsuario.properties.estado.enum).toEqual(Object.values(ESTADO_CLINICA));
    expect(schemas.Clinica.properties.estado.enum).toEqual(Object.values(ESTADO_CLINICA));
    expect(schemas.ClinicaEstado.properties.estado.enum).toEqual(Object.values(ESTADO_CLINICA));
    expect(schemas.CitaCrear.properties.modalidad.enum).toEqual(Object.values(MODALIDAD));
    expect(schemas.OrigenCita.enum).toEqual(Object.values(ORIGEN_CITA));
  });

  it('las listas de iconos de las respuestas coinciden con ICONOS', () => {
    const ejemplo = porClave['GET /servicios/iconos'].op.responses[200].content['application/json'].examples.exito.value;
    expect(ejemplo.data).toEqual([...ICONOS]);
  });

  it('los x-roles de todas las operaciones son roles válidos del sistema', () => {
    const roles = new Set(Object.values(ROLES));
    for (const { op } of operaciones) for (const r of op['x-roles'] || []) expect(roles.has(r)).toBe(true);
  });

  it('los roles restringidos son exactamente los esperados (88 operaciones con x-roles restringido)', () => {
    const restringidas = operaciones.filter((o) => o.op['x-roles'] && o.op['x-roles'].length < Object.keys(ROLES).length);
    expect(ordenar(restringidas.map((o) => o.clave))).toEqual(
      ordenar([
        'GET /servicios',
        'GET /servicios/{id}',
        'POST /servicios',
        'PUT /servicios/{id}',
        'PATCH /servicios/{id}/estado',
        'DELETE /servicios/{id}',
        'POST /citas',
        'PATCH /citas/{id}/estado',
        'POST /citas/{id}/iniciar-virtual',
        'GET /citas/solicitudes',
        'GET /citas/solicitudes/resumen',
        'PATCH /citas/{id}/leida',
        'GET /pacientes',
        'GET /pacientes/buscar',
        'GET /mascotas',
        'POST /mascotas',
        'GET /mascotas/{id}',
        'PUT /mascotas/{id}',
        'DELETE /mascotas/{id}',
        'GET /clinicas/mia',
        'PUT /clinicas/mia/marca',
        'PUT /clinicas/mia/especialidades',
        'POST /clinicas/mia/logo',
        'DELETE /clinicas/mia/logo',
        'GET /clinicas',
        'POST /clinicas',
        'PATCH /clinicas/{id}/estado',
        'GET /clinicas/{id}/ficha-informativa',
        'PUT /clinicas/{id}/ficha-informativa',
        'GET /citas',
        'GET /citas/{id}',
        'GET /banners',
        'POST /banners',
        'PATCH /banners/{id}',
        'DELETE /banners/{id}',
        'GET /destacados/clinicas',
        'PUT /destacados/clinicas',
        'POST /resenas',
        'GET /resenas/mias',
        'PATCH /resenas/{id}',
        'DELETE /resenas/{id}',
        'GET /plataforma/usuarios',
        'PATCH /plataforma/usuarios/{id}/estado',
        'POST /plataforma/invitaciones',
        'DELETE /plataforma/invitaciones/{id}',
        'GET /veterinarios',
        'POST /veterinarios',
        'GET /veterinarios/{id}',
        'PUT /veterinarios/{id}',
        'PATCH /veterinarios/{id}/estado',
        'GET /citas/{id}/historia',
        'POST /citas/{id}/historia',
        'PUT /citas/{id}/historia',
        'GET /mascotas/{id}/historial',
        'GET /productos',
        'POST /productos',
        'GET /productos/{id}',
        'PUT /productos/{id}',
        'PATCH /productos/{id}',
        'DELETE /productos/{id}',
        'POST /productos/{id}/imagen',
        'DELETE /productos/{id}/imagen',
        'POST /pedidos',
        'GET /pedidos',
        'GET /pedidos/resumen',
        'GET /pedidos/{id}',
        'PATCH /pedidos/{id}/leido',
        'PATCH /pedidos/{id}/estado',
        'GET /adopciones',
        'POST /adopciones',
        'GET /adopciones/{id}',
        'PATCH /adopciones/{id}',
        'DELETE /adopciones/{id}',
        'POST /adopciones/{id}/fotos',
        'PUT /adopciones/{id}/fotos/orden',
        'DELETE /adopciones/{id}/fotos/{fotoId}',
        'POST /adopciones/{id}/solicitudes',
        'GET /solicitudes-adopcion',
        'GET /solicitudes-adopcion/resumen',
        'PATCH /solicitudes-adopcion/{id}/leida',
        'PATCH /solicitudes-adopcion/{id}/estado',
        'GET /favoritos',
        'POST /favoritos/{clinicaId}',
        'DELETE /favoritos/{clinicaId}',
        'GET /disponibilidad/veterinarios/{id}',
        'PUT /disponibilidad/veterinarios/{id}',
        'GET /recomendaciones',
        'POST /recomendaciones',
        'PATCH /recomendaciones/{id}',
        'DELETE /recomendaciones/{id}',
      ])
    );
    expect(restringidas).toHaveLength(90);
    for (const clave of OPERACIONES_FAVORITOS) expect(porClave[clave].op['x-roles']).toEqual([ROLES.CLIENTE]);
    expect(porClave['PUT /clinicas/mia/especialidades'].op['x-roles']).toEqual([ROLES.ADMIN_CLINICA]);
    for (const clave of ['POST /clinicas/mia/logo', 'DELETE /clinicas/mia/logo']) {
      expect(porClave[clave].op['x-roles']).toEqual([ROLES.ADMIN_CLINICA]);
    }
    expect(porClave['GET /servicios'].op['x-roles']).toEqual([ROLES.ADMIN_CLINICA, ROLES.VETERINARIO]);
    expect(porClave['POST /servicios'].op['x-roles']).toEqual([ROLES.ADMIN_CLINICA]);
    expect(porClave['POST /citas'].op['x-roles']).toEqual([ROLES.CLIENTE, ROLES.ADMIN_CLINICA, ROLES.VETERINARIO]);
    for (const clave of ['GET /citas/solicitudes', 'GET /citas/solicitudes/resumen', 'GET /pacientes', 'GET /pacientes/buscar']) {
      expect(porClave[clave].op['x-roles']).toEqual([ROLES.ADMIN_CLINICA, ROLES.VETERINARIO]);
    }
    expect(porClave['PATCH /citas/{id}/leida'].op['x-roles']).toEqual([ROLES.VETERINARIO]);
    expect(porClave['PATCH /citas/{id}/estado'].op['x-roles']).toEqual([ROLES.CLIENTE, ROLES.ADMIN_CLINICA, ROLES.VETERINARIO]);
    expect(porClave['POST /citas/{id}/iniciar-virtual'].op['x-roles']).toEqual([ROLES.VETERINARIO]);
    for (const clave of ['GET /mascotas', 'POST /mascotas', 'PUT /mascotas/{id}', 'DELETE /mascotas/{id}']) {
      expect(porClave[clave].op['x-roles']).toEqual([ROLES.CLIENTE]);
    }
    expect(porClave['GET /mascotas/{id}'].op['x-roles']).toEqual([ROLES.CLIENTE, ROLES.ADMIN_CLINICA, ROLES.VETERINARIO]);
    expect(porClave['GET /clinicas/mia'].op['x-roles']).toEqual([ROLES.ADMIN_CLINICA, ROLES.VETERINARIO]);
    expect(porClave['PUT /clinicas/mia/marca'].op['x-roles']).toEqual([ROLES.ADMIN_CLINICA]);
    for (const clave of ['GET /clinicas', 'POST /clinicas', 'PATCH /clinicas/{id}/estado']) {
      expect(porClave[clave].op['x-roles']).toEqual([ROLES.SUPER_ADMIN]);
    }
    for (const clave of [
      'GET /veterinarios',
      'POST /veterinarios',
      'GET /veterinarios/{id}',
      'PUT /veterinarios/{id}',
      'PATCH /veterinarios/{id}/estado',
    ]) {
      expect(porClave[clave].op['x-roles']).toEqual([ROLES.ADMIN_CLINICA]);
    }
    for (const clave of ['GET /citas/{id}/historia', 'GET /mascotas/{id}/historial']) {
      expect(porClave[clave].op['x-roles']).toEqual([ROLES.ADMIN_CLINICA, ROLES.VETERINARIO, ROLES.CLIENTE]);
    }
    for (const clave of ['POST /citas/{id}/historia', 'PUT /citas/{id}/historia']) {
      expect(porClave[clave].op['x-roles']).toEqual([ROLES.VETERINARIO]);
    }
    // El cambio de contraseña lo puede hacer cualquier usuario autenticado: no es restringida.
    expect(porClave['PATCH /auth/password'].op['x-roles']).toEqual(Object.values(ROLES));
  });

  describe('PATCH /citas/{id}/estado: tabla de transiciones generada desde TRANSICIONES', () => {
    const descripcion = porClave['PATCH /citas/{id}/estado'].op.description;
    const lineas = descripcion.split('\n');

    const transiciones = Object.entries(TRANSICIONES).flatMap(([actual, destinos]) =>
      Object.entries(destinos).map(([nuevo, regla]) => [`${actual} -> ${nuevo}`, actual, nuevo, regla])
    );

    it('hay transiciones que documentar', () => {
      expect(transiciones.length).toBeGreaterThanOrEqual(6);
    });

    it.each(transiciones)('menciona la transición %s con sus roles', (_nombre, actual, nuevo, regla) => {
      const fila = lineas.find((l) => l.startsWith(`| \`${actual}\` | \`${nuevo}\` |`));
      expect(fila).toBeDefined();
      for (const rol of regla.roles) expect(fila).toContain(rol);
      if (regla.momento) expect(fila).toMatch(/antes de la hora|desde la hora/);
      if (regla.soloPresencial) expect(fila).toContain('PRESENCIALES');
    });

    it('cada fila de la tabla corresponde a una transición real (no hay filas de más)', () => {
      const filas = lineas.filter((l) => /^\| `[A-Z_]+` \| `[A-Z_]+` \|/.test(l));
      expect(filas).toHaveLength(transiciones.length);
    });

    it('menciona los estados finales (los que no tienen transiciones de salida)', () => {
      const finales = Object.entries(TRANSICIONES)
        .filter(([, destinos]) => Object.keys(destinos).length === 0)
        .map(([estado]) => estado);
      expect(finales.length).toBeGreaterThan(0);
      const linea = lineas.find((l) => l.startsWith('Estados finales'));
      expect(linea).toBeDefined();
      for (const estado of finales) expect(linea).toContain(estado);
    });

    it('explica las reglas de alcance y orden de comprobaciones', () => {
      for (const termino of [
        'NO_ES_VETERINARIO_ASIGNADO', 'ROL_NO_PERMITIDO', 'TRANSICION_INVALIDA', 'CONFLICTO_ESTADO',
        'iniciar-virtual', 'motivoCancelacion', 'linkReunion',
      ]) {
        expect(descripcion).toContain(termino);
      }
    });
  });

  it('las constantes de negocio de las citas aparecen en las descripciones (se importan, no se copian)', () => {
    const crear = porClave['POST /citas'].op.description;
    expect(crear).toContain(`${ANTELACION_MINIMA_MIN} minutos`);
    expect(crear).toContain(`${MAX_DIAS_ADELANTE} días`);
    expect(schemas.CitaCrear.properties.fechaHora.description).toContain(`${ANTELACION_MINIMA_MIN} minutos`);
    expect(schemas.CitaCrear.properties.fechaHora.description).toContain(`${MAX_DIAS_ADELANTE} días`);
    expect(porClave['POST /citas/{id}/iniciar-virtual'].op.description).toContain(`${VENTANA_INICIO_VIRTUAL_MIN} minutos antes`);
    expect(CATALOGO_ERRORES.FECHA_INVALIDA.mensaje).toContain(String(ANTELACION_MINIMA_MIN));
    expect(CATALOGO_ERRORES.FUERA_DE_VENTANA.mensaje).toContain(String(VENTANA_INICIO_VIRTUAL_MIN));
  });

  describe('solicitudes (PENDIENTE no ocupa horario), rechazo y pacientes', () => {
    it('EstadoCita incluye RECHAZADA y explica que PENDIENTE no ocupa el horario; OrigenCita son los del código', () => {
      expect(schemas.EstadoCita.enum).toContain('RECHAZADA');
      expect(schemas.EstadoCita.description).toContain('NO ocupa el');
      expect(schemas.OrigenCita.enum).toEqual(Object.values(ORIGEN_CITA));
    });

    it('Cita declara los 4 campos nuevos como obligatorios y nullables (salvo origen)', () => {
      for (const campo of ['origen', 'leidaEn', 'respondidaEn', 'motivoRechazo']) {
        expect(schemas.Cita.required).toContain(campo);
        expect(schemas.Cita.properties[campo]).toBeDefined();
      }
      for (const campo of ['leidaEn', 'respondidaEn', 'motivoRechazo']) expect(schemas.Cita.properties[campo].nullable).toBe(true);
    });

    it('CitaCrear: veterinarioId es opcional (el servicio lo exige según el rol) y se explica en la descripción', () => {
      expect(schemas.CitaCrear.required).not.toContain('veterinarioId');
      expect(schemas.CitaCrear.properties.veterinarioId.description).toContain('NO_ES_VETERINARIO_ASIGNADO');
    });

    it('CitaCambiarEstado: motivoRechazo con los límites importados del código y obligatorio con RECHAZADA (documentado)', () => {
      const motivo = schemas.CitaCambiarEstado.properties.motivoRechazo;
      expect(motivo).toMatchObject({ type: 'string', minLength: MOTIVO_RECHAZO_MIN, maxLength: MOTIVO_RECHAZO_MAX });
      expect(motivo.description).toContain('RECHAZADA');
      // y Zod lo exige de verdad
      expect(cambiarEstadoSchema.safeParse({ estado: 'RECHAZADA' }).success).toBe(false);
      expect(cambiarEstadoSchema.safeParse({ estado: 'RECHAZADA', motivoRechazo: 'x'.repeat(MOTIVO_RECHAZO_MIN) }).success).toBe(true);
      expect(cambiarEstadoSchema.safeParse({ estado: 'CONFIRMADA' }).success).toBe(true);
    });

    it('la tabla de transiciones documenta aceptar, rechazar y que el personal ya no cancela una PENDIENTE', () => {
      const d = porClave['PATCH /citas/{id}/estado'].op.description;
      expect(d).toContain('| `PENDIENTE` | `RECHAZADA` |');
      expect(d).toMatch(/\| `PENDIENTE` \| `CANCELADA` \| `CLIENTE` \|/);
      expect(d).toContain('SOLICITUD_VENCIDA');
      expect(d).toContain('HORARIO_NO_DISPONIBLE');
      expect(d).toContain('RECHAZADA');
    });

    it('PATCH estado documenta 409 (CONFLICTO_ESTADO y HORARIO_NO_DISPONIBLE) y 422 (SOLICITUD_VENCIDA)', () => {
      const op = porClave['PATCH /citas/{id}/estado'].op;
      expect(Object.keys(resolver(op.responses[409]).content['application/json'].examples)).toEqual(['CONFLICTO_ESTADO', 'HORARIO_NO_DISPONIBLE']);
      expect(Object.keys(resolver(op.responses[422]).content['application/json'].examples)).toContain('SOLICITUD_VENCIDA');
    });

    it('POST /citas documenta SOLICITUD_DUPLICADA y que una solicitud no ocupa horario', () => {
      const op = porClave['POST /citas'].op;
      expect(Object.keys(resolver(op.responses[409]).content['application/json'].examples)).toEqual(['HORARIO_NO_DISPONIBLE', 'SOLICITUD_DUPLICADA']);
      expect(op.description).toContain('no ocupa el horario');
      expect(op.description).toContain('NO_ES_VETERINARIO_ASIGNADO');
    });

    it('el catálogo describe HORARIO_NO_DISPONIBLE con CONFIRMADA o EN_CURSO (ya no PENDIENTE) y añade los códigos nuevos', () => {
      expect(CATALOGO_ERRORES.HORARIO_NO_DISPONIBLE.cuando).toContain('CONFIRMADA o EN_CURSO');
      expect(CATALOGO_ERRORES.SOLICITUD_VENCIDA.status).toEqual([422]);
      expect(CATALOGO_ERRORES.SOLICITUD_DUPLICADA.status).toEqual([409]);
      expect(CATALOGO_ERRORES.PACIENTE_NO_ENCONTRADO.status).toEqual([404]);
    });

    it('la bandeja documenta el tope de solicitudes importado del código y la privacidad del cliente', () => {
      const d = porClave['GET /citas/solicitudes'].op.description;
      expect(d).toContain(String(LIMITE_SOLICITUDES));
      expect(d).toContain('enmascarado');
      expect(d).toContain('enConflicto');
      expect(schemas.ClienteDeSolicitud.additionalProperties).toBe(false);
      expect(Object.keys(schemas.ClienteDeSolicitud.properties)).toEqual(['nombre', 'emailEnmascarado']);
    });

    it('SolicitudItem extiende Cita con leida, enConflicto, vencida y cliente', () => {
      const extra = schemas.SolicitudItem.allOf.find((p) => p.properties);
      expect(Object.keys(extra.properties)).toEqual(['leida', 'enConflicto', 'vencida', 'cliente']);
      expect(extra.required).toEqual(['leida', 'enConflicto', 'vencida', 'cliente']);
    });

    it('los esquemas de paciente son cerrados y NUNCA llevan teléfono ni correo completo', () => {
      for (const nombre of ['Paciente', 'PacienteEncontrado', 'MascotaDePaciente', 'ResumenSolicitudes']) {
        expect(schemas[nombre].additionalProperties).toBe(false);
      }
      expect(Object.keys(schemas.Paciente.properties)).toEqual(['id', 'nombre', 'emailEnmascarado', 'mascotas']);
      expect(Object.keys(schemas.PacienteEncontrado.properties)).toEqual(['id', 'nombre', 'mascotas']);
      for (const nombre of ['Paciente', 'PacienteEncontrado', 'ClienteDeSolicitud']) {
        expect(Object.keys(schemas[nombre].properties)).not.toContain('email');
        expect(Object.keys(schemas[nombre].properties)).not.toContain('telefono');
      }
    });

    it('las operaciones de pacientes usan el tag Pacientes, solo ADMIN_CLINICA y VETERINARIO, y buscar documenta 404 PACIENTE_NO_ENCONTRADO', () => {
      for (const clave of ['GET /pacientes', 'GET /pacientes/buscar']) {
        expect(porClave[clave].op.tags).toEqual(['Pacientes']);
        expect(porClave[clave].op['x-roles']).toEqual([ROLES.ADMIN_CLINICA, ROLES.VETERINARIO]);
      }
      expect(Object.keys(resolver(porClave['GET /pacientes/buscar'].op.responses[404]).content['application/json'].examples)).toEqual(['PACIENTE_NO_ENCONTRADO']);
      expect(porClave['GET /pacientes/buscar'].op.description).toContain('sin teléfono ni');
    });

    it('PATCH /citas/{id}/leida documenta que es idempotente y que el ADMIN no la usa', () => {
      const d = porClave['PATCH /citas/{id}/leida'].op.description;
      expect(d).toContain('idempotente');
      expect(d).toContain('ADMIN_CLINICA');
      expect(d).toContain('NO_ES_VETERINARIO_ASIGNADO');
    });
  });

  describe('linkReunion', () => {
    it('el esquema Cita lo declara nullable y explica quién lo ve (CLIENTE solo en EN_CURSO)', () => {
      const link = schemas.Cita.properties.linkReunion;
      expect(link.nullable).toBe(true);
      expect(link.description).toContain('CLIENTE');
      expect(link.description).toContain('EN_CURSO');
      expect(link.description).toContain('null');
      expect(link.description).toContain('PRESENCIALES');
    });

    it.each(['GET /citas', 'GET /citas/{id}', 'PATCH /citas/{id}/estado', 'POST /citas'])(
      '%s menciona la visibilidad de linkReunion en su descripción',
      (clave) => {
        const d = porClave[clave].op.description;
        expect(d).toContain('linkReunion');
        expect(d).toContain('EN_CURSO');
        expect(d).toContain('CLIENTE');
      }
    );

    it('GET /citas/{id} muestra el enlace oculto al CLIENTE y visible para el personal', () => {
      const ejemplos = porClave['GET /citas/{id}'].op.responses[200].content['application/json'].examples;
      expect(ejemplos.virtualVistaPorCliente.value.data.linkReunion).toBeNull();
      expect(typeof ejemplos.virtualVistaPorPersonal.value.data.linkReunion).toBe('string');
    });
  });

  it('PUT /servicios/{id} explica que es un reemplazo (opcionales omitidos a null, duracionMin a 30)', () => {
    const d = porClave['PUT /servicios/{id}'].op.description;
    expect(d).toMatch(/Reemplazo completo/);
    expect(d).toContain('null');
    expect(d).toContain('30');
  });

  it('GET /servicios/{id} y DELETE aclaran que un servicio de otra clínica responde 404', () => {
    expect(porClave['GET /servicios/{id}'].op.description).toContain('otra clínica');
    expect(porClave['GET /servicios/{id}'].op.description).toContain('404');
  });

  it('el login trae un ejemplo de credenciales por rol con la contraseña del seed', () => {
    const ejemplos = porClave['POST /auth/login'].op.requestBody.content['application/json'].examples;
    for (const rol of Object.values(ROLES)) {
      expect(Object.values(ejemplos).some((e) => e.summary.startsWith(`${rol}:`))).toBe(true);
    }
    for (const e of Object.values(ejemplos)) expect(e.value.password).toBe('Demo1234');
  });

  it('el catálogo público lo puede llamar cualquiera y no documenta 401 ni 403', () => {
    const { op } = porClave['GET /public/clinicas/{clinicaId}/servicios'];
    expect(op.responses[401]).toBeUndefined();
    expect(op.responses[403]).toBeUndefined();
    expect(op.responses[404].content['application/json'].examples.CLINICA_NO_ENCONTRADA).toBeDefined();
  });

  it.each(PUBLICAS_NUEVAS)('%s es pública: no documenta 401 ni 403 y sí 404/400 con códigos del catálogo', (clave) => {
    const { op } = porClave[clave];
    expect(op.security).toEqual([]);
    expect(op.responses[401]).toBeUndefined();
    expect(op.responses[403]).toBeUndefined();
    expect(op.responses[400]).toBeDefined();
    if (clave !== 'GET /public/clinicas/cercanas') {
      expect(op.responses[404].content['application/json'].examples.CLINICA_NO_ENCONTRADA).toBeDefined();
    }
    expect(op.tags).toEqual(['Catálogo público']);
  });

  it('el conflicto de rutas cercanas / {slug} está documentado en ambas operaciones y en SLUG_RESERVADO', () => {
    const cercanas = porClave['GET /public/clinicas/cercanas'].op.description;
    const slug = porClave['GET /public/clinicas/{slug}'].op.description;
    expect(cercanas).toContain('Conflicto de rutas');
    expect(cercanas).toContain('slug reservado');
    expect(slug).toContain('cercanas');
    expect(slug).toContain('mia');
    expect(Object.keys(spec.paths).indexOf('/public/clinicas/cercanas')).toBeLessThan(
      Object.keys(spec.paths).indexOf('/public/clinicas/{slug}')
    );
    expect(CATALOGO_ERRORES.SLUG_RESERVADO.cuando).toContain('cercanas');
    for (const reservado of SLUGS_RESERVADOS) expect(CATALOGO_ERRORES.SLUG_RESERVADO.cuando).toContain(reservado);
    expect(porClave['POST /clinicas'].op.description).toContain('SLUG_RESERVADO');
  });

  it('GET /public/clinicas/cercanas documenta la ausencia de paginación, el límite y el meta', () => {
    const { op } = porClave['GET /public/clinicas/cercanas'];
    expect(op.description).toContain('Sin paginación');
    expect(op.description).toContain(String(LIMITE_CERCANAS));
    const respuesta = op.responses[200].content['application/json'];
    expect(respuesta.schema.allOf[1].properties.meta).toEqual({ $ref: '#/components/schemas/MetaCercanas' });
    expect(respuesta.examples.exito.value.meta).toEqual({ total: 1, radioKm: 10, limite: LIMITE_CERCANAS });
    expect(respuesta.examples.exito.value.data[0].distanciaKm).toBeGreaterThan(0);
  });

  it('los parámetros de cercanas: lat y lng obligatorios, radioKm por defecto 10', () => {
    const parametros = Object.fromEntries(
      parametrosDe(porClave['GET /public/clinicas/cercanas'].op, 'query').map((p) => [p.name, p])
    );
    expect(parametros.lat.required).toBe(true);
    expect(parametros.lng.required).toBe(true);
    expect(parametros.radioKm.required).toBe(false);
    expect(spec.components.parameters.RadioKmQuery.schema).toMatchObject({ minimum: 1, maximum: 50, default: 10 });
    expect(resolver(parametros.icono.schema).enum).toEqual([...ICONOS]);
  });

  it('PUT /mascotas/{id} es un reemplazo y PUT /clinicas/mia/marca es PARCIAL (documentado)', () => {
    const mascota = porClave['PUT /mascotas/{id}'].op.description;
    expect(mascota).toMatch(/Reemplazo completo/);
    expect(mascota).toContain('null');
    const marca = porClave['PUT /clinicas/mia/marca'].op.description;
    expect(marca).toMatch(/PARCIAL/);
    expect(marca).toContain('NO se modifica');
    expect(marca).toContain('{}');
    expect(spec.components.schemas.ClinicaMarca.minProperties).toBe(1);
    expect(spec.components.schemas.ClinicaMarca.required).toBeUndefined();
    expect(spec.components.schemas.MascotaCrear.required).toEqual(['nombre', 'especie']);
  });

  it('GET /mascotas y GET /clinicas documentan que no hay paginación', () => {
    expect(porClave['GET /mascotas'].op.description).toContain('No hay paginación');
    expect(porClave['GET /clinicas'].op.description).toContain('No hay paginación');
    expect(porClave['GET /clinicas'].op.responses[200].content['application/json'].schema.allOf[1].properties.meta).toEqual({
      $ref: '#/components/schemas/MetaTotal',
    });
  });

  it('GET /mascotas/{id} explica el alcance por rol (404 y no 403 para lo que no se ve)', () => {
    const d = porClave['GET /mascotas/{id}'].op.description;
    for (const termino of ['CLIENTE', 'ADMIN_CLINICA', 'VETERINARIO', 'SUPER_ADMIN', 'cita', '404']) expect(d).toContain(termino);
  });

  it('las respuestas de mascotas y clínicas usan los mensajes y status reales', () => {
    expect(porClave['POST /mascotas'].op.responses[201].content['application/json'].examples.exito.value.message).toBe('Mascota creada');
    expect(porClave['DELETE /mascotas/{id}'].op.responses[204].content).toBeUndefined();
    expect(Object.keys(porClave['DELETE /mascotas/{id}'].op.responses[409].content['application/json'].examples)).toEqual(['MASCOTA_CON_CITAS']);
    const estados = porClave['PATCH /clinicas/{id}/estado'].op.responses[200].content['application/json'].examples;
    expect(estados.suspendida.value.message).toBe('Clínica suspendida');
    expect(estados.suspendida.value.data.estado).toBe('SUSPENDIDA');
    expect(estados.reactivada.value.message).toBe('Clínica reactivada');
    const alta = porClave['POST /clinicas'].op;
    expect(Object.keys(alta.responses[409].content['application/json'].examples)).toEqual(['SLUG_DUPLICADO', 'EMAIL_DUPLICADO']);
    expect(Object.keys(alta.responses[422].content['application/json'].examples)).toEqual(['SLUG_RESERVADO']);
  });

  it('las respuestas de clínicas y mascotas no exponen contraseña ni campos fuera de los serializadores', () => {
    const { schemas: esquemas } = spec.components;
    expect(ordenar(Object.keys(esquemas.Mascota.properties))).toEqual(
      ordenar(['id', 'usuarioId', 'nombre', 'especie', 'raza', 'fechaNacimiento', 'createdAt', 'updatedAt'])
    );
    expect(ordenar(Object.keys(esquemas.Clinica.properties))).toEqual(
      ordenar([
        'id', 'nombre', 'slug', 'direccion', 'telefono', 'latitud', 'longitud', 'logoUrl', 'logoArchivoUrl', 'plantilla',
        'colorPrimario', 'colorSecundario', 'estado', 'createdAt', 'updatedAt',
      ])
    );
    expect(ordenar(Object.keys(esquemas.ClinicaPublica.properties))).toEqual(
      ordenar(['id', 'nombre', 'slug', 'direccion', 'telefono', 'logoUrl', 'logoArchivoUrl', 'plantilla', 'colorPrimario', 'colorSecundario'])
    );
    expect(ordenar(Object.keys(esquemas.ClinicaCercana.properties))).toEqual(
      ordenar([...Object.keys(esquemas.ClinicaPublica.properties), 'latitud', 'longitud', 'distanciaKm'])
    );
    expect(ordenar(Object.keys(esquemas.VeterinarioPublico.properties))).toEqual(['id', 'nombre']);
    expect(ordenar(Object.keys(esquemas.ClinicaCreada.properties))).toEqual(['admin', 'clinica']);
    for (const nombre of ['Mascota', 'Clinica', 'ClinicaPublica', 'ClinicaCercana', 'VeterinarioPublico', 'ClinicaCreada']) {
      expect(esquemas[nombre].additionalProperties).toBe(false);
    }
    expect(esquemas.ClinicaCreada.properties.admin).toEqual({ $ref: '#/components/schemas/Usuario' });
    expect(esquemas.Usuario.properties.password).toBeUndefined();
  });

  it('logoUrl y fechaNacimiento van sin "format" (Zod no tiene equivalente): usan pattern', () => {
    const { schemas: esquemas } = spec.components;
    for (const propiedad of [
      esquemas.MascotaCrear.properties.fechaNacimiento,
      esquemas.Mascota.properties.fechaNacimiento,
      esquemas.ClinicaMarca.properties.logoUrl,
      esquemas.ClinicaCrear.properties.logoUrl,
    ]) {
      expect(propiedad.format).toBeUndefined();
      expect(typeof propiedad.pattern).toBe('string');
    }
    expect(esquemas.ClinicaCrear.properties.colorPrimario.pattern).toBe('^#[0-9A-Fa-f]{6}$');
  });

  describe('veterinarios y cambio de contraseña', () => {
    const { schemas: esquemas } = spec.components;

    it('el Veterinario del spec tiene los 9 campos del serializador y NO tiene password', () => {
      expect(ordenar(Object.keys(esquemas.Veterinario.properties))).toEqual(
        ordenar(['id', 'nombre', 'email', 'telefono', 'rol', 'clinicaId', 'activo', 'createdAt', 'updatedAt'])
      );
      expect(esquemas.Veterinario.properties.password).toBeUndefined();
      expect(esquemas.Veterinario.required).not.toContain('password');
      expect(esquemas.Veterinario.additionalProperties).toBe(false);
      expect(esquemas.Veterinario.properties.rol.enum).toEqual([ROLES.VETERINARIO]);
    });

    it('ninguna respuesta de éxito de veterinarios incluye la contraseña', () => {
      const claves = Object.keys(porClave).filter((c) => c.includes('/veterinarios') && !c.includes('/public/') && !c.includes('/disponibilidad/'));
      expect(claves).toHaveLength(5);
      for (const clave of claves) {
        for (const [status, respuesta] of respuestasDe(porClave[clave].op)) {
          if (status >= 300 || !respuesta.content) continue;
          for (const ejemplo of Object.values(respuesta.content['application/json'].examples)) {
            for (const dato of [].concat(ejemplo.value.data)) expect(dato).not.toHaveProperty('password');
          }
        }
      }
    });

    it('GET /veterinarios devuelve activos e inactivos sin paginar, con meta.total', () => {
      const { op } = porClave['GET /veterinarios'];
      expect(op.description).toContain('activos e inactivos');
      expect(op.description).toContain('No hay paginación');
      const respuesta = op.responses[200].content['application/json'];
      expect(respuesta.schema.allOf[1].properties.meta).toEqual({ $ref: '#/components/schemas/MetaTotal' });
      expect(respuesta.examples.exito.value.message).toBe('Veterinarios obtenidos');
      expect(respuesta.examples.exito.value.meta).toEqual({ total: respuesta.examples.exito.value.data.length });
      expect(op.responses[400]).toBeUndefined();
    });

    it('los mensajes de éxito son los del plan', () => {
      const mensaje = (clave, status = 200, ejemplo = 'exito') =>
        porClave[clave].op.responses[status].content['application/json'].examples[ejemplo].value.message;
      expect(mensaje('POST /veterinarios', 201)).toBe('Veterinario creado');
      expect(mensaje('GET /veterinarios/{id}')).toBe('Veterinario obtenido');
      expect(mensaje('PUT /veterinarios/{id}')).toBe('Veterinario actualizado');
      expect(mensaje('PATCH /veterinarios/{id}/estado', 200, 'desactivado')).toBe('Veterinario desactivado');
      expect(mensaje('PATCH /veterinarios/{id}/estado', 200, 'activado')).toBe('Veterinario activado');
      expect(mensaje('PATCH /auth/password')).toBe('Contraseña actualizada');
      expect(mensaje('GET /citas/{id}/historia')).toBe('Historia clínica obtenida');
      expect(mensaje('POST /citas/{id}/historia', 201)).toBe('Historia clínica registrada');
      expect(mensaje('PUT /citas/{id}/historia')).toBe('Historia clínica actualizada');
      expect(mensaje('GET /mascotas/{id}/historial')).toBe('Historial clínico obtenido');
      // El estado del ejemplo es coherente con el mensaje.
      const estados = porClave['PATCH /veterinarios/{id}/estado'].op.responses[200].content['application/json'].examples;
      expect(estados.desactivado.value.data.activo).toBe(false);
      expect(estados.activado.value.data.activo).toBe(true);
    });

    it('un veterinario ajeno responde 404 VETERINARIO_NO_ENCONTRADO (nunca 403) en las 3 rutas con id', () => {
      for (const clave of ['GET /veterinarios/{id}', 'PUT /veterinarios/{id}', 'PATCH /veterinarios/{id}/estado']) {
        const { op } = porClave[clave];
        expect(Object.keys(op.responses[404].content['application/json'].examples)).toEqual(['VETERINARIO_NO_ENCONTRADO']);
        expect(op.description).toContain('404');
        expect(Object.keys(op.responses[403].content['application/json'].examples)).not.toContain('VETERINARIO_NO_ENCONTRADO');
      }
      expect(porClave['GET /veterinarios/{id}'].op.description).toContain('otra clínica');
    });

    it('POST y PUT: 409 EMAIL_DUPLICADO; los cuerpos no admiten rol ni clinicaId y el rol es siempre VETERINARIO', () => {
      for (const clave of ['POST /veterinarios', 'PUT /veterinarios/{id}']) {
        const { op } = porClave[clave];
        expect(Object.keys(op.responses[409].content['application/json'].examples)).toEqual(['EMAIL_DUPLICADO']);
      }
      const crear = porClave['POST /veterinarios'].op.description;
      for (const termino of ['rol', 'clinicaId', 'VETERINARIO', '400', 'EMAIL_DUPLICADO', 'password']) expect(crear).toContain(termino);
      for (const nombre of ['VeterinarioCrear', 'VeterinarioActualizar']) {
        expect(esquemas[nombre].properties.rol).toBeUndefined();
        expect(esquemas[nombre].properties.clinicaId).toBeUndefined();
      }
    });

    it('PUT /veterinarios/{id} es un reemplazo con la excepción de password (opcional: restablece o no cambia)', () => {
      const d = porClave['PUT /veterinarios/{id}'].op.description;
      expect(d).toMatch(/Reemplazo completo/);
      expect(d).toContain('null');
      expect(d).toContain('Excepción');
      expect(d).toContain('password');
      expect(d).toMatch(/no cambia/);
      expect(esquemas.VeterinarioActualizar.required).toEqual(['nombre', 'email']);
      expect(esquemas.VeterinarioActualizar.properties.password.description).toContain('no cambia');
      const ejemplos = porClave['PUT /veterinarios/{id}'].op.requestBody.content['application/json'].examples;
      expect(Object.values(ejemplos).some((e) => 'password' in e.value)).toBe(true);
      expect(Object.values(ejemplos).some((e) => !('password' in e.value))).toBe(true);
    });

    it('PATCH /veterinarios/{id}/estado documenta el 409 con details.citasPendientes y la baja lógica', () => {
      const { op } = porClave['PATCH /veterinarios/{id}/estado'];
      const ejemplo = op.responses[409].content['application/json'].examples.VETERINARIO_CON_CITAS_PENDIENTES;
      expect(ejemplo.value.error.details).toEqual({ citasPendientes: expect.any(Number) });
      expect(ejemplo.value.error.details.citasPendientes).toBeGreaterThan(0);
      for (const termino of ['baja lógica', 'PENDIENTE', 'CONFIRMADA', 'EN_CURSO', 'citasPendientes', 'USUARIO_INACTIVO']) {
        expect(op.description).toContain(termino);
      }
    });

    it('PATCH /auth/password: cualquier rol, 400 por campo (no 401) y avisa de que los tokens siguen vigentes', () => {
      const { op } = porClave['PATCH /auth/password'];
      expect(op.description).toContain('cualquier usuario autenticado');
      expect(op.description).toContain('passwordActual');
      expect(op.description).toContain('passwordNueva');
      expect(op.description).toContain('no 401');
      expect(op.description).toMatch(/tokens ya emitidos siguen siendo válidos/);
      const validacion = op.responses[400].content['application/json'].examples.VALIDATION_ERROR;
      expect(validacion.value.error.details[0].campo).toBe('passwordActual');
      expect(op.responses[200].content['application/json'].examples.exito.value.data).not.toHaveProperty('password');
      expect(esquemas.CambiarPassword.additionalProperties).toBe(false);
    });
  });

  describe('historia clínica', () => {
    const { schemas: esquemas } = spec.components;
    const CAMPOS_HISTORIA = ['id', 'citaId', 'diagnostico', 'receta', 'observaciones', 'createdAt', 'updatedAt', 'editableHasta'];
    const historia = porClave['POST /citas/{id}/historia'].op;
    const edicion = porClave['PUT /citas/{id}/historia'].op;
    const lectura = porClave['GET /citas/{id}/historia'].op;
    const historial = porClave['GET /mascotas/{id}/historial'].op;
    const todas = [historia, edicion, lectura, historial];

    it('HistoriaClinica y EntradaHistorial tienen exactamente los campos de sus serializadores', () => {
      expect(ordenar(Object.keys(esquemas.HistoriaClinica.properties))).toEqual(ordenar(CAMPOS_HISTORIA));
      expect(ordenar(esquemas.HistoriaClinica.required)).toEqual(ordenar(CAMPOS_HISTORIA));
      expect(ordenar(Object.keys(esquemas.EntradaHistorial.properties))).toEqual(ordenar([...CAMPOS_HISTORIA, 'cita']));
      const { cita } = esquemas.EntradaHistorial.properties;
      expect(ordenar(Object.keys(cita.properties))).toEqual(
        ordenar(['id', 'fechaHora', 'estado', 'clinica', 'servicio', 'veterinario'])
      );
      expect(ordenar(Object.keys(cita.properties.clinica.properties))).toEqual(['id', 'nombre']);
      expect(ordenar(Object.keys(cita.properties.servicio.properties))).toEqual(['id', 'nombre', 'nombreIcono']);
      expect(ordenar(Object.keys(cita.properties.veterinario.properties))).toEqual(['id', 'nombre']);
      for (const objeto of [
        esquemas.HistoriaClinica,
        esquemas.EntradaHistorial,
        esquemas.HistoriaClinicaGuardar,
        cita,
        cita.properties.clinica,
        cita.properties.servicio,
        cita.properties.veterinario,
      ]) {
        expect(objeto.additionalProperties).toBe(false);
      }
      expect(cita.properties.estado).toEqual({ $ref: '#/components/schemas/EstadoCita' });
    });

    it('HistoriaClinicaGuardar usa los límites del plan (diagnóstico 3 a 5000; receta y observaciones hasta 5000, nullable)', () => {
      expect(MAX_TEXTO_HISTORIA).toBe(5000);
      const { properties, required } = esquemas.HistoriaClinicaGuardar;
      expect(required).toEqual(['diagnostico']);
      expect(properties.diagnostico).toMatchObject({ type: 'string', minLength: 3, maxLength: 5000 });
      for (const campo of ['receta', 'observaciones']) {
        expect(properties[campo]).toMatchObject({ type: 'string', nullable: true, maxLength: 5000 });
        expect(properties[campo].minLength).toBeUndefined();
      }
    });

    it('la ventana de edición se importa del código: las descripciones mencionan «72» y editableHasta', () => {
      expect(VENTANA_EDICION_HORAS).toBe(72);
      for (const op of [historia, edicion]) {
        expect(op.description).toContain('72 horas');
        expect(op.description).toContain('editableHasta');
        expect(op.description).toContain('HISTORIA_NO_EDITABLE');
      }
      expect(esquemas.HistoriaClinica.properties.editableHasta.description).toContain('72 horas');
      expect(spec.info.description).toContain('72 horas');
      expect(spec.tags.find((t) => t.name === 'Historia clínica').description).toContain('72');
      expect(CATALOGO_ERRORES.HISTORIA_NO_EDITABLE.mensaje).toContain('72');
    });

    it('los ejemplos de historia calculan editableHasta = createdAt + 72 h', () => {
      const entradas = [
        ...historial.responses[200].content['application/json'].examples.exito.value.data,
        lectura.responses[200].content['application/json'].examples.exito.value.data,
      ];
      expect(entradas.length).toBeGreaterThanOrEqual(3);
      for (const e of entradas) {
        expect(Date.parse(e.editableHasta) - Date.parse(e.createdAt)).toBe(VENTANA_EDICION_HORAS * 3600 * 1000);
      }
    });

    it('solo el veterinario asignado escribe, con la cita EN_CURSO o COMPLETADA', () => {
      expect(ESTADOS_CON_HISTORIA).toEqual(['EN_CURSO', 'COMPLETADA']);
      for (const op of [historia, edicion]) {
        expect(op.description).toContain('veterinario asignado');
        expect(op.description).toContain('NO_ES_VETERINARIO_ASIGNADO');
        expect(op.description).toContain('HISTORIA_NO_PERMITIDA');
        for (const estado of ESTADOS_CON_HISTORIA) expect(op.description).toContain(estado);
        expect(Object.keys(op.responses[403].content['application/json'].examples)).toEqual(
          expect.arrayContaining(['ROL_NO_PERMITIDO', 'NO_ES_VETERINARIO_ASIGNADO'])
        );
      }
      expect(Object.keys(historia.responses[422].content['application/json'].examples)).toEqual(['HISTORIA_NO_PERMITIDA']);
      expect(Object.keys(edicion.responses[422].content['application/json'].examples)).toEqual([
        'HISTORIA_NO_PERMITIDA',
        'HISTORIA_NO_EDITABLE',
      ]);
      expect(Object.keys(historia.responses[409].content['application/json'].examples)).toEqual(['HISTORIA_YA_EXISTE']);
    });

    it('el CLIENTE solo ve la historia con la cita COMPLETADA y lo que no ve responde 404 (nunca 403)', () => {
      for (const op of [lectura, historial]) {
        expect(op.description).toContain('CLIENTE');
        expect(op.description).toContain('COMPLETADA');
        expect(op.description).toContain('SUPER_ADMIN');
        expect(op.description).toContain('404');
        expect(Object.keys(op.responses[403].content['application/json'].examples)).toEqual([
          'ROL_NO_PERMITIDO',
          'CLINICA_SUSPENDIDA',
        ]);
      }
      expect(lectura.description).toContain('HISTORIA_NO_ENCONTRADA');
      for (const op of [lectura, edicion]) {
        expect(Object.keys(op.responses[404].content['application/json'].examples)).toEqual([
          'CITA_NO_ENCONTRADA',
          'HISTORIA_NO_ENCONTRADA',
        ]);
      }
      expect(Object.keys(historial.responses[404].content['application/json'].examples)).toEqual(['MASCOTA_NO_ENCONTRADA']);
    });

    it('el historial va de la más reciente a la más antigua, sin paginar y con meta.total', () => {
      expect(historial.description).toContain('No hay paginación');
      expect(historial.description).toMatch(/más reciente a la más antigua/);
      const respuesta = historial.responses[200].content['application/json'];
      expect(respuesta.schema.allOf[1].properties.meta).toEqual({ $ref: '#/components/schemas/MetaTotal' });
      const { data, meta } = respuesta.examples.exito.value;
      expect(meta).toEqual({ total: data.length });
      const fechas = data.map((e) => Date.parse(e.cita.fechaHora));
      expect(fechas).toEqual([...fechas].sort((a, b) => b - a));
    });

    it('PUT es un reemplazo, POST rechaza un citaId en el cuerpo y todas llevan el tag «Historia clínica»', () => {
      expect(edicion.description).toMatch(/Reemplazo completo/);
      expect(edicion.description).toContain('null');
      expect(historia.description).toContain('citaId');
      for (const op of todas) expect(op.tags).toEqual(['Historia clínica']);
    });

    it('el spec nunca ofrece la historia al SUPER_ADMIN', () => {
      for (const op of todas) expect(op['x-roles']).not.toContain(ROLES.SUPER_ADMIN);
    });
  });

  it('el catálogo público devuelve solo los campos públicos del servicio', () => {
    expect(ordenar(Object.keys(schemas.ServicioPublico.properties))).toEqual(
      ['descripcion', 'duracionMin', 'etiqueta', 'id', 'nombre', 'nombreIcono', 'precio']
    );
  });
});

// ---------------------------------------------------------------------------------------------
// Helpers del generador (errores.js y utils.js)
// ---------------------------------------------------------------------------------------------

describe('respuestaError', () => {
  it('genera un example por código con la clave igual al error.code', () => {
    const r = respuestaError(409, ['SERVICIO_DUPLICADO', 'HORARIO_NO_DISPONIBLE'], 'Conflicto');
    expect(r.description).toBe('Conflicto');
    const ejemplos = r.content['application/json'].examples;
    expect(Object.keys(ejemplos)).toEqual(['SERVICIO_DUPLICADO', 'HORARIO_NO_DISPONIBLE']);
    expect(ejemplos.SERVICIO_DUPLICADO.value).toEqual({
      success: false,
      message: CATALOGO_ERRORES.SERVICIO_DUPLICADO.mensaje,
      error: { code: 'SERVICIO_DUPLICADO' },
    });
  });

  it('usa una descripción por defecto según el status', () => {
    expect(respuestaError(404, ['NO_ENCONTRADO']).description).toBe('No encontrado');
    expect(respuestaError(415, ['PETICION_INVALIDA']).description).toBe('Tipo de contenido no soportado');
  });

  it('un 400 con solo VALIDATION_ERROR usa ErrorValidacion y con más códigos usa Error', () => {
    const solo = respuestaError(400, ['VALIDATION_ERROR']);
    expect(solo.content['application/json'].schema).toEqual({ $ref: '#/components/schemas/ErrorValidacion' });
    const varios = respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO']);
    expect(varios.content['application/json'].schema).toEqual({ $ref: '#/components/schemas/Error' });
    const otro = respuestaError(404, ['NO_ENCONTRADO']);
    expect(otro.content['application/json'].schema).toEqual({ $ref: '#/components/schemas/Error' });
  });

  it('permite sobrescribir mensaje, resumen y detalles de un código', () => {
    const r = respuestaError(400, ['VALIDATION_ERROR'], 'x', {
      VALIDATION_ERROR: { message: 'Otro mensaje', summary: 'Otro resumen', details: [{ campo: 'a', mensaje: 'b' }] },
    });
    const ejemplo = r.content['application/json'].examples.VALIDATION_ERROR;
    expect(ejemplo.summary).toBe('Otro resumen');
    expect(ejemplo.value.message).toBe('Otro mensaje');
    expect(ejemplo.value.error.details).toEqual([{ campo: 'a', mensaje: 'b' }]);
  });

  it('VALIDATION_ERROR y DUPLICADO llevan details por defecto; los demás no', () => {
    expect(respuestaError(400, ['VALIDATION_ERROR']).content['application/json'].examples.VALIDATION_ERROR.value.error.details).toBeDefined();
    expect(respuestaError(409, ['DUPLICADO']).content['application/json'].examples.DUPLICADO.value.error.details).toBeDefined();
    expect(respuestaError(401, ['TOKEN_INVALIDO']).content['application/json'].examples.TOKEN_INVALIDO.value.error).toEqual({ code: 'TOKEN_INVALIDO' });
  });

  it('falla si no se indican códigos', () => {
    expect(() => respuestaError(400, [])).toThrow(/al menos un código/);
    expect(() => respuestaError(400)).toThrow(/al menos un código/);
  });

  it('falla si el código no está en el catálogo', () => {
    expect(() => respuestaError(400, ['NO_EXISTE'])).toThrow(/NO_EXISTE/);
  });

  it('falla si el código no se emite con ese status', () => {
    expect(() => respuestaError(404, ['SERVICIO_DUPLICADO'])).toThrow(/status 404/);
  });
});

describe('helpers de utils.js', () => {
  it('descripcionRoles: lista los roles o indica "cualquier usuario autenticado"', () => {
    expect(descripcionRoles(['ADMIN_CLINICA'])).toBe('**Roles:** `ADMIN_CLINICA`.');
    expect(descripcionRoles(['ADMIN_CLINICA', 'VETERINARIO'])).toBe('**Roles:** `ADMIN_CLINICA`, `VETERINARIO`.');
    const todos = descripcionRoles(Object.values(ROLES));
    expect(todos.startsWith('**Roles:** cualquier usuario autenticado')).toBe(true);
    for (const rol of Object.values(ROLES)) expect(todos).toContain(rol);
  });

  it('exito: extiende RespuestaExito concretando data y, si se pide, meta', () => {
    expect(exito({ type: 'string' })).toEqual({
      allOf: [
        { $ref: '#/components/schemas/RespuestaExito' },
        { type: 'object', required: ['data'], properties: { data: { type: 'string' } } },
      ],
    });
    const conMeta = exito({ type: 'string' }, { meta: { $ref: '#/components/schemas/MetaCitas' } });
    expect(conMeta.allOf[1].required).toEqual(['data', 'meta']);
    expect(conMeta.allOf[1].properties.meta).toEqual({ $ref: '#/components/schemas/MetaCitas' });
  });

  it('respuestaExito: incluye el ejemplo del sobre y meta solo si se indica', () => {
    const sinMeta = respuestaExito('ok', { type: 'string' }, { data: 'x', message: 'm' });
    expect(sinMeta.content['application/json'].examples.exito.value).toEqual({ success: true, data: 'x', message: 'm' });
    const conMeta = respuestaExito('ok', { type: 'string' }, { data: 'x', message: 'm', meta: { total: 1 } }, { summary: 's' });
    expect(conMeta.content['application/json'].examples.exito.value.meta).toEqual({ total: 1 });
    expect(conMeta.content['application/json'].examples.exito.summary).toBe('s');
  });

  it('cuerpoJson: requestBody obligatorio con descripción opcional', () => {
    const base = cuerpoJson({ type: 'object' }, { a: { summary: 's', value: {} } });
    expect(base.required).toBe(true);
    expect(base.description).toBeUndefined();
    expect(cuerpoJson({ type: 'object' }, {}, { descripcion: 'd' }).description).toBe('d');
  });

  describe('resolverRef', () => {
    const doc = { components: { a: { x: 1 }, b: { $ref: '#/components/a' }, 'c/d': { y: 2 }, loop1: { $ref: '#/components/loop2' }, loop2: { $ref: '#/components/loop1' } } };

    it('devuelve el mismo objeto si no es una referencia', () => {
      const objeto = { type: 'string' };
      expect(resolverRef(doc, objeto)).toBe(objeto);
      expect(resolverRef(doc, undefined)).toBeUndefined();
    });

    it('resuelve referencias (también encadenadas y con ~1 escapado)', () => {
      expect(resolverRef(doc, { $ref: '#/components/a' })).toEqual({ x: 1 });
      expect(resolverRef(doc, { $ref: '#/components/b' })).toEqual({ x: 1 });
      expect(resolverRef(doc, { $ref: '#/components/c~1d' })).toEqual({ y: 2 });
    });

    it('falla con referencias sin resolver o circulares', () => {
      expect(() => resolverRef(doc, { $ref: '#/components/no-existe' })).toThrow(/sin resolver/);
      expect(() => resolverRef(doc, { $ref: '#/nada/de/nada' })).toThrow(/sin resolver/);
      expect(() => resolverRef(doc, { $ref: '#/components/loop1' })).toThrow(/circular/);
    });
  });
});

describe('datos de ejemplo', () => {
  it('los UUID ilustrativos son UUID v4 válidos y distintos entre sí', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const valores = Object.values(IDS);
    for (const id of valores) expect(id).toMatch(uuid);
    expect(new Set(valores).size).toBe(valores.length);
  });

  it('tokenEjemplo tiene forma de JWT (tres partes) pero no es verificable', () => {
    const token = tokenEjemplo({ sub: IDS.cliente, rol: ROLES.CLIENTE, clinicaId: null });
    const partes = token.split('.');
    expect(partes).toHaveLength(3);
    expect(JSON.parse(Buffer.from(partes[0], 'base64url').toString())).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(JSON.parse(Buffer.from(partes[1], 'base64url').toString())).toMatchObject({ sub: IDS.cliente, rol: 'CLIENTE', clinicaId: null });
    expect(partes[2]).toContain('no-valida');
  });
});

// ---------------------------------------------------------------------------------------------
// Chatbot (REST y sección de Socket.io de la descripción general)
// ---------------------------------------------------------------------------------------------

describe('chatbot', () => {
  const schemas = spec.components.schemas;
  const CLAVES = ['GET /chatbot/bienvenida', 'POST /chatbot/mensajes'];
  const ejemplosDe = (op, status) => Object.keys(resolver(op.responses[status]).content['application/json'].examples);

  it('las 2 operaciones usan solo el tag Chatbot, que es el último de la lista, y están abiertas a todos los roles', () => {
    expect(spec.tags[spec.tags.length - 1].name).toBe('Chatbot');
    for (const clave of CLAVES) {
      expect(porClave[clave].op.tags).toEqual(['Chatbot']);
      expect(ordenar(porClave[clave].op['x-roles'])).toEqual(ordenar(Object.values(ROLES)));
      expect(OPERACIONES_PUBLICAS).not.toContain(clave);
    }
  });

  it('RespuestaChatbot: intención = IDS_INTENCION, límites y esquema cerrado', () => {
    const r = schemas.RespuestaChatbot;
    expect(r.additionalProperties).toBe(false);
    expect(ordenar(r.required)).toEqual(ordenar(['intencion', 'texto', 'sugerencias', 'acciones', 'clinica']));
    expect(r.properties.intencion.enum).toEqual([...IDS_INTENCION]);
    expect(r.properties.intencion.enum).toEqual(expect.arrayContaining(['bienvenida', 'no_entendido', 'consejo_medico']));
    expect(r.properties.sugerencias.maxItems).toBe(4);
    expect(r.properties.acciones.maxItems).toBe(3);
    expect(r.properties.acciones.items).toMatchObject({ additionalProperties: false, required: ['etiqueta', 'ruta'] });
    expect(r.properties.acciones.items.properties.ruta.pattern).toBe('^/');
    expect(r.properties.clinica).toMatchObject({ nullable: true, additionalProperties: false, required: ['slug', 'nombre'] });
  });

  it('MensajeChatbot: texto de 1 a 500 y slug con el mismo patrón que el esquema Zod', () => {
    const m = schemas.MensajeChatbot;
    expect(m.properties.texto).toMatchObject({ type: 'string', minLength: 1, maxLength: 500 });
    expect(m.properties.clinicaSlug).toMatchObject({ minLength: 3, maxLength: 80, pattern: SLUG_RE.source });
    expect(m.required).toEqual(['texto']);
  });

  it('GET /chatbot/bienvenida documenta 400, 401, 403 (solo CLINICA_SUSPENDIDA) y 404; no tiene 413 ni 429', () => {
    const { op } = porClave['GET /chatbot/bienvenida'];
    expect(ejemplosDe(op, 404)).toEqual(['CLINICA_NO_ENCONTRADA']);
    expect(ejemplosDe(op, 403)).toEqual(['CLINICA_SUSPENDIDA']);
    expect(ejemplosDe(op, 400)).toEqual(['VALIDATION_ERROR']);
    expect(op.responses[413]).toBeUndefined();
    expect(op.responses[429]).toBeUndefined();
  });

  it('POST /chatbot/mensajes responde 200 y documenta 429 DEMASIADOS_MENSAJES con reintentarEnSeg', () => {
    const { op } = porClave['POST /chatbot/mensajes'];
    expect(op.responses[200]).toBeDefined();
    expect(op.responses[201]).toBeUndefined();
    expect(ejemplosDe(op, 429)).toEqual(['DEMASIADOS_MENSAJES']);
    const ejemplo = resolver(op.responses[429]).content['application/json'].examples.DEMASIADOS_MENSAJES;
    expect(ejemplo.value.error.details).toEqual({ reintentarEnSeg: expect.any(Number) });
    expect(resolver(op.responses[429]).description).toMatch(/mensajes/i);
    expect(CATALOGO_ERRORES.DEMASIADOS_MENSAJES.status).toEqual([429]);
  });

  describe('sección «Chat en tiempo real (Socket.io)» de info.description', () => {
    const d = spec.info.description;
    const seccion = d.slice(d.indexOf('## Chat en tiempo real (Socket.io)'));

    it('existe, es la última sección y menciona la URL del namespace', () => {
      expect(d).toContain('## Chat en tiempo real (Socket.io)');
      expect(seccion.slice(3)).not.toMatch(/\n## /);
      expect(seccion).toContain('/chat');
      expect(seccion).toContain('auth.token');
    });

    it('tabla de eventos con sus direcciones y el ack obligatorio', () => {
      for (const evento of ['chat:bienvenida', 'chat:mensaje', 'chat:escribiendo', 'chat:error']) expect(seccion).toContain(`\`${evento}\``);
      expect(seccion).toMatch(/ack\) obligatoria/);
      expect(seccion).toContain('servidor → cliente');
      expect(seccion).toContain('cliente → servidor');
      expect(seccion).toContain('enRespuestaA');
    });

    it('límites (500 caracteres, 20 mensajes por minuto compartidos con REST, 5 conexiones) y descargo médico', () => {
      expect(seccion).toContain('500 caracteres');
      expect(seccion).toMatch(/20 mensajes por usuario y minuto/);
      expect(seccion).toContain('POST /chatbot/mensajes');
      expect(seccion).toMatch(/5 conexiones simultáneas por usuario/);
      expect(seccion).toMatch(/no da consejos médicos/);
    });

    it('códigos de connect_error y de error del ack', () => {
      for (const code of ['TOKEN_INVALIDO', 'USUARIO_INACTIVO', 'CLINICA_SUSPENDIDA', 'DEMASIADAS_CONEXIONES', 'ERROR_INTERNO']) {
        expect(seccion).toContain(code);
      }
      for (const code of ['VALIDATION_ERROR', 'CLINICA_NO_ENCONTRADA', 'DEMASIADOS_MENSAJES']) expect(seccion).toContain(code);
      expect(seccion).toContain('connect_error');
      expect(seccion).toContain('err.data.code');
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Búsqueda por necesidad, etiquetas y especialidades (fase F2B)
// ---------------------------------------------------------------------------------------------

describe('búsqueda por necesidad, etiquetas y especialidades', () => {
  const { CLAVES_ETIQUETAS } = require('../../src/constants/etiquetas');
  const { catalogoPublico, MAX_ETIQUETAS_ELEGIDAS } = require('../../src/modules/clinicas/busqueda.rules');
  const esquemas = spec.components.schemas;

  describe('GET /public/clinicas/buscar', () => {
    const { op, ruta } = porClave['GET /public/clinicas/buscar'];

    it('es pública, del grupo «Catálogo público», y se declara ANTES de /public/clinicas/{slug}', () => {
      expect(op.security).toEqual([]);
      expect(op.tags).toEqual(['Catálogo público']);
      const rutas = Object.keys(spec.paths);
      expect(rutas.indexOf(ruta)).toBeLessThan(rutas.indexOf('/public/clinicas/{slug}'));
    });

    it('sus 5 parámetros son opcionales (q, etiquetas, lat, lng, radioKm) y reutilizan RadioKmQuery', () => {
      const parametros = parametrosDe(op, 'query');
      expect(parametros.map((p) => p.name)).toEqual(['q', 'etiquetas', 'lat', 'lng', 'radioKm']);
      expect(parametros.every((p) => p.required === false)).toBe(true);
      expect(op.parameters[4]).toEqual({ $ref: '#/components/parameters/RadioKmQuery' });
    });

    it('documenta 200, 400, 500 y 503 (no 401, 403 ni 404) y el 400 usa solo VALIDATION_ERROR', () => {
      expect(Object.keys(op.responses).sort()).toEqual(['200', '400', '500', '503']);
      expect(Object.keys(resolver(op.responses[400]).content['application/json'].examples)).toEqual(['VALIDATION_ERROR']);
    });

    it('la descripción cubre lo importante: sugerencia (no diagnóstico), sinInterpretacion, ubicación y slug reservado', () => {
      for (const texto of ['no un diagnóstico', 'sinInterpretacion', 'distanciaKm', 'Conflicto de rutas', 'buscar', '50 clínicas']) {
        expect(op.description).toContain(texto);
      }
    });

    it('los ejemplos de 200 cubren especialidad, servicio con ubicación y sin interpretación, con la forma de ClinicaBusqueda', () => {
      const ejemplos = resolver(op.responses[200]).content['application/json'].examples;
      expect(Object.keys(ejemplos)).toEqual(['especialidad', 'servicioConUbicacion', 'sinInterpretacion']);
      expect(ejemplos.especialidad.value.data[0].distanciaKm).toBeNull();
      expect(ejemplos.servicioConUbicacion.value.data[0].coincidencias[0].tipo).toBe('SERVICIO');
      expect(ejemplos.sinInterpretacion.value.data).toEqual([]);
      expect(ejemplos.sinInterpretacion.value.meta.sinInterpretacion).toBe(true);
    });

    it('ClinicaBusqueda: solo campos públicos + distanciaKm (nullable) + coincidencias + relevancia, sin coordenadas ni estado', () => {
      const s = esquemas.ClinicaBusqueda;
      expect(s.additionalProperties).toBe(false);
      expect(ordenar(Object.keys(s.properties))).toEqual(
        ordenar([
          'id', 'nombre', 'slug', 'direccion', 'telefono', 'logoUrl', 'logoArchivoUrl', 'plantilla', 'colorPrimario', 'colorSecundario',
          'distanciaKm', 'coincidencias', 'relevancia',
        ])
      );
      expect(s.properties.distanciaKm.nullable).toBe(true);
      expect(ordenar(s.required)).toEqual(ordenar(Object.keys(s.properties)));
      for (const prohibido of ['latitud', 'longitud', 'estado', 'createdAt']) expect(s.properties).not.toHaveProperty(prohibido);
    });

    it('Coincidencia y MetaBusqueda describen el contrato de la respuesta', () => {
      expect(esquemas.Coincidencia.properties.tipo.enum).toEqual(['ESPECIALIDAD', 'SERVICIO']);
      expect(esquemas.Coincidencia.required).toEqual(['tipo', 'etiqueta', 'texto']); // `servicio` solo en las de servicio
      expect(esquemas.Coincidencia.properties.servicio.required).toEqual(['id', 'nombre']);
      expect(esquemas.MetaBusqueda.required).toEqual(['total', 'limite', 'interpretacion', 'sinInterpretacion']);
      expect(esquemas.MetaBusqueda.properties.limite.description).toContain(String(LIMITE_CERCANAS));
      expect(esquemas.EtiquetaInterpretada.required).toEqual(['clave', 'nombre']);
    });
  });

  describe('GET /public/etiquetas', () => {
    const { op } = porClave['GET /public/etiquetas'];

    it('es pública, sin parámetros, y el ejemplo es el catálogo público real (sin raíces ni frases)', () => {
      expect(op.security).toEqual([]);
      expect(op.parameters).toBeUndefined();
      const ejemplo = resolver(op.responses[200]).content['application/json'].examples.exito.value;
      expect(ejemplo.data).toEqual(catalogoPublico());
      expect(JSON.stringify(ejemplo)).not.toContain('raices');
      expect(JSON.stringify(ejemplo)).not.toContain('frases');
    });

    it('Etiqueta: exactamente clave, nombre e icono (cerrada) y la clave es el enum del catálogo', () => {
      expect(esquemas.Etiqueta.additionalProperties).toBe(false);
      expect(Object.keys(esquemas.Etiqueta.properties)).toEqual(['clave', 'nombre', 'icono']);
      expect(esquemas.Etiqueta.properties.icono).toEqual({ $ref: '#/components/schemas/NombreIcono' });
      expect(esquemas.EtiquetaClave.enum).toEqual(CLAVES_ETIQUETAS);
    });
  });

  describe('PUT /clinicas/mia/especialidades', () => {
    const { op } = porClave['PUT /clinicas/mia/especialidades'];

    it('solo ADMIN_CLINICA; documenta 200, 400, 401, 403, 413, 500 y 503 (el id no viaja: no hay 404)', () => {
      expect(op['x-roles']).toEqual([ROLES.ADMIN_CLINICA]);
      expect(Object.keys(op.responses).sort()).toEqual(['200', '400', '401', '403', '413', '500', '503']);
    });

    it('el cuerpo es el conjunto completo (reemplaza) con máx. 5 claves sin repetir, y los ejemplos incluyen quitarlas todas', () => {
      const cuerpo = esquemas.ClinicaEspecialidades;
      expect(cuerpo.required).toEqual(['etiquetas']);
      expect(cuerpo.properties.etiquetas).toMatchObject({ type: 'array', maxItems: MAX_ETIQUETAS_ELEGIDAS, uniqueItems: true });
      expect(Object.keys(op.requestBody.content['application/json'].examples)).toEqual(['definir', 'quitarTodas']);
      expect(op.description).toContain('Reemplaza el conjunto completo');
    });
  });

  describe('especialidades en las respuestas de clínica', () => {
    it('ClinicaMia y ClinicaFicha las exigen; Clinica (SUPER_ADMIN), ClinicaPublica, ClinicaCercana y ClinicaBusqueda no las llevan', () => {
      expect(esquemas.ClinicaMia.required).toContain('especialidades');
      expect(esquemas.ClinicaFicha.required).toContain('especialidades');
      for (const nombre of ['Clinica', 'ClinicaPublica', 'ClinicaCercana', 'ClinicaBusqueda']) {
        expect([nombre, Object.keys(esquemas[nombre].properties).includes('especialidades')]).toEqual([nombre, false]);
      }
    });

    it('GET /clinicas/mia y PUT /clinicas/mia/marca devuelven ClinicaMia; la ficha por slug, ClinicaFicha', () => {
      const datos = (clave, status) => resolver(porClave[clave].op.responses[status]).content['application/json'].schema.allOf[1].properties.data;
      expect(datos('GET /clinicas/mia', 200)).toEqual({ $ref: '#/components/schemas/ClinicaMia' });
      expect(datos('PUT /clinicas/mia/marca', 200)).toEqual({ $ref: '#/components/schemas/ClinicaMia' });
      expect(datos('GET /public/clinicas/{slug}', 200)).toEqual({ $ref: '#/components/schemas/ClinicaFicha' });
      expect(datos('GET /clinicas', 200).items).toEqual({ $ref: '#/components/schemas/Clinica' });
    });
  });

  describe('etiqueta en los servicios', () => {
    it('Servicio, ServicioPublico, ServicioCrear y ServicioActualizar la declaran (nullable, con null en el enum de OpenAPI 3.0)', () => {
      for (const nombre of ['Servicio', 'ServicioPublico', 'ServicioCrear', 'ServicioActualizar']) {
        const etiqueta = esquemas[nombre].properties.etiqueta;
        expect(etiqueta.nullable).toBe(true);
        expect(etiqueta.enum).toEqual([...CLAVES_ETIQUETAS, null]);
      }
    });

    it('en las respuestas es obligatoria (siempre viaja, null si no tiene) y en las peticiones es opcional', () => {
      expect(esquemas.Servicio.required).toContain('etiqueta');
      expect(esquemas.ServicioPublico.required).toContain('etiqueta');
      expect(esquemas.ServicioCrear.required).not.toContain('etiqueta');
      expect(esquemas.ServicioActualizar.required).not.toContain('etiqueta');
    });
  });

  it('«buscar» y «etiquetas» son slugs reservados y el catálogo de errores los menciona', () => {
    expect(SLUGS_RESERVADOS).toEqual(expect.arrayContaining(['buscar', 'etiquetas']));
    expect(CATALOGO_ERRORES.SLUG_RESERVADO.cuando).toContain('buscar');
    expect(CATALOGO_ERRORES.SLUG_RESERVADO.cuando).toContain('etiquetas');
    expect(porClave['POST /clinicas'].op.description).toContain('`buscar`, `etiquetas`');
  });
});

// ---------------------------------------------------------------------------------------------
// Logo (subida y descarga), plantilla de la ficha y errores de archivos (F2C)
// ---------------------------------------------------------------------------------------------

describe('logo de la clínica y plantilla de la ficha', () => {
  const { schemas: esquemas } = spec.components;
  const { PLANTILLA_FICHA } = require('../../src/constants/estados');
  const { MAX_BYTES_LOGO } = require('../../src/middlewares/subirArchivo');

  describe('esquemas de clínica: logoArchivoUrl y plantilla', () => {
    const CON_CAMPOS = ['Clinica', 'ClinicaMia', 'ClinicaPublica', 'ClinicaFicha', 'ClinicaCercana', 'ClinicaBusqueda'];

    it.each(CON_CAMPOS)('%s declara logoArchivoUrl (nullable, con patrón) y plantilla (ref al enum) y los exige', (nombre) => {
      const { properties, required } = esquemas[nombre];
      expect(properties.logoArchivoUrl).toMatchObject({ type: 'string', nullable: true });
      expect(properties.logoArchivoUrl.pattern).toBe('^/public/clinicas/[0-9a-f-]{36}/logo\\?v=[0-9a-f]{8}$');
      expect(properties.plantilla).toEqual({ $ref: '#/components/schemas/PlantillaFicha' });
      expect(required).toEqual(expect.arrayContaining(['logoArchivoUrl', 'plantilla']));
    });

    it.each(CON_CAMPOS)('%s NO expone logoClave', (nombre) => {
      expect(esquemas[nombre].properties).not.toHaveProperty('logoClave');
    });

    it('PlantillaFicha es el enum de PLANTILLA_FICHA (CLASICA, EDITORIAL, MOSAICO)', () => {
      expect(esquemas.PlantillaFicha.enum).toEqual(Object.values(PLANTILLA_FICHA));
      expect(esquemas.PlantillaFicha.enum).toEqual(['CLASICA', 'EDITORIAL', 'MOSAICO']);
    });

    it('el patrón de logoArchivoUrl acepta la ruta real y rechaza cualquier otra cosa', () => {
      const patron = new RegExp(esquemas.ClinicaMia.properties.logoArchivoUrl.pattern);
      const id = '5b0f7c1e-2a64-4d3b-9a8e-7c1d2e3f4a50';
      expect(patron.test(`/public/clinicas/${id}/logo?v=0a1b2c3d`)).toBe(true);
      expect(patron.test(`/public/clinicas/${id}/logo`)).toBe(false);
      expect(patron.test(`/public/clinicas/${id}/logo?v=zzzzzzzz`)).toBe(false);
      expect(patron.test(`/uploads/logos/${id}.png`)).toBe(false);
    });

    it('ClinicaMarca acepta plantilla (opcional, mismo enum) y su descripción dice que logoUrl borra el logo subido', () => {
      expect(esquemas.ClinicaMarca.properties.plantilla).toEqual({ $ref: '#/components/schemas/PlantillaFicha' });
      expect(esquemas.ClinicaMarca.required).toBeUndefined();
      expect(esquemas.ClinicaMarca.description).toContain('BORRA el logo subido');
      expect(porClave['PUT /clinicas/mia/marca'].op.description).toContain('excluyentes');
    });
  });

  describe('POST /clinicas/mia/logo', () => {
    const { op } = porClave['POST /clinicas/mia/logo'];

    it('solo ADMIN_CLINICA, multipart/form-data con el campo binario `logo` obligatorio y encoding de imágenes', () => {
      expect(op['x-roles']).toEqual([ROLES.ADMIN_CLINICA]);
      const multipart = op.requestBody.content['multipart/form-data'];
      expect(Object.keys(op.requestBody.content)).toEqual(['multipart/form-data']);
      expect(resolver(multipart.schema)).toMatchObject({ required: ['logo'], properties: { logo: { type: 'string', format: 'binary' } } });
      expect(multipart.encoding.logo.contentType).toBe('image/png, image/jpeg, image/webp');
    });

    it('describe el límite de 1 MiB, los magic bytes, la exclusión con logoUrl y el reemplazo', () => {
      expect(MAX_BYTES_LOGO).toBe(1024 * 1024);
      for (const texto of ['1 MiB', 'magic bytes', 'ARCHIVO_DEMASIADO_GRANDE', 'TIPO_ARCHIVO_NO_PERMITIDO', 'excluyentes', 'Reemplazo']) {
        expect(op.description).toContain(texto);
      }
    });

    it('documenta 200 (ClinicaMia con logoArchivoUrl), 400, 401, 403, 404, 413, 415, 500 y 503', () => {
      expect(Object.keys(op.responses).sort()).toEqual(['200', '400', '401', '403', '404', '413', '415', '500', '503']);
      const ejemplo = resolver(op.responses[200]).content['application/json'].examples.exito.value;
      expect(ejemplo.data.logoArchivoUrl).toMatch(new RegExp(esquemas.ClinicaMia.properties.logoArchivoUrl.pattern));
      expect(ejemplo.data.logoUrl).toBeNull();
      expect(ejemplo.message).toBe('Logo actualizado');
    });

    it('separa los errores de archivo (400/413/415) de los de JSON: ARCHIVO_DEMASIADO_GRANDE y PAYLOAD_DEMASIADO_GRANDE', () => {
      const codigos = (status) => Object.keys(resolver(op.responses[status]).content['application/json'].examples);
      expect(codigos(400)).toEqual(['ARCHIVO_REQUERIDO', 'VALIDATION_ERROR', 'JSON_INVALIDO']);
      expect(codigos(413)).toEqual(['ARCHIVO_DEMASIADO_GRANDE', 'PAYLOAD_DEMASIADO_GRANDE']);
      expect(codigos(415)).toEqual(['TIPO_ARCHIVO_NO_PERMITIDO']);
      // El 413 de los demás cuerpos JSON sigue siendo solo PAYLOAD_DEMASIADO_GRANDE (100 kb)
      expect(Object.keys(resolver(porClave['PUT /clinicas/mia/marca'].op.responses[413]).content['application/json'].examples)).toEqual([
        'PAYLOAD_DEMASIADO_GRANDE',
      ]);
    });
  });

  describe('DELETE /clinicas/mia/logo', () => {
    const { op } = porClave['DELETE /clinicas/mia/logo'];

    it('solo ADMIN_CLINICA, sin cuerpo, idempotente (200 sin 404 por "no tenía logo") y devuelve ClinicaMia', () => {
      expect(op['x-roles']).toEqual([ROLES.ADMIN_CLINICA]);
      expect(op.requestBody).toBeUndefined();
      expect(op.description).toContain('idempotente');
      expect(Object.keys(op.responses).sort()).toEqual(['200', '401', '403', '404', '500', '503']);
      const ejemplo = resolver(op.responses[200]).content['application/json'].examples.exito.value;
      expect(ejemplo.data.logoArchivoUrl).toBeNull();
      expect(ejemplo.message).toBe('Logo eliminado');
    });
  });

  describe('GET /public/clinicas/{clinicaId}/logo', () => {
    const { op } = porClave['GET /public/clinicas/{clinicaId}/logo'];

    it('es pública (security [], sin x-roles) y está en OPERACIONES_PUBLICAS', () => {
      expect(op.security).toEqual([]);
      expect(op['x-roles']).toBeUndefined();
      expect(OPERACIONES_PUBLICAS).toContain('GET /public/clinicas/{clinicaId}/logo');
      expect(op.parameters).toEqual([{ $ref: '#/components/parameters/ClinicaIdPath' }]);
    });

    it('200 documenta image/png, image/jpeg e image/webp (binario, no JSON) y las 5 cabeceras de seguridad y caché', () => {
      const ok = resolver(op.responses[200]);
      expect(Object.keys(ok.content)).toEqual(['image/png', 'image/jpeg', 'image/webp']);
      for (const contenido of Object.values(ok.content)) expect(contenido.schema).toEqual({ type: 'string', format: 'binary' });
      expect(ok.content).not.toHaveProperty('application/json');
      expect(Object.keys(ok.headers)).toEqual([
        'X-Content-Type-Options',
        'Content-Security-Policy',
        'Content-Disposition',
        'Cache-Control',
        'Cross-Origin-Resource-Policy',
      ]);
      expect(ok.headers['X-Content-Type-Options'].schema.enum).toEqual(['nosniff']);
      expect(ok.headers['Cross-Origin-Resource-Policy'].schema.enum).toEqual(['cross-origin']);
      expect(ok.headers['Cache-Control'].schema.example).toBe('public, max-age=31536000, immutable');
      expect(ok.headers['Content-Security-Policy'].schema.example).toBe("default-src 'none'; sandbox");
    });

    it('404 es LOGO_NO_ENCONTRADO (JSON), 400 VALIDATION_ERROR y los errores del servidor', () => {
      expect(Object.keys(resolver(op.responses[404]).content['application/json'].examples)).toEqual(['LOGO_NO_ENCONTRADO']);
      expect(Object.keys(resolver(op.responses[400]).content['application/json'].examples)).toEqual(['VALIDATION_ERROR']);
      expect(Object.keys(op.responses).sort()).toEqual(['200', '400', '404', '500', '503']);
    });

    it('solo clínicas activas y logo por archivo: la descripción lo explica', () => {
      expect(op.description).toContain('activas');
      expect(op.description).toContain('LOGO_NO_ENCONTRADO');
      expect(op.description).toContain('público (no requiere token)');
    });
  });

  describe('catálogo de errores', () => {
    it.each([
      ['ARCHIVO_REQUERIDO', [400]],
      ['ARCHIVO_DEMASIADO_GRANDE', [413]],
      ['TIPO_ARCHIVO_NO_PERMITIDO', [415]],
      ['LOGO_NO_ENCONTRADO', [404]],
    ])('%s está en el catálogo con su status', (codigo, status) => {
      expect(CATALOGO_ERRORES[codigo].status).toEqual(status);
      expect(spec.components.schemas.Error.properties.error.properties.code.enum).toContain(codigo);
    });

    it('PAYLOAD_DEMASIADO_GRANDE sigue siendo solo el límite JSON de 100 kb (la subida tiene su propio código)', () => {
      expect(CATALOGO_ERRORES.PAYLOAD_DEMASIADO_GRANDE.status).toEqual([413]);
      expect(CATALOGO_ERRORES.PAYLOAD_DEMASIADO_GRANDE.cuando).toContain('100 kb');
      expect(CATALOGO_ERRORES.PAYLOAD_DEMASIADO_GRANDE.cuando).toContain('ARCHIVO_DEMASIADO_GRANDE');
      expect(CATALOGO_ERRORES.ARCHIVO_DEMASIADO_GRANDE.cuando).not.toContain('JSON');
    });
  });

  it('con el contenido del inicio, las reseñas y la plataforma hay 123 operaciones en total y 28 públicas', () => {
    expect(operaciones).toHaveLength(123);
    expect(OPERACIONES_PUBLICAS).toHaveLength(28);
    expect(Object.keys(spec.paths)).toEqual(expect.arrayContaining(['/clinicas/mia/logo', '/public/clinicas/{clinicaId}/logo']));
  });
});
