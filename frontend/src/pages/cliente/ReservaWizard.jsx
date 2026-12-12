import { useEffect, useReducer, useRef } from 'react';
import { ArrowLeft, ArrowRight, Send } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import PasoConfirmacion from '../../components/reserva/PasoConfirmacion';
import PasoFechaHora from '../../components/reserva/PasoFechaHora';
import PasoMascota from '../../components/reserva/PasoMascota';
import PasoModalidad from '../../components/reserva/PasoModalidad';
import PasoServicio from '../../components/reserva/PasoServicio';
import PasoVeterinario from '../../components/reserva/PasoVeterinario';
import { validarFechaHora } from '../../components/reserva/reservaUtils';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import PageHeader from '../../components/ui/PageHeader';
import { useTenant } from '../../context/TenantProvider';
import { useDisponibilidad } from '../../hooks/useDisponibilidad';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { detallesPorCampo } from '../../services/api';
import { crearCita } from '../../services/citaService';
import { listarVeterinariosPublicos } from '../../services/clinicaService';
import { listarMascotas } from '../../services/mascotaService';
import { listarServiciosPublicos } from '../../services/servicioService';
import { estadoDeHora } from '../../utils/disponibilidad';
import { aDateLocal, isoConOffset } from '../../utils/fecha';
import { fechaHora } from '../../utils/formato';

const PASOS = ['Servicio', 'Veterinario', 'Mascota', 'Fecha y hora', 'Modalidad', 'Confirmación'];
const PASO_FECHA = 3;
const ULTIMO = PASOS.length - 1;

// Campo del payload de la API -> paso del asistente donde se corrige.
const CAMPO_A_PASO = { servicioId: 0, veterinarioId: 1, mascotaId: 2, fechaHora: 3, modalidad: 4, motivo: 5 };

const estadoInicial = {
  paso: 0,
  servicioId: '',
  veterinarioId: '',
  mascotaId: '',
  fecha: '',
  hora: '',
  modalidad: 'PRESENCIAL',
  motivo: '',
  aviso: null, // mensaje de error del servidor o de una regla (se muestra sobre el paso)
  errores: {}, // errores por campo del paso actual: { fecha, hora, motivo }
};

function reducer(estado, accion) {
  switch (accion.tipo) {
    case 'ELEGIR_SERVICIO':
      // VIRTUAL se preselecciona si el servicio usa el icono Video; el cliente puede cambiarlo en el paso 5.
      return {
        ...estado,
        servicioId: accion.id,
        modalidad: accion.esVideo ? 'VIRTUAL' : 'PRESENCIAL',
        errores: {},
      };
    case 'CAMPO':
      return { ...estado, ...accion.valores, errores: {} };
    case 'SIGUIENTE':
      return { ...estado, paso: Math.min(estado.paso + 1, ULTIMO), aviso: null, errores: {} };
    case 'ATRAS':
      return { ...estado, paso: Math.max(estado.paso - 1, 0), aviso: null, errores: {} };
    case 'IR':
      // `limpiar`: campos a vaciar (p. ej. el servicio que ya no está activo). El resto de la selección se conserva.
      return { ...estado, ...accion.limpiar, paso: accion.paso, aviso: accion.aviso ?? null, errores: accion.errores ?? {} };
    case 'ERRORES':
      return { ...estado, errores: accion.errores, aviso: accion.aviso ?? null };
    default:
      return estado;
  }
}

function IndicadorPasos({ paso }) {
  return (
    <nav aria-label="Progreso de la reserva" className="mb-5">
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
  );
}

/**
 * Asistente de reserva (CLIENTE) en 6 pasos para la clínica fijada por el slug de la URL. Al final envía una
 * SOLICITUD (la cita nace PENDIENTE y la clínica la confirma o rechaza).
 */
export default function ReservaWizard() {
  const { clinica } = useTenant();
  const navigate = useNavigate();
  const [estado, dispatch] = useReducer(reducer, estadoInicial);
  const { paso, servicioId, veterinarioId, mascotaId, fecha, hora, modalidad, motivo, aviso, errores } = estado;

  const clinicaId = clinica?.id;
  const habilitado = Boolean(clinicaId);
  const servicios = useFetch((signal) => listarServiciosPublicos(clinicaId, { signal }), [clinicaId], { enabled: habilitado });
  const veterinarios = useFetch((signal) => listarVeterinariosPublicos(clinicaId, { signal }), [clinicaId], {
    enabled: habilitado,
  });
  const mascotas = useFetch((signal) => listarMascotas({ signal }), []);
  // Horario del veterinario elegido en la fecha elegida: las horas fuera de su horario u ocupadas no se ofrecen.
  const disponibilidad = useDisponibilidad(clinicaId, veterinarioId, fecha);

  const reserva = useMutation(crearCita, {
    mensajeExito: 'Solicitud enviada. La clínica confirmará tu cita.',
    onExito: () => navigate('/cuenta/citas'),
  });

  // Al cambiar de paso el foco pasa al título para que lectores de pantalla anuncien el nuevo paso.
  const titulo = useRef(null);
  const primerRender = useRef(true);
  useEffect(() => {
    if (primerRender.current) {
      primerRender.current = false;
      return;
    }
    titulo.current?.focus();
  }, [paso]);

  if (!clinica) return null;

  const ahora = new Date();
  const servicio = servicios.data?.find((s) => s.id === servicioId);
  const veterinario = veterinarios.data?.find((v) => v.id === veterinarioId);
  const mascota = mascotas.data?.find((m) => m.id === mascotaId);

  // Si el horario del veterinario ya se conoce, la hora elegida debe caber en él y no estar ocupada.
  function errorDeHorario() {
    if (disponibilidad.loading || disponibilidad.error || !disponibilidad.data) return null;
    const estadoHora = estadoDeHora(disponibilidad.data, hora, servicio?.duracionMin ?? 30);
    if (estadoHora === 'OCUPADA') return { hora: 'Ese horario ya está ocupado. Elige otra hora.' };
    if (estadoHora === 'FUERA') return { hora: 'Esa hora está fuera del horario del veterinario. Elige otra hora u otro día.' };
    return null;
  }

  // Devuelve { errores, mensaje } del paso actual, o null si se puede avanzar.
  function problemaDelPaso(numero) {
    if (numero === 0 && !servicioId) return { mensaje: 'Elige un servicio para continuar.' };
    if (numero === 1 && !veterinarioId) return { mensaje: 'Elige un veterinario para continuar.' };
    if (numero === 2 && !mascotaId) return { mensaje: 'Elige la mascota que será atendida.' };
    if (numero === PASO_FECHA) {
      const e = validarFechaHora(fecha, hora, ahora);
      if (Object.keys(e).length > 0) return { errores: e };
      const eHorario = errorDeHorario();
      if (eHorario) return { errores: eHorario };
    }
    return null;
  }

  function siguiente() {
    const problema = problemaDelPaso(paso);
    if (problema) {
      dispatch({ tipo: 'ERRORES', errores: problema.errores ?? {}, aviso: problema.mensaje });
      return;
    }
    dispatch({ tipo: 'SIGUIENTE' });
  }

  async function confirmar() {
    // La hora pudo dejar de cumplir la antelación mientras el cliente completaba el asistente.
    const erroresFecha = { ...validarFechaHora(fecha, hora, ahora), ...(errorDeHorario() ?? {}) };
    if (Object.keys(erroresFecha).length > 0) {
      dispatch({ tipo: 'IR', paso: PASO_FECHA, errores: erroresFecha });
      return;
    }

    const payload = {
      clinicaId,
      servicioId,
      veterinarioId,
      mascotaId,
      fechaHora: isoConOffset(fecha, hora),
      modalidad,
      ...(motivo.trim() ? { motivo: motivo.trim() } : {}),
    };

    const { ok, error } = await reserva.ejecutar(payload);
    if (ok) return;

    const irA = (pasoDestino, mensaje, limpiar) => dispatch({ tipo: 'IR', paso: pasoDestino, aviso: mensaje, limpiar });

    if (error.codigo === 'SOLICITUD_DUPLICADA') {
      // La mascota ya tiene una cita o solicitud solapada: se conserva la selección y se elige otro horario.
      irA(PASO_FECHA, 'Tu mascota ya tiene una cita o una solicitud en ese horario. Elige otra hora u otro día.');
    } else if (error.codigo === 'HORARIO_NO_DISPONIBLE' || error.status === 409) {
      // Se conserva toda la selección; solo se vuelve a elegir fecha y hora.
      irA(PASO_FECHA, 'Ese horario ya está ocupado, elige otro.');
    } else if (error.codigo === 'FECHA_INVALIDA' || error.codigo === 'FUERA_DE_HORARIO') {
      // FUERA_DE_HORARIO: el veterinario cambió su horario mientras el cliente reservaba.
      irA(PASO_FECHA, error.mensaje);
      disponibilidad.refetch();
    } else if (error.codigo === 'SERVICIO_INACTIVO') {
      irA(0, error.mensaje, { servicioId: '' });
      servicios.refetch();
    } else if (error.codigo === 'VETERINARIO_INVALIDO') {
      irA(1, error.mensaje, { veterinarioId: '' });
      veterinarios.refetch();
    } else if (error.codigo === 'MASCOTA_NO_ENCONTRADA') {
      irA(2, error.mensaje, { mascotaId: '' });
      mascotas.refetch();
    } else if (error.codigo === 'VALIDATION_ERROR') {
      const porCampo = detallesPorCampo(error.detalles);
      const campos = Object.keys(porCampo);
      const pasos = campos.filter((c) => c in CAMPO_A_PASO).map((c) => CAMPO_A_PASO[c]);
      const destino = pasos.length > 0 ? Math.min(...pasos) : ULTIMO;
      // El error del motivo se muestra bajo su campo; el resto, como aviso del paso.
      const textos = campos.filter((c) => !(c === 'motivo' && destino === ULTIMO)).map((c) => porCampo[c]);
      dispatch({
        tipo: 'IR',
        paso: destino,
        aviso: textos.join(' ') || null,
        errores: porCampo.motivo && destino === ULTIMO ? { motivo: porCampo.motivo } : {},
      });
    } else {
      // CLINICA_NO_DISPONIBLE, errores de red o del servidor: se queda en la confirmación con el mensaje.
      dispatch({ tipo: 'IR', paso: ULTIMO, aviso: error.mensaje });
    }
  }

  const esUltimo = paso === ULTIMO;

  let contenido;
  if (paso === 0) {
    contenido = (
      <PasoServicio
        servicios={servicios}
        valor={servicioId}
        onElegir={(s) => dispatch({ tipo: 'ELEGIR_SERVICIO', id: s.id, esVideo: s.nombreIcono === 'Video' })}
      />
    );
  } else if (paso === 1) {
    contenido = (
      <PasoVeterinario
        veterinarios={veterinarios}
        valor={veterinarioId}
        onElegir={(id) => dispatch({ tipo: 'CAMPO', valores: { veterinarioId: id } })}
      />
    );
  } else if (paso === 2) {
    contenido = (
      <PasoMascota
        mascotas={mascotas}
        valor={mascotaId}
        onElegir={(id) => dispatch({ tipo: 'CAMPO', valores: { mascotaId: id } })}
        onCreada={(nueva) => {
          mascotas.setData((lista) => [...(lista ?? []), nueva]);
          dispatch({ tipo: 'CAMPO', valores: { mascotaId: nueva.id } });
        }}
      />
    );
  } else if (paso === PASO_FECHA) {
    contenido = (
      <PasoFechaHora
        fecha={fecha}
        hora={hora}
        ahora={ahora}
        errores={errores}
        disponibilidad={disponibilidad}
        duracionMin={servicio?.duracionMin ?? 30}
        nombreVeterinario={veterinario?.nombre}
        onCambiar={(valores) => dispatch({ tipo: 'CAMPO', valores })}
      />
    );
  } else if (paso === 4) {
    contenido = <PasoModalidad valor={modalidad} onElegir={(m) => dispatch({ tipo: 'CAMPO', valores: { modalidad: m } })} />;
  } else {
    let fechaHoraTexto = '';
    try {
      fechaHoraTexto = fechaHora(aDateLocal(fecha, hora));
    } catch {
      fechaHoraTexto = '';
    }
    contenido = (
      <PasoConfirmacion
        resumen={{ clinica, servicio, veterinario, mascota, fechaHoraTexto, modalidad }}
        motivo={motivo}
        onMotivo={(valor) => dispatch({ tipo: 'CAMPO', valores: { motivo: valor } })}
        errorMotivo={errores.motivo}
      />
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader titulo="Reservar cita" descripcion={`Reserva en ${clinica.nombre}`} />
      <IndicadorPasos paso={paso} />

      <section aria-labelledby="titulo-paso" className="mb-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
        <h2 id="titulo-paso" ref={titulo} tabIndex={-1} className="mb-3 text-lg font-semibold text-gray-900 focus:outline-none">
          {PASOS[paso]}
        </h2>
        {aviso && (
          <Alert tipo="error" className="mb-4">
            {aviso}
          </Alert>
        )}
        {contenido}
      </section>

      <div className="flex items-center justify-between gap-3">
        {paso > 0 ? (
          <Button variante="secundario" icono={ArrowLeft} onClick={() => dispatch({ tipo: 'ATRAS' })} disabled={reserva.enviando}>
            Atrás
          </Button>
        ) : (
          <span />
        )}
        {esUltimo ? (
          <Button icono={Send} onClick={confirmar} cargando={reserva.enviando}>
            Enviar solicitud
          </Button>
        ) : (
          <Button onClick={siguiente}>
            Siguiente
            <ArrowRight size={16} aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}
