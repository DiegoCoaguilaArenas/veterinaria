/**
 * Qué puede hacer cada rol de la plataforma (resumen informativo; la fuente de verdad son los `authorize(...)` de cada ruta del
 * backend). Las cuentas se crean al dar de alta una clínica (su administrador), desde «Equipo» (veterinarios), desde el registro
 * (clientes) y por invitación (superadministradores y editores).
 */
export const ROLES_PLATAFORMA_INFO = [
  {
    clave: 'SUPER_ADMIN',
    nombre: 'Administrador de la plataforma',
    alcance: 'Toda la plataforma',
    puede: 'Dar de alta y suspender clínicas, escribir su ficha informativa, gestionar banners y destacadas e invitar a otras personas. No ve los datos internos de ninguna clínica.',
  },
  {
    clave: 'EDITOR_CONTENIDO',
    nombre: 'Editor de contenido',
    alcance: 'La portada',
    puede: 'Gestionar los banners y las clínicas destacadas del inicio. No entra a ninguna clínica ni gestiona cuentas.',
  },
  {
    clave: 'ADMIN_CLINICA',
    nombre: 'Administrador de clínica',
    alcance: 'Solo su clínica',
    puede: 'Gestiona servicios, equipo, productos, pedidos, mascotas en adopción, recomendaciones (todas), horarios, citas y el estilo de la clínica.',
  },
  {
    clave: 'VETERINARIO',
    nombre: 'Veterinario',
    alcance: 'Solo su clínica',
    puede: 'Atiende solicitudes y su agenda, su horario e historia clínica, publica mascotas en adopción y escribe sus recomendaciones. Consulta productos y pedidos.',
  },
  {
    clave: 'CLIENTE',
    nombre: 'Cliente',
    alcance: 'Su cuenta',
    puede: 'Registra mascotas, pide citas, compra, pide adoptar, guarda favoritos y califica las citas que ya se completaron.',
  },
];

export const nombreRol = (rol) => ROLES_PLATAFORMA_INFO.find((r) => r.clave === rol)?.nombre ?? rol;

export default function PermisosPorRol() {
  return (
    <section aria-labelledby="titulo-permisos-rol" className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <h2 id="titulo-permisos-rol" className="border-b border-gray-100 px-5 py-4 font-marca text-lg font-semibold text-gray-900">
        Permisos por rol
      </h2>
      <ul className="divide-y divide-gray-100">
        {ROLES_PLATAFORMA_INFO.map((r) => (
          <li key={r.clave} className="grid gap-1 px-5 py-4 md:grid-cols-[14rem_9rem_minmax(0,1fr)] md:gap-4">
            <p className="font-semibold text-gray-900">{r.nombre}</p>
            <p className="text-sm text-gray-600">{r.alcance}</p>
            <p className="text-sm text-gray-800">{r.puede}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
