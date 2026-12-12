import { PawPrint } from 'lucide-react';
import { useRef, useState } from 'react';
import SolicitudAdopcionTarjeta from '../../components/adopcion/SolicitudAdopcionTarjeta';
import MotivoDialog from '../../components/tienda/MotivoDialog';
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
import { useSolicitudesAdopcion } from '../../context/SolicitudesAdopcionProvider';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { cambiarEstadoSolicitudAdopcion, listarSolicitudesAdopcion, marcarSolicitudAdopcionLeida } from '../../services/solicitudAdopcionService';
import {
  describirErrorAdopcion,
  DIAS_SOLICITUD_VENCIDA,
  infoEstadoSolicitud,
  MOTIVO_CIERRE_SOLICITUD,
  ORDEN_ESTADOS_SOLICITUD,
  requiereRecargaAdopcion,
} from '../../utils/adopcion';

const LIMITE = 10;
const OPCIONES_ESTADO = [{ valor: '', etiqueta: 'Todas' }, ...ORDEN_ESTADOS_SOLICITUD.map((e) => ({ valor: e, etiqueta: infoEstadoSolicitud(e).etiqueta }))];

function ListaCargando() {
  return (
    <ul aria-hidden="true" className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-4">
          <Skeleton className="h-14 w-14 shrink-0 rounded-lg" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Bandeja de solicitudes de adopción (panel; ADMIN_CLINICA y VETERINARIO). Por defecto muestra las PENDIENTES; al abrir una nueva
 * la marca como leída (baja la insignia). Aprobar pide confirmación porque la mascota pasa a ADOPTADA (no se revierte) y solo una
 * solicitud puede ganar; las demás quedan «en conflicto» y solo se pueden rechazar, con un motivo de 5 a 500 caracteres que ve el
 * adoptante. Estados: cargando, error, vacío y lista paginada.
 */
export default function SolicitudesAdopcion() {
  const { usuario } = useAuth();
  const contador = useSolicitudesAdopcion();
  const { confirmar, dialogo } = useConfirmacion();
  const [estado, setEstado] = useState('PENDIENTE');
  const [pagina, setPagina] = useState(1);
  const [aviso, setAviso] = useState(null);
  const [rechazando, setRechazando] = useState(null); // solicitud mientras se pide el motivo
  const marcadas = useRef(new Set()); // ids ya marcados como leídos en esta sesión (no se repite la petición)

  const { data, loading, error, refetch, setData } = useFetch(
    (signal) => listarSolicitudesAdopcion({ limite: LIMITE, pagina, ...(estado ? { estado } : {}) }, { signal }),
    [estado, pagina],
  );
  const cambio = useMutation(({ solicitud, estadoNuevo, motivo }) =>
    cambiarEstadoSolicitudAdopcion(solicitud.id, { estado: estadoNuevo, ...(motivo ? { motivoRechazo: motivo } : {}) }),
  );

  const solicitudes = data?.data ?? [];
  const meta = data?.meta;

  async function alAbrir(solicitud) {
    if (solicitud.leida !== false || marcadas.current.has(solicitud.id)) return;
    marcadas.current.add(solicitud.id);
    try {
      const actualizada = await marcarSolicitudAdopcionLeida(solicitud.id);
      setData((previo) => (previo ? { ...previo, data: previo.data.map((s) => (s.id === solicitud.id ? { ...s, ...actualizada } : s)) } : previo));
      contador.refrescar();
    } catch {
      marcadas.current.delete(solicitud.id); // se reintentará al volver a abrirla; el aviso no es crítico
    }
  }

  /** Aplica el cambio y refresca lista y contador. Devuelve `{ ok, error }` (lo usa también el diálogo del motivo). */
  async function aplicar(solicitud, estadoNuevo, motivo) {
    setAviso(null);
    const resultado = await cambio.ejecutar({ solicitud, estadoNuevo, motivo });
    if (resultado.ok) {
      refetch();
      contador.refrescar();
    } else {
      setAviso(describirErrorAdopcion(resultado.error));
      if (requiereRecargaAdopcion(resultado.error)) {
        refetch();
        contador.refrescar();
      }
    }
    return resultado;
  }

  async function alAccion(accion, solicitud) {
    if (accion.pideMotivo) {
      setRechazando(solicitud);
      return;
    }
    if (accion.clave === 'cerrar') {
      // Mejora C2: cerrar una solicitud vencida = rechazarla con el motivo automático (el adoptante lo ve).
      const ok = await confirmar({
        titulo: 'Cerrar la solicitud sin respuesta',
        descripcion: `Se rechazará con el motivo «${MOTIVO_CIERRE_SOLICITUD}» y el adoptante lo verá.`,
        resumen: [
          { etiqueta: 'Mascota', valor: solicitud.mascota.nombre },
          { etiqueta: 'Adoptante', valor: solicitud.cliente?.nombre },
        ],
        textoConfirmar: 'Cerrar solicitud',
        variante: 'peligro',
      });
      if (!ok) return;
      await aplicar(solicitud, accion.estadoNuevo, MOTIVO_CIERRE_SOLICITUD);
      return;
    }
    if (accion.clave === 'aprobar') {
      const ok = await confirmar({
        titulo: 'Aprobar la adopción',
        descripcion: `${solicitud.mascota.nombre} pasará a «Adoptada» y dejará de aparecer en el catálogo. No se puede deshacer y solo una solicitud puede aprobarse: las demás quedarán «en conflicto» hasta que las rechaces.`,
        resumen: [
          { etiqueta: 'Mascota', valor: solicitud.mascota.nombre },
          { etiqueta: 'Adoptante', valor: solicitud.cliente?.nombre },
        ],
        textoConfirmar: 'Aprobar adopción',
      });
      if (!ok) return;
    }
    await aplicar(solicitud, accion.estadoNuevo);
  }

  async function alMotivo(motivo) {
    const solicitud = rechazando;
    const resultado = await aplicar(solicitud, 'RECHAZADA', motivo);
    // Si el servidor dice que ya cambió, el motivo ya no tiene sentido: se cierra (el aviso explica por qué).
    if (resultado.ok || requiereRecargaAdopcion(resultado.error)) setRechazando(null);
    return resultado;
  }

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar las solicitudes" error={error} onRetry={refetch} />;
  } else if (loading && !data) {
    contenido = (
      <>
        <p role="status" className="sr-only">
          Cargando solicitudes…
        </p>
        <ListaCargando />
      </>
    );
  } else if (solicitudes.length === 0) {
    contenido = (
      <EmptyState
        icono={PawPrint}
        titulo={estado === 'PENDIENTE' ? 'No hay solicitudes pendientes' : 'No hay solicitudes con ese estado'}
        descripcion={estado === 'PENDIENTE' ? 'Cuando alguien quiera adoptar a una de tus mascotas, su solicitud aparecerá aquí.' : 'Prueba con otro estado.'}
        accion={
          estado ? (
            <Button variante="secundario" onClick={() => setEstado('')}>
              Ver todas las solicitudes
            </Button>
          ) : null
        }
      />
    );
  } else {
    contenido = (
      <>
        <ul aria-label="Solicitudes de adopción" aria-busy={loading} className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {solicitudes.map((s) => (
            <SolicitudAdopcionTarjeta key={s.id} solicitud={s} rol={usuario?.rol} modo="personal" onAbrir={alAbrir} onAccion={alAccion} ocupado={cambio.enviando} />
          ))}
        </ul>
        {meta && meta.paginas > 1 && (
          <nav aria-label="Páginas de solicitudes" className="mt-5 flex items-center justify-between gap-3">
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
      <PageHeader titulo="Solicitudes de adopción" descripcion="Quienes quieren adoptar a tus mascotas. Aprueba una sola por mascota o rechaza con un motivo." />

      <ResumenPanel
        etiqueta="Resumen de solicitudes de adopción"
        items={[
          { titulo: 'En el listado', valor: meta?.total ?? solicitudes.length, nota: estado ? 'Con el estado elegido' : 'De todos los estados' },
          { titulo: 'Por responder', valor: contador.pendientes, nota: 'Familias esperando respuesta' },
          { titulo: 'Sin leer', valor: contador.noLeidas, nota: 'Aún no las abriste' },
        ]}
      />

      <div className="mb-4 w-full sm:w-56">
        <Field id="filtro-solicitudes-adopcion-panel" etiqueta="Estado">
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

      {contador.vencidas > 0 && (
        <Alert tipo="aviso" titulo="Solicitudes sin respuesta" className="mb-4">
          {`${contador.vencidas} ${contador.vencidas === 1 ? 'solicitud lleva' : 'solicitudes llevan'} más de ${DIAS_SOLICITUD_VENCIDA} días pendiente${contador.vencidas === 1 ? '' : 's'}. Respóndelas o ciérralas desde la lista de pendientes.`}
        </Alert>
      )}
      {aviso && (
        <Alert tipo="aviso" className="mb-4">
          {aviso}
        </Alert>
      )}

      {contenido}

      <MotivoDialog
        abierto={rechazando !== null}
        titulo="Rechazar la solicitud"
        descripcion={`Vas a rechazar la solicitud de ${rechazando?.cliente?.nombre ?? 'esta persona'} por ${rechazando?.mascota.nombre}. Verá el motivo que escribas.`}
        etiqueta="Motivo del rechazo"
        textoConfirmar="Rechazar solicitud"
        onConfirmar={alMotivo}
        onCerrar={() => setRechazando(null)}
      />
      {dialogo}
    </>
  );
}
