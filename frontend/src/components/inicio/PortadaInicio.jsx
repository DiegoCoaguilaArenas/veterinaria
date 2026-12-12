import { ArrowRight, Check, Heart, PawPrint } from 'lucide-react';
import { Link } from 'react-router-dom';
import { claseBoton } from '../ui/Button';

// Búsquedas rápidas: llevan al buscador con la consulta ya escrita (la consulta vive en la URL).
const BUSQUEDAS = [
  { texto: 'Urgencias 24 h', q: 'urgencias' },
  { texto: 'Vacunación', q: 'vacunación' },
  { texto: 'Consulta general', q: 'consulta general' },
];

const PASOS = [
  { n: '01', titulo: 'Busca cerca de ti', texto: 'Encuentra veterinarias por ubicación y servicio.' },
  { n: '02', titulo: 'Conoce tus opciones', texto: 'Revisa su información, servicios y tienda para elegir con calma.' },
  { n: '03', titulo: 'Elige la atención', texto: 'Consulta horarios y solicita una cita para tu mascota.' },
];

/** Presentación de la portada: titular, accesos rápidos al buscador y una tarjeta de confianza (diseño «Inicio»). */
export function Portada() {
  return (
    <section
      aria-label="Presentación"
      className="mb-8 grid items-center gap-8 rounded-3xl bg-gray-100 px-6 py-10 sm:px-10 lg:mb-10 lg:grid-cols-[1.1fr_1fr] lg:gap-12 lg:px-14 lg:py-14"
    >
      <div className="flex flex-col items-start gap-5">
        <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
          <Heart size={14} aria-hidden="true" />
          Su bienestar, en un solo lugar
        </span>
        <p className="font-marca text-4xl font-semibold leading-[1.16] text-primary sm:text-5xl lg:text-[54px]">
          El mejor cuidado para quien más te quiere.
        </p>
        <p className="max-w-lg text-base text-gray-600 sm:text-[17px]">
          Encuentra veterinarias, consejos y todo lo que tu mascota necesita. Más tranquilidad para ti, más bienestar para su vida.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <a href="#buscar" className={claseBoton({ variante: 'acento' })}>
            Buscar veterinaria
            <ArrowRight size={16} aria-hidden="true" />
          </a>
          <Link to="/adopcion" className={claseBoton({ variante: 'secundario' })}>
            Ver mascotas en adopción
          </Link>
        </div>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
          <span>Búsquedas populares:</span>
          {BUSQUEDAS.map(({ texto, q }) => (
            <Link key={q} to={`/?q=${encodeURIComponent(q)}`} className="inline-flex min-h-[44px] items-center font-medium text-primary hover:underline sm:min-h-0">
              {texto}
            </Link>
          ))}
        </p>
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-600">
          {['Profesionales verificados', 'Cerca de ti'].map((t) => (
            <li key={t} className="inline-flex items-center gap-1.5">
              <Check size={16} aria-hidden="true" className="text-primary" />
              {t}
            </li>
          ))}
        </ul>
      </div>

      <div aria-hidden="true" className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-2xl bg-white/70 lg:min-h-[400px]">
        <PawPrint className="h-40 w-40 text-primary/15 lg:h-56 lg:w-56" strokeWidth={1.25} />
        <div className="absolute bottom-6 left-6 flex items-start gap-3 rounded-xl bg-white px-5 py-4 shadow-sm">
          <Heart size={24} className="text-primary" />
          <div>
            <p className="text-[15px] font-semibold text-primary">En buenas manos. Siempre.</p>
            <p className="text-xs text-gray-600">Cuidado experto, con mucho cariño.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/** «Cuidado cercano, decisiones con confianza»: los tres pasos para encontrar atención. */
export function PasosConfianza() {
  return (
    <section aria-labelledby="pasos-titulo" className="mt-12">
      <div className="mb-5">
        <p className="text-[11px] font-bold uppercase tracking-wide text-primary/80">Un camino más sencillo</p>
        <h2 id="pasos-titulo" className="font-marca text-2xl font-semibold text-primary">
          Cuidado cercano, decisiones con confianza
        </h2>
      </div>
      <ol className="grid gap-4 md:grid-cols-3">
        {PASOS.map(({ n, titulo, texto }) => (
          <li key={n} className="flex items-center gap-4 rounded-xl border border-gray-200 bg-gray-50 p-5">
            <span className="rounded-[10px] bg-gray-100 px-2.5 py-2 text-[13px] font-bold text-primary">{n}</span>
            <div>
              <p className="font-semibold text-primary">{titulo}</p>
              <p className="text-xs text-gray-600">{texto}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Invitación a crear cuenta (solo sin sesión): banner verde oscuro con el botón de acento. */
export function InvitacionCuenta() {
  return (
    <section aria-labelledby="cuenta-titulo" className="mt-12 flex flex-col gap-6 rounded-2xl bg-primary p-8 text-primary-foreground sm:flex-row sm:items-center sm:justify-between sm:p-12">
      <div className="flex flex-col gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-secondary">Para ti. Para ellos. Para toda la vida.</p>
        <h2 id="cuenta-titulo" className="font-marca text-3xl font-semibold">
          Todo su bienestar, más cerca de ti.
        </h2>
        <p className="text-[15px] opacity-90">Crea tu cuenta y empieza a cuidar de lo que más quieres.</p>
      </div>
      <div className="flex flex-col items-start gap-2 sm:items-center">
        <Link to="/registro" className={claseBoton({ variante: 'acento' })}>
          Crear mi cuenta gratis
        </Link>
        <p className="text-[11px] opacity-90">Unirte es fácil. Cuidarles también.</p>
      </div>
    </section>
  );
}
