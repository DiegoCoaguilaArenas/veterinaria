import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarPlus, Stethoscope, Video } from 'lucide-react';
import CargaLista from '../reserva/CargaLista';
import OpcionRadio from '../reserva/OpcionRadio';
import PasoFechaHora from '../reserva/PasoFechaHora';
import PasoServicio from '../reserva/PasoServicio';
import PasoVeterinario from '../reserva/PasoVeterinario';
import { validarFechaHora } from '../reserva/reservaUtils';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Card from '../ui/Card';
import EmptyState from '../ui/EmptyState';
import Field from '../ui/Field';
import Modal from '../ui/Modal';
import Select from '../ui/Select';
import Textarea from '../ui/Textarea';
import { useAuth } from '../../context/AuthContext';
import { useTenant } from '../../context/TenantProvider';
import { useToast } from '../../context/ToastProvider';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useDisponibilidad } from '../../hooks/useDisponibilidad';
import { useFetch } from '../../hooks/useFetch';
import { extraerError } from '../../services/api';
import { crearCita } from '../../services/citaService';
import { listarVeterinariosPublicos } from '../../services/clinicaService';
import { listarServicios } from '../../services/servicioService';
import { estadoDeHora, textoBloques } from '../../utils/disponibilidad';
import { aDateLocal, isoConOffset } from '../../utils/fecha';
import { duracion, fechaHora, precio } from '../../utils/formato';
import { ROLES } from '../../utils/roles';
import PasoPacienteStaff from './PasoPacienteStaff';

const PASOS = ['Paciente', 'Mascota', 'Servicio', 'Veterinario', 'Fecha y hora', 'Modalidad y motivo', 'Resumen'];
const P_PACIENTE = 0;
const P_MASCOTA = 1;
const P_SERVICIO = 2;
const P_VETERINARIO = 3;
const P_FECHA = 4;
const ULTIMO = PASOS.length - 1;

const MODALIDADES = [
  { valor: 'PRESENCIAL', etiqueta: 'Presencial', detalle: 'El paciente acude a la clínica.', icono: Stethoscope },
  {
    valor: 'VIRTUAL',
    etiqueta: 'Virtual',
    detalle: 'Videoconsulta: el veterinario inicia la sesión y el cliente verá el enlace en «Mis citas».',
    icono: Video,
  },
];
const NOMBRE_MODALIDAD = { PRESENCIAL: 'Presencial', VIRTUAL: 'Virtual (videoconsulta)' };

const ESTADO_INICIAL = {
  paso: 0,
  paciente: null,
  mascotaId: '',
  servicio: null,
  veterinarioId: '',
  fecha: '',
  hora: '',
  modalidad: 'PRESENCIAL',
  motivo: '',
};

function Contenido({ onCerrar, onCreada }) {
  const { usuario } = useAuth();
  const { clinica } = useTenant();
  const toast = useToast();
  const { confirmar, dialogo } = useConfirmacion();
  const esVet = usuario?.rol === ROLES.VETERINARIO;

  const [datos, setDatos] = useState(ESTADO_INICIAL);
  const { paso, paciente, mascotaId, servicio, veterinarioId, fecha, hora, modalidad, motivo } = datos;
  const [aviso, setAviso] = useState(null); // { tipo, texto } sobre el paso actual
  const [erroresFecha, setErroresFecha] = useState({});
  const [enviando, setEnviando] = useState(false);
  const tituloRef = useRef(null);
  const primerRender = useRef(true);

  const cambiar = (valores) => setDatos((previo) => ({ ...previo, ...valores }));
  const irA = (numero, nuevoAviso = null, valores = {}) => {
    setDatos((previo) => ({ ...previo, ...valores, paso: numero }));
    setAviso(nuevoAviso);
    setErroresFecha({});
  };

  const servicios = useFetch((signal) => listarServicios({ activo: true }, { signal }), []);
  const clinicaId = clinica?.id;
  const veterinarios = useFetch((signal) => listarVeterinariosPublicos(clinicaId, { signal }), [clinicaId], {
    enabled: !esVet && Boolean(clinicaId),
  });

  // Al cambiar de paso el foco pasa al título para que el lector de pantalla anuncie el nuevo paso.
  useEffect(() => {
    if (primerRender.current) {
      primerRender.current = false;
      return;
    }
    tituloRef.current?.focus();
  }, [paso]);

  // Horario del veterinario en la fecha elegida (el veterinario programa a su nombre).
  const disponibilidad = useDisponibilidad(clinicaId, esVet ? usuario?.id : veterinarioId, fecha);
  const mascota = paciente?.mascotas?.find((m) => m.id === mascotaId);
  const veterinario = veterinarios.data?.find((v) => v.id === veterinarioId);
  const nombreVeterinario = esVet ? usuario?.nombre : veterinario?.nombre;
  const ahora = new Date();

  function problemaDelPaso(numero) {
    if (numero === P_PACIENTE && !paciente) return { texto: 'Elige un paciente para continuar.' };
    if (numero === P_MASCOTA && !mascotaId) return { texto: 'Elige la mascota que será atendida.' };
    if (numero === P_SERVICIO && !servicio) return { texto: 'Elige un servicio para continuar.' };
    if (numero === P_VETERINARIO && !esVet && !veterinarioId) return { texto: 'Elige un veterinario para continuar.' };
    if (numero === P_FECHA) {
      const e = validarFechaHora(fecha, hora, ahora);
      if (Object.keys(e).length > 0) return { errores: e };
    }
    return null;
  }

  // Estado de la hora elegida frente al horario del veterinario ('LIBRE' si aún no se conoce).
  const duracionMin = servicio?.duracionMin ?? 30;
  const datosHorario = disponibilidad.loading || disponibilidad.error ? null : disponibilidad.data;
  const estadoHora = hora ? estadoDeHora(datosHorario, hora, duracionMin) : 'LIBRE';
  const fueraDeHorario = estadoHora === 'FUERA';

  async function siguiente() {
    const problema = problemaDelPaso(paso);
    if (problema) {
      setAviso(problema.texto ? { tipo: 'error', texto: problema.texto } : null);
      setErroresFecha(problema.errores ?? {});
      return;
    }
    if (paso === P_FECHA) {
      if (estadoHora === 'OCUPADA') {
        setErroresFecha({ hora: 'Ese horario ya está ocupado por otra cita confirmada del veterinario. Elige otra hora.' });
        return;
      }
      // Fuera de horario NO se bloquea: se muestra una ventana de aviso que el usuario debe confirmar.
      if (fueraDeHorario) {
        const ok = await confirmar({
          titulo: 'Fuera de horario',
          descripcion: `Esta hora está fuera del horario de atención de ${nombreVeterinario ?? 'el veterinario'}. ¿Quieres programar la cita de todos modos?`,
          resumen: [
            { etiqueta: 'Veterinario', valor: nombreVeterinario },
            { etiqueta: 'Fecha y hora', valor: fechaHora(aDateLocal(fecha, hora)) },
            { etiqueta: 'Su horario ese día', valor: textoBloques(datosHorario?.bloques) },
          ],
          textoConfirmar: 'Programar de todos modos',
          textoCancelar: 'Elegir otra hora',
          rol: 'alertdialog',
        });
        if (!ok) return;
      }
    }
    irA(Math.min(paso + 1, ULTIMO));
  }

  async function programar() {
    const errores = validarFechaHora(fecha, hora, ahora);
    if (Object.keys(errores).length > 0) {
      irA(P_FECHA);
      setErroresFecha(errores);
      return;
    }

    const resumen = [
      { etiqueta: 'Paciente', valor: paciente.nombre },
      ...(paciente.emailEnmascarado ? [{ etiqueta: 'Correo', valor: paciente.emailEnmascarado }] : []),
      { etiqueta: 'Mascota', valor: [mascota?.nombre, mascota?.especie].filter(Boolean).join(' · ') },
      { etiqueta: 'Servicio', valor: servicio.nombre },
      { etiqueta: 'Veterinario', valor: nombreVeterinario },
      { etiqueta: 'Fecha y hora', valor: fechaHora(aDateLocal(fecha, hora)) },
      { etiqueta: 'Modalidad', valor: NOMBRE_MODALIDAD[modalidad] },
      ...(motivo.trim() ? [{ etiqueta: 'Motivo', valor: motivo.trim() }] : []),
    ];
    const ok = await confirmar({
      titulo: 'Programar la cita',
      descripcion: 'Se creará una cita confirmada para este paciente.',
      resumen,
      aviso: 'Los datos del paciente se usan solo para gestionar esta cita. El cliente la verá en «Mis citas».',
      textoConfirmar: 'Programar cita',
    });
    if (!ok) return;

    const payload = {
      servicioId: servicio.id,
      mascotaId,
      fechaHora: isoConOffset(fecha, hora),
      modalidad,
      // El veterinario programa a su nombre (el servidor usa el suyo); el administrador elige uno.
      ...(esVet ? {} : { veterinarioId }),
      ...(motivo.trim() ? { motivo: motivo.trim() } : {}),
    };

    setEnviando(true);
    setAviso(null);
    try {
      const creada = await crearCita(payload);
      toast.exito('Cita programada y confirmada');
      onCreada?.(creada);
    } catch (err) {
      manejarError(extraerError(err));
    } finally {
      setEnviando(false);
    }
  }

  function manejarError(error) {
    const { codigo, status, mensaje } = error;
    if (codigo === 'HORARIO_NO_DISPONIBLE' || (status === 409 && codigo !== 'SOLICITUD_DUPLICADA')) {
      irA(P_FECHA, {
        tipo: 'error',
        texto: 'Ese horario ya está ocupado por otra cita confirmada del veterinario. Elige otra hora u otro día.',
      });
    } else if (codigo === 'SOLICITUD_DUPLICADA') {
      irA(P_FECHA, {
        tipo: 'error',
        texto: 'Esta mascota ya tiene una cita o una solicitud en un horario que se solapa. Elige otra hora u otro día.',
      });
    } else if (codigo === 'FECHA_INVALIDA') {
      irA(P_FECHA, { tipo: 'error', texto: mensaje });
    } else if (codigo === 'NO_ES_VETERINARIO_ASIGNADO' || status === 403) {
      setAviso({
        tipo: 'aviso',
        texto: 'Como veterinario solo puedes programar citas a tu nombre. Si necesitas agendar con otro colega, pídeselo al administrador.',
      });
    } else if (codigo === 'SERVICIO_INACTIVO') {
      irA(P_SERVICIO, { tipo: 'error', texto: mensaje }, { servicio: null });
      servicios.refetch();
    } else if (codigo === 'VETERINARIO_INVALIDO') {
      irA(P_VETERINARIO, { tipo: 'error', texto: mensaje }, { veterinarioId: '' });
      veterinarios.refetch();
    } else if (codigo === 'MASCOTA_NO_ENCONTRADA') {
      irA(P_MASCOTA, { tipo: 'error', texto: mensaje }, { mascotaId: '' });
    } else {
      setAviso({ tipo: 'error', texto: mensaje });
    }
  }

  let cuerpo;
  if (paso === P_PACIENTE) {
    cuerpo = (
      <PasoPacienteStaff
        paciente={paciente}
        confirmar={confirmar}
        // Cambiar de paciente descarta la mascota elegida (era de otro dueño).
        onElegir={(p) => cambiar({ paciente: p, ...(p.id !== paciente?.id ? { mascotaId: '' } : {}) })}
      />
    );
  } else if (paso === P_MASCOTA) {
    const lista = { data: paciente?.mascotas ?? [], loading: false, error: null, refetch: () => {} };
    cuerpo = (
      <CargaLista
        lista={lista}
        vacio={
          <EmptyState
            titulo="Este paciente no tiene mascotas"
            descripcion="El cliente debe registrar a su mascota desde su cuenta para que puedas programarle una cita."
          />
        }
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Mascota de {paciente?.nombre}</legend>
          {lista.data.map((m) => (
            <OpcionRadio key={m.id} name="mascota" value={m.id} checked={mascotaId === m.id} onChange={() => cambiar({ mascotaId: m.id })}>
              <span className="min-w-0">
                <span className="block font-medium text-gray-900">{m.nombre}</span>
                <span className="block text-sm text-gray-600">{m.especie}</span>
              </span>
            </OpcionRadio>
          ))}
        </fieldset>
      </CargaLista>
    );
  } else if (paso === P_SERVICIO) {
    cuerpo = (
      <PasoServicio
        servicios={servicios}
        valor={servicio?.id ?? ''}
        onElegir={(s) => cambiar({ servicio: s, modalidad: s.nombreIcono === 'Video' ? 'VIRTUAL' : 'PRESENCIAL' })}
      />
    );
  } else if (paso === P_VETERINARIO) {
    cuerpo = esVet ? (
      <Field id="nueva-cita-veterinario" etiqueta="Veterinario" ayuda="Las citas que programas quedan a tu nombre.">
        <Select disabled value="yo" opciones={[{ valor: 'yo', etiqueta: usuario?.nombre ?? 'Tú' }]} />
      </Field>
    ) : (
      <PasoVeterinario veterinarios={veterinarios} valor={veterinarioId} onElegir={(id) => cambiar({ veterinarioId: id })} />
    );
  } else if (paso === P_FECHA) {
    cuerpo = (
      <PasoFechaHora
        fecha={fecha}
        hora={hora}
        ahora={ahora}
        errores={erroresFecha}
        disponibilidad={disponibilidad}
        duracionMin={duracionMin}
        nombreVeterinario={nombreVeterinario}
        modoPersonal
        onCambiar={(valores) => {
          cambiar(valores);
          setErroresFecha({});
          setAviso(null);
        }}
      />
    );
  } else if (paso === 5) {
    cuerpo = (
      <div className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-gray-800">Modalidad</legend>
          {MODALIDADES.map(({ valor, etiqueta, detalle, icono: Icono }) => (
            <OpcionRadio key={valor} name="modalidad" value={valor} checked={modalidad === valor} onChange={() => cambiar({ modalidad: valor })}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Icono size={20} aria-hidden="true" />
              </span>
              <span>
                <span className="block font-medium text-gray-900">{etiqueta}</span>
                <span className="block text-sm text-gray-600">{detalle}</span>
              </span>
            </OpcionRadio>
          ))}
        </fieldset>
        <Field id="nueva-cita-motivo" etiqueta="Motivo de la consulta (opcional)" ayuda="Máximo 500 caracteres.">
          <Textarea rows={3} maxLength={500} value={motivo} onChange={(e) => cambiar({ motivo: e.target.value })} />
        </Field>
      </div>
    );
  } else {
    let cuando = '';
    try {
      cuando = fechaHora(aDateLocal(fecha, hora));
    } catch {
      cuando = '';
    }
    const detalleServicio = [duracion(servicio?.duracionMin), precio(servicio?.precio)].filter(Boolean).join(' · ');
    const filas = [
      ['Paciente', paciente?.nombre],
      ['Mascota', [mascota?.nombre, mascota?.especie].filter(Boolean).join(' · ')],
      ['Servicio', servicio ? `${servicio.nombre}${detalleServicio ? ` (${detalleServicio})` : ''}` : ''],
      ['Veterinario', nombreVeterinario],
      ['Fecha y hora', cuando],
      ['Modalidad', NOMBRE_MODALIDAD[modalidad]],
      ['Motivo', motivo.trim() || 'Sin motivo indicado'],
    ];
    cuerpo = (
      <div className="flex flex-col gap-3">
        <Card>
          <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[9rem_1fr]">
            {filas.map(([etiqueta, valor]) => (
              <div key={etiqueta} className="contents">
                <dt className="text-gray-600">{etiqueta}</dt>
                <dd className="break-words font-medium text-gray-900">{valor}</dd>
              </div>
            ))}
          </dl>
        </Card>
        {fueraDeHorario && (
          <Alert tipo="aviso">Esta cita queda fuera del horario de atención del veterinario (la confirmaste en el paso anterior).</Alert>
        )}
        <p className="text-sm text-gray-600">La cita se crea confirmada: ocupa el horario y el cliente la verá en «Mis citas».</p>
      </div>
    );
  }

  const pie = (
    <>
      {paso === 0 ? (
        <Button variante="secundario" onClick={onCerrar} disabled={enviando}>
          Cancelar
        </Button>
      ) : (
        <Button variante="secundario" icono={ArrowLeft} onClick={() => irA(paso - 1)} disabled={enviando}>
          Atrás
        </Button>
      )}
      {paso === ULTIMO ? (
        <Button icono={CalendarPlus} onClick={programar} cargando={enviando}>
          Programar cita
        </Button>
      ) : (
        <Button onClick={siguiente}>
          Siguiente
          <ArrowRight size={16} aria-hidden="true" />
        </Button>
      )}
    </>
  );

  return (
    <>
      <Modal
        abierto
        titulo="Nueva cita"
        tamano="lg"
        onCerrar={enviando ? undefined : onCerrar}
        cerrarAlClickFuera={false}
        pie={pie}
      >
        <nav aria-label="Progreso de la cita" className="mb-4">
          <p className="mb-2 text-sm font-medium text-gray-700" aria-live="polite">
            Paso {paso + 1} de {PASOS.length}
          </p>
          <ol className="flex gap-1.5">
            {PASOS.map((nombre, i) => (
              <li
                key={nombre}
                aria-current={i === paso ? 'step' : undefined}
                className={`h-1.5 flex-1 rounded-full ${i < paso ? 'bg-primary' : i === paso ? 'bg-primary/70' : 'bg-gray-200'}`}
              >
                <span className="sr-only">
                  {nombre}
                  {i < paso ? ' (completado)' : ''}
                </span>
              </li>
            ))}
          </ol>
        </nav>

        <section aria-labelledby="nueva-cita-titulo-paso">
          <h3
            id="nueva-cita-titulo-paso"
            ref={tituloRef}
            tabIndex={-1}
            className="mb-3 text-base font-semibold text-gray-900 focus:outline-none"
          >
            {PASOS[paso]}
          </h3>
          {aviso && (
            <Alert tipo={aviso.tipo} className="mb-4">
              {aviso.texto}
            </Alert>
          )}
          {cuerpo}
        </section>
      </Modal>
      {dialogo}
    </>
  );
}

/**
 * Programar una cita para un paciente (ADMIN_CLINICA y VETERINARIO). La cita nace CONFIRMADA y ocupa el horario.
 * Siete pasos: paciente → mascota → servicio → veterinario (fijo si eres veterinario) → fecha y hora → modalidad y
 * motivo → resumen y confirmación (`useConfirmacion`, con los datos del paciente).
 *
 * Props: `abierto`, `onCerrar()`, `onCreada(cita)` (el diálogo no se cierra solo: quien lo usa lo cierra y recarga la agenda).
 * Se monta solo mientras está abierto, así su estado se reinicia en cada apertura.
 */
export default function NuevaCitaStaff({ abierto, onCerrar, onCreada }) {
  if (!abierto) return null;
  return <Contenido onCerrar={onCerrar} onCreada={onCreada} />;
}
