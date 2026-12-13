import { LocateFixed, PawPrint } from 'lucide-react';
import { useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import ErrorState from '../ui/ErrorState';
import Field from '../ui/Field';
import Select from '../ui/Select';
import Skeleton from '../ui/Skeleton';
import TarjetaAdopcion from './TarjetaAdopcion';
import { useFetch } from '../../hooks/useFetch';
import { useGeolocalizacion } from '../../hooks/useGeolocalizacion';
import { listarAdopcionesPublicas } from '../../services/adopcionService';
import { ESPECIES, SEXOS, TAMANOS } from '../../utils/adopcion';

const LIMITE = 12;

const REJILLAS = {
  CLASICA: 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3',
  EDITORIAL: 'grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3',
  MOSAICO: 'grid gap-3 sm:grid-cols-2 lg:grid-cols-4',
};

const opciones = (lista, todos) => [{ valor: '', etiqueta: todos }, ...lista];

function Esqueleto({ rejilla }) {
  return (
    <div aria-hidden="true" className={rejilla}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="flex gap-3 rounded-xl border border-gray-200 bg-white p-3 sm:flex-col">
          <Skeleton className="h-28 w-28 shrink-0 rounded-lg sm:h-48 sm:w-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Catálogo público de mascotas en adopción (solo DISPONIBLES y EN PROCESO de clínicas activas): filtros por especie, tamaño y
 * sexo, «Cerca de mí» (ordena por distancia con la ubicación del navegador, que solo se pide al pulsar el botón), paginación y
 * los estados cargando, error (con reintento) y vacío.
 * Props: `clinicaId` (limita a una clínica: la pestaña «Adopción» de su ficha; oculta «Cerca de mí» y el nombre de la clínica) y
 * `variante` (plantilla de la clínica, solo cambia el aspecto de las tarjetas). `amplio`: dentro de la página de una clínica,
 * que es más ancha que la general, admite una columna más en escritorio.
 */
export default function CatalogoAdopcion({ clinicaId = null, variante = 'CLASICA', amplio = false }) {
  const rejilla = `${REJILLAS[variante] ?? REJILLAS.CLASICA}${amplio && variante !== 'MOSAICO' ? ' xl:grid-cols-4' : ''}`;
  const geo = useGeolocalizacion();
  const [especie, setEspecie] = useState('');
  const [tamano, setTamano] = useState('');
  const [sexo, setSexo] = useState('');
  const [cerca, setCerca] = useState(false);
  const [pagina, setPagina] = useState(1);

  const coords = cerca && geo.estado === 'ok' ? geo.coords : null;
  const fallaGeo = cerca && ['denegado', 'no_disponible', 'error'].includes(geo.estado);

  const { data, loading, error, refetch } = useFetch(
    (signal) =>
      listarAdopcionesPublicas(
        {
          limite: LIMITE,
          pagina,
          ...(especie ? { especie } : {}),
          ...(tamano ? { tamano } : {}),
          ...(sexo ? { sexo } : {}),
          ...(clinicaId ? { clinicaId } : {}),
          ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
        },
        { signal },
      ),
    [especie, tamano, sexo, clinicaId, coords?.lat, coords?.lng, pagina],
  );

  const mascotas = data?.data ?? [];
  const meta = data?.meta;
  const filtrando = Boolean(especie || tamano || sexo);

  const cambiar = (poner) => (e) => {
    poner(e.target.value);
    setPagina(1);
  };

  function quitarFiltros() {
    setEspecie('');
    setTamano('');
    setSexo('');
    setPagina(1);
  }

  function alternarCerca() {
    if (cerca) {
      setCerca(false);
    } else {
      setCerca(true);
      geo.solicitar();
    }
    setPagina(1);
  }

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar las mascotas" error={error} onRetry={refetch} />;
  } else if (loading && !data) {
    contenido = (
      <>
        <p role="status" className="sr-only">
          Cargando mascotas…
        </p>
        <Esqueleto rejilla={rejilla} />
      </>
    );
  } else if (mascotas.length === 0) {
    contenido = (
      <EmptyState
        icono={PawPrint}
        titulo={filtrando ? 'No encontramos mascotas con esos filtros' : 'Por ahora no hay mascotas en adopción'}
        descripcion={
          filtrando
            ? 'Prueba con otra especie, tamaño o sexo.'
            : clinicaId
              ? 'Esta clínica no tiene mascotas esperando un hogar en este momento. Vuelve a consultarla pronto.'
              : 'Las clínicas publican aquí a los animales que buscan familia. Vuelve pronto.'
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
        <ul aria-label="Mascotas en adopción" aria-busy={loading} className={rejilla}>
          {mascotas.map((m) => (
            <TarjetaAdopcion key={m.id} mascota={m} variante={variante} mostrarClinica={!clinicaId} />
          ))}
        </ul>
        {meta && meta.paginas > 1 && (
          <nav aria-label="Páginas de mascotas" className="mt-6 flex items-center justify-between gap-3">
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
      <div role="search" aria-label="Filtrar mascotas" className="grid max-w-4xl grid-cols-1 gap-3 sm:grid-cols-3">
        <Field id="adopcion-especie" etiqueta="Especie">
          <Select opciones={opciones(ESPECIES, 'Todas')} value={especie} onChange={cambiar(setEspecie)} />
        </Field>
        <Field id="adopcion-tamano" etiqueta="Tamaño">
          <Select opciones={opciones(TAMANOS, 'Todos')} value={tamano} onChange={cambiar(setTamano)} />
        </Field>
        <Field id="adopcion-sexo" etiqueta="Sexo">
          <Select opciones={opciones(SEXOS, 'Todos')} value={sexo} onChange={cambiar(setSexo)} />
        </Field>
      </div>

      {!clinicaId && (
        <div className="flex flex-col items-start gap-2">
          <Button
            variante={cerca ? 'primario' : 'secundario'}
            icono={LocateFixed}
            aria-pressed={cerca}
            cargando={cerca && geo.estado === 'solicitando'}
            onClick={alternarCerca}
          >
            {cerca ? 'Ordenadas por cercanía' : 'Cerca de mí'}
          </Button>
          {cerca && geo.estado === 'ok' && <p className="text-xs text-gray-600">Usamos tu ubicación solo para ordenar por distancia; no se guarda.</p>}
          {fallaGeo && <Alert tipo="aviso">{geo.error?.mensaje}</Alert>}
        </div>
      )}

      {contenido}
    </div>
  );
}
