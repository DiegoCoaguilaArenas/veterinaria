import { useState } from 'react';
import { CircleAlert, CircleCheck } from 'lucide-react';
import Badge from '../ui/Badge';
import { claseBoton } from '../ui/Button';
import { PLANTILLAS, normalizarPlantilla } from '../../utils/plantillas';
import { colorContraste, hexToRgbChannels } from '../../utils/tema';
import { contrasteSobre, formatoRatio } from './contraste';
import MiniaturaPlantilla from './MiniaturaPlantilla';

function iniciales(nombre = '') {
  return (
    nombre
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('') || '?'
  );
}

function Logo({ url, nombre }) {
  const [roto, setRoto] = useState(false);
  if (url && !roto) {
    return (
      <img src={url} alt="" onError={() => setRoto(true)} className="h-10 w-10 shrink-0 rounded-full bg-white object-cover" />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-gray-900"
    >
      {iniciales(nombre)}
    </span>
  );
}

function FilaContraste({ etiqueta, hex }) {
  const contraste = contrasteSobre(hex);
  if (!contraste) return null;
  const Icono = contraste.cumple ? CircleCheck : CircleAlert;
  return (
    <li className={`flex items-start gap-2 text-sm ${contraste.cumple ? 'text-green-800' : 'text-amber-900'}`}>
      <Icono size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
      <span>
        {contraste.cumple
          ? `Contraste del texto sobre el color ${etiqueta}: ${formatoRatio(contraste.ratio)}:1 (cumple WCAG AA).`
          : `Aviso: el texto sobre el color ${etiqueta} tendrá poco contraste (${formatoRatio(contraste.ratio)}:1; WCAG AA pide al menos 4,5:1). Prueba con un tono más oscuro o más claro.`}
      </span>
    </li>
  );
}

/**
 * Vista previa en vivo de la marca. NO toca el documento: fija sus propias variables CSS en su contenedor
 * (`style`), de modo que botón, badge, cabecera y miniatura de la plantilla se pintan con los colores del borrador y
 * el resto de la página conserva la marca guardada hasta que el administrador guarde.
 * La plantilla se representa con una miniatura esquemática (una vista reducida, no la ficha real).
 *
 * Props: nombre, logo (URL absoluta ya resuelta, o null), colorPrimario, colorSecundario, plantilla
 * (valores del borrador; los colores inválidos se ignoran).
 */
export default function VistaPreviaMarca({ nombre, logo = null, colorPrimario, colorSecundario, plantilla }) {
  const primario = hexToRgbChannels(colorPrimario);
  const secundario = hexToRgbChannels(colorSecundario);

  const estilo = {};
  if (primario) {
    estilo['--color-primary'] = primario;
    estilo['--color-on-primary'] = colorContraste(primario);
  }
  if (secundario) {
    estilo['--color-secondary'] = secundario;
    estilo['--color-on-secondary'] = colorContraste(secundario);
  }

  const clave = normalizarPlantilla(plantilla);
  const infoPlantilla = PLANTILLAS.find((p) => p.clave === clave);

  return (
    <section aria-label="Vista previa de la marca" style={estilo} className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="flex items-center gap-3 bg-primary px-4 py-3 text-primary-foreground">
        <Logo key={logo ?? ''} url={logo} nombre={nombre} />
        <span className="min-w-0 truncate text-base font-semibold">{nombre?.trim() || 'Nombre de tu clínica'}</span>
      </div>

      <div className="flex flex-col gap-4 p-4">
        <p className="text-sm text-gray-600" aria-hidden="true">
          Así verán tus clientes los botones y las etiquetas de tu clínica.
        </p>
        <div className="flex flex-wrap items-center gap-3" aria-hidden="true">
          <span className={claseBoton({})}>Reservar cita</span>
          <Badge tono="primario">Confirmada</Badge>
          <Badge tono="acento">Destacado</Badge>
        </div>

        <figure className="flex items-center gap-3 border-t border-gray-100 pt-3">
          <MiniaturaPlantilla clave={clave} className="w-36 shrink-0 rounded-md border border-gray-200" />
          <figcaption className="text-sm text-gray-700">
            Tu ficha pública usará la plantilla <strong className="font-semibold text-gray-900">{infoPlantilla?.nombre}</strong>.
            <span className="block text-xs text-gray-600">Es un esquema: el contenido real viene de tu clínica.</span>
          </figcaption>
        </figure>

        <ul className="flex flex-col gap-2 border-t border-gray-100 pt-3" aria-label="Contraste de los colores">
          <FilaContraste etiqueta="primario" hex={colorPrimario} />
          <FilaContraste etiqueta="secundario" hex={colorSecundario} />
        </ul>
      </div>
    </section>
  );
}
