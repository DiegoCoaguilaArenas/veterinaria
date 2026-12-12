import { ArrowRight, Clock, MapPin, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import ServicioIcon from '../ServicioIcon';
import BotonFavorito from '../favoritos/BotonFavorito';
import ProductoImagen from '../tienda/ProductoImagen';
import Badge from '../ui/Badge';
import { claseBoton } from '../ui/Button';
import Card from '../ui/Card';
import PageHeader from '../ui/PageHeader';
import Skeleton from '../ui/Skeleton';
import { useFetch } from '../../hooks/useFetch';
import { listarProductosPublicos } from '../../services/productoService';
import { listarRecomendacionesPublicas } from '../../services/recomendacionService';
import { duracion, precio } from '../../utils/formato';
import { infoCategoria } from '../../utils/recomendaciones';
import { EnlaceComoLlegar, EnlaceReserva, EnlaceTelefono, EstadoCatalogo, LogoClinica } from './piezas';
import { useFichaClinica } from './useFichaClinica';

function CatalogoCargando() {
  return (
    <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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

/** Encabezado de una sección de la ficha con enlace «ver todo». */
function Seccion({ id, titulo, enlace, children }) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h2 id={id} className="font-marca text-2xl font-semibold text-primary">
          {titulo}
        </h2>
        {enlace && (
          <Link to={enlace.to} className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
            {enlace.texto}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** Adelanto de los consejos de la clínica (tres) con enlace a la sección completa. Se oculta si no hay ninguno. */
function ConsejosDeLaClinica({ clinicaId, slug }) {
  const { data } = useFetch((signal) => listarRecomendacionesPublicas(clinicaId, { limite: 3 }, { signal }), [clinicaId], { enabled: Boolean(clinicaId) });
  const consejos = Array.isArray(data?.data) ? data.data : [];
  if (consejos.length === 0) return null;
  return (
    <Seccion id="titulo-consejos" titulo="Pequeños consejos, grandes cuidados" enlace={{ to: `/c/${slug}/consejos`, texto: 'Ver todas las recomendaciones' }}>
      <ul className="grid gap-4 md:grid-cols-3">
        {consejos.map((c) => (
          <Card as="li" key={c.id} className="flex flex-col gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-primary">{infoCategoria(c.categoria).etiqueta} · {c.especieNombre}</p>
            <h3 className="font-marca text-lg font-semibold text-gray-900">{c.titulo}</h3>
            <p className="line-clamp-3 whitespace-pre-line text-sm text-gray-700">{c.contenido}</p>
          </Card>
        ))}
      </ul>
    </Seccion>
  );
}

/** Adelanto de la tienda de la clínica (tres productos) con enlace a la sección completa. Se oculta si no hay ninguno. */
function ProductosDeLaClinica({ clinicaId, slug }) {
  const { data } = useFetch((signal) => listarProductosPublicos(clinicaId, { limite: 3 }, { signal }), [clinicaId], { enabled: Boolean(clinicaId) });
  const productos = Array.isArray(data?.data) ? data.data : [];
  if (productos.length === 0) return null;
  return (
    <Seccion id="titulo-productos" titulo="Todo para seguir cuidándolos en casa" enlace={{ to: `/c/${slug}/tienda`, texto: 'Ver todos los productos' }}>
      <ul className="grid gap-4 md:grid-cols-3">
        {productos.map((p) => (
          <li key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white">
            <ProductoImagen ruta={p.imagenUrl} className="h-36 w-full bg-gray-100" />
            <div className="flex flex-1 flex-col gap-1 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-primary">{p.categoriaNombre}</p>
              <h3 className="font-semibold text-gray-900">{p.nombre}</h3>
              <p className="mt-auto pt-2 text-lg font-bold text-gray-900">{precio(p.precio)}</p>
            </div>
          </li>
        ))}
      </ul>
    </Seccion>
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
    <div className="mx-auto max-w-6xl pb-24 md:pb-0">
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

      {especialidades.length > 0 && (
        <section aria-labelledby="titulo-especialidades" className="mb-6">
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

      <section aria-labelledby="titulo-servicios">
        <h2 id="titulo-servicios" className="mb-3 font-marca text-2xl font-semibold text-primary">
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

      <ConsejosDeLaClinica clinicaId={clinica?.id} slug={clinica?.slug} />
      <ProductosDeLaClinica clinicaId={clinica?.id} slug={clinica?.slug} />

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
