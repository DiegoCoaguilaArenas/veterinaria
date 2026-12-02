import { CheckCircle2, Minus, Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Alert from '../ui/Alert';
import Button, { claseBoton } from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import Field from '../ui/Field';
import Modal from '../ui/Modal';
import Select from '../ui/Select';
import Textarea from '../ui/Textarea';
import ProductoImagen from './ProductoImagen';
import { useAuth } from '../../context/AuthContext';
import { useCarrito } from '../../context/CarritoProvider';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useMutation } from '../../hooks/useMutation';
import { crearPedido } from '../../services/pedidoService';
import { aPayloadDePedido, tope, validarPedido } from '../../utils/carrito';
import { precio } from '../../utils/formato';
import { describirErrorPedido, etiquetaMetodoPago, infoEstado, METODOS_PAGO } from '../../utils/pedidos';
import { ROLES } from '../../utils/roles';

const NOTA_MAX = 500;
const OPCIONES_PAGO = [{ valor: '', etiqueta: 'Sin preferencia' }, ...METODOS_PAGO.map((m) => ({ valor: m.valor, etiqueta: m.etiqueta }))];

function Linea({ linea }) {
  const { cambiarCantidad, quitar } = useCarrito();
  const maximo = tope(linea);
  return (
    <li className="flex gap-3 border-t border-gray-200 py-3 first:border-t-0 first:pt-0">
      <ProductoImagen ruta={linea.imagenUrl} className="h-16 w-16 shrink-0 rounded-lg" iconoSize={22} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-gray-900">{linea.nombre}</p>
        <p className="text-xs text-gray-600">{precio(linea.precio)} c/u</p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label={`Cantidad de ${linea.nombre}`} className="inline-flex items-center rounded-lg border border-gray-300">
            <button
              type="button"
              onClick={() => cambiarCantidad(linea.productoId, linea.cantidad - 1)}
              aria-label={linea.cantidad <= 1 ? `Quitar ${linea.nombre}` : `Una unidad menos de ${linea.nombre}`}
              className="inline-flex h-11 w-11 items-center justify-center rounded-l-lg text-gray-700 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <Minus size={16} aria-hidden="true" />
            </button>
            <output aria-live="polite" aria-label={`${linea.cantidad} unidades de ${linea.nombre}`} className="min-w-[2.5rem] text-center text-sm font-semibold tabular-nums">
              {linea.cantidad}
            </output>
            <button
              type="button"
              disabled={linea.cantidad >= maximo}
              onClick={() => cambiarCantidad(linea.productoId, linea.cantidad + 1)}
              aria-label={`Una unidad más de ${linea.nombre}`}
              className="inline-flex h-11 w-11 items-center justify-center rounded-r-lg text-gray-700 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          </div>
          <p className="text-sm font-semibold tabular-nums text-gray-900">{precio(linea.precio * linea.cantidad)}</p>
          <button
            type="button"
            onClick={() => quitar(linea.productoId)}
            aria-label={`Quitar ${linea.nombre} del pedido`}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600"
          >
            <Trash2 size={18} aria-hidden="true" />
          </button>
        </div>
        {linea.cantidad >= maximo && <p className="mt-1 text-xs text-amber-800">Máximo disponible: {maximo}.</p>}
      </div>
    </li>
  );
}

function Exito({ pedido, onSeguir }) {
  return (
    <div className="flex flex-col items-center gap-3 py-4 text-center" role="status">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-green-700">
        <CheckCircle2 size={30} aria-hidden="true" />
      </span>
      <h3 className="text-lg font-semibold text-gray-900">¡Pedido enviado!</h3>
      <p className="text-sm text-gray-700">
        Tu código es <strong className="font-mono tracking-wider">{pedido.codigo}</strong>. La clínica lo revisará y verás su
        respuesta en «Mis pedidos». Pagas al recoger.
      </p>
      <p className="text-sm text-gray-700">
        Total: <strong>{precio(pedido.total)}</strong> · Estado: <strong>{infoEstado(pedido.estado).etiqueta}</strong>
      </p>
      <div className="mt-2 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
        <Link to="/cuenta/pedidos" className={claseBoton({ className: 'w-full sm:w-auto' })}>
          Ver mis pedidos
        </Link>
        <Button variante="secundario" onClick={onSeguir} className="w-full sm:w-auto">
          Seguir comprando
        </Button>
      </div>
    </div>
  );
}

/**
 * Panel del pedido (hoja inferior en móvil): líneas con cantidades, total, nota, método de pago preferido y envío.
 * - Sin sesión: invita a iniciar sesión (vuelve a esta pantalla). Con una cuenta que no es de cliente: avisa.
 * - Enviar pide confirmación (se comparten el nombre y el teléfono con la clínica). Estados: vacío, con líneas, enviando,
 *   error (con el motivo del servidor) y éxito (código del pedido y enlace a «Mis pedidos»).
 * - Ante STOCK_INSUFICIENTE / PRODUCTO_NO_DISPONIBLE se llama a `onDesactualizado()` para recargar el catálogo.
 * Props: `abierto`, `onCerrar`, `clinica` ({ id, nombre }), `onDesactualizado`.
 */
export default function CarritoPanel({ abierto, onCerrar, clinica, onDesactualizado }) {
  const idNota = useId();
  const idPago = useId();
  const { usuario } = useAuth();
  const { pathname, search } = useLocation();
  const carrito = useCarrito();
  const { confirmar, dialogo } = useConfirmacion();
  const [nota, setNota] = useState('');
  const [metodoPago, setMetodoPago] = useState('');
  const [errorLocal, setErrorLocal] = useState(null);
  const [exito, setExito] = useState(null);

  const envio = useMutation(crearPedido);
  const esCliente = usuario?.rol === ROLES.CLIENTE;
  const hayLineas = carrito.lineas.length > 0;

  function cerrar() {
    if (envio.enviando) return;
    onCerrar();
    setExito(null);
    setErrorLocal(null);
    envio.limpiar();
  }

  async function enviar() {
    setErrorLocal(null);
    envio.limpiar();
    const problema = validarPedido(carrito.lineas, { nota });
    if (problema) {
      setErrorLocal(problema);
      return;
    }
    const ok = await confirmar({
      titulo: 'Enviar tu pedido',
      descripcion: 'La clínica revisará tu pedido y lo confirmará. No se cobra nada ahora: pagas al recoger.',
      resumen: [
        { etiqueta: 'Clínica', valor: clinica?.nombre },
        { etiqueta: 'Productos', valor: `${carrito.lineas.length} (${carrito.unidades} ${carrito.unidades === 1 ? 'unidad' : 'unidades'})` },
        { etiqueta: 'Total estimado', valor: precio(carrito.total) },
        { etiqueta: 'Pago preferido', valor: etiquetaMetodoPago(metodoPago) || 'Sin preferencia' },
        { etiqueta: 'Tu nombre', valor: usuario?.nombre },
        { etiqueta: 'Tu teléfono', valor: usuario?.telefono || 'No registrado', sensible: Boolean(usuario?.telefono) },
      ],
      aviso: 'Compartimos tu nombre, tu correo y tu teléfono con la clínica solo para coordinar la entrega de este pedido.',
      textoConfirmar: 'Enviar pedido',
    });
    if (!ok) return;

    const { ok: enviado, data, error } = await envio.ejecutar(aPayloadDePedido(carrito.lineas, { nota, metodoPago }));
    if (enviado) {
      carrito.vaciar();
      setNota('');
      setMetodoPago('');
      setExito(data);
      return;
    }
    if (error.codigo === 'PRODUCTO_NO_DISPONIBLE' && Array.isArray(error.detalles)) {
      carrito.sincronizar([], error.detalles.map((d) => d.productoId)); // quita lo que ya no existe
    }
    if (error.codigo === 'STOCK_INSUFICIENTE' || error.codigo === 'PRODUCTO_NO_DISPONIBLE') onDesactualizado?.();
  }

  let pie = null;
  if (!exito && hayLineas) {
    pie = (
      <>
        <Button variante="secundario" onClick={cerrar} disabled={envio.enviando}>
          Seguir comprando
        </Button>
        {!usuario ? (
          <Link to={`/login?volver=${encodeURIComponent(pathname + search)}`} className={claseBoton()}>
            Iniciar sesión para pedir
          </Link>
        ) : (
          <Button onClick={enviar} cargando={envio.enviando} disabled={!esCliente}>
            Enviar pedido
          </Button>
        )}
      </>
    );
  }

  const mensajeError = errorLocal ?? (envio.error ? describirErrorPedido(envio.error) : null);

  return (
    <>
      <Modal abierto={abierto} titulo={exito ? 'Pedido enviado' : 'Tu pedido'} onCerrar={cerrar} tamano="md" pie={pie}>
        {exito ? (
          <Exito pedido={exito} onSeguir={cerrar} />
        ) : !hayLineas ? (
          <EmptyState titulo="Tu pedido está vacío" descripcion="Agrega productos desde la tienda para armar tu pedido." />
        ) : (
          <div className="flex flex-col gap-4">
            <ul aria-label="Productos de tu pedido">
              {carrito.lineas.map((linea) => (
                <Linea key={linea.productoId} linea={linea} />
              ))}
            </ul>

            <p className="flex items-baseline justify-between border-t border-gray-300 pt-3 text-base font-semibold text-gray-900">
              <span>Total estimado</span>
              <span className="tabular-nums" data-testid="total-pedido">
                {precio(carrito.total)}
              </span>
            </p>
            <p className="-mt-2 text-xs text-gray-600">
              Es una estimación: la clínica confirma tu pedido y pagas al recogerlo. No se cobra nada en línea.
            </p>

            <Field id={idPago} etiqueta="Cómo piensas pagar (opcional)" ayuda="Solo es una preferencia: el pago se hace en la clínica.">
              <Select opciones={OPCIONES_PAGO} value={metodoPago} onChange={(e) => setMetodoPago(e.target.value)} />
            </Field>
            <div>
              <Field id={idNota} etiqueta="Nota para la clínica (opcional)">
                <Textarea rows={2} maxLength={NOTA_MAX} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Por ejemplo: paso a recogerlo el sábado." />
              </Field>
              <p aria-hidden="true" className="mt-1 text-right text-xs text-gray-600">
                {nota.length}/{NOTA_MAX}
              </p>
            </div>

            {!usuario && (
              <Alert tipo="info">Para enviar tu pedido inicia sesión con tu cuenta de cliente. Tu pedido se conserva mientras tanto.</Alert>
            )}
            {usuario && !esCliente && <Alert tipo="aviso">Solo las cuentas de cliente pueden hacer pedidos en la tienda.</Alert>}
            {mensajeError && <Alert tipo="error">{mensajeError}</Alert>}
          </div>
        )}
      </Modal>
      {dialogo}
    </>
  );
}
