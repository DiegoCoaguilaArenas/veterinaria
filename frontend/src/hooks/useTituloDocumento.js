import { useEffect } from 'react';

/** Fija `document.title` ("Título · Clinipet") mientras la página está montada. Para las páginas con un titular propio (sin PageHeader). */
export function useTituloDocumento(titulo) {
  useEffect(() => {
    if (!titulo) return undefined;
    const anterior = document.title;
    document.title = `${titulo} · Clinipet`;
    return () => {
      document.title = anterior;
    };
  }, [titulo]);
}
