'use strict';

/**
 * Rutas de mascotas (paths relativos a servers[0] = /api).
 * Código real: src/modules/mascotas/{mascota.routes,mascota.schema,mascota.service,mascota.controller}.js
 *
 * Las mascotas no pertenecen a una clínica sino a su dueño (CLIENTE): el dueño sale SIEMPRE del
 * token y no hay `tenantScope`. Orden de middlewares: authenticate -> authorize (rol) -> validate,
 * así que un rol no permitido recibe 403 antes de que se valide la ruta o el cuerpo.
 */

const { ROLES } = require('../../../constants/roles');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, cuerpoJson, descripcionProtegida } = require('../utils');
const E = require('../ejemplos');

const { ADMIN_CLINICA, VETERINARIO, CLIENTE } = ROLES;
const ROLES_DUENO = [CLIENTE];
const ROLES_LECTURA = [CLIENTE, ADMIN_CLINICA, VETERINARIO];

// 403 de las rutas solo de CLIENTE: el cliente no pertenece a una clínica, así que no hay suspensión.
const soloCliente = () => respuestaError(403, ['ROL_NO_PERMITIDO'], 'Solo el CLIENTE (dueño) puede usar esta operación');

// 403 de la lectura mixta: el personal de una clínica suspendida es rechazado al autenticarse.
const lecturaMixta = () =>
  respuestaError(403, ['ROL_NO_PERMITIDO', 'CLINICA_SUSPENDIDA'], 'El SUPER_ADMIN no puede leer mascotas, o la clínica del personal está suspendida');

const noEncontrada = (descripcion) => respuestaError(404, ['MASCOTA_NO_ENCONTRADA'], descripcion);

const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });

const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
    VALIDATION_ERROR: { details },
  });

const parametroId = [refParametro('MascotaIdPath')];

const DETALLES_DATOS_INVALIDOS = [
  { campo: 'fechaNacimiento', mensaje: 'La fecha de nacimiento no puede ser futura' },
  { campo: 'usuarioId', mensaje: 'Campos no permitidos: usuarioId' },
];

const paths = {
  '/mascotas': {
    get: {
      tags: ['Mascotas'],
      summary: 'Listar mis mascotas',
      description: descripcionProtegida(
        ROLES_DUENO,
        'Devuelve **solo las mascotas del cliente autenticado**, ordenadas por nombre. El dueño sale del token: no se puede ' +
          'consultar las mascotas de otro cliente. **No hay paginación**: se devuelven todas.\n\n' +
          'Es la forma de obtener el `mascotaId` que pide `POST /citas`.'
      ),
      operationId: 'listarMascotas',
      'x-roles': ROLES_DUENO,
      responses: {
        200: respuestaExito(
          'Mascotas del cliente, ordenadas por nombre',
          { type: 'array', items: ref('Mascota') },
          { data: [E.MASCOTA_FIRULAIS], message: 'Mascotas obtenidas' }
        ),
        401: refRespuesta('Unauthorized'),
        403: soloCliente(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    post: {
      tags: ['Mascotas'],
      summary: 'Registrar una mascota',
      description: descripcionProtegida(
        ROLES_DUENO,
        'Crea una mascota **del cliente autenticado**. El dueño (`usuarioId`) sale SIEMPRE del token: el cuerpo no admite ' +
          '`usuarioId` (ni ningún otro campo desconocido) y lo rechaza con 400.\n\n' +
          '- `nombre`: 1 a 80 caracteres.\n' +
          '- `especie`: texto libre de 2 a 40 caracteres (no hay catálogo cerrado).\n' +
          '- `raza`: opcional, hasta 80 caracteres.\n' +
          '- `fechaNacimiento`: opcional, `YYYY-MM-DD` de un día que exista y que **no sea futuro** (se compara con hoy en UTC).'
      ),
      operationId: 'crearMascota',
      'x-roles': ROLES_DUENO,
      requestBody: cuerpoJson(ref('MascotaCrear'), {
        completo: {
          summary: 'Con todos los campos',
          value: { nombre: 'Luna', especie: 'Gato', raza: 'Siamés', fechaNacimiento: '2023-08-02' },
        },
        minimo: {
          summary: 'Solo los campos obligatorios (sin raza ni fecha de nacimiento)',
          value: { nombre: 'Michi', especie: 'Gato' },
        },
      }),
      responses: {
        201: respuestaExito('Mascota creada', ref('Mascota'), { data: E.MASCOTA_LUNA, message: 'Mascota creada' }),
        400: datosInvalidos(DETALLES_DATOS_INVALIDOS),
        401: refRespuesta('Unauthorized'),
        403: soloCliente(),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/mascotas/{id}': {
    get: {
      tags: ['Mascotas'],
      summary: 'Obtener una mascota',
      description: descripcionProtegida(
        ROLES_LECTURA,
        'Devuelve una mascota. Quién puede verla:\n\n' +
          '- **CLIENTE:** solo las suyas. Una mascota de otro dueño responde 404, igual que si no existiera.\n' +
          '- **ADMIN_CLINICA y VETERINARIO:** cualquier mascota que tenga **al menos una cita en su clínica** (de cualquier ' +
          'estado). Si no tiene citas en su clínica, responde 404 (nunca 403).\n' +
          '- **SUPER_ADMIN:** 403 `ROL_NO_PERMITIDO`.\n\n' +
          'Solo el personal necesita esta ruta para consultar la ficha de una mascota que aparece en una cita; el dueño suele ' +
          'usar `GET /mascotas`.'
      ),
      operationId: 'obtenerMascota',
      'x-roles': ROLES_LECTURA,
      parameters: parametroId,
      responses: {
        200: respuestaExito('La mascota', ref('Mascota'), { data: E.MASCOTA_FIRULAIS, message: 'Mascota obtenida' }),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: lecturaMixta(),
        404: noEncontrada(
          'La mascota no existe, es de otro dueño (CLIENTE) o no tiene citas en la clínica del personal (no se distingue)'
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    put: {
      tags: ['Mascotas'],
      summary: 'Reemplazar una mascota',
      description: descripcionProtegida(
        ROLES_DUENO,
        '**Reemplazo completo (PUT):** el cuerpo describe la mascota entera. Los campos opcionales que no se envíen (`raza`, ' +
          '`fechaNacimiento`) quedan en `null`; no son "dejar como estaba". Las mismas reglas que al crearla. ' +
          'Solo se puede modificar una mascota **propia**: la de otro dueño responde 404 y no se toca.'
      ),
      operationId: 'actualizarMascota',
      'x-roles': ROLES_DUENO,
      parameters: parametroId,
      requestBody: cuerpoJson(ref('MascotaCrear'), {
        completo: {
          summary: 'Corregir la raza de Firulais',
          value: { nombre: 'Firulais', especie: 'Perro', raza: 'Labrador mestizo', fechaNacimiento: '2021-03-15' },
        },
        minimo: {
          summary: 'Solo obligatorios: `raza` y `fechaNacimiento` pasan a null',
          value: { nombre: 'Firulais', especie: 'Perro' },
        },
      }),
      responses: {
        200: respuestaExito(
          'Mascota actualizada',
          ref('Mascota'),
          {
            data: { ...E.MASCOTA_FIRULAIS, raza: 'Labrador mestizo', updatedAt: '2026-11-18T10:00:00.000Z' },
            message: 'Mascota actualizada',
          }
        ),
        400: datosInvalidos(DETALLES_DATOS_INVALIDOS),
        401: refRespuesta('Unauthorized'),
        403: soloCliente(),
        404: noEncontrada('La mascota no existe o es de otro dueño (no se distingue)'),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    delete: {
      tags: ['Mascotas'],
      summary: 'Eliminar una mascota',
      description: descripcionProtegida(
        ROLES_DUENO,
        'Borrado **físico**, permitido solo si la mascota nunca tuvo citas. Si tiene citas asociadas (de cualquier estado) ' +
          'responde 409 `MASCOTA_CON_CITAS`. Solo se puede eliminar una mascota **propia**: la de otro dueño responde 404 y no ' +
          'se toca. Responde 204 sin cuerpo.'
      ),
      operationId: 'eliminarMascota',
      'x-roles': ROLES_DUENO,
      parameters: parametroId,
      responses: {
        204: { description: 'Mascota eliminada (sin cuerpo).' },
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: soloCliente(),
        404: noEncontrada('La mascota no existe o es de otro dueño (no se distingue)'),
        409: respuestaError(409, ['MASCOTA_CON_CITAS'], 'La mascota tiene citas asociadas y no puede eliminarse'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
