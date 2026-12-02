import { BadgeCheck, Stethoscope } from 'lucide-react';

/**
 * Insignia de por qué una clínica aparece en los resultados.
 *  - ESPECIALIDAD («Se especializa en X»): rellena, con icono de sello.
 *  - SERVICIO («Ofrece el servicio X»): solo contorno, con icono de estetoscopio.
 * Se distinguen por relleno, borde, icono y texto, no solo por el color.
 */
export default function EtiquetaCoincidencia({ coincidencia }) {
  if (!coincidencia?.texto) return null;
  const esEspecialidad = coincidencia.tipo === 'ESPECIALIDAD';
  const Icono = esEspecialidad ? BadgeCheck : Stethoscope;

  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        esEspecialidad ? 'border-primary bg-primary text-primary-foreground' : 'border-primary/60 bg-white text-primary'
      }`}
    >
      <Icono size={13} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 break-words">{coincidencia.texto}</span>
    </span>
  );
}
