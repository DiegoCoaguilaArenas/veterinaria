/*
 * Mensajes legibles para los errores de aceptar o rechazar una solicitud.
 * `error` es el objeto de `extraerError` ({ mensaje, codigo, status }).
 * Devuelve `{ tipo, texto, recargar }`: `tipo` 'aviso' (la situación cambió, no es un fallo) o 'error';
 * `recargar` indica que conviene volver a pedir la lista (el estado real ya no es el que se mostraba).
 */
export function describirErrorAceptar(error) {
  const codigo = error?.codigo;
  const status = error?.status;

  if (codigo === 'HORARIO_NO_DISPONIBLE' || (status === 409 && codigo !== 'CONFLICTO_ESTADO')) {
    return {
      tipo: 'aviso',
      texto:
        'No se pudo aceptar: ese horario ya está ocupado por otra cita confirmada del veterinario. Revisa la agenda o rechaza la solicitud con un motivo.',
      recargar: true,
    };
  }
  if (codigo === 'CONFLICTO_ESTADO' || status === 409) {
    return {
      tipo: 'aviso',
      texto: 'La solicitud cambió mientras la revisabas (el cliente la canceló o ya fue respondida). Actualizamos la lista.',
      recargar: true,
    };
  }
  if (codigo === 'SOLICITUD_VENCIDA') {
    return {
      tipo: 'aviso',
      texto: 'La hora de esta solicitud ya pasó, así que no se puede aceptar. Puedes rechazarla indicando el motivo.',
      recargar: true,
    };
  }
  if (codigo === 'VETERINARIO_INVALIDO') {
    return { tipo: 'error', texto: 'El veterinario asignado ya no está activo. Rechaza la solicitud para que el cliente reserve de nuevo.', recargar: true };
  }
  if (status === 404) {
    return { tipo: 'aviso', texto: 'La solicitud ya no existe. Actualizamos la lista.', recargar: true };
  }
  return { tipo: 'error', texto: error?.mensaje ?? 'No se pudo aceptar la solicitud. Inténtalo de nuevo.', recargar: false };
}

/** Igual que `describirErrorAceptar`, para el rechazo (el motivo inválido se muestra bajo su campo, no aquí). */
export function describirErrorRechazo(error) {
  const codigo = error?.codigo;
  const status = error?.status;

  if (codigo === 'CONFLICTO_ESTADO' || codigo === 'TRANSICION_INVALIDA' || status === 409) {
    return {
      tipo: 'aviso',
      texto: 'La solicitud ya fue respondida o el cliente la canceló. Actualizamos la lista.',
      recargar: true,
    };
  }
  if (status === 404) {
    return { tipo: 'aviso', texto: 'La solicitud ya no existe. Actualizamos la lista.', recargar: true };
  }
  return { tipo: 'error', texto: error?.mensaje ?? 'No se pudo rechazar la solicitud. Inténtalo de nuevo.', recargar: false };
}
