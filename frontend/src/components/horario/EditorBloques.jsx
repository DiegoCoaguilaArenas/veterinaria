import { Plus, Trash2 } from 'lucide-react';
import Button from '../ui/Button';
import Select from '../ui/Select';
import { MAX_BLOQUES_POR_DIA, aHora } from '../../utils/disponibilidad';

const PASO = 30;
const INICIOS = Array.from({ length: (24 * 60) / PASO }, (_, i) => aHora(i * PASO)); // 00:00 ... 23:30
const FINES = Array.from({ length: (24 * 60) / PASO }, (_, i) => aHora((i + 1) * PASO)); // 00:30 ... 24:00

/** Opciones de un `<select>` de hora; conserva un valor que no esté en la rejilla de 30 min (p. ej. 09:15 desde la API). */
function opciones(base, valor) {
  const lista = valor && !base.includes(valor) ? [...base, valor].sort() : base;
  return lista.map((h) => ({ valor: h, etiqueta: h }));
}

/**
 * Hasta dos bloques de atención de un día (mañana y tarde). Controlado: `bloques` es `[{ inicio, fin }]` y
 * `onChange(nuevos)` recibe la lista completa. `nombre` identifica el día o la fecha en las etiquetas accesibles.
 * Los errores (solape, fin antes del inicio) los calcula quien lo usa y llegan en `error`.
 */
export default function EditorBloques({ bloques, onChange, nombre, error, deshabilitado = false }) {
  const cambiar = (indice, valores) => onChange(bloques.map((b, i) => (i === indice ? { ...b, ...valores } : b)));
  const quitar = (indice) => onChange(bloques.filter((_, i) => i !== indice));
  const añadir = () => {
    // El segundo bloque nace por la tarde (o justo después del primero, si este ya cubre la tarde).
    const ultimo = bloques[bloques.length - 1];
    onChange([...bloques, ultimo && ultimo.fin < '15:00' ? { inicio: '15:00', fin: '19:00' } : { inicio: '14:00', fin: '18:00' }]);
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {bloques.map((b, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <Select
            aria-label={`${nombre}: hora de inicio del bloque ${i + 1}`}
            className="!w-28"
            value={b.inicio}
            disabled={deshabilitado}
            invalido={Boolean(error)}
            opciones={opciones(INICIOS, b.inicio)}
            onChange={(e) => cambiar(i, { inicio: e.target.value })}
          />
          <span aria-hidden="true" className="text-gray-500">
            a
          </span>
          <Select
            aria-label={`${nombre}: hora de fin del bloque ${i + 1}`}
            className="!w-28"
            value={b.fin}
            disabled={deshabilitado}
            invalido={Boolean(error)}
            opciones={opciones(FINES, b.fin)}
            onChange={(e) => cambiar(i, { fin: e.target.value })}
          />
          {bloques.length > 1 && (
            <Button
              variante="fantasma"
              tamano="sm"
              icono={Trash2}
              aria-label={`${nombre}: quitar el bloque ${i + 1}`}
              disabled={deshabilitado}
              onClick={() => quitar(i)}
            />
          )}
        </div>
      ))}
      {bloques.length < MAX_BLOQUES_POR_DIA && (
        <div>
          <Button variante="fantasma" tamano="sm" icono={Plus} disabled={deshabilitado} onClick={añadir}>
            Añadir un segundo bloque
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
