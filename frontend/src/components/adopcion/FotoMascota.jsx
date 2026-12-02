import { PawPrint } from 'lucide-react';
import { useEffect, useState } from 'react';
import { urlDeImagen } from '../../utils/pedidos';

/**
 * Foto de una mascota en adopción (la ruta `url` es relativa a la API). Sin foto, con una ruta no admitida o si la carga falla
 * muestra un recuadro con una huella. Es decorativa por defecto (`alt=""`: el nombre ya está en el título). `className` da
 * el tamaño y la forma.
 */
export default function FotoMascota({ ruta, alt = '', className = '', iconoSize = 32, prioridad = false }) {
  const url = urlDeImagen(ruta);
  const [rota, setRota] = useState(false);
  useEffect(() => setRota(false), [url]);

  if (url && !rota) {
    return <img src={url} alt={alt} loading={prioridad ? 'eager' : 'lazy'} onError={() => setRota(true)} className={`bg-gray-100 object-cover ${className}`} />;
  }
  return (
    <span aria-hidden="true" className={`flex items-center justify-center bg-gray-100 text-gray-400 ${className}`}>
      <PawPrint size={iconoSize} />
    </span>
  );
}
