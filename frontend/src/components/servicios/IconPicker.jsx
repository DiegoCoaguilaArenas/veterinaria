import { useRef } from 'react';
import ServicioIcon from '../ServicioIcon';

/**
 * Selector de icono de servicio: cuadrícula con `role="radiogroup"`.
 *
 * Props: iconos (array de nombres), valor (nombre seleccionado), onChange(nombre), etiqueta (nombre accesible
 * del grupo), invalido, y los atributos aria-* que inyecta `Field` (aria-describedby...).
 * Teclado (patrón WAI-ARIA de radio): una sola parada de Tab (el icono elegido); las flechas mueven
 * y seleccionan (con vuelta al otro extremo); Inicio y Fin saltan al primero y al último.
 */
export default function IconPicker({
  iconos = [],
  valor,
  onChange,
  etiqueta = 'Icono del servicio',
  invalido = false,
  id,
  ...aria
}) {
  const refs = useRef([]);
  // Si el valor actual no está en la lista, la parada de Tab cae en el primero.
  const indiceActivo = Math.max(0, iconos.indexOf(valor));

  function mover(indice) {
    const destino = (indice + iconos.length) % iconos.length;
    onChange?.(iconos[destino]);
    refs.current[destino]?.focus();
  }

  function onKeyDown(evento, indice) {
    switch (evento.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        evento.preventDefault();
        mover(indice + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        evento.preventDefault();
        mover(indice - 1);
        break;
      case 'Home':
        evento.preventDefault();
        mover(0);
        break;
      case 'End':
        evento.preventDefault();
        mover(iconos.length - 1);
        break;
      default:
    }
  }

  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={etiqueta}
      aria-invalid={invalido || undefined}
      className={`grid grid-cols-5 gap-2 rounded-lg border p-2 sm:grid-cols-6 ${
        invalido ? 'border-red-500' : 'border-gray-300'
      }`}
      {...aria}
    >
      {iconos.map((nombre, indice) => {
        const seleccionado = nombre === valor;
        return (
          <button
            key={nombre}
            ref={(el) => {
              refs.current[indice] = el;
            }}
            type="button"
            role="radio"
            aria-checked={seleccionado}
            aria-label={nombre}
            title={nombre}
            tabIndex={indice === indiceActivo ? 0 : -1}
            onClick={() => onChange?.(nombre)}
            onKeyDown={(e) => onKeyDown(e, indice)}
            className={`flex min-h-[44px] items-center justify-center rounded-lg border-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
              seleccionado
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-transparent text-gray-600 hover:bg-gray-100'
            }`}
          >
            <ServicioIcon nombre={nombre} size={22} />
          </button>
        );
      })}
    </div>
  );
}
