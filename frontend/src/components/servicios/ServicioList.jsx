import { useState } from 'react';
import { ClipboardList, Pencil, Plus, Trash2 } from 'lucide-react';
import ServicioIcon from '../ServicioIcon';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import ResumenPanel from '../panel/ResumenPanel';
import EmptyState from '../ui/EmptyState';
import ErrorState from '../ui/ErrorState';
import Field from '../ui/Field';
import Select from '../ui/Select';
import Skeleton from '../ui/Skeleton';
import ServicioForm from './ServicioForm';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { extraerError } from '../../services/api';
import { cambiarEstadoServicio, eliminarServicio, listarServicios } from '../../services/servicioService';
import { duracion, precio } from '../../utils/formato';

const FILTROS = {
  todos: { etiqueta: 'Todos', params: {}, vacio: 'Aún no hay servicios registrados.' },
  activos: { etiqueta: 'Activos', params: { activo: true }, vacio: 'No hay servicios activos.' },
  inactivos: { etiqueta: 'Inactivos', params: { activo: false }, vacio: 'No hay servicios inactivos.' },
};
const OPCIONES_FILTRO = Object.entries(FILTROS).map(([valor, { etiqueta }]) => ({ valor, etiqueta }));

const MENSAJE_CON_CITAS =
  'Este servicio tiene citas registradas y no se puede eliminar. Desactívalo en su lugar.';

/**
 * Catálogo de servicios de la clínica.
 * Estados: loading (esqueletos), error (con reintento), vacío (con «Crear primer servicio» para el admin) y lista.
 * `puedeEditar` (ADMIN_CLINICA) habilita nuevo, editar, eliminar y el switch activo/inactivo;
 * para el veterinario es de solo lectura.
 */
export default function ServicioList({ puedeEditar = false }) {
  const [filtro, setFiltro] = useState('todos');
  const [enVuelo, setEnVuelo] = useState(() => new Set()); // ids con PATCH en curso
  const [aviso, setAviso] = useState(null); // { tipo: 'ok' | 'error', texto }
  const [formulario, setFormulario] = useState({ abierto: false, servicio: null });
  const [porEliminar, setPorEliminar] = useState(null);

  const { data: servicios, loading, error, refetch, setData } = useFetch(
    (signal) => listarServicios(FILTROS[filtro].params, { signal }),
    [filtro],
  );

  const eliminacion = useMutation(eliminarServicio);

  async function alternar(servicio) {
    const activo = !servicio.activo;
    setAviso(null);
    setEnVuelo((previo) => new Set(previo).add(servicio.id));
    try {
      const actualizado = await cambiarEstadoServicio(servicio.id, activo);
      // Se fusiona la respuesta; si el filtro ya no lo incluye, sale de la lista.
      setData((previo) =>
        (previo ?? [])
          .map((s) => (s.id === servicio.id ? { ...s, ...actualizado, activo } : s))
          .filter((s) => filtro === 'todos' || (filtro === 'activos') === s.activo),
      );
      setAviso({ tipo: 'ok', texto: `Servicio «${servicio.nombre}» ${activo ? 'activado' : 'desactivado'}.` });
    } catch (err) {
      setAviso({ tipo: 'error', texto: extraerError(err).mensaje });
    } finally {
      setEnVuelo((previo) => {
        const siguiente = new Set(previo);
        siguiente.delete(servicio.id);
        return siguiente;
      });
    }
  }

  async function confirmarEliminar() {
    const servicio = porEliminar;
    const { ok, error: fallo } = await eliminacion.ejecutar(servicio.id);
    setPorEliminar(null);
    if (ok) {
      setAviso({ tipo: 'ok', texto: `Servicio «${servicio.nombre}» eliminado.` });
      refetch();
    } else {
      setAviso({ tipo: 'error', texto: fallo.codigo === 'SERVICIO_CON_CITAS' ? MENSAJE_CON_CITAS : fallo.mensaje });
    }
  }

  const abrirNuevo = () => setFormulario({ abierto: true, servicio: null });
  const abrirEdicion = (servicio) => setFormulario({ abierto: true, servicio });
  const cerrarFormulario = () => setFormulario((previo) => ({ ...previo, abierto: false }));
  const alGuardar = () => {
    cerrarFormulario();
    setAviso(null);
    refetch();
  };

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar los servicios" error={error} onRetry={refetch} />;
  } else if (loading && !servicios) {
    contenido = (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  } else if (!servicios || servicios.length === 0) {
    contenido = (
      <EmptyState
        icono={ClipboardList}
        titulo="Sin servicios"
        descripcion={FILTROS[filtro].vacio}
        accion={
          puedeEditar && filtro === 'todos' ? (
            <Button icono={Plus} onClick={abrirNuevo}>
              Crear primer servicio
            </Button>
          ) : null
        }
      />
    );
  } else {
    contenido = (
      <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white" aria-busy={loading}>
        {servicios.map((servicio) => (
          <li key={servicio.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:px-5">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${
                  servicio.activo ? 'bg-primary/10 text-primary' : 'bg-gray-100 text-gray-400'
                }`}
              >
                <ServicioIcon nombre={servicio.nombreIcono} size={22} />
              </span>

              <div className="min-w-0 flex-1">
                <p className={`truncate font-medium ${servicio.activo ? 'text-gray-900' : 'text-gray-500'}`}>
                  {servicio.nombre}
                </p>
                <p className="text-sm text-gray-600">
                  {duracion(servicio.duracionMin)}
                  {servicio.precio !== null && servicio.precio !== undefined && ` · ${precio(servicio.precio)}`}
                </p>
                {servicio.descripcion && <p className="truncate text-sm text-gray-500">{servicio.descripcion}</p>}
              </div>
            </div>

            {puedeEditar ? (
              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <button
                  type="button"
                  role="switch"
                  aria-checked={servicio.activo}
                  aria-label={`Servicio ${servicio.nombre} activo`}
                  title={servicio.activo ? 'Desactivar servicio' : 'Activar servicio'}
                  disabled={enVuelo.has(servicio.id)}
                  onClick={() => alternar(servicio)}
                  className="inline-flex h-11 w-14 shrink-0 items-center justify-center rounded-full disabled:cursor-wait disabled:opacity-50"
                >
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      servicio.activo ? 'bg-primary' : 'bg-gray-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        servicio.activo ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>
                <Button
                  variante="secundario"
                  tamano="sm"
                  icono={Pencil}
                  aria-label={`Editar ${servicio.nombre}`}
                  onClick={() => abrirEdicion(servicio)}
                >
                  Editar
                </Button>
                <Button
                  variante="fantasma"
                  tamano="sm"
                  icono={Trash2}
                  aria-label={`Eliminar ${servicio.nombre}`}
                  onClick={() => setPorEliminar(servicio)}
                  className="text-red-700 hover:bg-red-50"
                >
                  Eliminar
                </Button>
              </div>
            ) : (
              <Badge tono={servicio.activo ? 'primario' : 'neutro'} className="self-start sm:self-center">
                {servicio.activo ? 'Activo' : 'Inactivo'}
              </Badge>
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section aria-label="Servicios de la clínica" className="flex flex-col gap-4">
      {Array.isArray(servicios) && (
        <ResumenPanel
          etiqueta="Resumen de servicios"
          items={[
            { titulo: 'En el listado', valor: servicios.length, nota: 'Servicios de la clínica' },
            { titulo: 'Activos', valor: servicios.filter((s) => s.activo !== false).length, nota: 'Los clientes pueden reservarlos' },
            { titulo: 'Ocultos', valor: servicios.filter((s) => s.activo === false).length, nota: 'Fuera del catálogo público' },
          ]}
        />
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:w-48">
          <Field id="filtro-servicios" etiqueta="Mostrar">
            <Select opciones={OPCIONES_FILTRO} value={filtro} onChange={(e) => setFiltro(e.target.value)} />
          </Field>
        </div>
        {puedeEditar && (
          <Button icono={Plus} onClick={abrirNuevo}>
            Nuevo servicio
          </Button>
        )}
      </div>

      {/* Región viva: los lectores de pantalla anuncian el resultado de las acciones. */}
      <p
        role={aviso?.tipo === 'error' ? 'alert' : 'status'}
        className={`min-h-5 text-sm ${aviso?.tipo === 'error' ? 'text-red-700' : 'text-primary'}`}
      >
        {aviso?.texto}
      </p>

      {contenido}

      {puedeEditar && (
        <>
          <ServicioForm
            abierto={formulario.abierto}
            servicio={formulario.servicio}
            onCerrar={cerrarFormulario}
            onGuardado={alGuardar}
          />
          <ConfirmDialog
            abierto={porEliminar !== null}
            titulo="Eliminar servicio"
            mensaje={`¿Eliminar «${porEliminar?.nombre ?? ''}»? Esta acción no se puede deshacer.`}
            textoConfirmar="Eliminar"
            peligro
            cargando={eliminacion.enviando}
            onConfirmar={confirmarEliminar}
            onCancelar={() => setPorEliminar(null)}
          />
        </>
      )}
    </section>
  );
}
