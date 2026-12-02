import { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTrampaFoco } from '../../hooks/useTrampaFoco';

const ANCHOS = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl' };

/**
 * Diálogo modal accesible (hoja inferior en móvil, centrado desde `sm`).
 *
 * Props: abierto, titulo, onCerrar, children (cuerpo, con scroll propio), pie (botones de acción),
 *   tamano ('sm' | 'md' | 'lg'), cerrarAlClickFuera (true por defecto),
 *   rol ('dialog' por defecto; 'alertdialog' para confirmaciones que interrumpen y esperan una decisión),
 *   descripcionId (id del elemento que describe el diálogo; se enlaza con aria-describedby).
 * - role=`rol` (por defecto "dialog") + aria-modal + aria-labelledby (título); se pinta en un portal sobre <body>.
 * - Trampa de foco con Tab, cierre con Esc o con el botón X, y el foco vuelve al disparador al cerrar.
 * - Al abrir se enfoca el elemento con `data-autofocus` o, si no hay, el primer control del cuerpo.
 */
export default function Modal({
  abierto,
  titulo,
  onCerrar,
  children,
  pie,
  tamano = 'md',
  cerrarAlClickFuera = true,
  rol = 'dialog',
  descripcionId,
}) {
  const idTitulo = useId();
  const panelRef = useRef(null);
  const onKeyDownTrampa = useTrampaFoco(abierto, panelRef);

  if (!abierto) return null;

  function onKeyDown(evento) {
    if (evento.key === 'Escape') {
      // Si hay un diálogo dentro de otro, el Esc solo cierra el de arriba.
      evento.stopPropagation();
      onCerrar?.();
      return;
    }
    onKeyDownTrampa(evento);
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-black/50"
        onMouseDown={cerrarAlClickFuera ? () => onCerrar?.() : undefined}
      />
      <div
        ref={panelRef}
        role={rol}
        aria-modal="true"
        aria-labelledby={idTitulo}
        aria-describedby={descripcionId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={`relative flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl focus:outline-none sm:max-h-[90vh] sm:rounded-2xl ${ANCHOS[tamano] ?? ANCHOS.md}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <h2 id={idTitulo} className="text-lg font-semibold text-gray-900">
            {titulo}
          </h2>
          <button
            type="button"
            onClick={() => onCerrar?.()}
            aria-label="Cerrar"
            className="-m-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div data-contenido className="flex-1 overflow-y-auto px-5 py-4">
          {children}
        </div>

        {pie && (
          <div className="flex flex-col-reverse gap-2 border-t border-gray-100 px-5 py-3 sm:flex-row sm:justify-end">
            {pie}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
