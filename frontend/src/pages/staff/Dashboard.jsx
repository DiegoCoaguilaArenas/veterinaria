import { CalendarDays, ClipboardList, Inbox, ListChecks, Palette, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import Card from '../../components/ui/Card';
import PageHeader from '../../components/ui/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { useSolicitudes } from '../../context/SolicitudesProvider';
import { useTenant } from '../../context/TenantProvider';
import { ROLES } from '../../utils/roles';

const ACCESOS = [
  {
    to: '/panel/solicitudes',
    titulo: 'Solicitudes',
    texto: 'Responde a las citas que piden tus clientes: acéptalas o recházalas con un motivo.',
    icono: Inbox,
    solicitudes: true,
  },
  { to: '/panel/agenda', titulo: 'Agenda', texto: 'Consulta el calendario de citas y atiéndelas.', icono: CalendarDays },
  {
    to: '/panel/citas',
    titulo: 'Citas de la clínica',
    texto: 'Filtra todas las citas por estado, fecha y veterinario.',
    icono: ListChecks,
    soloAdmin: true,
  },
  { to: '/panel/servicios', titulo: 'Servicios', texto: 'Revisa el catálogo de servicios de la clínica.', icono: ClipboardList },
  {
    to: '/panel/equipo',
    titulo: 'Equipo',
    texto: 'Crea las cuentas de tus veterinarios y gestiona su acceso.',
    icono: Users,
    soloAdmin: true,
  },
  {
    to: '/panel/marca',
    titulo: 'Marca',
    texto: 'Cambia el nombre, el logo y los colores de tu clínica.',
    icono: Palette,
    soloAdmin: true,
  },
];

/** Inicio del panel: saludo y accesos rápidos según el rol (con el contador de solicitudes por responder). Sin datos inventados. */
export default function Dashboard() {
  const { usuario } = useAuth();
  const { clinica } = useTenant();
  const { pendientes, noLeidas } = useSolicitudes();
  const esAdmin = usuario?.rol === ROLES.ADMIN_CLINICA;
  const accesos = ACCESOS.filter((a) => !a.soloAdmin || esAdmin);

  return (
    <>
      <PageHeader
        titulo="Inicio"
        descripcion={`Hola, ${usuario?.nombre ?? ''}. Este es el panel de ${clinica?.nombre ?? 'tu clínica'}.`}
      />

      <div className="flex flex-col gap-6">
        <nav aria-label="Accesos rápidos">
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {accesos.map(({ to, titulo, texto, icono: Icono, solicitudes }) => (
              <Card as="li" key={to} padding={false} className="transition-shadow focus-within:shadow-md hover:shadow-md">
                <Link to={to} className="flex min-h-[44px] items-start gap-3 rounded-xl p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icono size={20} aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block font-semibold text-gray-900">{titulo}</span>
                    <span className="block text-sm text-gray-600">{texto}</span>
                    {solicitudes && pendientes > 0 && (
                      <span className="mt-1 inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                        {pendientes === 1 ? '1 por responder' : `${pendientes} por responder`}
                        {noLeidas > 0 && ` · ${noLeidas} sin leer`}
                      </span>
                    )}
                  </span>
                </Link>
              </Card>
            ))}
          </ul>
        </nav>
      </div>
    </>
  );
}
