import { estiloDeEstado } from '../../utils/citaEvento';

/**
 * Estado de una cita con los mismos colores y etiqueta que el calendario (`ESTADO_CITA`). Pinta siempre el texto
 * del estado (no depende solo del color); RECHAZADA suma además un borde punteado.
 */
export default function EstadoCitaBadge({ estado, className = '' }) {
  const estilo = estiloDeEstado(estado);
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${estilo.punteado ? 'border-dashed' : ''} ${className}`}
      style={{ backgroundColor: estilo.fondo, borderColor: estilo.borde, color: estilo.texto }}
    >
      {estilo.etiqueta}
    </span>
  );
}
