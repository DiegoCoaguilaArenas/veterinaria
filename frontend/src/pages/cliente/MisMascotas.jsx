import { useState } from 'react';
import { Cake, ClipboardList, PawPrint, Pencil, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import MascotaForm from '../../components/mascotas/MascotaForm';
import Button, { claseBoton } from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import Modal from '../../components/ui/Modal';
import PageHeader from '../../components/ui/PageHeader';
import Skeleton from '../../components/ui/Skeleton';
import { useToast } from '../../context/ToastProvider';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { eliminarMascota, listarMascotas } from '../../services/mascotaService';
import { aDateLocal } from '../../utils/fecha';
import { fechaLarga } from '../../utils/formato';

// 'YYYY-MM-DD' -> texto en zona local (new Date('YYYY-MM-DD') sería UTC y podría mostrar el día anterior).
function fechaNacimientoTexto(valor) {
  if (!valor) return '';
  try {
    return fechaLarga(aDateLocal(String(valor).slice(0, 10), '00:00'));
  } catch {
    return '';
  }
}

// Tintes de las tarjetas de mascota (verde y azul suaves, alternados, como en el diseño).
const TINTES = [
  { tarjeta: 'border-[#d9e6c3] bg-[#f1f6e6]', avatar: 'bg-[#dfeccb] text-primary' },
  { tarjeta: 'border-[#cfdcec] bg-[#eaf1fa]', avatar: 'bg-[#d3e1f1] text-[#35607f]' },
];

function ListaCargando() {
  return (
    <ul aria-hidden="true" className="grid gap-3 sm:grid-cols-2">
      {[0, 1].map((i) => (
        <li key={i} className="flex items-center gap-4 rounded-2xl border border-gray-200 bg-white p-4">
          <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Mis mascotas (CLIENTE): lista y CRUD. El formulario va en un Modal; eliminar pide confirmación. */
export default function MisMascotas() {
  const toast = useToast();
  const { data: mascotas, loading, error, refetch, setData } = useFetch((signal) => listarMascotas({ signal }), []);

  const [formulario, setFormulario] = useState({ abierto: false, mascota: null });
  const [porEliminar, setPorEliminar] = useState(null);

  const eliminacion = useMutation(eliminarMascota);

  const abrirNueva = () => setFormulario({ abierto: true, mascota: null });
  const cerrarFormulario = () => setFormulario({ abierto: false, mascota: null });

  function alGuardar(guardada) {
    setData((actuales) => {
      const lista = actuales ?? [];
      return lista.some((m) => m.id === guardada.id)
        ? lista.map((m) => (m.id === guardada.id ? guardada : m))
        : [...lista, guardada];
    });
    cerrarFormulario();
  }

  async function confirmarEliminacion() {
    const mascota = porEliminar;
    const { ok, error: fallo } = await eliminacion.ejecutar(mascota.id);
    setPorEliminar(null);
    if (ok) {
      setData((actuales) => (actuales ?? []).filter((m) => m.id !== mascota.id));
      toast.exito(`${mascota.nombre} se eliminó de tus mascotas`);
    } else if (fallo.codigo === 'MASCOTA_CON_CITAS') {
      toast.error('Tiene citas registradas; no se puede eliminar');
    } else {
      toast.error(fallo.mensaje);
    }
  }

  const accionNueva = (
    <Button icono={Plus} onClick={abrirNueva}>
      Nueva mascota
    </Button>
  );

  return (
    <>
      <PageHeader
        titulo="Mis mascotas"
        descripcion="Registra y administra a tus mascotas."
        acciones={mascotas && mascotas.length > 0 ? accionNueva : null}
      />

      {error && <ErrorState error={error} onRetry={refetch} />}

      {!error && loading && !mascotas && (
        <>
          <p role="status" className="sr-only">
            Cargando mascotas…
          </p>
          <ListaCargando />
        </>
      )}

      {!error && mascotas && mascotas.length === 0 && (
        <EmptyState
          titulo="Aún no registraste mascotas"
          descripcion="Registra a tu primera mascota para poder reservar citas."
          accion={accionNueva}
        />
      )}

      {!error && mascotas && mascotas.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {mascotas.map((m, indice) => {
            const nacimiento = fechaNacimientoTexto(m.fechaNacimiento);
            const tinte = TINTES[indice % TINTES.length];
            return (
              <Card as="li" key={m.id} className={`flex flex-col gap-3 ${tinte.tarjeta}`}>
                <div className="flex items-start gap-3">
                  <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${tinte.avatar}`}>
                    <PawPrint size={26} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-base font-semibold text-gray-900">{m.nombre}</h2>
                    <p className="text-sm text-gray-600">{m.raza ? `${m.especie} · ${m.raza}` : m.especie}</p>
                    {nacimiento && (
                      <p className="mt-1 flex items-center gap-1 text-sm text-gray-600">
                        <Cake size={14} aria-hidden="true" />
                        Nació el {nacimiento}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={`/cuenta/mascotas/${m.id}/historial`}
                    aria-label={`Historial de ${m.nombre}`}
                    className={claseBoton({ variante: 'secundario', tamano: 'sm' })}
                  >
                    <ClipboardList size={16} aria-hidden="true" className="shrink-0" />
                    Historial
                  </Link>
                  <Button
                    variante="secundario"
                    tamano="sm"
                    icono={Pencil}
                    aria-label={`Editar ${m.nombre}`}
                    onClick={() => setFormulario({ abierto: true, mascota: m })}
                  >
                    Editar
                  </Button>
                  <Button
                    variante="fantasma"
                    tamano="sm"
                    icono={Trash2}
                    aria-label={`Eliminar ${m.nombre}`}
                    onClick={() => setPorEliminar(m)}
                  >
                    Eliminar
                  </Button>
                </div>
              </Card>
            );
          })}
        </ul>
      )}

      <Modal
        abierto={formulario.abierto}
        titulo={formulario.mascota ? `Editar a ${formulario.mascota.nombre}` : 'Nueva mascota'}
        onCerrar={cerrarFormulario}
        cerrarAlClickFuera={false}
      >
        <MascotaForm
          key={formulario.mascota?.id ?? 'nueva'}
          mascota={formulario.mascota}
          onGuardado={alGuardar}
          onCancelar={cerrarFormulario}
        />
      </Modal>

      <ConfirmDialog
        abierto={Boolean(porEliminar)}
        titulo="Eliminar mascota"
        mensaje={porEliminar ? `¿Seguro que quieres eliminar a ${porEliminar.nombre}? Esta acción no se puede deshacer.` : ''}
        textoConfirmar="Eliminar"
        peligro
        cargando={eliminacion.enviando}
        onConfirmar={confirmarEliminacion}
        onCancelar={() => setPorEliminar(null)}
      />
    </>
  );
}
