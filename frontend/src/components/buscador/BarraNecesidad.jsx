import { Search } from 'lucide-react';
import Button from '../ui/Button';
import Input from '../ui/Input';

const MAX_TEXTO = 200;

/**
 * Barra de búsqueda «por necesidad»: texto libre (máx. 200 caracteres) que se envía con Enter o con el botón.
 * Componente controlado: `valor` / `onCambio(texto)`; `onBuscar(texto)` al enviar.
 */
export default function BarraNecesidad({ valor, onCambio, onBuscar, maximo = MAX_TEXTO }) {
  const cercaDelLimite = valor.length >= maximo - 40;

  function enviar(evento) {
    evento.preventDefault();
    onBuscar(valor);
  }

  return (
    <form role="search" aria-label="Buscar por necesidad" onSubmit={enviar} noValidate className="flex flex-col gap-2">
      <label htmlFor="necesidad" className="text-lg font-semibold text-gray-900">
        ¿Qué necesita tu mascota?
      </label>
      <p id="necesidad-ayuda" className="text-sm text-gray-600">
        Cuéntalo con tus palabras: vacunas, mi perro se rasca, limpieza dental…
      </p>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            size={18}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500"
          />
          <Input
            id="necesidad"
            type="search"
            value={valor}
            maxLength={maximo}
            autoComplete="off"
            enterKeyHint="search"
            aria-describedby={cercaDelLimite ? 'necesidad-ayuda necesidad-contador' : 'necesidad-ayuda'}
            onChange={(e) => onCambio(e.target.value)}
            className="pl-10"
          />
        </div>
        <Button type="submit" icono={Search}>
          Buscar
        </Button>
      </div>
      {cercaDelLimite && (
        <p id="necesidad-contador" className="text-right text-xs text-gray-600">
          {valor.length} de {maximo} caracteres
        </p>
      )}
    </form>
  );
}
