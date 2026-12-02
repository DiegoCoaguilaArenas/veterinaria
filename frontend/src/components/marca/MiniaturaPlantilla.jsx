/*
 * Miniaturas esquemáticas de las plantillas de la ficha (SVG, decorativas: `aria-hidden`).
 * Usan los colores de marca del contexto (`fill-primary`), así que dentro de VistaPreviaMarca reflejan el borrador.
 */

const PAPEL = 'fill-white stroke-gray-300';
const TINTA = 'fill-gray-300';
const TINTA_SUAVE = 'fill-gray-200';

function Clasica() {
  return (
    <>
      <rect x="0.5" y="0.5" width="119" height="89" rx="5" className={PAPEL} />
      {/* Logo + título */}
      <rect x="30" y="8" width="12" height="12" rx="3" className="fill-primary" />
      <rect x="46" y="10" width="42" height="4" rx="2" className="fill-gray-500" />
      <rect x="46" y="16" width="26" height="3" rx="1.5" className={TINTA} />
      {/* Tarjeta de contacto con filete */}
      <rect x="30" y="25" width="60" height="16" rx="3" className="fill-gray-100" />
      <rect x="30" y="25" width="2.5" height="16" rx="1" className="fill-primary" />
      <rect x="37" y="30" width="38" height="3" rx="1.5" className={TINTA} />
      <rect x="37" y="35" width="26" height="3" rx="1.5" className={TINTA} />
      {/* Botón */}
      <rect x="30" y="45" width="26" height="7" rx="3.5" className="fill-primary" />
      {/* Catálogo 2 x 2 */}
      <rect x="30" y="57" width="29" height="13" rx="3" className="fill-gray-100" />
      <rect x="61" y="57" width="29" height="13" rx="3" className="fill-gray-100" />
      <rect x="30" y="72" width="29" height="13" rx="3" className="fill-gray-100" />
      <rect x="61" y="72" width="29" height="13" rx="3" className="fill-gray-100" />
      <circle cx="36" cy="63.5" r="3" className="fill-primary" opacity="0.35" />
      <circle cx="67" cy="63.5" r="3" className="fill-primary" opacity="0.35" />
      <circle cx="36" cy="78.5" r="3" className="fill-primary" opacity="0.35" />
      <circle cx="67" cy="78.5" r="3" className="fill-primary" opacity="0.35" />
    </>
  );
}

function Editorial() {
  return (
    <>
      <rect x="0.5" y="0.5" width="119" height="89" rx="5" className={PAPEL} />
      {/* Portada a todo ancho con el color de marca */}
      <path d="M1 6a5 5 0 0 1 5-5h108a5 5 0 0 1 5 5v33a10 10 0 0 1-10 10H11A10 10 0 0 1 1 39Z" className="fill-primary" />
      <rect x="10" y="9" width="17" height="17" rx="5" className="fill-white" />
      <rect x="10" y="32" width="64" height="6" rx="3" className="fill-white" />
      <rect x="10" y="41" width="36" height="3" rx="1.5" className="fill-white" opacity="0.7" />
      {/* Botón redondeado */}
      <rect x="24" y="54" width="34" height="8" rx="4" className="fill-primary" />
      {/* Titular serif + líneas narrativas */}
      <rect x="24" y="68" width="48" height="4.5" rx="2" className="fill-gray-500" />
      <rect x="24" y="75" width="72" height="2.5" rx="1.25" className={TINTA} />
      <rect x="24" y="80" width="64" height="2.5" rx="1.25" className={TINTA} />
      <rect x="24" y="85" width="52" height="2.5" rx="1.25" className={TINTA_SUAVE} />
    </>
  );
}

function Mosaico() {
  return (
    <>
      <rect x="0.5" y="0.5" width="119" height="89" rx="5" className="fill-gray-100 stroke-gray-300" />
      {/* Baldosas */}
      <rect x="6" y="6" width="24" height="18" rx="3" className="fill-white stroke-gray-300" />
      <rect x="10" y="11" width="14" height="3" rx="1.5" className={TINTA} />
      <rect x="10" y="17" width="9" height="3" rx="1.5" className={TINTA} />
      <rect x="33" y="6" width="50" height="18" rx="3" className="fill-white stroke-gray-300" />
      <path d="M37 6v18M45 6v18M53 6v18M61 6v18M69 6v18M77 6v18M33 12h50M33 18h50" className="stroke-primary" opacity="0.25" strokeWidth="0.5" />
      <circle cx="58" cy="15" r="3.5" className="fill-primary" />
      <rect x="6" y="27" width="77" height="14" rx="3" className="fill-white stroke-gray-300" />
      <rect x="10" y="32" width="16" height="6" rx="2" className="fill-primary" opacity="0.8" />
      <rect x="29" y="32" width="16" height="6" rx="2" className="fill-primary" opacity="0.8" />
      <rect x="48" y="32" width="16" height="6" rx="2" className="fill-primary" opacity="0.8" />
      <rect x="6" y="44" width="37" height="40" rx="3" className="fill-white stroke-gray-300" />
      <rect x="45" y="44" width="38" height="40" rx="3" className="fill-white stroke-gray-300" />
      {[50, 57, 64, 71].map((y) => (
        <g key={y}>
          <rect x="10" y={y} width="16" height="2.5" rx="1.25" className={TINTA} />
          <rect x="30" y={y} width="9" height="2.5" rx="1.25" className="fill-gray-500" />
          <rect x="49" y={y} width="16" height="2.5" rx="1.25" className={TINTA} />
          <rect x="69" y={y} width="10" height="2.5" rx="1.25" className="fill-gray-500" />
        </g>
      ))}
      {/* Columna lateral con identidad y reserva */}
      <rect x="87" y="6" width="27" height="30" rx="3" className="fill-primary" />
      <rect x="91" y="10" width="9" height="9" rx="2" className="fill-white" />
      <rect x="91" y="23" width="19" height="3" rx="1.5" className="fill-white" opacity="0.85" />
      <rect x="91" y="29" width="12" height="3" rx="1.5" className="fill-white" opacity="0.6" />
      <rect x="87" y="39" width="27" height="8" rx="2.5" className="fill-white stroke-gray-300" />
      <rect x="87" y="50" width="27" height="9" rx="3" className="fill-primary" />
    </>
  );
}

const DIBUJOS = { CLASICA: Clasica, EDITORIAL: Editorial, MOSAICO: Mosaico };

/** Miniatura de una plantilla (`CLASICA` | `EDITORIAL` | `MOSAICO`). Decorativa: el significado lo da el texto de al lado. */
export default function MiniaturaPlantilla({ clave, className = '' }) {
  const Dibujo = DIBUJOS[clave] ?? Clasica;
  return (
    <svg
      viewBox="0 0 120 90"
      aria-hidden="true"
      focusable="false"
      data-plantilla={clave}
      className={`block h-auto w-full ${className}`}
    >
      <Dibujo />
    </svg>
  );
}
