/*
 * Lectura del JWT SOLO para saber cuándo expira (sin verificar la firma: eso lo hace el servidor).
 * Nunca se usa para decidir permisos; el rol y la clínica salen siempre de GET /auth/me.
 */

/** Decodifica el payload (base64url -> JSON). Devuelve `null` si el token está mal formado. */
export function decodificarToken(token) {
  if (typeof token !== 'string') return null;
  const partes = token.split('.');
  if (partes.length !== 3) return null;
  try {
    const base64 = partes[1].replace(/-/g, '+').replace(/_/g, '/');
    const relleno = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const binario = atob(relleno);
    const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    return payload && typeof payload === 'object' ? payload : null;
  } catch {
    return null;
  }
}

/** Instante de expiración en milisegundos (epoch) o `null` si el token no trae `exp`. */
export function expiracionMs(token) {
  const exp = decodificarToken(token)?.exp;
  return typeof exp === 'number' ? exp * 1000 : null;
}

/**
 * ¿Ya expiró el token? Un token ilegible se considera expirado (no puede ser válido);
 * uno sin `exp` no caduca. `ahora` es un instante en ms (por defecto, el actual).
 */
export function tokenExpirado(token, ahora = Date.now()) {
  if (!token || !decodificarToken(token)) return true;
  const exp = expiracionMs(token);
  return exp !== null && exp <= ahora;
}
