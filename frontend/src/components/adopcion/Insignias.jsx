import Badge from '../ui/Badge';
import { infoEstadoAdopcion, infoEstadoSolicitud } from '../../utils/adopcion';

/** Estado de una mascota en adopción con su color y SU TEXTO (nunca depende solo del color). */
export function EstadoAdopcionBadge({ estado, className = '' }) {
  const { etiqueta, tono } = infoEstadoAdopcion(estado);
  return (
    <Badge tono={tono} className={className}>
      {etiqueta}
    </Badge>
  );
}

/** Estado de una solicitud de adopción con su color y su texto. */
export function EstadoSolicitudBadge({ estado, className = '' }) {
  const { etiqueta, tono } = infoEstadoSolicitud(estado);
  return (
    <Badge tono={tono} className={className}>
      {etiqueta}
    </Badge>
  );
}
