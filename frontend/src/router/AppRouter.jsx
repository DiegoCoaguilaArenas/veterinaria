import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import Spinner from '../components/ui/Spinner';
import AuthLayout from '../layouts/AuthLayout';
import ClienteLayout from '../layouts/ClienteLayout';
import ClinicaLayout from '../layouts/ClinicaLayout';
import PublicLayout from '../layouts/PublicLayout';
import StaffLayout from '../layouts/StaffLayout';
import SuperAdminLayout from '../layouts/SuperAdminLayout';
import { ROLES, ROLES_PLATAFORMA } from '../utils/roles';
import ProtectedRoute from './ProtectedRoute';
import SoloInvitados from './SoloInvitados';

/*
 * Mapa de rutas de la aplicación (docs/PLAN_FRONTEND.md, sección 2). Solo se edita aquí.
 * Las páginas se cargan con React.lazy: cada una es su propio chunk (FullCalendar solo viaja con Agenda).
 * Los layouts son estáticos y tienen su propio <Suspense> alrededor del <Outlet />.
 */

const Inicio = lazy(() => import('../pages/publico/Inicio'));
const BuscadorClinicas = lazy(() => import('../pages/publico/BuscadorClinicas'));
const Consejos = lazy(() => import('../pages/publico/Consejos'));
const Tienda = lazy(() => import('../pages/publico/Tienda'));
const DetalleProducto = lazy(() => import('../pages/publico/DetalleProducto'));
const FichaClinica = lazy(() => import('../pages/publico/FichaClinica'));
const Adopcion = lazy(() => import('../pages/publico/Adopcion'));
const DetalleAdopcion = lazy(() => import('../pages/publico/DetalleAdopcion'));
const Login = lazy(() => import('../pages/auth/Login'));
const Registro = lazy(() => import('../pages/auth/Registro'));
const ReservaWizard = lazy(() => import('../pages/cliente/ReservaWizard'));
const ResumenCuenta = lazy(() => import('../pages/cliente/ResumenCuenta'));
const MisCitas = lazy(() => import('../pages/cliente/MisCitas'));
const MisMascotas = lazy(() => import('../pages/cliente/MisMascotas'));
const MisPedidos = lazy(() => import('../pages/cliente/MisPedidos'));
const MisSolicitudesAdopcion = lazy(() => import('../pages/cliente/MisSolicitudesAdopcion'));
const MisFavoritos = lazy(() => import('../pages/cliente/MisFavoritos'));
const HistorialMascota = lazy(() => import('../pages/cliente/HistorialMascota'));
const CambiarPassword = lazy(() => import('../pages/comun/CambiarPassword'));
const Dashboard = lazy(() => import('../pages/staff/Dashboard'));
const Agenda = lazy(() => import('../pages/staff/Agenda'));
const Horario = lazy(() => import('../pages/staff/Horario'));
const Recomendaciones = lazy(() => import('../pages/staff/Recomendaciones'));
const RecomendacionFormulario = lazy(() => import('../pages/staff/RecomendacionFormulario'));
const Solicitudes = lazy(() => import('../pages/staff/Solicitudes'));
const CitasClinica = lazy(() => import('../pages/staff/CitasClinica'));
const Servicios = lazy(() => import('../pages/staff/Servicios'));
const Productos = lazy(() => import('../pages/staff/Productos'));
const ProductoFormulario = lazy(() => import('../pages/staff/ProductoFormulario'));
const Pedidos = lazy(() => import('../pages/staff/Pedidos'));
const Adopciones = lazy(() => import('../pages/staff/Adopciones'));
const AdopcionFormulario = lazy(() => import('../pages/staff/AdopcionFormulario'));
const SolicitudesAdopcion = lazy(() => import('../pages/staff/SolicitudesAdopcion'));
const Equipo = lazy(() => import('../pages/staff/Equipo'));
const Marca = lazy(() => import('../pages/staff/Marca'));
const Clinicas = lazy(() => import('../pages/superadmin/Clinicas'));
const Destacados = lazy(() => import('../pages/superadmin/Destacados'));
const FichaInformativa = lazy(() => import('../pages/superadmin/FichaInformativa'));
const Banners = lazy(() => import('../pages/superadmin/Banners'));
const Usuarios = lazy(() => import('../pages/superadmin/Usuarios'));
const Invitacion = lazy(() => import('../pages/auth/Invitacion'));
const NoAutorizado = lazy(() => import('../pages/errores/NoAutorizado'));
const NoEncontrado = lazy(() => import('../pages/errores/NoEncontrado'));

const { SUPER_ADMIN, ADMIN_CLINICA, VETERINARIO, CLIENTE } = ROLES;

const pantallaDeCarga = (
  <div className="flex min-h-screen items-center justify-center">
    <Spinner size="lg" />
  </div>
);

export default function AppRouter() {
  return (
    <Suspense fallback={pantallaDeCarga}>
      <Routes>
        {/* Público y errores (tema neutro) */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Inicio />} />
          <Route path="/clinicas" element={<BuscadorClinicas />} />
          <Route path="/consejos" element={<Consejos />} />
          <Route path="/tienda" element={<Tienda />} />
          <Route path="/tienda/:id" element={<DetalleProducto />} />
          <Route path="/adopcion" element={<Adopcion />} />
          <Route path="/adopcion/:id" element={<DetalleAdopcion />} />
          <Route path="/403" element={<NoAutorizado />} />
          <Route path="*" element={<NoEncontrado />} />
        </Route>

        {/* Login y registro (solo sin sesión) */}
        <Route
          element={
            <SoloInvitados>
              <AuthLayout />
            </SoloInvitados>
          }
        >
          <Route path="/login" element={<Login />} />
          <Route path="/registro" element={<Registro />} />
        </Route>

        {/* Invitación a la plataforma: pública (el enlace es la credencial), con o sin sesión */}
        <Route element={<AuthLayout />}>
          <Route path="/invitacion/:token" element={<Invitacion />} />
        </Route>

        {/* Clínica: la marca sale del slug de la URL */}
        <Route path="/c/:slug" element={<ClinicaLayout />}>
          <Route index element={<FichaClinica pestana="info" />} />
          <Route path="tienda" element={<FichaClinica pestana="tienda" />} />
          <Route path="adopcion" element={<FichaClinica pestana="adopcion" />} />
          <Route path="consejos" element={<FichaClinica pestana="consejos" />} />
          <Route
            path="reservar"
            element={
              <ProtectedRoute roles={[CLIENTE]}>
                <ReservaWizard />
              </ProtectedRoute>
            }
          />
        </Route>

        {/* Cuenta del cliente (tema neutro) */}
        <Route
          path="/cuenta"
          element={
            <ProtectedRoute roles={[CLIENTE]}>
              <ClienteLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<ResumenCuenta />} />
          <Route path="citas" element={<MisCitas />} />
          <Route path="pedidos" element={<MisPedidos />} />
          <Route path="adopciones" element={<MisSolicitudesAdopcion />} />
          <Route path="favoritos" element={<MisFavoritos />} />
          <Route path="mascotas" element={<MisMascotas />} />
          <Route path="mascotas/:id/historial" element={<HistorialMascota />} />
          <Route path="password" element={<CambiarPassword />} />
        </Route>

        {/* Panel del personal: la marca sale del JWT (GET /clinicas/mia) */}
        <Route
          path="/panel"
          element={
            <ProtectedRoute roles={[ADMIN_CLINICA, VETERINARIO]}>
              <StaffLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="agenda" element={<Agenda />} />
          {/* Horario de atención: cada veterinario el suyo, el administrador el de cualquiera de su clínica */}
          <Route path="horario" element={<Horario />} />
          {/* Recomendaciones por especie: todo el personal las ve y escribe (editar/borrar lo decide el servidor) */}
          <Route path="recomendaciones" element={<Recomendaciones />} />
          <Route path="recomendaciones/nueva" element={<RecomendacionFormulario />} />
          <Route path="recomendaciones/:id/editar" element={<RecomendacionFormulario />} />
          {/* Bandeja de solicitudes de reserva: ADMIN_CLINICA y VETERINARIO (el layout ya lo restringe; el guard lo deja explícito) */}
          <Route
            path="solicitudes"
            element={
              <ProtectedRoute roles={[ADMIN_CLINICA, VETERINARIO]}>
                <Solicitudes />
              </ProtectedRoute>
            }
          />
          <Route
            path="citas"
            element={
              <ProtectedRoute roles={[ADMIN_CLINICA]}>
                <CitasClinica />
              </ProtectedRoute>
            }
          />
          <Route path="servicios" element={<Servicios />} />
          {/* Tienda: ADMIN_CLINICA gestiona; VETERINARIO solo consulta (la página decide qué muestra) */}
          <Route
            path="productos"
            element={
              <ProtectedRoute roles={[ADMIN_CLINICA, VETERINARIO]}>
                <Productos />
              </ProtectedRoute>
            }
          />
          <Route
            path="productos/nuevo"
            element={
              <ProtectedRoute roles={[ADMIN_CLINICA]}>
                <ProductoFormulario />
              </ProtectedRoute>
            }
          />
          <Route
            path="productos/:id/editar"
            element={
              <ProtectedRoute roles={[ADMIN_CLINICA]}>
                <ProductoFormulario />
              </ProtectedRoute>
            }
          />
          <Route
            path="pedidos"
            element={
              <ProtectedRoute roles={[ADMIN_CLINICA, VETERINARIO]}>
                <Pedidos />
              </ProtectedRoute>
            }
          />
          {/* Adopción: ADMIN_CLINICA y VETERINARIO publican y atienden las solicitudes (D4) */}
          <Route
            path="adopciones"
            element={
              <ProtectedRoute roles={[ADMIN_CLINICA, VETERINARIO]}>
                <Adopciones />
              </ProtectedRoute>
            }
          />
          <Route
            path="adopciones/nueva"
            element={
              <ProtectedRoute roles={[ADMIN_CLINICA, VETERINARIO]}>
                <AdopcionFormulario />
              </ProtectedRoute>
            }
          />
          <Route
            path="adopciones/:id/editar"
            element={
              <ProtectedRoute roles={[ADMIN_CLINICA, VETERINARIO]}>
                <AdopcionFormulario />
              </ProtectedRoute>
            }
          />
          <Route
            path="solicitudes-adopcion"
            element={
              <ProtectedRoute roles={[ADMIN_CLINICA, VETERINARIO]}>
                <SolicitudesAdopcion />
              </ProtectedRoute>
            }
          />
          <Route
            path="equipo"
            element={
              <ProtectedRoute roles={[ADMIN_CLINICA]}>
                <Equipo />
              </ProtectedRoute>
            }
          />
          <Route
            path="marca"
            element={
              <ProtectedRoute roles={[ADMIN_CLINICA]}>
                <Marca />
              </ProtectedRoute>
            }
          />
          {/* Todo el personal (el layout ya restringe a ADMIN_CLINICA y VETERINARIO) */}
          <Route path="password" element={<CambiarPassword />} />
        </Route>

        {/* Super administrador (tema neutro) */}
        <Route
          path="/superadmin"
          element={
            <ProtectedRoute roles={ROLES_PLATAFORMA}>
              <SuperAdminLayout />
            </ProtectedRoute>
          }
        >
          {/* El editor de contenido solo entra a destacados y banners */}
          <Route
            path="clinicas"
            element={
              <ProtectedRoute roles={[SUPER_ADMIN]}>
                <Clinicas />
              </ProtectedRoute>
            }
          />
          <Route
            path="ficha"
            element={
              <ProtectedRoute roles={[SUPER_ADMIN]}>
                <FichaInformativa />
              </ProtectedRoute>
            }
          />
          <Route
            path="usuarios"
            element={
              <ProtectedRoute roles={[SUPER_ADMIN]}>
                <Usuarios />
              </ProtectedRoute>
            }
          />
          <Route path="destacados" element={<Destacados />} />
          <Route path="banners" element={<Banners />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
