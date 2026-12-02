import { useEffect, useId, useState } from 'react';
import { PawPrint, Search, UserCheck, UserRound } from 'lucide-react';
import CargaLista from '../reserva/CargaLista';
import OpcionRadio from '../reserva/OpcionRadio';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import Field from '../ui/Field';
import Input from '../ui/Input';
import { useFetch } from '../../hooks/useFetch';
import { extraerError } from '../../services/api';
import { buscarPacientePorEmail, listarPacientes } from '../../services/pacienteService';

const PESTANAS = [
  { id: 'lista', etiqueta: 'Pacientes de la clínica' },
  { id: 'email', etiqueta: 'Buscar por email exacto' },
];
const RETRASO_BUSQUEDA_MS = 250;
const MAX_BUSQUEDA = 80;

const textoMascotas = (mascotas = []) =>
  mascotas.length === 0
    ? 'Sin mascotas registradas'
    : mascotas.length === 1
      ? `1 mascota: ${mascotas[0].nombre}`
      : `${mascotas.length} mascotas: ${mascotas.map((m) => m.nombre).join(', ')}`;

/** Texto con retraso: evita pedir al servidor en cada tecla. */
function useRetrasado(valor, ms) {
  const [retrasado, setRetrasado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setRetrasado(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return retrasado;
}

function ListaPacientes({ paciente, onElegir }) {
  const [q, setQ] = useState('');
  const qRetrasada = useRetrasado(q.trim(), RETRASO_BUSQUEDA_MS);
  const lista = useFetch((signal) => listarPacientes({ q: qRetrasada }, { signal }), [qRetrasada]);
  const pacientes = lista.data?.data ?? null;
  const total = lista.data?.meta?.total;

  return (
    <div className="flex flex-col gap-3">
      <Field id="buscar-paciente" etiqueta="Buscar por nombre" ayuda="Escribe parte del nombre del cliente.">
        <Input
          type="search"
          value={q}
          maxLength={MAX_BUSQUEDA}
          autoComplete="off"
          onChange={(e) => setQ(e.target.value)}
        />
      </Field>

      <CargaLista
        lista={{ ...lista, data: pacientes }}
        etiqueta="Cargando pacientes…"
        vacio={
          <EmptyState
            icono={Search}
            titulo={qRetrasada ? 'Ningún paciente coincide' : 'Aún no hay pacientes'}
            descripcion={
              qRetrasada
                ? 'Prueba con otro nombre, o busca al cliente por su email exacto en la otra pestaña.'
                : 'Los pacientes aparecen cuando tienen una cita en la clínica. Para uno nuevo, búscalo por su email exacto.'
            }
          />
        }
      >
        <fieldset aria-busy={lista.loading}>
          <legend className="sr-only">Pacientes de la clínica</legend>
          <p role="status" className="mb-2 text-xs text-gray-600">
            {pacientes?.length === 1 ? '1 paciente' : `${pacientes?.length ?? 0} pacientes`}
            {total > (pacientes?.length ?? 0) && ` de ${total}: afina la búsqueda para ver al resto`}
          </p>
          <div className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
            {pacientes?.map((p) => (
              <OpcionRadio key={p.id} name="paciente" value={p.id} checked={paciente?.id === p.id} onChange={() => onElegir(p)}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <UserRound size={20} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium text-gray-900">{p.nombre}</span>
                  <span className="block truncate text-sm text-gray-600">{p.emailEnmascarado}</span>
                  <span className="block truncate text-xs text-gray-600">{textoMascotas(p.mascotas)}</span>
                </span>
              </OpcionRadio>
            ))}
          </div>
        </fieldset>
      </CargaLista>
    </div>
  );
}

function BusquedaPorEmail({ paciente, onElegir, confirmar }) {
  const [email, setEmail] = useState('');
  const [errorCampo, setErrorCampo] = useState(null);
  const [buscando, setBuscando] = useState(false);
  // { tipo: 'encontrado', paciente } | { tipo: 'no-encontrado' } | { tipo: 'error', mensaje } | null
  const [resultado, setResultado] = useState(null);

  async function buscar(evento) {
    evento?.preventDefault();
    if (buscando) return;
    const correo = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
      setErrorCampo('Escribe un correo completo, por ejemplo nombre@dominio.com.');
      return;
    }
    setErrorCampo(null);
    setResultado(null);

    const ok = await confirmar({
      titulo: 'Buscar cliente por correo',
      descripcion: 'Vas a consultar a un cliente por su correo exacto.',
      resumen: [{ etiqueta: 'Correo buscado', valor: correo, sensible: true }],
      aviso: 'Solo verás su nombre y sus mascotas; nunca su teléfono ni su correo completo.',
      textoConfirmar: 'Buscar cliente',
    });
    if (!ok) return;

    setBuscando(true);
    try {
      const encontrado = await buscarPacientePorEmail(correo);
      setResultado({ tipo: 'encontrado', paciente: encontrado });
    } catch (err) {
      const detalle = extraerError(err);
      if (detalle.codigo === 'PACIENTE_NO_ENCONTRADO' || detalle.status === 404) setResultado({ tipo: 'no-encontrado' });
      else if (detalle.codigo === 'VALIDATION_ERROR') setErrorCampo('El correo no tiene un formato válido.');
      else setResultado({ tipo: 'error', mensaje: detalle.mensaje });
    } finally {
      setBuscando(false);
    }
  }

  const encontrado = resultado?.tipo === 'encontrado' ? resultado.paciente : null;
  const elegido = Boolean(encontrado) && paciente?.id === encontrado.id;

  return (
    <div className="flex flex-col gap-3">
      <form noValidate onSubmit={buscar} className="flex flex-col gap-3">
        <Field
          id="buscar-email"
          etiqueta="Correo exacto del cliente"
          error={errorCampo}
          ayuda="Sirve para programar la primera cita de alguien que aún no tiene ninguna en la clínica."
        >
          <Input
            type="email"
            value={email}
            autoComplete="off"
            onChange={(e) => {
              setEmail(e.target.value);
              if (errorCampo) setErrorCampo(null);
            }}
          />
        </Field>
        <Button type="submit" icono={Search} cargando={buscando} className="self-start">
          Buscar cliente
        </Button>
      </form>

      {resultado?.tipo === 'no-encontrado' && (
        <Alert tipo="aviso">
          No hay un cliente activo con ese correo. Revisa que esté escrito igual que en su cuenta (o que el cliente ya se
          haya registrado).
        </Alert>
      )}
      {resultado?.tipo === 'error' && <Alert tipo="error">{resultado.mensaje}</Alert>}

      {encontrado && (
        <section
          aria-label="Cliente encontrado"
          className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4"
        >
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <UserRound size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-gray-900">{encontrado.nombre}</p>
              <p className="flex items-center gap-1.5 text-sm text-gray-600">
                <PawPrint size={14} aria-hidden="true" className="shrink-0" />
                {textoMascotas(encontrado.mascotas)}
              </p>
            </div>
          </div>
          {elegido ? (
            <p role="status" className="inline-flex items-center gap-1.5 text-sm font-medium text-green-800">
              <UserCheck size={16} aria-hidden="true" />
              Paciente elegido: {encontrado.nombre}
            </p>
          ) : (
            <>
              <p className="text-sm text-gray-700">¿Es el paciente correcto? Confírmalo antes de programarle la cita.</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button icono={UserCheck} onClick={() => onElegir(encontrado)}>
                  Sí, es este paciente
                </Button>
                <Button variante="secundario" onClick={() => setResultado(null)}>
                  No, buscar otro
                </Button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * Paso «Paciente» de `NuevaCitaStaff`: elegir de la lista (con búsqueda por nombre) o buscar a un cliente por su email
 * exacto (pide confirmación antes de consultar y otra para usar el resultado).
 * Props: `paciente` (elegido o null), `onElegir({ id, nombre, mascotas, emailEnmascarado? })`, `confirmar` (de `useConfirmacion`).
 */
export default function PasoPacienteStaff({ paciente, onElegir, confirmar }) {
  const [pestana, setPestana] = useState('lista');
  const idBase = useId();

  function alTeclear(evento, indice) {
    const delta = { ArrowRight: 1, ArrowLeft: -1 }[evento.key];
    if (!delta) return;
    evento.preventDefault();
    const siguiente = PESTANAS[(indice + delta + PESTANAS.length) % PESTANAS.length];
    setPestana(siguiente.id);
    document.getElementById(`${idBase}-${siguiente.id}`)?.focus();
  }

  return (
    <div className="flex flex-col gap-4">
      {paciente && (
        <p role="status" className="rounded-lg bg-primary/5 px-3 py-2 text-sm text-gray-800">
          Paciente elegido: <strong>{paciente.nombre}</strong>
        </p>
      )}

      <div role="tablist" aria-label="Cómo elegir al paciente" className="flex gap-1 border-b border-gray-200">
        {PESTANAS.map(({ id, etiqueta }, indice) => {
          const activa = pestana === id;
          return (
            <button
              key={id}
              id={`${idBase}-${id}`}
              type="button"
              role="tab"
              aria-selected={activa}
              aria-controls={`${idBase}-panel`}
              tabIndex={activa ? 0 : -1}
              onClick={() => setPestana(id)}
              onKeyDown={(e) => alTeclear(e, indice)}
              className={`-mb-px min-h-[44px] border-b-2 px-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
                activa ? 'border-primary text-primary' : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              {etiqueta}
            </button>
          );
        })}
      </div>

      <div id={`${idBase}-panel`} role="tabpanel" aria-labelledby={`${idBase}-${pestana}`}>
        {pestana === 'lista' ? (
          <ListaPacientes paciente={paciente} onElegir={onElegir} />
        ) : (
          <BusquedaPorEmail paciente={paciente} onElegir={onElegir} confirmar={confirmar} />
        )}
      </div>
    </div>
  );
}
