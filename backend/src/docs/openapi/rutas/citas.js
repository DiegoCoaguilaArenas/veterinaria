'use strict';

/**
 * Rutas de citas (paths relativos a servers[0] = /api).
 * Código real: src/modules/citas/{cita.routes,cita.schema,cita.service,cita.rules,cita.controller}.js
 *
 * Los límites (antelación mínima, días máximos, ventana de la videollamada) y la tabla de
 * transiciones se IMPORTAN de cita.rules.js: la descripción se genera a partir de ellos, así que
 * si cambia una regla cambia el texto.
 */

const { ROLES } = require('../../../constants/roles');
const {
  TRANSICIONES,
  ANTELACION_MINIMA_MIN,
  MAX_DIAS_ADELANTE,
  VENTANA_INICIO_VIRTUAL_MIN,
  MOTIVO_RECHAZO_MIN,
  MOTIVO_RECHAZO_MAX,
  LIMITE_SOLICITUDES,
} = require('../../../modules/citas/cita.rules');
const { respuestaError } = require('../errores');
const {
  TIPO_JSON,
  ref,
  refParametro,
  refRespuesta,
  exito,
  respuestaExito,
  cuerpoJson,
  descripcionProtegida,
} = require('../utils');
const E = require('../ejemplos');

const { ADMIN_CLINICA, VETERINARIO, CLIENTE } = ROLES;
// Los cuatro roles con citas: el EDITOR_CONTENIDO (contenido del inicio) no tiene citas y el servicio lo rechaza con 403.
const TODOS_LOS_ROLES = Object.values(ROLES).filter((rol) => rol !== ROLES.EDITOR_CONTENIDO);
const ROLES_CREAR = [CLIENTE, ADMIN_CLINICA, VETERINARIO];
const ROLES_CAMBIAR_ESTADO = [CLIENTE, ADMIN_CLINICA, VETERINARIO];
const ROLES_INICIAR_VIRTUAL = [VETERINARIO];
const ROLES_BANDEJA = [ADMIN_CLINICA, VETERINARIO];
const ROLES_MARCAR_LEIDA = [VETERINARIO];

// --- Tabla de transiciones (generada desde TRANSICIONES) ---------------------------------------

// Texto de la condición temporal de cada regla (cita.rules.js no exporta las constantes de momento).
const TEXTO_MOMENTO = {
  ANTES_DE_INICIO: 'solo antes de la hora de la cita',
  DESDE_INICIO: 'solo desde la hora de la cita',
};

/** Tabla Markdown con todas las transiciones de estado permitidas y los estados finales. */
function tablaTransiciones() {
  const filas = [];
  const finales = [];

  for (const [actual, destinos] of Object.entries(TRANSICIONES)) {
    const entradas = Object.entries(destinos);
    if (entradas.length === 0) {
      finales.push(actual);
      continue;
    }
    for (const [nuevo, regla] of entradas) {
      const condiciones = [];
      if (regla.momento) condiciones.push(TEXTO_MOMENTO[regla.momento] || regla.momento);
      if (regla.soloPresencial) condiciones.push('solo citas PRESENCIALES (las virtuales usan `iniciar-virtual`)');
      if (regla.noVencida) condiciones.push('la solicitud no debe haber vencido (422 `SOLICITUD_VENCIDA`) y se revalida el horario');
      const roles = regla.roles.map((r) => `\`${r}\``).join(', ');
      filas.push(`| \`${actual}\` | \`${nuevo}\` | ${roles} | ${condiciones.join('; ') || '—'} |`);
    }
  }

  const estadosFinales = finales.map((e) => `\`${e}\``).join(', ');
  return [
    '| Estado actual | Nuevo estado | Roles permitidos | Condiciones |',
    '|---|---|---|---|',
    ...filas,
    '',
    `Estados finales (sin transiciones de salida): ${estadosFinales}.`,
  ].join('\n');
}

// --- Respuestas reutilizadas por varias operaciones (cada llamada devuelve un objeto nuevo) -----

const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });

const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
    VALIDATION_ERROR: { details },
  });

const citaNoEncontrada = (descripcion) => respuestaError(404, ['CITA_NO_ENCONTRADA'], descripcion);

const parametroId = [refParametro('CitaId')];

const paths = {
  '/citas': {
    post: {
      tags: ['Citas'],
      summary: 'Reservar una cita',
      description: descripcionProtegida(
        ROLES_CREAR,
        'Un **CLIENTE** envía una **solicitud**: la cita nace `PENDIENTE` (origen `CLIENTE`) y **no ocupa el horario** del ' +
          'veterinario hasta que la clínica la acepte. El **personal** (`ADMIN_CLINICA`, `VETERINARIO`) programa una cita para un ' +
          'paciente: nace `CONFIRMADA` (origen `CLINICA`) y sí ocupa el horario. Las validaciones se aplican **en este orden**:\n\n' +
          '1. Estructura del cuerpo (400). El cuerpo no admite campos desconocidos. Según el rol: el **CLIENTE debe enviar ' +
          '`clinicaId`** y, junto con el **ADMIN_CLINICA**, `veterinarioId` (400 si faltan). El **VETERINARIO** agenda para sí mismo: ' +
          'puede omitir `veterinarioId`, y si envía el de otro recibe 403 `NO_ES_VETERINARIO_ASIGNADO`.\n' +
          '2. Clínica según el rol: el personal crea siempre en su propia clínica y, si envía otro `clinicaId`, recibe 403 ' +
          '`TENANT_MISMATCH`. La clínica debe existir (404 `CLINICA_NO_ENCONTRADA`) y estar activa (422 `CLINICA_NO_DISPONIBLE`).\n' +
          '3. Servicio de **esa** clínica (404 `SERVICIO_NO_ENCONTRADO`) y activo (422 `SERVICIO_INACTIVO`).\n' +
          '4. Veterinario activo de esa clínica (422 `VETERINARIO_INVALIDO`).\n' +
          '5. Mascota: el CLIENTE solo puede usar las suyas; el personal, las de cualquier cliente, que consigue con ' +
          '`GET /pacientes` o `GET /pacientes/buscar` (404 `MASCOTA_NO_ENCONTRADA`). La respuesta no revela nada del dueño.\n' +
          `6. Fecha: debe empezar dentro de **más de ${ANTELACION_MINIMA_MIN} minutos** y como máximo dentro de **${MAX_DIAS_ADELANTE} días** ` +
          '(422 `FECHA_INVALIDA`). **Solo el CLIENTE:** si el veterinario definió su horario (`/disponibilidad/veterinarios/{id}`), la cita debe caber ' +
          'entera en uno de sus bloques de ese día (422 `FUERA_DE_HORARIO`); un veterinario sin horario no tiene restricciones. El **personal puede ' +
          'programar fuera de horario** (la interfaz le pide confirmarlo antes).\n' +
          '7. Disponibilidad: el veterinario no puede tener otra cita `CONFIRMADA` o `EN_CURSO` que se solape ' +
          '(409 `HORARIO_NO_DISPONIBLE`), tanto para una solicitud como para una cita del personal. La cita ocupa `[fechaHora, fechaFin)`, ' +
          'así que 10:00–10:30 y 10:30–11:00 no chocan. **Las solicitudes `PENDIENTE` no cuentan:** varios clientes pueden pedir el mismo ' +
          'hueco y la clínica acepta una (las demás se marcan «en conflicto» en la bandeja). Las citas del personal se serializan por ' +
          'veterinario: nunca hay doble reserva confirmada.\n' +
          '8. Duplicado: la misma mascota no puede tener otra cita vigente (`PENDIENTE`, `CONFIRMADA` o `EN_CURSO`) que se solape en la ' +
          'clínica (409 `SOLICITUD_DUPLICADA`).\n\n' +
          '`fechaFin` = `fechaHora` + `duracionMin` del servicio en el momento de reservar.\n\n' +
          '**Citas virtuales:** con `modalidad: VIRTUAL` se genera el enlace de la videollamada (`linkReunion`), que el veterinario ' +
          'activa después con `POST /citas/{id}/iniciar-virtual`. El personal lo ve en la respuesta; el **CLIENTE** recibe ' +
          '`linkReunion: null` y solo lo ve cuando la cita pasa a `EN_CURSO`.\n\n' +
          '> Las fechas de los ejemplos pueden haber quedado en el pasado: ajusta `fechaHora` a un momento futuro.'
      ),
      operationId: 'crearCita',
      'x-roles': ROLES_CREAR,
      requestBody: cuerpoJson(ref('CitaCrear'), {
        clientePresencial: {
          summary: 'CLIENTE enviando una solicitud presencial (debe indicar `clinicaId` y `veterinarioId`)',
          value: {
            clinicaId: E.IDS.clinicaPatitas,
            veterinarioId: E.IDS.vet1Patitas,
            mascotaId: E.IDS.mascotaFirulais,
            servicioId: E.IDS.servicioConsulta,
            fechaHora: '2026-11-24T10:00:00-05:00',
            modalidad: 'PRESENCIAL',
            motivo: 'Vacuna anual y revisión general',
          },
        },
        clienteVirtual: {
          summary: 'CLIENTE solicitando una teleconsulta (VIRTUAL)',
          value: {
            clinicaId: E.IDS.clinicaPatitas,
            veterinarioId: E.IDS.vet1Patitas,
            mascotaId: E.IDS.mascotaFirulais,
            servicioId: E.IDS.servicioTeleconsulta,
            fechaHora: '2026-11-24T11:00:00-05:00',
            modalidad: 'VIRTUAL',
            motivo: 'Seguimiento postoperatorio',
          },
        },
        adminClinica: {
          summary: 'ADMIN_CLINICA programando para un paciente (sin `clinicaId`: usa la suya)',
          value: {
            veterinarioId: E.IDS.vet1Patitas,
            mascotaId: E.IDS.mascotaFirulais,
            servicioId: E.IDS.servicioConsulta,
            fechaHora: '2026-11-24T16:30:00-05:00',
          },
        },
        veterinarioParaSi: {
          summary: 'VETERINARIO programando una cita para sí mismo (sin `clinicaId` ni `veterinarioId`)',
          value: {
            mascotaId: E.IDS.mascotaFirulais,
            servicioId: E.IDS.servicioConsulta,
            fechaHora: '2026-11-25T09:00:00-05:00',
            motivo: 'Control postoperatorio',
          },
        },
      }),
      responses: {
        201: {
          description:
            'Cita creada: `PENDIENTE` (solicitud, origen `CLIENTE`) si la crea un CLIENTE; `CONFIRMADA` (origen `CLINICA`) si la crea el personal.',
          content: {
            [TIPO_JSON]: {
              schema: exito(ref('Cita')),
              examples: {
                solicitudDelCliente: {
                  summary: 'Solicitud de un CLIENTE: `PENDIENTE`, origen `CLIENTE`',
                  value: { success: true, data: E.CITA_PENDIENTE, message: 'Cita creada' },
                },
                programadaPorLaClinica: {
                  summary: 'Cita programada por el personal: `CONFIRMADA`, origen `CLINICA`',
                  value: { success: true, data: E.CITA_PROGRAMADA_POR_CLINICA, message: 'Cita creada' },
                },
                virtualVistaPorCliente: {
                  summary: 'Solicitud virtual de un CLIENTE: `linkReunion` es null',
                  value: {
                    success: true,
                    data: { ...E.CITA_VIRTUAL_PARA_CLIENTE, estado: 'PENDIENTE' },
                    message: 'Cita creada',
                  },
                },
                virtualVistaPorPersonal: {
                  summary: 'Cita virtual programada por el personal: `linkReunion` visible',
                  value: {
                    success: true,
                    data: { ...E.CITA_VIRTUAL_PARA_PERSONAL, origen: 'CLINICA' },
                    message: 'Cita creada',
                  },
                },
              },
            },
          },
        },
        400: datosInvalidos([{ campo: 'veterinarioId', mensaje: 'Este campo es obligatorio' }]),
        401: refRespuesta('Unauthorized'),
        403: respuestaError(
          403,
          ['ROL_NO_PERMITIDO', 'TENANT_MISMATCH', 'NO_ES_VETERINARIO_ASIGNADO', 'CLINICA_SUSPENDIDA'],
          'Rol que no puede reservar, personal en otra clínica, veterinario que agenda para otro o su clínica suspendida',
          { NO_ES_VETERINARIO_ASIGNADO: { message: 'Solo puedes crear citas asignadas a ti' } }
        ),
        404: respuestaError(
          404,
          ['CLINICA_NO_ENCONTRADA', 'SERVICIO_NO_ENCONTRADO', 'MASCOTA_NO_ENCONTRADA'],
          'La clínica, el servicio (de esa clínica) o la mascota no existen'
        ),
        409: respuestaError(
          409,
          ['HORARIO_NO_DISPONIBLE', 'SOLICITUD_DUPLICADA'],
          'El veterinario ya tiene una cita confirmada que se solapa, o la mascota ya tiene una cita vigente en ese horario'
        ),
        413: refRespuesta('PayloadTooLarge'),
        422: respuestaError(
          422,
          ['CLINICA_NO_DISPONIBLE', 'SERVICIO_INACTIVO', 'VETERINARIO_INVALIDO', 'FECHA_INVALIDA', 'FUERA_DE_HORARIO'],
          'Datos coherentes pero rechazados por una regla de negocio'
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    get: {
      tags: ['Citas'],
      summary: 'Listar citas',
      description: descripcionProtegida(
        TODOS_LOS_ROLES,
        '**Qué citas se ven según el rol:** `SUPER_ADMIN` todas (solo lectura); `ADMIN_CLINICA` las de su clínica; ' +
          '`VETERINARIO` solo las asignadas a él; `CLIENTE` las de sus mascotas (en cualquier clínica). Los filtros se combinan ' +
          'con el alcance del rol y nunca lo amplían (un veterinario que pasa `veterinarioId` de otro no ve sus citas).\n\n' +
          '**Rango de fechas** `[desde, hasta)`:\n\n' +
          '- Sin `desde` ni `hasta`: la **semana actual en UTC** (de lunes 00:00 a lunes siguiente 00:00).\n' +
          '- Con un solo extremo, el otro se completa con ±7 días.\n' +
          '- Se incluyen también las citas que **empiezan antes** del rango pero lo cruzan.\n' +
          '- `desde` debe ser anterior a `hasta` y el rango no puede superar 366 días (400 si no).\n' +
          '- Cada extremo es `YYYY-MM-DD` (se interpreta en UTC) o una fecha y hora ISO 8601 con zona horaria.\n\n' +
          'El resultado va ordenado por `fechaHora` ascendente y `meta` indica el rango efectivamente aplicado y el total.\n\n' +
          '`clinicaId` solo lo aplican SUPER_ADMIN y CLIENTE; el personal siempre queda limitado a su clínica.\n\n' +
          '**`linkReunion`:** el personal lo ve siempre; el CLIENTE solo cuando la cita está `EN_CURSO` (antes recibe `null`). ' +
          'En las citas PRESENCIALES siempre es `null`.\n\n' +
          '**Solicitudes:** una solicitud del cliente es una cita `PENDIENTE` (`origen: CLIENTE`); al responderla pasa a `CONFIRMADA` o ' +
          '`RECHAZADA` (con `motivoRechazo`). Para la bandeja del personal usa `GET /citas/solicitudes`. `?estado=RECHAZADA` filtra las rechazadas.'
      ),
      operationId: 'listarCitas',
      'x-roles': TODOS_LOS_ROLES,
      parameters: [
        refParametro('DesdeQuery'),
        refParametro('HastaQuery'),
        refParametro('EstadoQuery'),
        refParametro('VeterinarioIdQuery'),
        refParametro('ClinicaIdQuery'),
      ],
      responses: {
        200: respuestaExito(
          'Citas del rango, ordenadas por `fechaHora`, con `meta` (rango aplicado y total)',
          { type: 'array', items: ref('Cita') },
          {
            data: [E.CITA_PENDIENTE, E.CITA_VIRTUAL_PARA_PERSONAL],
            message: 'Citas obtenidas',
            meta: { desde: '2026-11-23T00:00:00.000Z', hasta: '2026-11-30T00:00:00.000Z', total: 2 },
          },
          { meta: ref('MetaCitas') }
        ),
        400: respuestaError(
          400,
          ['VALIDATION_ERROR'],
          'Formato de fecha inválido, `desde` no anterior a `hasta`, rango de más de 366 días u otro parámetro inválido',
          { VALIDATION_ERROR: { details: [{ campo: 'desde', mensaje: '"desde" debe ser anterior a "hasta"' }] } }
        ),
        401: refRespuesta('Unauthorized'),
        403: respuestaError(403, ['CLINICA_SUSPENDIDA'], 'La clínica del usuario está suspendida'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/citas/solicitudes': {
    get: {
      tags: ['Citas'],
      summary: 'Bandeja de solicitudes',
      description: descripcionProtegida(
        ROLES_BANDEJA,
        'Solicitudes (citas `PENDIENTE`) pendientes de respuesta. El **VETERINARIO** ve las suyas; el **ADMIN_CLINICA** las de toda su ' +
          'clínica y puede filtrar por `veterinarioId`. Va ordenada por `fechaHora` ascendente y devuelve como máximo ' +
          `${LIMITE_SOLICITUDES} solicitudes (\`meta.total\` indica cuántas hay y \`meta.limite\` el tope).\n\n` +
          'Cada elemento es una `Cita` más:\n\n' +
          '- `leida`: el veterinario asignado ya la abrió (`PATCH /citas/{id}/leida`).\n' +
          '- `enConflicto`: se solapa con una cita `CONFIRMADA` o `EN_CURSO` del mismo veterinario o con otra solicitud suya. Es solo un ' +
          'aviso: aceptar una no rechaza las demás.\n' +
          '- `vencida`: la hora ya pasó (solo se puede rechazar). **Se omiten** salvo `incluirVencidas=true`.\n' +
          '- `cliente`: nombre del dueño de la mascota y su correo **enmascarado** (nunca teléfono ni correo completo).'
      ),
      operationId: 'listarSolicitudes',
      'x-roles': ROLES_BANDEJA,
      parameters: [refParametro('SolicitudesVeterinarioIdQuery'), refParametro('IncluirVencidasQuery')],
      responses: {
        200: respuestaExito(
          'Solicitudes pendientes por fecha ascendente, con `meta` (total y tope)',
          { type: 'array', items: ref('SolicitudItem') },
          { data: [E.SOLICITUD_EJEMPLO], message: 'Solicitudes obtenidas', meta: { total: 1, limite: LIMITE_SOLICITUDES } },
          { meta: ref('MetaListaAcotada') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Parámetro de query inválido o no permitido', {
          VALIDATION_ERROR: { details: [{ campo: 'veterinarioId', mensaje: 'Debe ser un identificador UUID válido' }] },
        }),
        401: refRespuesta('Unauthorized'),
        403: respuestaError(
          403,
          ['ROL_NO_PERMITIDO', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'],
          'Rol sin acceso a la bandeja (CLIENTE o SUPER_ADMIN), usuario sin clínica o clínica suspendida'
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/citas/solicitudes/resumen': {
    get: {
      tags: ['Citas'],
      summary: 'Resumen de solicitudes',
      description: descripcionProtegida(
        ROLES_BANDEJA,
        'Contadores para la insignia de «Solicitudes»: `pendientes` (solicitudes `PENDIENTE`) y `noLeidas` (las que el veterinario ' +
          'asignado aún no abrió). Solo cuentan las **no vencidas**. El VETERINARIO cuenta las suyas; el ADMIN_CLINICA, las de su clínica. ' +
          'Es una consulta ligera pensada para sondearla cada cierto tiempo.'
      ),
      operationId: 'resumenSolicitudes',
      'x-roles': ROLES_BANDEJA,
      responses: {
        200: respuestaExito(
          'Contadores de solicitudes',
          ref('ResumenSolicitudes'),
          { data: E.RESUMEN_SOLICITUDES_EJEMPLO, message: 'Resumen de solicitudes obtenido' }
        ),
        401: refRespuesta('Unauthorized'),
        403: respuestaError(
          403,
          ['ROL_NO_PERMITIDO', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'],
          'Rol sin acceso (CLIENTE o SUPER_ADMIN), usuario sin clínica o clínica suspendida'
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/citas/{id}': {
    get: {
      tags: ['Citas'],
      summary: 'Obtener una cita',
      description: descripcionProtegida(
        TODOS_LOS_ROLES,
        'Devuelve una cita con su servicio, veterinario, mascota y clínica. Solo se pueden consultar las citas que el rol ' +
          'puede ver: `SUPER_ADMIN` cualquiera, `ADMIN_CLINICA` las de su clínica, `VETERINARIO` las asignadas a él y ' +
          '`CLIENTE` las de sus mascotas. Una cita fuera de ese alcance responde 404, igual que si no existiera.\n\n' +
          '**`linkReunion`:** el personal lo ve siempre; el CLIENTE solo cuando la cita está `EN_CURSO` (antes recibe `null`). ' +
          'En las citas PRESENCIALES siempre es `null`.'
      ),
      operationId: 'obtenerCita',
      'x-roles': TODOS_LOS_ROLES,
      parameters: parametroId,
      responses: {
        200: {
          description: 'La cita',
          content: {
            [TIPO_JSON]: {
              schema: exito(ref('Cita')),
              examples: {
                presencial: {
                  summary: 'Cita presencial',
                  value: { success: true, data: E.CITA_PENDIENTE, message: 'Cita obtenida' },
                },
                virtualVistaPorPersonal: {
                  summary: 'Cita virtual vista por el personal: enlace visible',
                  value: { success: true, data: E.CITA_VIRTUAL_PARA_PERSONAL, message: 'Cita obtenida' },
                },
                virtualVistaPorCliente: {
                  summary: 'La misma cita virtual vista por el CLIENTE antes de iniciarse: `linkReunion` es null',
                  value: { success: true, data: E.CITA_VIRTUAL_PARA_CLIENTE, message: 'Cita obtenida' },
                },
              },
            },
          },
        },
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: respuestaError(403, ['CLINICA_SUSPENDIDA'], 'La clínica del usuario está suspendida'),
        404: citaNoEncontrada('La cita no existe o está fuera del alcance del usuario (no se distingue)'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/citas/{id}/estado': {
    patch: {
      tags: ['Citas'],
      summary: 'Cambiar el estado de una cita',
      description: descripcionProtegida(
        ROLES_CAMBIAR_ESTADO,
        'Mueve la cita a un nuevo estado según este mapa de transiciones. Cualquier transición que no figure aquí responde ' +
          '422 `TRANSICION_INVALIDA`.\n\n' +
          `${tablaTransiciones()}\n\n` +
          '**Quién puede tocar qué cita:** el `CLIENTE` solo las de sus mascotas; el `ADMIN_CLINICA` las de su clínica; el ' +
          '`VETERINARIO` ve las de su clínica pero solo puede cambiar las **asignadas a él** (en la de un compañero: 403 ' +
          '`NO_ES_VETERINARIO_ASIGNADO`). El `SUPER_ADMIN` no puede modificar citas (403 `ROL_NO_PERMITIDO`). Una cita fuera ' +
          'del alcance del usuario responde 404.\n\n' +
          '**Orden de las comprobaciones:** cita visible (404) → la transición existe (422) → el rol puede hacerla (403) → el ' +
          'veterinario es el asignado (403) → condiciones de modalidad y momento (422).\n\n' +
          '- Las citas **VIRTUAL no pasan a `EN_CURSO` por aquí** sino con `POST /citas/{id}/iniciar-virtual` (422 ' +
          '`TRANSICION_INVALIDA`).\n' +
          '- **Solicitudes (`PENDIENTE`):** `ADMIN_CLINICA` y el `VETERINARIO` asignado las **aceptan** (`CONFIRMADA`) o las **rechazan** ' +
          `(\`RECHAZADA\`, con \`motivoRechazo\` obligatorio de ${MOTIVO_RECHAZO_MIN} a ${MOTIVO_RECHAZO_MAX} caracteres: 400 si falta). ` +
          'Solo el CLIENTE puede cancelar una solicitud pendiente; el personal ya no la cancela, la rechaza (403 si lo intenta).\n' +
          '- **Aceptar revalida el horario bajo el candado del veterinario:** si la hora ya pasó, 422 `SOLICITUD_VENCIDA`; si el veterinario ' +
          'ya no está activo, 422 `VETERINARIO_INVALIDO`; si otra cita suya `CONFIRMADA` o `EN_CURSO` se solapa, 409 `HORARIO_NO_DISPONIBLE` ' +
          '(las demás solicitudes solapadas no se rechazan solas: quedan «en conflicto»). Al aceptar o rechazar se registran ' +
          '`respondidaEn` y, si faltaba, `leidaEn`.\n' +
          '- `motivoCancelacion` es opcional y solo se guarda cuando `estado` es `CANCELADA`.\n' +
          '- Al pasar una cita presencial a `EN_CURSO` se registra `iniciadaEn`.\n' +
          '- Solo `CONFIRMADA` y `EN_CURSO` ocupan el horario; `CANCELADA`, `COMPLETADA`, `NO_ASISTIO` y `RECHAZADA` lo liberan.\n' +
          '- Si otra petición cambia la cita mientras se procesa esta, responde 409 `CONFLICTO_ESTADO`: recarga la cita y ' +
          'reintenta.\n\n' +
          '**`linkReunion`:** el personal lo ve siempre; el CLIENTE solo cuando la cita está `EN_CURSO` (antes recibe `null`).'
      ),
      operationId: 'cambiarEstadoCita',
      'x-roles': ROLES_CAMBIAR_ESTADO,
      parameters: parametroId,
      requestBody: cuerpoJson(ref('CitaCambiarEstado'), {
        confirmar: { summary: 'Aceptar una solicitud (ADMIN_CLINICA o VETERINARIO asignado)', value: { estado: 'CONFIRMADA' } },
        rechazar: {
          summary: 'Rechazar una solicitud con motivo (ADMIN_CLINICA o VETERINARIO asignado)',
          value: { estado: 'RECHAZADA', motivoRechazo: 'Ese día la clínica no atiende; te proponemos el martes por la tarde' },
        },
        cancelar: {
          summary: 'Cancelar con motivo (solo antes de la hora de la cita; una solicitud pendiente solo la cancela el CLIENTE)',
          value: { estado: 'CANCELADA', motivoCancelacion: 'No podré asistir' },
        },
        iniciarPresencial: { summary: 'Iniciar una cita presencial (VETERINARIO asignado)', value: { estado: 'EN_CURSO' } },
        completar: { summary: 'Completar (VETERINARIO asignado)', value: { estado: 'COMPLETADA' } },
        noAsistio: { summary: 'Marcar inasistencia (desde la hora de la cita)', value: { estado: 'NO_ASISTIO' } },
      }),
      responses: {
        200: {
          description: 'Cita actualizada',
          content: {
            [TIPO_JSON]: {
              schema: exito(ref('Cita')),
              examples: {
                confirmada: {
                  summary: 'Tras aceptar la solicitud',
                  value: { success: true, data: E.CITA_CONFIRMADA, message: 'Estado de la cita actualizado' },
                },
                rechazada: {
                  summary: 'Tras rechazar la solicitud con su motivo',
                  value: { success: true, data: E.CITA_RECHAZADA, message: 'Estado de la cita actualizado' },
                },
                cancelada: {
                  summary: 'Tras cancelarla con motivo',
                  value: { success: true, data: E.CITA_CANCELADA, message: 'Estado de la cita actualizado' },
                },
              },
            },
          },
        },
        400: datosInvalidos([
          {
            campo: 'estado',
            mensaje: 'Valor no permitido. Opciones válidas: PENDIENTE, CONFIRMADA, EN_CURSO, COMPLETADA, CANCELADA, NO_ASISTIO, RECHAZADA',
          },
        ]),
        401: refRespuesta('Unauthorized'),
        403: respuestaError(
          403,
          ['ROL_NO_PERMITIDO', 'NO_ES_VETERINARIO_ASIGNADO', 'CLINICA_SUSPENDIDA'],
          'Rol sin permiso para esa transición, veterinario que no es el asignado o clínica suspendida',
          { ROL_NO_PERMITIDO: { message: 'Tu rol no puede realizar este cambio de estado' } }
        ),
        404: citaNoEncontrada('La cita no existe o está fuera del alcance del usuario (no se distingue)'),
        409: respuestaError(
          409,
          ['CONFLICTO_ESTADO', 'HORARIO_NO_DISPONIBLE'],
          'La cita cambió de estado mientras se procesaba la petición, o al aceptar una solicitud el horario ya está ocupado'
        ),
        413: refRespuesta('PayloadTooLarge'),
        422: respuestaError(
          422,
          ['TRANSICION_INVALIDA', 'SOLICITUD_VENCIDA', 'VETERINARIO_INVALIDO'],
          'La transición no existe, no se cumple su condición de modalidad o de momento, la solicitud venció o el veterinario ya no está activo'
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/citas/{id}/leida': {
    patch: {
      tags: ['Citas'],
      summary: 'Marcar una solicitud como leída',
      description: descripcionProtegida(
        ROLES_MARCAR_LEIDA,
        'El **veterinario asignado** marca la solicitud como leída (registra `leidaEn`) y deja de contar en `noLeidas`. Es **idempotente**: ' +
          'repetirla, o hacerla sobre una cita que ya no está `PENDIENTE`, no cambia nada y responde 200. El ADMIN_CLINICA no marca solicitudes ' +
          'como leídas (403). Otro veterinario de la clínica recibe 403 `NO_ES_VETERINARIO_ASIGNADO`; una cita de otra clínica, 404.'
      ),
      operationId: 'marcarSolicitudLeida',
      'x-roles': ROLES_MARCAR_LEIDA,
      parameters: parametroId,
      responses: {
        200: respuestaExito(
          'La solicitud, con `leidaEn` informado',
          ref('Cita'),
          { data: { ...E.CITA_PENDIENTE, leidaEn: '2026-11-17T15:58:00.000Z' }, message: 'Solicitud marcada como leída' }
        ),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: respuestaError(
          403,
          ['ROL_NO_PERMITIDO', 'SIN_CLINICA', 'NO_ES_VETERINARIO_ASIGNADO', 'CLINICA_SUSPENDIDA'],
          'Rol que no es veterinario, usuario sin clínica, veterinario que no es el asignado o clínica suspendida'
        ),
        404: citaNoEncontrada('La cita no existe en la clínica del veterinario'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/citas/{id}/iniciar-virtual': {
    post: {
      tags: ['Citas'],
      summary: 'Iniciar la videollamada de una cita virtual',
      description: descripcionProtegida(
        ROLES_INICIAR_VIRTUAL,
        'Única vía para pasar una cita **VIRTUAL** a `EN_CURSO`. Solo el **veterinario asignado** a la cita puede hacerlo. ' +
          'Registra `iniciadaEn` y devuelve la cita con `linkReunion`; a partir de ese momento el CLIENTE también ve el enlace ' +
          'en sus consultas.\n\n' +
          'Condiciones, en este orden: la cita existe en la clínica del veterinario (404) → es el veterinario asignado (403 ' +
          '`NO_ES_VETERINARIO_ASIGNADO`) → la cita es VIRTUAL (422 `NO_ES_VIRTUAL`) → está `CONFIRMADA` (422 ' +
          '`TRANSICION_INVALIDA`) → estamos dentro de la ventana, desde **' +
          `${VENTANA_INICIO_VIRTUAL_MIN} minutos antes** de \`fechaHora\` hasta \`fechaFin\` (422 \`FUERA_DE_VENTANA\`).\n\n` +
          'Si otra petición cambia la cita mientras se procesa esta, responde 409 `CONFLICTO_ESTADO`.'
      ),
      operationId: 'iniciarCitaVirtual',
      'x-roles': ROLES_INICIAR_VIRTUAL,
      parameters: parametroId,
      responses: {
        200: respuestaExito(
          'Videollamada iniciada: la cita queda `EN_CURSO` y se devuelve el `linkReunion`',
          ref('Cita'),
          { data: E.CITA_VIRTUAL_EN_CURSO, message: 'Videollamada iniciada' }
        ),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: respuestaError(
          403,
          ['ROL_NO_PERMITIDO', 'SIN_CLINICA', 'NO_ES_VETERINARIO_ASIGNADO', 'CLINICA_SUSPENDIDA'],
          'Rol que no es veterinario, usuario sin clínica, veterinario que no es el asignado o clínica suspendida',
          { SIN_CLINICA: { summary: 'El veterinario no tiene clínica asignada (solo ante datos inconsistentes)' } }
        ),
        404: citaNoEncontrada('La cita no existe en la clínica del veterinario'),
        409: respuestaError(409, ['CONFLICTO_ESTADO'], 'La cita cambió de estado mientras se procesaba la petición'),
        422: respuestaError(
          422,
          ['NO_ES_VIRTUAL', 'TRANSICION_INVALIDA', 'FUERA_DE_VENTANA'],
          'La cita no es virtual, no está CONFIRMADA o se intenta fuera de la ventana horaria',
          {
            TRANSICION_INVALIDA: {
              summary: 'La cita no está CONFIRMADA',
              message: 'Solo se puede iniciar una cita virtual que esté CONFIRMADA',
            },
          }
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
