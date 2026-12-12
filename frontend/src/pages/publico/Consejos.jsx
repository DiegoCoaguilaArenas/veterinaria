import { Lightbulb } from 'lucide-react';
import { useState } from 'react';
import PaginacionSimple from '../../components/plataforma/PaginacionSimple';
import { TarjetaConsejo } from '../../components/plataforma/TarjetasGenerales';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import Skeleton from '../../components/ui/Skeleton';
import { useFetch } from '../../hooks/useFetch';
import { useTituloDocumento } from '../../hooks/useTituloDocumento';
import { listarRecomendacionesGenerales } from '../../services/recomendacionService';
import { AVISO_CONSEJOS, CATEGORIAS_RECOMENDACION } from '../../utils/recomendaciones';

const LIMITE = 12;

/**
 * Consejos generales (`/consejos`, diseño «Consejos»): lo último que recomiendan las clínicas activas, con filtro por tema.
 * Cada consejo enlaza a la clínica que lo publicó.
 */
export default function Consejos() {
  const [categoria, setCategoria] = useState('');
  const [pagina, setPagina] = useState(1);
  useTituloDocumento('Consejos');

  const { data, loading, error, refetch } = useFetch(
    (signal) => listarRecomendacionesGenerales({ limite: LIMITE, pagina, ...(categoria ? { categoria } : {}) }, { signal }),
    [categoria, pagina],
  );
  const consejos = data?.data ?? [];

  return (
    <>
      <section className="mb-8 rounded-3xl bg-primary px-6 py-12 text-primary-foreground sm:px-12">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-secondary">El rincón de los curiosos</p>
        <h1 className="max-w-2xl font-marca text-4xl font-semibold leading-tight sm:text-5xl">Consejos para su día a día</h1>
        <p className="mt-4 max-w-xl text-base opacity-90">Tips y curiosidades de las veterinarias para conocer mejor a tu mascota y cuidarla cada día.</p>
      </section>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <p className="font-marca text-lg font-semibold text-primary">¿Qué quieres descubrir?</p>
        <div role="group" aria-label="Tema" className="flex flex-wrap gap-2">
          {[{ valor: '', etiqueta: 'Todos' }, ...CATEGORIAS_RECOMENDACION].map(({ valor, etiqueta }) => (
            <button
              key={valor || 'todos'}
              type="button"
              aria-pressed={categoria === valor}
              onClick={() => {
                setCategoria(valor);
                setPagina(1);
              }}
              className={`inline-flex min-h-[44px] items-center rounded-full px-5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                categoria === valor ? 'bg-primary text-primary-foreground' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {etiqueta}
            </button>
          ))}
        </div>
      </div>

      <p className="mb-4 text-sm text-gray-600">{AVISO_CONSEJOS}</p>

      <section aria-label="Consejos" aria-busy={loading}>
        {error && <ErrorState titulo="No pudimos cargar los consejos" error={error} onRetry={refetch} />}
        {!error && loading && !data && (
          <>
            <p role="status" className="sr-only">
              Cargando consejos…
            </p>
            <div aria-hidden="true" className="grid gap-4 md:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-40 w-full rounded-2xl" />
              ))}
            </div>
          </>
        )}
        {!error && data && consejos.length === 0 && (
          <EmptyState
            icono={Lightbulb}
            titulo="Aún no hay consejos"
            descripcion={categoria ? 'No hay consejos de ese tema por ahora. Prueba con otro.' : 'Las clínicas todavía no publicaron consejos. Vuelve pronto.'}
          />
        )}
        {consejos.length > 0 && (
          <ul className="grid gap-4 md:grid-cols-2">
            {consejos.map((c, i) => (
              <TarjetaConsejo key={c.id} consejo={c} indice={i} completo />
            ))}
          </ul>
        )}
        <PaginacionSimple meta={data?.meta} onCambiar={setPagina} etiqueta="Páginas de consejos" />
      </section>
    </>
  );
}
