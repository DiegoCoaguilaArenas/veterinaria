import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import PaginaAdministracion from '../../components/superadmin/PaginaAdministracion';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import ErrorState from '../../components/ui/ErrorState';
import Field from '../../components/ui/Field';
import Input from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import Skeleton from '../../components/ui/Skeleton';
import Textarea from '../../components/ui/Textarea';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { guardarFichaInformativa, listarClinicas, obtenerFichaInformativaAdmin } from '../../services/clinicaService';

const DESCRIPCION_MAX = 600;
const HORARIO_MAX = 150;
const CAMPOS = ['descripcion', 'sitioWeb', 'facebook', 'instagram', 'horarioTexto'];
const ENLACES = [
  { campo: 'sitioWeb', id: 'ficha-web', etiqueta: 'Sitio web' },
  { campo: 'facebook', id: 'ficha-facebook', etiqueta: 'Facebook' },
  { campo: 'instagram', id: 'ficha-instagram', etiqueta: 'Instagram' },
];

const aValores = (ficha) => Object.fromEntries(CAMPOS.map((c) => [c, ficha?.[c] ?? '']));

/** Formulario de la ficha de UNA clínica: se remonta (key) al cambiar de clínica. */
function FormularioFicha({ clinica, ficha, onGuardada }) {
  const [valores, setValores] = useState(() => aValores(ficha));
  const guardar = useMutation((v) => guardarFichaInformativa(clinica.id, v), {
    mensajeExito: 'Ficha informativa guardada',
    onExito: onGuardada,
  });
  useEffect(() => setValores(aValores(ficha)), [ficha]);

  const cambiar = (campo) => (e) => {
    setValores((previo) => ({ ...previo, [campo]: e.target.value }));
    if (guardar.error) guardar.limpiar();
  };
  const hayCambios = JSON.stringify(valores) !== JSON.stringify(aValores(ficha));
  const error = (campo) => guardar.erroresCampo[campo];
  const generico = guardar.error && guardar.error.codigo !== 'VALIDATION_ERROR' ? guardar.error.mensaje : null;

  return (
    <form
      noValidate
      aria-label={`Ficha informativa de ${clinica.nombre}`}
      onSubmit={(e) => {
        e.preventDefault();
        guardar.ejecutar(valores);
      }}
      className="flex flex-col gap-4"
    >
      {generico && <Alert tipo="error">{generico}</Alert>}
      <Field
        id="ficha-descripcion"
        etiqueta="Descripción"
        error={error('descripcion')}
        ayuda={`Presentación breve de la clínica, en texto plano. ${valores.descripcion.length}/${DESCRIPCION_MAX}`}
      >
        <Textarea rows={4} maxLength={DESCRIPCION_MAX} value={valores.descripcion} onChange={cambiar('descripcion')} />
      </Field>
      <Field
        id="ficha-horario"
        etiqueta="Horario general"
        error={error('horarioTexto')}
        ayuda="Texto libre (no es el horario de los veterinarios). Ej.: Lunes a sábado de 9:00 a 19:00."
      >
        <Input maxLength={HORARIO_MAX} value={valores.horarioTexto} onChange={cambiar('horarioTexto')} autoComplete="off" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        {ENLACES.map(({ campo, id, etiqueta }) => (
          <Field key={campo} id={id} etiqueta={etiqueta} error={error(campo)} ayuda="Empieza por http:// o https://">
            <Input type="url" inputMode="url" maxLength={255} value={valores[campo]} onChange={cambiar(campo)} autoComplete="off" />
          </Field>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button variante="secundario" disabled={!hayCambios || guardar.enviando} onClick={() => setValores(aValores(ficha))}>
          Descartar cambios
        </Button>
        <Button type="submit" icono={Save} cargando={guardar.enviando} disabled={!hayCambios}>
          Guardar ficha
        </Button>
      </div>
    </form>
  );
}

/**
 * Ficha informativa (SUPER_ADMIN): descripción, horario general, sitio web y redes de cada clínica, que se ven en su página
 * pública. Guardar REEMPLAZA la ficha completa (un campo vacío se borra).
 */
export default function FichaInformativa() {
  const clinicas = useFetch((signal) => listarClinicas({}, { signal }), []);
  const lista = clinicas.data?.data ?? [];
  const [elegida, setElegida] = useState('');
  const idActual = elegida || lista[0]?.id || '';
  const clinica = lista.find((c) => c.id === idActual);
  const ficha = useFetch((signal) => obtenerFichaInformativaAdmin(idActual, { signal }), [idActual], { enabled: Boolean(idActual) });

  let contenido;
  if (clinicas.error) {
    contenido = <ErrorState titulo="No pudimos cargar las clínicas" error={clinicas.error} onRetry={clinicas.refetch} />;
  } else if (!clinicas.data) {
    contenido = <Skeleton className="h-64 w-full" />;
  } else if (lista.length === 0) {
    contenido = <Alert tipo="info">Todavía no hay clínicas: crea la primera en la pestaña «Veterinarias».</Alert>;
  } else {
    contenido = (
      <>
        <Field id="ficha-clinica" etiqueta="Clínica" className="mb-5 max-w-md">
          <Select
            value={idActual}
            onChange={(e) => setElegida(e.target.value)}
            opciones={lista.map((c) => ({ valor: c.id, etiqueta: c.estado === 'SUSPENDIDA' ? `${c.nombre} (suspendida)` : c.nombre }))}
          />
        </Field>
        <Card>
          {ficha.error ? (
            <ErrorState titulo="No pudimos cargar la ficha" error={ficha.error} onRetry={ficha.refetch} />
          ) : !ficha.data ? (
            <Skeleton className="h-56 w-full" />
          ) : (
            <FormularioFicha key={idActual} clinica={clinica} ficha={ficha.data} onGuardada={ficha.setData} />
          )}
        </Card>
      </>
    );
  }

  return (
    <PaginaAdministracion
      titulo="Ficha informativa"
      descripcion="La presentación de cada clínica en su página pública: descripción, horario general, sitio web y redes."
    >
      {contenido}
    </PaginaAdministracion>
  );
}
