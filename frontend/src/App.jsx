import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { FavoritosProvider } from './context/FavoritosProvider';
import { ToastProvider } from './context/ToastProvider';
import AppRouter from './router/AppRouter';

// `v7_relativeSplatPath` adopta ya el comportamiento de React Router 7. `v7_startTransition` se deja en false
// A PROPÓSITO: con la transición, `navigate()` se aplicaría después de los cambios de estado de AuthContext y,
// al cerrar sesión, ProtectedRoute alcanzaría a redirigir a /login?volver=<página que se acaba de abandonar>.
// (Fijarlo en false también silencia el aviso de migración de la consola.)
const FLAGS_ROUTER = { v7_startTransition: false, v7_relativeSplatPath: true };

/** Proveedores globales: Router > Toasts > Sesión > Favoritas del cliente > Rutas. (TenantProvider lo monta cada layout.) */
export default function App() {
  return (
    <BrowserRouter future={FLAGS_ROUTER}>
      <ToastProvider>
        <AuthProvider>
          <FavoritosProvider>
            <AppRouter />
          </FavoritosProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
