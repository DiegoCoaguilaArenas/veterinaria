'use strict';

// Sección 7 — Interfaz propuesta.

const { h1, h2, parrafo, lista, tabla, estado, figura2, refFig, refTabla } = require('../util2');
const { rutaPng } = require('../figuras2');

const EXI = estado('Existente');
const PRO = estado('Propuesto');

module.exports = [
  h1('Interfaz propuesta'),

  h2('Bandeja de solicitudes'),
  parrafo(
    'Nueva página `/panel/solicitudes` para ADMIN_CLINICA y VETERINARIO (el veterinario ve las suyas; el administrador, las de la clínica). Estado: **Propuesto**.',
    { keepNext: true, despues: 60 }
  ),
  ...lista([
    '**Insignia en el menú «Solicitudes»:** el `SolicitudesProvider` consulta el resumen cada 60 s, se detiene con la pestaña oculta y refresca al volver el foco; la cuenta se anuncia en una región `aria-live`.',
    '**Marcas por solicitud:** «Nueva» (no leída), «En conflicto» (se solapa con una cita confirmada) y «Vencida». **Aceptar** muestra un resumen para confirmar y, ante un 409, avisa y recarga; **rechazar** exige un motivo.',
    '**Agenda:** excluye PENDIENTE y RECHAZADA y gana «Nueva cita» (paciente, mascota, servicio, veterinario, fecha y resumen). **Cliente:** «Mis citas» separa «Solicitudes enviadas» (Esperando confirmación o Vista por la clínica), muestra el motivo de un rechazo, marca «Sin respuesta» una pendiente pasada e indica «Programada por la clínica» si el origen es CLINICA.',
  ]),

  h2('Buscador de clínicas por necesidad'),
  parrafo(
    'La búsqueda pública incorpora la barra «¿Qué necesita tu mascota?» con etiquetas seleccionables, la línea «Entendimos: …» con las etiquetas interpretadas (se pueden quitar) y tarjetas con insignias: ' +
      '«Se especializa en…» (rellena, por especialidad declarada) y «Ofrece el servicio…» (contorno, por servicio activo). Relevancia: 3 por especialidad y 2 por servicio. ' +
      `La ${refTabla('consultas')} muestra consultas de muestra; las etiquetas son **ilustrativas** (el diccionario definitivo se fija al implementar) y las clínicas son las del seed.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'consultas',
    titulo: 'Consultas de muestra del buscador por necesidad (propuesto).',
    fuente: 8,
    columnas: [
      { t: 'Consulta del usuario', w: 24 },
      { t: 'Etiquetas', w: 15 },
      { t: 'Resultado esperado', w: 61 },
    ],
    filas: [
      ['«mi perro se rasca mucho»', '`DERMATOLOGIA`', 'Patitas Felices: «Se especializa en Dermatología» (especialidad declarada en el seed).'],
      ['«necesito vacunar a mi cachorro»', '`VACUNACION`', 'Patitas Felices y Wasi Mascotas: «Ofrece el servicio Vacunación» (ambas lo tienen activo).'],
      ['«se le rompió un diente»', '`ODONTOLOGIA`', 'Wasi Mascotas: «Se especializa en Odontología» y «Ofrece el servicio Odontología veterinaria» (3 + 2).'],
      ['«mi mascota está rara»', 'ninguna', '200 con lista vacía y `sinInterpretacion`: la interfaz sugiere etiquetas y recuerda que no es un diagnóstico.'],
    ],
  }),

  h2('Plantillas de la ficha pública'),
  parrafo(
    `La clínica elige entre tres plantillas (\`CLASICA\`, \`EDITORIAL\` y \`MOSAICO\`), cargadas bajo demanda según \`clinica.plantilla\` y sin fuentes externas. La ${refTabla('plantillas')} las compara y la ${refFig('wireframes')} muestra su boceto.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'plantillas',
    titulo: 'Comparación de las tres plantillas de ficha (propuesto).',
    fuente: 8,
    columnas: [
      { t: 'Aspecto', w: 13 },
      { t: 'CLASICA «Consultorio»', w: 27 },
      { t: 'EDITORIAL «Cercana»', w: 31 },
      { t: 'MOSAICO «Panel»', w: 29 },
    ],
    negritaPrimera: true,
    filas: [
      ['Estructura', 'Una columna: la ficha actual, pulida.', 'Cabecera a todo ancho con el color de marca y el logotipo grande; bloque «En qué nos especializamos».', 'Cuadrícula tipo bento: contacto, cómo llegar, especialidades y servicios por etiqueta.'],
      ['Tipografía', 'Sans-serif.', 'Titulares serif.', 'Sans-serif con cifras monoespaciadas.'],
      ['Densidad', 'Media.', 'Baja, con mucho aire.', 'Alta.'],
      ['Reserva', 'Botón en la ficha.', 'Botón fijo en móvil.', 'Columna lateral fija en escritorio.'],
      ['Seed', 'Patitas Felices (por defecto).', 'Wasi Mascotas.', '—'],
    ],
  }),
  ...figura2({
    clave: 'wireframes',
    archivo: rutaPng('wireframes'),
    titulo: 'Bocetos esquemáticos de las plantillas CLASICA, EDITORIAL y MOSAICO. Estado: Propuesto.',
    alt: 'Tres wireframes en gris: ficha de una columna, ficha editorial con cabecera a todo ancho y ficha en cuadrícula con columna de reserva',
    origen: 'elaboración propia a partir de docs/PLAN_MEJORAS.md, §F.',
  }),

  h2('Auditoría de confirmaciones'),
  parrafo(
    `La ${refTabla('auditoria')} resume qué acciones piden hoy confirmación y la propuesta: ampliar \`ConfirmDialog\` (resumen con datos sensibles marcados, \`role="alertdialog"\`, foco inicial en «Volver», contraseñas nunca mostradas) y un hook \`useConfirmacion\`.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'auditoria',
    titulo: 'Auditoría de confirmaciones y propuesta.',
    fuente: 8,
    columnas: [
      { t: 'Pantalla o acción', w: 46 },
      { t: '¿Confirma hoy?', w: 12, a: 'centro' },
      { t: 'Propuesta', w: 42 },
    ],
    filas: [
      ['Cancelar cita; marcar «No asistió»; eliminar mascota; desactivar veterinario; eliminar servicio; suspender o reactivar clínica; paso de resumen de la reserva.', estado('Sí'), `Mantener (${EXI}) sobre el \`ConfirmDialog\` ampliado.`],
      ['Registro; crear o editar mascota, veterinario y clínica; historia clínica; cambiar contraseña; guardar la marca; reactivar en «Equipo».', estado('No'), `Añadir confirmación con resumen (${PRO}).`],
      ['Aceptar o rechazar una solicitud; crear una cita del personal; subir, reemplazar o eliminar el logotipo; buscar un paciente por correo.', 'Acciones nuevas', `Confirmar desde el diseño (${PRO}).`],
      ['Cambiar el estado de un servicio; confirmar, iniciar o completar una cita.', estado('No'), 'Sin diálogo, a propósito, para evitar la fatiga de confirmaciones.'],
    ],
  }),
];
