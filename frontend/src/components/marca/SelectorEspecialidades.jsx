import { Check } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import ServicioIcon from '../ServicioIcon';
import Button from '../ui/Button';
import ErrorState from '../ui/ErrorState';
import Skeleton from '../ui/Skeleton';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { actualizarEspecialidades, listarEtiquetas } from '../../services/clinicaService';

export const MAX_ESPECIALIDADES = 5;

const mismoConjunto = (a, b) => a.length === b.length && a.every((c) => b.includes(c));

/**
 * Especialidades de la clínica (máx. 5) elegidas del catálogo de etiquetas, como chips. Se guardan juntas con
 * «Guardar especialidades» (`actualizarEspecialidades` reemplaza todo el conjunto).
 * Props: `valor` (claves guardadas), `onGuardado(claves)`.
 */
export default function SelectorEspecialidades({ valor = [], onGuardado }) {
  const idTitulo = useId();
  const [elegidas, setElegidas] = useState(valor);
  const { data: catalogo, loading, error, refetch } = useFetch((signal) => listarEtiquetas({ signal }), []);

  // Si la clínica guardada cambia desde fuera (otra pestaña, recarga del tenant), el borrador la sigue.
  const guardadas = valor.join(',');
  useEffect(() => setElegidas(guardadas ? guardadas.split(',') : []), [guardadas]);

  const { ejecutar, enviando, error: errorGuardar, limpiar } = useMutation(actualizarEspecialidades, {
    mensajeExito: 'Especialidades actualizadas.',
    onExito: (claves) => {
      setElegidas(claves);
      onGuardado?.(claves);
    },
  });

  const lleno = elegidas.length >= MAX_ESPECIALIDADES;
  const hayCambios = !mismoConjunto(elegidas, valor);

  function alternar(clave) {
    if (errorGuardar) limpiar();
    setElegidas((previo) => {
      if (previo.includes(clave)) return previo.filter((c) => c !== clave);
      return previo.length >= MAX_ESPECIALIDADES ? previo : [...previo, clave];
    });
  }

  let chips;
  if (error) {
    chips = <ErrorState compacto titulo="No pudimos cargar las especialidades" error={error} onRetry={refetch} />;
  } else if (loading || !Array.isArray(catalogo)) {
    chips = (
      <div aria-hidden="true" className="flex flex-wrap gap-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-11 w-32 rounded-full" />
        ))}
      </div>
    );
  } else {
    chips = (
      <ul className="flex flex-wrap gap-2" aria-labelledby={idTitulo}>
        {catalogo.map((etiqueta) => {
          const activa = elegidas.includes(etiqueta.clave);
          // Al llegar al límite las demás no se deshabilitan (seguirían siendo alcanzables con el teclado y
          // explicadas): se marcan aria-disabled y no hacen nada.
          const bloqueada = lleno && !activa;
          return (
            <li key={etiqueta.clave}>
              <button
                type="button"
                aria-pressed={activa}
                aria-disabled={bloqueada || undefined}
                onClick={() => !bloqueada && alternar(etiqueta.clave)}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-full border-2 px-3.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                  activa
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-gray-300 bg-white text-gray-900 hover:border-gray-500'
                } ${bloqueada ? 'cursor-not-allowed opacity-50' : ''}`}
              >
                {activa ? <Check size={16} aria-hidden="true" /> : <ServicioIcon nombre={etiqueta.icono} size={16} />}
                {etiqueta.nombre}
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section aria-labelledby={idTitulo} className="flex flex-col gap-3">
      <div>
        <h2 id={idTitulo} className="text-sm font-semibold text-gray-800">
          Especialidades
        </h2>
        <p className="text-xs text-gray-600">
          Elige hasta {MAX_ESPECIALIDADES}. Aparecen en tu ficha pública y ayudan a que te encuentren en el buscador.
        </p>
      </div>

      {chips}

      <p role="status" className="text-sm text-gray-700">
        {lleno
          ? `Llegaste al máximo de ${MAX_ESPECIALIDADES} especialidades. Quita una para elegir otra.`
          : `${elegidas.length} de ${MAX_ESPECIALIDADES} elegidas.`}
      </p>

      {errorGuardar && (
        <p role="alert" className="text-sm text-red-700">
          {errorGuardar.mensaje}
        </p>
      )}

      <div>
        <Button variante="secundario" cargando={enviando} disabled={!hayCambios} onClick={() => ejecutar(elegidas)}>
          Guardar especialidades
        </Button>
      </div>
    </section>
  );
}
