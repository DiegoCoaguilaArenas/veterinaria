/*
 * Enmascarado parcial de datos personales para mostrarlos en una confirmación (ver `ConfirmDialog` / `useConfirmacion`).
 * Es solo presentación: oculta lo que sobra a quien mire la pantalla, no protege nada en la red.
 * Las CONTRASEÑAS no se enmascaran, sencillamente nunca se muestran (quien llama pasa un texto neutro).
 */

/**
 * Enmascara parcialmente un valor:
 *  - correo -> primera letra del usuario + `***@` + dominio (`c***@vetsaas.test`, igual que el backend);
 *  - otro texto de 5+ caracteres -> `••••` + los 3 últimos (`••••789` para un teléfono);
 *  - texto corto (1 a 4 caracteres) -> `••••` (no se revela nada).
 * Valores vacíos o que no son texto/número devuelven `''`.
 * @param {unknown} valor
 * @returns {string}
 */
export function enmascararValor(valor) {
  if (typeof valor !== 'string' && typeof valor !== 'number') return '';
  const texto = String(valor).trim();
  if (texto === '') return '';

  const arroba = texto.lastIndexOf('@');
  if (arroba > 0 && arroba < texto.length - 1) {
    return `${texto[0]}***@${texto.slice(arroba + 1)}`;
  }
  return texto.length <= 4 ? '••••' : `••••${texto.slice(-3)}`;
}
