'use strict';

// Anexo A — Trazabilidad con el documento de la asignatura (solo lo que corresponde a la sesión 2).

const { h1sn, parrafo, tabla, estado, refTabla, refFig } = require('../util2');

const EXI = estado('Existente');
const MIX = estado('Existente y propuesto');

module.exports = [
  h1sn('Anexo A. Trazabilidad con el documento de la asignatura'),
  parrafo(
    `La ${refTabla('trazabilidad')} relaciona los requisitos del documento del proyecto integrador de la Unidad III que corresponden a esta sesión (problema, requerimientos, modelo de datos y arquitectura) con la sección que los cubre (fuente: 1_Proyecto_Integrador_Unidad_III_APIs_REST.pdf).`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'trazabilidad',
    titulo: 'Requisitos del documento de la asignatura y dónde se cubren.',
    fuente: 8,
    columnas: [
      { t: 'Requisito del documento (sección)', w: 46 },
      { t: 'Dónde se cubre', w: 38 },
      { t: 'Estado', w: 16, a: 'centro' },
    ],
    filas: [
      ['Problema real, contexto y usuarios identificados; al menos tres módulos relacionados (§1, §3.2).', 'Sección 1 (problema, roles) y 2.1 (diez módulos, RF-01 a RF-44).', EXI],
      ['Reglas de negocio propias además de CRUD; autenticación y al menos dos roles con permisos diferenciados (§3.2, §6.4).', 'Secciones 1, 2.4, 4.4 y 5 (cuatro roles; estados y transiciones por rol).', MIX],
      ['Requerimientos funcionales mínimos: usuarios, módulos centrales, búsqueda y filtros, roles y validación (§5).', 'Secciones 2.1 y 2.2; búsqueda por cercanía (RF-05) y por necesidad (RF-45).', MIX],
      ['Arquitectura cliente-servidor desacoplada; separar rutas, controladores, servicios y acceso a datos; códigos HTTP y JSON consistente (§4, §6.1).', `Secciones 4.1, 4.2, 5 y 6, y la ${refFig('arquitectura')}.`, MIX],
      ['Modelo relacional con al menos cuatro entidades, claves primarias y foráneas, restricciones y migraciones con Prisma (§6.2).', 'Sección 3: 6 entidades existentes y 8 propuestas.', MIX],
      ['Validación con Zod, manejo centralizado de errores y códigos 200 a 500 (§6.3).', 'Secciones 4.1 y 6 (esquemas `.strict()`, códigos de error nuevos).', MIX],
      ['JWT, bcryptjs, protección por roles y sin secretos en el repositorio (§6.4).', 'Secciones 2.3 (RNF-01 a RNF-03) y 4.4.', EXI],
      ['Fase 1 «Análisis y diseño», entregable «Documento de diseño» y Hito 1 en la sesión 2 (§7, §9, §10).', 'Este documento completo (portada, secciones 1 a 9).', MIX],
    ],
  }),
];
