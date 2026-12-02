import { ArrowLeft, ArrowRight, ImagePlus, Star, Trash2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import Button, { claseBoton } from '../ui/Button';
import FotoMascota from './FotoMascota';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { extraerError } from '../../services/api';
import { eliminarFotoAdopcion, ordenarFotosAdopcion, subirFotoAdopcion } from '../../services/adopcionService';
import { conPortada, describirErrorAdopcion, MAX_FOTOS, moverFoto } from '../../utils/adopcion';
import { ACEPTA_IMAGEN, formatoPeso, mensajeErrorImagen, validarImagen } from '../../utils/imagenes';

let contador = 0;
const nuevaClave = () => `pendiente-${(contador += 1)}`;

/**
 * Galería de fotos de una mascota en adopción (máximo 4; la primera es la portada). Cada acción se aplica al instante:
 *  - Agregar: acepta varias, las sube DE UNA EN UNA con vista previa, barra de progreso y error por foto (una que falla no frena las demás).
 *  - Reordenar con botones ← → (aptos para móvil, sin arrastrar), «Hacer portada» y eliminar con confirmación.
 *  - Límite visible («2 de 4»); validación previa de tipo y tamaño solo por comodidad (el servidor revalida por el contenido).
 * Props: `mascota` ({ id, nombre, fotos: [{ id, orden, url }] }) y `onCambio(mascotaActualizada)` con la respuesta del servidor.
 * `confirmar` (opcional): la función de un `useConfirmacion` del padre; si la galería va dentro de un Modal, el padre debe pintar
 * su diálogo FUERA del Modal (no se anidan portales). Sin ella, la galería usa y pinta el suyo.
 */
export default function GaleriaUploader({ mascota, onCambio, confirmar: confirmarExterno }) {
  const idEntrada = useId();
  const idAyuda = useId();
  const propia = useConfirmacion();
  const confirmar = confirmarExterno ?? propia.confirmar;
  const fotos = mascota.fotos ?? [];
  const [pendientes, setPendientes] = useState([]); // [{ clave, archivo, vista, progreso, error }]
  const [error, setError] = useState(null); // aviso general de la galería
  const [ocupado, setOcupado] = useState(false); // reordenando o eliminando
  const subiendo = useRef(false);
  const montado = useRef(true);
  const vistas = useRef(new Set());

  useEffect(() => {
    montado.current = true;
    const liberar = vistas.current;
    return () => {
      montado.current = false;
      liberar.forEach((url) => URL.revokeObjectURL(url));
      liberar.clear();
    };
  }, []);

  const enCurso = pendientes.some((p) => p.error === null);
  const cupo = MAX_FOTOS - fotos.length - pendientes.length;
  const lleno = cupo <= 0;

  function liberarVista(url) {
    URL.revokeObjectURL(url);
    vistas.current.delete(url);
  }

  const actualizar = (clave, cambios) => montado.current && setPendientes((previo) => previo.map((p) => (p.clave === clave ? { ...p, ...cambios } : p)));
  const quitarPendiente = (clave) =>
    setPendientes((previo) => {
      const p = previo.find((x) => x.clave === clave);
      if (p) liberarVista(p.vista);
      return previo.filter((x) => x.clave !== clave);
    });

  async function subirTodas(nuevas) {
    if (subiendo.current) return;
    subiendo.current = true;
    for (const p of nuevas) {
      try {
        const actualizada = await subirFotoAdopcion(mascota.id, p.archivo, {
          onUploadProgress: (e) => {
            const total = e.total ?? 0;
            if (total > 0) actualizar(p.clave, { progreso: Math.min(100, Math.round((e.loaded / total) * 100)) });
          },
        });
        if (montado.current) {
          quitarPendiente(p.clave);
          onCambio?.(actualizada);
        }
      } catch (err) {
        actualizar(p.clave, { error: mensajeErrorImagen(extraerError(err)), progreso: null });
      }
    }
    subiendo.current = false;
  }

  function alElegir(evento) {
    const elegidos = Array.from(evento.target.files ?? []);
    evento.target.value = ''; // permite volver a elegir el mismo archivo
    if (elegidos.length === 0) return;
    setError(null);

    const avisos = [];
    const validos = [];
    for (const archivo of elegidos) {
      const problema = validarImagen(archivo);
      if (problema) avisos.push(`«${archivo.name}»: ${problema}`);
      else validos.push(archivo);
    }
    const admitidos = validos.slice(0, Math.max(0, cupo));
    if (validos.length > admitidos.length) avisos.push(`Solo caben ${MAX_FOTOS} fotos por mascota: ${validos.length - admitidos.length} no se agregaron.`);
    if (avisos.length > 0) setError(avisos.join(' '));

    const nuevas = admitidos.map((archivo) => {
      const vista = URL.createObjectURL(archivo);
      vistas.current.add(vista);
      return { clave: nuevaClave(), archivo, vista, progreso: 0, error: null };
    });
    if (nuevas.length === 0) return;
    setPendientes((previo) => [...previo, ...nuevas]);
    subirTodas(nuevas);
  }

  async function aplicar(accion) {
    setError(null);
    setOcupado(true);
    try {
      const actualizada = await accion();
      if (montado.current) onCambio?.(actualizada);
    } catch (err) {
      const e = extraerError(err);
      if (montado.current) setError(describirErrorAdopcion(e));
    } finally {
      if (montado.current) setOcupado(false);
    }
  }

  const reordenar = (ids) => aplicar(() => ordenarFotosAdopcion(mascota.id, ids));

  async function quitar(foto, indice) {
    const ok = await confirmar({
      titulo: 'Eliminar la foto',
      descripcion: indice === 0 && fotos.length > 1 ? 'Es la portada: la siguiente foto pasará a ser la portada. Esta acción no se puede deshacer.' : 'Se borrará la foto. Esta acción no se puede deshacer.',
      resumen: [
        { etiqueta: 'Mascota', valor: mascota.nombre },
        { etiqueta: 'Foto', valor: `${indice + 1} de ${fotos.length}` },
      ],
      textoConfirmar: 'Eliminar foto',
      variante: 'peligro',
    });
    if (!ok) return;
    await aplicar(() => eliminarFotoAdopcion(mascota.id, foto.id));
  }

  return (
    <section aria-label="Fotos de la mascota" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-gray-800">
          Fotos <span className="font-normal text-gray-600">({fotos.length} de {MAX_FOTOS})</span>
        </p>
        <div>
          <input id={idEntrada} type="file" multiple accept={ACEPTA_IMAGEN} aria-describedby={idAyuda} disabled={lleno || ocupado} onChange={alElegir} className="peer sr-only" />
          <label
            htmlFor={idEntrada}
            className={`${claseBoton({ variante: 'secundario', tamano: 'sm' })} cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:cursor-not-allowed peer-disabled:opacity-60`}
          >
            <ImagePlus size={16} aria-hidden="true" />
            Agregar fotos
          </label>
        </div>
      </div>
      <p id={idAyuda} className="text-xs text-gray-600">
        PNG, JPEG o WebP de hasta 1 MB cada una, máximo {MAX_FOTOS}. La primera es la portada que se ve en el catálogo.
        {lleno && ' Llegaste al máximo: elimina una para subir otra.'}
      </p>

      {error && <Alert tipo="error">{error}</Alert>}

      {fotos.length === 0 && pendientes.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-600">Aún no hay fotos. Una buena foto ayuda mucho a que encuentre hogar.</p>
      ) : (
        <ul aria-label="Fotos subidas" aria-busy={enCurso || ocupado} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {fotos.map((foto, i) => (
            <li key={foto.id} className="flex gap-3 rounded-xl border border-gray-200 bg-white p-2">
              <FotoMascota ruta={foto.url} alt={`Foto ${i + 1} de ${mascota.nombre}`} className="h-24 w-24 shrink-0 rounded-lg" iconoSize={24} />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-gray-900">Foto {i + 1}</p>
                  {i === 0 && <Badge tono="primario">Portada</Badge>}
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button tamano="sm" variante="secundario" icono={ArrowLeft} disabled={ocupado || i === 0} onClick={() => reordenar(moverFoto(fotos, i, -1))} aria-label={`Mover la foto ${i + 1} antes`} />
                  <Button tamano="sm" variante="secundario" icono={ArrowRight} disabled={ocupado || i === fotos.length - 1} onClick={() => reordenar(moverFoto(fotos, i, 1))} aria-label={`Mover la foto ${i + 1} después`} />
                  {i > 0 && (
                    <Button tamano="sm" variante="secundario" icono={Star} disabled={ocupado} onClick={() => reordenar(conPortada(fotos, foto.id))} aria-label={`Hacer portada la foto ${i + 1}`}>
                      Portada
                    </Button>
                  )}
                  <Button tamano="sm" variante="fantasma" icono={Trash2} disabled={ocupado} onClick={() => quitar(foto, i)} aria-label={`Eliminar la foto ${i + 1}`} className="text-red-700 hover:bg-red-50" />
                </div>
              </div>
            </li>
          ))}

          {pendientes.map((p) => (
            <li key={p.clave} className="flex gap-3 rounded-xl border border-dashed border-gray-300 bg-white p-2">
              <img src={p.vista} alt="" className="h-24 w-24 shrink-0 rounded-lg bg-gray-100 object-cover" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <p className="truncate text-sm font-medium text-gray-900">{p.archivo.name}</p>
                <p className="text-xs text-gray-600">{formatoPeso(p.archivo.size)}</p>
                {p.error === null ? (
                  <div className="flex items-center gap-2">
                    <div role="progressbar" aria-label={`Subiendo ${p.archivo.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.progreso ?? 0} className="h-2 flex-1 overflow-hidden rounded-full bg-gray-200">
                      <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${p.progreso ?? 0}%` }} />
                    </div>
                    <span className="w-10 text-right text-xs tabular-nums text-gray-700">{p.progreso ?? 0} %</span>
                  </div>
                ) : (
                  <>
                    <p role="alert" className="text-xs text-red-700">
                      {p.error}
                    </p>
                    <Button tamano="sm" variante="fantasma" icono={X} onClick={() => quitarPendiente(p.clave)}>
                      Descartar
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!confirmarExterno && propia.dialogo}
    </section>
  );
}
