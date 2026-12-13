import { Link } from 'react-router-dom';
import { SECCIONES } from './CabeceraPlataforma';
import { useAuth } from '../../context/AuthContext';
import { rutaInicio } from '../../utils/roles';

/** Pie de la plataforma: marca, secciones y una línea de cierre (diseño «index principal»). */
export default function PiePlataforma({ ancho = 'mx-auto max-w-6xl px-4 sm:px-6' }) {
  const { usuario } = useAuth();
  const enlace = 'inline-flex min-h-[44px] items-center text-sm text-gray-600 hover:text-primary hover:underline sm:min-h-0';
  return (
    <footer className="mt-12 border-t border-gray-200 bg-white">
      <div className={`${ancho} grid gap-8 py-10 md:grid-cols-[1.4fr_1fr_1fr]`}>
        <div>
          <p className="font-marca text-xl font-semibold text-primary">Clinipet</p>
          <p className="mt-1 text-sm text-gray-600">Un mundo de cuidados para quienes hacen mejor el nuestro.</p>
          <p className="mt-3 text-xs text-gray-600">Hecho para personas que aman a sus mascotas.</p>
        </div>
        <nav aria-label="Explora">
          <p className="mb-2 text-sm font-semibold text-primary">Explora</p>
          <ul className="flex flex-col gap-1">
            {SECCIONES.map(({ to, etiqueta }) => (
              <li key={to}>
                <Link to={to} className="inline-flex min-h-[44px] items-center text-sm text-gray-600 hover:text-primary hover:underline sm:min-h-0">
                  {etiqueta}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <p className="mb-2 text-sm font-semibold text-primary">Tu cuenta</p>
          <ul className="flex flex-col gap-1">
            {usuario ? (
              <li>
                <Link to={rutaInicio(usuario)} className={enlace}>
                  Ir a mi cuenta
                </Link>
              </li>
            ) : (
              <>
                <li>
                  <Link to="/login" className={enlace}>
                    Iniciar sesión
                  </Link>
                </li>
                <li>
                  <Link to="/registro" className={enlace}>
                    Crear una cuenta
                  </Link>
                </li>
              </>
            )}
          </ul>
        </div>
      </div>
      <p className="border-t border-gray-200 px-4 py-4 text-center text-xs text-gray-600">Más tranquilidad para ti. Más bienestar para ellos.</p>
    </footer>
  );
}
