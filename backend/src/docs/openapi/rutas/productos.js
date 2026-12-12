'use strict';

/**
 * Rutas de la tienda: catálogo de productos de la clínica (paths relativos a servers[0] = /api).
 * Código real: src/modules/productos/{producto.routes,producto.schema,producto.service,producto.controller}.js
 *
 * Orden de middlewares real (rutas del personal): authenticate -> authorize (rol) -> tenantScope (clínica) -> validate.
 * Por eso un rol no permitido recibe 403 antes de que se valide el cuerpo, la ruta o se procese el archivo.
 * Las dos rutas públicas (`/public/clinicas/{clinicaId}/productos...`) no exigen token y solo ven clínicas ACTIVAS.
 */

const { ROLES } = require('../../../constants/roles');
const { MAX_BYTES_IMAGEN } = require('../../../middlewares/subirArchivo');
const { UMBRAL_STOCK_BAJO } = require('../../../modules/productos/producto.rules');
const { LIMITE_MAXIMO } = require('../../../utils/paginacion');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, cuerpoJson, descripcionProtegida } = require('../utils');
const { PRODUCTO, PRODUCTO_SIN_IMAGEN, CLINICA_DE_PEDIDO, aPublico, META } = require('../ejemplosTienda');

const { ADMIN_CLINICA, VETERINARIO } = ROLES;
const ROLES_LECTURA = [ADMIN_CLINICA, VETERINARIO];
const ROLES_ESCRITURA = [ADMIN_CLINICA];

// --- Respuestas de error repetidas ---------------------------------------------------------------

// 403 de las rutas con authorize + tenantScope (cada llamada devuelve un objeto nuevo).
const prohibido = () =>
  respuestaError(403, ['ROL_NO_PERMITIDO', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'], 'Sin permiso para esta operación', {
    SIN_CLINICA: { summary: 'El usuario del personal no tiene clínica asignada (solo ante datos inconsistentes)' },
  });

const noEncontrado = () =>
  respuestaError(404, ['PRODUCTO_NO_ENCONTRADO'], 'El producto no existe o pertenece a otra clínica (no se distingue)');

const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });

const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
    VALIDATION_ERROR: { details },
  });

// Cabeceras de la imagen servida (las fija utils/enviarImagen.js; las mismas que las del logo).
const CABECERAS_IMAGEN = {
  'X-Content-Type-Options': {
    description: 'Impide que el navegador reinterprete el tipo del archivo.',
    schema: { type: 'string', enum: ['nosniff'] },
  },
  'Content-Security-Policy': {
    description: 'Aísla el archivo: nada se puede cargar ni ejecutar desde él.',
    schema: { type: 'string', example: "default-src 'none'; sandbox" },
  },
  'Content-Disposition': {
    description: 'Se muestra en el navegador (inline); el nombre usa la extensión real.',
    schema: { type: 'string', example: 'inline; filename="producto.png"' },
  },
  'Cache-Control': {
    description: 'Caché de un año: la URL (`?v=`) cambia cuando se sube otra imagen.',
    schema: { type: 'string', example: 'public, max-age=31536000, immutable' },
  },
  'Cross-Origin-Resource-Policy': {
    description: 'Permite incrustar la imagen desde otro origen (el sitio de la clínica).',
    schema: { type: 'string', enum: ['cross-origin'] },
  },
};

const parametroId = [refParametro('ProductoId')];
const consultaPaginada = [refParametro('PaginaQuery'), refParametro('LimiteQuery')];

const paths = {
  '/public/productos': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Listar la tienda de todas las clínicas',
      description:
        'Productos **activos** de **todas las clínicas activas**, paginados y con los más recientes primero. Cada producto trae la ' +
        '`clinica` que lo vende. Alimenta la tienda general y el inicio. Un producto con `stock` 0 sigue apareciendo (agotado).\n\n' +
        '- `q` (nombre o descripción), `categoria`, `pagina` y `limite` (1 a ' + LIMITE_MAXIMO + ', 12 por defecto).\n' +
        '- `imagenUrl` es la ruta de `GET /public/clinicas/{clinicaId}/productos/{id}/imagen` (o `null`).\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'listarProductosGenerales',
      security: [],
      parameters: [refParametro('ProductoTextoQuery'), refParametro('ProductoCategoriaQuery'), ...consultaPaginada],
      responses: {
        200: respuestaExito(
          'Página de productos activos de las clínicas activas',
          { type: 'array', items: ref('ProductoGeneral') },
          {
            data: [aPublico(PRODUCTO), aPublico(PRODUCTO_SIN_IMAGEN)].map((p) => ({ ...p, clinica: CLINICA_DE_PEDIDO })),
            message: 'Productos de las clínicas',
            meta: META,
          },
          { meta: ref('MetaPaginacion') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Un parámetro de la query no es válido', {
          VALIDATION_ERROR: { details: [{ campo: 'limite', mensaje: `Debe ser menor o igual a ${LIMITE_MAXIMO}` }] },
        }),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/productos/{id}': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Obtener un producto de la tienda general',
      description:
        'Detalle de un producto **activo** de una clínica **activa**, con la `clinica` que lo vende. Un producto inexistente, ' +
        'oculto o de una clínica suspendida responde 404 `PRODUCTO_NO_ENCONTRADO` (no se distingue).\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'obtenerProductoPublico',
      security: [],
      parameters: parametroId,
      responses: {
        200: respuestaExito(
          'Producto con su clínica',
          ref('ProductoGeneral'),
          { data: { ...aPublico(PRODUCTO), clinica: CLINICA_DE_PEDIDO }, message: 'Producto obtenido' }
        ),
        400: idInvalido(),
        404: respuestaError(404, ['PRODUCTO_NO_ENCONTRADO'], 'El producto no existe, está oculto o es de una clínica suspendida', {
          PRODUCTO_NO_ENCONTRADO: { message: 'El producto no existe o no está disponible' },
        }),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/productos': {
    get: {
      tags: ['Productos'],
      summary: 'Listar los productos de mi clínica',
      description: descripcionProtegida(
        ROLES_LECTURA,
        'Catálogo de la clínica del usuario, **paginado** y ordenado por nombre; incluye los productos inactivos. La clínica sale del token: ' +
          'no se puede consultar el catálogo de otra. El VETERINARIO solo consulta (no gestiona).\n\n' +
          '- `q`: texto en el nombre o la descripción (sin distinguir mayúsculas; sí distingue los acentos).\n' +
          '- `categoria`, `activo` (`true`/`false`) y `bajoStock=true` (' + UMBRAL_STOCK_BAJO + ' unidades o menos) filtran el listado.\n' +
          `- \`pagina\` (desde 1) y \`limite\` (1 a ${LIMITE_MAXIMO}, 12 por defecto); \`meta\` trae el total y el número de páginas.`
      ),
      operationId: 'listarProductos',
      'x-roles': ROLES_LECTURA,
      parameters: [
        refParametro('ProductoTextoQuery'),
        refParametro('ProductoCategoriaQuery'),
        refParametro('ActivoQuery'),
        refParametro('BajoStockQuery'),
        ...consultaPaginada,
      ],
      responses: {
        200: respuestaExito(
          'Página de productos de la clínica, ordenados por nombre',
          { type: 'array', items: ref('Producto') },
          { data: [PRODUCTO, PRODUCTO_SIN_IMAGEN], message: 'Productos obtenidos', meta: META },
          { meta: ref('MetaPaginacion') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Un parámetro de la query no es válido', {
          VALIDATION_ERROR: { details: [{ campo: 'limite', mensaje: `Debe ser menor o igual a ${LIMITE_MAXIMO}` }] },
        }),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    post: {
      tags: ['Productos'],
      summary: 'Crear un producto',
      description: descripcionProtegida(
        ROLES_ESCRITURA,
        'Crea un producto en la clínica del usuario. La clínica sale SIEMPRE del token: el cuerpo no admite `clinicaId` (ni ninguna otra ' +
          'clave desconocida, como `imagenClave`) y lo rechaza con 400.\n\n' +
          '- `nombre` es único dentro de la clínica **sin distinguir mayúsculas** (si no, 409 `PRODUCTO_DUPLICADO`).\n' +
          '- `precio`: obligatorio, ≥ 0 con hasta 2 decimales. `stock`: entero ≥ 0 (0 si se omite). `categoria`: `OTRO` si se omite.\n' +
          '- `activo`: `true` si se omite; los inactivos no aparecen en la tienda pública.\n' +
          '- La imagen se sube después con `POST /productos/{id}/imagen`.'
      ),
      operationId: 'crearProducto',
      'x-roles': ROLES_ESCRITURA,
      requestBody: cuerpoJson(ref('ProductoCrear'), {
        completo: {
          summary: 'Con todos los campos',
          value: {
            nombre: 'Collar antipulgas',
            descripcion: 'Protección contra pulgas y garrapatas hasta por 6 meses.',
            precio: 38,
            stock: 15,
            categoria: 'MEDICAMENTO_VENTA_LIBRE',
            activo: true,
          },
        },
        minimo: { summary: 'Solo lo obligatorio (stock 0, categoría OTRO, activo)', value: { nombre: 'Peine de metal', precio: 12.5 } },
      }),
      responses: {
        201: respuestaExito('Producto creado', ref('Producto'), { data: PRODUCTO, message: 'Producto creado' }),
        400: datosInvalidos([
          { campo: 'precio', mensaje: 'Debe ser múltiplo de 0.01' },
          { campo: 'clinicaId', mensaje: 'Campos no permitidos: clinicaId' },
        ]),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        409: respuestaError(409, ['PRODUCTO_DUPLICADO'], 'Ya existe un producto con ese nombre en la clínica'),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/productos/{id}': {
    get: {
      tags: ['Productos'],
      summary: 'Obtener un producto de mi clínica',
      description: descripcionProtegida(
        ROLES_LECTURA,
        'Devuelve un producto de la clínica del usuario. Un producto de otra clínica o inexistente responde 404 (no se distingue).'
      ),
      operationId: 'obtenerProducto',
      'x-roles': ROLES_LECTURA,
      parameters: parametroId,
      responses: {
        200: respuestaExito('Producto de la clínica', ref('Producto'), { data: PRODUCTO, message: 'Producto obtenido' }),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    put: {
      tags: ['Productos'],
      summary: 'Reemplazar un producto',
      description: descripcionProtegida(
        ROLES_ESCRITURA,
        'Reemplaza el producto completo: `nombre`, `precio`, `stock`, `categoria` y `activo` son obligatorios; `descripcion` ausente o vacía ' +
          'queda en null. La imagen se conserva. Para cambiar solo algunos campos usa PATCH. El nombre sigue siendo único por clínica ' +
          '(409 `PRODUCTO_DUPLICADO`) y cambiar el precio no altera los pedidos ya hechos.'
      ),
      operationId: 'reemplazarProducto',
      'x-roles': ROLES_ESCRITURA,
      parameters: parametroId,
      requestBody: cuerpoJson(ref('ProductoReemplazar'), {
        completo: {
          summary: 'Producto completo',
          value: {
            nombre: 'Collar antipulgas',
            descripcion: 'Protección contra pulgas y garrapatas hasta por 8 meses.',
            precio: 42.5,
            stock: 20,
            categoria: 'MEDICAMENTO_VENTA_LIBRE',
            activo: true,
          },
        },
      }),
      responses: {
        200: respuestaExito('Producto actualizado', ref('Producto'), {
          data: { ...PRODUCTO, precio: 42.5, stock: 20 },
          message: 'Producto actualizado',
        }),
        400: datosInvalidos([{ campo: 'stock', mensaje: 'Este campo es obligatorio' }]),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        409: respuestaError(409, ['PRODUCTO_DUPLICADO'], 'Otro producto de la clínica ya usa ese nombre'),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    patch: {
      tags: ['Productos'],
      summary: 'Modificar un producto (cambio parcial)',
      description: descripcionProtegida(
        ROLES_ESCRITURA,
        'Cambia **solo los campos enviados** (al menos uno); el resto queda intacto. Un producto de otra clínica o inexistente responde 404.\n\n' +
          '- `descripcion: null` (o vacía) la borra.\n' +
          '- Cambiar el `nombre` mantiene la unicidad por clínica (409 `PRODUCTO_DUPLICADO`); conservar el propio o cambiar sus mayúsculas está bien.\n' +
          '- Cambiar el `precio` **no altera los pedidos ya hechos**: cada pedido copia el precio y el nombre al crearse.\n' +
          '- Cambiar `stock` aquí es un ajuste manual de inventario (confirmar y cancelar pedidos lo mueven solo).'
      ),
      operationId: 'actualizarProducto',
      'x-roles': ROLES_ESCRITURA,
      parameters: parametroId,
      requestBody: cuerpoJson(ref('ProductoActualizar'), {
        precioYStock: { summary: 'Cambiar precio y stock', value: { precio: 42.5, stock: 20 } },
        desactivar: { summary: 'Ocultar el producto de la tienda', value: { activo: false } },
        sinDescripcion: { summary: 'Borrar la descripción', value: { descripcion: null } },
      }),
      responses: {
        200: respuestaExito('Producto actualizado', ref('Producto'), {
          data: { ...PRODUCTO, precio: 42.5, stock: 20 },
          message: 'Producto actualizado',
        }),
        400: datosInvalidos([{ campo: '(raíz)', mensaje: 'Envía al menos un campo para modificar' }]),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        409: respuestaError(409, ['PRODUCTO_DUPLICADO'], 'Otro producto de la clínica ya usa ese nombre'),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    delete: {
      tags: ['Productos'],
      summary: 'Eliminar un producto',
      description: descripcionProtegida(
        ROLES_ESCRITURA,
        'Borra el producto **solo si nunca se pidió**: los pedidos conservan su historial, así que un producto con pedidos responde ' +
          '409 `PRODUCTO_CON_PEDIDOS` y debe **desactivarse** (`PATCH /productos/{id}` con `activo: false`). Borra también su imagen del ' +
          'almacenamiento (si ese borrado fallara, la operación no falla). Un producto de otra clínica responde 404.'
      ),
      operationId: 'eliminarProducto',
      'x-roles': ROLES_ESCRITURA,
      parameters: parametroId,
      responses: {
        204: { description: 'Producto eliminado (sin cuerpo)' },
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        409: respuestaError(409, ['PRODUCTO_CON_PEDIDOS'], 'El producto tiene pedidos (desactívalo en su lugar)'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/productos/{id}/imagen': {
    post: {
      tags: ['Productos'],
      summary: 'Subir la imagen de un producto',
      description: descripcionProtegida(
        ROLES_ESCRITURA,
        'Sube (o **reemplaza**) la imagen del producto como `multipart/form-data` con UN solo campo, `imagen`. Responde con el producto ' +
          'actualizado (`imagenUrl`, la ruta pública de la imagen: ver `GET /public/clinicas/{clinicaId}/productos/{id}/imagen`).\n\n' +
          `- **Tamaño:** hasta ${MAX_BYTES_IMAGEN / 1024 / 1024} MiB (si lo supera, 413 \`ARCHIVO_DEMASIADO_GRANDE\`).\n` +
          '- **Tipo:** PNG, JPEG o WebP, validado por los **primeros bytes** (magic bytes). El nombre y el `Content-Type` declarados se ' +
          'IGNORAN: un SVG, un GIF o un texto renombrado `.png` dan 415 `TIPO_ARCHIVO_NO_PERMITIDO`.\n' +
          '- **Estructura:** exactamente un archivo en el campo `imagen` y ningún campo de texto (400 `VALIDATION_ERROR` si hay más partes o ' +
          'el archivo viene en otro campo; 400 `ARCHIVO_REQUERIDO` si no hay archivo).\n' +
          '- **Reemplazo:** se guarda el archivo nuevo, se actualiza el producto y solo entonces se borra el anterior.\n' +
          '- El multipart solo se procesa si el usuario ya está autorizado (el VETERINARIO y el CLIENTE reciben 403 sin que se lea el archivo). ' +
          'Un producto de otra clínica responde 404 y no deja ningún archivo guardado.'
      ),
      operationId: 'subirImagenProducto',
      'x-roles': ROLES_ESCRITURA,
      parameters: parametroId,
      requestBody: {
        required: true,
        description: 'Archivo de imagen en el campo `imagen` (único campo admitido).',
        content: {
          'multipart/form-data': {
            schema: ref('ProductoImagenSubida'),
            encoding: { imagen: { contentType: 'image/png, image/jpeg, image/webp' } },
          },
        },
      },
      responses: {
        200: respuestaExito('Producto con la imagen subida', ref('Producto'), {
          data: PRODUCTO,
          message: 'Imagen del producto actualizada',
        }),
        400: respuestaError(
          400,
          ['ARCHIVO_REQUERIDO', 'VALIDATION_ERROR', 'JSON_INVALIDO'],
          'Sin archivo, multipart mal formado, campos de más o archivo en otro campo; id inválido; o un cuerpo JSON roto',
          {
            VALIDATION_ERROR: {
              summary: 'Más de una parte, un campo de texto, un archivo que no viene en el campo `imagen` o un id que no es UUID',
              details: [{ campo: 'foto', mensaje: 'El archivo debe enviarse en el campo "imagen"' }],
            },
          }
        ),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        413: respuestaError(413, ['ARCHIVO_DEMASIADO_GRANDE', 'PAYLOAD_DEMASIADO_GRANDE'], 'El archivo supera 1 MiB, o el cuerpo JSON supera el límite'),
        415: respuestaError(415, ['TIPO_ARCHIVO_NO_PERMITIDO'], 'El archivo no es un PNG, JPEG ni WebP (se comprueba por sus bytes)'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    delete: {
      tags: ['Productos'],
      summary: 'Quitar la imagen de un producto',
      description: descripcionProtegida(
        ROLES_ESCRITURA,
        'Borra la clave de la imagen del producto y su archivo del almacenamiento. **Idempotente:** si el producto no tiene imagen responde ' +
          'igual (200). Responde con el producto (`imagenUrl: null`). Un producto de otra clínica responde 404.'
      ),
      operationId: 'eliminarImagenProducto',
      'x-roles': ROLES_ESCRITURA,
      parameters: parametroId,
      responses: {
        200: respuestaExito('Producto sin imagen', ref('Producto'), {
          data: { ...PRODUCTO, imagenUrl: null },
          message: 'Imagen del producto eliminada',
        }),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/clinicas/{clinicaId}/productos': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Listar la tienda de una clínica',
      description:
        'Productos **activos** de una clínica **activa**, paginados y ordenados por nombre, con solo lo necesario para comprar (sin estado ni ' +
        'fechas internas). Un producto con `stock` 0 sigue apareciendo (agotado) pero no se puede pedir.\n\n' +
        '- `q` (nombre o descripción), `categoria`, `pagina` y `limite` (1 a ' + LIMITE_MAXIMO + ', 12 por defecto).\n' +
        '- `imagenUrl` es la ruta de `GET /public/clinicas/{clinicaId}/productos/{id}/imagen` (o `null`).\n' +
        '- Una clínica inexistente o suspendida responde 404 `CLINICA_NO_ENCONTRADA`.\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'listarProductosPublicos',
      security: [],
      parameters: [
        refParametro('ClinicaIdPath'),
        refParametro('ProductoTextoQuery'),
        refParametro('ProductoCategoriaQuery'),
        ...consultaPaginada,
      ],
      responses: {
        200: respuestaExito(
          'Página de productos activos de la clínica',
          { type: 'array', items: ref('ProductoPublico') },
          { data: [aPublico(PRODUCTO), aPublico(PRODUCTO_SIN_IMAGEN)], message: 'Productos de la clínica', meta: META },
          { meta: ref('MetaPaginacion') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la clínica no es un UUID válido o un parámetro de la query es inválido', {
          VALIDATION_ERROR: { details: [{ campo: 'clinicaId', mensaje: 'Debe ser un identificador UUID válido' }] },
        }),
        404: respuestaError(404, ['CLINICA_NO_ENCONTRADA'], 'La clínica no existe o está suspendida', {
          CLINICA_NO_ENCONTRADA: { message: 'La clínica no existe o no está disponible' },
        }),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/clinicas/{clinicaId}/productos/{id}/imagen': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Descargar la imagen de un producto',
      description:
        'Devuelve el **archivo de imagen** (no JSON) de un producto activo de una clínica activa: `image/png`, `image/jpeg` o `image/webp`. ' +
        'La ruta exacta (con `?v=`) llega en `imagenUrl`; `v` solo invalida la caché y el servidor lo ignora.\n\n' +
        '- Responde 404 `IMAGEN_NO_ENCONTRADA` si la clínica está suspendida, el producto no existe, **no es de esa clínica**, está inactivo o no ' +
        'tiene imagen.\n' +
        '- Cabeceras de seguridad: `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src \'none\'; sandbox`, ' +
        '`Content-Disposition: inline; filename="producto.<ext>"` y `Cross-Origin-Resource-Policy: cross-origin`. Caché de un año (`immutable`).\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'obtenerImagenProducto',
      security: [],
      parameters: [refParametro('ClinicaIdPath'), refParametro('ProductoId')],
      responses: {
        200: {
          description: 'Imagen del producto (el `Content-Type` es el real del archivo) con sus cabeceras de seguridad y de caché',
          headers: CABECERAS_IMAGEN,
          content: {
            'image/png': { schema: { type: 'string', format: 'binary' } },
            'image/jpeg': { schema: { type: 'string', format: 'binary' } },
            'image/webp': { schema: { type: 'string', format: 'binary' } },
          },
        },
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Algún identificador de la ruta no es un UUID válido', {
          VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
        }),
        404: respuestaError(404, ['IMAGEN_NO_ENCONTRADA'], 'La clínica está suspendida o el producto no existe, es de otra clínica, está inactivo o no tiene imagen'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
