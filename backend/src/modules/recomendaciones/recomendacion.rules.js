'use strict';

// Reglas puras del módulo recomendaciones (sin acceso a BD): permisos de edición y serialización.

const { ROLES } = require('../../constants/roles');
const { ESPECIES_ADOPCION } = require('../../constants/especies');
const { NOMBRE_CATEGORIA_RECOMENDACION } = require('../../constants/recomendaciones');

// Texto plano: se rechaza lo que parezca una etiqueta HTML (<b>, </p>, <script ...>). La interfaz además escapa todo.
const ETIQUETA_HTML = /<\/?[a-zA-Z!][^>]*>/;

/** ¿El texto contiene algo que parece una etiqueta HTML? */
const contieneHtml = (texto) => ETIQUETA_HTML.test(String(texto ?? ''));

/**
 * ¿Puede este usuario del personal editar o borrar la recomendación? El ADMIN_CLINICA, cualquiera de su clínica; el
 * VETERINARIO, solo las que escribió él. (La pertenencia a la clínica ya se comprobó al buscarla.)
 */
function puedeModificar(usuario, recomendacion) {
  if (usuario.rol === ROLES.ADMIN_CLINICA) return true;
  return usuario.rol === ROLES.VETERINARIO && recomendacion.autorId === usuario.id;
}

const nombreEspecie = (clave) => ESPECIES_ADOPCION[clave] ?? clave;

/** Vista del PERSONAL: con el autor, `esMia` y `puedeModificar` (para pintar o esconder los botones). */
function serializarRecomendacion(recomendacion, usuario) {
  return {
    id: recomendacion.id,
    especie: recomendacion.especie,
    especieNombre: nombreEspecie(recomendacion.especie),
    categoria: recomendacion.categoria,
    categoriaNombre: NOMBRE_CATEGORIA_RECOMENDACION[recomendacion.categoria],
    titulo: recomendacion.titulo,
    contenido: recomendacion.contenido,
    activa: recomendacion.activa,
    autor: recomendacion.autor ? { id: recomendacion.autor.id, nombre: recomendacion.autor.nombre } : null,
    esMia: recomendacion.autorId === usuario.id,
    puedeModificar: puedeModificar(usuario, recomendacion),
    createdAt: recomendacion.createdAt,
    updatedAt: recomendacion.updatedAt,
  };
}

/** Vista PÚBLICA: sin autor, sin estado y sin la clínica (privacidad del personal). */
function serializarRecomendacionPublica(recomendacion) {
  return {
    id: recomendacion.id,
    especie: recomendacion.especie,
    especieNombre: nombreEspecie(recomendacion.especie),
    categoria: recomendacion.categoria,
    categoriaNombre: NOMBRE_CATEGORIA_RECOMENDACION[recomendacion.categoria],
    titulo: recomendacion.titulo,
    contenido: recomendacion.contenido,
    updatedAt: recomendacion.updatedAt,
  };
}

module.exports = { contieneHtml, puedeModificar, serializarRecomendacion, serializarRecomendacionPublica };
