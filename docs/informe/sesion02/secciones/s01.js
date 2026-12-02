'use strict';

// Sección 1 — Contexto y alcance.

const { h1, parrafo, lista, tabla, caja, estado, refTabla } = require('../util2');
const d = require('../datos-hito1'); // cifras del 19-11-2026 (antes de implementar la propuesta)
const actual = require('../../datos'); // cifras vigentes, solo para la nota de actualización

module.exports = [
  h1('Contexto y alcance'),

  parrafo(
    '**Problema.** Las clínicas veterinarias pequeñas organizan su agenda, su catálogo de servicios y la relación con los dueños de las mascotas ' +
      'con medios dispersos (papel o mensajería), sin controlar la disponibilidad de cada veterinario ni presentar una imagen propia. ' +
      '**VetSaaS** es una plataforma SaaS multi-clínica: cada clínica es un inquilino (~tenant~) con su personal, su catálogo, sus citas y su marca blanca ' +
      '(logotipo y colores), mientras que los clientes —los dueños de las mascotas— son globales y pueden reservar en cualquier clínica activa.'
  ),
  parrafo('**Usuarios y roles.** Cuatro roles con permisos diferenciados:', { keepNext: true, despues: 60 }),
  ...lista([
    '`SUPER_ADMIN`: crea, suspende y reactiva clínicas; no lee historias clínicas.',
    '`ADMIN_CLINICA`: gestiona el equipo, el catálogo, la marca y la agenda de su clínica.',
    '`VETERINARIO`: atiende sus citas, inicia videollamadas y registra la historia clínica.',
    '`CLIENTE`: registra mascotas, busca clínicas y reserva citas; es global.',
  ]),

  ...caja(
    'Qué es existente y qué es propuesto',
    [
      '**El sistema base ya existe y está probado; este documento presenta además la propuesta de evolución (5 mejoras) como DISEÑO, no como funcionalidad implementada.**',
      `Existente: ${d.openapi.operaciones} operaciones REST, ${d.bd.modelos} entidades y ${d.bd.enums} enumeraciones; backend con ${d.backend.suites} suites y ${d.backend.tests} pruebas (${d.pct(d.backend.cobertura.lineas)} de líneas) ` +
        `y frontend con ${d.frontend.archivosTest} archivos y ${d.frontend.tests} pruebas (mediciones del ${d.FECHA_MEDICION}). ` +
        'Propuesto: lo marcado «Propuesto» en las tablas (columna Estado) y en verde en las figuras. Fuentes: schema.prisma, informe técnico y docs/PLAN_MEJORAS.md.',
    ],
    'aviso'
  ),

  ...caja(
    'Nota de actualización',
    [
      `**Este documento conserva el estado del Hito 1 (${d.FECHA_MEDICION}).** Las cifras de «lo existente» (${d.openapi.operaciones} operaciones, ${d.bd.modelos} entidades, ${d.backend.suites} suites y ${d.backend.tests} pruebas) y la etiqueta «Propuesto» corresponden a esa fecha, cuando la propuesta era solo diseño.`,
      `**Después se implementó y probó la propuesta** (RF-45 a RF-63 y RNF-14 a RNF-17). El sistema actual (medición del ${actual.FECHA_MEDICION}) tiene ${actual.openapi.operaciones} operaciones, ${actual.bd.modelos} entidades, ${actual.bd.enums} enumeraciones y ${actual.bd.migraciones} migraciones; el backend, ${actual.backend.suites} suites y ${actual.backend.tests} pruebas, y el frontend, ${actual.frontend.archivosTest} archivos y ${actual.frontend.tests} pruebas. ` +
        'Se añadió además un endurecimiento que esta propuesta no incluía (RNF-18 a RNF-20): cabeceras de seguridad con límite de intentos de inicio de sesión, registros estructurados, análisis de código con ESLint e integración continua.',
      'El estado vigente, la evidencia y lo que aún no se ha verificado (despliegue, subida de logotipo desde un navegador real y flujo completo de reserva) están en el informe técnico, secciones 5 y 10.',
    ],
    'aviso'
  ),

  parrafo(`**Las cinco mejoras propuestas** se resumen en la ${refTabla('mejoras')}.`, { keepNext: true }),
  ...tabla({
    clave: 'mejoras',
    titulo: 'Mejoras propuestas y requerimientos que las cubren.',
    fuente: 8,
    columnas: [
      { t: '#', w: 4, a: 'centro' },
      { t: 'Mejora', w: 62 },
      { t: 'Requerimientos', w: 20, a: 'centro' },
      { t: 'Estado', w: 14, a: 'centro' },
    ],
    filas: [
      ['1', 'Búsqueda de clínicas por la necesidad de la mascota (sin IA generativa).', 'RF-45 a RF-48', estado('Propuesto')],
      ['2', 'Solicitudes de reserva con bandeja del veterinario.', 'RF-49 a RF-54', estado('Propuesto')],
      ['3', 'Logotipo por archivo y tres plantillas de ficha pública.', 'RF-58 a RF-62', estado('Propuesto')],
      ['4', 'Confirmación previa en acciones con datos personales.', 'RF-63', estado('Propuesto')],
      ['5', 'El personal programa citas para sus pacientes y el cliente las ve.', 'RF-55 a RF-57', estado('Propuesto')],
    ],
  }),

  parrafo(
    '**Qué se entrega en este hito** (Hito 1: propuesta y diseño técnico): requerimientos existentes (RF-01 a RF-44, RNF-01 a RNF-13) y propuestos (RF-45 a RF-63, RNF-14 a RNF-17) con sus reglas de negocio; ' +
      'modelo de datos «antes» y «después»; arquitectura y decisiones; flujos de diseño (estados y secuencia); API, interfaz y plan de trabajo.'
  ),
];
