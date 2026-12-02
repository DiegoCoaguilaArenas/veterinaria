import { forwardRef } from 'react';
import { claseControl } from './Input';

/** `<textarea>` con el estilo del sistema. Props: `invalido` y las de `<textarea>`. Úsalo dentro de `Field`. */
const Textarea = forwardRef(function Textarea({ invalido = false, className = '', rows = 3, ...resto }, ref) {
  return <textarea ref={ref} rows={rows} className={claseControl(invalido, className)} {...resto} />;
});

export default Textarea;
