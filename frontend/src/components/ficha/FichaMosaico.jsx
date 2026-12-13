import { Clock, MapPin, Phone } from 'lucide-react';
import ServicioIcon from '../ServicioIcon';
import Skeleton from '../ui/Skeleton';
import { duracion, precio } from '../../utils/formato';
import { ConsejosDeLaClinica, ProductosDeLaClinica } from './AdelantosClinica';
import { InfoDeLaClinica, ResenasDeLaClinica } from './InfoYResenas';
import { EnlaceComoLlegar, EnlaceReserva, EnlaceTelefono, EstadoCatalogo, FUENTE_MONO, LogoClinica } from './piezas';
import { useFichaClinica } from './useFichaClinica';

const mono = { fontFamily: FUENTE_MONO };

// Cuadrícula de plano (filetes de la marca al 14 %): solo decoración, el texto va siempre en gris oscuro sobre blanco.
const PLANO = {
  backgroundImage:
    'linear-gradient(rgb(var(--color-primary) / 0.14) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--color-primary) / 0.14) 1px, transparent 1px)',
  backgroundSize: '22px 22px',
};

const BALDOSA = 'rounded-xl border border-gray-300 bg-white p-4';

function CatalogoCargando() {
  return (
    <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2">
      {[0, 1].map((i) => (
        <div key={i} className={`${BALDOSA} flex flex-col gap-3`}>
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
        </div>
      ))}
    </div>
  );
}

/** Datos rápidos de la columna lateral: cuántos servicios hay, precio mínimo y rango de duración. */
function resumenCatalogo(servicios) {
  const conPrecio = servicios.filter((s) => s.precio !== null && s.precio !== undefined && s.precio !== '');
  const precios = conPrecio.map((s) => Number(s.precio)).filter(Number.isFinite);
  const duraciones = servicios.map((s) => Number(s.duracionMin)).filter((n) => Number.isFinite(n) && n > 0);
  return {
    total: servicios.length,
    desde: precios.length > 0 ? precio(Math.min(...precios)) : '',
    minimo: duraciones.length > 0 ? duracion(Math.min(...duraciones)) : '',
    maximo: duraciones.length > 0 ? duracion(Math.max(...duraciones)) : '',
  };
}

function Dato({ etiqueta, children }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-gray-200 py-2 first:border-t-0">
      <dt className="text-sm text-gray-700">{etiqueta}</dt>
      <dd style={mono} className="text-right text-sm font-semibold tabular-nums text-gray-900">
        {children}
      </dd>
    </div>
  );
}

/**
 * Plantilla «Panel» (MOSAICO): cuadrícula tipo bento de alta densidad (contacto, cómo llegar, especialidades y
 * servicios agrupados por etiqueta). Las cifras (precio, duración) van en monoespaciado y, en escritorio, la columna
 * lateral con la identidad de la clínica y el botón de reservar queda fija al desplazarse.
 */
export default function FichaMosaico({ pestanas = null }) {
  const ficha = useFichaClinica();
  const { clinica, nombre, direccion, telefono, especialidades, servicios, grupos, estado } = ficha;
  const resumen = resumenCatalogo(servicios);

  return (
    <div className="grid gap-3 pb-24 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start lg:pb-0">
      <aside aria-label="Resumen y reserva" className="order-first flex flex-col gap-3 lg:order-last lg:sticky lg:top-4">
        <div className="flex items-center gap-3 rounded-xl bg-primary p-4 text-primary-foreground lg:flex-col lg:items-start lg:gap-4 lg:p-5">
          <LogoClinica ficha={ficha} className="h-14 w-14 rounded-lg lg:h-20 lg:w-20 lg:rounded-xl" textoClase="text-xl lg:text-2xl" />
          <h1 className="min-w-0 text-balance text-xl font-bold leading-tight lg:text-2xl">{nombre}</h1>
        </div>

        {estado === 'listo' && (
          <dl aria-label="Datos del catálogo" className={`${BALDOSA} hidden py-2 lg:block`}>
            <Dato etiqueta="Servicios">{resumen.total}</Dato>
            {resumen.desde && <Dato etiqueta="Desde">{resumen.desde}</Dato>}
            {resumen.minimo && (
              <Dato etiqueta="Duración">{resumen.minimo === resumen.maximo ? resumen.minimo : `${resumen.minimo} a ${resumen.maximo}`}</Dato>
            )}
          </dl>
        )}

        {/* Fijo abajo en móvil; en escritorio forma parte de la columna lateral. */}
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:static lg:border-0 lg:bg-transparent lg:p-0">
          <EnlaceReserva ficha={ficha} className="w-full" />
        </div>
      </aside>

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-6">
        {pestanas && <div className="sm:col-span-6">{pestanas}</div>}

        <section aria-labelledby="titulo-contacto" className={`${BALDOSA} sm:col-span-2`}>
          <h2 id="titulo-contacto" className="flex items-center gap-2 text-sm font-semibold text-gray-900">
            <Phone size={16} aria-hidden="true" />
            Contacto
          </h2>
          {telefono ? (
            <p className="mt-2" style={mono}>
              <EnlaceTelefono ficha={ficha} />
            </p>
          ) : (
            <p className="mt-2 text-sm text-gray-700">Esta clínica no publicó un teléfono.</p>
          )}
        </section>

        <section aria-labelledby="titulo-llegar" style={PLANO} className="rounded-xl border border-gray-300 bg-white p-4 sm:col-span-4">
          <h2 id="titulo-llegar" className="text-sm font-semibold text-gray-900">
            Cómo llegar
          </h2>
          <div className="mt-2 flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow">
              <MapPin size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0 rounded-lg bg-white/90 px-2 py-1">
              <p className="text-sm font-medium text-gray-900">
                <span className="sr-only">Dirección: </span>
                {direccion}
              </p>
              <EnlaceComoLlegar ficha={ficha} className="text-sm" />
            </div>
          </div>
        </section>

        {especialidades.length > 0 && (
          <section aria-labelledby="titulo-especialidades" className={`${BALDOSA} sm:col-span-6`}>
            <h2 id="titulo-especialidades" className="text-sm font-semibold text-gray-900">
              Especialidades
            </h2>
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
              {especialidades.map((e) => (
                <li
                  key={e.clave}
                  className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-2 text-sm font-medium text-gray-900"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
                    <ServicioIcon nombre={e.icono} size={15} />
                  </span>
                  <span className="min-w-0">{e.nombre}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="titulo-servicios" className="sm:col-span-6">
          <h2 id="titulo-servicios" className="mb-2 text-base font-semibold text-gray-900">
            Servicios
          </h2>
          <EstadoCatalogo ficha={ficha} esqueleto={<CatalogoCargando />}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {grupos.map((grupo, i) => {
                const ancho = grupos.length % 2 === 1 && i === grupos.length - 1 ? 'sm:col-span-2' : '';
                const titulo = grupo.nombre ?? (grupos.length > 1 ? 'Otros servicios' : 'Todos los servicios');
                return (
                  <div key={grupo.clave ?? 'sin-etiqueta'} className={`${BALDOSA} ${ancho}`}>
                    <h3 className="mb-2 flex items-baseline justify-between gap-2 text-sm font-semibold text-gray-900">
                      {titulo}
                      <span style={mono} className="text-xs font-normal tabular-nums text-gray-700">
                        {grupo.servicios.length}
                      </span>
                    </h3>
                    <ul>
                      {grupo.servicios.map((s) => (
                        <li key={s.id} className="border-t border-gray-200 py-2.5 first:border-t-0 first:pt-0 last:pb-0">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-start gap-2">
                              <span className="mt-0.5 text-primary">
                                <ServicioIcon nombre={s.nombreIcono} size={16} />
                              </span>
                              <h4 className="min-w-0 text-sm font-semibold text-gray-900">{s.nombre}</h4>
                            </div>
                            <span style={mono} className="shrink-0 text-right text-sm font-semibold tabular-nums text-gray-900">
                              {precio(s.precio) || 'Precio a consultar'}
                            </span>
                          </div>
                          {s.descripcion && <p className="mt-0.5 pl-6 text-xs leading-snug text-gray-700">{s.descripcion}</p>}
                          {s.duracionMin ? (
                            <p style={mono} className="mt-1 flex items-center gap-1 pl-6 text-xs tabular-nums text-gray-700">
                              <Clock size={12} aria-hidden="true" />
                              {duracion(s.duracionMin)}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </EstadoCatalogo>
        </section>

        <InfoDeLaClinica clinicaId={clinica?.id} variante="MOSAICO" />
        <ConsejosDeLaClinica clinicaId={clinica?.id} slug={clinica?.slug} variante="MOSAICO" />
        <ProductosDeLaClinica clinicaId={clinica?.id} slug={clinica?.slug} variante="MOSAICO" />
        <ResenasDeLaClinica clinicaId={clinica?.id} variante="MOSAICO" />
      </div>
    </div>
  );
}
