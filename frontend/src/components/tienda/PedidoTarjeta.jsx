import { ChevronDown, Mail, Phone, User } from 'lucide-react';
import { useId, useState } from 'react';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EstadoPedidoBadge from './EstadoPedidoBadge';
import { fechaHora, precio } from '../../utils/formato';
import { accionesDePedido, DIAS_PEDIDO_VENCIDO, etiquetaMetodoPago, infoEstado, MOTIVO_CIERRE_PEDIDO } from '../../utils/pedidos';

function Dato({ etiqueta, children }) {
  return (
    <div>
      <dt className="text-xs font-medium text-gray-600">{etiqueta}</dt>
      <dd className="mt-0.5 break-words text-sm text-gray-900">{children}</dd>
    </div>
  );
}

/**
 * Un pedido de la tienda. La cabecera es un botón que despliega el detalle (`aria-expanded`); al abrirlo por primera vez
 * llama a `onAbrir(pedido)` (el administrador lo marca como leído).
 *
 * Props:
 *  - `pedido`: Pedido del backend. El PERSONAL trae además `leido` y `cliente` (nombre, correo y teléfono).
 *  - `rol`: rol del usuario; decide las acciones (`accionesDePedido`): el cliente solo cancela el suyo pendiente, el
 *     administrador confirma/rechaza/avanza/cancela y el veterinario solo consulta.
 *  - `modo`: 'personal' (muestra el cliente y la marca «Nuevo») o 'cliente' (muestra la clínica y el motivo si se rechazó).
 *  - `onAccion(accion, pedido)`, `ocupado` (hay una acción en curso: deshabilita los botones).
 */
export default function PedidoTarjeta({ pedido, rol, modo = 'cliente', onAbrir, onAccion, ocupado = false }) {
  const idDetalle = useId();
  const [abierto, setAbierto] = useState(false);
  const vencido = modo === 'personal' && pedido.estado === 'PENDIENTE' && pedido.vencido === true;
  const acciones = accionesDePedido(pedido.estado, rol, { vencido });
  const esNuevo = modo === 'personal' && pedido.estado === 'PENDIENTE' && pedido.leido === false;
  const unidades = pedido.items.reduce((acc, i) => acc + i.cantidad, 0);
  const info = infoEstado(pedido.estado);

  function alternar() {
    const siguiente = !abierto;
    setAbierto(siguiente);
    if (siguiente) onAbrir?.(pedido);
  }

  return (
    <li
      className={`overflow-hidden rounded-xl border border-l-4 border-gray-200 bg-white shadow-sm ${esNuevo ? 'border-l-primary' : 'border-l-transparent'}`}
    >
      <button
        type="button"
        onClick={alternar}
        aria-expanded={abierto}
        aria-controls={idDetalle}
        className="flex w-full items-start gap-3 p-4 text-left hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono text-sm font-bold tracking-wider text-gray-900">{pedido.codigo}</p>
            <EstadoPedidoBadge estado={pedido.estado} />
            {esNuevo && <Badge tono="primario">Nuevo</Badge>}
            {vencido && <Badge tono="peligro">Vencido</Badge>}
          </div>
          <p className="mt-1 text-sm text-gray-700">
            {modo === 'personal' ? (pedido.cliente?.nombre ?? 'Cliente') : (pedido.clinica?.nombre ?? 'Clínica')}
            {' · '}
            {fechaHora(pedido.createdAt)}
          </p>
          <p className="mt-0.5 text-sm text-gray-700">
            {unidades} {unidades === 1 ? 'unidad' : 'unidades'} · <span className="font-semibold tabular-nums text-gray-900">{precio(pedido.total)}</span>
          </p>
        </div>
        <ChevronDown size={20} aria-hidden="true" className={`mt-1 shrink-0 text-gray-500 transition-transform ${abierto ? 'rotate-180' : ''}`} />
      </button>

      {abierto && (
        <div id={idDetalle} className="flex flex-col gap-4 border-t border-gray-200 p-4">
          <p className="text-sm text-gray-700">{info.descripcion}</p>
          {vencido && (
            <Alert tipo="aviso" titulo={`Sin respuesta hace más de ${DIAS_PEDIDO_VENCIDO} días`}>
              {`Responde el pedido o ciérralo: «Cerrar sin respuesta» lo rechaza con el motivo «${MOTIVO_CIERRE_PEDIDO}», que verá el cliente.`}
            </Alert>
          )}

          <ul aria-label={`Productos del pedido ${pedido.codigo}`} className="divide-y divide-gray-100">
            {pedido.items.map((item) => (
              <li key={item.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 text-gray-900">
                  {item.cantidad} × {item.nombre}
                  <span className="block text-xs text-gray-600">{precio(item.precioUnitario)} c/u</span>
                </span>
                <span className="shrink-0 font-medium tabular-nums text-gray-900">{precio(item.subtotal)}</span>
              </li>
            ))}
            <li className="flex items-baseline justify-between gap-3 py-2 text-sm font-semibold text-gray-900">
              <span>Total</span>
              <span className="tabular-nums">{precio(pedido.total)}</span>
            </li>
          </ul>

          <dl className="grid gap-3 sm:grid-cols-2">
            {pedido.metodoPago && <Dato etiqueta="Pago preferido">{etiquetaMetodoPago(pedido.metodoPago)}</Dato>}
            {pedido.notaCliente && <Dato etiqueta="Nota del cliente">{pedido.notaCliente}</Dato>}
            {modo === 'cliente' && pedido.clinica && <Dato etiqueta="Recógelo en">{pedido.clinica.nombre}</Dato>}
          </dl>

          {modo === 'personal' && pedido.cliente && (
            <div className="rounded-lg bg-gray-50 p-3 text-sm text-gray-800">
              <p className="mb-1 text-xs font-medium text-gray-600">Contacto del cliente (solo lo ve el personal de tu clínica)</p>
              <p className="flex items-center gap-2">
                <User size={15} aria-hidden="true" />
                {pedido.cliente.nombre}
              </p>
              <p className="flex items-center gap-2">
                <Mail size={15} aria-hidden="true" />
                <a href={`mailto:${pedido.cliente.email}`} className="underline">
                  {pedido.cliente.email}
                </a>
              </p>
              {pedido.cliente.telefono && (
                <p className="flex items-center gap-2">
                  <Phone size={15} aria-hidden="true" />
                  <a href={`tel:${pedido.cliente.telefono.replace(/[^\d+]/g, '')}`} className="underline">
                    {pedido.cliente.telefono}
                  </a>
                </p>
              )}
            </div>
          )}

          {pedido.estado === 'RECHAZADO' && pedido.motivoRechazo && (
            <Alert tipo="error" titulo="Motivo del rechazo">
              {pedido.motivoRechazo}
            </Alert>
          )}
          {pedido.estado === 'CANCELADO' && pedido.motivoCancelacion && (
            <Alert tipo="aviso" titulo="Motivo de la cancelación">
              {pedido.motivoCancelacion}
            </Alert>
          )}

          {acciones.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {acciones.map((accion) => (
                <Button
                  key={accion.clave}
                  tamano="sm"
                  variante={accion.peligro ? 'peligro' : 'primario'}
                  disabled={ocupado}
                  onClick={() => onAccion?.(accion, pedido)}
                  aria-label={`${accion.etiqueta} (${pedido.codigo})`}
                >
                  {accion.etiqueta}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
