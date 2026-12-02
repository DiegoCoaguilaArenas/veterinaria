'use strict';

// Sección 8 — Plan de trabajo, riesgos y alcance excluido.

const { h1, h2, parrafo, lista, tabla, refTabla } = require('../util2');

module.exports = [
  h1('Plan de trabajo'),

  h2('Fases'),
  parrafo(
    `La implementación se organiza en las fases de la ${refTabla('fases')} (esfuerzo relativo: S pequeño, M mediano, L grande). Las del backend van en serie porque comparten la especificación OpenAPI, el catálogo de errores y la colección Postman; tras la base del frontend (F3.0), las fases F3A a F3D pueden avanzar en paralelo.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'fases',
    titulo: 'Fases de la propuesta (solo F0, este diseño, está hecha).',
    fuente: 8,
    columnas: [
      { t: 'Fase', w: 8, a: 'centro' },
      { t: 'Objetivo', w: 82 },
      { t: 'Esfuerzo', w: 10, a: 'centro' },
    ],
    filas: [
      ['F0', 'Propuesta y diseño técnico (este documento y las notas «propuesta» en los planes de diseño).', 'S'],
      ['F1', 'Modelo y base: `schema.prisma`, migración, constantes de estados y etiquetas, simulador de pruebas y seed.', 'M'],
      ['F2', 'Backend en serie: **A** solicitudes, citas del personal y pacientes (L); **B** búsqueda y especialidades (M); **C** logotipo, `storage` con drivers `local` y `bd`, y plantilla (L, por el modelo `Archivo`).', 'L'],
      ['F3', 'Frontend: **3.0** base (servicios, `ConfirmDialog`, `useConfirmacion`); **A** bandeja y citas (L); **B** buscador (M); **C** plantillas y marca (L); **D** confirmaciones restantes (M).', 'L'],
      ['F4', 'Verificación integral, regeneración del informe técnico y de la documentación.', 'M'],
    ],
  }),

  h2('Relación con el cronograma del curso'),
  parrafo(
    `La ${refTabla('cronograma')} ubica cada mejora en la sesión del documento de la asignatura donde se defendería; el sistema base ya cubre esas sesiones.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'cronograma',
    titulo: 'Relación entre las mejoras propuestas y las sesiones del curso.',
    fuente: 8,
    columnas: [
      { t: 'Sesión', w: 10, a: 'centro' },
      { t: 'Contenido del curso', w: 34 },
      { t: 'Qué afecta de la propuesta', w: 56 },
    ],
    filas: [
      ['2', 'Requerimientos, modelo de datos y arquitectura (Hito 1).', 'Este documento: RF-45 a RF-63, modelo antes y después, arquitectura, estados y secuencia.'],
      ['3 a 6', 'Backend, API REST, Prisma, validaciones Zod y reglas de negocio (Hito 2 en la sesión 6).', 'Modelo y migración (F1); solicitudes, pacientes, búsqueda y almacenamiento (F2); esquemas Zod y reglas puras nuevas.'],
      ['7 a 9', 'Autenticación, autorización y seguridad; documentación Swagger/OpenAPI.', 'VETERINARIO crea citas; pacientes con alcance por clínica; validación de archivos y 404 en recursos ajenos; de 42 a 53 operaciones, tag «Pacientes», respuestas binarias y multipart.'],
      ['10', 'Pruebas: Postman, Jest y Supertest.', 'Reglas puras, integración sobre el simulador, Postman y la prueba de concurrencia al aceptar (`tests/db`).'],
      ['11 y 12', 'Frontend React y consumo de la API (Hito 4 en la sesión 12).', 'Bandeja y sondeo, buscador, plantillas, marca y confirmaciones (F3).'],
      ['13 y 14', 'Despliegue y sustentación.', 'Driver `bd` para Docker y Render; informe técnico regenerado una sola vez (F4).'],
    ],
  }),

  h2('Riesgos y alcance excluido'),
  ...lista([
    '**Riesgos:** spam de solicitudes (sin tope por cliente); solicitudes vencidas que ninguna tarea cierra; el ayudante de contrato de las pruebas aún no soporta respuestas binarias ni multipart (no verificado, se revisa en F2C); `db push` no valida el SQL de la migración (se verifica con `migrate deploy`); disco efímero en Render (motivo del driver `bd`); archivos políglotas sin recodificar (mitigado con cabeceras); la búsqueda sin geolocalización recorre todas las clínicas activas.',
    '**Fuera del alcance:** correos y notificaciones push, Socket.io para solicitudes, expiración automática, tabla genérica de notificaciones, cálculo de huecos libres, recorte de imágenes, logotipo subido por el super administrador al crear la clínica, búsqueda difusa, despliegue y revisión de maquetación a 375 px.',
    '**Decisiones ya cerradas:** buscar un cliente por correo exacto desde el panel; «pacientes» = toda la clínica con correo enmascarado; al aceptar no se rechazan solas las demás solicitudes solapadas (se marcan «En conflicto»); logotipos también en base de datos desde esta entrega.',
  ]),
];
