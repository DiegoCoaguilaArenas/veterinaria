import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';

const TIPOS = {
  info: { icono: Info, clases: 'border-blue-200 bg-blue-50 text-blue-900', rol: 'status' },
  exito: { icono: CircleCheck, clases: 'border-green-200 bg-green-50 text-green-900', rol: 'status' },
  aviso: { icono: TriangleAlert, clases: 'border-amber-200 bg-amber-50 text-amber-900', rol: 'status' },
  error: { icono: CircleAlert, clases: 'border-red-200 bg-red-50 text-red-900', rol: 'alert' },
};

/**
 * Mensaje en línea. `tipo`: 'info' | 'exito' | 'aviso' | 'error'.
 * Los errores usan role="alert" (anuncio inmediato) y el resto role="status" (aria-live polite).
 * `titulo` opcional en negrita sobre el contenido.
 */
export default function Alert({ tipo = 'info', titulo, className = '', children }) {
  const { icono: Icono, clases, rol } = TIPOS[tipo] ?? TIPOS.info;
  return (
    <div role={rol} className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${clases} ${className}`}>
      <Icono size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        {titulo && <p className="font-semibold">{titulo}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
