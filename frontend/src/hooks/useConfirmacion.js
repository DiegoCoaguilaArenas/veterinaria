import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import ConfirmDialog from '../components/ui/ConfirmDialog';

/**
 * Confirmación previa a una acción, como una promesa.
 *
 *   const { confirmar, dialogo } = useConfirmacion();
 *
 *   async function enviar() {
 *     const ok = await confirmar({
 *       titulo: 'Programar la cita',
 *       descripcion: 'Se creará una cita confirmada para este paciente.',
 *       resumen: [
 *         { etiqueta: 'Paciente', valor: 'María Quispe' },
 *         { etiqueta: 'Correo', valor: 'cliente@vetsaas.test', sensible: true },        // se muestra c***@vetsaas.test
 *         { etiqueta: 'Contraseña', valor: 'Se cambiará tu contraseña' },              // las contraseñas NUNCA se pasan
 *       ],
 *       aviso: 'Usaremos estos datos solo para gestionar la cita.',
 *       textoConfirmar: 'Programar cita',
 *       variante: 'primario',                                                           // o 'peligro' (botón rojo + alertdialog)
 *     });
 *     if (!ok) return;            // canceló, pulsó Escape o hizo clic fuera
 *     await crearCita(...);
 *   }
 *
 *   return (<>... {dialogo}</>);  // renderiza `dialogo` UNA vez, preferiblemente al final del JSX del componente
 *
 * `confirmar({ titulo, descripcion, resumen, aviso, textoConfirmar, textoCancelar, variante })`
 *  - `titulo` (obligatorio), `descripcion` (texto principal), `resumen` `[{ etiqueta, valor, sensible? }]` (se pinta como
 *    `<dl>`; los valores `sensible` salen enmascarados), `aviso` (para qué se usan los datos).
 *  - `textoConfirmar` ('Confirmar'), `textoCancelar` ('Volver'), `variante` ('primario' | 'peligro'; con 'peligro' el
 *    botón es rojo y el diálogo usa role="alertdialog"; si no, role="dialog"). `rol` permite forzar uno de los dos.
 *  - Devuelve `Promise<boolean>`: `true` solo al pulsar el botón de confirmar; `false` con cancelar, Escape, la X o el
 *    clic fuera. La promesa NUNCA se rechaza.
 *  - Solo hay UNA confirmación abierta a la vez: si se llama a `confirmar` mientras hay otra abierta, devuelve
 *    `Promise<false>` enseguida y no toca la abierta (así un doble clic no apila diálogos).
 *  - Si el componente se desmonta con la confirmación abierta, la promesa se resuelve con `false` (no queda colgada).
 *  - El foco inicial cae en «Volver» (la opción segura) y vuelve al elemento que abrió el diálogo al cerrarlo.
 *  - La confirmación se resuelve al pulsar el botón; el diálogo se cierra en ese momento. Para mostrar un spinner o un
 *    error de la acción, usa `ConfirmDialog` directamente (props `cargando` y `error`).
 *
 * `confirmar` y su identidad son estables entre renderizados (seguro en dependencias de `useCallback`/`useEffect`).
 * Dentro de otro `Modal`, renderiza `dialogo` fuera de él (al final del componente) para evitar anidar portales.
 *
 * @returns {{ confirmar: (opciones: {
 *   titulo: string,
 *   descripcion?: string,
 *   resumen?: { etiqueta: string, valor: unknown, sensible?: boolean }[],
 *   aviso?: string,
 *   textoConfirmar?: string,
 *   textoCancelar?: string,
 *   variante?: 'primario' | 'peligro',
 *   rol?: 'dialog' | 'alertdialog',
 * }) => Promise<boolean>, dialogo: import('react').ReactElement }}
 */
export function useConfirmacion() {
  const [opciones, setOpciones] = useState(null);
  // Fuente de la verdad de "hay una confirmación abierta": una referencia, porque dos llamadas en el mismo
  // instante verían el mismo estado de React.
  const resolverRef = useRef(null);

  const cerrar = useCallback((resultado) => {
    const resolver = resolverRef.current;
    resolverRef.current = null;
    setOpciones(null);
    resolver?.(resultado);
  }, []);

  const confirmar = useCallback((nuevas = {}) => {
    if (resolverRef.current) return Promise.resolve(false);
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setOpciones(nuevas);
    });
  }, []);

  // Al desmontar con una confirmación abierta, se resuelve en false (sin tocar el estado: ya no existe).
  useEffect(
    () => () => {
      const resolver = resolverRef.current;
      resolverRef.current = null;
      resolver?.(false);
    },
    [],
  );

  const peligro = opciones?.variante === 'peligro';
  const dialogo = createElement(ConfirmDialog, {
    abierto: opciones !== null,
    titulo: opciones?.titulo,
    mensaje: opciones?.descripcion,
    resumen: opciones?.resumen,
    aviso: opciones?.aviso,
    textoConfirmar: opciones?.textoConfirmar ?? 'Confirmar',
    textoCancelar: opciones?.textoCancelar ?? 'Volver',
    peligro,
    rol: opciones?.rol ?? (peligro ? 'alertdialog' : 'dialog'),
    onConfirmar: () => cerrar(true),
    onCancelar: () => cerrar(false),
  });

  return { confirmar, dialogo };
}
