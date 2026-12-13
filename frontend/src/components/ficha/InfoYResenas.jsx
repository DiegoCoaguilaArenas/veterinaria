import { useState } from 'react';
import { Clock, Globe, Star } from 'lucide-react';
import Estrellas from '../resenas/Estrellas';
import Button from '../ui/Button';
import { useFetch } from '../../hooks/useFetch';
import { obtenerFichaInformativa } from '../../services/clinicaService';
import { listarResenasPublicas } from '../../services/resenaService';
import { fechaLarga } from '../../utils/formato';
import { urlHttpSegura } from '../../utils/tema';
import { FUENTE_SERIF } from './piezas';

// Mismos tres aspectos que los adelantos (AdelantosClinica): tarjetas, columna de lectura y baldosas.
const ESTILOS = {
  CLASICA: { seccion: 'mt-10', titulo: 'font-marca text-2xl font-semibold text-primary', estiloTitulo: undefined, caja: 'rounded-2xl border border-gray-200 bg-white p-5' },
  EDITORIAL: { seccion: 'mt-16', titulo: 'text-3xl font-semibold leading-tight text-gray-900', estiloTitulo: { fontFamily: FUENTE_SERIF }, caja: '' },
  MOSAICO: { seccion: 'sm:col-span-6', titulo: 'text-base font-semibold text-gray-900', estiloTitulo: undefined, caja: 'rounded-xl border border-gray-300 bg-white p-4' },
};
const estilo = (variante) => ESTILOS[variante] ?? ESTILOS.CLASICA;

const REDES = [
  { campo: 'sitioWeb', etiqueta: 'Sitio web' },
  { campo: 'facebook', etiqueta: 'Facebook' },
  { campo: 'instagram', etiqueta: 'Instagram' },
];
const PASO = 3;
const TOPE = 50;

/** «Sobre la clínica»: la ficha informativa que escribe la administración. Se oculta si está vacía o no carga. */
export function InfoDeLaClinica({ clinicaId, variante = 'CLASICA' }) {
  const e = estilo(variante);
  const { data } = useFetch((signal) => obtenerFichaInformativa(clinicaId, { signal }), [clinicaId], { enabled: Boolean(clinicaId) });
  const enlaces = REDES.map((r) => ({ ...r, url: urlHttpSegura(data?.[r.campo]) })).filter((r) => r.url);
  if (!data?.descripcion && !data?.horarioTexto && enlaces.length === 0) return null;
  return (
    <section aria-labelledby="titulo-sobre" className={e.seccion}>
      <h2 id="titulo-sobre" style={e.estiloTitulo} className={`mb-3 ${e.titulo}`}>
        Sobre la clínica
      </h2>
      <div className={`flex flex-col gap-3 ${e.caja}`}>
        {data.descripcion && <p className="max-w-4xl whitespace-pre-line break-words text-gray-800">{data.descripcion}</p>}
        {data.horarioTexto && (
          <p className="flex items-start gap-2 text-sm text-gray-800">
            <Clock size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
            <span className="sr-only">Horario general: </span>
            {data.horarioTexto}
          </p>
        )}
        {enlaces.length > 0 && (
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            {enlaces.map((r) => (
              <li key={r.campo}>
                <a
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline md:min-h-0"
                >
                  <Globe size={15} aria-hidden="true" />
                  {r.etiqueta}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Reseñas de los clientes: promedio, total y las más recientes. Sin reseñas (o si no cargan) la sección no existe. */
export function ResenasDeLaClinica({ clinicaId, variante = 'CLASICA' }) {
  const e = estilo(variante);
  const [limite, setLimite] = useState(PASO);
  const { data } = useFetch((signal) => listarResenasPublicas(clinicaId, { limite }, { signal }), [clinicaId, limite], {
    enabled: Boolean(clinicaId),
  });
  const [previo, setPrevio] = useState(null);
  // Al pedir más se conserva lo ya mostrado mientras llega la respuesta (sin parpadeo).
  if (data && data !== previo) setPrevio(data);
  const actual = data ?? previo;
  const resumen = actual?.data?.resumen;
  if (!resumen || resumen.total === 0) return null;
  const resenas = actual.data.resenas;

  return (
    <section aria-labelledby="titulo-resenas" className={e.seccion}>
      <h2 id="titulo-resenas" style={e.estiloTitulo} className={`mb-2 ${e.titulo}`}>
        Lo que dicen las familias
      </h2>
      <p className="mb-3 flex flex-wrap items-center gap-2 text-sm text-gray-700">
        <Star size={18} aria-hidden="true" className="fill-current text-amber-600" />
        <strong className="text-lg text-gray-900">{resumen.promedio.toFixed(1)}</strong>
        de 5 · {resumen.total} {resumen.total === 1 ? 'reseña' : 'reseñas'}
      </p>
      <ul aria-label="Reseñas de clientes" className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {resenas.map((r) => (
          <li key={r.id} className={e.caja || 'border-t border-gray-200 py-4'}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Estrellas valor={r.calificacion} />
              <span className="text-sm font-semibold text-gray-900">{r.autor}</span>
              <span className="text-xs text-gray-600">{fechaLarga(r.createdAt)}</span>
            </div>
            {r.comentario && <p className="mt-1 whitespace-pre-line break-words text-sm text-gray-800">{r.comentario}</p>}
          </li>
        ))}
      </ul>
      {resenas.length < resumen.total && limite < TOPE && (
        <Button variante="secundario" className="mt-3" onClick={() => setLimite((l) => Math.min(TOPE, l + PASO))}>
          Ver más reseñas
        </Button>
      )}
    </section>
  );
}
