import { Check } from 'lucide-react';
import { useId } from 'react';
import { PLANTILLAS, normalizarPlantilla } from '../../utils/plantillas';
import MiniaturaPlantilla from './MiniaturaPlantilla';

/**
 * Elección de la plantilla de la ficha pública: tarjetas tipo radio con una miniatura esquemática de cada una.
 * Es un grupo de radios nativos (flechas para moverse, Espacio para elegir): el foco se ve en la tarjeta entera.
 * Props: `valor` (clave), `onChange(clave)`, `disabled`.
 */
export default function SelectorPlantilla({ valor, onChange, disabled = false }) {
  const grupo = useId();
  const actual = normalizarPlantilla(valor);

  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="mb-2 text-sm font-medium text-gray-800">Plantilla de la ficha pública</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {PLANTILLAS.map((plantilla) => {
          const id = `${grupo}-${plantilla.clave}`;
          const elegida = plantilla.clave === actual;
          return (
            <label
              key={plantilla.clave}
              htmlFor={id}
              className={`relative flex cursor-pointer flex-col gap-2 rounded-xl border-2 bg-white p-3 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${
                elegida ? 'border-primary bg-primary/5' : 'border-gray-200 hover:border-gray-400'
              } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
            >
              <input
                id={id}
                type="radio"
                name={grupo}
                value={plantilla.clave}
                checked={elegida}
                onChange={() => onChange?.(plantilla.clave)}
                aria-labelledby={`${id}-nombre`}
                aria-describedby={`${id}-descripcion`}
                className="sr-only"
              />
              <MiniaturaPlantilla clave={plantilla.clave} className="rounded-md" />
              <span className="flex items-center justify-between gap-2">
                <span id={`${id}-nombre`} className="text-sm font-semibold text-gray-900">
                  {plantilla.nombre}
                </span>
                {elegida && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                    <Check size={12} aria-hidden="true" />
                    Elegida
                  </span>
                )}
              </span>
              <span id={`${id}-descripcion`} className="text-xs leading-snug text-gray-700">
                {plantilla.descripcion}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
