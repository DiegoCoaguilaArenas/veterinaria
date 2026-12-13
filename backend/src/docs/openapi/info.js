'use strict';

/**
 * Cabecera del spec: `info` (con la guía de uso en Markdown) y `tags` (el orden de la lista es el
 * orden de los grupos en Swagger UI).
 */

const { version } = require('../../../package.json');
const { CREDENCIALES_SEED, PASSWORD_SEED } = require('./ejemplos');
const { VENTANA_EDICION_HORAS } = require('../../modules/historias/historia.rules');

const filasCredenciales = Object.values(CREDENCIALES_SEED)
  .map((c) => `| \`${c.rol}\` | \`${c.email}\` | ${c.descripcion} |`)
  .join('\n');

const description = `
API REST de la plataforma SaaS **multi-clínica veterinaria (Clinipet)**. Cada clínica es un inquilino (*tenant*) con su propio personal, catálogo de servicios y citas; los clientes (dueños de mascotas) son globales y pueden reservar en cualquier clínica.

## Cómo probarla desde esta página

1. Abre \`POST /auth/login\`, pulsa **Try it out**, elige uno de los ejemplos de usuario (hay uno por rol) y pulsa **Execute**.
2. Copia el valor de \`data.token\` de la respuesta.
3. Pulsa **Authorize** (arriba a la derecha), pega el token **sin** el prefijo \`Bearer\` y confirma. Desde ese momento todos los endpoints con candado se envían con tu sesión (Swagger UI la recuerda al recargar la página).
4. El token dura 8 horas (\`JWT_EXPIRES_IN\`) y no hay refresh: al expirar, repite el login.

### Usuarios del seed de desarrollo

Se crean con \`npm run prisma:seed\`. Todos usan la contraseña \`${PASSWORD_SEED}\`.

| Rol | Correo | Descripción |
|---|---|---|
${filasCredenciales}

> Son datos de **desarrollo local**. Si despliegas la API en un servidor público, desactiva la documentación (\`DOCS_ENABLED=false\`, que es el valor por defecto en producción) o cambia las contraseñas.

### Cómo obtener los identificadores que piden algunos endpoints

- Tu propio \`id\` y tu \`clinicaId\`: \`GET /auth/me\`.
- \`servicioId\`: \`GET /servicios\` (personal de la clínica) o \`GET /public/clinicas/{clinicaId}/servicios\` (público).
- \`mascotaId\`: \`GET /mascotas\` autenticado como **CLIENTE** (\`cliente@vetsaas.test\`); también devuelve el \`id\` al crear una con \`POST /mascotas\`. El **personal** que programa una cita la obtiene de \`GET /pacientes\` o de \`GET /pacientes/buscar?email=...\`.
- \`veterinarioId\`: \`GET /public/clinicas/{clinicaId}/veterinarios\` (público): veterinarios activos de esa clínica. Como **ADMIN_CLINICA** también sale de \`GET /veterinarios\` (todo el equipo, activos e inactivos) y de la respuesta de \`POST /veterinarios\`.
- \`citaId\` (para la historia clínica): \`GET /citas\` o la respuesta de \`POST /citas\`. La historia clínica no tiene ruta propia: cuelga de la cita (\`/citas/{id}/historia\`).
- \`clinicaId\` (el que debe indicar un CLIENTE al reservar): \`GET /public/clinicas/{slug}\` (p. ej. \`patitas-felices\`) o \`GET /public/clinicas/cercanas?lat=...&lng=...\`. Si eres SUPER_ADMIN, \`GET /clinicas\` las lista todas.
- Los UUID que aparecen en los ejemplos son **ilustrativos**: el seed genera UUID distintos en cada base de datos, así que hay que sustituirlos.

## Formato de las respuestas

- **Éxito:** \`{ "success": true, "data": ..., "message": "...", "meta": ... }\` (\`meta\` solo en algunos listados). Las respuestas **204** no tienen cuerpo.
- **Sin paginación:** los listados (\`/servicios\`, \`/veterinarios\`, \`/mascotas\`, \`/clinicas\`, \`/citas\`...) devuelven todos los resultados. Las excepciones son \`GET /public/clinicas/cercanas\` y \`GET /public/clinicas/buscar\` (como máximo 50 clínicas), \`GET /citas/solicitudes\` (como máximo 200) y \`GET /pacientes\` (como máximo 100).
- **Error:** \`{ "success": false, "message": "...", "error": { "code": "...", "details": ... } }\`. Decide siempre por \`error.code\` (estable); el texto de \`message\` puede cambiar. Cada respuesta de error de esta documentación trae un ejemplo por cada \`code\` posible.

## Criterio de códigos HTTP

| Código | Cuándo |
|---|---|
| **400** | Datos inválidos (\`VALIDATION_ERROR\`, con el detalle por campo) o cuerpo que no es JSON. |
| **401** | No hay sesión válida: token ausente, malformado o expirado, usuario desactivado, o credenciales incorrectas en el login. |
| **403** | Hay sesión pero no permiso: rol no permitido, clínica suspendida, usuario sin clínica, o cita de otro veterinario. |
| **404** | El recurso no existe **o no es visible para ti** (p. ej. un servicio o un veterinario de otra clínica, o la historia clínica que aún no puedes ver): la API no revela que existe. |
| **409** | Choca con el estado actual: nombre duplicado, correo ya registrado, horario ocupado, solicitud duplicada, cambio de estado simultáneo, veterinario con citas pendientes, historia ya registrada. |
| **422** | La petición es válida pero una regla de negocio la rechaza: fecha fuera de rango, servicio inactivo, transición de estado no permitida, solicitud vencida, historia clínica fuera de plazo... |
| **429** | Límite superado: demasiados mensajes al asistente (\`DEMASIADOS_MENSAJES\`) o demasiados **intentos fallidos** en \`/auth/login\`, \`/auth/register\` o \`/auth/password\` (\`DEMASIADOS_INTENTOS\`, con la cabecera \`Retry-After\` en segundos). |
| **413 / 500 / 503** | Cuerpo mayor de 100 kb, error interno y base de datos no disponible. |

## Fechas y horas

ISO 8601. En las **respuestas** siempre van en UTC (sufijo \`Z\`). En las **peticiones** se exige zona horaria (offset o \`Z\`), por ejemplo \`2026-11-24T10:00:00-05:00\`; en los filtros del listado de citas también se admite solo la fecha \`YYYY-MM-DD\` (interpretada en UTC).

## Aislamiento entre clínicas

La clínica del personal sale **siempre del token** (recargada desde la base de datos), nunca del cuerpo ni de la URL: un \`clinicaId\` en el cuerpo de un servicio se rechaza con 400, un ADMIN_CLINICA que reserva en otra clínica recibe 403 (\`TENANT_MISMATCH\`) y los recursos de otra clínica responden 404. Las **mascotas** no pertenecen a una clínica sino a su dueño: el CLIENTE solo accede a las suyas (las de otro dueño responden 404) y el personal solo puede leer una mascota que tenga alguna cita en su clínica.

## Equipo, contraseñas e historia clínica

- **Equipo:** solo el \`ADMIN_CLINICA\` da de alta, edita, activa y desactiva a los veterinarios de **su** clínica (\`/veterinarios\`). El rol es siempre \`VETERINARIO\` y la clínica sale del token. Desactivar es una baja lógica que corta el acceso al instante; se rechaza (409) si el veterinario tiene citas pendientes, confirmadas o en curso.
- **Contraseñas:** el administrador fija la contraseña **inicial** del veterinario y cualquier usuario autenticado puede cambiar la suya con \`PATCH /auth/password\`. Los tokens ya emitidos siguen siendo válidos hasta que expiren.
- **Historia clínica:** cada cita tiene como máximo una (\`/citas/{id}/historia\`) y el historial de una mascota las reúne (\`/mascotas/{id}/historial\`). Solo el **veterinario asignado** la escribe, con la cita \`EN_CURSO\` o \`COMPLETADA\`, y puede editarla durante **${VENTANA_EDICION_HORAS} horas** desde que la registró (\`editableHasta\`). El \`CLIENTE\` solo ve la historia de sus citas \`COMPLETADA\`; el \`SUPER_ADMIN\` nunca las ve (son datos sensibles). Lo que no puedes ver responde 404, no 403.

## Clínicas y rutas públicas

\`/public/clinicas/*\` no requiere token y solo muestra clínicas **activas** (una suspendida o inexistente responde 404). \`cercanas\` y \`buscar\` son *slugs reservados*: \`GET /public/clinicas/cercanas\` es la búsqueda por cercanía y \`GET /public/clinicas/buscar\` la búsqueda por necesidad (texto libre o etiquetas de \`GET /public/etiquetas\`); ninguna se interpreta como el slug de una clínica.

## Chat en tiempo real (Socket.io)

El asistente virtual (preguntas frecuentes sobre citas, servicios, mascotas y cuenta) también funciona en tiempo real con **Socket.io**, que **no aparece en Swagger UI** (OpenAPI no describe WebSockets): se documenta aquí. Es un motor de reglas por palabras clave, sin IA generativa: **no da consejos médicos ni indica medicamentos** (ante una consulta médica responde con un descargo y sugiere reservar una cita) y el servidor **no guarda la conversación** (el historial vive solo en el navegador). Si el socket no está disponible, las dos rutas REST del grupo **Chatbot** hacen lo mismo.

- **URL:** namespace \`/chat\` del mismo servidor, p. ej. \`http://localhost:3000/chat\` (**no** cuelga de \`/api\`; la ruta del *handshake* HTTP es \`/socket.io\`). El proxy debe reenviar la cabecera \`Upgrade\`.
- **Autenticación:** el mismo JWT del login, en \`auth.token\` del *handshake* (\`io(url, { auth: { token, clinicaSlug } })\`); nunca en la query. \`auth.clinicaSlug\` es opcional (lo usan CLIENTE y SUPER_ADMIN; el personal siempre conversa en su clínica; un slug inválido o inexistente da una bienvenida sin clínica y sin error, a diferencia de \`GET /chatbot/bienvenida\`, que responde 404). La sesión se **revalida en cada mensaje**: si el usuario se desactiva o su clínica se suspende, el servidor envía \`chat:error\` y cierra la conexión.
- **Límites:** 500 caracteres por mensaje; **20 mensajes por usuario y minuto**, compartidos con \`POST /chatbot/mensajes\` (\`CHAT_MAX_MENSAJES\`); **5 conexiones simultáneas por usuario** (\`CHAT_MAX_SOCKETS_POR_USUARIO\`); paquetes de hasta 4 KB.

| Evento | Dirección | Payload | Descripción |
|---|---|---|---|
| \`chat:bienvenida\` | servidor → cliente | \`RespuestaChatbot\` (intención \`bienvenida\`) | Se emite una vez al conectar, con las sugerencias iniciales del rol. |
| \`chat:mensaje\` | cliente → servidor | \`{ id, texto, clinicaSlug? }\` **con función de confirmación (ack) obligatoria**; sin ella el mensaje se ignora | \`id\`: identificador de correlación elegido por el cliente (1 a 64 caracteres: letras, números, \`_\` y \`-\`); \`texto\`: 1 a 500 caracteres. La respuesta viaja **solo en el ack**. |
| \`chat:escribiendo\` | servidor → cliente | \`{ activo: boolean }\` | \`true\` mientras el asistente procesa el mensaje y \`false\` al terminar (siempre, también si falla). |
| \`chat:error\` | servidor → cliente | \`{ code, message }\` | La sesión ya no es válida (\`TOKEN_INVALIDO\`, \`USUARIO_INACTIVO\` o \`CLINICA_SUSPENDIDA\`); después el servidor cierra la conexión. |

**Ack de \`chat:mensaje\`:** con el mismo sobre que el REST. Éxito: \`{ "success": true, "message": "Respuesta del asistente", "data": { ...RespuestaChatbot, "enRespuestaA": "<id>" } }\`. Error: \`{ "success": false, "message": "...", "error": { "code": "...", "details": ... } }\` con los códigos \`VALIDATION_ERROR\` (\`details\`: \`[{ campo, mensaje }]\`), \`CLINICA_NO_ENCONTRADA\`, \`DEMASIADOS_MENSAJES\` (\`details\`: \`{ reintentarEnSeg }\`) y \`ERROR_INTERNO\`.

**Errores de conexión (\`connect_error\`):** el código estable está en \`err.data.code\`.

| \`err.data.code\` | Cuándo |
|---|---|
| \`TOKEN_INVALIDO\` | Falta el token o es inválido, está mal firmado o expiró. |
| \`USUARIO_INACTIVO\` | El usuario del token ya no existe o fue desactivado. |
| \`CLINICA_SUSPENDIDA\` | El personal pertenece a una clínica suspendida. |
| \`DEMASIADAS_CONEXIONES\` | El usuario ya tiene el máximo de conexiones abiertas (5 por defecto). |
| \`ERROR_INTERNO\` | Error inesperado del servidor al autenticar. |
`.trim();

const info = {
  title: 'Clinipet API — Plataforma multi-clínica veterinaria',
  version,
  description,
};

const tags = [
  {
    name: 'Sistema',
    description: 'Comprobaciones de estado del servicio.',
  },
  {
    name: 'Autenticación',
    description: 'Registro de clientes, inicio de sesión, perfil del usuario autenticado y cambio de su contraseña.',
  },
  {
    name: 'Clínicas',
    description:
      '**Mi clínica y su marca blanca** (`/clinicas/mia`: la lee el personal y solo el ADMIN_CLINICA edita la marca) y ' +
      '**administración global de clínicas** por el SUPER_ADMIN (listar, dar de alta con su administrador inicial, suspender y reactivar). ' +
      'El ADMIN_CLINICA también sube y quita el **logo** (archivo multipart de hasta 1 MiB) y elige la **plantilla** de su ficha pública.',
  },
  {
    name: 'Veterinarios',
    description:
      'Equipo de **la clínica del usuario**: el ADMIN_CLINICA da de alta, edita, activa y desactiva (baja lógica) a sus veterinarios. ' +
      'Un veterinario de otra clínica responde 404.',
  },
  {
    name: 'Servicios',
    description:
      'Catálogo de servicios de **la clínica del usuario** (administración). El personal ADMIN_CLINICA gestiona el catálogo; ' +
      'el VETERINARIO solo lo consulta.',
  },
  {
    name: 'Catálogo público',
    description:
      'Endpoints sin autenticación para elegir clínica y reservar: servicios de una clínica, clínica por slug, búsqueda ' +
      'por cercanía, búsqueda por necesidad (texto libre o etiquetas), catálogo de etiquetas, veterinarios activos y el ' +
      '**logo** subido de una clínica (imagen binaria). Solo muestran clínicas activas.',
  },
  {
    name: 'Mascotas',
    description:
      'Mascotas del cliente: el CLIENTE las gestiona (solo las suyas). El personal de una clínica puede **leer** una mascota ' +
      'únicamente si tiene alguna cita en su clínica.',
  },
  {
    name: 'Citas',
    description:
      'Solicitud, consulta y ciclo de vida de las citas (incluida la videollamada de las citas virtuales). ' +
      'El cliente **solicita** (cita `PENDIENTE`, que no ocupa horario) y la clínica la acepta o la rechaza con motivo desde su bandeja ' +
      '(`/citas/solicitudes`); el personal también puede programar citas ya confirmadas. ' +
      'Las citas son compartidas por varios roles y cada uno ve solo las suyas.',
  },
  {
    name: 'Pacientes',
    description:
      'Clientes de **la clínica del usuario** para el personal (ADMIN_CLINICA y VETERINARIO): listado de los que ya tienen citas y búsqueda por ' +
      'correo exacto para programarles una cita. Solo nombre, mascotas y correo enmascarado: nunca teléfono ni correo completo.',
  },
  {
    name: 'Productos',
    description:
      'Tienda de **la clínica del usuario**: el ADMIN_CLINICA gestiona su catálogo (alta, edición parcial, baja, imagen de hasta 1 MiB) y ' +
      'el VETERINARIO solo lo consulta. El catálogo que ve el público está en «Catálogo público». Un producto de otra clínica responde 404.',
  },
  {
    name: 'Pedidos',
    description:
      'Pedidos de la tienda **para recoger y pagar en la clínica** (sin pasarela de pago). El CLIENTE pide, ve y cancela los suyos mientras ' +
      'están pendientes; la clínica los confirma (se descuenta el stock revalidándolo bajo candado), rechaza con motivo, deja listos, entrega ' +
      'o cancela. El servidor calcula el total; un pedido tiene productos de una sola clínica. El contacto del cliente solo lo ve el personal de esa clínica.',
  },
  {
    name: 'Adopciones',
    description:
      'Mascotas que **la clínica del usuario** publica en adopción (ADMIN_CLINICA y VETERINARIO): ficha de datos y hasta 4 fotos (de una en una, de hasta 1 MiB; ' +
      'la primera es la portada y se pueden reordenar). Las ADOPTADAS se conservan en el panel y dejan de verse en el catálogo público. Una mascota de otra clínica responde 404.',
  },
  {
    name: 'Solicitudes de adopción',
    description:
      'El CLIENTE solicita adoptar (sin duplicados pendientes) y cancela la suya; el personal de la clínica de la mascota atiende la **bandeja**: marca leída, aprueba ' +
      '(la mascota pasa a ADOPTADA bajo candado: solo una solicitud gana) o rechaza con motivo. Las demás solicitudes de una mascota adoptada quedan «en conflicto» y ' +
      'no se rechazan solas. El contacto del adoptante solo lo ve el personal de esa clínica.',
  },
  {
    name: 'Favoritos',
    description:
      'Clínicas favoritas del CLIENTE (el corazón de las tarjetas y de la ficha): marcar y quitar son idempotentes y solo se pueden marcar clínicas activas. ' +
      'Cada cliente ve únicamente las suyas.',
  },
  {
    name: 'Disponibilidad',
    description:
      'Horario de atención de cada veterinario: semana tipo (hasta 2 bloques por día) más excepciones por fecha (día libre o bloques distintos). ' +
      'El ADMIN_CLINICA gestiona el de cualquier veterinario de su clínica y el VETERINARIO el suyo. El CLIENTE solo puede pedir horas dentro del horario ' +
      '(un veterinario sin horario no tiene restricciones); el personal puede programar fuera de horario. La consulta de disponibilidad por fecha es pública.',
  },
  {
    name: 'Recomendaciones',
    description:
      'Consejos generales de la clínica por especie (limpieza, cuidado, alimentación y comportamiento), escritos por su personal y visibles en la ' +
      'ficha pública si están activos. Todo el personal ve las de su clínica; solo el autor (VETERINARIO) y el ADMIN_CLINICA las modifican o borran. ' +
      'Texto plano, sin autor en la vista pública, y no reemplazan una consulta veterinaria.',
  },
  {
    name: 'Inicio',
    description:
      'Contenido de la portada: banners y clínicas destacadas. Los gestionan el SUPER_ADMIN y el EDITOR_CONTENIDO; el inicio los lee sin token. ' +
      'Si no hay clínicas fijadas a mano, el inicio usa la selección automática.',
  },
  {
    name: 'Reseñas',
    description:
      'Calificaciones (1 a 5, con comentario opcional) que el CLIENTE da a sus citas COMPLETADAS, una por cita. De ellas salen el promedio de cada clínica y el ranking ' +
      'de popularidad, que son públicos; los comentarios se muestran con el autor abreviado.',
  },
  {
    name: 'Plataforma',
    description:
      'Cuentas sin clínica (SUPER_ADMIN y EDITOR_CONTENIDO) que el SUPER_ADMIN crea por invitación: un token de un solo uso (solo se guarda su hash) que vale 7 días ' +
      'y que la persona invitada usa para elegir su contraseña.',
  },
  {
    name: 'Historia clínica',
    description:
      'Diagnóstico, receta y observaciones de cada cita (una historia por cita) y el historial clínico de una mascota. ' +
      `Solo el veterinario asignado la escribe (con la cita EN_CURSO o COMPLETADA) y puede editarla durante ${VENTANA_EDICION_HORAS} horas. ` +
      'El CLIENTE solo ve las de sus citas COMPLETADAS y el SUPER_ADMIN no tiene acceso.',
  },
  {
    name: 'Chatbot',
    description:
      'Asistente virtual de preguntas frecuentes (motor de reglas, sin IA generativa): respuestas adaptadas al rol con datos ' +
      'reales de la cuenta. **No da consejos médicos.** Disponible para todos los roles; el límite de mensajes (20 por minuto) se ' +
      'comparte con el chat en tiempo real por Socket.io, descrito en la sección «Chat en tiempo real (Socket.io)» de la descripción general.',
  },
];

module.exports = { info, tags };
