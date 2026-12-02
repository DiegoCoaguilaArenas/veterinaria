import Alert from '../ui/Alert';
import Card from '../ui/Card';
import Field from '../ui/Field';
import Textarea from '../ui/Textarea';
import { duracion, precio } from '../../utils/formato';

const MODALIDAD = { PRESENCIAL: 'Presencial', VIRTUAL: 'Virtual (videoconsulta)' };

/**
 * Paso 6: resumen de la solicitud y motivo opcional (máx. 500 caracteres). Avisa de que la clínica debe confirmar la cita.
 * `resumen`: { clinica, servicio, veterinario, mascota, fechaHoraTexto, modalidad }.
 */
export default function PasoConfirmacion({ resumen, motivo, onMotivo, errorMotivo }) {
  const { clinica, servicio, veterinario, mascota, fechaHoraTexto, modalidad } = resumen;
  const detalleServicio = [duracion(servicio?.duracionMin), precio(servicio?.precio)].filter(Boolean).join(' · ');

  const filas = [
    ['Clínica', clinica?.nombre],
    ['Servicio', servicio ? `${servicio.nombre}${detalleServicio ? ` (${detalleServicio})` : ''}` : ''],
    ['Veterinario', veterinario?.nombre],
    ['Mascota', mascota?.nombre],
    ['Fecha y hora', fechaHoraTexto],
    ['Modalidad', MODALIDAD[modalidad] ?? modalidad],
  ];

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
          {filas.map(([etiqueta, valor]) => (
            <div key={etiqueta} className="contents">
              <dt className="text-gray-500">{etiqueta}</dt>
              <dd className="font-medium text-gray-900">{valor}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Alert tipo="info">
        Enviarás una solicitud: la cita queda pendiente hasta que la clínica la confirme. Mientras tanto no ocupa el horario.
      </Alert>

      <Field
        id="reserva-motivo"
        etiqueta="Motivo de la consulta (opcional)"
        error={errorMotivo}
        ayuda="Máximo 500 caracteres."
      >
        <Textarea rows={3} maxLength={500} value={motivo} onChange={(e) => onMotivo(e.target.value)} />
      </Field>
    </div>
  );
}
