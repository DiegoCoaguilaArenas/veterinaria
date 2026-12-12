import { Lightbulb, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import ErrorState from '../ui/ErrorState';
import Field from '../ui/Field';
import Select from '../ui/Select';
import Skeleton from '../ui/Skeleton';
import RecomendacionForm from './RecomendacionForm';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import ResumenPanel from '../panel/ResumenPanel';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { extraerError } from '../../services/api';
import { actualizarRecomendacion, eliminarRecomendacion, listarRecomendaciones } from '../../services/recomendacionService';
import { CATEGORIAS_RECOMENDACION, ESPECIES, infoCategoria } from '../../utils/recomendaciones';

const LIMITE = 10;

const FILTROS_ESTADO = {
  todas: { etiqueta: 'Todas', params: {} },
  visibles: { etiqueta: 'Visibles en la ficha', params: { activa: true } },
  ocultas: { etiqueta: 'Ocultas', params: { activa: false } },
  mias: { etiqueta: 'Solo las mías', params: { mias: true } },
};
const OPCIONES_ESTADO = Object.entries(FILTROS_ESTADO).map(([valor, { etiqueta }]) => ({ valor, etiqueta }));
const OPCIONES_ESPECIE = [{ valor: '', etiqueta: 'Todas' }, ...ESPECIES.map((e) => ({ valor: e.valor, etiqueta: e.etiqueta }))];
const OPCIONES_CATEGORIA = [{ valor: '', etiqueta: 'Todas' }, ...CATEGORIAS_RECOMENDACION.map((c) => ({ valor: c.valor, etiqueta: c.etiqueta }))];

const MENSAJE_AJENA = 'Solo su autora o autor y el administrador pueden modificar esta recomendación.';

/**
 * Recomendaciones por especie de la clínica (panel del personal). Todo el personal ve las de la clínica; cada una indica su
 * autor y solo se puede editar, ocultar o borrar si `puedeModificar` (su autor o el administrador). Estados: cargando,
 * error (reintento), vacío y lista paginada con filtros por especie, categoría y estado.
 */
export default function RecomendacionList() {
  const { confirmar, dialogo } = useConfirmacion();
  const [especie, setEspecie] = useState('');
  const [categoria, setCategoria] = useState('');
  const [estado, setEstado] = useState('todas');
  const [pagina, setPagina] = useState(1);
  const [enVuelo, setEnVuelo] = useState(() => new Set()); // ids con PATCH en curso
  const [aviso, setAviso] = useState(null); // { tipo: 'ok' | 'error', texto }
  const [formulario, setFormulario] = useState({ abierto: false, recomendacion: null });

  const { data, loading, error, refetch, setData } = useFetch(
    (signal) =>
      listarRecomendaciones(
        {
          limite: LIMITE,
          pagina,
          ...(especie ? { especie } : {}),
          ...(categoria ? { categoria } : {}),
          ...FILTROS_ESTADO[estado].params,
        },
        { signal },
      ),
    [especie, categoria, estado, pagina],
  );
  const eliminacion = useMutation(eliminarRecomendacion);

  const lista = data?.data ?? [];
  const meta = data?.meta;
  const hayFiltros = Boolean(especie || categoria || estado !== 'todas');

  const cambiarFiltro = (poner) => (e) => {
    poner(e.target.value);
    setPagina(1);
  };

  async function alternar(r) {
    const activa = !r.activa;
    setAviso(null);
    setEnVuelo((previo) => new Set(previo).add(r.id));
    try {
      const actualizada = await actualizarRecomendacion(r.id, { activa });
      setData((previo) => (previo ? { ...previo, data: previo.data.map((x) => (x.id === r.id ? { ...x, ...actualizada } : x)) } : previo));
      setAviso({ tipo: 'ok', texto: `«${r.titulo}» ${activa ? 'ahora es visible en la ficha pública' : 'quedó oculta de la ficha pública'}.` });
      // Con un filtro de visibilidad la recomendación ya no pertenece a la lista actual.
      if (estado === 'visibles' || estado === 'ocultas') refetch();
    } catch (err) {
      const e = extraerError(err);
      setAviso({ tipo: 'error', texto: e.codigo === 'RECOMENDACION_AJENA' ? MENSAJE_AJENA : e.mensaje });
    } finally {
      setEnVuelo((previo) => {
        const siguiente = new Set(previo);
        siguiente.delete(r.id);
        return siguiente;
      });
    }
  }

  async function pedirEliminar(r) {
    setAviso(null);
    const ok = await confirmar({
      titulo: 'Eliminar la recomendación',
      descripcion: 'Se borrará la recomendación. Si solo quieres que no se vea en la ficha, ocúltala en su lugar. Esta acción no se puede deshacer.',
      resumen: [
        { etiqueta: 'Título', valor: r.titulo },
        { etiqueta: 'Especie', valor: r.especieNombre },
        { etiqueta: 'Categoría', valor: r.categoriaNombre },
      ],
      textoConfirmar: 'Eliminar recomendación',
      variante: 'peligro',
    });
    if (!ok) return;
    const { ok: eliminada, error: fallo } = await eliminacion.ejecutar(r.id);
    if (eliminada) {
      setAviso({ tipo: 'ok', texto: `Recomendación «${r.titulo}» eliminada.` });
      // Si era la última de la página, se retrocede una para no quedar en una página vacía.
      if (lista.length === 1 && pagina > 1) setPagina((p) => p - 1);
      else refetch();
    } else {
      setAviso({ tipo: 'error', texto: fallo.codigo === 'RECOMENDACION_AJENA' ? MENSAJE_AJENA : fallo.mensaje });
    }
  }

  const abrirNueva = () => setFormulario({ abierto: true, recomendacion: null });
  const abrirEdicion = (recomendacion) => setFormulario({ abierto: true, recomendacion });
  const cerrarFormulario = () => setFormulario((previo) => ({ ...previo, abierto: false }));
  function alGuardar(guardada) {
    const eraNueva = !formulario.recomendacion;
    setAviso({ tipo: 'ok', texto: eraNueva ? `Recomendación «${guardada.titulo}» creada.` : `Recomendación «${guardada.titulo}» actualizada.` });
    cerrarFormulario();
    refetch();
  }

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar las recomendaciones" error={error} onRetry={refetch} />;
  } else if (loading && !data) {
    contenido = (
      <div className="flex flex-col gap-3" aria-busy="true">
        <p role="status" className="sr-only">
          Cargando recomendaciones…
        </p>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  } else if (lista.length === 0) {
    contenido = (
      <EmptyState
        icono={Lightbulb}
        titulo={hayFiltros ? 'Sin resultados' : 'Aún no hay recomendaciones'}
        descripcion={
          hayFiltros
            ? 'Ninguna recomendación coincide con esos filtros.'
            : 'Escribe consejos de limpieza, cuidado, alimentación y comportamiento para cada especie: tus clientes los verán en la ficha de la clínica.'
        }
        accion={
          hayFiltros ? (
            <Button
              variante="secundario"
              onClick={() => {
                setEspecie('');
                setCategoria('');
                setEstado('todas');
                setPagina(1);
              }}
            >
              Quitar filtros
            </Button>
          ) : (
            <Button icono={Plus} onClick={abrirNueva}>
              Escribir la primera
            </Button>
          )
        }
      />
    );
  } else {
    contenido = (
      <>
        <ul aria-label="Recomendaciones de la clínica" aria-busy={loading} className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {lista.map((r) => {
            const { icono: Icono } = infoCategoria(r.categoria);
            return (
              <li key={r.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="mb-1 flex flex-wrap items-center gap-2">
                    <Badge tono="primario">{r.especieNombre}</Badge>
                    <Badge tono="neutro">
                      <Icono size={12} aria-hidden="true" />
                      {r.categoriaNombre}
                    </Badge>
                    {!r.activa && <Badge tono="aviso">Oculta</Badge>}
                    {r.esMia && <Badge tono="info">Tuya</Badge>}
                  </p>
                  <h3 className={`break-words font-semibold ${r.activa ? 'text-gray-900' : 'text-gray-500'}`}>{r.titulo}</h3>
                  <p className="mt-1 whitespace-pre-line break-words text-sm text-gray-700">{r.contenido}</p>
                  <p className="mt-2 text-xs text-gray-600">
                    Escrita por {r.autor?.nombre ?? 'un usuario ya dado de baja'}
                  </p>
                </div>

                {r.puedeModificar ? (
                  <div className="flex items-center justify-between gap-2 sm:justify-end">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={r.activa}
                      aria-label={`Recomendación ${r.titulo} visible en la ficha`}
                      title={r.activa ? 'Ocultar de la ficha pública' : 'Mostrar en la ficha pública'}
                      disabled={enVuelo.has(r.id)}
                      onClick={() => alternar(r)}
                      className="inline-flex h-11 w-14 shrink-0 items-center justify-center rounded-full disabled:cursor-wait disabled:opacity-50"
                    >
                      <span aria-hidden="true" className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${r.activa ? 'bg-primary' : 'bg-gray-300'}`}>
                        <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${r.activa ? 'translate-x-5' : 'translate-x-0.5'}`} />
                      </span>
                    </button>
                    <Button variante="secundario" tamano="sm" icono={Pencil} aria-label={`Editar ${r.titulo}`} onClick={() => abrirEdicion(r)}>
                      Editar
                    </Button>
                    <Button
                      variante="fantasma"
                      tamano="sm"
                      icono={Trash2}
                      aria-label={`Eliminar ${r.titulo}`}
                      disabled={eliminacion.enviando}
                      onClick={() => pedirEliminar(r)}
                      className="text-red-700 hover:bg-red-50"
                    >
                      Eliminar
                    </Button>
                  </div>
                ) : (
                  <Badge tono={r.activa ? 'primario' : 'neutro'} className="self-start" title="Solo su autor y el administrador pueden modificarla">
                    {r.activa ? 'Visible' : 'Oculta'} · solo lectura
                  </Badge>
                )}
              </li>
            );
          })}
        </ul>

        {meta && meta.paginas > 1 && (
          <nav aria-label="Páginas de recomendaciones" className="mt-2 flex items-center justify-between gap-3">
            <Button variante="secundario" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>
              Anterior
            </Button>
            <p className="text-sm text-gray-700">
              Página {meta.pagina} de {meta.paginas}
            </p>
            <Button variante="secundario" disabled={pagina >= meta.paginas} onClick={() => setPagina((p) => p + 1)}>
              Siguiente
            </Button>
          </nav>
        )}
      </>
    );
  }

  return (
    <section aria-label="Recomendaciones por especie" className="flex flex-col gap-4">
      {data && (
        <ResumenPanel
          etiqueta="Resumen de recomendaciones"
          items={[
            { titulo: 'En el listado', valor: meta?.total ?? lista.length, nota: hayFiltros ? 'Con los filtros elegidos' : 'Consejos de la clínica' },
            { titulo: 'Activas', valor: lista.filter((r) => r.activa).length, nota: 'Visibles al público (esta página)' },
            { titulo: 'Mías', valor: lista.filter((r) => r.esMia).length, nota: 'Escritas por ti (esta página)' },
          ]}
        />
      )}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <div role="search" aria-label="Filtrar recomendaciones" className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
          <Field id="filtro-especie" etiqueta="Especie">
            <Select opciones={OPCIONES_ESPECIE} value={especie} onChange={cambiarFiltro(setEspecie)} />
          </Field>
          <Field id="filtro-categoria" etiqueta="Categoría">
            <Select opciones={OPCIONES_CATEGORIA} value={categoria} onChange={cambiarFiltro(setCategoria)} />
          </Field>
          <Field id="filtro-estado" etiqueta="Mostrar">
            <Select opciones={OPCIONES_ESTADO} value={estado} onChange={cambiarFiltro(setEstado)} />
          </Field>
        </div>
        <Button icono={Plus} onClick={abrirNueva}>
          Nueva recomendación
        </Button>
      </div>

      {/* Región viva: los lectores de pantalla anuncian el resultado de las acciones. */}
      <p role={aviso?.tipo === 'error' ? 'alert' : 'status'} className={`min-h-5 text-sm ${aviso?.tipo === 'error' ? 'text-red-700' : 'text-primary'}`}>
        {aviso?.texto}
      </p>

      {contenido}

      <RecomendacionForm abierto={formulario.abierto} recomendacion={formulario.recomendacion} onCerrar={cerrarFormulario} onGuardado={alGuardar} />
      {dialogo}
    </section>
  );
}
