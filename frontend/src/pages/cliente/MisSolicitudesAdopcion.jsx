import { PawPrint } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import SolicitudAdopcionTarjeta from '../../components/adopcion/SolicitudAdopcionTarjeta';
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
import { cancelarSolicitudAdopcion, listarSolicitudesAdopcion } from '../../services/solicitudAdopcionService';
import { describirErrorAdopcion, infoEstadoSolicitud, ORDEN_ESTADOS_SOLICITUD, requiereRecargaAdopcion } from '../../utils/adopcion';

const LIMITE = 10;
const OPCIONES_ESTADO = [{ valor: '', etiqueta: 'Todos' }, ...ORDEN_ESTADOS_SOLICITUD.map((e) => ({ valor: e, etiqueta: infoEstadoSolicitud(e).etiqueta }))];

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
 * Mis solicitudes de adopción (CLIENTE): estado de cada una y, si se rechazó, el motivo. Filtro por estado y paginación. Solo se
 * puede cancelar una solicitud PENDIENTE (con confirmación); lo demás lo decide la clínica.
 * Estados: cargando (esqueleto), error (reintento), vacío (con enlace al catálogo) y lista.
 */
export default function MisSolicitudesAdopcion() {
  const { usuario } = useAuth();
  const { confirmar, dialogo } = useConfirmacion();
  const [estado, setEstado] = useState('');
  const [pagina, setPagina] = useState(1);
  const [aviso, setAviso] = useState(null);

  const { data, loading, error, refetch } = useFetch(
    (signal) => listarSolicitudesAdopcion({ limite: LIMITE, pagina, ...(estado ? { estado } : {}) }, { signal }),
    [estado, pagina],
  );
  const cancelacion = useMutation(cancelarSolicitudAdopcion, { mensajeExito: 'Solicitud cancelada.' });

  const solicitudes = data?.data ?? [];
  const meta = data?.meta;

  async function alAccion(accion, solicitud) {
    if (accion.clave !== 'cancelar') return;
    setAviso(null);
    const ok = await confirmar({
      titulo: 'Cancelar la solicitud',
      descripcion: 'La clínica ya no la revisará. Podrás volver a solicitar esta mascota si sigue disponible.',
      resumen: [
        { etiqueta: 'Mascota', valor: solicitud.mascota.nombre },
        { etiqueta: 'Clínica', valor: solicitud.mascota.clinica?.nombre },
      ],
      textoConfirmar: 'Cancelar solicitud',
      textoCancelar: 'Volver',
      variante: 'peligro',
    });
    if (!ok) return;
    const resultado = await cancelacion.ejecutar(solicitud.id);
    if (resultado.ok) refetch();
    else {
      setAviso(describirErrorAdopcion(resultado.error));
      if (requiereRecargaAdopcion(resultado.error)) refetch();
    }
  }

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar tus solicitudes" error={error} onRetry={refetch} />;
  } else if (loading && !data) {
    contenido = (
      <>
        <p role="status" className="sr-only">
          Cargando tus solicitudes…
        </p>
        <ListaCargando />
      </>
    );
  } else if (solicitudes.length === 0) {
    contenido = (
      <EmptyState
        icono={PawPrint}
        titulo={estado ? 'No hay solicitudes con ese estado' : 'Aún no has solicitado adoptar'}
        descripcion={estado ? 'Prueba con otro estado o muestra todas tus solicitudes.' : 'Mira las mascotas que buscan un hogar y envía tu primera solicitud.'}
        accion={
          estado ? (
            <Button variante="secundario" onClick={() => setEstado('')}>
              Ver todas
            </Button>
          ) : (
            <Link to="/adopcion" className={claseBoton()}>
              Ver mascotas en adopción
            </Link>
          )
        }
      />
    );
  } else {
    contenido = (
      <>
        <ul aria-label="Mis solicitudes de adopción" aria-busy={loading} className="flex flex-col gap-3">
          {solicitudes.map((s) => (
            <SolicitudAdopcionTarjeta key={s.id} solicitud={s} rol={usuario?.rol} modo="cliente" onAccion={alAccion} ocupado={cancelacion.enviando} />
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
      <PageHeader titulo="Mis solicitudes de adopción" descripcion="Sigue la respuesta de las clínicas a tus solicitudes." />

      <div className="mb-4 w-full sm:w-56">
        <Field id="filtro-solicitudes-adopcion" etiqueta="Estado">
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
