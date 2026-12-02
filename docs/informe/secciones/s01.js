'use strict';

// Sección 1 — Carátula e integrantes (la portada propiamente dicha la arma generar-informe.js).

const { h1, parrafo, tabla, lista, nota, marcador } = require('../util');
const d = require('../datos');

const M = (t) => `[[COMPLETAR: ${t}]]`;

module.exports = [
  h1('Carátula e integrantes', { pagina: true }),

  parrafo(
    'Informe técnico final del proyecto integrador de la Unidad III de **Plataformas para el desarrollo de aplicaciones**, cuyo enunciado exige analizar, diseñar, desarrollar, probar, ' +
      'documentar y desplegar una plataforma web con una API REST propia (Node.js y Express), una base de datos relacional con Prisma y una interfaz React que consuma esa API. El proyecto se denomina **Clinipet**.'
  ),

  ...tabla({
    clave: 'datos-trabajo',
    titulo: 'Datos generales del trabajo.',
    columnas: [
      { t: 'Campo', w: 28 },
      { t: 'Dato', w: 72 },
    ],
    negritaPrimera: true,
    zebra: false,
    fuente: 10,
    filas: [
      ['Universidad', M('nombre de la universidad')],
      ['Facultad / Escuela profesional', M('facultad y escuela profesional')],
      ['Asignatura', 'Plataformas para el desarrollo de aplicaciones'],
      ['Unidad', 'Unidad III — Desarrollo e integración de plataformas mediante APIs REST (proyecto integrador)'],
      ['Docente', M('nombre del docente')],
      ['Ciclo y sección', M('ciclo y sección')],
      ['Proyecto', 'Clinipet — plataforma SaaS multi-clínica veterinaria'],
      ['Nombre del equipo', M('nombre del equipo')],
      ['Fecha de entrega', M('fecha de entrega')],
      ['Repositorio en GitHub', M('URL del repositorio de GitHub')],
      ['Aplicación desplegada', M('URL de la aplicación desplegada (frontend) y de la API, si se despliega')],
      ['Fecha de las mediciones técnicas', `${d.FECHA_MEDICION} (pruebas, cobertura, lint, compilación, colección Postman y suite contra PostgreSQL)`],
    ],
  }),

  parrafo(
    'Equipos de tres a cuatro integrantes; responsabilidades del enunciado: backend y API; datos (modelo relacional, Prisma y migraciones); frontend; e integración y calidad (pruebas, documentación, seguridad y despliegue). Con tres integrantes pueden combinarse.',
    { keepNext: true }
  ),

  ...tabla({
    clave: 'integrantes',
    titulo: 'Integrantes del equipo y responsabilidades.',
    columnas: [
      { t: 'N.º', w: 6, a: 'centro' },
      { t: 'Apellidos y nombres', w: 34 },
      { t: 'Código', w: 16, a: 'centro' },
      { t: 'Responsabilidad en el proyecto', w: 44 },
    ],
    fuente: 10,
    filas: [1, 2, 3, 4].map((n) => [
      String(n),
      M(`nombre del integrante ${n}`),
      M('código'),
      M('rol'),
    ]),
    origen: 'enunciado del proyecto integrador, apartado 8 (elimine la fila 4 si el equipo es de tres).',
  }),

  nota('Los campos resaltados en amarillo son datos del equipo o del despliegue que deben completarse antes de la entrega.'),
];
