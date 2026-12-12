import { PawPrint } from 'lucide-react';

/** Estado vacío: la consulta fue bien pero no hay datos. `accion` es un nodo opcional (p. ej. un botón). */
export default function EmptyState({ icono: Icono = PawPrint, titulo, descripcion, accion = null }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-10 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Icono size={24} aria-hidden="true" />
      </span>
      <h3 className="text-base font-semibold text-gray-900">{titulo}</h3>
      {descripcion && <p className="max-w-sm text-sm text-gray-600">{descripcion}</p>}
      {accion && <div className="mt-2">{accion}</div>}
    </div>
  );
}
