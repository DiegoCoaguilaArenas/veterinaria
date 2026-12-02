import { useCallback, useEffect, useMemo, useRef } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import esLocale from '@fullcalendar/core/locales/es';
import CitaEvent from './CitaEvent';
import ErrorState from './ui/ErrorState';
import Spinner from './ui/Spinner';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { citaAEvento } from '../utils/citaEvento';

const PLUGINS = [dayGridPlugin, timeGridPlugin, interactionPlugin]; // timegrid requiere daygrid
const TOOLBAR_MOVIL = { left: 'prev,next', center: 'title', right: 'today' };
const TOOLBAR_ESCRITORIO = { left: 'prev,next today', center: 'title', right: 'timeGridWeek,timeGridDay' };
// Título corto en móvil («27 nov 2026») para que prev/next, título y «Hoy» quepan en una sola fila a 375 px.
const TITULO_MOVIL = { day: 'numeric', month: 'short', year: 'numeric' };
const FORMATO_HORA ={ hour: '2-digit', minute: '2-digit', hour12: false };

/**
 * Calendario de citas (FullCalendar). Mobile-first: día en pantallas pequeñas, semana desde md (768px).
 *
 * Props:
 *  - citas: array de citas de la API (se mapean con citaAEvento).
 *  - loading / error / onReintentar: estados de la carga (la carga la hace quien lo usa, ver useCitas).
 *  - onRangoCambiado({ desde, hasta }): ISO UTC del rango visible (al montar, al navegar y al cambiar de vista).
 *  - onCitaClick(cita) y onFechaClick(isoString): opcionales (el detalle y sus acciones los pinta quien lo usa).
 *  - businessHours: horario de atención de FullCalendar (`[{ daysOfWeek, startTime, endTime }]`); lo que queda fuera se
 *    sombrea. Sin él (o vacío) no se sombrea nada.
 * Conviene pasar los callbacks memorizados (useCallback); si no, FullCalendar repinta los eventos en cada render.
 */
export default function CitaCalendar({
  citas = [],
  loading = false,
  error = null,
  onReintentar,
  onRangoCambiado,
  onCitaClick,
  onFechaClick,
  businessHours,
}) {
  const calendarRef = useRef(null);
  const ultimoRango = useRef('');

  const esEscritorio = useMediaQuery('(min-width: 768px)');
  const vista = esEscritorio ? 'timeGridWeek' : 'timeGridDay';

  // Si la pantalla cambia de tamaño (rotar el móvil, redimensionar), cambiamos la vista.
  useEffect(() => {
    const api = calendarRef.current?.getApi();
    if (api && api.view.type !== vista) api.changeView(vista);
  }, [vista]);

  const eventos = useMemo(() => citas.map(citaAEvento), [citas]);

  // datesSet dispara también al montar y al cambiar de vista; se deduplica para no repetir la petición.
  const handleDatesSet = useCallback(
    ({ start, end }) => {
      const desde = start.toISOString();
      const hasta = end.toISOString();
      const clave = `${desde}|${hasta}`;
      if (clave === ultimoRango.current) return;
      ultimoRango.current = clave;
      onRangoCambiado?.({ desde, hasta });
    },
    [onRangoCambiado],
  );

  const renderEvento = useCallback(
    ({ event, timeText }) => {
      const { nombreIcono, servicio, mascota, modalidad, estado } = event.extendedProps;
      return (
        <CitaEvent
          nombreIcono={nombreIcono}
          servicio={servicio}
          mascota={mascota}
          modalidad={modalidad}
          estado={estado}
          horaTexto={timeText}
        />
      );
    },
    [],
  );

  const handleEventClick = useCallback(
    ({ event }) => onCitaClick?.(event.extendedProps.cita),
    [onCitaClick],
  );

  const handleDateClick = useCallback(({ date }) => onFechaClick?.(date.toISOString()), [onFechaClick]);

  const vacio = !loading && !error && citas.length === 0;

  return (
    <section aria-label="Calendario de citas" aria-busy={loading} className="flex flex-col gap-3">
      {error && <ErrorState compacto titulo="No se pudieron cargar las citas" error={error} onRetry={onReintentar} />}

      <div className="relative h-[62vh] min-h-[22rem] max-h-[40rem] rounded-xl border border-gray-200 bg-white p-1.5 sm:p-2">
        <FullCalendar
          ref={calendarRef}
          plugins={PLUGINS}
          locale={esLocale}
          initialView={vista}
          headerToolbar={esEscritorio ? TOOLBAR_ESCRITORIO : TOOLBAR_MOVIL}
          titleFormat={esEscritorio ? undefined : TITULO_MOVIL}
          firstDay={1}
          allDaySlot={false}
          nowIndicator
          businessHours={businessHours?.length ? businessHours : false}
          slotMinTime="07:00:00"
          slotMaxTime="21:00:00"
          scrollTime="08:00:00"
          slotDuration="00:30:00"
          slotLabelInterval="01:00:00"
          slotLabelFormat={FORMATO_HORA}
          eventTimeFormat={FORMATO_HORA}
          defaultTimedEventDuration="00:30:00"
          slotEventOverlap={false}
          height="100%"
          events={eventos}
          eventContent={renderEvento}
          eventClick={handleEventClick}
          dateClick={handleDateClick}
          datesSet={handleDatesSet}
        />

        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/60">
            <Spinner size="lg" etiqueta="Cargando citas…" />
          </div>
        )}
      </div>

      {vacio && (
        <p role="status" className="text-center text-sm text-gray-600">
          No hay citas en este rango de fechas.
        </p>
      )}
    </section>
  );
}
