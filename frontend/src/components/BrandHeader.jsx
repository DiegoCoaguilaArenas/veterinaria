import { useEffect, useState } from 'react';
import { useTenant } from '../context/TenantProvider';
import { ANCHO_CLINICA } from '../utils/plantillas';
import { logoDeClinica } from '../utils/tema';

function iniciales(nombre = '') {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((palabra) => palabra[0].toUpperCase())
    .join('');
}

/**
 * Cabecera de marca blanca: logo de la clínica (o sus iniciales) sobre el color primario.
 * `children` (opcional) se pinta a la derecha: enlaces de cuenta, etc. El nombre NO es un <h1>:
 * cada página tiene el suyo (PageHeader).
 */
export default function BrandHeader({ children }) {
  const { clinica } = useTenant();
  const nombre = clinica?.nombre ?? 'Clinipet';
  const logo = logoDeClinica(clinica);
  const [logoRoto, setLogoRoto] = useState(false);

  // Si cambia el logo (otra clínica o marca actualizada), se vuelve a intentar cargarlo.
  useEffect(() => setLogoRoto(false), [logo]);

  return (
    <header className="bg-primary text-primary-foreground">
      <div className={`${ANCHO_CLINICA} flex items-center gap-3 py-3`}>
        {logo && !logoRoto ? (
          <img
            src={logo}
            alt={`Logo de ${nombre}`}
            onError={() => setLogoRoto(true)}
            className="h-10 w-10 rounded-xl bg-white object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-foreground/20 text-sm font-bold"
          >
            {iniciales(nombre)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-marca text-base font-semibold leading-tight">{nombre}</p>
          {clinica?.direccion && <p className="truncate text-xs opacity-80">{clinica.direccion}</p>}
        </div>
        {children}
      </div>
    </header>
  );
}
