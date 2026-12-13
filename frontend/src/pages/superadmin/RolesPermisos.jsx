import PestanasSuperadmin from '../../components/superadmin/PestanasSuperadmin';
import ResumenPanel from '../../components/panel/ResumenPanel';
import PageHeader from '../../components/ui/PageHeader';

/**
 * Qué puede hacer cada rol de la plataforma (resumen informativo del control de acceso por rol; la fuente de verdad son los
 * `authorize(...)` de cada ruta del backend). No hay gestión de usuarios aquí: las cuentas se crean al dar de alta una clínica
 * (su administrador), desde «Equipo» (veterinarios) y desde el registro (clientes).
 */
export const ROLES_PLATAFORMA = [
  {
    clave: 'SUPER_ADMIN',
    nombre: 'Administrador de la plataforma',
    alcance: 'Toda la plataforma',
    puede: 'Dar de alta clínicas con su administrador inicial, suspenderlas y reactivarlas. No ve los datos internos de ninguna clínica.',
  },
  {
    clave: 'ADMIN_CLINICA',
    nombre: 'Administrador de clínica',
    alcance: 'Solo su clínica',
    puede:
      'Gestiona servicios, equipo, productos, pedidos, mascotas en adopción, recomendaciones (todas), horarios de todos los veterinarios, citas y la marca de la clínica.',
  },
  {
    clave: 'VETERINARIO',
    nombre: 'Veterinario',
    alcance: 'Solo su clínica',
    puede:
      'Atiende solicitudes y su agenda, su propio horario, historia clínica de sus citas, publica y edita mascotas en adopción y escribe sus recomendaciones. Consulta productos y pedidos.',
  },
  {
    clave: 'CLIENTE',
    nombre: 'Cliente',
    alcance: 'Su cuenta',
    puede: 'Registra sus mascotas, pide y cancela citas, compra en la tienda, pide adoptar y guarda favoritos en cualquier clínica.',
  },
];

export default function RolesPermisos() {
  return (
    <>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">Administración general</p>
      <PageHeader titulo="Roles y permisos" descripcion="Qué puede hacer cada tipo de cuenta en Clinipet." />
      <PestanasSuperadmin />

      <ResumenPanel
        etiqueta="Resumen de roles"
        items={[
          { titulo: 'Roles de acceso', valor: ROLES_PLATAFORMA.length, nota: 'Con permisos ya definidos' },
          { titulo: 'Con alcance de clínica', valor: ROLES_PLATAFORMA.filter((r) => r.alcance === 'Solo su clínica').length, nota: 'Solo ven los datos de la suya' },
          { titulo: 'Con alcance global', valor: 1, nota: 'Administran la plataforma' },
        ]}
      />

      <section aria-labelledby="titulo-permisos-rol" className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <h2 id="titulo-permisos-rol" className="border-b border-gray-100 px-5 py-4 font-marca text-lg font-semibold text-gray-900">
          Permisos por rol
        </h2>
        <ul className="divide-y divide-gray-100">
          {ROLES_PLATAFORMA.map((r) => (
            <li key={r.clave} className="grid gap-1 px-5 py-4 md:grid-cols-[14rem_9rem_minmax(0,1fr)] md:gap-4">
              <p className="font-semibold text-gray-900">{r.nombre}</p>
              <p className="text-sm text-gray-600">{r.alcance}</p>
              <p className="text-sm text-gray-800">{r.puede}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
