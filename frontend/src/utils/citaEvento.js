/*
 * Mapeo cita (API) -> evento de FullCalendar, y estilo por estado.
 * Los colores se pasan como `backgroundColor/borderColor/textColor` del evento: así el estilo no
 * depende de la especificidad de las clases de FullCalendar. CONFIRMADA usa el color primario de la clínica.
 */

export const ESTADO_CITA = {
  PENDIENTE: { etiqueta: 'Pendiente', fondo: '#fef3c7', borde: '#f59e0b', texto: '#78350f' },
  CONFIRMADA: {
    etiqueta: 'Confirmada',
    fondo: 'rgb(var(--color-primary) / 0.15)',
    borde: 'rgb(var(--color-primary))',
    texto: '#111827',
  },
  EN_CURSO: { etiqueta: 'En curso', fondo: '#dbeafe', borde: '#2563eb', texto: '#1e3a8a' },
  COMPLETADA: { etiqueta: 'Completada', fondo: '#dcfce7', borde: '#16a34a', texto: '#14532d' },
  CANCELADA: {
    etiqueta: 'Cancelada',
    fondo: '#f3f4f6',
    borde: '#9ca3af',
    texto: '#6b7280',
    tachado: true,
    clases: ['opacity-60'],
  },
  NO_ASISTIO: { etiqueta: 'No asistió', fondo: '#fee2e2', borde: '#dc2626', texto: '#7f1d1d' },
  // Solicitud no aceptada por la clínica (estado final). Naranja: se distingue de «No asistió» (rojo) y de «Cancelada»
  // (gris). No depende solo del color: el texto «Rechazada» siempre acompaña y el badge lleva borde punteado.
  RECHAZADA: { etiqueta: 'Rechazada', fondo: '#ffedd5', borde: '#ea580c', texto: '#7c2d12', punteado: true },
};

const ESTADO_DESCONOCIDO = { etiqueta: 'Sin estado', fondo: '#f3f4f6', borde: '#9ca3af', texto: '#374151' };

export const estiloDeEstado = (estado) => ESTADO_CITA[estado] ?? ESTADO_DESCONOCIDO;

/**
 * cita: { id, fechaHora, fechaFin, modalidad, estado, servicio{nombre,nombreIcono},
 *         mascota{nombre}, veterinario{nombre}, linkReunion? }
 * Los datos que necesita eventContent viajan en `extendedProps`.
 */
export function citaAEvento(cita) {
  const estilo = estiloDeEstado(cita.estado);
  const servicio = cita.servicio?.nombre ?? 'Cita';
  const mascota = cita.mascota?.nombre ?? 'Mascota';

  return {
    id: cita.id,
    title: `${servicio} - ${mascota}`,
    start: cita.fechaHora,
    end: cita.fechaFin ?? undefined,
    backgroundColor: estilo.fondo,
    borderColor: estilo.borde,
    textColor: estilo.texto,
    classNames: estilo.clases ?? [],
    extendedProps: {
      nombreIcono: cita.servicio?.nombreIcono ?? null,
      servicio,
      mascota,
      modalidad: cita.modalidad ?? 'PRESENCIAL',
      estado: cita.estado,
      cita, // referencia a la cita original para los callbacks
    },
  };
}
