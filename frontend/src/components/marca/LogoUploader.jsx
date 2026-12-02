import { ImagePlus, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import Alert from '../ui/Alert';
import Button, { claseBoton } from '../ui/Button';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useMutation } from '../../hooks/useMutation';
import { eliminarLogo, subirLogo } from '../../services/clinicaService';
import { logoDeClinica } from '../../utils/tema';

export const TIPOS_LOGO = ['image/png', 'image/jpeg', 'image/webp'];
export const TAMANO_MAXIMO_LOGO = 1024 * 1024; // 1 MiB, igual que el servidor

const formatoPeso = (bytes) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Validación previa SOLO por comodidad (evita subir de balde): el servidor valida por el contenido del archivo. */
function validarArchivo(archivo) {
  if (!TIPOS_LOGO.includes(archivo.type)) return 'Formato no admitido. Usa una imagen PNG, JPEG o WebP.';
  if (archivo.size === 0) return 'El archivo está vacío. Elige otra imagen.';
  if (archivo.size > TAMANO_MAXIMO_LOGO) {
    return `La imagen pesa ${formatoPeso(archivo.size)} y el máximo es 1 MB. Reduce su tamaño e inténtalo de nuevo.`;
  }
  return null;
}

/** Mensaje legible de los errores del backend al subir o quitar el logo. */
function mensajeDeError(error) {
  if (error.codigo === 'ARCHIVO_DEMASIADO_GRANDE' || error.status === 413) {
    return 'La imagen supera el máximo de 1 MB. Reduce su tamaño e inténtalo de nuevo.';
  }
  if (error.codigo === 'TIPO_ARCHIVO_NO_PERMITIDO' || error.status === 415) {
    return 'El servidor no aceptó el formato. Usa una imagen PNG, JPEG o WebP.';
  }
  if (error.codigo === 'ARCHIVO_REQUERIDO') return 'Elige una imagen antes de subir.';
  return error.mensaje;
}

/**
 * Subida, reemplazo y eliminación del logo de la clínica (archivo). Subir o eliminar pide confirmación.
 * El archivo subido tiene prioridad sobre la URL del logo.
 * Props: `clinica` (ClinicaMia: `logoArchivoUrl`, `logoUrl`, `nombre`), `onCambio(clinicaActualizada)`.
 */
export default function LogoUploader({ clinica, onCambio }) {
  const idEntrada = useId();
  const idAyuda = useId();
  const { confirmar, dialogo } = useConfirmacion();
  const [archivo, setArchivo] = useState(null);
  const [vistaPrevia, setVistaPrevia] = useState(null);
  const [errorLocal, setErrorLocal] = useState(null);
  const [progreso, setProgreso] = useState(null);
  const controlador = useRef(null);

  const tieneArchivoSubido = Boolean(clinica?.logoArchivoUrl);
  const logoActual = logoDeClinica(clinica);

  // La vista previa del archivo elegido vive solo mientras ese archivo sea el elegido: se libera al cambiarlo y al desmontar.
  useEffect(() => {
    if (!archivo) {
      setVistaPrevia(null);
      return undefined;
    }
    const url = URL.createObjectURL(archivo);
    setVistaPrevia(url);
    return () => URL.revokeObjectURL(url);
  }, [archivo]);

  useEffect(() => () => controlador.current?.abort(), []);

  const subida = useMutation(
    (elegido) => {
      controlador.current = new AbortController();
      return subirLogo(elegido, {
        signal: controlador.current.signal,
        onUploadProgress: (evento) => {
          const total = evento.total ?? 0;
          if (total > 0) setProgreso(Math.min(100, Math.round((evento.loaded / total) * 100)));
          else if (typeof evento.progress === 'number') setProgreso(Math.round(evento.progress * 100));
        },
      });
    },
    {
      mensajeExito: 'Logo actualizado.',
      onExito: (actualizada) => {
        setArchivo(null);
        onCambio?.(actualizada);
      },
    },
  );
  const borrado = useMutation(eliminarLogo, {
    mensajeExito: 'Logo eliminado.',
    onExito: (actualizada) => onCambio?.(actualizada),
  });

  const ocupado = subida.enviando || borrado.enviando;
  const errorServidor = subida.error ?? borrado.error;

  function alElegir(evento) {
    const elegido = evento.target.files?.[0];
    evento.target.value = ''; // permite volver a elegir el mismo archivo
    if (!elegido) return;
    subida.limpiar();
    borrado.limpiar();
    const problema = validarArchivo(elegido);
    setErrorLocal(problema);
    setArchivo(problema ? null : elegido);
  }

  function descartar() {
    setArchivo(null);
    setErrorLocal(null);
  }

  async function subir() {
    if (!archivo) return;
    const ok = await confirmar({
      titulo: tieneArchivoSubido ? 'Reemplazar el logo' : 'Subir el logo',
      descripcion: tieneArchivoSubido
        ? 'El logo actual se reemplazará por la imagen nueva. Esta acción no se puede deshacer.'
        : 'La imagen se mostrará como logo en tu página pública y en el panel.',
      resumen: [
        { etiqueta: 'Archivo', valor: archivo.name },
        { etiqueta: 'Tamaño', valor: formatoPeso(archivo.size) },
      ],
      aviso: 'El logo es visible para cualquier persona que abra la página de tu clínica.',
      textoConfirmar: tieneArchivoSubido ? 'Reemplazar logo' : 'Subir logo',
    });
    if (!ok) return;
    setProgreso(0);
    await subida.ejecutar(archivo);
    setProgreso(null);
  }

  async function quitar() {
    const ok = await confirmar({
      titulo: 'Eliminar el logo',
      descripcion: 'Se borrará el archivo del logo. Después se mostrará la URL del logo, si tienes una, o las iniciales de tu clínica.',
      textoConfirmar: 'Eliminar logo',
      variante: 'peligro',
    });
    if (!ok) return;
    await borrado.ejecutar();
  }

  const imagen = vistaPrevia ?? logoActual;
  const iniciales =
    String(clinica?.nombre ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('') || '?';

  return (
    <section aria-label="Logo de la clínica" className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-start gap-4">
        {imagen ? (
          <img
            src={imagen}
            alt={vistaPrevia ? 'Vista previa del archivo elegido' : `Logo actual de ${clinica?.nombre ?? 'la clínica'}`}
            className="h-20 w-20 shrink-0 rounded-xl border border-gray-200 bg-white object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-dashed border-gray-300 bg-gray-50 text-xl font-bold text-gray-700"
          >
            {iniciales}
          </span>
        )}

        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-gray-800">
            {archivo ? archivo.name : tieneArchivoSubido ? 'Logo subido' : logoActual ? 'Logo desde una URL' : 'Sin logo'}
          </p>
          <p id={idAyuda} className="mt-1 text-xs text-gray-600">
            PNG, JPEG o WebP de hasta 1 MB. Un archivo subido tiene prioridad sobre la URL del logo.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          id={idEntrada}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-describedby={idAyuda}
          disabled={ocupado}
          onChange={alElegir}
          className="peer sr-only"
        />
        <label
          htmlFor={idEntrada}
          className={`${claseBoton({ variante: 'secundario', tamano: 'sm' })} cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:cursor-not-allowed peer-disabled:opacity-60`}
        >
          <ImagePlus size={16} aria-hidden="true" />
          {archivo || tieneArchivoSubido ? 'Cambiar imagen' : 'Elegir imagen'}
        </label>

        {archivo && (
          <>
            <Button tamano="sm" icono={Upload} cargando={subida.enviando} disabled={borrado.enviando} onClick={subir}>
              {tieneArchivoSubido ? 'Reemplazar logo' : 'Subir logo'}
            </Button>
            <Button tamano="sm" variante="fantasma" icono={X} disabled={ocupado} onClick={descartar}>
              Descartar
            </Button>
          </>
        )}

        {!archivo && tieneArchivoSubido && (
          <Button tamano="sm" variante="fantasma" icono={Trash2} cargando={borrado.enviando} disabled={subida.enviando} onClick={quitar}>
            Eliminar logo
          </Button>
        )}
      </div>

      {progreso !== null && (
        <div className="flex items-center gap-3">
          <div
            role="progressbar"
            aria-label="Progreso de la subida del logo"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progreso}
            className="h-2 flex-1 overflow-hidden rounded-full bg-gray-200"
          >
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progreso}%` }} />
          </div>
          <span className="w-10 text-right text-xs tabular-nums text-gray-700">{progreso} %</span>
        </div>
      )}

      {errorLocal && <Alert tipo="error">{errorLocal}</Alert>}
      {errorServidor && <Alert tipo="error">{mensajeDeError(errorServidor)}</Alert>}

      {dialogo}
    </section>
  );
}
