import { useEffect, useMemo, useState } from 'react';
import { CalendarOff, CalendarPlus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useVeterinarios } from '../../components/citas/useVeterinarios';
import EditorBloques from '../../components/horario/EditorBloques';
import ResumenSemanal from '../../components/horario/ResumenSemanal';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import ErrorState from '../../components/ui/ErrorState';
import Field from '../../components/ui/Field';
import Input from '../../components/ui/Input';
import PageHeader from '../../components/ui/PageHeader';
import Select from '../../components/ui/Select';
import Skeleton from '../../components/ui/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { guardarHorario, obtenerHorario } from '../../services/disponibilidadService';
import {
  DIAS_SEMANA,
  MAX_EXCEPCIONES,
  NOMBRES_DIA,
  editorAPayload,
  hayProblemas,
  horarioAEditor,
  problemasDelEditor,
} from '../../utils/disponibilidad';
import { hoyLocal } from '../../utils/fecha';
import { ROLES } from '../../utils/roles';

const BLOQUE_POR_DEFECTO = { inicio: '09:00', fin: '13:00' };
const MODOS = [
  { valor: 'libre', etiqueta: 'Día libre (no atiende)' },
  { valor: 'especial', etiqueta: 'Horario especial' },
];
const VACIO = { semana: {}, excepciones: [] };
const COLUMNAS_SEMANA = 'grid grid-cols-[1fr_auto] gap-x-4 md:grid-cols-[8rem_5rem_minmax(0,1fr)]';

/**
 * Horario de atención (ADMIN_CLINICA y VETERINARIO). Dos partes:
 *  - **Semana tipo**: los días que atiende y hasta dos bloques por día (mañana y tarde); se repite cada semana.
 *  - **Fechas especiales**: un día libre o un horario distinto para una fecha concreta (reemplaza la semana tipo ese día).
 * El veterinario edita el suyo; el administrador elige a quién. Sin ningún día marcado el veterinario no tiene restricciones
 * (se ofrecen todas las horas). Los clientes solo pueden pedir citas dentro del horario; el personal puede programar fuera
 * de horario con un aviso. Guardar reemplaza el horario completo.
 */
export default function Horario() {
  const { usuario } = useAuth();
  const esAdmin = usuario?.rol === ROLES.ADMIN_CLINICA;
  const { confirmar, dialogo } = useConfirmacion();
  const hoy = hoyLocal();

  // El administrador elige veterinario (por defecto el primero); el veterinario edita el suyo.
  const veterinarios = useVeterinarios(esAdmin);
  const opcionesVet = useMemo(() => veterinarios.opciones.filter((o) => o.valor), [veterinarios.opciones]);
  const [elegido, setElegido] = useState('');
  useEffect(() => {
    if (esAdmin && !elegido && opcionesVet.length > 0) setElegido(opcionesVet[0].valor);
  }, [esAdmin, elegido, opcionesVet]);
  const veterinarioId = esAdmin ? elegido : usuario?.id;
  const nombreVet = esAdmin ? opcionesVet.find((o) => o.valor === elegido)?.etiqueta : usuario?.nombre;

  const horario = useFetch((signal) => obtenerHorario(veterinarioId, { signal }), [veterinarioId], { enabled: Boolean(veterinarioId) });

  const [editor, setEditor] = useState(VACIO);
  const [mostrarProblemas, setMostrarProblemas] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    setEditor(horarioAEditor(horario.data));
    setMostrarProblemas(false);
  }, [horario.data]);

  const original = useMemo(() => JSON.stringify(editorAPayload(horarioAEditor(horario.data))), [horario.data]);
  const modificado = JSON.stringify(editorAPayload(editor)) !== original;
  const problemas = useMemo(() => problemasDelEditor(editor, hoy), [editor, hoy]);
  const visibles = mostrarProblemas ? problemas : { semana: {}, excepciones: {} };

  const guardar = useMutation((payload) => guardarHorario(veterinarioId, payload), {
    mensajeExito: 'Horario guardado',
    onExito: (data) => {
      horario.setData(data);
      setVersion((v) => v + 1);
    },
  });

  const cambiarSemana = (dia, bloques) =>
    setEditor((e) => {
      const semana = { ...e.semana };
      if (bloques.length === 0) delete semana[dia];
      else semana[dia] = bloques;
      return { ...e, semana };
    });
  const cambiarExcepcion = (indice, valores) =>
    setEditor((e) => ({ ...e, excepciones: e.excepciones.map((x, i) => (i === indice ? { ...x, ...valores } : x)) }));
  const quitarExcepcion = (indice) => setEditor((e) => ({ ...e, excepciones: e.excepciones.filter((_, i) => i !== indice) }));
  const añadirExcepcion = () =>
    setEditor((e) => ({ ...e, excepciones: [...e.excepciones, { fecha: '', libre: true, bloques: [] }] }));

  async function enviar() {
    if (hayProblemas(problemas)) {
      setMostrarProblemas(true);
      return;
    }
    guardar.limpiar();
    await guardar.ejecutar(editorAPayload(editor));
  }

  async function quitarTodo() {
    const ok = await confirmar({
      titulo: 'Quitar todo el horario',
      descripcion: `${nombreVet ?? 'El veterinario'} dejará de tener restricciones: se ofrecerán todas las horas del día. Se aplica al pulsar «Guardar».`,
      textoConfirmar: 'Quitar horario',
      variante: 'peligro',
    });
    if (ok) setEditor(VACIO);
  }

  const marcados = DIAS_SEMANA.filter((d) => editor.semana[d]?.length > 0).length;

  let contenido;
  if (!veterinarioId) {
    contenido = esAdmin && !veterinarios.loading ? <Alert tipo="info">No hay veterinarios activos en tu clínica.</Alert> : <Skeleton className="h-64 w-full" />;
  } else if (horario.loading && !horario.data) {
    contenido = <Skeleton className="h-64 w-full" />;
  } else if (horario.error) {
    contenido = <ErrorState titulo="No se pudo cargar el horario" error={horario.error} onRetry={horario.refetch} />;
  } else {
    contenido = (
      <div className="flex flex-col gap-6">
        <Alert tipo="info">
          {marcados === 0
            ? `${nombreVet ?? 'El veterinario'} no tiene horario definido: se ofrecen todas las horas. Marca los días que atiende para limitarlas.`
            : 'Los clientes solo podrán pedir citas dentro de este horario. El personal puede programar fuera de horario (se pide confirmar). Las citas que ya existen no se cancelan.'}
        </Alert>

        <Card>
          <h2 className="mb-1 text-lg font-semibold text-gray-900">Semana tipo</h2>
          <p className="mb-4 text-sm text-gray-600">Se repite cada semana. Hasta dos bloques por día (por ejemplo, mañana y tarde).</p>
          {/* Cuadrícula del Figma: Día · Atiende · Inicio · Fin. Los días sin marcar muestran los campos apagados. */}
          <div aria-hidden="true" className={`${COLUMNAS_SEMANA} hidden border-b border-gray-100 pb-2 text-xs font-semibold text-gray-600 md:grid`}>
            <span>Día</span>
            <span className="text-center">Atiende</span>
            <span>Inicio · Fin</span>
          </div>
          <ul className="flex flex-col divide-y divide-gray-100">
            {DIAS_SEMANA.map((dia) => {
              const bloques = editor.semana[dia] ?? [];
              const activo = bloques.length > 0;
              return (
                <li key={dia} className={`${COLUMNAS_SEMANA} items-start gap-y-1 py-3`}>
                  <label htmlFor={`atiende-${dia}`} className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-gray-800">
                    {NOMBRES_DIA[dia]}
                  </label>
                  <span className="flex min-h-[44px] items-center justify-end md:justify-center">
                    <input
                      id={`atiende-${dia}`}
                      type="checkbox"
                      className="h-5 w-5 rounded border-gray-300 text-primary focus:ring-primary"
                      checked={activo}
                      onChange={(e) => cambiarSemana(dia, e.target.checked ? [{ ...BLOQUE_POR_DEFECTO }] : [])}
                    />
                  </span>
                  <div className="col-span-2 min-w-0 md:col-span-1">
                    {activo ? (
                      <EditorBloques
                        nombre={NOMBRES_DIA[dia]}
                        bloques={bloques}
                        error={visibles.semana[dia]}
                        onChange={(nuevos) => cambiarSemana(dia, nuevos)}
                      />
                    ) : (
                      <p className="flex min-h-[44px] items-center gap-2 text-sm text-gray-500">
                        <span aria-hidden="true" className="inline-flex h-11 w-28 items-center rounded-xl bg-gray-100 px-3">
                          —
                        </span>
                        <span aria-hidden="true">a</span>
                        <span aria-hidden="true" className="inline-flex h-11 w-28 items-center rounded-xl bg-gray-100 px-3">
                          —
                        </span>
                        <span className="sr-only">{marcados === 0 ? 'Sin definir' : 'No atiende'}</span>
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card>
          <h2 className="mb-1 text-lg font-semibold text-gray-900">Fechas especiales</h2>
          <p className="mb-4 text-sm text-gray-600">
            Un día libre (vacaciones, feriado) o un horario distinto para una fecha. Reemplaza la semana tipo ese día.
          </p>
          {editor.excepciones.length === 0 && <p className="mb-3 text-sm text-gray-500">No hay fechas especiales.</p>}
          <ul className="flex flex-col gap-4">
            {editor.excepciones.map((e, i) => {
              const nombre = e.fecha ? `Fecha ${e.fecha}` : `Fecha especial ${i + 1}`;
              return (
                <li key={i} className="rounded-lg border border-gray-200 p-3">
                  <div className="flex flex-wrap items-start gap-3">
                    <Field id={`exc-fecha-${i}`} etiqueta="Fecha" error={visibles.excepciones[i] && !e.fecha ? visibles.excepciones[i] : undefined} className="w-44">
                      <Input type="date" min={hoy} value={e.fecha} onChange={(ev) => cambiarExcepcion(i, { fecha: ev.target.value })} />
                    </Field>
                    <Field id={`exc-modo-${i}`} etiqueta="Ese día" className="w-56">
                      <Select
                        opciones={MODOS}
                        value={e.libre ? 'libre' : 'especial'}
                        onChange={(ev) =>
                          cambiarExcepcion(i, ev.target.value === 'libre' ? { libre: true, bloques: [] } : { libre: false, bloques: [{ ...BLOQUE_POR_DEFECTO }] })
                        }
                      />
                    </Field>
                    <Button variante="fantasma" tamano="sm" icono={Trash2} className="mt-6" aria-label={`Quitar ${nombre}`} onClick={() => quitarExcepcion(i)}>
                      Quitar
                    </Button>
                  </div>
                  {!e.libre && (
                    <div className="mt-3">
                      <EditorBloques
                        nombre={nombre}
                        bloques={e.bloques}
                        error={e.fecha ? visibles.excepciones[i] : undefined}
                        onChange={(nuevos) => cambiarExcepcion(i, { bloques: nuevos })}
                      />
                    </div>
                  )}
                  {e.libre && e.fecha && visibles.excepciones[i] && (
                    <p role="alert" className="mt-2 text-sm text-red-700">
                      {visibles.excepciones[i]}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="mt-4">
            <Button variante="secundario" icono={CalendarPlus} disabled={editor.excepciones.length >= MAX_EXCEPCIONES} onClick={añadirExcepcion}>
              Añadir fecha especial
            </Button>
          </div>
        </Card>

        {guardar.error && (
          <Alert tipo="error" titulo="No se pudo guardar el horario">
            {guardar.error.mensaje}
          </Alert>
        )}
        {mostrarProblemas && hayProblemas(problemas) && <Alert tipo="error">Corrige los errores marcados para poder guardar.</Alert>}

        <div className="flex flex-wrap items-center gap-3">
          <Button icono={Save} onClick={enviar} cargando={guardar.enviando} disabled={!modificado}>
            Guardar horario
          </Button>
          <Button variante="secundario" icono={RotateCcw} onClick={() => setEditor(horarioAEditor(horario.data))} disabled={!modificado || guardar.enviando}>
            Descartar cambios
          </Button>
          <Button variante="fantasma" icono={CalendarOff} onClick={quitarTodo} disabled={guardar.enviando || (marcados === 0 && editor.excepciones.length === 0)}>
            Quitar todo el horario
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        titulo="Horario de atención"
        descripcion={esAdmin ? 'Días y horas en que cada veterinario atiende citas.' : 'Los días y las horas en que atiendes citas.'}
      />
      {esAdmin && <ResumenSemanal veterinarios={opcionesVet} elegido={elegido} onElegir={setElegido} version={version} />}
      {esAdmin && opcionesVet.length > 0 && (
        <Field id="horario-veterinario" etiqueta="Veterinario" className="mb-5 max-w-xs">
          <Select opciones={opcionesVet} value={elegido} onChange={(e) => setElegido(e.target.value)} />
        </Field>
      )}
      {contenido}
      {dialogo}
    </>
  );
}
