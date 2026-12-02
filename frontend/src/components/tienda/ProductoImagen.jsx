import { Package } from 'lucide-react';
import { useEffect, useState } from 'react';
import { urlDeImagen } from '../../utils/pedidos';

/**
 * Imagen de un producto (la ruta `imagenUrl` es relativa a la API). Sin imagen, con una ruta inválida o si la carga falla se
 * muestra un recuadro con un icono. Es decorativa por defecto (`alt=""`): el nombre del producto ya está en su título.
 * `className` da el tamaño y la forma.
 */
export default function ProductoImagen({ ruta, alt = '', className = '', iconoSize = 28 }) {
  const url = urlDeImagen(ruta);
  const [rota, setRota] = useState(false);
  useEffect(() => setRota(false), [url]);

  if (url && !rota) {
    return <img src={url} alt={alt} loading="lazy" onError={() => setRota(true)} className={`bg-gray-100 object-cover ${className}`} />;
  }
  return (
    <span aria-hidden="true" className={`flex items-center justify-center bg-gray-100 text-gray-400 ${className}`}>
      <Package size={iconoSize} />
    </span>
  );
}
