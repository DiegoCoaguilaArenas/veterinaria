import { useState } from 'react';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import LogoUploader from './LogoUploader';
import SelectorEspecialidades from './SelectorEspecialidades';
import SelectorPlantilla from './SelectorPlantilla';
import VistaPreviaMarca from './VistaPreviaMarca';
import { useTenant } from '../../context/TenantProvider';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useMutation } from '../../hooks/useMutation';
import { actualizarMarca } from '../../services/clinicaService';
import { PLANTILLAS, normalizarPlantilla } from '../../utils/plantillas';
import { logoDeClinica, urlHttpSegura } from '../../utils/tema';

const CAMPOS = ['nombre', 'direccion', 'telefono', 'logoUrl', 'colorPrimario', 'colorSecundario', 'plantilla'];
const RE_HEX = /^#[0-9a-f]{6}$/i;
const COLOR_RESPALDO = '#000000'; // el selector nativo exige un #rrggbb válido

const valoresDe = (clinica) => ({
  nombre: clinica.nombre ?? '',
  direccion: clinica.direccion ?? '',
  telefono: clinica.telefono ?? '',
  logoUrl: clinica.logoUrl ?? '',
  colorPrimario: clinica.colorPrimario ?? '',
  colorSecundario: clinica.colorSecundario ?? '',
  plantilla: normalizarPlantilla(clinica.plantilla),
});

/** Espejo de marcaSchema (backend/src/modules/clinicas/clinica.schema.js). */
function validar(v) {
  const e = {};
  const nombre = v.nombre.trim();
  if (nombre.length < 2) e.nombre = 'El nombre debe tener al menos 2 caracteres.';
  else if (nombre.length > 120) e.nombre = 'El nombre no puede superar 120 caracteres.';

  const direccion = v.direccion.trim();
  if (direccion.length < 5) e.direccion = 'La dirección debe tener al menos 5 caracteres.';
  else if (direccion.length > 255) e.direccion = 'La dirección no puede superar 255 caracteres.';

  const telefono = v.telefono.trim();
  if (telefono && (telefono.length < 6 || telefono.length > 30)) e.telefono = 'El teléfono debe tener entre 6 y 30 caracteres.';

  const logo = v.logoUrl.trim();
  if (logo && (!urlHttpSegura(logo) || !/^https?:\/\//i.test(logo))) e.logoUrl = 'Escribe una URL válida que empiece por http:// o https://.';
  else if (logo.length > 500) e.logoUrl = 'La URL no puede superar 500 caracteres.';

  if (!RE_HEX.test(v.colorPrimario.trim())) e.colorPrimario = 'Usa el formato #RRGGBB, por ejemplo #0F766E.';
  if (!RE_HEX.test(v.colorSecundario.trim())) e.colorSecundario = 'Usa el formato #RRGGBB, por ejemplo #F59E0B.';
  return e;
}

/** Solo los campos que cambiaron respecto a la clínica guardada (el PUT del backend es parcial). */
function calcularCambios(v, clinica) {
  const base = valoresDe(clinica);
  const cambios = {};
  const nombre = v.nombre.trim();
  if (nombre !== base.nombre) cambios.nombre = nombre;
  const direccion = v.direccion.trim();
  if (direccion !== base.direccion) cambios.direccion = direccion;
  const telefono = v.telefono.trim();
  if (telefono !== base.telefono) cambios.telefono = telefono === '' ? null : telefono; // null borra el dato
  const logo = v.logoUrl.trim();
  if (logo !== base.logoUrl) cambios.logoUrl = logo === '' ? null : logo;
  for (const campo of ['colorPrimario', 'colorSecundario']) {
    const valor = v[campo].trim();
    if (valor.toLowerCase() !== base[campo].toLowerCase()) cambios[campo] = valor;
  }
  if (v.plantilla !== base.plantilla) cambios.plantilla = v.plantilla;
  return cambios;
}

const nombrePlantilla = (clave) => PLANTILLAS.find((p) => p.clave === clave)?.nombre ?? clave;
const mostrar = (valor) => (valor === null || valor === undefined || valor === '' ? '(vacío)' : String(valor));

/** Filas del resumen de la confirmación: «antes → después» de cada campo que cambia. */
function resumenDeCambios(cambios, clinica) {
  const base = valoresDe(clinica);
  const filas = [];
  const fila = (etiqueta, antes, despues) => filas.push({ etiqueta, valor: `${mostrar(antes)} → ${mostrar(despues)}` });

  if ('nombre' in cambios) fila('Nombre', base.nombre, cambios.nombre);
  if ('direccion' in cambios) fila('Dirección', base.direccion, cambios.direccion);
  if ('telefono' in cambios) fila('Teléfono', base.telefono, cambios.telefono);
  if ('logoUrl' in cambios) fila('URL del logo', base.logoUrl, cambios.logoUrl);
  if (cambios.logoUrl && clinica.logoArchivoUrl) {
    filas.push({ etiqueta: 'Logo subido', valor: 'Se eliminará el archivo y se usará la URL' });
  }
  if ('colorPrimario' in cambios) fila('Color primario', base.colorPrimario, cambios.colorPrimario);
  if ('colorSecundario' in cambios) fila('Color secundario', base.colorSecundario, cambios.colorSecundario);
  if ('plantilla' in cambios) fila('Plantilla', nombrePlantilla(base.plantilla), nombrePlantilla(cambios.plantilla));
  return filas;
}

/** Selector nativo de color + texto hexadecimal sincronizados (Field le pasa id y aria-*). */
function EntradaColor({ id, valor, onChange, nombre, invalido, ...aria }) {
  const valido = RE_HEX.test(valor.trim());
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label={`Selector de color ${nombre}`}
        value={valido ? valor.trim().toLowerCase() : COLOR_RESPALDO}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-gray-300 bg-white p-1"
      />
      <Input
        id={id}
        value={valor}
        maxLength={7}
        spellCheck={false}
        autoComplete="off"
        placeholder="#RRGGBB"
        invalido={invalido}
        onChange={(e) => onChange(e.target.value)}
        {...aria}
      />
    </div>
  );
}

function Seccion({ id, titulo, children }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5">
      <h2 id={id} className="font-marca text-lg font-semibold text-gray-900">
        {titulo}
      </h2>
      {children}
    </section>
  );
}

/**
 * Marca de la clínica: datos de contacto, logo (archivo o URL), colores y plantilla de la ficha, con vista previa
 * en vivo, más las especialidades (que se guardan aparte). Guardar los datos pide confirmación con el resumen de lo
 * que cambia y envía solo los campos modificados; la respuesta re-tematiza el panel (`actualizarClinica`).
 */
export default function MarcaForm({ clinica }) {
  const { actualizarClinica } = useTenant();
  const { confirmar, dialogo } = useConfirmacion();
  const [valores, setValores] = useState(() => valoresDe(clinica));
  const [errores, setErrores] = useState({});

  const { ejecutar, enviando, error, erroresCampo, limpiar } = useMutation(actualizarMarca, {
    mensajeExito: 'Marca actualizada.',
    onExito: (actualizada) => {
      actualizarClinica(actualizada);
      setValores(valoresDe(actualizada));
    },
  });

  const cambios = calcularCambios(valores, clinica);
  const hayCambios = Object.keys(cambios).length > 0;

  function cambiar(campo, valor) {
    setValores((previo) => ({ ...previo, [campo]: valor }));
    setErrores((previo) => (previo[campo] ? { ...previo, [campo]: undefined } : previo));
    if (error) limpiar();
  }

  // Subir o quitar el logo ya guardó en el servidor: la clínica del contexto se actualiza y, como subir un archivo
  // vacía la URL del logo, el borrador de la URL sigue a lo guardado para no mostrarse como un cambio pendiente.
  function alCambiarLogo(actualizada) {
    actualizarClinica(actualizada);
    setValores((previo) => ({ ...previo, logoUrl: actualizada.logoUrl ?? '' }));
  }

  const errorDe = (campo) => errores[campo] ?? erroresCampo[campo];

  // Lo que el servidor reporta sobre algo que no es un input del formulario va a la alerta.
  const sinCampo = Object.entries(erroresCampo)
    .filter(([campo]) => !CAMPOS.includes(campo))
    .map(([, mensaje]) => mensaje);
  let mensajeGeneral = null;
  if (error) {
    if (error.codigo !== 'VALIDATION_ERROR') mensajeGeneral = error.mensaje;
    else if (sinCampo.length > 0) mensajeGeneral = sinCampo.join(' ');
    else if (Object.keys(erroresCampo).length === 0) mensajeGeneral = error.mensaje;
  }

  async function alEnviar(evento) {
    evento.preventDefault();
    const locales = validar(valores);
    setErrores(locales);
    if (Object.keys(locales).length > 0 || !hayCambios) return;

    const ok = await confirmar({
      titulo: 'Guardar los cambios de la marca',
      descripcion: 'Estos cambios se publicarán en la página de tu clínica y en el panel de todo tu equipo.',
      resumen: resumenDeCambios(cambios, clinica),
      aviso: 'El nombre, la dirección y el teléfono los ve cualquier persona que visite tu página pública.',
      textoConfirmar: 'Guardar cambios',
    });
    if (!ok) return;
    await ejecutar(cambios);
  }

  // Si se escribe una URL, esa es la que se guardará (y reemplaza al archivo subido); si no, manda el archivo.
  const urlBorrador = valores.logoUrl.trim();
  const logoVista = urlBorrador ? urlHttpSegura(urlBorrador) : logoDeClinica({ logoArchivoUrl: clinica.logoArchivoUrl });

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-8">
        <form noValidate onSubmit={alEnviar} aria-label="Marca de la clínica" className="flex flex-col gap-8">
          {mensajeGeneral && <Alert tipo="error">{mensajeGeneral}</Alert>}

          <Seccion id="marca-sec-datos" titulo="Datos de la clínica">
            <Field id="marca-nombre" etiqueta="Nombre de la clínica" error={errorDe('nombre')} requerido>
              <Input value={valores.nombre} maxLength={120} autoComplete="off" onChange={(e) => cambiar('nombre', e.target.value)} />
            </Field>

            <Field id="marca-direccion" etiqueta="Dirección" error={errorDe('direccion')} requerido>
              <Input value={valores.direccion} maxLength={255} autoComplete="off" onChange={(e) => cambiar('direccion', e.target.value)} />
            </Field>

            <Field id="marca-telefono" etiqueta="Teléfono" error={errorDe('telefono')} ayuda="Opcional. Déjalo vacío para quitarlo.">
              <Input type="tel" value={valores.telefono} maxLength={30} autoComplete="off" onChange={(e) => cambiar('telefono', e.target.value)} />
            </Field>
          </Seccion>

          <Seccion id="marca-sec-logo" titulo="Logo">
            <LogoUploader clinica={clinica} onCambio={alCambiarLogo} />

            <Field
              id="marca-logo"
              etiqueta="URL del logo"
              error={errorDe('logoUrl')}
              ayuda={
                clinica.logoArchivoUrl
                  ? 'Opcional. Ahora se usa el archivo subido: si guardas una URL, el archivo se elimina y se usa la URL.'
                  : 'Opcional. Debe empezar por http:// o https://. Si subes un archivo, el archivo tiene prioridad. Déjalo vacío para quitarla.'
              }
            >
              <Input type="url" inputMode="url" value={valores.logoUrl} maxLength={500} autoComplete="off" onChange={(e) => cambiar('logoUrl', e.target.value)} />
            </Field>
          </Seccion>

          <Seccion id="marca-sec-colores" titulo="Colores">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field id="marca-color-primario" etiqueta="Color primario" error={errorDe('colorPrimario')} requerido>
                <EntradaColor nombre="primario" valor={valores.colorPrimario} onChange={(v) => cambiar('colorPrimario', v)} />
              </Field>
              <Field id="marca-color-secundario" etiqueta="Color secundario" error={errorDe('colorSecundario')} requerido>
                <EntradaColor nombre="secundario" valor={valores.colorSecundario} onChange={(v) => cambiar('colorSecundario', v)} />
              </Field>
            </div>
          </Seccion>

          <Seccion id="marca-sec-plantilla" titulo="Página pública">
            <SelectorPlantilla valor={valores.plantilla} onChange={(clave) => cambiar('plantilla', clave)} />
            {errorDe('plantilla') && (
              <p role="alert" className="text-sm text-red-700">
                {errorDe('plantilla')}
              </p>
            )}
          </Seccion>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="submit" cargando={enviando} disabled={!hayCambios}>
              Guardar cambios
            </Button>
          </div>
        </form>

        <SelectorEspecialidades
          valor={clinica.especialidades ?? []}
          onGuardado={(claves) => actualizarClinica({ ...clinica, especialidades: claves })}
        />
      </div>

      <div className="lg:sticky lg:top-6 lg:self-start">
        <h2 className="mb-2 text-sm font-semibold text-gray-800">Vista previa</h2>
        <VistaPreviaMarca
          nombre={valores.nombre}
          logo={logoVista}
          colorPrimario={valores.colorPrimario.trim()}
          colorSecundario={valores.colorSecundario.trim()}
          plantilla={valores.plantilla}
        />
        <p className="mt-2 text-xs text-gray-600">La vista previa no cambia el panel hasta que guardes.</p>
      </div>

      {dialogo}
    </div>
  );
}
