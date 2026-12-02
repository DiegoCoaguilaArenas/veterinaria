/**
 * Opción de un grupo de radios presentada como tarjeta. El `<input type="radio">` real está oculto visualmente
 * (sr-only) para conservar el teclado nativo (flechas) y el nombre accesible sale del contenido de la tarjeta.
 */
export default function OpcionRadio({ name, value, checked, onChange, children }) {
  return (
    <label className="block cursor-pointer">
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="peer sr-only" />
      <span className="flex min-h-[56px] items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 transition-colors hover:bg-gray-50 peer-checked:border-primary peer-checked:bg-primary/5 peer-checked:ring-2 peer-checked:ring-primary/40 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
        {children}
      </span>
    </label>
  );
}
