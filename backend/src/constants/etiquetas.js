'use strict';

/**
 * Catálogo CERRADO de etiquetas de especialidad/necesidad (lista blanca, como constants/iconos.js).
 *
 * Se usa para: las especialidades de una clínica (ClinicaEspecialidad.etiqueta), la etiqueta opcional
 * de cada servicio (Servicio.etiqueta) y la búsqueda de clínicas «por necesidad» (diccionario de
 * sinónimos, sin servicios externos). En la base de datos la etiqueta es un VarChar, no un enum:
 * añadir una etiqueta nueva aquí NO exige migración.
 *
 * Forma de cada entrada (inmutable):
 *   clave   identificador estable en MAYÚSCULAS (es lo que se guarda en la BD y viaja por la API)
 *   nombre  texto para mostrar en la interfaz
 *   icono   nombre de lucide-react de la lista blanca src/constants/iconos.js
 *   raices  palabras SUELTAS para detectar la necesidad en el texto del usuario. Se comparan con
 *           coincideRaiz (chatbot/normalizar.js): igualdad exacta, o prefijo si la raíz tiene 4+ letras
 *   frases  expresiones de varias palabras que se buscan dentro del texto normalizado (pesan el doble)
 *
 * Las raíces y las frases se normalizan al cargar (minúsculas, sin tildes ni signos), igual que
 * `definir()` en chatbot/intenciones.js, y se eliminan los duplicados. Módulo PURO.
 */

const { normalizar } = require('../modules/chatbot/normalizar');

const sinDuplicados = (lista) => [...new Set(lista.map(normalizar).filter((t) => t !== ''))];

/** Crea una entrada del catálogo: normaliza raíces y frases al cargar y la congela. */
function definir({ clave, nombre, icono, raices, frases }) {
  return Object.freeze({
    clave,
    nombre,
    icono,
    raices: Object.freeze(sinDuplicados(raices)),
    frases: Object.freeze(sinDuplicados(frases)),
  });
}

const ETIQUETAS = Object.freeze([
  definir({
    clave: 'VACUNACION',
    nombre: 'Vacunación',
    icono: 'Syringe',
    raices: ['vacun', 'inmuniz', 'refuerzo', 'antirrabic', 'rabia', 'parvovirus', 'moquillo', 'triple'],
    frases: ['carnet de vacunas', 'calendario de vacunacion', 'primeras vacunas', 'vacuna antirrabica', 'libreta de vacunas'],
  }),
  definir({
    clave: 'DERMATOLOGIA',
    nombre: 'Dermatología',
    icono: 'Bath',
    raices: ['piel', 'derma', 'alergi', 'picazon', 'comezon', 'sarna', 'hongo', 'caspa', 'sarpullid', 'ronchas', 'rasca', 'dermatit'],
    frases: ['caida de pelo', 'perdida de pelo', 'manchas en la piel', 'problemas de piel', 'se rasca mucho', 'le sale pelo'],
  }),
  definir({
    clave: 'ODONTOLOGIA',
    nombre: 'Odontología',
    icono: 'Smile',
    raices: ['diente', 'dental', 'odont', 'muela', 'sarro', 'encia', 'colmillo', 'bucal', 'halitosis'],
    frases: ['limpieza dental', 'mal aliento', 'dolor de muelas', 'salud bucal', 'sarro en los dientes'],
  }),
  definir({
    clave: 'TRAUMATOLOGIA',
    nombre: 'Traumatología',
    icono: 'Bone',
    raices: ['fractur', 'cojea', 'cojera', 'traumat', 'ortoped', 'luxacion', 'esguince', 'displasia', 'ligament', 'hueso', 'rotula', 'patela'],
    frases: ['rotura de ligamento', 'se rompio la pata', 'no puede caminar', 'le duele la pata', 'cojea de una pata', 'se cayo del sillon'],
  }),
  definir({
    clave: 'IMAGENES',
    nombre: 'Diagnóstico por imágenes',
    icono: 'Scan',
    raices: ['radiograf', 'rayos', 'ecograf', 'ultrason', 'tomograf', 'resonanc', 'imagen', 'escaner'],
    frases: ['rayos x', 'rayo x', 'diagnostico por imagen', 'examen por imagenes', 'placa de torax'],
  }),
  definir({
    clave: 'EMERGENCIAS',
    nombre: 'Emergencias',
    icono: 'Ambulance',
    raices: ['emergenc', 'urgenc', 'urgent', 'atropell', 'envenen', 'intoxic', 'convuls', 'sangra', 'hemorrag', 'ahog', 'desmay'],
    frases: ['golpe de calor', 'no respira', 'se desmayo', 'atencion inmediata', 'es urgente', 'atencion las 24 horas', 'atencion 24 horas'],
  }),
  definir({
    clave: 'EXOTICOS',
    nombre: 'Animales exóticos',
    icono: 'Bird',
    raices: ['exotic', 'reptil', 'tortuga', 'iguana', 'serpiente', 'hamster', 'conejo', 'cuy', 'cuyes', 'cobayo', 'huron', 'loro', 'loros', 'periquito', 'canario', 'erizo', 'chinchilla', 'pajaro', 'cacatua', 'lagarto'],
    frases: ['animal exotico', 'animales exoticos', 'mascota exotica', 'mascotas exoticas', 'fauna silvestre'],
  }),
  definir({
    clave: 'CONSULTA_GENERAL',
    nombre: 'Consulta general',
    icono: 'Stethoscope',
    raices: ['consult', 'chequeo', 'revision', 'control', 'rutina', 'general', 'checkup'],
    frases: ['consulta general', 'chequeo general', 'revision general', 'control de rutina', 'primera consulta', 'revision de salud'],
  }),
  definir({
    clave: 'DESPARASITACION',
    nombre: 'Desparasitación',
    icono: 'Pill',
    raices: ['desparasit', 'parasit', 'pulga', 'garrapat', 'lombriz', 'gusano', 'antiparasit', 'giardia', 'ectoparasit', 'endoparasit'],
    frases: ['control de pulgas', 'tiene pulgas', 'tiene garrapatas', 'pastilla antipulgas', 'gusanos en las heces'],
  }),
  definir({
    clave: 'CIRUGIA',
    nombre: 'Cirugía',
    icono: 'Bandage',
    raices: ['cirug', 'operac', 'operar', 'esteriliz', 'castrac', 'castrar', 'castrado', 'anestesi', 'quirurgic', 'quirofan', 'tumor', 'extirp', 'sutura', 'hernia'],
    frases: ['cirugia menor', 'cirugia mayor', 'sacar puntos', 'retirar puntos', 'bulto en el cuerpo', 'sacar un tumor'],
  }),
  definir({
    clave: 'CARDIOLOGIA',
    nombre: 'Cardiología',
    icono: 'HeartPulse',
    raices: ['cardi', 'corazon', 'soplo', 'arritmi', 'electrocardiograma', 'taquicardia'],
    frases: ['problemas del corazon', 'le falta el aire', 'se cansa rapido', 'tos y fatiga', 'enfermedad cardiaca'],
  }),
  definir({
    clave: 'OFTALMOLOGIA',
    nombre: 'Oftalmología',
    icono: 'Microscope',
    raices: ['ojo', 'ojos', 'oftalm', 'catarata', 'conjuntivit', 'lagrimeo', 'legana', 'cornea', 'glaucoma', 'ceguera'],
    frases: ['ojo rojo', 'le lloran los ojos', 'ojo lagrimoso', 'no ve bien', 'se esta quedando ciego', 'mancha en el ojo'],
  }),
  definir({
    clave: 'LABORATORIO',
    nombre: 'Laboratorio',
    icono: 'FlaskConical',
    raices: ['laborator', 'analisis', 'hemograma', 'orina', 'heces', 'biopsi', 'citolog', 'copro', 'cultivo', 'bioquimic'],
    frases: ['analisis de sangre', 'examen de heces', 'examen de orina', 'analisis clinicos', 'prueba de sangre', 'examenes de laboratorio'],
  }),
  definir({
    clave: 'PELUQUERIA',
    nombre: 'Peluquería y baño',
    icono: 'Scissors',
    raices: ['peluquer', 'peluquero', 'grooming', 'corte', 'bano', 'banar', 'estetic', 'cepill', 'deslanad', 'spa'],
    frases: ['corte de pelo', 'corte de unas', 'bano y corte', 'bano medicado', 'bano antipulgas'],
  }),
  definir({
    clave: 'TELEMEDICINA',
    nombre: 'Telemedicina',
    icono: 'Video',
    raices: ['teleconsult', 'telemedicin', 'virtual', 'videollamad', 'videoconsult', 'online', 'remot', 'distancia'],
    frases: ['por videollamada', 'desde casa', 'consulta en linea', 'consulta virtual', 'consulta por video', 'atencion a distancia'],
  }),
  definir({
    clave: 'FELINOS',
    nombre: 'Felinos',
    icono: 'Cat',
    raices: ['gato', 'gata', 'gatito', 'gatita', 'felin', 'michi', 'minino', 'siames'],
    frases: ['clinica para gatos', 'solo gatos', 'atencion felina', 'amigable con gatos', 'medicina felina'],
  }),
  definir({
    clave: 'NUTRICION',
    nombre: 'Nutrición',
    icono: 'Fish',
    raices: ['nutric', 'dieta', 'alimentaci', 'alimento', 'obesidad', 'sobrepeso', 'adelgaz', 'engord', 'balanceado', 'croqueta'],
    frases: ['bajar de peso', 'esta gordo', 'no quiere comer', 'dieta especial', 'plan de alimentacion', 'control de peso', 'subir de peso'],
  }),
  definir({
    clave: 'REHABILITACION',
    nombre: 'Rehabilitación',
    icono: 'Activity',
    raices: ['rehabilit', 'fisio', 'hidroterap', 'terapia', 'recuper', 'masaje', 'acupuntur', 'laser', 'magnetoterap'],
    frases: ['terapia fisica', 'fisioterapia veterinaria', 'despues de la cirugia', 'esta en recuperacion', 'ejercicios de rehabilitacion', 'hidroterapia canina'],
  }),
]);

/** Claves del catálogo, en el orden de declaración. */
const CLAVES_ETIQUETAS = Object.freeze(ETIQUETAS.map((e) => e.clave));

const CLAVES = new Set(CLAVES_ETIQUETAS);
const POR_CLAVE = new Map(ETIQUETAS.map((e) => [e.clave, e]));

/** ¿Es una clave del catálogo? Estricta: solo cadenas exactas (sin normalizar mayúsculas ni espacios). */
function esEtiquetaValida(clave) {
  return typeof clave === 'string' && CLAVES.has(clave);
}

/** La entrada del catálogo de esa clave, o null si no existe. */
function etiquetaPorClave(clave) {
  return esEtiquetaValida(clave) ? POR_CLAVE.get(clave) : null;
}

module.exports = { ETIQUETAS, CLAVES_ETIQUETAS, esEtiquetaValida, etiquetaPorClave };
