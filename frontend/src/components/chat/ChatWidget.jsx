import { useEffect, useId, useRef, useState } from 'react';
import { MessageCircle, RefreshCw, Send, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useChat } from '../../hooks/useChat';
import { MAX_TEXTO_CHAT } from '../../utils/chat';
import Button from '../ui/Button';
import ChatMensaje from './ChatMensaje';

/*
 * Asistente de chat flotante (docs/PLAN_CHATBOT.md, §8).
 *
 *   <ChatWidget />                        // cuenta del cliente y panel del personal
 *   <ChatWidget clinicaSlug="mi-clinica" /> // página de una clínica (`/c/:slug`)
 *
 * - No pinta nada sin sesión (`usuario`).
 * - La conexión es perezosa: el socket se abre la primera vez que se abre el panel (`useChat({ activo })`).
 * - Marca blanca: solo usa `bg-primary`, `text-primary-foreground` y `ring-primary` (los define TenantProvider).
 * - Todo texto se pinta como texto plano (ver ChatMensaje).
 */

const ESTADOS = {
  conectando: { etiqueta: 'Conectando…', clase: 'bg-gray-100 text-gray-800', punto: 'bg-gray-500' },
  conectado: { etiqueta: 'Conectado', clase: 'bg-green-100 text-green-900', punto: 'bg-green-600' },
  reconectando: { etiqueta: 'Reconectando…', clase: 'bg-amber-100 text-amber-900', punto: 'bg-amber-600' },
  respaldo: { etiqueta: 'Modo de respaldo', clase: 'bg-blue-100 text-blue-900', punto: 'bg-blue-600' },
  sin_conexion: { etiqueta: 'Sin conexión', clase: 'bg-red-100 text-red-900', punto: 'bg-red-600' },
};

const DESCRIPCION_ESTADO = {
  respaldo: 'Sin conexión en tiempo real: tus mensajes se envían de forma normal.',
};

const CONSULTA_ESCRITORIO = '(min-width: 640px)';

function InsigniaEstado({ estado }) {
  const { etiqueta, clase, punto } = ESTADOS[estado] ?? ESTADOS.sin_conexion;
  return (
    <span
      role="status"
      data-estado={estado}
      title={DESCRIPCION_ESTADO[estado]}
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${clase}`}
    >
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${punto}`} />
      {etiqueta}
    </span>
  );
}

export default function ChatWidget({ clinicaSlug }) {
  const { usuario } = useAuth();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const { estado, mensajes, escribiendo, enviando, sugerencias, enviar, reintentar, reconectar } = useChat({
    clinicaSlug,
    activo: abierto,
  });

  const idPanel = useId();
  const idTitulo = useId();
  const idContador = useId();
  const botonRef = useRef(null);
  const campoRef = useRef(null);
  const listaRef = useRef(null);

  // Al abrir el panel, el foco va al campo de texto.
  useEffect(() => {
    if (abierto) campoRef.current?.focus();
  }, [abierto]);

  // Siempre se ve lo último: mensajes nuevos, indicador de escritura o reapertura del panel.
  useEffect(() => {
    const lista = listaRef.current;
    if (abierto && lista) lista.scrollTop = lista.scrollHeight;
  }, [abierto, mensajes, escribiendo]);

  if (!usuario) return null;

  const cerrar = () => {
    setAbierto(false);
    botonRef.current?.focus();
  };

  const enviarTexto = (contenido) => {
    if (enviar(contenido)) {
      setTexto('');
      return true;
    }
    return false;
  };

  const alAccion = () => {
    // En móvil el panel ocupa toda la pantalla: se cierra para ver la página de destino.
    if (!window.matchMedia(CONSULTA_ESCRITORIO).matches) cerrar();
  };

  const alTeclear = (evento) => {
    if (evento.key === 'Enter' && !evento.shiftKey && !evento.nativeEvent.isComposing) {
      evento.preventDefault();
      enviarTexto(texto);
    }
  };

  const vacio = texto.trim().length === 0;
  const hayRespaldoOSinConexion = estado === 'sin_conexion' || estado === 'respaldo';

  return (
    <>
      <button
        ref={botonRef}
        type="button"
        onClick={() => (abierto ? cerrar() : setAbierto(true))}
        aria-expanded={abierto}
        aria-controls={idPanel}
        aria-label={abierto ? 'Cerrar asistente' : 'Abrir asistente'}
        className="fixed right-4 bottom-20 md:bottom-6 md:right-6 z-40 inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full bg-primary px-4 text-primary-foreground shadow-lg hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {abierto ? <X size={22} aria-hidden="true" /> : <MessageCircle size={22} aria-hidden="true" />}
        <span aria-hidden="true" className="hidden text-sm font-medium sm:inline">
          Asistente
        </span>
      </button>

      {abierto && (
        <div
          id={idPanel}
          role="dialog"
          aria-labelledby={idTitulo}
          tabIndex={-1}
          onKeyDown={(evento) => {
            if (evento.key === 'Escape') {
              evento.stopPropagation();
              cerrar();
            }
          }}
          className="fixed inset-0 z-50 flex flex-col bg-white focus:outline-none sm:inset-auto sm:bottom-24 sm:right-6 sm:h-[32rem] sm:w-96 sm:overflow-hidden sm:rounded-2xl sm:border sm:border-gray-200 sm:shadow-2xl"
        >
          <header className="flex items-center justify-between gap-2 border-b border-gray-200 px-4 py-2">
            <div className="flex min-w-0 flex-col items-start gap-1">
              <h2 id={idTitulo} className="text-sm font-semibold text-gray-900">
                Asistente de Clinipet
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <InsigniaEstado estado={estado} />
                {hayRespaldoOSinConexion && (
                  <button
                    type="button"
                    onClick={reconectar}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-xs font-medium text-primary underline hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary md:min-h-9"
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    Reconectar
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={cerrar}
              aria-label="Cerrar chat"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>

          <div
            ref={listaRef}
            role="log"
            aria-live="polite"
            aria-label="Conversación con el asistente"
            className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3"
          >
            {mensajes.map((mensaje) => (
              <ChatMensaje
                key={mensaje.id}
                mensaje={mensaje}
                onAccion={alAccion}
                reintentable={Boolean(mensaje.error?.reintentable) && !enviando}
                onReintentar={reintentar}
              />
            ))}
            {escribiendo && <p className="text-xs italic text-gray-600">El asistente está escribiendo…</p>}
          </div>

          {sugerencias.length > 0 && (
            <div role="group" aria-label="Sugerencias" className="flex flex-wrap gap-2 border-t border-gray-100 px-4 py-2">
              {sugerencias.map((sugerencia) => (
                <button
                  key={sugerencia}
                  type="button"
                  disabled={enviando}
                  onClick={() => enviarTexto(sugerencia)}
                  className="min-h-[44px] rounded-full border border-primary/40 bg-white px-3 py-1 text-left text-xs font-medium text-gray-800 hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 md:min-h-9"
                >
                  {sugerencia}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(evento) => {
              evento.preventDefault();
              enviarTexto(texto);
            }}
            className="border-t border-gray-200 px-4 py-2"
          >
            <div className="flex items-end gap-2">
              <textarea
                ref={campoRef}
                value={texto}
                onChange={(evento) => setTexto(evento.target.value)}
                onKeyDown={alTeclear}
                maxLength={MAX_TEXTO_CHAT}
                rows={2}
                aria-label="Escribe tu mensaje"
                aria-describedby={idContador}
                placeholder="Escribe tu pregunta…"
                className="min-h-[44px] w-full flex-1 resize-none rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <Button type="submit" icono={Send} disabled={vacio || enviando} aria-label="Enviar mensaje" className="shrink-0" />
            </div>
            <p id={idContador} className="mt-1 text-right text-xs text-gray-600">
              {texto.length}/{MAX_TEXTO_CHAT}
            </p>
          </form>

          <p className="border-t border-gray-100 bg-gray-50 px-4 py-2 text-center text-xs text-gray-700">
            Asistente automático: no sustituye una consulta veterinaria
          </p>
        </div>
      )}
    </>
  );
}
