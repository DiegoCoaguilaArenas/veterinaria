import { useState } from 'react';
import { ClipboardPlus, Pencil } from 'lucide-react';
import Button from '../ui/Button';
import ErrorState from '../ui/ErrorState';
import Skeleton from '../ui/Skeleton';
import HistoriaForm from './HistoriaForm';
import HistorialLista from './HistorialLista';
import HistoriaVista from './HistoriaVista';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { extraerError } from '../../services/api';
import { obtenerHistoria } from '../../services/historiaService';
import { puedeEditarHistoria, puedeRegistrarHistoria } from '../../utils/historia';
import { ROLES_STAFF } from '../../utils/roles';

// Un 404 HISTORIA_NO_ENCONTRADA no es un fallo: la cita simplemente aún no tiene historia.
function cargarHistoria(citaId, signal) {
  return obtenerHistoria(citaId, { signal }).catch((err) => {
    if (extraerError(err).codigo === 'HISTORIA_NO_ENCONTRADA') return null;
    throw err;
  });
}

/**
 * Historia clínica de una cita: la carga, la muestra y, según el usuario, permite registrarla o editarla.
 * Props:
 *  - cita: { id, estado, veterinario: { id }, mascota: { id } }.
 *  - soloLectura (false): oculta los botones de registrar y editar (admin, cliente).
 * Sin historia: el personal ve «Aún no hay historia clínica…» (y «Registrar historia» si es el veterinario
 * asignado con la cita EN_CURSO o COMPLETADA); el cliente ve «El veterinario aún no registró el diagnóstico».
 * El personal también tiene «Consultas anteriores» (historial de la mascota sin la cita actual).
 */
export default function HistoriaPanel({ cita, soloLectura = false }) {
  const { usuario } = useAuth();
  const [modo, setModo] = useState(null); // null | 'crear' | 'editar'
  const [historialAbierto, setHistorialAbierto] = useState(false);

  const { data: historia, loading, error, refetch, setData } = useFetch(
    (signal) => cargarHistoria(cita.id, signal),
    [cita.id],
  );

  const esPersonal = ROLES_STAFF.includes(usuario?.rol);
  const puedeRegistrar = !soloLectura && puedeRegistrarHistoria(cita, usuario);
  const puedeEditar = !soloLectura && puedeEditarHistoria(historia, cita, usuario, new Date());

  function alGuardar(guardada) {
    setData(guardada);
    setModo(null);
  }

  let contenido;
  if (error) {
    contenido = <ErrorState compacto titulo="No pudimos cargar la historia clínica" error={error} onRetry={refetch} />;
  } else if (loading && historia === null) {
    contenido = (
      <div role="status" aria-label="Cargando historia clínica" className="flex flex-col gap-2">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  } else if (modo) {
    contenido = (
      <HistoriaForm
        modo={modo}
        citaId={cita.id}
        inicial={modo === 'editar' ? historia : null}
        onGuardado={alGuardar}
        onCancelar={() => setModo(null)}
      />
    );
  } else if (historia) {
    contenido = (
      <div className="flex flex-col gap-3">
        <HistoriaVista historia={historia} mostrarEditable={puedeEditar} />
        {puedeEditar && (
          <div>
            <Button variante="secundario" tamano="sm" icono={Pencil} onClick={() => setModo('editar')}>
              Editar historia
            </Button>
          </div>
        )}
      </div>
    );
  } else {
    contenido = (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-gray-600">
          {esPersonal
            ? 'Aún no hay historia clínica registrada para esta cita.'
            : 'El veterinario aún no registró el diagnóstico.'}
        </p>
        {puedeRegistrar && (
          <Button icono={ClipboardPlus} onClick={() => setModo('crear')}>
            Registrar historia
          </Button>
        )}
      </div>
    );
  }

  return (
    <section aria-label="Historia clínica" className="flex flex-col gap-4">
      {contenido}

      {esPersonal && cita.mascota?.id && (
        <details
          onToggle={(evento) => setHistorialAbierto(evento.currentTarget.open)}
          className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2"
        >
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-gray-800 md:min-h-0">
            Consultas anteriores
          </summary>
          {historialAbierto && (
            <div className="mt-2">
              <HistorialLista mascotaId={cita.mascota.id} excluirCitaId={cita.id} />
            </div>
          )}
        </details>
      )}
    </section>
  );
}
