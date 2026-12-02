import { forwardRef } from 'react';

/** Clases comunes de los controles de formulario (Input, Select, Textarea). */
export const CLASE_CONTROL =
  'block w-full min-h-[44px] rounded-lg border bg-white px-3 py-2 text-base text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500 sm:text-sm';

export const claseControl = (invalido, className = '') =>
  `${CLASE_CONTROL} ${
    invalido ? 'border-red-500 focus:border-red-500 focus:ring-red-500/40' : 'border-gray-300 focus:border-primary focus:ring-primary/40'
  } ${className}`.trim();

/** `<input>` con el estilo del sistema. Props: `invalido` (borde rojo) y las de `<input>`. Úsalo dentro de `Field`. */
const Input = forwardRef(function Input({ invalido = false, className = '', type = 'text', ...resto }, ref) {
  return <input ref={ref} type={type} className={claseControl(invalido, className)} {...resto} />;
});

export default Input;
