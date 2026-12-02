import { useCallback, useMemo, useState } from 'react';
import { CalendarPlus, Inbox } from 'lucide-react';
import { Link } from 'react-router-dom';
import CitaDetalle from '../../components/citas/CitaDetalle';
import NuevaCitaStaff from '../../components/citas/NuevaCitaStaff';
import { useVeterinarios } from '../../components/citas/useVeterinarios';
import CitaCalendar from '../../components/CitaCalendar';
import Button from '../../components/ui/Button';
import Field from '../../components/ui/Field';
import PageHeader from '../../components/ui/PageHeader';
import Select from '../../components/ui/Select';
import { useAuth } from '../../context/AuthContext';
import { useSolicitudes } from '../../context/SolicitudesProvider';
import { useCitas } from '../../hooks/useCitas';
import { useFetch } from '../../hooks/useFetch';
import { obtenerHorario } from '../../services/disponibilidadService';
import { businessHoursDe } from '../../utils/disponibilidad';
import { ROLES } from '../../utils/roles';

// Las solicitudes (PENDIENTE) viven en la bandeja y las RECHAZADAS no ocupan agenda: el calendario solo muestra
// citas «reales». El filtrado es en el cliente: la API de citas no cambia.
const ESTADOS_FUERA_DE_AGENDA = new Set(['PENDIENTE', 'RECHAZADA']);

/**
 * Agenda del personal: calendario de citas con icono de servicio, modalidad y estado.
 * El backend acota las citas por rol (el veterinario ve solo las suyas); el administrador puede
 * filtrar por veterinario. Al hacer clic en una cita se abre `CitaDetalle` con sus acciones; «Nueva cita»
 * abre `NuevaCitaStaff` para programar una cita confirmada a un paciente.
 */
export default function Agenda() {
  const { usuario } = useAuth();
  const esAdmin = usuario?.rol === ROLES.ADMIN_CLINICA;
  const { pendientes } = useSolicitudes();

  const [veterinarioId, setVeterinarioId] = useState('');
  const [seleccion, setSeleccion] = useState(null);
  const [programando, setProgramando] = useState(false);

  const veterinarios = useVeterinarios(esAdmin);
  const { citas, loading, error, refetch, setRango } = useCitas({ veterinarioId: veterinarioId || undefined });
  // Horario del veterinario cuya agenda se ve (el veterinario, el suyo; el administrador, el filtrado): sombrea lo que queda fuera.
  const idHorario = esAdmin ? veterinarioId : usuario?.id;
  const horario = useFetch((signal) => obtenerHorario(idHorario, { signal }), [idHorario], { enabled: Boolean(idHorario) });
  const businessHours = useMemo(() => businessHoursDe(horario.data?.semana), [horario.data]);
  const visibles = useMemo(() => citas.filter((c) => !ESTADOS_FUERA_DE_AGENDA.has(c.estado)), [citas]);

  const abrirCita = useCallback((cita) => setSeleccion(cita), []);
  const cerrarDetalle = useCallback(() => setSeleccion(null), []);
  const alActualizar = useCallback(
    (citaActualizada) => {
      if (citaActualizada) setSeleccion(citaActualizada);
      refetch();
    },
    [refetch],
  );
  const alProgramar = useCallback(() => {
    setProgramando(false);
    refetch();
  }, [refetch]);

  return (
    <>
      <PageHeader
        titulo="Agenda"
        descripcion={
          esAdmin ? 'Citas confirmadas de la clínica con su estado y modalidad.' : 'Tus citas confirmadas con su estado y modalidad.'
        }
        acciones={
          <Button icono={CalendarPlus} onClick={() => setProgramando(true)}>
            Nueva cita
          </Button>
        }
      />

      {pendientes > 0 && (
        <p className="mb-4 text-sm text-gray-700">
          <Link
            to="/panel/solicitudes"
            className="inline-flex min-h-[44px] items-center gap-1.5 font-medium text-primary underline-offset-2 hover:underline sm:min-h-0"
          >
            <Inbox size={16} aria-hidden="true" />
            {pendientes === 1 ? '1 solicitud por responder' : `${pendientes} solicitudes por responder`}
          </Link>
          <span className="text-gray-600"> · No aparecen en el calendario hasta que las aceptes.</span>
        </p>
      )}

      {esAdmin && (
        <div className="mb-4 max-w-xs">
          <Field
            id="filtro-veterinario"
            etiqueta="Veterinario"
            ayuda={veterinarios.error ? 'No se pudo cargar la lista de veterinarios.' : undefined}
          >
            <Select
              opciones={veterinarios.opciones}
              value={veterinarioId}
              onChange={(e) => setVeterinarioId(e.target.value)}
            />
          </Field>
        </div>
      )}

      <CitaCalendar
        citas={visibles}
        loading={loading}
        error={error}
        onReintentar={refetch}
        onRangoCambiado={setRango}
        onCitaClick={abrirCita}
        businessHours={businessHours}
      />

      <CitaDetalle cita={seleccion} onCerrar={cerrarDetalle} onActualizada={alActualizar} />
      <NuevaCitaStaff abierto={programando} onCerrar={() => setProgramando(false)} onCreada={alProgramar} />
    </>
  );
}
