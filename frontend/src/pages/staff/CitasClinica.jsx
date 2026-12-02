import { useCallback, useMemo, useState } from 'react';
import { CalendarX } from 'lucide-react';
import CitaCard from '../../components/citas/CitaCard';
import CitaDetalle from '../../components/citas/CitaDetalle';
import { useVeterinarios } from '../../components/citas/useVeterinarios';
import Alert from '../../components/ui/Alert';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import Field from '../../components/ui/Field';
import Input from '../../components/ui/Input';
import PageHeader from '../../components/ui/PageHeader';
import Select from '../../components/ui/Select';
import Skeleton from '../../components/ui/Skeleton';
import { useFetch } from '../../hooks/useFetch';
import { listarCitas } from '../../services/citaService';
import { ESTADO_CITA } from '../../utils/citaEvento';
import { aDateLocal, hoyLocal, sumarDias } from '../../utils/fecha';

const MAX_DIAS = 366; // límite del backend por consulta
const DIAS_POR_DEFECTO = 30;

const OPCIONES_ESTADO = [
  { valor: '', etiqueta: 'Todos' },
  ...Object.entries(ESTADO_CITA).map(([valor, { etiqueta }]) => ({ valor, etiqueta })),
];

/** 'YYYY-MM-DD' (desde) y 'YYYY-MM-DD' (hasta, inclusive) -> rango ISO o un mensaje de error. */
function resolverRango(desde, hasta) {
  if (!desde || !hasta) return { error: 'Indica la fecha de inicio y la de fin.' };
  let inicio;
  let fin;
  try {
    inicio = aDateLocal(desde, '00:00');
    fin = aDateLocal(sumarDias(hasta, 1), '00:00'); // fin inclusivo: hasta el final del día elegido
  } catch {
    return { error: 'Las fechas no son válidas.' };
  }
  if (fin <= inicio) return { error: 'La fecha de fin no puede ser anterior a la de inicio.' };
  const dias = Math.round((fin - inicio) / 86_400_000);
  if (dias > MAX_DIAS) return { error: `El rango no puede superar ${MAX_DIAS} días.` };
  return { desde: inicio.toISOString(), hasta: fin.toISOString() };
}

/** Citas de la clínica (solo administrador): filtros por estado, rango de fechas y veterinario. */
export default function CitasClinica() {
  const [estado, setEstado] = useState('');
  const [veterinarioId, setVeterinarioId] = useState('');
  const [desde, setDesde] = useState(() => hoyLocal());
  const [hasta, setHasta] = useState(() => sumarDias(hoyLocal(), DIAS_POR_DEFECTO));
  const [seleccion, setSeleccion] = useState(null);

  const veterinarios = useVeterinarios(true);
  const rango = useMemo(() => resolverRango(desde, hasta), [desde, hasta]);

  const { data: citas, loading, error, refetch } = useFetch(
    (signal) =>
      listarCitas(
        { desde: rango.desde, hasta: rango.hasta, estado: estado || undefined, veterinarioId: veterinarioId || undefined },
        { signal },
      ),
    [rango.desde, rango.hasta, estado, veterinarioId],
    { enabled: !rango.error },
  );

  const cerrarDetalle = useCallback(() => setSeleccion(null), []);
  const alActualizar = useCallback(
    (citaActualizada) => {
      if (citaActualizada) setSeleccion(citaActualizada);
      refetch();
    },
    [refetch],
  );

  let contenido;
  if (rango.error) {
    contenido = null;
  } else if (error) {
    contenido = <ErrorState titulo="No pudimos cargar las citas" error={error} onRetry={refetch} />;
  } else if (loading && !citas) {
    contenido = (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  } else if (!citas || citas.length === 0) {
    contenido = (
      <EmptyState
        icono={CalendarX}
        titulo="Sin citas"
        descripcion="No hay citas que coincidan con los filtros elegidos."
      />
    );
  } else {
    contenido = (
      <>
        <p role="status" className="mb-3 text-sm text-gray-600">
          {citas.length === 1 ? '1 cita' : `${citas.length} citas`}
        </p>
        <ul className="flex flex-col gap-3" aria-busy={loading}>
          {citas.map((cita) => (
            <CitaCard key={cita.id} cita={cita} onAbrir={setSeleccion} />
          ))}
        </ul>
      </>
    );
  }

  return (
    <>
      <PageHeader titulo="Citas de la clínica" descripcion="Todas las citas de la clínica con sus acciones." />

      <form
        noValidate
        onSubmit={(e) => e.preventDefault()}
        aria-label="Filtros de citas"
        className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Field id="filtro-desde" etiqueta="Desde">
          <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </Field>
        <Field id="filtro-hasta" etiqueta="Hasta">
          <Input type="date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} />
        </Field>
        <Field id="filtro-estado" etiqueta="Estado">
          <Select opciones={OPCIONES_ESTADO} value={estado} onChange={(e) => setEstado(e.target.value)} />
        </Field>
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
      </form>

      {rango.error && (
        <Alert tipo="aviso" className="mb-4">
          {rango.error}
        </Alert>
      )}

      {contenido}

      <CitaDetalle cita={seleccion} onCerrar={cerrarDetalle} onActualizada={alActualizar} />
    </>
  );
}
