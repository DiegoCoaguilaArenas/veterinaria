import { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import EtiquetaCoincidencia from '../buscador/EtiquetaCoincidencia';
import BotonFavorito from '../favoritos/BotonFavorito';
import { claseBoton } from '../ui/Button';
import Card from '../ui/Card';
import { useFavoritos } from '../../context/FavoritosProvider';
import { distanciaKm } from '../../utils/formato';
import { logoDeClinica } from '../../utils/tema';

function iniciales(nombre = '') {
  return (
    nombre
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((palabra) => palabra[0].toUpperCase())
      .join('') || 'V'
  );
}

/**
 * Tarjeta de una clínica del buscador: logo (o iniciales), nombre, dirección, distancia, enlace a su ficha y,
 * si viene de la búsqueda por necesidad, por qué coincide.
 * Para un CLIENTE con sesión lleva además el corazón de favoritas (mejora C4).
 * `clinica`: { id, nombre, slug, direccion, logoUrl?, logoArchivoUrl?, distanciaKm?, coincidencias? }.
 *   `coincidencias`: [{ tipo: 'ESPECIALIDAD'|'SERVICIO', etiqueta, texto }].
 */
export default function ClinicaCard({ clinica }) {
  const logo = logoDeClinica(clinica);
  const { disponible: conFavoritas } = useFavoritos();
  const [logoRoto, setLogoRoto] = useState(false);
  useEffect(() => setLogoRoto(false), [logo]);

  const distancia = distanciaKm(clinica.distanciaKm);
  const coincidencias = Array.isArray(clinica.coincidencias) ? clinica.coincidencias.filter((c) => c?.texto) : [];

  return (
    <Card as="li" className="relative grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
      <BotonFavorito clinica={clinica} className="absolute right-1 top-1 z-10" />
      {logo && !logoRoto ? (
        <img
          src={logo}
          alt={`Logo de ${clinica.nombre}`}
          onError={() => setLogoRoto(true)}
          className="h-14 w-14 shrink-0 rounded-full border border-gray-200 bg-white object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground"
        >
          {iniciales(clinica.nombre)}
        </span>
      )}

      <div className={`min-w-0 ${conFavoritas ? 'pr-9' : ''}`}>
        <h3 className="truncate text-base font-semibold text-gray-900">{clinica.nombre}</h3>
        <p className="mt-0.5 flex items-start gap-1 text-sm text-gray-600">
          <MapPin size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span className="min-w-0">{clinica.direccion}</span>
        </p>
        {distancia && <p className="mt-1 text-sm font-medium text-primary">{distancia}</p>}
      </div>

      {coincidencias.length > 0 && (
        <ul
          aria-label={`Por qué aparece ${clinica.nombre}`}
          className="col-span-2 flex flex-wrap gap-1.5 sm:col-span-2 sm:col-start-2 sm:row-start-2"
        >
          {coincidencias.map((c) => (
            <li key={`${c.tipo}-${c.etiqueta}-${c.servicio?.id ?? ''}`} className="max-w-full">
              <EtiquetaCoincidencia coincidencia={c} />
            </li>
          ))}
        </ul>
      )}

      <Link
        to={`/c/${clinica.slug}`}
        aria-label={`Ver clínica ${clinica.nombre}`}
        className={claseBoton({
          variante: 'secundario',
          tamano: 'sm',
          className: 'col-span-2 w-full sm:col-span-1 sm:col-start-3 sm:row-start-1 sm:w-auto',
        })}
      >
        Ver clínica
      </Link>
    </Card>
  );
}
