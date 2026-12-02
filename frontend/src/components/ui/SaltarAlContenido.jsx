/** Enlace "Saltar al contenido" (solo visible al enfocarlo con el teclado). El destino es `<main id="contenido">`. */
export default function SaltarAlContenido() {
  return (
    <a
      href="#contenido"
      className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-gray-900 focus:shadow-lg"
    >
      Saltar al contenido
    </a>
  );
}
