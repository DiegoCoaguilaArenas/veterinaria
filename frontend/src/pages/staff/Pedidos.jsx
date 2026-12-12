import { ShoppingBag } from 'lucide-react';
import { useRef, useState } from 'react';
import MotivoDialog from '../../components/tienda/MotivoDialog';
import PedidoTarjeta, { COLUMNAS_PEDIDO } from '../../components/tienda/PedidoTarjeta';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import Field from '../../components/ui/Field';
import PageHeader from '../../components/ui/PageHeader';
import Select from '../../components/ui/Select';
import Skeleton from '../../components/ui/Skeleton';
import { useAuth } from '../../context/AuthContext';
import ResumenPanel from '../../components/panel/ResumenPanel';
import { usePedidos } from '../../context/PedidosProvider';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { cambiarEstadoPedido, listarPedidos, marcarPedidoLeido } from '../../services/pedidoService';
import { precio } from '../../utils/formato';
import { describirErrorPedido, DIAS_PEDIDO_VENCIDO, infoEstado, MOTIVO_CIERRE_PEDIDO, ORDEN_ESTADOS, requiereRecarga } from '../../utils/pedidos';
import { ROLES } from '../../utils/roles';

const LIMITE = 10;
const OPCIONES_ESTADO = [{ valor: '', etiqueta: 'Todos' }, ...ORDEN_ESTADOS.map((e) => ({ valor: e, etiqueta: infoEstado(e).etiqueta }))];

function ListaCargando() {
  return (
    <ul aria-hidden="true" className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-4">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-3 w-1/4" />
        </li>
      ))}
    </ul>
  );
}

/**
 * Bandeja de pedidos de la tienda (panel). El ADMIN_CLINICA gestiona: confirma (descuenta el stock; si ya no alcanza, 409),
 * rechaza o cancela con motivo (cancelar uno confirmado devuelve el stock), marca listo y entregado, y al abrir un pedido
 * nuevo lo marca como leído (baja la insignia). El VETERINARIO solo consulta (sin acciones).
 * Filtro por estado (por defecto «Pendiente») y paginación. Estados: cargando, error, vacío y lista.
 */
export default function Pedidos() {
  const { usuario } = useAuth();
  const esAdmin = usuario?.rol === ROLES.ADMIN_CLINICA;
  const contador = usePedidos();
  const { confirmar, dialogo } = useConfirmacion();
  const [estado, setEstado] = useState('PENDIENTE');
  const [pagina, setPagina] = useState(1);
  const [aviso, setAviso] = useState(null);
  const [conMotivo, setConMotivo] = useState(null); // { accion, pedido } mientras se pide el motivo
  const marcados = useRef(new Set()); // ids ya marcados como leídos en esta sesión (no se repite la petición)

  const { data, loading, error, refetch, setData } = useFetch(
    (signal) => listarPedidos({ limite: LIMITE, pagina, ...(estado ? { estado } : {}) }, { signal }),
    [estado, pagina],
  );
  const cambio = useMutation(({ pedido, accion, motivo }) =>
    cambiarEstadoPedido(pedido.id, {
      estado: accion.estadoNuevo,
      ...(accion.estadoNuevo === 'RECHAZADO' ? { motivoRechazo: motivo } : {}),
      ...(accion.estadoNuevo === 'CANCELADO' && motivo ? { motivoCancelacion: motivo } : {}),
    }),
  );

  const pedidos = data?.data ?? [];
  const meta = data?.meta;

  async function alAbrir(pedido) {
    if (!esAdmin || pedido.leido !== false || marcados.current.has(pedido.id)) return;
    marcados.current.add(pedido.id);
    try {
      const actualizado = await marcarPedidoLeido(pedido.id);
      setData((previo) => (previo ? { ...previo, data: previo.data.map((p) => (p.id === pedido.id ? { ...p, ...actualizado } : p)) } : previo));
      contador.refrescar();
    } catch {
      marcados.current.delete(pedido.id); // se reintentará al volver a abrirlo; el aviso no es crítico
    }
  }

  /** Aplica el cambio de estado y refresca lista y contador. Devuelve `{ ok, error }` (lo usa también el diálogo del motivo). */
  async function aplicar(pedido, accion, motivo) {
    setAviso(null);
    const resultado = await cambio.ejecutar({ pedido, accion, motivo });
    if (resultado.ok) {
      refetch();
      contador.refrescar();
    } else {
      setAviso(describirErrorPedido(resultado.error));
      if (requiereRecarga(resultado.error)) {
        refetch();
        contador.refrescar();
      }
    }
    return resultado;
  }

  async function alAccion(accion, pedido) {
    if (accion.pideMotivo) {
      setConMotivo({ accion, pedido });
      return;
    }
    if (accion.clave === 'cerrar') {
      // Mejora C2: cerrar un pedido vencido = rechazarlo con el motivo automático (el cliente lo ve).
      const ok = await confirmar({
        titulo: 'Cerrar el pedido sin respuesta',
        descripcion: `Se rechazará con el motivo «${MOTIVO_CIERRE_PEDIDO}» y el cliente lo verá. No se descuenta stock.`,
        resumen: [
          { etiqueta: 'Pedido', valor: pedido.codigo },
          { etiqueta: 'Cliente', valor: pedido.cliente?.nombre },
          { etiqueta: 'Total', valor: precio(pedido.total) },
        ],
        textoConfirmar: 'Cerrar pedido',
        variante: 'peligro',
      });
      if (!ok) return;
      await aplicar(pedido, accion, MOTIVO_CIERRE_PEDIDO);
      return;
    }
    if (accion.clave === 'confirmar') {
      const ok = await confirmar({
        titulo: 'Confirmar el pedido',
        descripcion: 'Se descontará el stock de los productos. Si alguno ya no alcanza, no se confirmará.',
        resumen: [
          { etiqueta: 'Pedido', valor: pedido.codigo },
          { etiqueta: 'Cliente', valor: pedido.cliente?.nombre },
          { etiqueta: 'Total', valor: precio(pedido.total) },
        ],
        textoConfirmar: 'Confirmar pedido',
      });
      if (!ok) return;
    }
    await aplicar(pedido, accion);
  }

  async function alMotivo(motivo) {
    const { accion, pedido } = conMotivo;
    const resultado = await aplicar(pedido, accion, motivo);
    // Si el servidor dice que el pedido ya cambió, el motivo ya no tiene sentido: se cierra el diálogo (el aviso explica por qué).
    if (resultado.ok || requiereRecarga(resultado.error)) setConMotivo(null);
    return resultado;
  }

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar los pedidos" error={error} onRetry={refetch} />;
  } else if (loading && !data) {
    contenido = (
      <>
        <p role="status" className="sr-only">
          Cargando pedidos…
        </p>
        <ListaCargando />
      </>
    );
  } else if (pedidos.length === 0) {
    contenido = (
      <EmptyState
        icono={ShoppingBag}
        titulo={estado === 'PENDIENTE' ? 'No hay pedidos pendientes' : 'No hay pedidos con ese estado'}
        descripcion={estado === 'PENDIENTE' ? 'Cuando un cliente haga un pedido en tu tienda aparecerá aquí.' : 'Prueba con otro estado.'}
        accion={
          estado ? (
            <Button variante="secundario" onClick={() => setEstado('')}>
              Ver todos los pedidos
            </Button>
          ) : null
        }
      />
    );
  } else {
    contenido = (
      <>
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <div
            aria-hidden="true"
            className={`${COLUMNAS_PEDIDO} hidden items-center gap-x-4 border-b border-gray-100 bg-gray-50 px-5 py-2.5 text-xs font-semibold text-gray-700 xl:grid`}
          >
            <span>Pedido</span>
            <span>Fecha</span>
            <span>Cliente</span>
            <span>Productos pedidos</span>
            <span className="text-right">Total</span>
            <span>Estado</span>
            <span />
          </div>
          <ul aria-label="Pedidos de la tienda" aria-busy={loading} className="divide-y divide-gray-100">
            {pedidos.map((p) => (
              <PedidoTarjeta key={p.id} pedido={p} rol={usuario?.rol} modo="personal" onAbrir={alAbrir} onAccion={alAccion} ocupado={cambio.enviando} />
            ))}
          </ul>
        </div>
        {meta && meta.paginas > 1 && (
          <nav aria-label="Páginas de pedidos" className="mt-5 flex items-center justify-between gap-3">
            <Button variante="secundario" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>
              Anterior
            </Button>
            <p className="text-sm text-gray-700">
              Página {meta.pagina} de {meta.paginas}
            </p>
            <Button variante="secundario" disabled={pagina >= meta.paginas} onClick={() => setPagina((p) => p + 1)}>
              Siguiente
            </Button>
          </nav>
        )}
      </>
    );
  }

  const rechazando = conMotivo?.accion.estadoNuevo === 'RECHAZADO';

  return (
    <>
      <PageHeader
        titulo="Pedidos"
        descripcion={
          esAdmin
            ? 'Pedidos de tu tienda para recoger y pagar en la clínica. Confirmar descuenta el stock.'
            : 'Pedidos de la tienda de la clínica (solo lectura).'
        }
      />

      <ResumenPanel
        etiqueta="Resumen de pedidos"
        items={[
          { titulo: 'En el listado', valor: meta?.total ?? pedidos.length, nota: estado ? 'Con el estado elegido' : 'De todos los estados' },
          ...(esAdmin
            ? [
                { titulo: 'Por preparar', valor: contador.pendientes, nota: 'Pendientes de tu respuesta' },
                { titulo: 'Sin leer', valor: contador.noLeidas, nota: 'Pedidos nuevos' },
              ]
            : []),
        ]}
      />

      <div className="mb-4 w-full sm:w-56">
        <Field id="filtro-pedidos-panel" etiqueta="Estado">
          <Select
            opciones={OPCIONES_ESTADO}
            value={estado}
            onChange={(e) => {
              setEstado(e.target.value);
              setPagina(1);
            }}
          />
        </Field>
      </div>

      {esAdmin && contador.vencidos > 0 && (
        <Alert tipo="aviso" titulo="Pedidos sin respuesta" className="mb-4">
          {`${contador.vencidos} ${contador.vencidos === 1 ? 'pedido lleva' : 'pedidos llevan'} más de ${DIAS_PEDIDO_VENCIDO} días pendiente${contador.vencidos === 1 ? '' : 's'}. Respóndelos o ciérralos desde la lista de pendientes.`}
        </Alert>
      )}
      {!esAdmin && (
        <Alert tipo="info" className="mb-4">
          Como veterinario puedes consultar los pedidos, pero no gestionarlos.
        </Alert>
      )}
      {aviso && (
        <Alert tipo="aviso" className="mb-4">
          {aviso}
        </Alert>
      )}

      {contenido}

      <MotivoDialog
        abierto={conMotivo !== null}
        titulo={rechazando ? 'Rechazar el pedido' : 'Cancelar el pedido'}
        descripcion={
          rechazando
            ? `Vas a rechazar el pedido ${conMotivo?.pedido.codigo}. El cliente verá el motivo que escribas.`
            : `Vas a cancelar el pedido ${conMotivo?.pedido.codigo}. Se devolverá el stock y el cliente verá el motivo que escribas.`
        }
        etiqueta={rechazando ? 'Motivo del rechazo' : 'Motivo de la cancelación'}
        textoConfirmar={rechazando ? 'Rechazar pedido' : 'Cancelar pedido'}
        onConfirmar={alMotivo}
        onCerrar={() => setConMotivo(null)}
      />
      {dialogo}
    </>
  );
}
