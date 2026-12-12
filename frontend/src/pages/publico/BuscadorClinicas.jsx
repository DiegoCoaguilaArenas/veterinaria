import { useEffect, useState } from 'react';
import { LocateFixed, MapPinned, Search, SearchX } from 'lucide-react';
import BarraNecesidad from '../../components/buscador/BarraNecesidad';
import ChipsEtiquetas from '../../components/buscador/ChipsEtiquetas';
import ResumenInterpretacion from '../../components/buscador/ResumenInterpretacion';
import SugerenciasBusqueda from '../../components/buscador/SugerenciasBusqueda';
import ClinicaCard from '../../components/clinicas/ClinicaCard';
import { TarjetaClinicaGeneral } from '../../components/plataforma/TarjetasGenerales';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import Field from '../../components/ui/Field';
import Input from '../../components/ui/Input';
import PageHeader from '../../components/ui/PageHeader';
import Select from '../../components/ui/Select';
import Skeleton from '../../components/ui/Skeleton';
import { useBuscadorClinicas, MAX_ETIQUETAS } from '../../hooks/useBuscadorClinicas';
import { useFetch } from '../../hooks/useFetch';
import { useGeolocalizacion } from '../../hooks/useGeolocalizacion';
import { listarClinicasPublicas, listarEtiquetas } from '../../services/clinicaService';
import { CIUDADES, ciudadPorId } from '../../utils/ciudades';

const RADIOS = [5, 10, 25, 50];
const OPCIONES_RADIO = RADIOS.map((km) => ({ valor: String(km), etiqueta: `${km} km` }));
const OPCIONES_CIUDAD = CIUDADES.map((c) => ({ valor: c.id, etiqueta: c.nombre }));

const aNumero = (texto) => (String(texto).trim() === '' ? NaN : Number(String(texto).trim().replace(',', '.')));

function validarCoordenadas({ lat, lng }) {
  const errores = {};
  const la = aNumero(lat);
  const ln = aNumero(lng);
  if (Number.isNaN(la) || la < -90 || la > 90) errores.lat = 'Escribe una latitud entre -90 y 90.';
  if (Number.isNaN(ln) || ln < -180 || ln > 180) errores.lng = 'Escribe una longitud entre -180 y 180.';
  return { errores, valores: { lat: la, lng: ln } };
}

function ListaCargando() {
  return (
    <ul aria-hidden="true" className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex items-center gap-4 rounded-xl border border-gray-200 bg-white p-4">
          <Skeleton className="h-14 w-14 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-full" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Buscador público de clínicas por necesidad: texto libre y chips de especialidad, con ubicación opcional
 * (GPS, ciudad o coordenadas) y radio. Sin texto ni chips pero con ubicación, lista las clínicas cercanas.
 * La consulta (`q`, `etiquetas`) vive en la URL para poder compartirla y volver atrás.
 */
export default function BuscadorClinicas() {
  const geo = useGeolocalizacion();
  const [manual, setManual] = useState(null); // { lat, lng, etiqueta } elegida por el usuario
  const [mostrarManual, setMostrarManual] = useState(false);
  const [ciudadId, setCiudadId] = useState('');
  const [coordenadas, setCoordenadas] = useState({ lat: '', lng: '' });
  const [erroresCoord, setErroresCoord] = useState({});
  const [radio, setRadio] = useState('10');

  const ubicacion = manual ?? (geo.estado === 'ok' ? { ...geo.coords, etiqueta: 'tu ubicación' } : null);
  const fallaGeo = ['denegado', 'no_disponible', 'error'].includes(geo.estado);
  const verManual = mostrarManual || fallaGeo;

  const b = useBuscadorClinicas({ ubicacion, radioKm: Number(radio) });
  const catalogo = useFetch((signal) => listarEtiquetas({ signal }), []);
  // Directorio: todas las clínicas activas, para explorar sin buscar nada (solo se muestra mientras no hay consulta).
  const directorio = useFetch((signal) => listarClinicasPublicas({ limite: 12 }, { signal }), []);
  const todas = Array.isArray(directorio.data?.data) ? directorio.data.data : [];

  // Texto del campo: se envía con Enter o con el botón; la URL manda al volver atrás.
  const [texto, setTexto] = useState(b.q);
  useEffect(() => setTexto(b.q), [b.q]);

  const clinicas = b.resultado?.data ?? [];
  const meta = b.resultado?.meta ?? {};
  const total = meta.total ?? clinicas.length;
  const interpretacion = b.modo === 'necesidad' ? (meta.interpretacion ?? []) : [];
  const puedeAmpliar = Boolean(ubicacion) && Number(radio) < RADIOS[RADIOS.length - 1];
  const hayConsulta = b.q !== '' || b.etiquetas.length > 0;
  const exito = !b.loading && !b.error && b.resultado;

  function usarMiUbicacion() {
    setManual(null);
    geo.solicitar();
  }

  function elegirCiudad(evento) {
    const id = evento.target.value;
    const ciudad = ciudadPorId(id);
    setCiudadId(id);
    if (ciudad) setManual({ lat: ciudad.lat, lng: ciudad.lng, etiqueta: ciudad.nombre });
  }

  function usarCoordenadas(evento) {
    evento.preventDefault();
    const { errores, valores } = validarCoordenadas(coordenadas);
    setErroresCoord(errores);
    if (Object.keys(errores).length > 0) return;
    setCiudadId('');
    setManual({ lat: valores.lat, lng: valores.lng, etiqueta: 'las coordenadas indicadas' });
  }

  function ampliarRadio() {
    const siguiente = RADIOS.find((km) => km > Number(radio));
    if (siguiente) setRadio(String(siguiente));
  }

  const sugerencias = (
    <SugerenciasBusqueda
      etiquetas={catalogo.data}
      excluir={b.etiquetas}
      onElegir={(clave) => b.alternarEtiqueta(clave, texto)}
    />
  );

  return (
    <>
      <PageHeader
        titulo="Buscar clínicas"
        descripcion="Cuéntanos qué necesita tu mascota y te mostramos las clínicas que pueden ayudar."
      />

      <section
        aria-label="Necesidad"
        className="mb-5 flex flex-col gap-4 rounded-2xl border border-primary/20 bg-primary/5 p-4 sm:p-6"
      >
        <BarraNecesidad valor={texto} onCambio={setTexto} onBuscar={b.buscar} />

        <ChipsEtiquetas
          etiquetas={catalogo.data}
          seleccionadas={b.etiquetas}
          maximo={MAX_ETIQUETAS}
          cargando={catalogo.loading}
          error={catalogo.error}
          onReintentar={catalogo.refetch}
          onAlternar={(clave) => b.alternarEtiqueta(clave, texto)}
        />

        {hayConsulta && (
          <div>
            <Button variante="fantasma" tamano="sm" onClick={b.limpiar}>
              Limpiar búsqueda
            </Button>
          </div>
        )}
      </section>

      {b.q !== '' && (
        <div className="mb-5">
          <ResumenInterpretacion interpretacion={interpretacion} onQuitar={b.quitarInterpretada} />
        </div>
      )}

      <section aria-label="Ubicación" className="mb-6">
        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Cerca de ti (opcional)</h2>
            <p className="text-sm text-gray-600">
              Con tu ubicación ordenamos los resultados por distancia. Solo la usamos si la activas.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button icono={LocateFixed} onClick={usarMiUbicacion} cargando={geo.estado === 'solicitando'}>
              Usar mi ubicación
            </Button>
            {!fallaGeo && (
              <Button
                variante="fantasma"
                icono={MapPinned}
                onClick={() => setMostrarManual((v) => !v)}
                aria-expanded={verManual}
              >
                Elegir ciudad o coordenadas
              </Button>
            )}
            {ubicacion && (
              <p className="text-sm text-gray-600" role="status">
                Buscando cerca de {ubicacion.etiqueta}.
              </p>
            )}
          </div>

          {fallaGeo && (
            <Alert tipo="aviso" titulo="No pudimos usar tu ubicación">
              {geo.error?.mensaje}
            </Alert>
          )}

          {verManual && (
            <div className="grid gap-4 border-t border-gray-100 pt-4 sm:grid-cols-2">
              <Field id="ciudad" etiqueta="Ciudad">
                <Select
                  opciones={OPCIONES_CIUDAD}
                  placeholder="Elige tu ciudad"
                  value={ciudadId}
                  onChange={elegirCiudad}
                />
              </Field>

              <form
                noValidate
                onSubmit={usarCoordenadas}
                className="flex flex-col gap-3"
                aria-label="Coordenadas manuales"
              >
                <div className="grid grid-cols-2 gap-3">
                  <Field id="latitud" etiqueta="Latitud" error={erroresCoord.lat}>
                    <Input
                      inputMode="decimal"
                      placeholder="-12.0464"
                      value={coordenadas.lat}
                      onChange={(e) => setCoordenadas((c) => ({ ...c, lat: e.target.value }))}
                    />
                  </Field>
                  <Field id="longitud" etiqueta="Longitud" error={erroresCoord.lng}>
                    <Input
                      inputMode="decimal"
                      placeholder="-77.0428"
                      value={coordenadas.lng}
                      onChange={(e) => setCoordenadas((c) => ({ ...c, lng: e.target.value }))}
                    />
                  </Field>
                </div>
                <Button type="submit" variante="secundario">
                  Buscar con estas coordenadas
                </Button>
              </form>
            </div>
          )}

          {ubicacion && (
            <Field id="radio" etiqueta="Radio de búsqueda" className="max-w-[12rem]">
              <Select opciones={OPCIONES_RADIO} value={radio} onChange={(e) => setRadio(e.target.value)} />
            </Field>
          )}
        </Card>
      </section>

      <section aria-label="Resultados" aria-busy={b.loading}>
        {b.modo === 'inactivo' && (
          <EmptyState
            icono={Search}
            titulo="Cuéntanos qué necesita tu mascota"
            descripcion="Escribe lo que buscas o elige una necesidad. Si quieres ver las clínicas más cercanas, activa tu ubicación."
            accion={sugerencias}
          />
        )}

        {b.modo === 'sin-necesidad' && (
          <EmptyState
            icono={SearchX}
            titulo="Quitaste todo lo que entendimos"
            descripcion="Elige una necesidad o escribe otra búsqueda para ver clínicas."
            accion={sugerencias}
          />
        )}

        {b.error && <ErrorState error={b.error} onRetry={b.reintentar} />}

        {!b.error && b.loading && (
          <>
            <p role="status" className="sr-only">
              Buscando clínicas…
            </p>
            <ListaCargando />
          </>
        )}

        {exito && b.modo === 'necesidad' && meta.sinInterpretacion && (
          <EmptyState
            icono={SearchX}
            titulo="No entendimos qué necesita tu mascota"
            descripcion="Prueba con otras palabras, por ejemplo «vacunas» o «limpieza dental», o elige una necesidad."
            accion={sugerencias}
          />
        )}

        {exito && !meta.sinInterpretacion && clinicas.length === 0 && (
          <EmptyState
            icono={SearchX}
            titulo="No encontramos clínicas"
            descripcion={
              b.modo === 'necesidad'
                ? `Ninguna clínica${ubicacion ? ` a ${radio} km` : ''} coincide con esa necesidad.`
                : `No hay clínicas en un radio de ${radio} km.`
            }
            accion={
              <div className="flex flex-col items-center gap-3">
                {puedeAmpliar ? (
                  <Button onClick={ampliarRadio}>Ampliar radio</Button>
                ) : (
                  <p className="text-sm text-gray-600">
                    {b.modo === 'necesidad'
                      ? 'Prueba quitando una necesidad o con otra ubicación.'
                      : 'Prueba con otra ubicación.'}
                  </p>
                )}
                {b.modo === 'necesidad' && sugerencias}
              </div>
            }
          />
        )}

        {exito && clinicas.length > 0 && (
          <>
            <p role="status" aria-live="polite" aria-atomic="true" className="mb-3 text-sm text-gray-600">
              {total === 1 ? '1 clínica encontrada' : `${total} clínicas encontradas`}
            </p>
            <ul className="flex flex-col gap-3">
              {clinicas.map((c) => (
                <ClinicaCard key={c.id} clinica={c} />
              ))}
            </ul>
          </>
        )}
      </section>

      {b.modo === 'inactivo' && todas.length > 0 && (
        <section aria-labelledby="directorio-titulo" className="mt-10">
          <h2 id="directorio-titulo" className="mb-4 font-marca text-2xl font-semibold text-primary">
            Todas las veterinarias
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {todas.map((c) => (
              <TarjetaClinicaGeneral key={c.id} clinica={c} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
