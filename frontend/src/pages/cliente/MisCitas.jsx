import { useMemo, useState } from 'react';
import { CalendarX } from 'lucide-react';
import { Link } from 'react-router-dom';
import TarjetaCita from '../../components/cliente/TarjetaCita';
import ResenaForm from '../../components/resenas/ResenaForm';
import HistoriaPanel from '../../components/historia/HistoriaPanel';
import Alert from '../../components/ui/Alert';
import Button, { claseBoton } from '../../components/ui/Button';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import Field from '../../components/ui/Field';
import Modal from '../../components/ui/Modal';
import PageHeader from '../../components/ui/PageHeader';
import Skeleton from '../../components/ui/Skeleton';
import Textarea from '../../components/ui/Textarea';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { cancelarCita, listarCitas } from '../../services/citaService';
import { listarMisResenas } from '../../services/resenaService';
import { rangoPasado, rangoProximo } from '../../utils/fecha';
import { fechaHora } from '../../utils/formato';

const CONSEJOS_VISITA = ['Llega 10 minutos antes.', 'Trae el carnet de vacunación.', 'Anota tus preguntas para el veterinario.'];

const PESTANAS = [
  { id: 'proximas', etiqueta: 'Próximas' },
  { id: 'historial', etiqueta: 'Historial' },
];

// Una videoconsulta EN_CURSO puede haber empezado hace rato: la lista de próximas arranca unas horas antes de "ahora".
const MARGEN_EN_CURSO_MS = 4 * 60 * 60 * 1000;

function rangoDe(pestana, ahora) {
  if (pestana === 'historial') return rangoPasado(180, ahora);
  return {
    desde: new Date(ahora.getTime() - MARGEN_EN_CURSO_MS).toISOString(),
    hasta: rangoProximo(90, ahora).hasta,
  };
}

function ListaCargando() {
  return (
    <ul aria-hidden="true" className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex gap-3 rounded-2xl border border-gray-200 bg-white p-4">
          <Skeleton className="h-11 w-11 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Mis citas (CLIENTE): próximas (ahora → +90 días) e historial (−180 días → ahora), con cancelación.
 * En «Próximas», las solicitudes enviadas (PENDIENTE) y las rechazadas (RECHAZADA, con su motivo) van en su propia
 * sección «Solicitudes enviadas», aparte de las citas ya confirmadas.
 */
export default function MisCitas() {
  const [pestana, setPestana] = useState('proximas');
  const esProximas = pestana === 'proximas';
  const [porCancelar, setPorCancelar] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [conDiagnostico, setConDiagnostico] = useState(null); // cita COMPLETADA cuyo diagnóstico se está viendo
  const [porCalificar, setPorCalificar] = useState(null); // cita COMPLETADA que se está calificando

  // Las reseñas solo hacen falta en el historial (allí están las citas completadas). Si fallan, no se ofrece calificar.
  const misResenas = useFetch((signal) => listarMisResenas({ signal }), [], { enabled: !esProximas });
  const resenaDe = (cita) => misResenas.data?.find((r) => r.citaId === cita.id) ?? null;
  const puedeCalificar = Array.isArray(misResenas.data);

  const { data, loading, error, refetch } = useFetch(
    (signal) => listarCitas(rangoDe(pestana, new Date()), { signal }),
    [pestana],
  );

  // Se evalúa tras la respuesta, con la cita que se estaba cancelando todavía abierta.
  const cancelacion = useMutation(cancelarCita, {
    mensajeExito: () => (porCancelar?.estado === 'PENDIENTE' ? 'Solicitud cancelada' : 'Cita cancelada'),
  });

  const citas = useMemo(() => {
    if (!data) return null;
    const ahora = Date.now();
    const porFecha = (a, b) => new Date(a.fechaHora) - new Date(b.fechaHora);
    if (pestana === 'historial') {
      return data.filter((c) => c.estado !== 'EN_CURSO').sort((a, b) => porFecha(b, a));
    }
    return data
      .filter((c) => c.estado === 'EN_CURSO' || new Date(c.fechaHora).getTime() >= ahora)
      .sort(porFecha);
  }, [data, pestana]);

  // Solicitudes (esperando respuesta) y su respuesta negativa, separadas de las citas confirmadas.
  const { solicitudes, resto } = useMemo(() => {
    if (!citas || pestana !== 'proximas') return { solicitudes: [], resto: citas ?? [] };
    const esSolicitud = (c) => c.estado === 'PENDIENTE' || c.estado === 'RECHAZADA';
    return { solicitudes: citas.filter(esSolicitud), resto: citas.filter((c) => !esSolicitud(c)) };
  }, [citas, pestana]);

  // La primera cita confirmada (o en curso) se destaca como «Tu próxima cita»; el resto va debajo.
  const proxima = esProximas ? (resto.find((c) => c.estado === 'CONFIRMADA' || c.estado === 'EN_CURSO') ?? null) : null;
  const masCitas = proxima ? resto.filter((c) => c.id !== proxima.id) : resto;

  function abrirCancelacion(cita) {
    cancelacion.limpiar();
    setMotivo('');
    setPorCancelar(cita);
  }

  async function confirmarCancelacion() {
    const { ok } = await cancelacion.ejecutar(porCancelar.id, motivo.trim());
    if (ok) {
      setPorCancelar(null);
      refetch();
    }
  }

  function alTeclear(evento, indice) {
    const delta = { ArrowRight: 1, ArrowLeft: -1 }[evento.key];
    if (!delta) return;
    evento.preventDefault();
    const siguiente = PESTANAS[(indice + delta + PESTANAS.length) % PESTANAS.length];
    setPestana(siguiente.id);
    document.getElementById(`pestana-${siguiente.id}`)?.focus();
  }

  return (
    <>
      <PageHeader titulo="Mis citas" descripcion="Tus próximas citas y tu historial." />

      <div role="tablist" aria-label="Tipo de citas" className="mb-5 inline-flex gap-1 rounded-xl bg-gray-100 p-1">
        {PESTANAS.map(({ id, etiqueta }, indice) => {
          const activa = pestana === id;
          return (
            <button
              key={id}
              id={`pestana-${id}`}
              type="button"
              role="tab"
              aria-selected={activa}
              aria-controls="panel-citas"
              tabIndex={activa ? 0 : -1}
              onClick={() => setPestana(id)}
              onKeyDown={(e) => alTeclear(e, indice)}
              className={`min-h-[44px] rounded-lg px-5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
                activa ? 'bg-primary text-primary-foreground' : 'text-gray-700 hover:text-gray-900'
              }`}
            >
              {etiqueta}
            </button>
          );
        })}
      </div>

      <div id="panel-citas" role="tabpanel" aria-labelledby={`pestana-${pestana}`} aria-busy={loading}>
        {error && <ErrorState error={error} onRetry={refetch} />}

        {!error && loading && !citas && (
          <>
            <p role="status" className="sr-only">
              Cargando citas…
            </p>
            <ListaCargando />
          </>
        )}

        {!error && citas && citas.length === 0 && (
          <EmptyState
            icono={CalendarX}
            titulo={esProximas ? 'No tienes citas próximas' : 'Aún no tienes historial'}
            descripcion={
              esProximas
                ? 'Busca una clínica cercana y reserva la cita de tu mascota.'
                : 'Aquí verás tus citas de los últimos 6 meses.'
            }
            accion={
              esProximas ? (
                <Link to="/clinicas" className={claseBoton()}>
                  Reservar una cita
                </Link>
              ) : null
            }
          />
        )}

        {!error && citas && citas.length > 0 && (
          <div className={esProximas ? 'grid items-start gap-6 lg:grid-cols-[1fr_20rem]' : ''}>
            <div className="flex flex-col gap-6">
            {solicitudes.length > 0 && (
              <section aria-labelledby="titulo-solicitudes">
                <h2 id="titulo-solicitudes" className="mb-1 text-base font-semibold text-gray-900">
                  Solicitudes enviadas
                </h2>
                <p className="mb-3 text-sm text-gray-600">
                  Estas citas aún no están confirmadas: la clínica debe aceptarlas.
                </p>
                <ul className="flex flex-col gap-3">
                  {solicitudes.map((c) => (
                    <TarjetaCita key={c.id} cita={c} onCancelar={abrirCancelacion} />
                  ))}
                </ul>
              </section>
            )}
            {proxima && (
              <section aria-labelledby="titulo-proxima-cita">
                <h2 id="titulo-proxima-cita" className="mb-3 font-marca text-lg font-semibold text-primary">
                  Tu próxima cita
                </h2>
                <ul className="flex flex-col gap-3">
                  <TarjetaCita cita={proxima} destacada onCancelar={abrirCancelacion} onActualizar={refetch} onVerHistoria={setConDiagnostico} />
                </ul>
              </section>
            )}
            {masCitas.length > 0 && (
              <section aria-labelledby={solicitudes.length > 0 || proxima ? 'titulo-confirmadas' : undefined}>
                {(solicitudes.length > 0 || proxima) && (
                  <h2 id="titulo-confirmadas" className="mb-3 text-base font-semibold text-gray-900">
                    {proxima ? 'Más citas' : 'Próximas citas'}
                  </h2>
                )}
                <ul className="flex flex-col gap-3">
                  {masCitas.map((c) => (
                    <TarjetaCita
                      key={c.id}
                      cita={c}
                      onCancelar={abrirCancelacion}
                      onActualizar={refetch}
                      onVerHistoria={setConDiagnostico}
                      resena={resenaDe(c)}
                      onCalificar={puedeCalificar ? setPorCalificar : undefined}
                    />
                  ))}
                </ul>
              </section>
            )}
            </div>
            {esProximas && (
              <aside aria-labelledby="antes-visita" className="rounded-2xl border border-gray-200 bg-gray-100 p-5">
                <h2 id="antes-visita" className="text-lg font-semibold text-primary">
                  Antes de tu visita
                </h2>
                <p className="mb-3 text-sm text-gray-600">Unos pasos sencillos para que la consulta sea más cómoda.</p>
                <ol className="flex flex-col gap-2">
                  {CONSEJOS_VISITA.map((c, i) => (
                    <li key={c} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2.5 text-sm text-gray-800">
                      <span aria-hidden="true" className="rounded-lg bg-gray-100 px-2 py-1 text-xs font-bold text-primary">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      {c}
                    </li>
                  ))}
                </ol>
                <p className="mt-3 rounded-xl bg-white px-3 py-2.5 text-xs text-gray-600">
                  <strong className="block text-sm font-semibold text-primary">¿Necesitas cambiar la hora?</strong>
                  Contacta con la clínica para consultar opciones.
                </p>
              </aside>
            )}
          </div>
        )}
      </div>

      {/* Diagnóstico de una cita COMPLETADA (solo lectura). El panel se monta solo mientras está abierto. */}
      <Modal
        abierto={Boolean(conDiagnostico)}
        titulo={conDiagnostico ? `Diagnóstico de ${conDiagnostico.mascota?.nombre ?? 'tu mascota'}` : 'Diagnóstico'}
        onCerrar={() => setConDiagnostico(null)}
        pie={
          <Button variante="secundario" onClick={() => setConDiagnostico(null)}>
            Cerrar
          </Button>
        }
      >
        {conDiagnostico && (
          <>
            <p className="mb-3 text-sm text-gray-600">
              {conDiagnostico.servicio?.nombre} · {fechaHora(conDiagnostico.fechaHora)}
              {conDiagnostico.veterinario?.nombre && ` · ${conDiagnostico.veterinario.nombre}`}
            </p>
            <HistoriaPanel key={conDiagnostico.id} cita={conDiagnostico} soloLectura />
          </>
        )}
      </Modal>

      <ResenaForm
        cita={porCalificar}
        resena={porCalificar ? resenaDe(porCalificar) : null}
        onCerrar={() => setPorCalificar(null)}
        onGuardada={() => {
          setPorCalificar(null);
          misResenas.refetch();
        }}
      />

      <ConfirmDialog
        abierto={Boolean(porCancelar)}
        titulo={porCancelar?.estado === 'PENDIENTE' ? 'Cancelar solicitud' : 'Cancelar cita'}
        mensaje={
          porCancelar
            ? `¿Cancelar ${porCancelar.estado === 'PENDIENTE' ? 'la solicitud' : 'la cita'} de ${porCancelar.mascota?.nombre ?? 'tu mascota'} (${porCancelar.servicio?.nombre ?? 'cita'}) del ${fechaHora(porCancelar.fechaHora)}?`
            : ''
        }
        textoConfirmar={porCancelar?.estado === 'PENDIENTE' ? 'Cancelar solicitud' : 'Cancelar cita'}
        textoCancelar={porCancelar?.estado === 'PENDIENTE' ? 'Conservar solicitud' : 'Conservar cita'}
        peligro
        cargando={cancelacion.enviando}
        onConfirmar={confirmarCancelacion}
        onCancelar={() => setPorCancelar(null)}
      >
        <div className="mt-3 flex flex-col gap-3">
          <Field id="motivo-cancelacion" etiqueta="Motivo (opcional)">
            <Textarea rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </Field>
          {cancelacion.error && <Alert tipo="error">{cancelacion.error.mensaje}</Alert>}
        </div>
      </ConfirmDialog>
    </>
  );
}
