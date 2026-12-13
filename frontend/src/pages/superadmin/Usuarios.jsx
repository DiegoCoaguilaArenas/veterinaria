import { useState } from 'react';
import { Copy, UserPlus } from 'lucide-react';
import ResumenPanel from '../../components/panel/ResumenPanel';
import InvitarForm from '../../components/superadmin/InvitarForm';
import PaginaAdministracion from '../../components/superadmin/PaginaAdministracion';
import PermisosPorRol, { ROLES_PLATAFORMA_INFO, nombreRol } from '../../components/superadmin/PermisosPorRol';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import ErrorState from '../../components/ui/ErrorState';
import Modal from '../../components/ui/Modal';
import Skeleton from '../../components/ui/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastProvider';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import {
  cambiarEstadoUsuarioPlataforma,
  enlaceInvitacion,
  listarUsuariosPlataforma,
  revocarInvitacion,
} from '../../services/plataformaService';
import { fechaHora } from '../../utils/formato';

/** El enlace de la invitación recién creada: se muestra UNA sola vez (el servidor no guarda el token). */
function EnlaceCreado({ creada, onCerrar }) {
  const toast = useToast();
  const enlace = enlaceInvitacion(creada.token);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(enlace);
      toast.exito('Enlace copiado');
    } catch {
      toast.error('No se pudo copiar: selecciona el enlace y cópialo a mano');
    }
  }
  return (
    <Modal
      abierto
      titulo="Invitación creada"
      onCerrar={onCerrar}
      cerrarAlClickFuera={false}
      pie={<Button onClick={onCerrar}>Ya la guardé</Button>}
    >
      <p className="mb-3 text-sm text-gray-700">
        Comparte este enlace con <strong>{creada.invitacion.nombre}</strong> ({creada.invitacion.email}). Vale 7 días y{' '}
        <strong>no se volverá a mostrar</strong>.
      </p>
      <label htmlFor="enlace-invitacion" className="text-sm font-medium text-gray-800">
        Enlace de la invitación
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id="enlace-invitacion"
          readOnly
          value={enlace}
          onFocus={(e) => e.target.select()}
          className="min-w-0 flex-1 rounded-xl border border-gray-300 bg-gray-50 px-3 py-2 text-sm"
        />
        <Button variante="secundario" icono={Copy} onClick={copiar}>
          Copiar
        </Button>
      </div>
    </Modal>
  );
}

/**
 * Usuarios y permisos (SUPER_ADMIN): las cuentas de la plataforma (superadministradores y editores de contenido), las
 * invitaciones pendientes y un resumen de lo que puede hacer cada rol. Las cuentas de clínica y los clientes no se gestionan aquí.
 */
export default function Usuarios() {
  const { usuario } = useAuth();
  const { data, error, refetch } = useFetch((signal) => listarUsuariosPlataforma({ signal }), []);
  const { confirmar, dialogo } = useConfirmacion();
  const [invitando, setInvitando] = useState(false);
  const [creada, setCreada] = useState(null);
  const estado = useMutation((id, activo) => cambiarEstadoUsuarioPlataforma(id, activo), { mensajeExito: 'Cuenta actualizada' });
  const revocacion = useMutation(revocarInvitacion, { mensajeExito: 'Invitación revocada' });
  const fallo = estado.error || revocacion.error;

  async function alternar(cuenta) {
    revocacion.limpiar();
    if (cuenta.activo) {
      const seguro = await confirmar({
        titulo: 'Desactivar la cuenta',
        descripcion: 'No podrá iniciar sesión hasta que la actives de nuevo.',
        resumen: [{ etiqueta: 'Persona', valor: cuenta.nombre }],
        textoConfirmar: 'Desactivar',
        variante: 'peligro',
      });
      if (!seguro) return;
    }
    const { ok } = await estado.ejecutar(cuenta.id, !cuenta.activo);
    if (ok) refetch();
  }

  async function revocar(invitacion) {
    estado.limpiar();
    const seguro = await confirmar({
      titulo: 'Revocar la invitación',
      descripcion: 'El enlace dejará de funcionar.',
      resumen: [{ etiqueta: 'Persona', valor: invitacion.nombre }],
      textoConfirmar: 'Revocar',
      variante: 'peligro',
    });
    if (!seguro) return;
    const { ok } = await revocacion.ejecutar(invitacion.id);
    if (ok) refetch();
  }

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar las cuentas" error={error} onRetry={refetch} />;
  } else if (!data) {
    contenido = <Skeleton className="h-64 w-full" />;
  } else {
    contenido = (
      <>
        <ResumenPanel
          etiqueta="Resumen de usuarios"
          items={[
            { titulo: 'Cuentas de la plataforma', valor: data.usuarios.length, nota: 'Superadministradores y editores' },
            { titulo: 'Invitaciones pendientes', valor: data.invitaciones.length, nota: 'Esperando que las acepten' },
            { titulo: 'Roles de acceso', valor: ROLES_PLATAFORMA_INFO.length, nota: 'Con permisos ya definidos' },
          ]}
        />

        <section aria-labelledby="titulo-cuentas" className="mb-6 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <h2 id="titulo-cuentas" className="border-b border-gray-100 px-5 py-4 font-marca text-lg font-semibold text-gray-900">
            Usuarios de la plataforma
          </h2>
          <ul aria-label="Cuentas de la plataforma" className="divide-y divide-gray-100">
            {data.usuarios.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                  <p className="font-semibold text-gray-900">{u.nombre}</p>
                  <p className="truncate text-sm text-gray-600">{u.email}</p>
                </div>
                <span className="text-sm text-gray-700">{nombreRol(u.rol)}</span>
                <Badge tono={u.activo ? 'exito' : 'neutro'}>{u.activo ? 'Activa' : 'Desactivada'}</Badge>
                {u.id === usuario?.id ? (
                  <span className="text-xs text-gray-600">Tu cuenta</span>
                ) : (
                  <Button
                    variante="secundario"
                    tamano="sm"
                    disabled={estado.enviando}
                    aria-label={`${u.activo ? 'Desactivar' : 'Activar'} a ${u.nombre}`}
                    onClick={() => alternar(u)}
                  >
                    {u.activo ? 'Desactivar' : 'Activar'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="titulo-invitaciones" className="mb-6 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <h2 id="titulo-invitaciones" className="border-b border-gray-100 px-5 py-4 font-marca text-lg font-semibold text-gray-900">
            Invitaciones pendientes
          </h2>
          {data.invitaciones.length === 0 ? (
            <p className="px-5 py-4 text-sm text-gray-600">No hay invitaciones pendientes.</p>
          ) : (
            <ul aria-label="Invitaciones pendientes" className="divide-y divide-gray-100">
              {data.invitaciones.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                    <p className="font-semibold text-gray-900">{i.nombre}</p>
                    <p className="truncate text-sm text-gray-600">{i.email}</p>
                  </div>
                  <span className="text-sm text-gray-700">{nombreRol(i.rol)}</span>
                  <span className="text-xs text-gray-600">Vence el {fechaHora(i.expiraEn)}</span>
                  <Button variante="fantasma" tamano="sm" className="text-red-700 hover:bg-red-50" aria-label={`Revocar la invitación de ${i.nombre}`} onClick={() => revocar(i)}>
                    Revocar
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </>
    );
  }

  return (
    <PaginaAdministracion
      titulo="Usuarios y permisos"
      descripcion="Quién administra la plataforma y qué puede hacer cada rol."
      acciones={
        <Button icono={UserPlus} onClick={() => setInvitando(true)}>
          Invitar usuario
        </Button>
      }
    >
      {fallo && (
        <Alert tipo="error" className="mb-4">
          {fallo.mensaje}
        </Alert>
      )}
      {contenido}
      <PermisosPorRol />

      {invitando && (
        <InvitarForm
          onCerrar={() => setInvitando(false)}
          onCreada={(resultado) => {
            setInvitando(false);
            setCreada(resultado);
            refetch();
          }}
        />
      )}
      {creada && <EnlaceCreado creada={creada} onCerrar={() => setCreada(null)} />}
      {dialogo}
    </PaginaAdministracion>
  );
}
