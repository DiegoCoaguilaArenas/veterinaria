import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';

const ESTILOS = {
  exito: { icono: CircleCheck, clases: 'border-green-200 bg-green-50 text-green-900', color: 'text-green-600' },
  error: { icono: CircleAlert, clases: 'border-red-200 bg-red-50 text-red-900', color: 'text-red-600' },
  info: { icono: Info, clases: 'border-blue-200 bg-blue-50 text-blue-900', color: 'text-blue-600' },
};

/** Un aviso individual (presentacional). Lo gestiona ToastProvider. */
export function Toast({ tipo = 'info', mensaje, onCerrar }) {
  const { icono: Icono, clases, color } = ESTILOS[tipo] ?? ESTILOS.info;
  return (
    <div className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg ${clases}`}>
      <Icono size={20} aria-hidden="true" className={`mt-0.5 shrink-0 ${color}`} />
      <p className="min-w-0 flex-1 break-words text-sm font-medium">{mensaje}</p>
      <button
        type="button"
        onClick={onCerrar}
        aria-label="Cerrar aviso"
        className="-m-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg opacity-70 hover:opacity-100"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Contenedor de avisos con DOS regiones vivas siempre montadas (los lectores de pantalla solo
 * anuncian cambios en regiones que ya existían): `polite` para éxito/info y `assertive` para errores.
 * En móvil se sitúa sobre la barra inferior del cliente.
 */
export function ToastRegion({ toasts, onCerrar }) {
  const normales = toasts.filter((t) => t.tipo !== 'error');
  const errores = toasts.filter((t) => t.tipo === 'error');

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-4 md:items-end">
      <div aria-live="polite" className="flex w-full max-w-sm flex-col gap-2">
        {normales.map((t) => (
          <Toast key={t.id} tipo={t.tipo} mensaje={t.mensaje} onCerrar={() => onCerrar(t.id)} />
        ))}
      </div>
      <div aria-live="assertive" className="flex w-full max-w-sm flex-col gap-2">
        {errores.map((t) => (
          <Toast key={t.id} tipo={t.tipo} mensaje={t.mensaje} onCerrar={() => onCerrar(t.id)} />
        ))}
      </div>
    </div>
  );
}
