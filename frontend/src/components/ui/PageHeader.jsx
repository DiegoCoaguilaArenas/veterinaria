import { useEffect } from 'react';

/**
 * Encabezado de página: <h1>, descripción opcional y acciones (botones) a la derecha.
 * Además fija `document.title` ("Título · Clinipet") mientras la página está montada.
 * Cada página debe tener un único PageHeader.
 */
export default function PageHeader({ titulo, descripcion, acciones }) {
  useEffect(() => {
    if (!titulo) return undefined;
    const anterior = document.title;
    document.title = `${titulo} · Clinipet`;
    return () => {
      document.title = anterior;
    };
  }, [titulo]);

  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-gray-900">{titulo}</h1>
        {descripcion && <p className="mt-1 text-sm text-gray-600">{descripcion}</p>}
      </div>
      {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
    </div>
  );
}
