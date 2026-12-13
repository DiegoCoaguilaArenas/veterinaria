import { Clock, MapPin, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import ServicioIcon from '../ServicioIcon';
import BotonFavorito from '../favoritos/BotonFavorito';
import Badge from '../ui/Badge';
import { claseBoton } from '../ui/Button';
import Card from '../ui/Card';
import PageHeader from '../ui/PageHeader';
import Skeleton from '../ui/Skeleton';
import { duracion, precio } from '../../utils/formato';
import { ConsejosDeLaClinica, ProductosDeLaClinica } from './AdelantosClinica';
import { InfoDeLaClinica, ResenasDeLaClinica } from './InfoYResenas';
import { EnlaceComoLlegar, EnlaceReserva, EnlaceTelefono, EstadoCatalogo, LogoClinica } from './piezas';
import { useFichaClinica } from './useFichaClinica';

function CatalogoCargando() {
  return (
    <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex gap-3 rounded-2xl border border-gray-200 bg-white p-4">
          <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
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
 * Plantilla «Consultorio» (CLASICA, la de por defecto; diseño «Clínica Veterinaria Huellas · Inicio»): panel de presentación con
 * el logo, el nombre y los accesos para pedir cita; pestañas en píldoras; contacto; especialidades; servicios; un adelanto de los
 * consejos y de la tienda de la clínica y un cierre para contactar.
 */
export default function FichaClasica({ pestanas = null }) {
  const ficha = useFichaClinica();
  const { clinica, nombre, direccion, telefono, especialidades, servicios, etiquetaDe } = ficha;

  return (
    <div className="pb-24 md:pb-0">
      <section aria-label="Presentación de la clínica" className="mb-4 flex flex-col gap-6 rounded-3xl bg-gray-100 p-6 sm:p-8 md:flex-row md:items-center">
        <LogoClinica ficha={ficha} className="h-20 w-20 rounded-2xl sm:h-28 sm:w-28" textoClase="text-3xl" />
        <div className="min-w-0 flex-1">
          <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-primary/80">Clínica veterinaria</p>
          <PageHeader titulo={nombre} descripcion={especialidades.length > 0 ? undefined : 'Cuidado cercano para tu mascota.'} className="mb-2" />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {/* Fijo abajo en móvil; en pantallas medianas queda en el flujo de la página. */}
            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white p-3 md:static md:border-0 md:bg-transparent md:p-0">
              <EnlaceReserva ficha={ficha} variante="acento" className="w-full md:w-auto" />
            </div>
            <BotonFavorito clinica={clinica} />
          </div>
        </div>
      </section>

      {pestanas && <div className="mb-5">{pestanas}</div>}

      {/* En escritorio, contacto y especialidades comparten fila. */}
      <div className="lg:mb-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      <Card className="mb-4 flex flex-col gap-2 text-sm text-gray-700 lg:mb-0">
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

      {especialidades.length > 0 && (
        <section aria-labelledby="titulo-especialidades" className="mb-6 lg:mb-0">
          <h2 id="titulo-especialidades" className="mb-2 text-lg font-semibold text-gray-900">
            Especialidades
          </h2>
          <ul className="flex flex-wrap gap-2">
            {especialidades.map((e) => (
              <li key={e.clave}>
                <span className="inline-flex items-center rounded-full bg-gray-100 px-4 py-1.5 text-sm font-semibold text-primary">{e.nombre}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      </div>

      <section aria-labelledby="titulo-servicios">
        <h2 id="titulo-servicios" className="mb-3 font-marca text-2xl font-semibold text-primary">
          Servicios
        </h2>

        <EstadoCatalogo ficha={ficha} esqueleto={<CatalogoCargando />}>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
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

      <InfoDeLaClinica clinicaId={clinica?.id} />
      <ConsejosDeLaClinica clinicaId={clinica?.id} slug={clinica?.slug} />
      <ProductosDeLaClinica clinicaId={clinica?.id} slug={clinica?.slug} />
      <ResenasDeLaClinica clinicaId={clinica?.id} />

      <section aria-labelledby="titulo-contactar" className="mt-10 flex flex-col gap-4 rounded-2xl bg-primary p-8 text-primary-foreground sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="titulo-contactar" className="font-marca text-2xl font-semibold">
            ¿Tienes dudas antes de agendar?
          </h2>
          <p className="text-sm opacity-90">Habla con la clínica y encuentra la atención que tu mascota necesita.</p>
        </div>
        {telefono ? (
          <a href={ficha.telefonoHref} className={claseBoton({ variante: 'acento' })}>
            Contactar con la clínica
          </a>
        ) : (
          <Link to={ficha.urlReserva} className={claseBoton({ variante: 'acento' })}>
            Solicitar una cita
          </Link>
        )}
      </section>
    </div>
  );
}
