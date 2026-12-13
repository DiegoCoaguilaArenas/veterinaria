import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { urlHttpSegura } from '../../utils/tema';

const ESTILOS = {
  PRIMARIO: { caja: 'bg-primary text-primary-foreground', boton: 'bg-white text-gray-900 hover:bg-gray-100' },
  ACENTO: { caja: 'bg-secondary text-secondary-foreground', boton: 'bg-primary text-primary-foreground hover:bg-primary/90' },
  NEUTRO: { caja: 'border border-gray-200 bg-white text-gray-900', boton: 'bg-primary text-primary-foreground hover:bg-primary/90' },
};
const CLASE_BOTON = 'inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold';

/** El enlace de un banner: ruta interna (Link) o URL http(s) (enlace externo). Cualquier otra cosa no pinta botón. */
function Boton({ banner, clase, vistaPrevia }) {
  const texto = (
    <>
      {banner.etiquetaBoton || 'Ver más'}
      <ArrowRight size={16} aria-hidden="true" />
    </>
  );
  const { enlace } = banner;
  if (!enlace) return null;
  // En la vista previa de la administración el botón no navega.
  if (vistaPrevia) return <span className={clase}>{texto}</span>;
  if (enlace.startsWith('/') && !enlace.startsWith('//')) {
    return (
      <Link to={enlace} className={clase}>
        {texto}
      </Link>
    );
  }
  const externa = urlHttpSegura(enlace);
  if (!externa) return null;
  return (
    <a href={externa} target="_blank" rel="noopener noreferrer" className={clase}>
      {texto}
    </a>
  );
}

/** Un banner de la portada de inicio. El texto es plano (React lo escapa). */
export default function BannerInicio({ banner, vistaPrevia = false }) {
  const estilo = ESTILOS[banner.estilo] ?? ESTILOS.PRIMARIO;
  return (
    <div className={`flex flex-col gap-3 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6 ${estilo.caja}`}>
      <div className="min-w-0">
        <p className="font-marca text-lg font-semibold sm:text-xl">{banner.titulo}</p>
        {banner.texto && <p className="mt-1 text-sm opacity-90">{banner.texto}</p>}
      </div>
      <Boton banner={banner} clase={`${CLASE_BOTON} ${estilo.boton}`} vistaPrevia={vistaPrevia} />
    </div>
  );
}
