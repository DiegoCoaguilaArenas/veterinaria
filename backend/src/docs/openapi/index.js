'use strict';

/**
 * Especificación OpenAPI 3.0.3 de la API Clinipet.
 *
 * `crearEspecificacion` es PURA: no lee variables de entorno ni toca Prisma/Express, así que se
 * puede probar y reutilizar sin arrancar nada. La URL del servidor la decide quien llama
 * (src/docs/docs.routes.js le pasa env.DOCS_SERVER_URL).
 *
 * El spec se escribe a mano por módulos (rutas/*.js) pero importa de src/constants/* y de
 * cita.rules.js todo lo que puede cambiar (roles, iconos, estados, transiciones, límites), y la
 * deriva se detecta con tests (tests/unit/openapi.test.js).
 */

const { info, tags } = require('./info');
const { securitySchemes, schemas, parameters, responses } = require('./componentes');
const sistema = require('./rutas/sistema');
const auth = require('./rutas/auth');
const clinicas = require('./rutas/clinicas');
const servicios = require('./rutas/servicios');
const publico = require('./rutas/publico');
const mascotas = require('./rutas/mascotas');
const citas = require('./rutas/citas');
const pacientes = require('./rutas/pacientes');
const productos = require('./rutas/productos');
const pedidos = require('./rutas/pedidos');
const adopciones = require('./rutas/adopciones');
const solicitudesAdopcion = require('./rutas/solicitudesAdopcion');
const favoritos = require('./rutas/favoritos');
const disponibilidad = require('./rutas/disponibilidad');
const recomendaciones = require('./rutas/recomendaciones');
const fichaInformativa = require('./rutas/fichaInformativa');
const inicio = require('./rutas/inicio');
const resenas = require('./rutas/resenas');
const plataforma = require('./rutas/plataforma');
const veterinarios = require('./rutas/veterinarios');
const historias = require('./rutas/historias');
const chatbot = require('./rutas/chatbot');

/**
 * Operaciones públicas (las únicas con `security: []`): no exigen token.
 * Formato "MÉTODO /ruta" con la ruta tal como figura en `paths` (relativa a servers[0]).
 */
const OPERACIONES_PUBLICAS = Object.freeze([
  'GET /health',
  'POST /auth/register',
  'POST /auth/login',
  'GET /public/clinicas',
  'GET /public/recomendaciones',
  'GET /public/productos',
  'GET /public/productos/{id}',
  'GET /public/clinicas/cercanas',
  'GET /public/clinicas/buscar',
  'GET /public/etiquetas',
  'GET /public/clinicas/{slug}',
  'GET /public/clinicas/{clinicaId}/servicios',
  'GET /public/clinicas/{clinicaId}/veterinarios',
  'GET /public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad',
  'GET /public/clinicas/{clinicaId}/recomendaciones',
  'GET /public/clinicas/{clinicaId}/ficha-informativa',
  'GET /public/banners',
  'GET /public/clinicas/destacadas',
  'GET /public/clinicas/{clinicaId}/resenas',
  'GET /public/clinicas/populares',
  'GET /public/invitaciones/{token}',
  'POST /public/invitaciones/{token}/aceptar',
  'GET /public/clinicas/{clinicaId}/logo',
  'GET /public/clinicas/{clinicaId}/productos',
  'GET /public/clinicas/{clinicaId}/productos/{id}/imagen',
  'GET /public/adopciones',
  'GET /public/adopciones/{id}',
  'GET /public/adopciones/{id}/fotos/{fotoId}',
]);

/**
 * Construye el documento OpenAPI. Cada llamada devuelve un objeto NUEVO e independiente (se clona
 * al final), de modo que quien lo reciba puede mutarlo sin afectar a otras llamadas.
 *
 * @param {{ serverUrl?: string }} [opciones]  serverUrl: URL de servers[0] ('/api' por defecto).
 * @returns {object} Documento OpenAPI listo para serializar a JSON.
 */
function crearEspecificacion({ serverUrl = '/api' } = {}) {
  const spec = {
    openapi: '3.0.3',
    info,
    servers: [{ url: serverUrl, description: 'Servidor actual' }],
    tags,
    // Por defecto toda operación exige el token; las públicas lo anulan con `security: []`.
    security: [{ bearerAuth: [] }],
    paths: {
      ...sistema,
      ...auth,
      ...clinicas,
      ...veterinarios,
      ...servicios,
      ...publico,
      ...mascotas,
      ...citas,
      ...pacientes,
      ...productos,
      ...pedidos,
      ...adopciones,
      ...solicitudesAdopcion,
      ...favoritos,
      ...disponibilidad,
      ...recomendaciones,
      ...fichaInformativa,
      ...inicio,
      ...resenas,
      ...plataforma,
      ...historias,
      ...chatbot,
    },
    components: { securitySchemes, schemas, parameters, responses },
  };
  return structuredClone(spec);
}

module.exports = { crearEspecificacion, OPERACIONES_PUBLICAS };
