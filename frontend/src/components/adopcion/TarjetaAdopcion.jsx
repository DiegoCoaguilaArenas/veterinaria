import { MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { FUENTE_MONO, FUENTE_SERIF } from '../ficha/piezas';
import Badge from '../ui/Badge';
import FotoMascota from './FotoMascota';
import { EstadoAdopcionBadge } from './Insignias';
import { distanciaLegible, edadLegible, etiquetaSexo, etiquetaTamano } from '../../utils/adopcion';

// Tres variantes visuales, una por plantilla de la ficha (CLASICA «Consultorio», EDITORIAL «Cercana», MOSAICO «Panel»).
const VARIANTES = {
  CLASICA: {
    tarjeta: 'flex gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm sm:flex-col sm:p-4',
    foto: 'h-28 w-28 shrink-0 rounded-lg sm:h-48 sm:w-full',
    titulo: 'text-lg font-semibold text-gray-900',
    estilo: undefined,
  },
  EDITORIAL: {
    tarjeta: 'flex flex-col gap-4 border-t border-gray-200 pt-6',
    foto: 'aspect-[4/3] w-full rounded-3xl',
    titulo: 'text-2xl font-semibold leading-snug text-gray-900',
    estilo: { fontFamily: FUENTE_SERIF },
  },
  MOSAICO: {
    tarjeta: 'flex gap-3 rounded-xl border border-gray-300 bg-white p-3 sm:flex-col',
    foto: 'h-24 w-24 shrink-0 rounded-lg sm:h-40 sm:w-full',
    titulo: 'text-base font-bold text-gray-900',
    estilo: { fontFamily: FUENTE_MONO },
  },
};

/**
 * Tarjeta de una mascota del catálogo público (`TarjetaAdopcion` del backend). Todo el título es un enlace al detalle.
 * `mostrarClinica` pinta el nombre de la clínica (se oculta dentro de la ficha de la propia clínica).
 */
export default function TarjetaAdopcion({ mascota, variante = 'CLASICA', mostrarClinica = true }) {
  const v = VARIANTES[variante] ?? VARIANTES.CLASICA;
  const distancia = distanciaLegible(mascota.distanciaKm);
  const datos = [mascota.especieNombre, mascota.raza].filter(Boolean).join(' · ');

  return (
    <li className={`relative ${v.tarjeta}`}>
      <FotoMascota ruta={mascota.portadaUrl} className={v.foto} />
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 style={v.estilo} className={v.titulo}>
          {/* El enlace cubre toda la tarjeta (after:absolute) pero su nombre accesible es solo el de la mascota. */}
          <Link to={`/adopcion/${mascota.id}`} className="after:absolute after:inset-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            {mascota.nombre}
          </Link>
        </h3>
        <p className="mt-0.5 text-sm text-gray-700">{datos}</p>
        <p className="text-sm text-gray-700">
          {etiquetaSexo(mascota.sexo)} · {edadLegible(mascota.edadMeses)} · {etiquetaTamano(mascota.tamano)}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {mascota.estado === 'EN_PROCESO' && <EstadoAdopcionBadge estado="EN_PROCESO" />}
          {mascota.vacunado && <Badge tono="primario">Vacunado</Badge>}
          {mascota.esterilizado && <Badge tono="primario">Esterilizado</Badge>}
        </div>
        {(mostrarClinica || distancia) && (
          <p className="mt-auto flex items-center gap-1.5 pt-3 text-xs text-gray-600">
            <MapPin size={14} aria-hidden="true" className="shrink-0" />
            <span className="min-w-0 break-words">
              {mostrarClinica && mascota.clinica?.nombre}
              {mostrarClinica && distancia && ' · '}
              {distancia && `a ${distancia}`}
            </span>
          </p>
        )}
      </div>
    </li>
  );
}
