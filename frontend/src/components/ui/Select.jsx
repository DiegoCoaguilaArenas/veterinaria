import { forwardRef } from 'react';
import { claseControl } from './Input';

/**
 * `<select>` con el estilo del sistema.
 * Props: `opciones` ([{ valor, etiqueta }]), `placeholder` (opción inicial vacía, deshabilitada), `invalido`
 * y las de `<select>` (value, onChange...). Úsalo dentro de `Field`.
 */
const Select = forwardRef(function Select({ opciones = [], placeholder, invalido = false, className = '', ...resto }, ref) {
  return (
    <select ref={ref} className={claseControl(invalido, className)} {...resto}>
      {placeholder !== undefined && (
        <option value="" disabled>
          {placeholder}
        </option>
      )}
      {opciones.map((o) => (
        <option key={o.valor} value={o.valor}>
          {o.etiqueta}
        </option>
      ))}
    </select>
  );
});

export default Select;
