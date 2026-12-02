import { ArrowLeft, MapPin, Phone } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import GaleriaAdopcion from '../../components/adopcion/GaleriaAdopcion';
import { EstadoAdopcionBadge } from '../../components/adopcion/Insignias';
import SolicitudAdopcionForm from '../../components/adopcion/SolicitudAdopcionForm';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button, { claseBoton } from '../../components/ui/Button';
import ErrorState from '../../components/ui/ErrorState';
import Skeleton from '../../components/ui/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { obtenerAdopcionPublica } from '../../services/adopcionService';
import { edadLegible, etiquetaSexo, etiquetaTamano } from '../../utils/adopcion';
import { ROLES } from '../../utils/roles';

function Dato({ etiqueta, children }) {
  return (
    <div>
      <dt className="text-xs font-medium text-gray-600">{etiqueta}</dt>
      <dd className="mt-0.5 text-sm text-gray-900">{children}</dd>
    </div>
  );
}

function Seccion({ titulo, children }) {
  if (!children) return null;
  return (
    <section>
      <h2 className="mb-1 text-base font-semibold text-gray-900">{titulo}</h2>
      <p className="whitespace-pre-line break-words text-sm text-gray-700">{children}</p>
    </section>
  );
}

function Cargando() {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Cargando la mascota…</span>
      <div aria-hidden="true" className="grid gap-6 md:grid-cols-2">
        <Skeleton className="aspect-[4/3] w-full rounded-2xl" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-11 w-48" />
        </div>
      </div>
    </div>
  );
}

/**
 * Detalle público de una mascota en adopción (`/adopcion/:id`): galería, ficha de datos, salud y carácter, datos de la clínica
 * (con enlace a su ficha) y el botón «Quiero adoptar». Pedir adopción exige sesión de CLIENTE: sin sesión el botón lleva a
 * iniciar sesión y vuelve aquí. Una mascota ya adoptada (o de una clínica suspendida) responde 404 y se explica.
 */
export default function DetalleAdopcion() {
  const { id } = useParams();
  const { usuario } = useAuth();
  const { pathname } = useLocation();
  const [formulario, setFormulario] = useState(false);
  const [enviada, setEnviada] = useState(false);

  const { data: m, loading, error, refetch } = useFetch((signal) => obtenerAdopcionPublica(id, { signal }), [id]);

  const volver = (
    <Link to="/adopcion" className="mb-4 inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-primary hover:underline">
      <ArrowLeft size={16} aria-hidden="true" />
      Ver más mascotas
    </Link>
  );

  if (loading && !m) return <Cargando />;
  if (error) {
    const noExiste = error.status === 404;
    return (
      <>
        {volver}
        <ErrorState
          titulo={noExiste ? 'Esta mascota ya no está en adopción' : 'No pudimos cargar la mascota'}
          mensaje={noExiste ? 'Puede que ya haya encontrado familia. Mira las demás mascotas disponibles.' : undefined}
          error={error}
          onRetry={noExiste ? undefined : refetch}
        />
      </>
    );
  }
  if (!m) return null;

  const esCliente = usuario?.rol === ROLES.CLIENTE;
  const datos = [m.especieNombre, m.raza].filter(Boolean).join(' · ');
  const telefono = m.clinica?.telefono;

  return (
    <article>
      {volver}
      <div className="grid gap-6 md:grid-cols-2 md:items-start">
        <GaleriaAdopcion fotos={m.fotos} nombre={m.nombre} />

        <div className="flex flex-col gap-5">
          <header>
            <h1 className="text-balance text-3xl font-bold leading-tight text-gray-900">{m.nombre}</h1>
            <p className="mt-1 text-base text-gray-700">{datos}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <EstadoAdopcionBadge estado={m.estado} />
              {m.vacunado && <Badge tono="primario">Vacunado</Badge>}
              {m.esterilizado && <Badge tono="primario">Esterilizado</Badge>}
            </div>
          </header>

          <dl className="grid grid-cols-2 gap-3 rounded-xl border border-gray-200 bg-white p-4">
            <Dato etiqueta="Sexo">{etiquetaSexo(m.sexo)}</Dato>
            <Dato etiqueta="Edad aproximada">{edadLegible(m.edadMeses)}</Dato>
            <Dato etiqueta="Tamaño">{etiquetaTamano(m.tamano)}</Dato>
            <Dato etiqueta="Vacunas">{m.vacunado ? 'Al día' : 'Sin registro'}</Dato>
            <Dato etiqueta="Esterilización">{m.esterilizado ? 'Esterilizado' : 'Sin esterilizar'}</Dato>
          </dl>

          <Seccion titulo="Su historia">{m.descripcion}</Seccion>
          <Seccion titulo="Estado de salud">{m.estadoSalud}</Seccion>
          <Seccion titulo="Carácter">{m.caracter}</Seccion>

          {m.estado === 'EN_PROCESO' && (
            <Alert tipo="info">Esta mascota está en proceso de adopción, pero la clínica aún acepta solicitudes: decide la clínica.</Alert>
          )}

          <section aria-label="Clínica" className="rounded-xl border border-gray-200 bg-white p-4">
            <p className="text-xs font-medium text-gray-600">La cuida</p>
            <p className="mt-0.5 text-base font-semibold text-gray-900">
              <Link to={`/c/${m.clinica.slug}`} className="hover:underline">
                {m.clinica.nombre}
              </Link>
            </p>
            <p className="mt-1 flex items-start gap-2 text-sm text-gray-700">
              <MapPin size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
              {m.clinica.direccion}
            </p>
            {telefono && (
              <p className="mt-1 flex items-center gap-2 text-sm text-gray-700">
                <Phone size={16} aria-hidden="true" className="shrink-0" />
                <a href={`tel:${telefono.replace(/[^\d+]/g, '')}`} className="underline">
                  {telefono}
                </a>
              </p>
            )}
          </section>

          <div className="flex flex-col gap-2">
            {enviada ? (
              <Alert tipo="exito">
                Ya enviaste tu solicitud por {m.nombre}.{' '}
                <Link to="/cuenta/adopciones" className="font-medium underline">
                  Ver mis solicitudes
                </Link>
              </Alert>
            ) : !usuario ? (
              <>
                <Link to={`/login?volver=${encodeURIComponent(pathname)}`} className={claseBoton({ className: 'w-full sm:w-auto' })}>
                  Inicia sesión para adoptar
                </Link>
                <p className="text-xs text-gray-600">Necesitas una cuenta de cliente para enviar tu solicitud. Ver las mascotas es libre.</p>
              </>
            ) : esCliente ? (
              <Button onClick={() => setFormulario(true)} className="w-full sm:w-auto">
                Quiero adoptar
              </Button>
            ) : (
              <Alert tipo="aviso">Solo las cuentas de cliente pueden solicitar una adopción.</Alert>
            )}
          </div>
        </div>
      </div>

      <SolicitudAdopcionForm
        abierto={formulario}
        mascota={{ id: m.id, nombre: m.nombre }}
        onCerrar={() => setFormulario(false)}
        onEnviada={() => setEnviada(true)}
      />
    </article>
  );
}
