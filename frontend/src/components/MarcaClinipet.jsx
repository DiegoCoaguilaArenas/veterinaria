import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';

/** Logotipo neutro de la plataforma (páginas sin clínica: buscador, cuenta, super admin, login): cruz verde y nombre. */
export default function MarcaClinipet({ to = '/', className = '' }) {
  return (
    <Link
      to={to}
      className={`inline-flex min-h-[44px] items-center gap-2.5 font-marca text-xl font-semibold text-primary ${className}`}
      aria-label="Clinipet, ir al inicio"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
        <Plus size={20} strokeWidth={3.25} aria-hidden="true" />
      </span>
      <span aria-hidden="true">Clinipet</span>
    </Link>
  );
}
