import { getIcon } from '../icons/iconRegistry';

/**
 * Único punto de uso de los iconos de servicio.
 * - `nombre`: nombreIcono del servicio (si es desconocido muestra PawPrint).
 * - `titulo`: si se indica, el icono se expone a lectores de pantalla; si no, es decorativo.
 * - El resto de props (color, strokeWidth, style...) pasan al icono de lucide.
 */
export default function ServicioIcon({ nombre, size = 20, className = '', titulo, ...resto }) {
  const Icono = getIcon(nombre);

  return (
    <Icono
      size={size}
      className={className}
      role={titulo ? 'img' : undefined}
      aria-label={titulo}
      aria-hidden={titulo ? undefined : true}
      {...resto}
    />
  );
}
