import { ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import EstadoPedidoBadge from '../../components/tienda/EstadoPedidoBadge';
import PedidoTarjeta from '../../components/tienda/PedidoTarjeta';
import Alert from '../../components/ui/Alert';
import Button, { claseBoton } from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import Field from '../../components/ui/Field';
import PageHeader from '../../components/ui/PageHeader';
import Select from '../../components/ui/Select';
import Skeleton from '../../components/ui/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { cancelarPedidoCliente, listarPedidos } from '../../services/pedidoService';
import { precio } from '../../utils/formato';
import { describirErrorPedido, infoEstado, ORDEN_ESTADOS, requiereRecarga } from '../../utils/pedidos';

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
 * Mis pedidos (CLIENTE): los pedidos de la tienda de cualquier clínica, con su estado y, si se rechazó o canceló, el motivo.
 * Filtro por estado y paginación. Solo se puede cancelar un pedido PENDIENTE (con confirmación); lo demás lo decide la clínica.
 * Estados: cargando (esqueleto), error (reintento), vacío (con enlace para buscar una clínica) y lista.
 */
export default function MisPedidos() {
  const { usuario } = useAuth();
  const { confirmar, dialogo } = useConfirmacion();
  const [estado, setEstado] = useState('');
  const [pagina, setPagina] = useState(1);
  const [aviso, setAviso] = useState(null);

  const { data, loading, error, refetch } = useFetch(
    (signal) => listarPedidos({ limite: LIMITE, pagina, ...(estado ? { estado } : {}) }, { signal }),
    [estado, pagina],
  );
  const cancelacion = useMutation(cancelarPedidoCliente, { mensajeExito: 'Pedido cancelado.' });

  const pedidos = data?.data ?? [];
  const meta = data?.meta;

  async function alAccion(accion, pedido) {
    if (accion.clave !== 'cancelar') return;
    setAviso(null);
    const ok = await confirmar({
      titulo: 'Cancelar el pedido',
      descripcion: 'La clínica ya no lo preparará. Puedes volver a hacer otro pedido cuando quieras.',
      resumen: [
        { etiqueta: 'Pedido', valor: pedido.codigo },
        { etiqueta: 'Clínica', valor: pedido.clinica?.nombre },
        { etiqueta: 'Total', valor: precio(pedido.total) },
      ],
      textoConfirmar: 'Cancelar pedido',
      textoCancelar: 'Volver',
      variante: 'peligro',
    });
    if (!ok) return;
    const resultado = await cancelacion.ejecutar(pedido.id);
    if (resultado.ok) refetch();
    else {
      setAviso(describirErrorPedido(resultado.error));
      if (requiereRecarga(resultado.error)) refetch();
    }
  }

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar tus pedidos" error={error} onRetry={refetch} />;
  } else if (loading && !data) {
    contenido = (
      <>
        <p role="status" className="sr-only">
          Cargando tus pedidos…
        </p>
        <ListaCargando />
      </>
    );
  } else if (pedidos.length === 0) {
    contenido = (
      <EmptyState
        icono={ShoppingBag}
        titulo={estado ? 'No hay pedidos con ese estado' : 'Aún no has hecho pedidos'}
        descripcion={
          estado
            ? 'Prueba con otro estado o muestra todos tus pedidos.'
            : 'Entra a la ficha de una clínica, abre su pestaña «Tienda» y arma tu primer pedido para recoger.'
        }
        accion={
          estado ? (
            <Button variante="secundario" onClick={() => setEstado('')}>
              Ver todos
            </Button>
          ) : (
            <Link to="/" className={claseBoton()}>
              Buscar una clínica
            </Link>
          )
        }
      />
    );
  } else {
    contenido = (
      <>
        <ul aria-label="Mis pedidos" aria-busy={loading} className="flex flex-col gap-3">
          {pedidos.map((p) => (
            <PedidoTarjeta key={p.id} pedido={p} rol={usuario?.rol} modo="cliente" onAccion={alAccion} ocupado={cancelacion.enviando} />
          ))}
        </ul>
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

  return (
    <>
      <PageHeader titulo="Mis pedidos" descripcion="Pedidos de la tienda para recoger y pagar en la clínica." />

      <div className="mb-4 w-full sm:w-56">
        <Field id="filtro-pedidos" etiqueta="Estado">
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

      {aviso && (
        <Alert tipo="aviso" className="mb-4">
          {aviso}
        </Alert>
      )}

      {contenido}
      {dialogo}
    </>
  );
}

// Reexportado para pruebas y para reutilizar la misma insignia de estado en otras pantallas.
export { EstadoPedidoBadge };
