const TONOS = {
  neutro: 'bg-gray-100 text-gray-700',
  primario: 'bg-primary/10 text-primary',
  acento: 'bg-secondary text-secondary-foreground',
  exito: 'bg-green-100 text-green-800',
  aviso: 'bg-amber-100 text-amber-900',
  peligro: 'bg-red-100 text-red-800',
  info: 'bg-blue-100 text-blue-800',
};

/** Etiqueta compacta. `tono`: 'neutro' | 'primario' | 'acento' (color secundario de la marca) | 'exito' | 'aviso' | 'peligro' | 'info'. */
export default function Badge({ tono = 'neutro', className = '', children, ...resto }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${TONOS[tono] ?? TONOS.neutro} ${className}`}
      {...resto}
    >
      {children}
    </span>
  );
}
