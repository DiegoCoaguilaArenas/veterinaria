import { ChevronDown, Mail, Phone, User } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import FotoMascota from './FotoMascota';
import { EstadoSolicitudBadge } from './Insignias';
import { fechaHora } from '../../utils/formato';
import { accionesDeSolicitud, DIAS_SOLICITUD_VENCIDA, infoEstadoSolicitud, MOTIVO_CIERRE_SOLICITUD } from '../../utils/adopcion';

function Dato({ etiqueta, children }) {
  return (
    <div>
      <dt className="text-xs font-medium text-gray-600">{etiqueta}</dt>
      <dd className="mt-0.5 break-words text-sm text-gray-900">{children}</dd>
    </div>
  );
}

/**
 * Una solicitud de adopción. La cabecera es un botón que despliega el detalle (`aria-expanded`); al abrirla por primera vez llama
 * a `onAbrir(solicitud)` (el personal la marca como leída).
 *
 * Props:
 *  - `solicitud`: SolicitudAdopcion del backend. El PERSONAL trae además `leida`, `enConflicto` y `cliente`; el CLIENTE nunca.
 *  - `rol`: decide las acciones (`accionesDeSolicitud`): el personal aprueba/rechaza (solo rechaza si está «en conflicto») y el
 *     cliente solo cancela la suya pendiente.
 *  - `modo`: 'personal' (muestra al adoptante, «Nueva» y «En conflicto») o 'cliente' (muestra la clínica y el motivo del rechazo).
 *  - `onAccion(accion, solicitud)`, `ocupado` (hay una acción en curso: deshabilita los botones).
 */
export default function SolicitudAdopcionTarjeta({ solicitud, rol, modo = 'cliente', onAbrir, onAccion, ocupado = false }) {
  const idDetalle = useId();
  const [abierto, setAbierto] = useState(false);
  const { mascota } = solicitud;
  const enConflicto = modo === 'personal' && solicitud.enConflicto === true;
  const esNueva = modo === 'personal' && solicitud.estado === 'PENDIENTE' && solicitud.leida === false;
  const vencida = modo === 'personal' && solicitud.estado === 'PENDIENTE' && solicitud.vencida === true;
  const acciones = accionesDeSolicitud(solicitud.estado, rol, { enConflicto, vencida });
  const info = infoEstadoSolicitud(solicitud.estado);
  const mascotaAbierta = mascota.estado !== 'ADOPTADA';

  function alternar() {
    const siguiente = !abierto;
    setAbierto(siguiente);
    if (siguiente) onAbrir?.(solicitud);
  }

  return (
    <li
      className={`border-l-4 ${modo === 'personal' ? '' : 'overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm'} ${
        esNueva ? 'border-l-primary' : enConflicto ? 'border-l-amber-500' : 'border-l-transparent'
      }`}
    >
      <button
        type="button"
        onClick={alternar}
        aria-expanded={abierto}
        aria-controls={idDetalle}
        className="flex w-full items-start gap-3 p-4 text-left hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
      >
        <FotoMascota ruta={mascota.portadaUrl} className="h-14 w-14 shrink-0 rounded-lg" iconoSize={22} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-base font-semibold text-gray-900">{mascota.nombre}</p>
            <EstadoSolicitudBadge estado={solicitud.estado} />
            {esNueva && <Badge tono="primario">Nueva</Badge>}
            {enConflicto && <Badge tono="aviso">En conflicto</Badge>}
            {vencida && <Badge tono="peligro">Vencida</Badge>}
          </div>
          <p className="mt-1 text-sm text-gray-700">
            {modo === 'personal' ? (solicitud.cliente?.nombre ?? 'Adoptante') : (mascota.clinica?.nombre ?? 'Clínica')}
            {' · '}
            {fechaHora(solicitud.createdAt)}
          </p>
        </div>
        <ChevronDown size={20} aria-hidden="true" className={`mt-1 shrink-0 text-gray-500 transition-transform ${abierto ? 'rotate-180' : ''}`} />
      </button>

      {abierto && (
        <div id={idDetalle} className="flex flex-col gap-4 border-t border-gray-200 p-4">
          <p className="text-sm text-gray-700">{modo === 'cliente' ? info.descripcion : mascotaAbierta ? info.descripcion : 'La mascota ya fue adoptada.'}</p>

          <div>
            <p className="mb-1 text-xs font-medium text-gray-600">{modo === 'personal' ? 'Mensaje del adoptante' : 'Tu mensaje'}</p>
            <p className="whitespace-pre-line break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-900">{solicitud.mensaje}</p>
          </div>

          <dl className="grid gap-3 sm:grid-cols-2">
            <Dato etiqueta="Mascota">
              {mascota.especieNombre}
              {mascotaAbierta ? (
                <>
                  {' · '}
                  <Link to={`/adopcion/${mascota.id}`} className="underline">
                    Ver ficha
                  </Link>
                </>
              ) : (
                ' · Adoptada'
              )}
            </Dato>
            {solicitud.telefonoContacto && <Dato etiqueta="Teléfono de contacto">{solicitud.telefonoContacto}</Dato>}
            {modo === 'cliente' && mascota.clinica && <Dato etiqueta="Clínica">{mascota.clinica.nombre}</Dato>}
          </dl>

          {modo === 'personal' && solicitud.cliente && (
            <div className="rounded-lg bg-gray-50 p-3 text-sm text-gray-800">
              <p className="mb-1 text-xs font-medium text-gray-600">Contacto del adoptante (solo lo ve el personal de tu clínica)</p>
              <p className="flex items-center gap-2">
                <User size={15} aria-hidden="true" />
                {solicitud.cliente.nombre}
              </p>
              <p className="flex items-center gap-2">
                <Mail size={15} aria-hidden="true" />
                <a href={`mailto:${solicitud.cliente.email}`} className="underline">
                  {solicitud.cliente.email}
                </a>
              </p>
              {solicitud.cliente.telefono && (
                <p className="flex items-center gap-2">
                  <Phone size={15} aria-hidden="true" />
                  <a href={`tel:${solicitud.cliente.telefono.replace(/[^\d+]/g, '')}`} className="underline">
                    {solicitud.cliente.telefono}
                  </a>
                </p>
              )}
            </div>
          )}

          {enConflicto && (
            <Alert tipo="aviso" titulo="Esta mascota ya fue adoptada">
              Aprobaste otra solicitud para esta mascota. Esta no se rechazó sola: puedes rechazarla con un motivo para avisar al adoptante.
            </Alert>
          )}
          {vencida && (
            <Alert tipo="aviso" titulo={`Sin respuesta hace más de ${DIAS_SOLICITUD_VENCIDA} días`}>
              {`Respóndela o ciérrala: «Cerrar sin respuesta» la rechaza con el motivo «${MOTIVO_CIERRE_SOLICITUD}», que verá el adoptante.`}
            </Alert>
          )}
          {solicitud.estado === 'RECHAZADA' && solicitud.motivoRechazo && (
            <Alert tipo="error" titulo="Motivo del rechazo">
              {solicitud.motivoRechazo}
            </Alert>
          )}

          {acciones.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {acciones.map((accion) => (
                <Button
                  key={accion.clave}
                  tamano="sm"
                  variante={accion.peligro ? 'peligro' : 'primario'}
                  disabled={ocupado}
                  onClick={() => onAccion?.(accion, solicitud)}
                  aria-label={`${accion.etiqueta} (${mascota.nombre}${modo === 'personal' && solicitud.cliente ? `, ${solicitud.cliente.nombre}` : ''})`}
                >
                  {accion.etiqueta}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
