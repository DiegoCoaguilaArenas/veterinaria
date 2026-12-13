import { useState } from 'react';
import { Building2, Plus, Power, PowerOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import ClinicaForm from '../../components/clinicas/ClinicaForm';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import Field from '../../components/ui/Field';
import PageHeader from '../../components/ui/PageHeader';
import PestanasSuperadmin from '../../components/superadmin/PestanasSuperadmin';
import Select from '../../components/ui/Select';
import Skeleton from '../../components/ui/Skeleton';
import { useToast } from '../../context/ToastProvider';
import { useFetch } from '../../hooks/useFetch';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useMutation } from '../../hooks/useMutation';
import { cambiarEstadoClinica, listarClinicas } from '../../services/clinicaService';

/** Administración de clínicas (SUPER_ADMIN): listado con filtro, alta con su admin inicial, suspender y reactivar. */

const FILTROS = [
  { valor: '', etiqueta: 'Todas' },
  { valor: 'ACTIVA', etiqueta: 'Activas' },
  { valor: 'SUSPENDIDA', etiqueta: 'Suspendidas' },
];

const textoTotal = (n) => `${n} ${n === 1 ? 'clínica' : 'clínicas'}`;

function EstadoBadge({ estado }) {
  return estado === 'ACTIVA' ? <Badge tono="exito">Activa</Badge> : <Badge tono="peligro">Suspendida</Badge>;
}

function Colores({ clinica }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {[
        ['primario', clinica.colorPrimario],
        ['secundario', clinica.colorSecundario],
      ].map(([nombre, color]) => (
        <span
          key={nombre}
          role="img"
          aria-label={`Color ${nombre} ${color}`}
          title={`Color ${nombre}: ${color}`}
          className="inline-block h-5 w-5 rounded-full border border-gray-300"
          style={{ backgroundColor: color }}
        />
      ))}
    </span>
  );
}

function Acciones({ clinica, onCambiar, deshabilitado }) {
  const suspendida = clinica.estado === 'SUSPENDIDA';
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!suspendida && (
        <Link
          to={`/c/${clinica.slug}`}
          aria-label={`Ver ficha pública de ${clinica.nombre}`}
          className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-primary hover:bg-gray-100 md:min-h-9"
        >
          Ver ficha
        </Link>
      )}
      {suspendida ? (
        <Button
          variante="secundario"
          tamano="sm"
          icono={Power}
          disabled={deshabilitado}
          aria-label={`Reactivar ${clinica.nombre}`}
          onClick={() => onCambiar(clinica, 'ACTIVA')}
        >
          Reactivar
        </Button>
      ) : (
        <Button
          variante="secundario"
          tamano="sm"
          className="text-red-700"
          icono={PowerOff}
          disabled={deshabilitado}
          aria-label={`Suspender ${clinica.nombre}`}
          onClick={() => onCambiar(clinica, 'SUSPENDIDA')}
        >
          Suspender
        </Button>
      )}
    </div>
  );
}

function TablaClinicas({ clinicas, ...acciones }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Clínicas de la plataforma</caption>
        <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
          <tr>
            <th scope="col" className="px-4 py-3 font-semibold">Clínica</th>
            <th scope="col" className="px-4 py-3 font-semibold">Identificador</th>
            <th scope="col" className="px-4 py-3 font-semibold">Dirección</th>
            <th scope="col" className="px-4 py-3 font-semibold">Estado</th>
            <th scope="col" className="px-4 py-3 font-semibold">Marca</th>
            <th scope="col" className="px-4 py-3 font-semibold">Acciones</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {clinicas.map((c) => (
            <tr key={c.id}>
              <th scope="row" className="px-4 py-3 font-medium text-gray-900">{c.nombre}</th>
              <td className="px-4 py-3 text-gray-700">{c.slug}</td>
              <td className="px-4 py-3 text-gray-700">{c.direccion}</td>
              <td className="px-4 py-3"><EstadoBadge estado={c.estado} /></td>
              <td className="px-4 py-3"><Colores clinica={c} /></td>
              <td className="px-4 py-3"><Acciones clinica={c} {...acciones} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TarjetasClinicas({ clinicas, ...acciones }) {
  return (
    <ul className="flex flex-col gap-3">
      {clinicas.map((c) => (
        <Card as="li" key={c.id} className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-gray-900">{c.nombre}</h2>
              <p className="text-sm text-gray-600">/{c.slug}</p>
            </div>
            <EstadoBadge estado={c.estado} />
          </div>
          <p className="text-sm text-gray-700">{c.direccion}</p>
          <Colores clinica={c} />
          <Acciones clinica={c} {...acciones} />
        </Card>
      ))}
    </ul>
  );
}

function CargandoLista() {
  return (
    <div role="status" aria-label="Cargando clínicas" className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}

export default function Clinicas() {
  const toast = useToast();
  const esEscritorio = useMediaQuery('(min-width: 768px)');
  const [estado, setEstado] = useState('');
  const [formAbierto, setFormAbierto] = useState(false);
  const [resumen, setResumen] = useState(null);
  const [pendiente, setPendiente] = useState(null); // { clinica, estado }

  const { data, loading, error, refetch } = useFetch(
    (signal) => listarClinicas(estado ? { estado } : {}, { signal }),
    [estado],
  );
  const clinicas = data?.data ?? [];
  const total = data?.meta?.total ?? clinicas.length;

  const cambio = useMutation(({ clinica, estado: nuevo }) => cambiarEstadoClinica(clinica.id, nuevo));

  async function confirmarCambio() {
    const { clinica, estado: nuevo } = pendiente;
    const { ok } = await cambio.ejecutar({ clinica, estado: nuevo });
    if (!ok) return;
    toast.exito(nuevo === 'SUSPENDIDA' ? `Clínica «${clinica.nombre}» suspendida.` : `Clínica «${clinica.nombre}» reactivada.`);
    setPendiente(null);
    refetch();
  }

  function cancelarCambio() {
    setPendiente(null);
    cambio.limpiar();
  }

  function alCrear({ clinica, admin }) {
    const texto = `Clínica «${clinica.nombre}» creada.`;
    toast.exito(texto);
    setResumen({ nombre: clinica.nombre, slug: clinica.slug, email: admin.email });
    refetch();
  }

  const suspendiendo = pendiente?.estado === 'SUSPENDIDA';
  const botonNueva = (
    <Button icono={Plus} onClick={() => setFormAbierto(true)}>
      Nueva clínica
    </Button>
  );

  let contenido;
  if (error) {
    contenido = <ErrorState error={error} onRetry={refetch} />;
  } else if (loading && !data) {
    contenido = <CargandoLista />;
  } else if (clinicas.length === 0) {
    contenido = estado ? (
      <EmptyState
        icono={Building2}
        titulo={`No hay clínicas ${estado === 'ACTIVA' ? 'activas' : 'suspendidas'}`}
        descripcion="Prueba con otro filtro para ver el resto de clínicas."
        accion={
          <Button variante="secundario" onClick={() => setEstado('')}>
            Ver todas
          </Button>
        }
      />
    ) : (
      <EmptyState
        icono={Building2}
        titulo="Aún no hay clínicas"
        descripcion="Crea la primera clínica junto con su administrador inicial."
        accion={<Button icono={Plus} onClick={() => setFormAbierto(true)}>Crear la primera clínica</Button>}
      />
    );
  } else {
    const Lista = esEscritorio ? TablaClinicas : TarjetasClinicas;
    contenido = <Lista clinicas={clinicas} onCambiar={(clinica, nuevo) => setPendiente({ clinica, estado: nuevo })} deshabilitado={cambio.enviando} />;
  }

  return (
    <>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">Administración general</p>
      <PageHeader
        titulo="Clínicas"
        descripcion="Administración de las clínicas de la plataforma."
        acciones={botonNueva}
      />
      <PestanasSuperadmin />

      {resumen && (
        <Alert tipo="exito" titulo="Clínica creada" className="mb-4">
          <p>
            «{resumen.nombre}» ya está disponible en <strong>/c/{resumen.slug}</strong>. Su administrador inicial es{' '}
            <strong>{resumen.email}</strong>.
          </p>
          <button
            type="button"
            onClick={() => setResumen(null)}
            className="mt-2 inline-flex min-h-[44px] items-center text-sm font-medium underline md:min-h-0"
          >
            Cerrar resumen
          </button>
        </Alert>
      )}

      {data && !error && estado === '' && (
        <div role="group" aria-label="Resumen de la plataforma" className="mb-6 grid gap-4 sm:grid-cols-3">
          {[
            { etiqueta: 'Clínicas registradas', valor: clinicas.length, tono: 'text-primary' },
            { etiqueta: 'Activas', valor: clinicas.filter((c) => c.estado === 'ACTIVA').length, tono: 'text-primary' },
            { etiqueta: 'Suspendidas', valor: clinicas.filter((c) => c.estado === 'SUSPENDIDA').length, tono: 'text-amber-700' },
          ].map(({ etiqueta, valor, tono }) => (
            <Card key={etiqueta}>
              <p className="text-sm text-gray-600">{etiqueta}</p>
              <p className={`text-3xl font-semibold ${tono}`}>{valor}</p>
            </Card>
          ))}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <Field id="filtro-estado" etiqueta="Filtrar por estado" className="w-full sm:w-56">
          <Select value={estado} onChange={(evento) => setEstado(evento.target.value)} opciones={FILTROS} />
        </Field>
        {data && !error && (
          <p aria-live="polite" className="text-sm text-gray-600">
            {textoTotal(total)}
          </p>
        )}
      </div>

      {contenido}

      <ClinicaForm abierto={formAbierto} onCerrar={() => setFormAbierto(false)} onCreada={alCrear} />

      <ConfirmDialog
        abierto={Boolean(pendiente)}
        titulo={suspendiendo ? 'Suspender clínica' : 'Reactivar clínica'}
        mensaje={
          suspendiendo
            ? `Al suspender «${pendiente?.clinica.nombre}», su personal perderá el acceso a la plataforma y la clínica desaparecerá del buscador público. Podrás reactivarla cuando quieras.`
            : `Al reactivar «${pendiente?.clinica.nombre}», su personal podrá volver a entrar y la clínica reaparecerá en el buscador público.`
        }
        textoConfirmar={suspendiendo ? 'Suspender' : 'Reactivar'}
        peligro={suspendiendo}
        cargando={cambio.enviando}
        onConfirmar={confirmarCambio}
        onCancelar={cancelarCambio}
      >
        {cambio.error && (
          <Alert tipo="error" className="mt-3">
            {cambio.error.mensaje}
          </Alert>
        )}
      </ConfirmDialog>
    </>
  );
}
