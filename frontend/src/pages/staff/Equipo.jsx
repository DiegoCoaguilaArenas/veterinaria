import { useState } from 'react';
import { Pencil, Plus, Power, PowerOff, Users } from 'lucide-react';
import VeterinarioForm from '../../components/equipo/VeterinarioForm';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import PageHeader from '../../components/ui/PageHeader';
import Skeleton from '../../components/ui/Skeleton';
import { useToast } from '../../context/ToastProvider';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import ResumenPanel from '../../components/panel/ResumenPanel';
import { useFetch } from '../../hooks/useFetch';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useMutation } from '../../hooks/useMutation';
import { cambiarEstadoVeterinario, listarVeterinarios } from '../../services/veterinarioService';

/**
 * Equipo de la clínica (solo ADMIN_CLINICA; el guard de la ruta lo pone el router): lista de veterinarios
 * (activos e inactivos), alta, edición, desactivar y activar. Tabla desde `md`, tarjetas en móvil.
 */

const textoTotal = (n) => `${n} ${n === 1 ? 'veterinario' : 'veterinarios'}`;

function mensajeCitasPendientes(veterinario, error) {
  const n = Number(error.detalles?.citasPendientes);
  if (!Number.isFinite(n) || n <= 0) return error.mensaje;
  const citas = n === 1 ? '1 cita pendiente, confirmada o en curso' : `${n} citas pendientes, confirmadas o en curso`;
  return `No se puede desactivar a «${veterinario.nombre}»: tiene ${citas}. Cancélalas o complétalas y vuelve a intentarlo.`;
}

function EstadoBadge({ activo }) {
  return activo ? <Badge tono="exito">Activo</Badge> : <Badge tono="neutro">Inactivo</Badge>;
}

function Acciones({ veterinario, onEditar, onCambiarEstado, deshabilitado }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variante="secundario"
        tamano="sm"
        icono={Pencil}
        aria-label={`Editar ${veterinario.nombre}`}
        onClick={() => onEditar(veterinario)}
      >
        Editar
      </Button>
      {veterinario.activo ? (
        <Button
          variante="fantasma"
          tamano="sm"
          icono={PowerOff}
          disabled={deshabilitado}
          aria-label={`Desactivar ${veterinario.nombre}`}
          onClick={() => onCambiarEstado(veterinario, false)}
          className="text-red-700 hover:bg-red-50"
        >
          Desactivar
        </Button>
      ) : (
        <Button
          variante="secundario"
          tamano="sm"
          icono={Power}
          disabled={deshabilitado}
          aria-label={`Activar ${veterinario.nombre}`}
          onClick={() => onCambiarEstado(veterinario, true)}
        >
          Activar
        </Button>
      )}
    </div>
  );
}

function TablaVeterinarios({ veterinarios, ...acciones }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Veterinarios de la clínica</caption>
        <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
          <tr>
            <th scope="col" className="px-4 py-3 font-semibold">Nombre</th>
            <th scope="col" className="px-4 py-3 font-semibold">Correo</th>
            <th scope="col" className="px-4 py-3 font-semibold">Teléfono</th>
            <th scope="col" className="px-4 py-3 font-semibold">Estado</th>
            <th scope="col" className="px-4 py-3 font-semibold">Acciones</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {veterinarios.map((v) => (
            <tr key={v.id}>
              <th scope="row" className={`px-4 py-3 font-medium ${v.activo ? 'text-gray-900' : 'text-gray-500'}`}>
                {v.nombre}
              </th>
              <td className="px-4 py-3 text-gray-700">{v.email}</td>
              <td className="px-4 py-3 text-gray-700">{v.telefono || '—'}</td>
              <td className="px-4 py-3"><EstadoBadge activo={v.activo} /></td>
              <td className="px-4 py-3"><Acciones veterinario={v} {...acciones} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TarjetasVeterinarios({ veterinarios, ...acciones }) {
  return (
    <ul className="flex flex-col gap-3">
      {veterinarios.map((v) => (
        <Card as="li" key={v.id} className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className={`truncate text-base font-semibold ${v.activo ? 'text-gray-900' : 'text-gray-500'}`}>{v.nombre}</h2>
              <p className="truncate text-sm text-gray-600">{v.email}</p>
              {v.telefono && <p className="text-sm text-gray-600">{v.telefono}</p>}
            </div>
            <EstadoBadge activo={v.activo} />
          </div>
          <Acciones veterinario={v} {...acciones} />
        </Card>
      ))}
    </ul>
  );
}

function CargandoLista() {
  return (
    <div role="status" aria-label="Cargando veterinarios" className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}

export default function Equipo() {
  const toast = useToast();
  const { confirmar, dialogo } = useConfirmacion();
  const esEscritorio = useMediaQuery('(min-width: 768px)');
  const [formulario, setFormulario] = useState({ abierto: false, veterinario: null });
  const [porDesactivar, setPorDesactivar] = useState(null);
  const [aviso, setAviso] = useState(null); // texto del error de una acción de estado

  const { data, loading, error, refetch } = useFetch((signal) => listarVeterinarios({ signal }), []);
  const veterinarios = data?.data ?? [];
  const total = data?.meta?.total ?? veterinarios.length;

  const cambio = useMutation(({ veterinario, activo }) => cambiarEstadoVeterinario(veterinario.id, activo));

  async function aplicarEstado(veterinario, activo) {
    setAviso(null);
    const { ok, error: fallo } = await cambio.ejecutar({ veterinario, activo });
    if (ok) {
      toast.exito(`Veterinario «${veterinario.nombre}» ${activo ? 'activado' : 'desactivado'}.`);
      refetch();
      return true;
    }
    setAviso(fallo.codigo === 'VETERINARIO_CON_CITAS_PENDIENTES' ? mensajeCitasPendientes(veterinario, fallo) : fallo.mensaje);
    return false;
  }

  async function alCambiarEstado(veterinario, activo) {
    if (!activo) {
      setPorDesactivar(veterinario);
      return;
    }
    if (cambio.enviando) return;
    const acepta = await confirmar({
      titulo: 'Reactivar veterinario',
      descripcion: `Se devolverá el acceso a la plataforma a «${veterinario.nombre}» y volverá a aparecer al reservar citas.`,
      resumen: [
        { etiqueta: 'Veterinario', valor: veterinario.nombre },
        { etiqueta: 'Correo', valor: veterinario.email, sensible: true },
      ],
      aviso: 'Podrá iniciar sesión de nuevo con su correo y su contraseña actual. Puedes desactivarlo otra vez cuando quieras.',
      textoConfirmar: 'Reactivar',
      variante: 'primario',
    });
    if (acepta) await aplicarEstado(veterinario, true);
  }

  async function confirmarDesactivar() {
    const veterinario = porDesactivar;
    await aplicarEstado(veterinario, false);
    setPorDesactivar(null); // éxito o error: el resultado se ve en el toast o en la alerta de la página
  }

  const abrirNuevo = () => setFormulario({ abierto: true, veterinario: null });
  const abrirEdicion = (veterinario) => setFormulario({ abierto: true, veterinario });
  const cerrarFormulario = () => setFormulario((previo) => ({ ...previo, abierto: false }));
  const alGuardar = () => {
    cerrarFormulario();
    setAviso(null);
    refetch();
  };

  const botonNuevo = (
    <Button icono={Plus} onClick={abrirNuevo}>
      Nuevo veterinario
    </Button>
  );

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar el equipo" error={error} onRetry={refetch} />;
  } else if (loading && !data) {
    contenido = <CargandoLista />;
  } else if (veterinarios.length === 0) {
    contenido = (
      <EmptyState
        icono={Users}
        titulo="Registra al primer veterinario"
        descripcion="Aún no hay veterinarios en tu clínica. Crea su cuenta para que pueda atender citas."
        accion={botonNuevo}
      />
    );
  } else {
    const Lista = esEscritorio ? TablaVeterinarios : TarjetasVeterinarios;
    contenido = (
      <Lista
        veterinarios={veterinarios}
        onEditar={abrirEdicion}
        onCambiarEstado={alCambiarEstado}
        deshabilitado={cambio.enviando}
      />
    );
  }

  return (
    <>
      <PageHeader
        titulo="Equipo"
        descripcion="Administra los veterinarios de tu clínica: crea sus cuentas, edítalas y desactiva el acceso cuando haga falta."
        acciones={botonNuevo}
      />

      {aviso && (
        <Alert tipo="error" className="mb-4">
          <p>{aviso}</p>
          <button
            type="button"
            onClick={() => setAviso(null)}
            className="mt-2 inline-flex min-h-[44px] items-center text-sm font-medium underline md:min-h-0"
          >
            Cerrar aviso
          </button>
        </Alert>
      )}

      {data && !error && (
        <ResumenPanel
          etiqueta="Resumen del equipo"
          items={[
            { titulo: 'Veterinarios', valor: total, nota: 'Cuentas de tu clínica' },
            { titulo: 'Activos', valor: veterinarios.filter((v) => v.activo).length, nota: 'Pueden iniciar sesión' },
            { titulo: 'Inactivos', valor: veterinarios.filter((v) => !v.activo).length, nota: 'Sin acceso' },
          ]}
        />
      )}

      {data && !error && veterinarios.length > 0 && (
        <p aria-live="polite" className="mb-3 text-sm text-gray-600">
          {textoTotal(total)}
        </p>
      )}

      {contenido}

      <VeterinarioForm
        abierto={formulario.abierto}
        veterinario={formulario.veterinario}
        onCerrar={cerrarFormulario}
        onGuardado={alGuardar}
      />

      <ConfirmDialog
        abierto={porDesactivar !== null}
        titulo="Desactivar veterinario"
        mensaje={`Al desactivar a «${porDesactivar?.nombre ?? ''}», perderá el acceso a la plataforma y dejará de aparecer al reservar citas. Podrás activarlo de nuevo cuando quieras.`}
        textoConfirmar="Desactivar"
        peligro
        cargando={cambio.enviando}
        onConfirmar={confirmarDesactivar}
        onCancelar={() => setPorDesactivar(null)}
      />

      {dialogo}
    </>
  );
}
