import { forwardRef, isValidElement } from 'react';

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

const VARIANTES = {
  primario: 'bg-primary text-primary-foreground hover:bg-primary/90',
  secundario: 'border border-gray-300 bg-white text-gray-800 hover:bg-gray-50',
  peligro: 'bg-red-600 text-white hover:bg-red-700 focus-visible:outline-red-600',
  fantasma: 'text-gray-700 hover:bg-gray-100',
  // Tonal (como «Filtros» en el diseño) y acento (color secundario de la marca: llamadas a la acción destacadas).
  suave: 'bg-gray-100 text-gray-800 hover:bg-gray-200',
  acento: 'bg-secondary text-secondary-foreground hover:bg-secondary/90',
};

// Objetivo táctil de al menos 44 px; el tamaño `sm` se compacta solo en pantallas con puntero fino.
const TAMANOS = {
  md: 'min-h-[44px] px-4 py-2 text-sm',
  sm: 'min-h-[44px] px-3 py-1.5 text-sm md:min-h-9',
};

/** Clases de un botón: sirve para dar aspecto de botón a un `<Link>` (o usar la prop `as`). */
export function claseBoton({ variante = 'primario', tamano = 'md', className = '' } = {}) {
  return `${BASE} ${VARIANTES[variante] ?? VARIANTES.primario} ${TAMANOS[tamano] ?? TAMANOS.md} ${className}`.trim();
}

/**
 * Botón del sistema de diseño.
 * Props: variante ('primario' | 'secundario' | 'peligro' | 'fantasma' | 'suave' | 'acento'), tamano ('md' | 'sm'),
 *   cargando (deshabilita y muestra un spinner), icono (componente de lucide o elemento),
 *   as (p. ej. `Link` de react-router para un enlace con aspecto de botón) y el resto de props del elemento.
 * `type` es "button" por defecto (no envía formularios sin querer).
 */
const Button = forwardRef(function Button(
  { variante = 'primario', tamano = 'md', cargando = false, icono: Icono, as: Componente = 'button', className = '', children, disabled, ...resto },
  ref,
) {
  const esBoton = Componente === 'button';
  const deshabilitado = Boolean(disabled) || cargando;
  const propsEspecificas = esBoton
    ? { type: resto.type ?? 'button', disabled: deshabilitado }
    : { 'aria-disabled': deshabilitado || undefined };

  let contenidoIcono = null;
  if (cargando) {
    contenidoIcono = (
      <span
        aria-hidden="true"
        className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
      />
    );
  } else if (Icono) {
    contenidoIcono = isValidElement(Icono) ? Icono : <Icono size={16} aria-hidden="true" className="shrink-0" />;
  }

  return (
    <Componente
      ref={ref}
      aria-busy={cargando || undefined}
      className={claseBoton({ variante, tamano, className })}
      {...resto}
      {...propsEspecificas}
    >
      {contenidoIcono}
      {children}
    </Componente>
  );
});

export default Button;
