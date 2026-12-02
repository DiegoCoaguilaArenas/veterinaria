import { Children, cloneElement, isValidElement } from 'react';

/**
 * Campo de formulario accesible: etiqueta, ayuda y error asociados al control hijo.
 *
 *   <Field id="email" etiqueta="Correo" error={errores.email} requerido>
 *     <Input type="email" value={...} onChange={...} />
 *   </Field>
 *
 * - Crea `<label htmlFor={id}>`, `<p id={id}-ayuda>` y `<p id={id}-error role="alert">`.
 * - Pasa al hijo `id`, `aria-invalid`, `aria-describedby` y `aria-required` (con `cloneElement`);
 *   si el hijo es un componente del kit (no una etiqueta DOM) también `invalido`.
 * - `requerido` solo marca visualmente el campo y lo anuncia: la validación la hace el formulario
 *   (no se usa el atributo `required` nativo para controlar los mensajes).
 */
export default function Field({ id, etiqueta, error, ayuda, requerido = false, className = '', children }) {
  const idError = `${id}-error`;
  const idAyuda = `${id}-ayuda`;
  const describedBy = [error ? idError : null, ayuda ? idAyuda : null].filter(Boolean).join(' ') || undefined;

  const hijo = Children.only(children);
  const control = isValidElement(hijo)
    ? cloneElement(hijo, {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': describedBy,
        'aria-required': requerido || undefined,
        ...(typeof hijo.type === 'string' ? {} : { invalido: Boolean(error) }),
      })
    : hijo;

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-sm font-medium text-gray-800">
        {etiqueta}
        {requerido && (
          <span aria-hidden="true" className="ml-0.5 text-red-600">
            *
          </span>
        )}
      </label>
      {control}
      {ayuda && (
        <p id={idAyuda} className="text-xs text-gray-600">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={idError} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
