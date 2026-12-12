import { Clock, MapPin, Phone } from 'lucide-react';
import ServicioIcon from '../ServicioIcon';
import Badge from '../ui/Badge';
import Card from '../ui/Card';
import PageHeader from '../ui/PageHeader';
import Skeleton from '../ui/Skeleton';
import { duracion, precio } from '../../utils/formato';
import { EnlaceComoLlegar, EnlaceReserva, EnlaceTelefono, EstadoCatalogo, LogoClinica } from './piezas';
import { useFichaClinica } from './useFichaClinica';

function CatalogoCargando() {
  return (
    <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex gap-3 rounded-xl border border-gray-200 bg-white p-4">
          <Skeleton className="h-11 w-11 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Plantilla «Consultorio» (CLASICA, la de por defecto): una columna centrada, tarjeta de contacto con filete de la
 * marca, catálogo en dos columnas, tipografía sin serifa y densidad media.
 */
export default function FichaClasica({ pestanas = null }) {
  const ficha = useFichaClinica();
  const { nombre, direccion, telefono, especialidades, servicios, etiquetaDe } = ficha;

  return (
    <div className="mx-auto max-w-6xl pb-24 md:pb-0">
      <div className="mb-4 flex items-center gap-4 rounded-3xl bg-gray-100 p-5 sm:p-7">
        <LogoClinica ficha={ficha} className="h-16 w-16 rounded-2xl sm:h-20 sm:w-20" textoClase="text-2xl" />
        <div className="min-w-0 flex-1">
          <PageHeader titulo={nombre} className="mb-0" />
        </div>
      </div>

      {pestanas && <div className="mb-5">{pestanas}</div>}

      <Card className="mb-4 flex flex-col gap-2 text-sm text-gray-700">
        <h2 className="sr-only">Contacto y ubicación</h2>
        <p className="flex items-start gap-2">
          <MapPin size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
          <span>
            <span className="sr-only">Dirección: </span>
            {direccion}
          </span>
        </p>
        {telefono && (
          <p className="flex items-center gap-2">
            <Phone size={18} aria-hidden="true" className="shrink-0 text-primary" />
            <EnlaceTelefono ficha={ficha} />
          </p>
        )}
        <EnlaceComoLlegar ficha={ficha} className="self-start text-sm" />
      </Card>

      {/* Fijo abajo en móvil; en pantallas medianas queda en el flujo de la página. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white p-3 md:static md:mb-6 md:border-0 md:bg-transparent md:p-0">
        <EnlaceReserva ficha={ficha} variante="acento" className="w-full md:w-auto" />
      </div>

      {especialidades.length > 0 && (
        <section aria-labelledby="titulo-especialidades" className="mb-6">
          <h2 id="titulo-especialidades" className="mb-2 text-lg font-semibold text-gray-900">
            Especialidades
          </h2>
          <ul className="flex flex-wrap gap-2">
            {especialidades.map((e) => (
              <li key={e.clave}>
                {/* Texto oscuro sobre blanco y filete de la marca: legible con cualquier color de marca. */}
                <span className="inline-flex items-center rounded-full bg-gray-100 px-4 py-1.5 text-sm font-semibold text-primary">
                  {e.nombre}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="titulo-servicios">
        <h2 id="titulo-servicios" className="mb-3 text-lg font-semibold text-gray-900">
          Servicios
        </h2>

        <EstadoCatalogo ficha={ficha} esqueleto={<CatalogoCargando />}>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {servicios.map((s) => {
              const etiqueta = etiquetaDe(s);
              return (
                <Card as="li" key={s.id} className="flex gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-primary">
                    <ServicioIcon nombre={s.nombreIcono} size={22} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-semibold text-gray-900">{s.nombre}</h3>
                    {etiqueta && (
                      <Badge tono="neutro" className="mt-1">
                        {etiqueta}
                      </Badge>
                    )}
                    {s.descripcion && <p className="mt-1 text-sm text-gray-600">{s.descripcion}</p>}
                    <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-700">
                      {s.duracionMin ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock size={14} aria-hidden="true" />
                          {duracion(s.duracionMin)}
                        </span>
                      ) : null}
                      <span className="font-medium">{precio(s.precio) || 'Precio a consultar'}</span>
                    </p>
                  </div>
                </Card>
              );
            })}
          </ul>
        </EstadoCatalogo>
      </section>
    </div>
  );
}
