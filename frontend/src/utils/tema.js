/*
 * Utilidades de la marca blanca.
 * Las funciones de color son puras (se pueden probar sin DOM); `aplicarTema` es la única
 * que toca el documento y devuelve una función para deshacer sus cambios.
 */

/**
 * "#0f766e" (o "#0f7") -> "15 118 110". Devuelve null si el valor no es un hex válido.
 * El formato "r g b" es el que espera Tailwind en `rgb(var(--color-primary) / <alpha-value>)`.
 */
export function hexToRgbChannels(hex) {
  if (typeof hex !== 'string') return null;
  let limpio = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(limpio)) {
    limpio = limpio
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-f]{6}$/i.test(limpio)) return null;
  const n = parseInt(limpio, 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

const TEXTO_CLARO = '255 255 255';
const TEXTO_OSCURO = '17 24 39'; // gray-900

/** Elige blanco u oscuro para texto sobre `canales` ("r g b") según la luminancia relativa (WCAG). */
export function colorContraste(canales) {
  const partes = String(canales).split(' ').map(Number);
  if (partes.length !== 3 || partes.some((n) => Number.isNaN(n))) return TEXTO_CLARO;
  const [r, g, b] = partes.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminancia = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminancia > 0.2 ? TEXTO_OSCURO : TEXTO_CLARO;
}

/** Solo http(s): el logo lo escribe el admin de la clínica, no se debe confiar en el esquema. */
export function urlHttpSegura(valor) {
  if (typeof valor !== 'string') return null;
  try {
    const url = new URL(valor);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

const API_POR_DEFECTO = 'http://localhost:3000/api';

/**
 * Resuelve el logo de una clínica a una URL absoluta http(s) lista para `<img src>` o el favicon.
 *  1. Si hay `logoArchivoUrl` (logo SUBIDO; ruta relativa a la API, p. ej. `/public/clinicas/<id>/logo?v=abc`),
 *     se le antepone la base de la API (`VITE_API_URL`: puede ser `/api` o `http://localhost:3000/api`) y se
 *     resuelve contra `window.location.origin`. Tiene prioridad sobre `logoUrl`.
 *  2. Si no, `urlHttpSegura(clinica.logoUrl)` (URL externa; solo http/https).
 *  3. Si ninguna sirve: `null` (pinta un respaldo, p. ej. las iniciales).
 * @param {{ logoArchivoUrl?: string|null, logoUrl?: string|null }|null|undefined} clinica
 * @param {string} [baseApi]  base de la API (por defecto `VITE_API_URL`); solo se cambia en pruebas.
 * @returns {string|null}
 */
export function logoDeClinica(clinica, baseApi = import.meta.env.VITE_API_URL ?? API_POR_DEFECTO) {
  const ruta = clinica?.logoArchivoUrl;
  if (typeof ruta === 'string' && ruta.startsWith('/') && !ruta.startsWith('//')) {
    const base = String(baseApi || API_POR_DEFECTO).replace(/\/+$/, '');
    try {
      const origen = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
      const absoluta = urlHttpSegura(new URL(base + ruta, origen).href);
      if (absoluta) return absoluta;
    } catch {
      /* base o ruta inválidas: se prueba con logoUrl */
    }
  }
  return urlHttpSegura(clinica?.logoUrl);
}

const VARIABLES = ['--color-primary', '--color-on-primary', '--color-secondary', '--color-on-secondary'];

function fijarVariable(raiz, nombre, valor) {
  // Sin valor se elimina la propiedad inline y vuelve a aplicar el valor por defecto de :root (index.css).
  if (valor) raiz.style.setProperty(nombre, valor);
  else raiz.style.removeProperty(nombre);
}

function aplicarFavicon(clinica) {
  const url = logoDeClinica(clinica);
  if (!url) return () => {};

  let enlace = document.querySelector('link[rel~="icon"]');
  const creado = !enlace;
  if (creado) {
    enlace = document.createElement('link');
    enlace.rel = 'icon';
    document.head.appendChild(enlace);
  }
  const hrefAnterior = enlace.getAttribute('href');
  const tipoAnterior = enlace.getAttribute('type');
  enlace.removeAttribute('type'); // el tipo original (p. ej. svg) podría no coincidir con el logo
  enlace.setAttribute('href', url);

  return () => {
    if (creado) {
      enlace.remove();
      return;
    }
    if (hrefAnterior === null) enlace.removeAttribute('href');
    else enlace.setAttribute('href', hrefAnterior);
    if (tipoAnterior !== null) enlace.setAttribute('type', tipoAnterior);
  };
}

/**
 * Inyecta la marca de la clínica: variables CSS en <html>, título y favicon.
 * Con `clinica = null` deja el tema por defecto. Devuelve la función que restaura el estado previo.
 */
export function aplicarTema(clinica) {
  if (typeof document === 'undefined') return () => {};

  const raiz = document.documentElement;
  const primario = hexToRgbChannels(clinica?.colorPrimario);
  const secundario = hexToRgbChannels(clinica?.colorSecundario);

  fijarVariable(raiz, '--color-primary', primario);
  fijarVariable(raiz, '--color-on-primary', primario && colorContraste(primario));
  fijarVariable(raiz, '--color-secondary', secundario);
  fijarVariable(raiz, '--color-on-secondary', secundario && colorContraste(secundario));

  const tituloAnterior = document.title;
  if (clinica?.nombre) document.title = `${clinica.nombre} · Citas veterinarias`;
  const restaurarFavicon = aplicarFavicon(clinica);

  return () => {
    VARIABLES.forEach((nombre) => raiz.style.removeProperty(nombre));
    document.title = tituloAnterior;
    restaurarFavicon();
  };
}
