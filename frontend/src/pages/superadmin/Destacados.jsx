import { Link } from 'react-router-dom';
import ResumenPanel from '../../components/panel/ResumenPanel';
import PestanasSuperadmin from '../../components/superadmin/PestanasSuperadmin';
import Card from '../../components/ui/Card';
import ErrorState from '../../components/ui/ErrorState';
import PageHeader from '../../components/ui/PageHeader';
import Skeleton from '../../components/ui/Skeleton';
import { useFetch } from '../../hooks/useFetch';
import { listarClinicasPublicas } from '../../services/clinicaService';
import { listarProductosGenerales } from '../../services/productoService';
import { listarRecomendacionesGenerales } from '../../services/recomendacionService';
import { precio } from '../../utils/formato';

const MUESTRA = 3;

function Bloque({ id, titulo, descripcion, enlace, carga, vacio, children }) {
  return (
    <Card as="section" aria-labelledby={id}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id={id} className="font-marca text-lg font-semibold text-gray-900">
            {titulo}
          </h2>
          <p className="text-sm text-gray-600">{descripcion}</p>
        </div>
        {enlace && (
          <Link to={enlace.to} className="inline-flex min-h-[44px] items-center text-sm font-semibold text-primary hover:underline md:min-h-0">
            {enlace.texto}
          </Link>
        )}
      </div>
      {carga.error ? (
        <ErrorState titulo="No pudimos cargar esta lista" error={carga.error} onRetry={carga.refetch} />
      ) : !carga.data ? (
        <Skeleton className="h-24 w-full" />
      ) : carga.data.data.length === 0 ? (
        <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-600">{vacio}</p>
      ) : (
        <ul className="divide-y divide-gray-100">{children}</ul>
      )}
    </Card>
  );
}

/**
 * Destacados del inicio (SUPER_ADMIN, solo lectura): qué muestra HOY la página de inicio de la plataforma. La selección es
 * automática (no se elige a mano): las primeras veterinarias activas por nombre y los consejos y productos más recientes de
 * las clínicas activas. Lee los mismos endpoints públicos que el inicio, así que lo que ves aquí es lo que ve un visitante.
 */
export default function Destacados() {
  const clinicas = useFetch((signal) => listarClinicasPublicas({ limite: MUESTRA }, { signal }), []);
  const consejos = useFetch((signal) => listarRecomendacionesGenerales({ limite: MUESTRA }, { signal }), []);
  const productos = useFetch((signal) => listarProductosGenerales({ limite: MUESTRA }, { signal }), []);
  const total = (carga) => carga.data?.meta?.total ?? '—';

  return (
    <>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">Administración general</p>
      <PageHeader titulo="Destacados del inicio" descripcion="Lo que muestra hoy la página de inicio de la plataforma. Se elige solo, no hace falta configurarlo." />
      <PestanasSuperadmin />

      <ResumenPanel
        etiqueta="Resumen de lo publicado"
        items={[
          { titulo: 'Veterinarias activas', valor: total(clinicas), nota: 'Aparecen en el buscador' },
          { titulo: 'Consejos publicados', valor: total(consejos), nota: 'De todas las clínicas activas' },
          { titulo: 'Productos en la tienda', valor: total(productos), nota: 'De todas las clínicas activas' },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Bloque
          id="dest-clinicas"
          titulo="Veterinarias del inicio"
          descripcion="Las primeras clínicas activas, por nombre."
          enlace={{ to: '/clinicas', texto: 'Ver el directorio' }}
          carga={clinicas}
          vacio="Aún no hay clínicas activas."
        >
          {clinicas.data?.data.map((c, i) => (
            <li key={c.id} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="w-7 shrink-0 rounded-md bg-gray-100 py-0.5 text-center text-xs font-bold text-primary">#{String(i + 1).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-gray-900">{c.nombre}</span>
                <span className="block truncate text-xs text-gray-600">{c.direccion}</span>
              </span>
              <Link to={`/c/${c.slug}`} className="shrink-0 text-xs font-semibold text-primary hover:underline">
                Ver ficha
              </Link>
            </li>
          ))}
        </Bloque>

        <Bloque
          id="dest-consejos"
          titulo="Consejos del inicio"
          descripcion="Los más recientes entre todas las clínicas activas."
          enlace={{ to: '/consejos', texto: 'Ver todos' }}
          carga={consejos}
          vacio="Todavía ninguna clínica publicó consejos."
        >
          {consejos.data?.data.map((r) => (
            <li key={r.id} className="py-2.5 text-sm">
              <span className="block truncate font-semibold text-gray-900">{r.titulo}</span>
              <span className="block truncate text-xs text-gray-600">
                {r.especieNombre} · {r.categoriaNombre} · {r.clinica?.nombre}
              </span>
            </li>
          ))}
        </Bloque>

        <Bloque
          id="dest-productos"
          titulo="Productos del inicio"
          descripcion="Los más recientes entre todas las clínicas activas."
          enlace={{ to: '/tienda', texto: 'Ver la tienda' }}
          carga={productos}
          vacio="Todavía ninguna clínica publicó productos."
        >
          {productos.data?.data.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-semibold text-gray-900">{p.nombre}</span>
                <span className="block truncate text-xs text-gray-600">{p.clinica?.nombre}</span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-gray-900">{precio(p.precio)}</span>
            </li>
          ))}
        </Bloque>
      </div>
    </>
  );
}
