'use strict';

// Sección 3 — Descripción del problema y justificación.

const { h1, h2, parrafo, lista, tabla, refTabla } = require('../util');
const d = require('../datos');

module.exports = [
  h1('Descripción del problema y justificación'),

  h2('Contexto'),
  parrafo(
    'Las clínicas veterinarias pequeñas y medianas atienden a los dueños de mascotas mediante citas para consultas, ' +
      'vacunación, cirugías menores, análisis o peluquería, cada una con su personal, sus servicios (duración y precio) y su identidad. ' +
      'Con frecuencia la agenda se lleva en papel o en mensajería, sin una herramienta que coordine personal, servicios y clientes.'
  ),
  parrafo(
    '[[COMPLETAR: referencia, entrevista o encuesta que respalde este contexto, si el docente exige evidencia del problema]]',
    { alineacion: 'izquierda' }
  ),

  h2('Problema identificado'),
  ...lista([
    '**Agenda sin control de disponibilidad:** en papel o en mensajes dos citas pueden ocupar al mismo veterinario a la vez, y no se distinguen las confirmadas, canceladas o no asistidas.',
    '**Clientes que no encuentran clínicas:** no hay un lugar único para localizar clínicas cercanas, y menos por lo que su mascota necesita (vacunación, dermatología, urgencias…), ver sus servicios y reservar con un veterinario concreto.',
    '**Reservas sin respuesta de la clínica:** la clínica debe aceptar o rechazar cada solicitud con un motivo, sin que varias solicitudes para el mismo hueco bloqueen la agenda mientras nadie las acepte.',
    '**Información clínica dispersa, sin identidad propia y consultas repetitivas:** el diagnóstico y la receta no quedan asociados a la cita ni a la mascota; las herramientas genéricas no muestran la marca de cada clínica; y las preguntas frecuentes consumen tiempo del personal.',
  ]),

  h2('Usuarios y partes interesadas'),
  parrafo(
    `La plataforma distingue los cuatro perfiles de la ${refTabla('perfiles')}. Los roles de personal pertenecen a una única clínica; el cliente y el super administrador son globales.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'perfiles',
    titulo: 'Perfiles de usuario y necesidades principales.',
    fuente: 8.5,
    columnas: [
      { t: 'Rol', w: 16 },
      { t: 'Perfil', w: 22 },
      { t: 'Necesidades que cubre Clinipet', w: 62 },
    ],
    negritaPrimera: true,
    filas: [
      [
        '`CLIENTE`',
        'Dueño de mascotas; global.',
        'Buscar clínicas por cercanía o necesidad, solicitar citas (presenciales o virtuales) y seguir su respuesta, registrar mascotas, ver su historial clínico y consultar al asistente virtual.',
      ],
      [
        '`VETERINARIO`',
        'Profesional de una clínica.',
        'Revisar la bandeja de solicitudes (aceptar o rechazar con motivo), ver su agenda, programar citas, iniciar, completar o marcar como no asistida una cita y registrar la historia clínica.',
      ],
      [
        '`ADMIN_CLINICA`',
        'Responsable de una clínica.',
        'Gestionar su equipo, su catálogo de servicios y su marca (logotipo, colores, plantilla y especialidades); atender solicitudes y ver las citas e historias de toda su clínica.',
      ],
      [
        '`SUPER_ADMIN`',
        'Operador de la plataforma; global.',
        'Dar de alta clínicas con su administrador inicial, y suspenderlas o reactivarlas. No accede a datos clínicos.',
      ],
    ],
  }),

  h2('Justificación'),
  parrafo(
    '**Justificación técnica.** Un modelo SaaS multi-clínica evita instalar un sistema por cada clínica: una sola API atiende a ' +
      'todas, con los datos aislados por inquilino y una interfaz que adopta la marca de la clínica consultada. Exponer la lógica como API REST desacopla el servidor de la interfaz React ' +
      'y permite probar y documentar cada operación por separado.'
  ),
  parrafo(
    `**Justificación académica.** El proyecto cumple las condiciones mínimas de alcance del enunciado (${refTabla('minimos')}).`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'minimos',
    titulo: 'Cumplimiento de las condiciones mínimas de alcance del enunciado.',
    fuente: 8.5,
    columnas: [
      { t: 'Condición del enunciado', w: 33 },
      { t: 'Cómo la cumple Clinipet', w: 67 },
    ],
    filas: [
      ['Problema, contexto y usuarios identificados', 'Secciones 3.1 a 3.3 de este informe.'],
      ['Al menos tres módulos funcionales relacionados', 'Nueve módulos de negocio: autenticación, clínicas, veterinarios, servicios, mascotas, citas, pacientes, historia clínica y asistente virtual.'],
      ['Al menos cuatro entidades relacionadas', `${d.bd.modelos} entidades relacionadas (sección 7).`],
      ['Reglas de negocio además de CRUD', 'Solicitudes que no ocupan horario y revalidación con candado al aceptar, máquina de estados, búsqueda por necesidad, ventana de la videollamada, aislamiento entre clínicas y plazo de edición de la historia (secciones 5 y 8).'],
      ['Autenticación y al menos dos roles', 'JWT y bcryptjs; cuatro roles con permisos diferenciados (sección 9).'],
      ['Interfaz React conectada a la API propia', 'Aplicación React que consume la API con Axios y una capa de servicios, sin datos estáticos que simulen la funcionalidad (sección 11).'],
    ],
  }),

  h2('Propuesta de valor'),
  parrafo(
    '**Una plataforma, muchas clínicas**, con marca blanca completa y datos aislados; **búsqueda por necesidad** con un diccionario determinista (sin IA generativa) que explica cada coincidencia; ' +
      '**solicitud guiada y sin choques**, que la clínica acepta o rechaza con un motivo y cuyo horario se revalida con un candado al aceptar; consulta presencial o virtual, historia clínica por cita y asistente virtual sin consejo médico.'
  ),
];
