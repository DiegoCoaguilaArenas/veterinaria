import Badge from '../ui/Badge';
import { infoEstado } from '../../utils/pedidos';

/** Estado de un pedido con su color y SU TEXTO (nunca depende solo del color). */
export default function EstadoPedidoBadge({ estado, className = '' }) {
  const { etiqueta, tono } = infoEstado(estado);
  return (
    <Badge tono={tono} className={className}>
      {etiqueta}
    </Badge>
  );
}
