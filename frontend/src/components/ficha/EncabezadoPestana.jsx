import PageHeader from '../ui/PageHeader';
import { FUENTE_SERIF, LogoClinica } from './piezas';

/**
 * Encabezado de las pestañas «Tienda» y «Adopción»: compacto y con la identidad de la plantilla de la clínica (CLASICA: logo y título en una
 * fila; EDITORIAL: cabecera con el color de la marca y titular en serifa; MOSAICO: bloque de color con logo). Lleva el único h1.
 */
export default function EncabezadoPestana({ plantilla, identidad }) {
  if (plantilla === 'EDITORIAL') {
    return (
      <header className="-mx-4 -mt-6 mb-6 rounded-b-[2rem] bg-primary px-6 pb-8 pt-8 text-primary-foreground md:mx-0 md:mt-0 md:rounded-[2rem] md:px-12">
        <LogoClinica ficha={identidad} textoClase="text-3xl" className="h-16 w-16 rounded-2xl ring-4 ring-primary-foreground/40" />
        <h1 style={{ fontFamily: FUENTE_SERIF }} className="mt-5 max-w-2xl text-balance text-3xl font-semibold leading-tight md:text-4xl">
          {identidad.nombre}
        </h1>
      </header>
    );
  }
  if (plantilla === 'MOSAICO') {
    return (
      <header className="mb-4 flex items-center gap-3 rounded-xl bg-primary p-4 text-primary-foreground">
        <LogoClinica ficha={identidad} className="h-14 w-14 rounded-lg" textoClase="text-xl" />
        <h1 className="min-w-0 text-balance text-xl font-bold leading-tight">{identidad.nombre}</h1>
      </header>
    );
  }
  return (
    <div className="mb-4 flex items-center gap-4 rounded-3xl bg-gray-100 p-5 sm:p-7">
      <LogoClinica ficha={identidad} className="h-16 w-16 rounded-2xl sm:h-20 sm:w-20" textoClase="text-2xl" />
      <div className="min-w-0 flex-1">
        <PageHeader titulo={identidad.nombre} className="mb-0" />
      </div>
    </div>
  );
}

