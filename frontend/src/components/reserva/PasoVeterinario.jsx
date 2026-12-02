import EmptyState from '../ui/EmptyState';
import CargaLista from './CargaLista';
import OpcionRadio from './OpcionRadio';

const iniciales = (nombre = '') =>
  nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

/** Paso 2: veterinario activo de la clínica (`listarVeterinariosPublicos`). `onElegir(id)`. */
export default function PasoVeterinario({ veterinarios, valor, onElegir }) {
  return (
    <CargaLista
      lista={veterinarios}
      etiqueta="Cargando veterinarios…"
      vacio={
        <EmptyState
          titulo="Sin veterinarios disponibles"
          descripcion="Esta clínica no tiene veterinarios activos para atender reservas."
        />
      }
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Veterinario</legend>
        {veterinarios.data?.map((v) => (
          <OpcionRadio key={v.id} name="veterinario" value={v.id} checked={valor === v.id} onChange={() => onElegir(v.id)}>
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground"
            >
              {iniciales(v.nombre)}
            </span>
            <span className="font-medium text-gray-900">{v.nombre}</span>
          </OpcionRadio>
        ))}
      </fieldset>
    </CargaLista>
  );
}
