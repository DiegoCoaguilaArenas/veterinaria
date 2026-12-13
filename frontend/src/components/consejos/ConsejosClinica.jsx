import { Lightbulb } from 'lucide-react';
import { useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import ErrorState from '../ui/ErrorState';
import Field from '../ui/Field';
import Select from '../ui/Select';
import Skeleton from '../ui/Skeleton';
import TarjetaConsejo from './TarjetaConsejo';
import { useFetch } from '../../hooks/useFetch';
import { listarRecomendacionesPublicas } from '../../services/recomendacionService';
import { AVISO_CONSEJOS, CATEGORIAS_RECOMENDACION, ESPECIES } from '../../utils/recomendaciones';

const LIMITE = 12;

const REJILLAS = {
  CLASICA: 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3',
  EDITORIAL: 'grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3',
  MOSAICO: 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
};

const OPCIONES_ESPECIE = [{ valor: '', etiqueta: 'Todas' }, ...ESPECIES.map((e) => ({ valor: e.valor, etiqueta: e.etiqueta }))];
const OPCIONES_CATEGORIA = [{ valor: '', etiqueta: 'Todos' }, ...CATEGORIAS_RECOMENDACION.map((c) => ({ valor: c.valor, etiqueta: c.etiqueta }))];

function Esqueleto({ variante }) {
  return (
    <div aria-hidden="true" className={REJILLAS[variante] ?? REJILLAS.CLASICA}>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-4">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-5/6" />
        </div>
      ))}
    </div>
  );
}

/**
 * Consejos de una clínica por especie (solo recomendaciones activas de una clínica activa): filtros por especie y categoría,
 * paginación y los estados cargando, error (con reintento) y vacío. Siempre muestra el aviso «no reemplaza una consulta
 * veterinaria». Props: `clinicaId` y `variante` (plantilla de la clínica, solo cambia el aspecto de las tarjetas).
 */
export default function ConsejosClinica({ clinicaId, variante = 'CLASICA' }) {
  const [especie, setEspecie] = useState('');
  const [categoria, setCategoria] = useState('');
  const [pagina, setPagina] = useState(1);

  const { data, loading, error, refetch } = useFetch(
    (signal) =>
      listarRecomendacionesPublicas(
        clinicaId,
        { limite: LIMITE, pagina, ...(especie ? { especie } : {}), ...(categoria ? { categoria } : {}) },
        { signal },
      ),
    [clinicaId, especie, categoria, pagina],
    { enabled: Boolean(clinicaId) },
  );

  const consejos = data?.data ?? [];
  const meta = data?.meta;
  const filtrando = Boolean(especie || categoria);

  const cambiar = (poner) => (e) => {
    poner(e.target.value);
    setPagina(1);
  };

  function quitarFiltros() {
    setEspecie('');
    setCategoria('');
    setPagina(1);
  }

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar los consejos" error={error} onRetry={refetch} />;
  } else if (loading && !data) {
    contenido = (
      <>
        <p role="status" className="sr-only">
          Cargando consejos…
        </p>
        <Esqueleto variante={variante} />
      </>
    );
  } else if (consejos.length === 0) {
    contenido = (
      <EmptyState
        icono={Lightbulb}
        titulo={filtrando ? 'No encontramos consejos con esos filtros' : 'Aún no hay consejos publicados'}
        descripcion={
          filtrando
            ? 'Prueba con otra especie o categoría.'
            : 'Esta clínica todavía no publicó recomendaciones. Vuelve a consultarla pronto o reserva una cita para resolver tus dudas.'
        }
        accion={
          filtrando ? (
            <Button variante="secundario" onClick={quitarFiltros}>
              Quitar filtros
            </Button>
          ) : null
        }
      />
    );
  } else {
    contenido = (
      <>
        <ul aria-label="Consejos de la clínica" aria-busy={loading} className={REJILLAS[variante] ?? REJILLAS.CLASICA}>
          {consejos.map((c) => (
            <TarjetaConsejo key={c.id} consejo={c} variante={variante} />
          ))}
        </ul>
        {meta && meta.paginas > 1 && (
          <nav aria-label="Páginas de consejos" className="mt-6 flex items-center justify-between gap-3">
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
    <div className="flex flex-col gap-4">
      <Alert tipo="info">{AVISO_CONSEJOS}</Alert>

      <div role="search" aria-label="Filtrar consejos" className="grid max-w-3xl grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="consejos-especie" etiqueta="Tipo de animal">
          <Select opciones={OPCIONES_ESPECIE} value={especie} onChange={cambiar(setEspecie)} />
        </Field>
        <Field id="consejos-categoria" etiqueta="Tema">
          <Select opciones={OPCIONES_CATEGORIA} value={categoria} onChange={cambiar(setCategoria)} />
        </Field>
      </div>

      {contenido}
    </div>
  );
}
