import { useId } from 'react';
import { enmascararValor } from '../../utils/enmascarar';
import Button from './Button';
import Modal from './Modal';

// Etiquetas de contraseñas: aunque el llamador las marque `sensible`, su valor NUNCA se pinta.
const ETIQUETA_DE_CONTRASENA = /contrase[ñn]a|password|clave de acceso/i;
const TEXTO_OCULTO = 'Oculta por seguridad';
const TEXTO_SIN_VALOR = '—';

/** Texto o nodo que se muestra para una fila del resumen (aplica el enmascarado de los datos `sensible`). */
function valorVisible({ etiqueta, valor, sensible }) {
  if (!sensible) return valor === null || valor === undefined || valor === '' ? TEXTO_SIN_VALOR : valor;
  if (ETIQUETA_DE_CONTRASENA.test(String(etiqueta))) return TEXTO_OCULTO;
  // Un valor que no es texto/número (p. ej. un nodo React) lo prepara quien llama: se muestra tal cual.
  if (typeof valor !== 'string' && typeof valor !== 'number') return valor ?? TEXTO_SIN_VALOR;
  return enmascararValor(valor) || TEXTO_SIN_VALOR;
}

/**
 * Confirmación de una acción (eliminar, cancelar, suspender, enviar datos personales...).
 * Para el caso habitual `await confirmar({...})` usa el hook `useConfirmacion`, que monta este componente.
 *
 * Props:
 *  - abierto, titulo, onConfirmar, onCancelar
 *  - mensaje: texto principal (qué va a pasar).
 *  - resumen: `[{ etiqueta, valor, sensible? }]` — datos que se van a enviar, pintados como lista de definiciones
 *      (`<dl>`). Con `sensible: true` el valor se muestra enmascarado parcialmente (correo `c***@dominio.com`,
 *      teléfono `••••321`). Una fila cuya etiqueta sea «Contraseña»/«password» y esté marcada `sensible` nunca
 *      muestra su valor («Oculta por seguridad»). Las contraseñas NO se pasan como valor: usa un texto como
 *      `{ etiqueta: 'Contraseña', valor: 'Se cambiará tu contraseña' }` (sin `sensible`).
 *  - aviso: para qué se usarán los datos (texto pequeño bajo el resumen).
 *  - textoConfirmar ('Confirmar'), textoCancelar ('Volver').
 *  - peligro: botón rojo (acción destructiva).
 *  - rol: 'dialog' (por defecto) | 'alertdialog'. Usa 'alertdialog' en confirmaciones destructivas o que
 *      interrumpen y exigen decisión; los lectores de pantalla la anuncian con más urgencia.
 *  - cargando: deshabilita y muestra spinner en el botón de confirmar (el diálogo no se puede cerrar mientras tanto).
 *  - error: texto de un error de la acción (se anuncia con role="alert" y el diálogo queda abierto para reintentar).
 *  - children: contenido extra bajo el mensaje/resumen (p. ej. un campo de motivo).
 *
 * Accesibilidad: `aria-describedby` apunta al bloque descriptivo (mensaje + resumen + aviso); el foco inicial cae
 * en el botón de cancelar (la opción segura); Esc, el clic en el fondo y la X cancelan.
 */
export default function ConfirmDialog({
  abierto,
  titulo,
  mensaje,
  resumen,
  aviso,
  textoConfirmar = 'Confirmar',
  textoCancelar = 'Volver',
  peligro = false,
  rol = 'dialog',
  cargando = false,
  error,
  onConfirmar,
  onCancelar,
  children,
}) {
  const idDescripcion = useId();
  const filas = Array.isArray(resumen) ? resumen : [];
  const hayDescripcion = Boolean(mensaje) || filas.length > 0 || Boolean(aviso);

  return (
    <Modal
      abierto={abierto}
      titulo={titulo}
      tamano="sm"
      rol={rol}
      descripcionId={hayDescripcion ? idDescripcion : undefined}
      onCerrar={cargando ? undefined : onCancelar}
      cerrarAlClickFuera={!cargando}
      pie={
        <>
          <Button variante="secundario" onClick={onCancelar} disabled={cargando} data-autofocus>
            {textoCancelar}
          </Button>
          <Button variante={peligro ? 'peligro' : 'primario'} onClick={onConfirmar} cargando={cargando}>
            {textoConfirmar}
          </Button>
        </>
      }
    >
      {hayDescripcion && (
        <div id={idDescripcion} className="space-y-3">
          {mensaje && <p className="text-sm text-gray-700">{mensaje}</p>}
          {filas.length > 0 && (
            <dl className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-gray-50 text-sm">
              {filas.map((fila, i) => (
                <div key={`${i}-${String(fila.etiqueta)}`} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 px-3 py-2">
                  <dt className="text-gray-600">{fila.etiqueta}</dt>
                  <dd className="break-words font-medium text-gray-900">{valorVisible(fila)}</dd>
                </div>
              ))}
            </dl>
          )}
          {aviso && <p className="text-xs text-gray-600">{aviso}</p>}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}
      {children}
    </Modal>
  );
}
