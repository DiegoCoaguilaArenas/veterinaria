import Field from '../ui/Field';
import Input from '../ui/Input';
import { generarHoras } from '../../utils/fecha';
import { estadoDeHora, textoBloques } from '../../utils/disponibilidad';
import { fechaMaxima, fechaMinima, horaDisponible } from './reservaUtils';

const HORAS = generarHoras({ desde: '07:00', hasta: '20:30', pasoMin: 30 });

const CLASE_BASE =
  'min-h-[44px] rounded-lg border text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400 disabled:line-through';

const MOTIVO = { OCUPADA: 'Ya hay una cita en este horario', FUERA: 'Fuera del horario del veterinario' };

/**
 * Paso 4: fecha (hoy → hoy+90 días) y hora (cada 30 min de 07:00 a 20:30). Las horas con menos de 15 min
 * de antelación (o fuera de la ventana de 90 días) están deshabilitadas. `errores`: { fecha?, hora? }.
 * `onCambiar({ fecha?, hora? })`.
 *
 * Horario del veterinario (opcional; sin estas props el paso funciona como antes):
 *  - `disponibilidad`: `{ data, loading, error }` de `useDisponibilidad` (bloques de atención y tramos ocupados del día).
 *  - `duracionMin`: duración del servicio (la cita debe caber entera en el bloque). 30 por defecto.
 *  - `nombreVeterinario`: para los mensajes.
 *  - `modoPersonal`: el personal SÍ puede elegir horas fuera del horario (se marcan con borde punteado y la pantalla que lo
 *    usa pide confirmar con un aviso); el cliente no (quedan deshabilitadas). Las horas ocupadas están deshabilitadas siempre.
 *  Si la consulta falla se ofrecen todas las horas: el servidor valida al enviar.
 */
export default function PasoFechaHora({
  fecha,
  hora,
  ahora,
  errores = {},
  onCambiar,
  disponibilidad,
  duracionMin = 30,
  nombreVeterinario,
  modoPersonal = false,
}) {
  const cargando = Boolean(fecha && disponibilidad?.loading);
  const falla = Boolean(fecha && disponibilidad?.error);
  const datos = fecha && !cargando && !falla ? (disponibilidad?.data ?? null) : null;
  const quien = nombreVeterinario || 'El veterinario';

  return (
    <div className="flex flex-col gap-5">
      <Field id="reserva-fecha" etiqueta="Fecha" error={errores.fecha} requerido className="max-w-xs">
        <Input
          type="date"
          value={fecha}
          min={fechaMinima(ahora)}
          max={fechaMaxima(ahora)}
          onChange={(e) => {
            const nueva = e.target.value;
            // Si la hora elegida deja de ser válida en la nueva fecha, se descarta.
            onCambiar({ fecha: nueva, ...(hora && !horaDisponible(nueva, hora, ahora) ? { hora: '' } : {}) });
          }}
        />
      </Field>

      <fieldset aria-describedby={errores.hora ? 'reserva-hora-error' : undefined}>
        <legend className="mb-2 text-sm font-medium text-gray-800">
          Hora
          <span aria-hidden="true" className="ml-0.5 text-red-600">
            *
          </span>
        </legend>
        {!fecha && <p className="mb-2 text-sm text-gray-600">Elige primero una fecha para ver las horas.</p>}
        {cargando && (
          <p role="status" className="mb-2 text-sm text-gray-600">
            Consultando el horario de {nombreVeterinario || 'el veterinario'}…
          </p>
        )}
        {falla && (
          <p className="mb-2 text-sm text-gray-600">
            No se pudo consultar el horario del veterinario. Puedes elegir una hora y la clínica la verificará.
          </p>
        )}
        {datos?.restringido && (
          <p className="mb-2 text-sm text-gray-700">
            {datos.bloques.length === 0 ? (
              <>
                <strong>{quien}</strong> no atiende ese día.
                {modoPersonal ? ' Puedes programar igualmente: se te pedirá confirmar.' : ' Elige otra fecha.'}
              </>
            ) : (
              <>
                Horario de <strong>{quien}</strong> ese día: {textoBloques(datos.bloques)}.
                {modoPersonal ? ' Las horas con borde punteado están fuera de su horario.' : ''}
              </>
            )}
          </p>
        )}
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {HORAS.map((h) => {
            const elegida = hora === h;
            const estado = datos ? estadoDeHora(datos, h, duracionMin) : 'LIBRE';
            const fuera = estado === 'FUERA';
            const deshabilitada =
              !horaDisponible(fecha, h, ahora) || estado === 'OCUPADA' || (fuera && !modoPersonal);
            const avisoFuera = fuera && modoPersonal && !deshabilitada;
            let estilo = 'border-gray-300 bg-white text-gray-800 hover:bg-gray-50';
            if (elegida) estilo = 'border-primary bg-primary text-primary-foreground';
            else if (avisoFuera) estilo = 'border-dashed border-amber-500 bg-amber-50 text-amber-900 hover:bg-amber-100';
            return (
              <button
                key={h}
                type="button"
                aria-pressed={elegida}
                disabled={deshabilitada}
                title={MOTIVO[estado]}
                onClick={() => onCambiar({ hora: h })}
                className={`${CLASE_BASE} ${estilo}`}
              >
                {h}
                {estado !== 'LIBRE' && <span className="sr-only"> ({MOTIVO[estado].toLowerCase()})</span>}
              </button>
            );
          })}
        </div>
        {errores.hora && (
          <p id="reserva-hora-error" role="alert" className="mt-2 text-sm text-red-700">
            {errores.hora}
          </p>
        )}
      </fieldset>
    </div>
  );
}
