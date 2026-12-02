import { colorContraste, hexToRgbChannels } from '../../utils/tema';

/** Contraste mínimo WCAG 2.x nivel AA para texto normal. */
export const CONTRASTE_MINIMO = 4.5;

/** Luminancia relativa (WCAG) de un color en canales "r g b". */
function luminancia(canales) {
  const [r, g, b] = canales.split(' ').map((v) => {
    const c = Number(v) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Relación de contraste WCAG (1 a 21) entre dos colores en canales "r g b". */
export function ratioContraste(canalesA, canalesB) {
  const a = luminancia(canalesA);
  const b = luminancia(canalesB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Contraste del texto que la plataforma elige automáticamente (blanco u oscuro, `colorContraste`)
 * sobre el color `hex`. Devuelve null si el hex no es válido; si no, { ratio, cumple, texto }.
 */
export function contrasteSobre(hex) {
  const canales = hexToRgbChannels(hex);
  if (!canales) return null;
  const texto = colorContraste(canales);
  const ratio = ratioContraste(canales, texto);
  return { ratio, cumple: ratio >= CONTRASTE_MINIMO, texto };
}

/**
 * 4.456 -> "4,4" (coma decimal). Se trunca, no se redondea: un 4,46 nunca debe leerse "4,5" junto a un aviso
 * de que no llega a 4,5.
 */
export const formatoRatio = (ratio) => (Math.floor(ratio * 10) / 10).toFixed(1).replace('.', ',');
