import { ArrowRight, Lightbulb, PawPrint, ShoppingBag, Star, Stethoscope } from 'lucide-react';
import { Link } from 'react-router-dom';
import BannerInicio from './BannerInicio';
import FotoMascota from '../adopcion/FotoMascota';
import { TarjetaClinicaGeneral, TarjetaConsejo, TarjetaProductoGeneral } from '../plataforma/TarjetasGenerales';
import { claseBoton } from '../ui/Button';
import { useFetch } from '../../hooks/useFetch';
import { listarAdopcionesPublicas } from '../../services/adopcionService';
import { listarBannersPublicos } from '../../services/bannerService';
import { listarClinicasDestacadas, listarClinicasPopulares } from '../../services/clinicaService';
import { listarProductosGenerales } from '../../services/productoService';
import { listarRecomendacionesGenerales } from '../../services/recomendacionService';
import { distanciaLegible, edadLegible } from '../../utils/adopcion';

const ATAJOS = [
  { to: '/clinicas', icono: Stethoscope, titulo: 'Veterinarias', texto: 'Atención cerca de ti' },
  { to: '/consejos', icono: Lightbulb, titulo: 'Consejos de cuidado', texto: 'Guías para cada etapa' },
  { to: '/tienda', icono: ShoppingBag, titulo: 'Tienda de productos', texto: 'Todo para su bienestar' },
  { to: '/adopcion', icono: PawPrint, titulo: 'Adopción', texto: 'Encuentra un hogar' },
];

/** «¿Qué necesita tu mejor amigo?»: atajos a las secciones generales. */
export function Atajos() {
  return (
    <section aria-labelledby="atajos-titulo" className="mb-2">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 id="atajos-titulo" className="font-marca text-[22px] font-semibold text-primary">
          ¿Qué necesita tu mejor amigo?
        </h2>
        <p className="hidden text-sm text-gray-600 sm:block">Todo su mundo, conectado.</p>
      </div>
      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {ATAJOS.map(({ to, icono: Icono, titulo, texto }) => (
          <li key={to}>
            <Link to={to} className="flex h-full min-h-[44px] flex-col gap-2 rounded-2xl border border-gray-200 bg-white p-5 hover:bg-gray-50">
              <Icono size={26} aria-hidden="true" className="text-primary" />
              <span className="text-[13px] font-semibold text-primary">{titulo}</span>
              <span className="text-xs text-gray-600">{texto}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Envoltorio de una sección con datos: eyebrow, título y enlace «ver más». */
function Seccion({ id, eyebrow, titulo, enlace, children }) {
  return (
    <section aria-labelledby={id} className="mt-12">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-primary/80">{eyebrow}</p>
          <h2 id={id} className="font-marca text-2xl font-semibold text-primary">
            {titulo}
          </h2>
        </div>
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

// Cada sección con datos se oculta sola si no hay nada que mostrar o si la consulta falla: el inicio nunca queda roto.
const datosDe = (resultado) => (Array.isArray(resultado.data?.data) ? resultado.data.data : []);

// Los endpoints del contenido del inicio devuelven el arreglo directamente (sin paginación).
const lista = (resultado) => (Array.isArray(resultado.data) ? resultado.data : []);

/** Banners activos que publicó la administración (sin ninguno, la sección no existe). */
export function BannersInicio() {
  const banners = lista(useFetch((signal) => listarBannersPublicos({ signal }), []));
  if (banners.length === 0) return null;
  return (
    <section aria-label="Anuncios" className="mb-8 flex flex-col gap-4">
      {banners.map((b) => (
        <BannerInicio key={b.id} banner={b} />
      ))}
    </section>
  );
}

/** Ranking de popularidad según las reseñas de los clientes (sin reseñas no se muestra). */
export function ClinicasPopulares() {
  const populares = lista(useFetch((signal) => listarClinicasPopulares({ limite: 3 }, { signal }), []));
  if (populares.length === 0) return null;
  return (
    <Seccion id="populares-titulo" eyebrow="Lo que opinan las familias" titulo="Las veterinarias mejor valoradas">
      <ol className="grid gap-4 md:grid-cols-3">
        {populares.map((p) => (
          <li key={p.clinica.id}>
            <Link to={`/c/${p.clinica.slug}`} className="flex h-full flex-col gap-2 rounded-2xl border border-gray-200 bg-white p-5 hover:bg-gray-50">
              <span className="font-marca text-lg font-semibold text-gray-900">{p.clinica.nombre}</span>
              <span className="text-sm text-gray-600">{p.clinica.direccion}</span>
              <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700">
                <Star size={16} aria-hidden="true" className="fill-current" />
                {p.promedio.toFixed(1)}
                <span className="font-normal text-gray-600">
                  ({p.total} {p.total === 1 ? 'reseña' : 'reseñas'})
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </Seccion>
  );
}

export function ClinicasDestacadas() {
  const clinicas = lista(useFetch((signal) => listarClinicasDestacadas({ limite: 3 }, { signal }), []));
  if (clinicas.length === 0) return null;
  return (
    <Seccion id="clinicas-titulo" eyebrow="Cerca de ti" titulo="Su salud empieza con una buena elección" enlace={{ to: '/clinicas', texto: 'Ver más veterinarias' }}>
      <ul className="grid gap-4 md:grid-cols-3">
        {clinicas.map((c) => (
          <TarjetaClinicaGeneral key={c.id} clinica={c} />
        ))}
      </ul>
    </Seccion>
  );
}

export function ConsejosDestacados() {
  const consejos = datosDe(useFetch((signal) => listarRecomendacionesGenerales({ limite: 3 }, { signal }), []));
  if (consejos.length === 0) return null;
  return (
    <Seccion id="consejos-titulo" eyebrow="Aprende a cuidarlos mejor" titulo="Pequeños consejos, grandes cuidados" enlace={{ to: '/consejos', texto: 'Explorar consejos' }}>
      <ul className="grid gap-4 md:grid-cols-3">
        {consejos.map((c, i) => (
          <TarjetaConsejo key={c.id} consejo={c} indice={i} />
        ))}
      </ul>
    </Seccion>
  );
}

export function ProductosDestacados() {
  const productos = datosDe(useFetch((signal) => listarProductosGenerales({ limite: 3 }, { signal }), []));
  if (productos.length === 0) return null;
  return (
    <Seccion id="productos-titulo" eyebrow="Si cuida lo que quiere" titulo="Sus próximos favoritos están aquí" enlace={{ to: '/tienda', texto: 'Ir a la tienda' }}>
      <ul className="grid gap-4 md:grid-cols-3">
        {productos.map((p) => (
          <TarjetaProductoGeneral key={p.id} producto={p} />
        ))}
      </ul>
    </Seccion>
  );
}

/** «Juntos, hacemos más por ellos»: la primera mascota en adopción de las clínicas, con un acceso al catálogo. */
export function AdopcionDestacada() {
  const [mascota] = datosDe(useFetch((signal) => listarAdopcionesPublicas({ limite: 1 }, { signal }), []));
  if (!mascota) return null;
  const datos = [mascota.especieNombre, mascota.raza, edadLegible(mascota.edadMeses)].filter(Boolean).join(' · ');
  const distancia = distanciaLegible(mascota.distanciaKm);
  return (
    <Seccion id="adopcion-titulo" eyebrow="Una comunidad que cuida" titulo="Juntos, hacemos más por ellos">
      <div className="grid overflow-hidden rounded-2xl bg-gray-100 md:grid-cols-[1fr_1.2fr]">
        <FotoMascota ruta={mascota.portadaUrl} className="h-60 w-full md:h-full" />
        <div className="flex flex-col items-start justify-center gap-3 p-8">
          <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-primary">Adopta una mascota</span>
          <h3 className="font-marca text-2xl font-semibold text-primary">{mascota.nombre} te está esperando.</h3>
          <p className="text-sm text-gray-600">
            {datos}
            {mascota.clinica?.nombre && ` · ${mascota.clinica.nombre}`}
            {distancia && ` · ${distancia}`}
          </p>
          <p className="text-sm text-gray-600">Dale una oportunidad y empieza una nueva historia juntos.</p>
          <div className="flex flex-wrap gap-3">
            <Link to={`/adopcion/${mascota.id}`} className={claseBoton({ variante: 'primario' })}>
              Conocer a {mascota.nombre}
            </Link>
            <Link to="/adopcion" className={claseBoton({ variante: 'secundario' })}>
              Ver todas las mascotas
            </Link>
          </div>
        </div>
      </div>
    </Seccion>
  );
}
