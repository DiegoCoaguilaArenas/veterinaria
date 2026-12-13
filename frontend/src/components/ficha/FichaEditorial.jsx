import { Clock } from 'lucide-react';
import ServicioIcon from '../ServicioIcon';
import Skeleton from '../ui/Skeleton';
import { duracion, precio } from '../../utils/formato';
import { ConsejosDeLaClinica, ProductosDeLaClinica } from './AdelantosClinica';
import { InfoDeLaClinica, ResenasDeLaClinica } from './InfoYResenas';
import { EnlaceComoLlegar, EnlaceReserva, EnlaceTelefono, EstadoCatalogo, FUENTE_SERIF, LogoClinica } from './piezas';
import { useFichaClinica } from './useFichaClinica';

const serif = { fontFamily: FUENTE_SERIF };

function CatalogoCargando() {
  return (
    <div aria-hidden="true" className="grid gap-10 lg:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-3">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      ))}
    </div>
  );
}

/**
 * Plantilla «Cercana» (EDITORIAL): portada a todo ancho con el color de la marca y un logo grande, titulares en
 * serifa, mucho aire y densidad baja; en escritorio el contenido se reparte en columnas, como una revista. Los servicios se cuentan como una lista narrativa
 * (con su descripción completa) y el botón de reservar queda fijo abajo en el móvil.
 */
export default function FichaEditorial({ pestanas = null }) {
  const ficha = useFichaClinica();
  const { clinica, nombre, direccion, especialidades, servicios, etiquetaDe } = ficha;

  return (
    // Compensa el relleno de <main> para que la portada llegue al borde en móvil.
    <div className="-mx-4 -mt-6 pb-28 md:mx-0 md:mt-0 md:pb-0">
      <header className="rounded-b-[2rem] bg-primary px-6 pb-12 pt-10 text-primary-foreground md:rounded-[2.5rem] md:px-16 md:pb-16 md:pt-16">
        <LogoClinica
          ficha={ficha}
          textoClase="text-4xl md:text-5xl"
          className="h-24 w-24 rounded-[1.75rem] ring-4 ring-primary-foreground/40 md:h-36 md:w-36 md:rounded-[2.25rem]"
        />
        <h1
          style={serif}
          className="mt-8 max-w-3xl text-balance text-4xl font-semibold leading-[1.08] tracking-tight md:text-6xl"
        >
          {nombre}
        </h1>
      </header>

      <div className="px-6 md:px-4">
        {pestanas && <div className="pt-6">{pestanas}</div>}

        {/* Fijo abajo en móvil; desde md va en el flujo, bajo la portada. */}
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:static md:border-0 md:bg-transparent md:p-0 md:pt-10">
          <EnlaceReserva ficha={ficha} className="w-full rounded-full text-base md:w-auto md:px-8" />
        </div>

        {especialidades.length > 0 && (
          <section aria-labelledby="titulo-especialidades" className="mt-14">
            <h2 id="titulo-especialidades" style={serif} className="text-3xl font-semibold leading-tight text-gray-900">
              En qué nos especializamos
            </h2>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {especialidades.map((e) => (
                <li key={e.clave} className="flex items-center gap-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-primary/60 text-gray-900">
                    <ServicioIcon nombre={e.icono} size={20} />
                  </span>
                  <span style={serif} className="text-xl text-gray-900">
                    {e.nombre}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="titulo-servicios" className="mt-16">
          <h2 id="titulo-servicios" style={serif} className="text-3xl font-semibold leading-tight text-gray-900">
            Nuestros servicios
          </h2>

          <div className="mt-8">
            <EstadoCatalogo ficha={ficha} esqueleto={<CatalogoCargando />}>
              <ul className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-12 xl:grid-cols-3">
                {servicios.map((s) => {
                  const etiqueta = etiquetaDe(s);
                  return (
                    <li key={s.id} className="border-t border-gray-200 py-8 first:border-t-0 first:pt-0 lg:border-t-2 lg:border-primary/30 lg:pt-5 lg:first:border-t-2 lg:first:pt-5">
                      {etiqueta && (
                        <p style={serif} className="mb-1 text-base italic text-gray-700">
                          {etiqueta}
                        </p>
                      )}
                      <h3 style={serif} className="text-2xl font-semibold leading-snug text-gray-900">
                        {s.nombre}
                      </h3>
                      {s.descripcion && (
                        <p style={serif} className="mt-3 text-lg leading-relaxed text-gray-800">
                          {s.descripcion}
                        </p>
                      )}
                      <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-gray-800">
                        {s.duracionMin ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock size={15} aria-hidden="true" />
                            {duracion(s.duracionMin)}
                          </span>
                        ) : null}
                        <span className="font-semibold">{precio(s.precio) || 'Precio a consultar'}</span>
                      </p>
                    </li>
                  );
                })}
              </ul>
            </EstadoCatalogo>
          </div>
        </section>

        <InfoDeLaClinica clinicaId={clinica?.id} variante="EDITORIAL" />
        <ConsejosDeLaClinica clinicaId={clinica?.id} slug={clinica?.slug} variante="EDITORIAL" />
        <ProductosDeLaClinica clinicaId={clinica?.id} slug={clinica?.slug} variante="EDITORIAL" />
        <ResenasDeLaClinica clinicaId={clinica?.id} variante="EDITORIAL" />

        <section aria-labelledby="titulo-contacto" className="mb-12 mt-16 rounded-3xl bg-primary/10 px-6 py-8 md:px-10">
          <h2 id="titulo-contacto" style={serif} className="text-3xl font-semibold leading-tight text-gray-900">
            Dónde encontrarnos
          </h2>
          <p style={serif} className="mt-4 text-xl leading-relaxed text-gray-900">
            <span className="sr-only">Dirección: </span>
            {direccion}
          </p>
          <div className="mt-3 flex flex-col items-start gap-x-6 sm:flex-row sm:flex-wrap">
            <EnlaceTelefono ficha={ficha} />
            <EnlaceComoLlegar ficha={ficha} />
          </div>
        </section>
      </div>
    </div>
  );
}
