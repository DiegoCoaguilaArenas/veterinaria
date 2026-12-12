import Card from '../ui/Card';

/**
 * Tarjetas de resumen del panel (diseño de las pantallas del administrador): una cifra grande con su título y una nota.
 * `items`: [{ titulo, valor, nota? }]. Solo se pintan cifras reales (de los contadores o del listado), nunca inventadas.
 */
export default function ResumenPanel({ etiqueta = 'Resumen', items }) {
  return (
    <div role="group" aria-label={etiqueta} className="mb-6 grid gap-4 sm:grid-cols-3">
      {items.map(({ titulo, valor, nota }) => (
        <Card key={titulo}>
          <p className="text-sm text-gray-600">{titulo}</p>
          <p className="text-3xl font-semibold text-primary">{valor}</p>
          {nota && <p className="text-sm text-gray-600">{nota}</p>}
        </Card>
      ))}
    </div>
  );
}
