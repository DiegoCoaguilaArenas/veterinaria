import { useEffect } from 'react';

const FOCUSABLES =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Controles que están dentro del cuerpo (`data-contenido`) del diálogo, sin contar el botón de cerrar.
const FOCUSABLES_EN_CONTENIDO = FOCUSABLES.split(', ')
  .map((selector) => `[data-contenido] ${selector}`)
  .join(', ');

// Varios diálogos/drawers abiertos a la vez comparten el bloqueo del scroll del fondo.
let bloqueos = 0;
let overflowPrevio = '';

function bloquearScroll() {
  if (bloqueos === 0) {
    overflowPrevio = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  bloqueos += 1;
}

function liberarScroll() {
  bloqueos = Math.max(0, bloqueos - 1);
  if (bloqueos === 0) document.body.style.overflow = overflowPrevio;
}

/**
 * Comportamiento accesible de un diálogo/drawer modal:
 *  - al abrir, enfoca `[data-autofocus]`, si no el primer control del contenido, si no el propio contenedor;
 *  - al cerrar, devuelve el foco al elemento que lo abrió;
 *  - bloquea el scroll de la página mientras está abierto.
 * Devuelve `onKeyDown` para el contenedor: mantiene Tab / Shift+Tab dentro (trampa de foco).
 * El cierre con Esc lo gestiona cada componente.
 *
 * @param {boolean} activo
 * @param {{ current: HTMLElement | null }} contenedorRef
 */
export function useTrampaFoco(activo, contenedorRef) {
  useEffect(() => {
    if (!activo) return undefined;

    const disparador = document.activeElement;
    bloquearScroll();

    const contenedor = contenedorRef.current;
    if (contenedor) {
      const inicial =
        contenedor.querySelector('[data-autofocus]') ??
        contenedor.querySelector(FOCUSABLES_EN_CONTENIDO) ??
        contenedor;
      inicial.focus();
    }

    return () => {
      liberarScroll();
      if (disparador instanceof HTMLElement && document.contains(disparador)) disparador.focus();
    };
  }, [activo, contenedorRef]);

  return function onKeyDown(evento) {
    if (evento.key !== 'Tab') return;
    const contenedor = contenedorRef.current;
    if (!contenedor) return;

    const elementos = Array.from(contenedor.querySelectorAll(FOCUSABLES));
    if (elementos.length === 0) {
      evento.preventDefault();
      contenedor.focus();
      return;
    }
    const primero = elementos[0];
    const ultimo = elementos[elementos.length - 1];
    const activoActual = document.activeElement;

    if (evento.shiftKey && (activoActual === primero || activoActual === contenedor)) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && activoActual === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  };
}
