import { Stethoscope, Video } from 'lucide-react';
import OpcionRadio from './OpcionRadio';

const OPCIONES = [
  { valor: 'PRESENCIAL', etiqueta: 'Presencial', detalle: 'Acude a la clínica a la hora de tu cita.', icono: Stethoscope },
  {
    valor: 'VIRTUAL',
    etiqueta: 'Virtual',
    detalle: 'Videoconsulta: verás el enlace en Mis citas cuando el veterinario la inicie.',
    icono: Video,
  },
];

/** Paso 5: modalidad. VIRTUAL viene preseleccionada si el servicio usa el icono Video, pero siempre se puede cambiar. */
export default function PasoModalidad({ valor, onElegir }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="sr-only">Modalidad</legend>
      {OPCIONES.map(({ valor: v, etiqueta, detalle, icono: Icono }) => (
        <OpcionRadio key={v} name="modalidad" value={v} checked={valor === v} onChange={() => onElegir(v)}>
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
  );
}
