'use strict';

/**
 * Lista las rutas REALES registradas en una app de Express, para compararlas con lo que documenta
 * el spec OpenAPI (tests/integration/docs.test.js).
 *
 *   listarRutas(app)
 *     -> [{ metodo: 'GET', ruta: '/api/servicios/:id' }, { metodo: 'POST', ruta: '/api/citas' }, ...]
 *   normalizarRuta('/api/servicios/:id')
 *     -> '/servicios/{id}'      (forma de las claves de `paths` del spec, relativa a servers[0] = /api)
 *
 * ATENCIÓN: depende de INTERNOS de Express 4 (no son API pública y pueden cambiar sin aviso):
 *   - `app._router.stack` (en Express 5 el router se llama `app.router`),
 *   - `layer.route` (con `route.path` y `route.methods`) para las rutas,
 *   - `layer.name === 'router'` y `layer.handle.stack` para los sub-routers montados con `use`,
 *   - `layer.regexp` y `layer.keys` (path-to-regexp 0.1.x) para reconstruir el prefijo de montaje.
 * Si una actualización de Express cambia esa estructura, este módulo lanza un error explícito en vez
 * de devolver una lista incompleta, y el guardián `toHaveLength(17)` de docs.test.js avisa.
 *
 * Un `route.all(...)` solo marca `methods._all` y se ignora (no es un método HTTP concreto); en cambio
 * `app.all(...)` / `router.all(...)` registran un route por cada método HTTP y se listarían todos. La
 * API actual no usa ninguno de los dos.
 *
 * No se listan las rutas de la propia documentación (/api/docs, /api/docs/... y /api/docs.json):
 * el spec no se documenta a sí mismo.
 */

// Rutas de la documentación (no forman parte de la API de negocio).
const RUTA_DE_DOCS = /^\/api\/docs(?:[./]|$)/;
// Página de bienvenida (GET /): vive fuera de /api y no se documenta en el spec.
const RUTA_RAIZ = /^\/$/;

// Cola con la que path-to-regexp 0.1.x termina el regexp de un `use` (no estricto): `\/?(?=\/|$)`.
const COLA_DE_MONTAJE = /\\?\/\?\(\?=\\?\/\|\$\)$/;

// Un parámetro `:nombre` se compila a `(?:\/([^/]+?))` (precedido de barra) o `(?:([^/]+?))` (pegado a
// texto). V8 escribe `\/` fuera de una clase de caracteres y `/` dentro de ella; se aceptan ambas.
const PARAMETRO_COMPILADO = /\(\?:(\\?\/)?\(\[\^\\?\/\]\+\?\)\)/g;

// Si tras sustituir los parámetros queda alguna construcción de regexp, no se sabe interpretarla.
const CONSTRUCCION_DESCONOCIDA = /[\\^$*+?()[\]{}|]/;

/**
 * Prefijo de URL con el que se montó un sub-router, reconstruido desde `layer.regexp`.
 * Ej.: `^\/public\/clinicas(?:\/([^/]+?))\/servicios\/?(?=\/|$)` con keys [clinicaId]
 *      -> '/public/clinicas/:clinicaId/servicios'
 */
function prefijoDeMontaje(capa) {
  const { regexp, keys = [] } = capa;
  if (regexp && regexp.fast_slash) return ''; // app.use(fn) / app.use('/', fn)

  let fuente = regexp.source.replace(/^\^/, '').replace(COLA_DE_MONTAJE, '');

  let usadas = 0;
  fuente = fuente.replace(PARAMETRO_COMPILADO, (_coincidencia, barra) => {
    const clave = keys[usadas];
    if (!clave) throw new Error(`rutasExpress: el regexp de montaje tiene más parámetros que layer.keys: ${regexp}`);
    usadas += 1;
    return `${barra ? '/' : ''}:${clave.name}`;
  });
  if (usadas !== keys.length) {
    throw new Error(`rutasExpress: no se encontraron todos los parámetros (${keys.length}) en el regexp de montaje: ${regexp}`);
  }

  fuente = fuente.replace(/\\\//g, '/');
  if (CONSTRUCCION_DESCONOCIDA.test(fuente)) {
    throw new Error(`rutasExpress: regexp de montaje no soportado (¿cambió Express?): ${regexp}`);
  }
  return fuente;
}

/** Une el prefijo de montaje con la ruta de una `route`; '/' dentro de un montaje es el propio prefijo. */
function unir(prefijo, ruta) {
  const unida = prefijo + (ruta === '/' ? '' : ruta);
  return unida === '' ? '/' : unida;
}

function recorrer(pila, prefijo, acumulado) {
  for (const capa of pila) {
    if (capa.route) {
      const caminos = [].concat(capa.route.path);
      for (const camino of caminos) {
        if (typeof camino !== 'string') {
          throw new Error(`rutasExpress: ruta no soportada (solo se admiten rutas de texto): ${String(camino)}`);
        }
        for (const [metodo, activo] of Object.entries(capa.route.methods)) {
          if (!activo || metodo === '_all') continue; // app.all(...) no es un método HTTP concreto
          acumulado.push({ metodo: metodo.toUpperCase(), ruta: unir(prefijo, camino) });
        }
      }
    } else if (capa.name === 'router' && capa.handle && Array.isArray(capa.handle.stack)) {
      recorrer(capa.handle.stack, prefijo + prefijoDeMontaje(capa), acumulado);
    }
  }
}

/**
 * Todas las rutas (método + ruta completa) de la app, en orden de registro y sin /api/docs*.
 *
 * @param {import('express').Express} app
 * @returns {{ metodo: string, ruta: string }[]}  metodo en mayúsculas; ruta con `:param` (ej. '/api/citas/:id').
 */
function listarRutas(app) {
  if (!app || !app._router || !Array.isArray(app._router.stack)) {
    throw new Error('rutasExpress: la app no tiene `_router.stack` (este helper solo soporta Express 4)');
  }
  const rutas = [];
  recorrer(app._router.stack, '', rutas);
  return rutas.filter(({ ruta }) => !RUTA_DE_DOCS.test(ruta) && !RUTA_RAIZ.test(ruta));
}

/**
 * Convierte una ruta de Express a la forma de las claves de `paths` del spec: sin el prefijo /api
 * (el spec es relativo a servers[0] = /api) y con `{param}` en lugar de `:param`.
 *   '/api/servicios/:id/estado' -> '/servicios/{id}/estado'      '/api/health' -> '/health'
 */
function normalizarRuta(ruta) {
  const sinPrefijo = ruta.replace(/^\/api(?=\/|$)/, '') || '/';
  return sinPrefijo.replace(/:(\w+)/g, '{$1}');
}

module.exports = { listarRutas, normalizarRuta };
