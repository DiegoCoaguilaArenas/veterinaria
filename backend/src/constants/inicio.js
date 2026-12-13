'use strict';

// Contenido de la portada de inicio: estilos de banner, límites y lista de clínicas destacadas.

const ESTILO_BANNER = Object.freeze({ PRIMARIO: 'PRIMARIO', ACENTO: 'ACENTO', NEUTRO: 'NEUTRO' });

const BANNER_TITULO_MAX = 80;
const BANNER_TEXTO_MAX = 200;
const BANNER_BOTON_MAX = 30;
const BANNER_ENLACE_MAX = 255;
const BANNER_ORDEN_MAX = 999;
/** Banners que se muestran a la vez en el inicio. */
const BANNERS_PUBLICOS_MAX = 10;

/** Clínicas que se pueden fijar a mano en el inicio. */
const DESTACADAS_MAX = 8;
const DESTACADAS_PUBLICAS_DEFECTO = 6;

module.exports = {
  ESTILO_BANNER,
  BANNER_TITULO_MAX,
  BANNER_TEXTO_MAX,
  BANNER_BOTON_MAX,
  BANNER_ENLACE_MAX,
  BANNER_ORDEN_MAX,
  BANNERS_PUBLICOS_MAX,
  DESTACADAS_MAX,
  DESTACADAS_PUBLICAS_DEFECTO,
};
