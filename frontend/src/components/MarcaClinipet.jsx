import { PawPrint } from 'lucide-react';
import { Link } from 'react-router-dom';

/** Logotipo neutro de la plataforma (páginas sin clínica: buscador, cuenta, super admin, login). */
export default function MarcaClinipet({ to = '/', className = '' }) {
  return (
    <Link
      to={to}
      className={`inline-flex min-h-[44px] items-center gap-2 text-lg font-bold text-gray-900 ${className}`}
      aria-label="Clinipet, ir al inicio"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <PawPrint size={18} aria-hidden="true" />
      </span>
      <span aria-hidden="true">Clinipet</span>
    </Link>
  );
}
