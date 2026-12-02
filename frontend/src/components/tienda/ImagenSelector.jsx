import { ImagePlus, Trash2, Undo2, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import Alert from '../ui/Alert';
import Button, { claseBoton } from '../ui/Button';
import ProductoImagen from './ProductoImagen';
import { ACEPTA_IMAGEN, formatoPeso, validarImagen } from '../../utils/imagenes';

/**
 * Elige UNA imagen con vista previa (no sube nada: devuelve el archivo al formulario, que la envía al guardar).
 *
 * Props:
 *  - `actual`: ruta relativa (`imagenUrl`) de la imagen ya guardada, o null.
 *  - `archivo` / `onElegir(archivo | null)`: archivo elegido y pendiente de subir.
 *  - `quitar` / `onQuitar(boolean)`: marca la imagen guardada para borrarla al guardar (deshacer con «Conservar imagen»).
 *  - `disabled`, `error` (texto del servidor sobre la imagen).
 */
export default function ImagenSelector({ actual = null, archivo = null, onElegir, quitar = false, onQuitar, disabled = false, error = null }) {
  const idEntrada = useId();
  const idAyuda = useId();
  const [vistaPrevia, setVistaPrevia] = useState(null);
  const [errorLocal, setErrorLocal] = useState(null);

  // La vista previa vive solo mientras ese archivo sea el elegido: se libera al cambiarlo y al desmontar.
  useEffect(() => {
    if (!archivo) {
      setVistaPrevia(null);
      return undefined;
    }
    const url = URL.createObjectURL(archivo);
    setVistaPrevia(url);
    return () => URL.revokeObjectURL(url);
  }, [archivo]);

  function alElegir(evento) {
    const elegido = evento.target.files?.[0];
    evento.target.value = ''; // permite volver a elegir el mismo archivo
    if (!elegido) return;
    const problema = validarImagen(elegido);
    setErrorLocal(problema);
    if (!problema) {
      onElegir(elegido);
      onQuitar?.(false);
    }
  }

  const hayImagen = Boolean(archivo) || (Boolean(actual) && !quitar);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-4">
        {vistaPrevia ? (
          <img src={vistaPrevia} alt="Vista previa de la imagen elegida" className="h-24 w-24 shrink-0 rounded-xl border border-gray-200 bg-gray-100 object-cover" />
        ) : (
          <ProductoImagen
            ruta={quitar ? null : actual}
            alt={actual && !quitar ? 'Imagen actual del producto' : ''}
            className="h-24 w-24 shrink-0 rounded-xl border border-gray-200"
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-gray-800">
            {archivo ? archivo.name : quitar ? 'Se quitará al guardar' : actual ? 'Imagen subida' : 'Sin imagen'}
          </p>
          {archivo && <p className="text-xs text-gray-600">{formatoPeso(archivo.size)} · se sube al guardar</p>}
          <p id={idAyuda} className="mt-1 text-xs text-gray-600">
            PNG, JPEG o WebP de hasta 1 MB. Se muestra a cualquier persona que vea tu tienda.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <input id={idEntrada} type="file" accept={ACEPTA_IMAGEN} aria-describedby={idAyuda} disabled={disabled} onChange={alElegir} className="peer sr-only" />
        <label
          htmlFor={idEntrada}
          className={`${claseBoton({ variante: 'secundario', tamano: 'sm' })} cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:cursor-not-allowed peer-disabled:opacity-60`}
        >
          <ImagePlus size={16} aria-hidden="true" />
          {hayImagen ? 'Cambiar imagen' : 'Elegir imagen'}
        </label>

        {archivo && (
          <Button
            tamano="sm"
            variante="fantasma"
            icono={X}
            disabled={disabled}
            onClick={() => {
              onElegir(null);
              setErrorLocal(null);
            }}
          >
            Descartar
          </Button>
        )}
        {!archivo && actual && !quitar && (
          <Button tamano="sm" variante="fantasma" icono={Trash2} disabled={disabled} onClick={() => onQuitar?.(true)}>
            Quitar imagen
          </Button>
        )}
        {!archivo && actual && quitar && (
          <Button tamano="sm" variante="fantasma" icono={Undo2} disabled={disabled} onClick={() => onQuitar?.(false)}>
            Conservar imagen
          </Button>
        )}
      </div>

      {errorLocal && <Alert tipo="error">{errorLocal}</Alert>}
      {error && <Alert tipo="error">{error}</Alert>}
    </div>
  );
}
