import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Skeleton from '../ui/Skeleton';
import { useFetch } from '../../hooks/useFetch';
import { obtenerHorario } from '../../services/disponibilidadService';
import { NOMBRES_DIA, bloquesDelDia } from '../../utils/disponibilidad';
import { hoyLocal, sumarDias } from '../../utils/fecha';

const aDate = (iso) => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
};
const mes = (iso) => aDate(iso).toLocaleDateString('es', { month: 'long' });
const corto = (iso) => NOMBRES_DIA[aDate(iso).getDay()].slice(0, 3);

/** Lunes de la semana que contiene `iso` ('YYYY-MM-DD'). */
const lunesDe = (iso) => sumarDias(iso, -((aDate(iso).getDay() + 6) % 7));

/** «Semana del 7 al 13 de diciembre» (con los dos meses si cruza de uno a otro). */
export function tituloSemana(lunes) {
  const domingo = sumarDias(lunes, 6);
  const [d1, d2] = [aDate(lunes).getDate(), aDate(domingo).getDate()];
  return mes(lunes) === mes(domingo)
    ? `Semana del ${d1} al ${d2} de ${mes(domingo)}`
    : `Semana del ${d1} de ${mes(lunes)} al ${d2} de ${mes(domingo)}`;
}

/**
 * Resumen de la semana de todo el equipo (diseño «Horarios» del Figma): una fila por veterinario y un día por columna con
 * sus bloques de atención. Solo lectura: el nombre lleva al editor de ese veterinario. `version` cambia al guardar un horario
 * para volver a pedir los datos.
 */
export default function ResumenSemanal({ veterinarios, elegido, onElegir, version = 0 }) {
  const [semana, setSemana] = useState(0);
  const lunes = useMemo(() => sumarDias(lunesDe(hoyLocal()), semana * 7), [semana]);
  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i)), [lunes]);
  const claveIds = veterinarios.map((v) => v.valor).join(',');

  const horarios = useFetch(
    (signal) =>
      Promise.all(
        veterinarios.map((v) =>
          obtenerHorario(v.valor, { signal })
            .then((h) => [v.valor, h])
            .catch(() => [v.valor, undefined]),
        ),
      ).then((pares) => Object.fromEntries(pares)),
    [claveIds, version],
    { enabled: veterinarios.length > 0 },
  );

  if (veterinarios.length === 0) return null;
  const porVet = horarios.data ?? {};
  const cargando = horarios.loading && !horarios.data;
  const boton =
    'inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-800 hover:bg-gray-50 md:min-h-[36px]';

  return (
    <section aria-labelledby="titulo-resumen-semana" className="mb-6 rounded-2xl border border-gray-200 bg-white p-5">
      <h2 id="titulo-resumen-semana" className="font-marca text-xl font-semibold text-gray-900">
        {tituloSemana(lunes)}
      </h2>
      <p className="mt-1 text-sm text-gray-600">Horario de atención por veterinario. Las horas se muestran en formato de 24 horas.</p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={boton} onClick={() => setSemana((s) => s - 1)}>
          <ChevronLeft size={16} aria-hidden="true" />
          Semana anterior
        </button>
        <button type="button" className={boton} onClick={() => setSemana(0)} disabled={semana === 0}>
          Esta semana
        </button>
        <button type="button" className={boton} onClick={() => setSemana((s) => s + 1)}>
          Semana siguiente
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 overflow-x-auto">
        {cargando ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <caption className="sr-only">Horario de la semana por veterinario</caption>
            <thead>
              <tr className="bg-gray-50 text-left text-xs font-semibold text-gray-700">
                <th scope="col" className="rounded-l-lg px-3 py-2.5">
                  Veterinario
                </th>
                {dias.map((d, i) => (
                  <th key={d} scope="col" className={`whitespace-nowrap px-2 py-2.5 text-center ${i === 6 ? 'rounded-r-lg' : ''}`}>
                    {corto(d)} {aDate(d).getDate()}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {veterinarios.map((v) => {
                const h = porVet[v.valor];
                return (
                  <tr key={v.valor} className="border-b border-gray-100 last:border-b-0">
                    <th scope="row" className="px-3 py-3 text-left font-medium text-gray-900">
                      <button
                        type="button"
                        onClick={() => onElegir(v.valor)}
                        aria-label={`Editar el horario de ${v.etiqueta}`}
                        aria-current={elegido === v.valor ? 'true' : undefined}
                        className={`text-left hover:underline ${elegido === v.valor ? 'text-primary' : ''}`}
                      >
                        {v.etiqueta}
                      </button>
                    </th>
                    {!h?.definido ? (
                      <td colSpan={7} className="px-3 py-3 text-center text-xs text-gray-600">
                        {h ? 'Sin horario definido: se ofrecen todas las horas' : 'No se pudo cargar su horario'}
                      </td>
                    ) : (
                      dias.map((d) => {
                        const bloques = bloquesDelDia(h, d);
                        return (
                          <td key={d} className="px-1.5 py-3 text-center align-middle">
                            {bloques.length === 0 ? (
                              <span className="text-gray-400" aria-label="No atiende">
                                —
                              </span>
                            ) : (
                              <span className="flex flex-col items-center gap-1">
                                {bloques.map((b) => (
                                  <span key={b.inicio} className="whitespace-nowrap rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold tabular-nums text-primary">
                                    {b.inicio}–{b.fin}
                                  </span>
                                ))}
                              </span>
                            )}
                          </td>
                        );
                      })
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <p className="mt-3 text-xs text-gray-600">
        {veterinarios.length} {veterinarios.length === 1 ? 'veterinario' : 'veterinarios'} · — No atiende ese día
      </p>
    </section>
  );
}
