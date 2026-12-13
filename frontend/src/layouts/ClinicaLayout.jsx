import { Suspense, lazy } from 'react';
import { Link, Outlet, useParams } from 'react-router-dom';
import BrandHeader from '../components/BrandHeader';
import CabeceraPlataforma from '../components/plataforma/CabeceraPlataforma';
import PiePlataforma from '../components/plataforma/PiePlataforma';
import BotonFavorito from '../components/favoritos/BotonFavorito';
import TenantGate from '../components/TenantGate';
import Spinner from '../components/ui/Spinner';
import SaltarAlContenido from '../components/ui/SaltarAlContenido';
import { CarritoProvider } from '../context/CarritoProvider';
import { TenantProvider, useTenant } from '../context/TenantProvider';
import { useAuth } from '../context/AuthContext';
import { rutaInicio } from '../utils/roles';
import { ANCHO_CLINICA, normalizarPlantilla } from '../utils/plantillas';

// El asistente (y socket.io-client) se carga aparte: no engorda el chunk inicial.
const ChatWidget = lazy(() => import('../components/chat/ChatWidget'));

const ENLACE_CABECERA =
  'inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium hover:bg-primary-foreground/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-foreground';

function Cabecera() {
  const { clinica, loading, error } = useTenant();
  const { usuario } = useAuth();

  // Sin clínica (cargando o con error) y con la plantilla Consultorio (CLASICA, la del diseño) se muestra la cabecera de la plataforma;
  // las plantillas Cercana y Panel conservan la cabecera con la marca de la clínica.
  if (loading || error || !clinica || normalizarPlantilla(clinica.plantilla) === 'CLASICA') return <CabeceraPlataforma ancho={ANCHO_CLINICA} />;

  return (
    <BrandHeader>
      <nav aria-label="Navegación" className="flex shrink-0 items-center gap-1">
        <BotonFavorito clinica={clinica} sobreMarca />
        {/* En móvil se oculta para que el nombre de la clínica no se trunque. */}
        <Link to="/clinicas" className={`${ENLACE_CABECERA} hidden sm:inline-flex`}>
          Otras clínicas
        </Link>
        {usuario ? (
          <Link to={rutaInicio(usuario)} className={ENLACE_CABECERA}>
            Mi cuenta
          </Link>
        ) : (
          <Link to="/login" className={ENLACE_CABECERA}>
            Iniciar sesión
          </Link>
        )}
      </nav>
    </BrandHeader>
  );
}

/** Pie de la plataforma bajo la plantilla Consultorio (CLASICA); las otras plantillas no llevan pie. */
function Pie() {
  const { clinica } = useTenant();
  if (!clinica || normalizarPlantilla(clinica.plantilla) !== 'CLASICA') return null;
  return <PiePlataforma ancho={ANCHO_CLINICA} />;
}

/** Carrito de la clínica actual: se crea cuando ya se conoce su id y cambia solo al cambiar de clínica. */
function CarritoDeClinica({ children }) {
  const { clinica } = useTenant();
  return <CarritoProvider clinicaId={clinica?.id}>{children}</CarritoProvider>;
}

/**
 * Layout de una clínica (`/c/:slug/*`): resuelve el tenant por el slug de la URL, aplica su marca
 * y pinta la cabecera de marca blanca. Si la clínica no existe o falla la carga, TenantGate lo explica.
 */
export default function ClinicaLayout() {
  const { slug } = useParams();

  return (
    <TenantProvider slug={slug}>
      <SaltarAlContenido />
      <Cabecera />
      <main id="contenido" tabIndex={-1} className={`${ANCHO_CLINICA} py-8 focus:outline-none`}>
        <TenantGate>
          <Suspense
            fallback={
              <div className="flex justify-center py-16">
                <Spinner size="lg" />
              </div>
            }
          >
            <CarritoDeClinica>
              <Outlet />
            </CarritoDeClinica>
          </Suspense>
        </TenantGate>
      </main>
      <Pie />
      <Suspense fallback={null}>
        <ChatWidget clinicaSlug={slug} />
      </Suspense>
    </TenantProvider>
  );
}
