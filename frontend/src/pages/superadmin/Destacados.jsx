import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Save, Star, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import ResumenPanel from '../../components/panel/ResumenPanel';
import PaginaAdministracion from '../../components/superadmin/PaginaAdministracion';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import ErrorState from '../../components/ui/ErrorState';
import Field from '../../components/ui/Field';
import Select from '../../components/ui/Select';
import Skeleton from '../../components/ui/Skeleton';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { guardarDestacadas, listarDestacadasAdmin } from '../../services/bannerService';
import { listarClinicasPopulares, listarClinicasPublicas } from '../../services/clinicaService';

export const MAX_DESTACADAS = 8;

const posicion = (i) => `#${String(i + 1).padStart(2, '0')}`;

/** Editor de la lista manual: añadir, subir, bajar y quitar; «Guardar» reemplaza la lista completa. */
function EditorDestacadas({ guardadas, activas, onGuardadas }) {
  const [lista, setLista] = useState(guardadas);
  const [nueva, setNueva] = useState('');
  useEffect(() => setLista(guardadas), [guardadas]);
  const guardar = useMutation((ids) => guardarDestacadas(ids), {
    mensajeExito: 'Destacadas guardadas',
    onExito: onGuardadas,
  });

  const ids = lista.map((d) => d.clinica.id);
  const hayCambios = JSON.stringify(ids) !== JSON.stringify(guardadas.map((d) => d.clinica.id));
  const disponibles = activas.filter((c) => !ids.includes(c.id));
  const llena = lista.length >= MAX_DESTACADAS;

  const mover = (i, paso) =>
    setLista((previa) => {
      const copia = [...previa];
      [copia[i], copia[i + paso]] = [copia[i + paso], copia[i]];
      return copia;
    });
  const quitar = (i) => setLista((previa) => previa.filter((_, n) => n !== i));
  function añadir() {
    const clinica = disponibles.find((c) => c.id === nueva);
    if (!clinica) return;
    setLista((previa) => [...previa, { clinica: { id: clinica.id, nombre: clinica.nombre, slug: clinica.slug }, estado: 'ACTIVA' }]);
    setNueva('');
  }

  return (
    <Card as="section" aria-labelledby="titulo-destacadas">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h2 id="titulo-destacadas" className="font-marca text-lg font-semibold text-gray-900">
          Destacadas en la página principal
        </h2>
        <Badge tono="neutro">
          {lista.length} / {MAX_DESTACADAS}
        </Badge>
      </div>
      <p className="mb-3 text-sm text-gray-600">Orden de aparición en el inicio. Sin ninguna, se muestran las primeras clínicas activas por nombre.</p>

      {lista.length === 0 ? (
        <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-700">El inicio usa la selección automática.</p>
      ) : (
        <ol aria-label="Clínicas destacadas en orden" className="divide-y divide-gray-100">
          {lista.map((d, i) => (
            <li key={d.clinica.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="w-9 shrink-0 text-xs font-bold text-primary">{posicion(i)}</span>
              <span className="min-w-0 flex-1 text-sm font-semibold text-gray-900">
                {d.clinica.nombre}
                {d.estado === 'SUSPENDIDA' && <span className="ml-2 text-xs font-normal text-amber-700">Suspendida: no aparece</span>}
              </span>
              <Button variante="fantasma" tamano="sm" icono={ArrowUp} aria-label={`Subir ${d.clinica.nombre}`} disabled={i === 0} onClick={() => mover(i, -1)} />
              <Button
                variante="fantasma"
                tamano="sm"
                icono={ArrowDown}
                aria-label={`Bajar ${d.clinica.nombre}`}
                disabled={i === lista.length - 1}
                onClick={() => mover(i, 1)}
              />
              <Button variante="fantasma" tamano="sm" icono={Trash2} aria-label={`Quitar ${d.clinica.nombre}`} onClick={() => quitar(i)} />
            </li>
          ))}
        </ol>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field id="destacada-nueva" etiqueta="Añadir una clínica" className="min-w-0 flex-1">
          <Select
            value={nueva}
            disabled={llena || disponibles.length === 0}
            onChange={(e) => setNueva(e.target.value)}
            opciones={[{ valor: '', etiqueta: 'Elige una clínica' }, ...disponibles.map((c) => ({ valor: c.id, etiqueta: c.nombre }))]}
          />
        </Field>
        <Button variante="secundario" icono={Plus} disabled={!nueva || llena} onClick={añadir}>
          Añadir
        </Button>
      </div>

      {guardar.error && (
        <Alert tipo="error" className="mt-3">
          {guardar.error.mensaje}
        </Alert>
      )}

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variante="secundario" disabled={!hayCambios || guardar.enviando} onClick={() => setLista(guardadas)}>
          Descartar cambios
        </Button>
        <Button icono={Save} disabled={!hayCambios} cargando={guardar.enviando} onClick={() => guardar.ejecutar(ids)}>
          Guardar orden
        </Button>
      </div>
    </Card>
  );
}

function Ranking({ populares }) {
  return (
    <Card as="section" aria-labelledby="titulo-populares">
      <h2 id="titulo-populares" className="mb-1 font-marca text-lg font-semibold text-gray-900">
        Más populares
      </h2>
      <p className="mb-3 text-sm text-gray-600">Ordenado por la calificación de las reseñas de los clientes y, a igual promedio, por cuántas tienen.</p>
      {populares.error ? (
        <ErrorState titulo="No pudimos cargar el ranking" error={populares.error} onRetry={populares.refetch} />
      ) : !populares.data ? (
        <Skeleton className="h-24 w-full" />
      ) : populares.data.length === 0 ? (
        <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-700">Todavía no hay reseñas.</p>
      ) : (
        <ol aria-label="Clínicas más populares" className="divide-y divide-gray-100">
          {populares.data.map((p, i) => (
            <li key={p.clinica.id} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="w-9 shrink-0 text-xs font-bold text-primary">{posicion(i)}</span>
              <Link to={`/c/${p.clinica.slug}`} className="min-w-0 flex-1 truncate font-semibold text-gray-900 hover:underline">
                {p.clinica.nombre}
              </Link>
              <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-amber-700">
                <Star size={14} aria-hidden="true" className="fill-current" />
                {p.promedio.toFixed(1)}
              </span>
              <span className="shrink-0 text-xs text-gray-600">
                {p.total} {p.total === 1 ? 'reseña' : 'reseñas'}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/**
 * Destacados y popularidad (SUPER_ADMIN y EDITOR_CONTENIDO): las clínicas que se fijan a mano en el inicio, con su orden, y
 * el ranking de popularidad (de solo lectura, sale de las reseñas).
 */
export default function Destacados() {
  const guardadas = useFetch((signal) => listarDestacadasAdmin({ signal }), []);
  const activas = useFetch((signal) => listarClinicasPublicas({ limite: 50 }, { signal }), []);
  const populares = useFetch((signal) => listarClinicasPopulares({ limite: 6 }, { signal }), []);

  const error = guardadas.error || activas.error;
  let editor;
  if (error) {
    editor = (
      <ErrorState
        titulo="No pudimos cargar las destacadas"
        error={error}
        onRetry={() => {
          guardadas.refetch();
          activas.refetch();
        }}
      />
    );
  } else if (!guardadas.data || !activas.data) {
    editor = <Skeleton className="h-64 w-full" />;
  } else {
    editor = <EditorDestacadas guardadas={guardadas.data} activas={activas.data.data} onGuardadas={guardadas.setData} />;
  }

  return (
    <PaginaAdministracion titulo="Destacados y popularidad" descripcion="Elige qué veterinarias aparecen primero en el inicio de la plataforma.">
      <ResumenPanel
        etiqueta="Resumen de destacados"
        items={[
          { titulo: 'Destacadas a mano', valor: guardadas.data ? guardadas.data.length : '—', nota: `De ${MAX_DESTACADAS} espacios` },
          { titulo: 'Veterinarias activas', valor: activas.data?.meta?.total ?? '—', nota: 'Pueden destacarse' },
          { titulo: 'Con reseñas', valor: populares.data ? populares.data.length : '—', nota: 'En el ranking de popularidad' },
        ]}
      />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        {editor}
        <Ranking populares={populares} />
      </div>
    </PaginaAdministracion>
  );
}
