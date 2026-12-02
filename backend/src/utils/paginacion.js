'use strict';

const { z } = require('zod');

// Paginación común de los listados nuevos (tienda y adopción): ?pagina=1&limite=12 y `meta` en la respuesta.

const LIMITE_POR_DEFECTO = 12;
const LIMITE_MAXIMO = 50;
const PAGINA_MAXIMA = 10000;

// z.coerce.number: la query llega como texto ("2"). Un valor no numérico o fuera de rango responde 400.
const paginaQuery = z.coerce.number().int().min(1).max(PAGINA_MAXIMA).default(1);
const limiteQuery = z.coerce.number().int().min(1).max(LIMITE_MAXIMO).default(LIMITE_POR_DEFECTO);

/** Campos de paginación para mezclar en el esquema Zod de la query de un listado. */
const camposPaginacion = () => ({ pagina: paginaQuery, limite: limiteQuery });

/** Desplazamiento y tamaño para Prisma (`skip`, `take`). */
function paginar({ pagina = 1, limite = LIMITE_POR_DEFECTO } = {}) {
  return { skip: (pagina - 1) * limite, take: limite };
}

/** `meta` de la respuesta: total de filas, página y límite pedidos y número de páginas (mínimo 1). */
function metaPaginacion(total, { pagina = 1, limite = LIMITE_POR_DEFECTO } = {}) {
  return { total, pagina, limite, paginas: Math.max(1, Math.ceil(total / limite)) };
}

module.exports = { LIMITE_POR_DEFECTO, LIMITE_MAXIMO, PAGINA_MAXIMA, camposPaginacion, paginar, metaPaginacion };
