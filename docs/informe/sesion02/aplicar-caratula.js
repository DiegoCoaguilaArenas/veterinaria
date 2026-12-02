'use strict';

/**
 * aplicar-caratula.js — sustituye la portada generada por la carátula oficial de la universidad.
 *
 * Toma `sesion02/caratula/CARATULA.docx` (carátula entregada por el equipo, sin modificar) y la incrusta como
 * primera sección del .docx generado, cambiando SOLO el título del tema. El resto (universidad, escuela,
 * asignatura, docente, alumnos, lugar y periodo, logotipos y líneas) se conserva tal cual.
 *
 * Cómo lo hace (a nivel de paquete OOXML, con `fflate`, que ya viene con `docx`):
 *  - copia los párrafos de la carátula y deja la primera sección con el tamaño y márgenes de la carátula;
 *  - copia sus imágenes (con nombres nuevos) y su lista con viñetas (con numId nuevo, sin tocar las existentes);
 *  - fija en cada párrafo lo que la carátula heredaba de sus estilos propios (espacio posterior 0 y texto negro),
 *    porque el documento de la sesión 2 usa otros valores por defecto (Calibri, gris oscuro, 6 pt de espacio);
 *  - quita el hipervínculo vacío del campus y los identificadores de revisión, y renumera los `docPr`.
 */

const fs = require('fs');
const { unzipSync, zipSync, strFromU8, strToU8 } = require('fflate');

const escapar = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Devuelve `valor` si existe; si no, lanza un error claro (evita publicar un documento a medias). */
function exigir(valor, mensaje) {
  if (!valor) throw new Error(`aplicar-caratula: ${mensaje}`);
  return valor;
}

function aplicarCaratula({ docxSalida, docxCaratula, titulo }) {
  const sal = unzipSync(fs.readFileSync(docxSalida));
  const car = unzipSync(fs.readFileSync(docxCaratula));

  // --- 1. Cuerpo de la carátula --------------------------------------------------------------------
  const xmlCar = strFromU8(car['word/document.xml']);
  const ini = xmlCar.indexOf('<w:body>') + '<w:body>'.length;
  const fin = xmlCar.lastIndexOf('<w:sectPr');
  exigir(ini > 7 && fin > ini, 'no se encontró el cuerpo de la carátula');
  let cuerpo = xmlCar.slice(ini, fin).replace(/<w:p\/>\s*$/, ''); // sin el párrafo vacío final (lo sustituye el de sección)
  const sectCar = exigir(xmlCar.slice(fin).match(/<w:sectPr[\s\S]*?<\/w:sectPr>/), 'la carátula no tiene sectPr')[0];
  const pgSz = exigir(sectCar.match(/<w:pgSz[^>]*\/>/), 'sin pgSz')[0];
  const pgMar = exigir(sectCar.match(/<w:pgMar[^>]*\/>/), 'sin pgMar')[0];

  // --- 2. Título del tema: un solo run con el formato del original --------------------------------
  const reParrafoTitulo = /<w:p [^>]*>(?:(?!<\/w:p>)[\s\S])*?Despliegue de una aplicaci(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/;
  const parrafoTitulo = exigir(cuerpo.match(reParrafoTitulo), 'no se encontró el título original de la carátula')[0];
  const pPr = exigir(parrafoTitulo.match(/<w:pPr>[\s\S]*?<\/w:pPr>/), 'título sin pPr')[0];
  const rPr = exigir(parrafoTitulo.match(/<w:r>(<w:rPr>[\s\S]*?<\/w:rPr>)<w:t/), 'título sin rPr')[1];
  cuerpo = cuerpo.replace(parrafoTitulo, `<w:p>${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escapar(titulo)}</w:t></w:r></w:p>`);

  // --- 3. Limpieza: hipervínculo vacío, revisiones e identificadores -------------------------------
  cuerpo = cuerpo
    .replace(/<w:hyperlink [^>]*\/>/g, '')
    .replace(/<w:proofErr [^>]*\/>/g, '')
    .replace(/ w:rsid\w*="[0-9A-Fa-f]+"/g, '')
    .replace(/ w14:(paraId|textId)="[0-9A-Fa-f]+"/g, '')
    .replace(/<wp:docPr id="(\d+)"/g, (_, n) => `<wp:docPr id="${9000 + Number(n)}"`);

  // --- 4. Lo que la carátula heredaba de sus propios estilos ----------------------------------------
  // (a) espacio posterior 0 (su estilo no lo define; el de la sesión 2 pone 110 twips)
  cuerpo = cuerpo.replace(/<w:spacing ([^>]*?)\/>/g, (m, attrs) => (/w:after=/.test(attrs) ? m : `<w:spacing ${attrs.trim()} w:after="0"/>`));
  // (b) texto en negro (el estilo de la sesión 2 usa gris oscuro por defecto); respeta los colores propios (docente)
  cuerpo = cuerpo.replace(/<w:rPr>((?:(?!<\/w:rPr>)[\s\S])*?)<\/w:rPr>/g, (m, interior) =>
    /<w:color /.test(interior) || !/<w:sz /.test(interior) ? m : `<w:rPr>${interior.replace('<w:sz ', '<w:color w:val="000000"/><w:sz ')}</w:rPr>`
  );

  // --- 5. Imágenes: copiar con nombre nuevo y reasignar relaciones ---------------------------------
  const relCar = strFromU8(car['word/_rels/document.xml.rels']);
  let relSal = strFromU8(sal['word/_rels/document.xml.rels']);
  const nuevas = [];
  for (const m of relCar.matchAll(/<Relationship [^>]*Id="(rId\d+)"[^>]*Type="[^"]*\/image"[^>]*Target="([^"]+)"[^>]*\/>/g)) {
    const [, id, destino] = m;
    const origen = `word/${destino}`;
    exigir(car[origen], `falta la imagen ${origen} de la carátula`);
    const nombre = `caratula-${destino.split('/').pop()}`;
    const nuevoId = `rIdCar${id.replace('rId', '')}`;
    sal[`word/media/${nombre}`] = car[origen];
    nuevas.push(`<Relationship Id="${nuevoId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${nombre}"/>`);
    cuerpo = cuerpo.split(`r:embed="${id}"`).join(`r:embed="${nuevoId}"`);
  }
  exigir(nuevas.length > 0, 'la carátula no tiene imágenes');
  relSal = relSal.replace('</Relationships>', `${nuevas.join('')}</Relationships>`);
  sal['word/_rels/document.xml.rels'] = strToU8(relSal);

  // --- 6. Lista con viñetas: copiar la definición con ids propios -----------------------------------
  const numCar = strFromU8(car['word/numbering.xml']);
  const abstracto = exigir(numCar.match(/<w:abstractNum w:abstractNumId="0"[\s\S]*?<\/w:abstractNum>/), 'sin abstractNum 0 en la carátula')[0].replace(
    'w:abstractNumId="0"',
    'w:abstractNumId="90"'
  ).replace(/<w:nsid w:val="[0-9A-Fa-f]+"\/>/, '<w:nsid w:val="5D1D6B90"/>').replace(/<w:tmpl [^>]*\/>/, '');
  let numSal = strFromU8(sal['word/numbering.xml']);
  const primerNum = numSal.indexOf('<w:num ');
  exigir(primerNum > 0, 'numbering.xml sin <w:num>');
  numSal = numSal.slice(0, primerNum) + abstracto + numSal.slice(primerNum);
  numSal = numSal.replace('</w:numbering>', '<w:num w:numId="90"><w:abstractNumId w:val="90"/></w:num></w:numbering>');
  sal['word/numbering.xml'] = strToU8(numSal);
  cuerpo = cuerpo.replace(/<w:numId w:val="1"\/>/g, '<w:numId w:val="90"/>');

  // --- 7. Sustituir la primera sección del documento generado ---------------------------------------
  let xmlSal = strFromU8(sal['word/document.xml']);
  const iniSal = xmlSal.indexOf('<w:body>') + '<w:body>'.length;
  const posSect = xmlSal.indexOf('<w:sectPr');
  exigir(iniSal > 7 && posSect > iniSal, 'no se encontró la primera sección del documento generado');
  const finParrafo = xmlSal.indexOf('</w:p>', posSect) + '</w:p>'.length; // el párrafo que cierra la sección 1
  const cierre =
    '<w:p><w:pPr><w:spacing w:line="276" w:lineRule="auto" w:after="0"/>' +
    '<w:rPr><w:rFonts w:ascii="Arial" w:eastAsia="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:color w:val="000000"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>' +
    `<w:sectPr>${pgSz}${pgMar}<w:cols w:space="720"/></w:sectPr></w:pPr></w:p>`;
  xmlSal = xmlSal.slice(0, iniSal) + cuerpo + cierre + xmlSal.slice(finParrafo);
  sal['word/document.xml'] = strToU8(xmlSal);

  // --- 8. Empaquetar ([Content_Types].xml primero) --------------------------------------------------
  const ordenado = { '[Content_Types].xml': sal['[Content_Types].xml'] };
  Object.keys(sal).forEach((k) => {
    if (k !== '[Content_Types].xml') ordenado[k] = sal[k];
  });
  fs.writeFileSync(docxSalida, Buffer.from(zipSync(ordenado, { level: 6 })));
}

module.exports = { aplicarCaratula };
