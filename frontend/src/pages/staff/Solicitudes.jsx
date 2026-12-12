import { useCallback, useId, useRef, useState } from 'react';
import { Inbox } from 'lucide-react';
import { useVeterinarios } from '../../components/citas/useVeterinarios';
import RechazoDialog from '../../components/solicitudes/RechazoDialog';
import SolicitudItem from '../../components/solicitudes/SolicitudItem';
import { describirErrorAceptar } from '../../components/solicitudes/mensajes';
import Alert from '../../components/ui/Alert';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import Field from '../../components/ui/Field';
import PageHeader from '../../components/ui/PageHeader';
import Select from '../../components/ui/Select';
import Skeleton from '../../components/ui/Skeleton';
import { useAuth } from '../../context/AuthContext';
import ResumenPanel from '../../components/panel/ResumenPanel';
import { useSolicitudes } from '../../context/SolicitudesProvider';
import { useToast } from '../../context/ToastProvider';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useFetch } from '../../hooks/useFetch';
import { extraerError } from '../../services/api';
import { aceptarSolicitud, listarSolicitudes, marcarLeida } from '../../services/citaService';
import { fechaLarga, hora } from '../../utils/formato';
import { ROLES } from '../../utils/roles';

const MODALIDAD = { PRESENCIAL: 'Presencial', VIRTUAL: 'Videoconsulta' };

function ListaCargando() {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">
        Cargando solicitudes…
      </p>
      <ul aria-hidden="true" className="flex flex-col gap-3">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex gap-3 rounded-xl border border-gray-200 bg-white p-4">
            <Skeleton className="h-11 w-11 shrink-0 rounded-lg" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
              <Skeleton className="h-3 w-3/4" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Bandeja de solicitudes de reserva (ADMIN_CLINICA y VETERINARIO): citas PENDIENTE por fecha ascendente.
 * Abrir una solicitud la marca como leída (solo el veterinario asignado; el administrador no). Aceptar confirma con un
 * resumen y revalida el horario en el servidor; rechazar exige un motivo. Tras cada acción se recarga la lista y el contador.
 */
export default function Solicitudes() {
  const { usuario } = useAuth();
  const esAdmin = usuario?.rol === ROLES.ADMIN_CLINICA;
  const esVet = usuario?.rol === ROLES.VETERINARIO;
  const toast = useToast();
  const { refrescar, pendientes, noLeidas } = useSolicitudes();
  const { confirmar, dialogo } = useConfirmacion();
  const idVencidas = useId();

  const [veterinarioId, setVeterinarioId] = useState('');
  const [incluirVencidas, setIncluirVencidas] = useState(false);
  const [aviso, setAviso] = useState(null); // { tipo, texto } de la última acción
  const [procesando, setProcesando] = useState(null); // id de la solicitud que se está aceptando
  const [porRechazar, setPorRechazar] = useState(null);
  const resumenRef = useRef(null);

  const veterinarios = useVeterinarios(esAdmin);
  const { data, loading, error, refetch, setData } = useFetch(
    (signal) =>
      listarSolicitudes({ veterinarioId: esAdmin ? veterinarioId || undefined : undefined, incluirVencidas }, { signal }),
    [esAdmin, veterinarioId, incluirVencidas],
  );

  const solicitudes = data?.data ?? null;
  const total = data?.meta?.total ?? solicitudes?.length ?? 0;

  const recargar = useCallback(() => {
    refetch();
    refrescar();
  }, [refetch, refrescar]);

  // Solo el veterinario asignado marca como leída (el administrador recibiría 403). Si falla no se molesta al usuario:
  // la operación es idempotente y la insignia se corrige en el siguiente sondeo.
  async function alAbrir(solicitud) {
    if (!esVet || solicitud.leida) return;
    try {
      await marcarLeida(solicitud.id);
      setData((previo) =>
        previo ? { ...previo, data: previo.data.map((s) => (s.id === solicitud.id ? { ...s, leida: true } : s)) } : previo,
      );
      refrescar();
    } catch {
      /* ver comentario */
    }
  }

  async function aceptar(s) {
    if (procesando) return;
    const confirmado = await confirmar({
      titulo: 'Aceptar solicitud',
      descripcion: 'La cita quedará confirmada y ocupará el horario del veterinario. El cliente la verá en «Mis citas».',
      resumen: [
        { etiqueta: 'Mascota', valor: [s.mascota?.nombre, s.mascota?.especie].filter(Boolean).join(' · ') },
        { etiqueta: 'Servicio', valor: s.servicio?.nombre },
        { etiqueta: 'Fecha y hora', valor: `${fechaLarga(s.fechaHora)} · ${hora(s.fechaHora)}` },
        { etiqueta: 'Modalidad', valor: MODALIDAD[s.modalidad] ?? s.modalidad },
        { etiqueta: 'Veterinario', valor: s.veterinario?.nombre },
        { etiqueta: 'Dueño', valor: s.cliente?.nombre },
      ],
      textoConfirmar: 'Aceptar solicitud',
    });
    if (!confirmado) return;

    setAviso(null);
    setProcesando(s.id);
    try {
      await aceptarSolicitud(s.id);
      toast.exito('Solicitud aceptada. La cita quedó confirmada.');
      recargar();
    } catch (err) {
      const info = describirErrorAceptar(extraerError(err));
      setAviso({ tipo: info.tipo, texto: info.texto });
      if (info.recargar) recargar();
    } finally {
      setProcesando(null);
      resumenRef.current?.focus();
    }
  }

  function alRechazada() {
    setPorRechazar(null);
    setAviso(null);
    toast.exito('Solicitud rechazada. El cliente verá el motivo.');
    recargar();
    resumenRef.current?.focus();
  }

  function alDesactualizada() {
    recargar();
  }

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar las solicitudes" error={error} onRetry={refetch} />;
  } else if (loading && !solicitudes) {
    contenido = <ListaCargando />;
  } else if (!solicitudes || solicitudes.length === 0) {
    contenido = (
      <EmptyState
        icono={Inbox}
        titulo="No tienes solicitudes pendientes"
        descripcion={
          esAdmin
            ? 'Cuando un cliente pida una cita, aparecerá aquí para que la aceptes o la rechaces.'
            : 'Cuando un cliente te pida una cita, aparecerá aquí para que la aceptes o la rechaces.'
        }
      />
    );
  } else {
    contenido = (
      <>
        <p ref={resumenRef} tabIndex={-1} role="status" className="mb-3 text-sm text-gray-600 focus:outline-none">
          {solicitudes.length === 1 ? '1 solicitud por responder' : `${solicitudes.length} solicitudes por responder`}
          {total > solicitudes.length && ` (mostrando las primeras ${solicitudes.length} de ${total})`}
        </p>
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white" aria-busy={loading}>
          {solicitudes.map((s) => (
            <SolicitudItem
              key={s.id}
              solicitud={s}
              ocupada={procesando === s.id}
              onAbrir={alAbrir}
              onAceptar={aceptar}
              onRechazar={setPorRechazar}
            />
          ))}
        </ul>
      </>
    );
  }

  return (
    <>
      <PageHeader
        titulo="Solicitudes"
        descripcion={
          esAdmin
            ? 'Citas que los clientes pidieron y esperan respuesta de la clínica.'
            : 'Citas que los clientes te pidieron y esperan tu respuesta.'
        }
      />

      <ResumenPanel
        etiqueta="Resumen de solicitudes"
        items={[
          { titulo: 'En la bandeja', valor: total, nota: 'Solicitudes por responder' },
          { titulo: 'Por responder', valor: pendientes, nota: 'Aún sin aceptar ni rechazar' },
          { titulo: 'Sin leer', valor: noLeidas, nota: 'Aún no las abriste' },
        ]}
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        {esAdmin && (
          <Field
            id="filtro-veterinario"
            etiqueta="Veterinario"
            className="sm:w-64"
            ayuda={veterinarios.error ? 'No se pudo cargar la lista de veterinarios.' : undefined}
          >
            <Select
              opciones={veterinarios.opciones}
              value={veterinarioId}
              onChange={(e) => setVeterinarioId(e.target.value)}
            />
          </Field>
        )}
        <label htmlFor={idVencidas} className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-medium text-gray-800">
          <input
            id={idVencidas}
            type="checkbox"
            role="switch"
            checked={incluirVencidas}
            onChange={(e) => setIncluirVencidas(e.target.checked)}
            className="h-5 w-5 rounded border-gray-300 text-primary focus:ring-primary"
          />
          Mostrar vencidas
        </label>
      </div>

      {aviso && (
        <Alert tipo={aviso.tipo} className="mb-4">
          {aviso.texto}
        </Alert>
      )}

      {contenido}

      <RechazoDialog
        cita={porRechazar}
        onCerrar={() => setPorRechazar(null)}
        onRechazada={alRechazada}
        onDesactualizada={alDesactualizada}
      />
      {dialogo}
    </>
  );
}
