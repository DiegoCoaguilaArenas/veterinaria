import Button from '../ui/Button';

/** «Anterior · Página X de N · Siguiente» para los listados generales. `meta` = { pagina, paginas }. */
export default function PaginacionSimple({ meta, onCambiar, etiqueta = 'Páginas' }) {
  if (!meta || meta.paginas <= 1) return null;
  return (
    <nav aria-label={etiqueta} className="mt-6 flex items-center justify-between gap-3">
      <Button variante="secundario" disabled={meta.pagina <= 1} onClick={() => onCambiar(meta.pagina - 1)}>
        Anterior
      </Button>
      <p className="text-sm text-gray-700">
        Página {meta.pagina} de {meta.paginas}
      </p>
      <Button variante="secundario" disabled={meta.pagina >= meta.paginas} onClick={() => onCambiar(meta.pagina + 1)}>
        Siguiente
      </Button>
    </nav>
  );
}
