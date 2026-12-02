import { fechaHora } from '../../utils/formato';

function Bloque({ etiqueta, children }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{etiqueta}</dt>
      <dd className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-900">{children}</dd>
    </div>
  );
}

/**
 * Historia clínica en solo lectura. Los saltos de línea del texto se respetan (`whitespace-pre-wrap`).
 * Props:
 *  - historia: { diagnostico, receta, observaciones, createdAt, editableHasta }.
 *  - mostrarEditable (true): muestra «Editable hasta …» (conviene ocultarlo a quien no puede editar).
 * La receta y las observaciones solo aparecen si existen.
 */
export default function HistoriaVista({ historia, mostrarEditable = true }) {
  if (!historia) return null;
  const registrada = fechaHora(historia.createdAt);
  const editableHasta = mostrarEditable ? fechaHora(historia.editableHasta) : '';

  return (
    <div className="flex flex-col gap-3">
      <dl className="flex flex-col gap-3">
        <Bloque etiqueta="Diagnóstico">{historia.diagnostico}</Bloque>
        {historia.receta && <Bloque etiqueta="Receta">{historia.receta}</Bloque>}
        {historia.observaciones && <Bloque etiqueta="Observaciones">{historia.observaciones}</Bloque>}
      </dl>
      {(registrada || editableHasta) && (
        <p className="text-xs text-gray-600">
          {registrada && <span>Registrada el {registrada}.</span>}
          {registrada && editableHasta && ' '}
          {editableHasta && <span>Editable hasta {editableHasta}.</span>}
        </p>
      )}
    </div>
  );
}
