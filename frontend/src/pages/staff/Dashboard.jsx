import { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import Card from '../../components/ui/Card';
import { claseBoton } from '../../components/ui/Button';
import EstadoCitaBadge from '../../components/ui/EstadoCitaBadge';
import PageHeader from '../../components/ui/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { usePedidos } from '../../context/PedidosProvider';
import { useSolicitudesAdopcion } from '../../context/SolicitudesAdopcionProvider';
import { useSolicitudes } from '../../context/SolicitudesProvider';
import { useTenant } from '../../context/TenantProvider';
import { useFetch } from '../../hooks/useFetch';
import { listarCitas } from '../../services/citaService';
import { aDateLocal, hoyLocal, sumarDias } from '../../utils/fecha';
import { hora } from '../../utils/formato';
import { ROLES } from '../../utils/roles';

// Accesos agrupados como en el diseño («Gestiona tu veterinaria»). `soloAdmin`: solo ADMIN_CLINICA.
const GRUPOS = [
  {
    titulo: 'Atención y citas',
    texto: 'Organiza las visitas a tu clínica.',
    enlaces: [
      { to: '/panel/solicitudes', titulo: 'Solicitudes', texto: 'Responde a las citas que piden tus clientes: acéptalas o recházalas con un motivo.', solicitudes: true },
      { to: '/panel/agenda', titulo: 'Agenda', texto: 'Consulta el calendario de citas y atiéndelas.' },
      { to: '/panel/horario', titulo: 'Horario', texto: 'Define días y horas de atención.' },
      { to: '/panel/citas', titulo: 'Citas de la clínica', texto: 'Filtra todas las citas por estado, fecha y veterinario.', soloAdmin: true },
    ],
  },
  {
    titulo: 'Servicios y tienda',
    texto: 'Administra lo que ofreces.',
    enlaces: [
      { to: '/panel/servicios', titulo: 'Servicios', texto: 'Revisa el catálogo de servicios de la clínica.' },
      { to: '/panel/equipo', titulo: 'Equipo', texto: 'Crea las cuentas de tus veterinarios y gestiona su acceso.', soloAdmin: true },
      { to: '/panel/productos', titulo: 'Productos', texto: 'Gestiona tu catálogo y el stock.' },
      { to: '/panel/pedidos', titulo: 'Pedidos', texto: 'Revisa compras y entregas.' },
    ],
  },
  {
    titulo: 'Consejos y adopciones',
    texto: 'Comparte cuidados y oportunidades.',
    enlaces: [
      { to: '/panel/recomendaciones', titulo: 'Recomendaciones', texto: 'Publica consejos para las mascotas.' },
      { to: '/panel/adopciones', titulo: 'Mascotas en adopción', texto: 'Publica mascotas en adopción.' },
      { to: '/panel/solicitudes-adopcion', titulo: 'Solicitudes de adopción', texto: 'Revisa a las familias interesadas.' },
    ],
  },
];

const ESTADOS_AGENDA = ['PENDIENTE', 'CONFIRMADA', 'EN_CURSO', 'COMPLETADA'];

/** Tarjeta de «Pendientes por atender»: número destacado y enlace a la bandeja. */
function Pendiente({ cantidad, titulo, enlace, to, tono }) {
  return (
    <Card as="li" className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <span aria-hidden="true" className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-2xl font-semibold ${tono}`}>
          {cantidad}
        </span>
        <p className="font-semibold text-gray-900">{titulo}</p>
      </div>
      <Link to={to} className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
        {enlace}
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </Card>
  );
}

/** Citas de hoy de la clínica (o solo las del veterinario, según su rol), en una tabla. */
function AgendaHoy() {
  const rango = useMemo(() => {
    const hoy = hoyLocal();
    return { desde: aDateLocal(hoy, '00:00').toISOString(), hasta: aDateLocal(sumarDias(hoy, 1), '00:00').toISOString() };
  }, []);
  const { data, loading, error } = useFetch((signal) => listarCitas(rango, { signal }), [rango]);

  const citas = (Array.isArray(data) ? data : [])
    .filter((c) => ESTADOS_AGENDA.includes(c.estado))
    .sort((a, b) => new Date(a.fechaHora) - new Date(b.fechaHora));

  return (
    <Card as="section" aria-labelledby="agenda-hoy" padding={false}>
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-3">
        <div>
          <h2 id="agenda-hoy" className="text-xl font-semibold text-gray-900">
            Agenda de hoy
          </h2>
          <p className="text-sm text-gray-600">{citas.length === 1 ? '1 cita para hoy' : `${citas.length} citas para hoy`}</p>
        </div>
        <Link to="/panel/agenda" className={claseBoton({ variante: 'suave', tamano: 'sm' })}>
          Ver agenda completa
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>

      {error && <p className="px-5 pb-5 text-sm text-red-700">No pudimos cargar la agenda de hoy.</p>}
      {!error && loading && <p className="px-5 pb-5 text-sm text-gray-600">Cargando la agenda…</p>}
      {!error && !loading && citas.length === 0 && <p className="px-5 pb-5 text-sm text-gray-600">No hay citas programadas para hoy.</p>}
      {!error && citas.length > 0 && (
        <div className="overflow-x-auto px-5 pb-5">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead>
              <tr className="bg-gray-50 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                <th scope="col" className="rounded-l-lg px-3 py-2.5">Hora</th>
                <th scope="col" className="px-3 py-2.5">Mascota</th>
                <th scope="col" className="px-3 py-2.5">Servicio</th>
                <th scope="col" className="px-3 py-2.5">Veterinario</th>
                <th scope="col" className="rounded-r-lg px-3 py-2.5">Estado</th>
              </tr>
            </thead>
            <tbody>
              {citas.slice(0, 8).map((c) => (
                <tr key={c.id} className="border-b border-gray-100 last:border-0">
                  <td className="px-3 py-3 font-semibold text-gray-900">{hora(c.fechaHora)}</td>
                  <td className="px-3 py-3 text-gray-800">
                    {c.mascota?.nombre}
                    {c.mascota?.especie && <span className="text-gray-500"> · {c.mascota.especie}</span>}
                  </td>
                  <td className="px-3 py-3 text-gray-800">{c.servicio?.nombre}</td>
                  <td className="px-3 py-3 text-gray-800">{c.veterinario?.nombre}</td>
                  <td className="px-3 py-3">
                    <EstadoCitaBadge estado={c.estado} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/** Inicio del panel: pendientes, agenda de hoy y accesos según el rol. Sin datos inventados. */
export default function Dashboard() {
  const { usuario } = useAuth();
  const { clinica } = useTenant();
  const { pendientes, noLeidas } = useSolicitudes();
  const { pendientes: pedidosPendientes } = usePedidos();
  const { pendientes: adopcionPendientes } = useSolicitudesAdopcion();
  const esAdmin = usuario?.rol === ROLES.ADMIN_CLINICA;

  return (
    <>
      <PageHeader
        titulo="Inicio"
        descripcion={`Hola, ${usuario?.nombre ?? ''}. Este es el panel de ${clinica?.nombre ?? 'tu clínica'}.`}
      />

      <div className="flex flex-col gap-8">
        <section aria-labelledby="pendientes">
          <h2 id="pendientes" className="mb-3 text-xl font-semibold text-gray-900">
            Pendientes por atender
          </h2>
          <ul className={`grid grid-cols-1 gap-4 ${esAdmin ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
            <Pendiente cantidad={pendientes} titulo="Solicitudes de citas" enlace="Revisar solicitudes" to="/panel/solicitudes" tono="bg-orange-100 text-orange-800" />
            {esAdmin && (
              <Pendiente cantidad={pedidosPendientes} titulo="Pedidos por preparar" enlace="Gestionar pedidos" to="/panel/pedidos" tono="bg-sky-100 text-sky-800" />
            )}
            <Pendiente cantidad={adopcionPendientes} titulo="Solicitudes de adopción" enlace="Revisar adopciones" to="/panel/solicitudes-adopcion" tono="bg-violet-100 text-violet-800" />
          </ul>
        </section>

        <AgendaHoy />

        <section aria-labelledby="gestiona">
          <h2 id="gestiona" className="mb-3 text-xl font-semibold text-gray-900">
            Gestiona tu veterinaria
          </h2>
          <nav aria-label="Accesos rápidos">
            <ul className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {GRUPOS.map(({ titulo, texto, enlaces }) => (
                <Card as="li" key={titulo} padding={false} className="p-5">
                  <h3 className="text-lg font-semibold text-primary">{titulo}</h3>
                  <p className="mb-2 text-sm text-gray-600">{texto}</p>
                  <ul className="flex flex-col">
                    {enlaces
                      .filter((e) => !e.soloAdmin || esAdmin)
                      .map(({ to, titulo: etiqueta, texto: descripcion, solicitudes }) => (
                        <li key={to} className="border-t border-gray-100 first:border-0">
                          <Link to={to} className="group flex min-h-[44px] items-center justify-between gap-3 py-3">
                            <span>
                              <span className="block text-sm font-semibold text-gray-900">{etiqueta}</span>
                              <span className="block text-xs text-gray-600">{descripcion}</span>
                              {solicitudes && pendientes > 0 && (
                                <span className="mt-1 inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                                  {pendientes === 1 ? '1 por responder' : `${pendientes} por responder`}
                                  {noLeidas > 0 && ` · ${noLeidas} sin leer`}
                                </span>
                              )}
                            </span>
                            <ArrowRight size={16} aria-hidden="true" className="shrink-0 text-gray-800 transition-transform group-hover:translate-x-0.5" />
                          </Link>
                        </li>
                      ))}
                  </ul>
                </Card>
              ))}
            </ul>
          </nav>
        </section>

        {esAdmin && (
          <section aria-labelledby="estilo" className="flex flex-col gap-4 rounded-2xl bg-gray-100 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="estilo" className="text-lg font-semibold text-gray-900">
                Tu página, con el estilo de tu veterinaria
              </h2>
              <p className="text-sm text-gray-600">Personaliza el logo, los colores y la información que ven tus clientes.</p>
            </div>
            <Link to="/panel/marca" className={claseBoton({ variante: 'secundario' })}>
              Configurar estilo
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </section>
        )}
      </div>
    </>
  );
}
