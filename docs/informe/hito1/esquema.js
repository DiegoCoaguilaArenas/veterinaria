'use strict';

/**
 * esquema.js — lee backend/prisma/schema.prisma y devuelve las entidades, sus atributos y las relaciones.
 *
 * Es la ÚNICA fuente del modelo de datos del documento del Hito 1: las tablas de atributos y los diagramas
 * entidad-relación salen de aquí, así que no pueden diferir entre sí ni del esquema real.
 */

const fs = require('fs');
const path = require('path');

const RUTA_ESQUEMA = path.join(__dirname, '..', '..', '..', 'backend', 'prisma', 'schema.prisma');

/** Tipo SQL legible (PostgreSQL) a partir del tipo Prisma y de su atributo nativo @db. */
function tipoSql(tipoPrisma, db, esEnum) {
  if (esEnum) return 'ENUM';
  if (db) {
    const m = db.match(/^(\w+)(?:\(([^)]*)\))?$/);
    const base = m[1];
    const arg = m[2] ? m[2].replace(/\s+/g, '') : '';
    const mapa = { Uuid: 'UUID', VarChar: 'VARCHAR', Text: 'TEXT', Decimal: 'DECIMAL', Timestamptz: 'TIMESTAMPTZ', Date: 'DATE', ByteA: 'BYTEA' };
    const nombre = mapa[base] || base.toUpperCase();
    return arg ? `${nombre}(${arg})` : nombre;
  }
  const mapa = { Int: 'INT', Boolean: 'BOOLEAN', String: 'VARCHAR', DateTime: 'TIMESTAMPTZ', Decimal: 'DECIMAL', Bytes: 'BYTEA', Float: 'DOUBLE' };
  return mapa[tipoPrisma] || tipoPrisma.toUpperCase();
}

function parsear(fuente = fs.readFileSync(RUTA_ESQUEMA, 'utf8')) {
  const lineas = fuente.split(/\r?\n/);
  const nombresModelos = new Set([...fuente.matchAll(/^model\s+(\w+)\s*\{/gm)].map((m) => m[1]));
  const enums = {};
  const modelos = [];

  for (let i = 0; i < lineas.length; i += 1) {
    const l = lineas[i].trim();

    const me = l.match(/^enum\s+(\w+)\s*\{/);
    if (me) {
      const valores = [];
      i += 1;
      while (!lineas[i].trim().startsWith('}')) {
        const t = lineas[i].trim();
        if (t && !t.startsWith('//') && !t.startsWith('@@')) valores.push(t.split(/\s+/)[0]);
        i += 1;
      }
      enums[me[1]] = valores;
      continue;
    }

    const mm = l.match(/^model\s+(\w+)\s*\{/);
    if (!mm) continue;
    const modelo = { nombre: mm[1], tabla: mm[1], campos: [], unicos: [] };
    i += 1;
    while (!lineas[i].trim().startsWith('}')) {
      const t = lineas[i].trim().replace(/\s+\/\/.*$/, '');
      i += 1;
      if (!t || t.startsWith('//')) continue;
      if (t.startsWith('@@')) {
        const mapa = t.match(/^@@map\("([^"]+)"\)/);
        if (mapa) modelo.tabla = mapa[1];
        const uni = t.match(/^@@unique\(\[([^\]]+)\]\)/);
        if (uni) modelo.unicos.push(uni[1].split(',').map((s) => s.trim()));
        continue;
      }
      const mc = t.match(/^(\w+)\s+(\w+)(\[\]|\?)?\s*(.*)$/);
      if (!mc) continue;
      const [, nombre, tipo, sufijo = '', attrs] = mc;
      const esRelacion = nombresModelos.has(tipo);
      const campo = { nombre, tipoPrisma: tipo, opcional: sufijo === '?', lista: sufijo === '[]', esRelacion, attrs };
      if (esRelacion) {
        const rel = attrs.match(/@relation\((?:"[^"]*",\s*)?fields:\s*\[([^\]]+)\]/);
        campo.fkCampos = rel ? rel[1].split(',').map((s) => s.trim()) : null;
        campo.destino = tipo;
      } else {
        const map = attrs.match(/@map\("([^"]+)"\)/);
        const db = attrs.match(/@db\.(\w+(?:\([^)]*\))?)/);
        campo.columna = map ? map[1] : nombre;
        campo.pk = /@id\b/.test(attrs);
        campo.unico = /@unique\b/.test(attrs);
        campo.esEnum = Boolean(enums[tipo]); // las enumeraciones se declaran antes que los modelos
        campo.tipo = tipoSql(tipo, db ? db[1] : null, campo.esEnum);
      }
      modelo.campos.push(campo);
    }
    modelos.push(modelo);
  }

  // Segunda pasada: claves foráneas y relaciones.
  const relaciones = [];
  for (const m of modelos) {
    for (const c of m.campos.filter((x) => x.esRelacion && x.fkCampos)) {
      for (const fk of c.fkCampos) {
        const campoFk = m.campos.find((x) => x.nombre === fk);
        campoFk.fk = c.destino;
        relaciones.push({
          hijo: m.nombre,
          padre: c.destino,
          campoFk: campoFk.columna,
          opcional: campoFk.opcional,
          unica: campoFk.unico,
          nombreRelacion: c.nombre,
        });
      }
    }
    m.columnas = m.campos.filter((x) => !x.esRelacion);
  }
  // Enumeraciones: completa los valores en los campos.
  for (const m of modelos) for (const c of m.columnas) if (enums[c.tipoPrisma]) c.valores = enums[c.tipoPrisma];

  return { modelos, enums, relaciones };
}

module.exports = { parsear, RUTA_ESQUEMA };
