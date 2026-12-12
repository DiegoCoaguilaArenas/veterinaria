import { Pencil, PawPrint, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import ErrorState from '../ui/ErrorState';
import Field from '../ui/Field';
import Select from '../ui/Select';
import Skeleton from '../ui/Skeleton';
import ResumenPanel from '../panel/ResumenPanel';
import AdopcionForm from './AdopcionForm';
import FotoMascota from './FotoMascota';
import { EstadoAdopcionBadge } from './Insignias';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { extraerError } from '../../services/api';
import { actualizarAdopcion, eliminarAdopcion, listarAdopciones } from '../../services/adopcionService';
import { describirErrorAdopcion, edadLegible, ESPECIES, etiquetaSexo, etiquetaTamano, ESTADOS_ADOPCION } from '../../utils/adopcion';

const LIMITE = 10;
const OPCIONES_ESTADO = [{ valor: '', etiqueta: 'Todos' }, ...Object.entries(ESTADOS_ADOPCION).map(([valor, { etiqueta }]) => ({ valor, etiqueta }))];
const OPCIONES_ESPECIE = [{ valor: '', etiqueta: 'Todas' }, ...ESPECIES];

/**
 * Mascotas en adopción de MI clínica (panel; ADMIN_CLINICA y VETERINARIO publican y editan, D4). Lista paginada con portada, estado y
 * solicitudes pendientes; filtros por estado y especie; publicar, editar (con sus fotos), alternar «en proceso» y eliminar con confirmación
 * (una mascota con solicitudes no se elimina: se conserva su historial).
 * Estados: cargando (esqueletos), error (con reintento), vacío (con «Publicar mi primera mascota») y lista.
 */
export default function AdopcionList() {
  const { confirmar, dialogo } = useConfirmacion();
  const [estado, setEstado] = useState('');
  const [especie, setEspecie] = useState('');
  const [pagina, setPagina] = useState(1);
  const [enVuelo, setEnVuelo] = useState(() => new Set());
  const [aviso, setAviso] = useState(null); // { tipo: 'ok' | 'error', texto }
  const [formulario, setFormulario] = useState({ abierto: false, mascota: null });

  const { data, loading, error, refetch } = useFetch(
    (signal) => listarAdopciones({ limite: LIMITE, pagina, ...(estado ? { estado } : {}), ...(especie ? { especie } : {}) }, { signal }),
    [estado, especie, pagina],
  );
  const eliminacion = useMutation(eliminarAdopcion);

  const mascotas = data?.data ?? [];
  const meta = data?.meta;
  const hayFiltros = Boolean(estado || especie);

  async function alternarEstado(m) {
    const nuevo = m.estado === 'EN_PROCESO' ? 'DISPONIBLE' : 'EN_PROCESO';
    setAviso(null);
    setEnVuelo((previo) => new Set(previo).add(m.id));
    try {
      await actualizarAdopcion(m.id, { estado: nuevo });
      setAviso({ tipo: 'ok', texto: `«${m.nombre}» ahora está ${nuevo === 'EN_PROCESO' ? 'en proceso de adopción' : 'disponible'}.` });
      refetch();
    } catch (err) {
      setAviso({ tipo: 'error', texto: describirErrorAdopcion(extraerError(err)) });
      refetch();
    } finally {
      setEnVuelo((previo) => {
        const siguiente = new Set(previo);
        siguiente.delete(m.id);
        return siguiente;
      });
    }
  }

  async function pedirEliminar(m) {
    setAviso(null);
    const ok = await confirmar({
      titulo: 'Eliminar la mascota',
      descripcion: 'Se borrará la ficha y todas sus fotos. Esta acción no se puede deshacer.',
      resumen: [
        { etiqueta: 'Mascota', valor: m.nombre },
        { etiqueta: 'Estado', valor: ESTADOS_ADOPCION[m.estado]?.etiqueta ?? m.estado },
      ],
      textoConfirmar: 'Eliminar mascota',
      variante: 'peligro',
    });
    if (!ok) return;
    const { ok: eliminada, error: fallo } = await eliminacion.ejecutar(m.id);
    if (eliminada) {
      setAviso({ tipo: 'ok', texto: `«${m.nombre}» eliminada.` });
      if (mascotas.length === 1 && pagina > 1) setPagina((p) => p - 1);
      else refetch();
    } else {
      setAviso({ tipo: 'error', texto: describirErrorAdopcion(fallo) });
    }
  }

  const abrirNueva = () => setFormulario({ abierto: true, mascota: null });
  const abrirEdicion = (mascota) => setFormulario({ abierto: true, mascota });
  const cerrarFormulario = () => setFormulario((previo) => ({ ...previo, abierto: false }));
  function alGuardar(guardada, { cerrar }) {
    setAviso(null);
    if (cerrar) cerrarFormulario();
    refetch();
  }

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar las mascotas" error={error} onRetry={refetch} />;
  } else if (loading && !data) {
    contenido = (
      <div className="flex flex-col gap-3" aria-busy="true">
        <p role="status" className="sr-only">
          Cargando mascotas…
        </p>
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  } else if (mascotas.length === 0) {
    contenido = (
      <EmptyState
        icono={PawPrint}
        titulo={hayFiltros ? 'Sin resultados' : 'Aún no publicas mascotas'}
        descripcion={hayFiltros ? 'Ninguna mascota coincide con esos filtros.' : 'Publica a los animales que buscan hogar para que las familias puedan conocerlos y solicitarlos.'}
        accion={
          hayFiltros ? (
            <Button
              variante="secundario"
              onClick={() => {
                setEstado('');
                setEspecie('');
                setPagina(1);
              }}
            >
              Quitar filtros
            </Button>
          ) : (
            <Button icono={Plus} onClick={abrirNueva}>
              Publicar mi primera mascota
            </Button>
          )
        }
      />
    );
  } else {
    contenido = (
      <>
        <ul aria-label="Mascotas en adopción de la clínica" aria-busy={loading} className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {mascotas.map((m) => (
            <li key={m.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:px-5">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <FotoMascota ruta={m.portadaUrl} className="h-20 w-20 shrink-0 rounded-lg" iconoSize={24} />
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium text-gray-900">{m.nombre}</p>
                  <p className="text-sm text-gray-600">
                    {m.especieNombre} · {etiquetaSexo(m.sexo)} · {edadLegible(m.edadMeses)} · {etiquetaTamano(m.tamano)}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-700">
                    <EstadoAdopcionBadge estado={m.estado} />
                    <span className="text-xs text-gray-600">
                      {m.fotos.length} {m.fotos.length === 1 ? 'foto' : 'fotos'}
                    </span>
                    {m.solicitudesPendientes > 0 && (
                      <Link to="/panel/solicitudes-adopcion" className="inline-flex">
                        <Badge tono="aviso">
                          {m.solicitudesPendientes} {m.solicitudesPendientes === 1 ? 'solicitud pendiente' : 'solicitudes pendientes'}
                        </Badge>
                      </Link>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                {m.estado !== 'ADOPTADA' && (
                  <Button variante="secundario" tamano="sm" disabled={enVuelo.has(m.id)} onClick={() => alternarEstado(m)} aria-label={m.estado === 'EN_PROCESO' ? `Marcar a ${m.nombre} como disponible` : `Marcar a ${m.nombre} en proceso`}>
                    {m.estado === 'EN_PROCESO' ? 'Marcar disponible' : 'Marcar en proceso'}
                  </Button>
                )}
                <Button variante="secundario" tamano="sm" icono={Pencil} aria-label={`Editar ${m.nombre}`} onClick={() => abrirEdicion(m)}>
                  Editar
                </Button>
                <Button variante="fantasma" tamano="sm" icono={Trash2} aria-label={`Eliminar ${m.nombre}`} disabled={eliminacion.enviando} onClick={() => pedirEliminar(m)} className="text-red-700 hover:bg-red-50">
                  Eliminar
                </Button>
              </div>
            </li>
          ))}
        </ul>

        {meta && meta.paginas > 1 && (
          <nav aria-label="Páginas de mascotas" className="mt-2 flex items-center justify-between gap-3">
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
    <section aria-label="Mascotas en adopción" className="flex flex-col gap-4">
      {data && (
        <ResumenPanel
          etiqueta="Resumen de adopciones"
          items={[
            { titulo: 'En el listado', valor: meta?.total ?? mascotas.length, nota: 'Mascotas publicadas' },
            { titulo: 'Disponibles', valor: mascotas.filter((m) => m.estado === 'DISPONIBLE').length, nota: 'Buscan un hogar (esta página)' },
            { titulo: 'Con hogar', valor: mascotas.filter((m) => m.estado === 'ADOPTADA').length, nota: 'Ya fueron adoptadas (esta página)' },
          ]}
        />
      )}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="estado-adopcion-panel" etiqueta="Estado">
            <Select
              opciones={OPCIONES_ESTADO}
              value={estado}
              onChange={(e) => {
                setEstado(e.target.value);
                setPagina(1);
              }}
            />
          </Field>
          <Field id="especie-adopcion-panel" etiqueta="Especie">
            <Select
              opciones={OPCIONES_ESPECIE}
              value={especie}
              onChange={(e) => {
                setEspecie(e.target.value);
                setPagina(1);
              }}
            />
          </Field>
        </div>
        <Button icono={Plus} onClick={abrirNueva}>
          Publicar mascota
        </Button>
      </div>

      {/* Región viva: los lectores de pantalla anuncian el resultado de las acciones. */}
      <p role={aviso?.tipo === 'error' ? 'alert' : 'status'} className={`min-h-5 text-sm ${aviso?.tipo === 'error' ? 'text-red-700' : 'text-primary'}`}>
        {aviso?.texto}
      </p>

      {contenido}

      <AdopcionForm abierto={formulario.abierto} mascota={formulario.mascota} onCerrar={cerrarFormulario} onGuardado={alGuardar} />
      {dialogo}
    </section>
  );
}
