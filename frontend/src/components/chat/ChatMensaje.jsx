import { Link } from 'react-router-dom';
import Button, { claseBoton } from '../ui/Button';
import { esRutaInterna } from '../../utils/chat';

/*
 * Burbuja de un mensaje del chat.
 *
 * SEGURIDAD: `mensaje.texto` viene del servidor (y el del usuario, de un campo libre): se pinta SIEMPRE como
 * texto plano dentro de un `<p>`. Nunca `dangerouslySetInnerHTML`. Las acciones `{ etiqueta, ruta }` solo se
 * convierten en `<Link>` si la ruta es interna (`esRutaInterna`); cualquier otra se omite.
 *
 * Props:
 *  - mensaje:      `{ id, autor: 'usuario' | 'bot' | 'sistema', texto, acciones?, error? }` (ver `useChat`).
 *  - onAccion:     se llama al pulsar una acción (el widget cierra el panel en móvil).
 *  - reintentable: true muestra el botón «Reintentar» (solo en mensajes de sistema).
 *  - onReintentar: se llama al pulsar «Reintentar».
 */

const ESTILOS = {
  usuario: {
    fila: 'items-end',
    burbuja: 'rounded-br-sm bg-primary text-primary-foreground',
    autor: 'Tú: ',
  },
  bot: {
    fila: 'items-start',
    burbuja: 'rounded-bl-sm bg-gray-100 text-gray-900',
    autor: 'Asistente: ',
  },
  sistema: {
    fila: 'items-start',
    burbuja: 'border border-amber-300 bg-amber-50 text-amber-900',
    autor: 'Aviso: ',
  },
};

export default function ChatMensaje({ mensaje, onAccion, reintentable = false, onReintentar }) {
  const autor = Object.hasOwn(ESTILOS, mensaje.autor) ? mensaje.autor : 'bot';
  const estilo = ESTILOS[autor];
  // Solo se muestran las acciones con ruta interna segura; el resto se descarta en silencio.
  const acciones = (Array.isArray(mensaje.acciones) ? mensaje.acciones : []).filter(
    (accion) => typeof accion?.etiqueta === 'string' && esRutaInterna(accion.ruta),
  );

  return (
    <div className={`flex flex-col gap-1.5 ${estilo.fila}`} data-autor={autor}>
      <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${estilo.burbuja}`}>
        <span className="sr-only">{estilo.autor}</span>
        <p className="whitespace-pre-line break-words">{mensaje.texto}</p>
      </div>

      {acciones.length > 0 && (
        <div className="flex max-w-[85%] flex-wrap gap-2">
          {acciones.map((accion, i) => (
            <Link
              key={`${i}|${accion.ruta}`}
              to={accion.ruta}
              onClick={onAccion}
              className={claseBoton({ variante: 'secundario', tamano: 'sm' })}
            >
              {accion.etiqueta}
            </Link>
          ))}
        </div>
      )}

      {autor === 'sistema' && reintentable && (
        <Button variante="secundario" tamano="sm" onClick={onReintentar}>
          Reintentar
        </Button>
      )}
    </div>
  );
}
