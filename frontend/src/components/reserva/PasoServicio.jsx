import { Clock } from 'lucide-react';
import ServicioIcon from '../ServicioIcon';
import EmptyState from '../ui/EmptyState';
import { duracion, precio } from '../../utils/formato';
import CargaLista from './CargaLista';
import OpcionRadio from './OpcionRadio';

/** Paso 1: servicio activo del catálogo de la clínica. `onElegir(servicio)` recibe el objeto completo. */
export default function PasoServicio({ servicios, valor, onElegir }) {
  const lista = { ...servicios, data: servicios.data?.filter((s) => s.activo !== false) ?? null };

  return (
    <CargaLista
      lista={lista}
      etiqueta="Cargando servicios…"
      vacio={
        <EmptyState
          titulo="Sin servicios disponibles"
          descripcion="Esta clínica no tiene servicios para reservar por ahora."
        />
      }
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Servicio</legend>
        {lista.data?.map((s) => (
          <OpcionRadio key={s.id} name="servicio" value={s.id} checked={valor === s.id} onChange={() => onElegir(s)}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <ServicioIcon nombre={s.nombreIcono} size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-gray-900">{s.nombre}</span>
              {s.descripcion && <span className="block text-sm text-gray-600">{s.descripcion}</span>}
              <span className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-gray-700">
                {s.duracionMin ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock size={13} aria-hidden="true" />
                    {duracion(s.duracionMin)}
                  </span>
                ) : null}
                <span>{precio(s.precio) || 'Precio a consultar'}</span>
              </span>
            </span>
          </OpcionRadio>
        ))}
      </fieldset>
    </CargaLista>
  );
}
