import { useState } from 'react';
import { PawPrint, Plus } from 'lucide-react';
import MascotaForm from '../mascotas/MascotaForm';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import Modal from '../ui/Modal';
import CargaLista from './CargaLista';
import OpcionRadio from './OpcionRadio';

/**
 * Paso 3: mascota del cliente. Si no tiene ninguna (o quiere otra) la crea en un Modal con `MascotaForm`
 * sin salir del asistente. `onElegir(id)`; `onCreada(mascota)` agrega la nueva a la lista y la selecciona.
 */
export default function PasoMascota({ mascotas, valor, onElegir, onCreada }) {
  const [creando, setCreando] = useState(false);

  const abrir = () => setCreando(true);
  const cerrar = () => setCreando(false);
  function alGuardar(mascota) {
    onCreada(mascota);
    cerrar();
  }

  return (
    <>
      <CargaLista
        lista={mascotas}
        etiqueta="Cargando tus mascotas…"
        vacio={
          <EmptyState
            titulo="Aún no tienes mascotas"
            descripcion="Registra a tu mascota para poder reservar la cita."
            accion={
              <Button icono={Plus} onClick={abrir}>
                Registrar mascota
              </Button>
            }
          />
        }
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Mascota</legend>
          {mascotas.data?.map((m) => (
            <OpcionRadio key={m.id} name="mascota" value={m.id} checked={valor === m.id} onChange={() => onElegir(m.id)}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <PawPrint size={20} aria-hidden="true" />
              </span>
              <span>
                <span className="block font-medium text-gray-900">{m.nombre}</span>
                <span className="block text-sm text-gray-600">{m.raza ? `${m.especie} · ${m.raza}` : m.especie}</span>
              </span>
            </OpcionRadio>
          ))}
        </fieldset>
        <Button variante="secundario" icono={Plus} onClick={abrir} className="mt-3">
          Agregar otra mascota
        </Button>
      </CargaLista>

      <Modal abierto={creando} titulo="Nueva mascota" onCerrar={cerrar} cerrarAlClickFuera={false}>
        <MascotaForm onGuardado={alGuardar} onCancelar={cerrar} />
      </Modal>
    </>
  );
}
