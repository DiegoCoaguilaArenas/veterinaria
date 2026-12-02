'use strict';

/**
 * Catálogo de intenciones del chatbot asistente (FAQs). Solo DATOS y textos de respuesta: la
 * puntuación y el ensamblado de la respuesta están en motor.js.
 *
 * Reglas de las respuestas:
 *   - Texto plano (nada de HTML ni Markdown); las listas usan "\n• ".
 *   - El bot NUNCA repite el texto del usuario.
 *   - Las acciones se devuelven como CLAVES ('reservar', 'citas'...); motor.js las convierte en
 *     rutas con su generador interno `rutas(ctx)` (lista blanca), así una intención no puede
 *     producir una ruta arbitraria.
 *   - Los datos reales salen de `fuentes` (inyectadas): los errores de una fuente NO se capturan
 *     aquí; se propagan para que el servicio/socket los responda como ERROR_INTERNO.
 */

const env = require('../../config/env');
const { ROLES } = require('../../constants/roles');
const { ESTADO_CITA } = require('../../constants/estados');
const { ANTELACION_MINIMA_MIN, MAX_DIAS_ADELANTE, VENTANA_INICIO_VIRTUAL_MIN } = require('../citas/cita.rules');
const { VENTANA_EDICION_HORAS } = require('../historias/historia.rules');
const { normalizar, coincideRaiz } = require('./normalizar');

// --- Constantes ---------------------------------------------------------------

const PESO_FRASE = 2; // puntos que suma cada frase que aparece en el mensaje
const MAX_ITEMS_LISTA = 10; // tope de elementos de una lista de la respuesta («• y N más»)

// Alcance de `fuentes.proximasCitas(usuario, ahora)`: el servicio debe respetarlo.
const DIAS_PROXIMAS_CITAS_CLIENTE = MAX_DIAS_ADELANTE; // el cliente: su próxima cita (hasta 90 días)
const DIAS_PROXIMAS_CITAS_PERSONAL = 7; // el personal: agenda de la semana
const MAX_PROXIMAS_CITAS_PERSONAL = 5; // el personal: máximo de citas listadas

const DESCARGO_MEDICO =
  'No puedo dar diagnósticos ni indicar medicamentos ni dosis: solo un veterinario puede evaluar a tu mascota.';
const NECESITA_CLINICA = 'Abre la página de una clínica para consultarlo.';

// Grupos de roles ("T", "C", "P", "C,P" de la tabla del plan).
const TODOS = [ROLES.SUPER_ADMIN, ROLES.ADMIN_CLINICA, ROLES.VETERINARIO, ROLES.CLIENTE];
const CLIENTE = [ROLES.CLIENTE];
const PERSONAL = [ROLES.ADMIN_CLINICA, ROLES.VETERINARIO];
const CLIENTE_Y_PERSONAL = [ROLES.CLIENTE, ...PERSONAL];

// Raíces de las palabras que, además de «consejo médico», indican una urgencia.
const RAICES_URGENCIA = Object.freeze(['emergenc', 'urgenc', 'envenen', 'intoxic', 'convuls']);

// --- Sugerencias --------------------------------------------------------------

const SUGERENCIAS = Object.freeze({
  clienteConClinica: ['¿Qué servicios ofrecen?', '¿Cómo reservo una cita?', '¿Cuál es mi próxima cita?', '¿Dónde están ubicados?'],
  clienteSinClinica: ['¿Cuál es mi próxima cita?', 'Mis mascotas', '¿Cómo busco una clínica cercana?', '¿Cómo funciona la teleconsulta?'],
  personal: ['¿Cuál es mi próxima cita?', '¿Qué servicios tenemos?', '¿Cómo funciona la teleconsulta?', '¿Cómo cambio mi contraseña?'],
  superAdmin: ['¿Cómo se reserva una cita?', '¿Quién ve la historia clínica?', '¿Cómo cambio mi contraseña?'],
});

/** Sugerencias iniciales (máx. 4) según el rol y si hay una clínica en el contexto. Rol desconocido: []. */
function SUGERENCIAS_INICIALES(rol, hayClinica) {
  if (rol === ROLES.CLIENTE) return [...(hayClinica ? SUGERENCIAS.clienteConClinica : SUGERENCIAS.clienteSinClinica)];
  if (PERSONAL.includes(rol)) return [...SUGERENCIAS.personal];
  if (rol === ROLES.SUPER_ADMIN) return [...SUGERENCIAS.superAdmin];
  return [];
}

// --- Utilidades de texto ------------------------------------------------------

const lista = (items) => items.map((i) => `\n• ${i}`).join('');

function listaCortada(items) {
  const visibles = items.slice(0, MAX_ITEMS_LISTA);
  const resto = items.length - visibles.length;
  return lista(visibles) + (resto > 0 ? `\n• y ${resto} más` : '');
}

/** Nombre (recortado) de un objeto { nombre } o '' si falta. */
const nombreDe = (objeto) => (typeof objeto?.nombre === 'string' ? objeto.nombre.trim() : '');

/** Precio con el formato «S/ 60.00». Acepta número, string o Decimal; sin precio: «precio a consultar». */
function formatearPrecio(precio) {
  if (precio === null || precio === undefined || precio === '') return 'precio a consultar';
  const n = Number(precio);
  return Number.isFinite(n) ? `S/ ${n.toFixed(2)}` : 'precio a consultar';
}

let formateadorFecha = null; // se crea al primer uso (CHAT_ZONA_HORARIA ya está validada en env.js)

/** Fecha y hora en la zona de CHAT_ZONA_HORARIA, p. ej. «18 nov 2026, 10:00 a. m.». */
function formatearFecha(valor) {
  const fecha = valor instanceof Date ? valor : new Date(valor ?? NaN);
  if (Number.isNaN(fecha.getTime())) return 'fecha por confirmar';
  formateadorFecha ??= new Intl.DateTimeFormat('es-PE', {
    timeZone: env.CHAT_ZONA_HORARIA,
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return formateadorFecha.format(fecha);
}

/** Consulta una fuente inyectada; si no existe o no devuelve un arreglo, el resultado es []. */
async function consultar(fuentes, nombre, ...args) {
  const funcion = fuentes?.[nombre];
  const datos = typeof funcion === 'function' ? await funcion(...args) : [];
  return Array.isArray(datos) ? datos : [];
}

// «Mi clínica» para los textos: con nombre, o una fórmula genérica.
const deLaClinica = (ctx) => (ctx.clinica ? `la clínica ${ctx.clinica.nombre}` : 'tu clínica');

// --- Definición de intenciones -------------------------------------------------

const raices = (lista_, peso = 1) => Object.fromEntries(lista_.map((r) => [r, peso]));

/** Crea una entrada del catálogo: normaliza frases y raíces al cargar y la congela. */
function definir({ id, roles, requiereClinica = false, prioridad, umbral = 1, frases = [], palabras = {}, fallback = false, responder }) {
  return Object.freeze({
    id,
    roles: Object.freeze([...roles]),
    requiereClinica,
    prioridad,
    umbral,
    fallback,
    frases: Object.freeze(frases.map(normalizar)),
    palabras: Object.freeze(Object.fromEntries(Object.entries(palabras).map(([r, peso]) => [normalizar(r), peso]))),
    responder,
  });
}

const iniciales = (ctx) => SUGERENCIAS_INICIALES(ctx.rol, Boolean(ctx.clinica));

const CAPACIDADES = Object.freeze({
  [ROLES.CLIENTE]: [
    'Reservar y cancelar citas',
    'Ver tu próxima cita y tus mascotas',
    'Consultar servicios, precios, veterinarios y ubicación de una clínica',
    'Cómo funcionan la telemedicina y la historia clínica',
    'Cambiar tu contraseña',
  ],
  [ROLES.ADMIN_CLINICA]: [
    'Ver las próximas citas de tu clínica',
    'Consultar los servicios y el equipo de tu clínica',
    'Cómo funcionan la telemedicina y la historia clínica',
    'Cambiar tu contraseña',
  ],
  [ROLES.VETERINARIO]: [
    'Ver tus próximas citas',
    'Consultar los servicios y el equipo de tu clínica',
    'Cómo funcionan la telemedicina y la historia clínica',
    'Cambiar tu contraseña',
  ],
  [ROLES.SUPER_ADMIN]: [
    'Cómo se reserva una cita',
    'Quién puede ver la historia clínica',
    'Cómo funciona la telemedicina',
    'Cambiar tu contraseña',
  ],
});

const INTENCIONES = Object.freeze([
  definir({
    id: 'saludo',
    roles: TODOS,
    prioridad: 1,
    umbral: 0.5,
    frases: ['buenos dias'],
    palabras: raices(['hola', 'buenas', 'hey', 'saludos'], 0.5),
    responder: async (ctx) => ({
      texto: ctx.clinica
        ? `¡Hola! Soy el asistente virtual de ${ctx.clinica.nombre}. ¿En qué puedo ayudarte?`
        : '¡Hola! Soy el asistente virtual. ¿En qué puedo ayudarte?',
      sugerencias: iniciales(ctx),
    }),
  }),
  definir({
    id: 'despedida',
    roles: TODOS,
    prioridad: 1,
    umbral: 0.5,
    frases: ['hasta luego', 'nos vemos'],
    palabras: raices(['adios', 'chao'], 0.5),
    responder: async () => ({ texto: '¡Hasta pronto! Aquí estaré si necesitas algo más.' }),
  }),
  definir({
    id: 'agradecimiento',
    roles: TODOS,
    prioridad: 1,
    umbral: 0.5,
    palabras: raices(['gracias', 'genial', 'perfecto'], 0.5),
    responder: async () => ({ texto: '¡Con gusto!' }),
  }),
  definir({
    id: 'menu',
    roles: TODOS,
    prioridad: 3,
    frases: ['que puedes hacer', 'ayuda bot'],
    palabras: raices(['opciones', 'menu']),
    responder: async (ctx) => ({
      texto: `Puedo ayudarte con:${lista(CAPACIDADES[ctx.rol])}`,
      sugerencias: iniciales(ctx),
    }),
  }),
  definir({
    id: 'reservar_cita',
    roles: TODOS,
    prioridad: 5,
    frases: ['sacar cita', 'sacar una cita', 'pedir cita', 'pedir una cita', 'nueva cita'],
    palabras: raices(['reserv', 'agendar', 'agende', 'agendo', 'turno']),
    responder: async (ctx) => ({
      texto:
        'Para solicitar una cita:' +
        lista([
          ctx.clinica
            ? `Estás en la página de ${ctx.clinica.nombre}: pulsa el botón de reservar.`
            : 'Busca tu clínica desde el inicio y entra a su página.',
          'Elige a tu mascota, el servicio, el veterinario y un horario.',
          'Envía la solicitud: la clínica la confirmará o te explicará por qué no puede atenderla.',
        ]) +
        `\nLa cita debe empezar con más de ${ANTELACION_MINIMA_MIN} minutos de antelación y como máximo dentro de ${MAX_DIAS_ADELANTE} días.`,
      acciones: ['reservar'],
      sugerencias: ctx.clinica ? ['¿Qué servicios ofrecen?', '¿Quién atiende?'] : ['¿Cómo busco una clínica cercana?'],
    }),
  }),
  definir({
    id: 'cancelar_cita',
    roles: CLIENTE_Y_PERSONAL,
    prioridad: 5,
    palabras: raices(['cancel', 'anul'], 3), // pesan más que «mi cita» para que «cancelar mi cita» no sea «próxima cita»
    responder: async (ctx) => ({
      texto:
        ctx.rol === ROLES.CLIENTE
          ? 'Para cancelar una cita abre «Mis citas», elige la cita y pulsa «Cancelar». Solo se puede cancelar antes de la hora de inicio y mientras esté pendiente o confirmada.'
          : 'Para cancelar una cita confirmada abre «Citas» en tu panel, elige la cita y cámbiala a «Cancelada»; solo se puede antes de la hora de inicio. Las solicitudes pendientes no se cancelan: se aceptan o se rechazan (con motivo) desde «Solicitudes».',
      acciones: ['citas'],
    }),
  }),
  definir({
    id: 'telemedicina',
    roles: TODOS,
    prioridad: 3,
    palabras: raices(['teleconsult', 'videollam', 'virtual', 'telemedic', 'online']),
    responder: async (ctx) => ({
      texto:
        'La telemedicina es una cita por videollamada: elige la modalidad VIRTUAL al reservar.' +
        lista([
          `El veterinario abre la sala desde ${VENTANA_INICIO_VIRTUAL_MIN} minutos antes de la hora de la cita.`,
          'Tú verás el enlace en tu cita cuando esté EN CURSO.',
        ]),
      acciones: ['citas'],
      sugerencias: ctx.clinica ? ['¿Cómo reservo una cita?'] : [],
    }),
  }),
  definir({
    id: 'historia_clinica',
    roles: TODOS,
    prioridad: 3,
    frases: ['historia clinica'],
    palabras: raices(['historial', 'diagnost', 'receta', 'expedient']),
    responder: async () => ({
      texto:
        'Sobre la historia clínica:' +
        lista([
          'El dueño de la mascota la ve solo en las citas COMPLETADAS.',
          'El personal de la clínica la ve en las citas de su clínica.',
          'El super administrador no tiene acceso a ella.',
          `Se puede editar durante ${VENTANA_EDICION_HORAS} horas desde que se registra.`,
        ]),
      acciones: ['mascotas'],
    }),
  }),
  definir({
    id: 'cambiar_password',
    roles: TODOS,
    prioridad: 5,
    palabras: raices(['contrasen', 'password', 'clave']),
    responder: async () => ({
      texto:
        'Para cambiar tu contraseña necesitas tu contraseña actual y escribir la nueva (mínimo 8 caracteres). Desde tu cuenta, abre «Contraseña».',
      acciones: ['password'],
    }),
  }),
  definir({
    id: 'buscar_clinicas',
    roles: TODOS,
    prioridad: 3,
    frases: ['otras clinicas', 'buscar clinica'],
    palabras: raices(['cerca', 'cercan', 'mapa']),
    responder: async () => ({
      texto: 'En la página de inicio puedes buscar clínicas por nombre o ver las más cercanas a tu ubicación.',
      acciones: ['buscar'],
    }),
  }),
  definir({
    id: 'contacto_ayuda',
    roles: TODOS,
    prioridad: 3,
    frases: ['hablar con'],
    palabras: raices(['soporte', 'problema', 'error', 'humano', 'persona', 'ayuda']),
    responder: async (ctx) => {
      const aviso = 'Este asistente es automático: no hay chat con personas.';
      if (!ctx.clinica) return { texto: `${aviso} Abre la página de tu clínica para ver su teléfono de contacto.`, acciones: ['buscar'] };
      const telefono = ctx.clinica.telefono;
      return {
        texto: telefono
          ? `${aviso} Para hablar con una persona llama a ${ctx.clinica.nombre} al ${telefono}.`
          : `${aviso} ${ctx.clinica.nombre} todavía no ha publicado un teléfono de contacto.`,
      };
    },
  }),
  definir({
    id: 'horario_atencion',
    roles: TODOS,
    prioridad: 3,
    palabras: raices(['horario', 'abierto', 'atienden', 'hora']),
    responder: async (ctx) => {
      const huecos = 'Los huecos libres de cada día se ven al reservar la cita.';
      const telefono = ctx.clinica?.telefono;
      return {
        texto: telefono
          ? `${huecos} Para confirmar el horario de atención llama a ${ctx.clinica.nombre} al ${telefono}.`
          : `${huecos} Por ahora no tenemos el horario de atención publicado.`,
        acciones: ['reservar'],
      };
    },
  }),
  definir({
    id: 'consejo_medico',
    roles: TODOS,
    prioridad: 10,
    frases: ['no come'],
    // Peso 3: la puntuación se compara ANTES que la prioridad, y un mensaje que mezcla síntomas con
    // «¿cuánto cuesta?» (servicios: 1 + 2 por la frase) debe seguir siendo un consejo médico.
    palabras: raices(
      [
        'sintom', 'vomit', 'diarre', 'fiebre', 'sangr', 'dolor', 'cojea', 'tos', 'convuls', 'envenen',
        'intoxic', 'medicament', 'dosis', 'pastill', 'tratamient', 'enferm', 'herid', 'emergenc', 'urgenc',
      ],
      3
    ),
    responder: async (ctx) => {
      const urgente = ctx.entrada.tokens.some((t) => RAICES_URGENCIA.some((r) => coincideRaiz(t, r)));
      const partes = [DESCARGO_MEDICO, 'Reserva una cita para que un veterinario la revise.'];
      if (urgente) {
        partes.push(
          ctx.clinica?.telefono
            ? `Si es una emergencia, llama ya al ${ctx.clinica.telefono}.`
            : 'Si es una emergencia, acude de inmediato a una clínica veterinaria.'
        );
      }
      return { texto: partes.join('\n'), acciones: ['reservar'], sugerencias: ['¿Cómo reservo una cita?'] };
    },
  }),
  definir({
    id: 'servicios_clinica',
    roles: TODOS,
    requiereClinica: true,
    prioridad: 5,
    frases: ['cuanto cuesta'],
    palabras: raices(['servici', 'preci', 'cuesta', 'costo', 'tarifa', 'catalog']),
    responder: async (ctx, fuentes) => {
      const servicios = await consultar(fuentes, 'serviciosActivos', ctx.clinica.id);
      if (servicios.length === 0) return { texto: `${ctx.clinica.nombre} todavía no tiene servicios publicados.` };
      const filas = servicios.map((s) => {
        const duracion = Number(s?.duracionMin);
        const partes = [nombreDe(s) || 'Servicio'];
        if (duracion > 0 && Number.isFinite(duracion)) partes.push(`${duracion} min`);
        partes.push(formatearPrecio(s?.precio));
        return partes.join(' — ');
      });
      return {
        texto: `Servicios de ${ctx.clinica.nombre}:${listaCortada(filas)}`,
        acciones: ['reservar'],
        sugerencias: ['¿Cómo reservo una cita?'],
      };
    },
  }),
  definir({
    id: 'ubicacion_clinica',
    roles: TODOS,
    requiereClinica: true,
    prioridad: 5,
    frases: ['donde queda', 'como llego'],
    palabras: raices(['direccion', 'ubic', 'telefon', 'llamar']),
    responder: async (ctx) => ({
      texto:
        `${ctx.clinica.nombre}:` +
        lista([
          `Dirección: ${ctx.clinica.direccion || 'no registrada'}`,
          `Teléfono: ${ctx.clinica.telefono || 'no registrado'}`,
        ]),
    }),
  }),
  definir({
    id: 'veterinarios_clinica',
    roles: TODOS,
    requiereClinica: true,
    prioridad: 5,
    frases: ['quien atiende'],
    palabras: raices(['veterinari', 'doctor', 'medico', 'equipo']),
    responder: async (ctx, fuentes) => {
      const nombres = (await consultar(fuentes, 'veterinariosActivos', ctx.clinica.id)).map(nombreDe).filter(Boolean);
      if (nombres.length === 0) return { texto: `${ctx.clinica.nombre} todavía no tiene veterinarios publicados.` };
      return { texto: `Veterinarios de ${ctx.clinica.nombre}:${listaCortada(nombres)}`, acciones: ['reservar'] };
    },
  }),
  definir({
    id: 'mis_mascotas',
    roles: CLIENTE,
    prioridad: 5,
    frases: ['mis mascotas'],
    palabras: raices(['mascota']),
    responder: async (ctx, fuentes) => {
      const mascotas = await consultar(fuentes, 'mascotasDe', ctx.usuario.id);
      if (mascotas.length === 0) {
        return { texto: 'Todavía no tienes mascotas registradas. Puedes añadirlas en «Mis mascotas».', acciones: ['mascotas'] };
      }
      const filas = mascotas.map((m) => [nombreDe(m) || 'Mascota', typeof m?.especie === 'string' ? m.especie.trim() : ''].filter(Boolean).join(' — '));
      return { texto: `Tus mascotas:${listaCortada(filas)}`, acciones: ['mascotas'] };
    },
  }),
  definir({
    id: 'proxima_cita',
    roles: CLIENTE_Y_PERSONAL,
    prioridad: 5,
    frases: ['proxima cita', 'mi cita', 'mis citas'],
    palabras: raices(['agenda', 'hoy']),
    responder: async (ctx, fuentes) => {
      const citas = await consultar(fuentes, 'proximasCitas', ctx.usuario, ctx.ahora);
      const esCliente = ctx.rol === ROLES.CLIENTE;
      const esAdmin = ctx.rol === ROLES.ADMIN_CLINICA;
      if (citas.length === 0) {
        return esCliente
          ? { texto: 'No tienes citas próximas. Puedes reservar una desde la página de una clínica.', acciones: ['reservar'] }
          : { texto: `No hay citas en los próximos ${DIAS_PROXIMAS_CITAS_PERSONAL} días.`, acciones: ['citas'] };
      }
      const linea = (cita) =>
        [
          formatearFecha(cita?.fechaHora),
          nombreDe(cita?.servicio),
          nombreDe(cita?.mascota),
          esCliente || esAdmin ? nombreDe(cita?.veterinario) : '',
          cita?.modalidad === 'VIRTUAL' ? 'virtual' : '',
          cita?.estado === ESTADO_CITA.PENDIENTE ? 'pendiente de confirmación' : '',
        ]
          .filter(Boolean)
          .join(' — ');
      if (esCliente) return { texto: `Tu próxima cita:${lista([linea(citas[0])])}`, acciones: ['citas'] };
      const visibles = citas.slice(0, MAX_PROXIMAS_CITAS_PERSONAL).map(linea);
      const quien = esAdmin ? `de ${deLaClinica(ctx)}` : 'tuyas';
      return {
        texto: `Próximas citas ${quien} (${DIAS_PROXIMAS_CITAS_PERSONAL} días):${lista(visibles)}`,
        acciones: ['citas'],
      };
    },
  }),
  definir({
    id: 'no_entendido',
    roles: TODOS,
    prioridad: 0,
    fallback: true,
    responder: async (ctx) => ({
      texto: 'No entendí tu mensaje. Puedes preguntarme, por ejemplo:',
      sugerencias: iniciales(ctx),
    }),
  }),
]);

/** Pseudo-intención de la bienvenida (no puntúa: no está en INTENCIONES). */
const BIENVENIDA = definir({
  id: 'bienvenida',
  roles: TODOS,
  prioridad: 0,
  fallback: true,
  responder: async (ctx) => ({
    texto: ctx.clinica
      ? `¡Hola! Soy el asistente virtual de ${ctx.clinica.nombre}. Puedo resolver tus dudas sobre citas, servicios y tu cuenta.`
      : '¡Hola! Soy el asistente virtual de Clinipet. Puedo resolver tus dudas sobre citas, servicios y tu cuenta.',
    sugerencias: iniciales(ctx),
  }),
});

const IDS_INTENCION = Object.freeze([...INTENCIONES.map((i) => i.id), BIENVENIDA.id]);

module.exports = {
  INTENCIONES,
  IDS_INTENCION,
  BIENVENIDA,
  SUGERENCIAS_INICIALES,
  // constantes y textos fijos
  PESO_FRASE,
  MAX_ITEMS_LISTA,
  DESCARGO_MEDICO,
  NECESITA_CLINICA,
  DIAS_PROXIMAS_CITAS_CLIENTE,
  DIAS_PROXIMAS_CITAS_PERSONAL,
  MAX_PROXIMAS_CITAS_PERSONAL,
  // utilidades (se prueban por separado)
  formatearPrecio,
  formatearFecha,
};
