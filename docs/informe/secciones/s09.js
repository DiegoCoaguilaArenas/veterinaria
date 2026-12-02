'use strict';

// Sección 9 — Seguridad: autenticación, autorización, aislamiento, validación, cabeceras, límites, logs, archivos y lo que NO hay.

const { h1, h2, parrafo, lista, tabla, refTabla } = require('../util');
const d2 = require('../datos2');

const r = d2.reglas;
const SI = 'Sí';
const NO = '—';

module.exports = [
  h1('Seguridad'),

  h2('Autenticación y contraseñas'),
  ...lista([
    `**JWT con HS256 y vigencia de ${r.jwtExpiraPorDefecto}** (\`JWT_EXPIRES_IN\`). El algoritmo se fija al verificar (\`algorithms: ['HS256']\`), así que un token con otro algoritmo se rechaza. No hay refresh token: al expirar hay que iniciar sesión de nuevo.`,
    '**El token solo identifica al usuario** (`sub`). Rol y clínica se recargan de la BD en cada petición y en cada mensaje del chat, de modo que una baja, un cambio de rol o la suspensión de una clínica surten efecto de inmediato.',
    `**Contraseñas con bcryptjs, coste ${r.bcryptCoste}**; nunca se guardan en claro ni se devuelven. El login responde lo mismo exista o no el correo (\`CREDENCIALES_INVALIDAS\`) y compara contra un hash de relleno si el usuario no existe, para igualar los tiempos.`,
  ]),

  h2('Autorización por rol'),
  parrafo(
    `\`authorize(...roles)\` se ejecuta tras \`authenticate\` y responde 403 \`ROL_NO_PERMITIDO\` si el rol no está en la lista. La ${refTabla('matriz-roles')} resume qué puede hacer cada rol; ` +
      'se contrastó con los `authorize(...)` de `backend/src/modules` y con el `x-roles` del spec OpenAPI.',
    { keepNext: true }
  ),
  ...tabla({
    clave: 'matriz-roles',
    titulo: 'Matriz de roles y permisos.',
    fuente: 8,
    columnas: [
      { t: 'Capacidad', w: 37 },
      { t: 'SA', w: 8, a: 'centro' },
      { t: 'AC', w: 10, a: 'centro' },
      { t: 'VET', w: 12, a: 'centro' },
      { t: 'CLI', w: 13, a: 'centro' },
      { t: 'Alcance', w: 20 },
    ],
    filas: [
      ['Catálogo público, registro e inicio de sesión (sin token)', 'Público', 'Público', 'Público', 'Público', '—'],
      ['Perfil propio, cambio de contraseña y asistente virtual', SI, SI, SI, SI, 'El propio usuario'],
      ['Listar, crear y suspender clínicas', SI, NO, NO, NO, 'Global'],
      ['Ver la clínica propia', NO, SI, SI, NO, 'Su clínica'],
      ['Editar marca, plantilla y especialidades; subir o quitar el logo', NO, SI, NO, NO, 'Su clínica'],
      ['Gestionar el equipo de veterinarios', NO, SI, NO, NO, 'Su clínica'],
      ['Consultar servicios (AC y VET) y crear, editar, activar y eliminar (solo AC)', NO, SI, 'Consulta', NO, 'Su clínica'],
      ['Registrar, editar y eliminar mascotas', NO, NO, NO, SI, 'Las propias'],
      ['Consultar una mascota', NO, 'Con citas', 'Con citas', 'Propias', 'Dueño o clínica'],
      ['Solicitar una cita (PENDIENTE) o programarla ya confirmada', NO, 'Programa', 'Programa (la suya)', 'Solicita', 'Clínica o cliente'],
      ['Listar y consultar citas', 'Global', SI, SI, SI, 'Las suyas'],
      ['Ver la bandeja y el resumen de solicitudes', NO, SI, SI, NO, 'Su clínica'],
      ['Marcar una solicitud como leída', NO, NO, 'Asignado', NO, 'Su cita'],
      ['Aceptar o rechazar una solicitud', NO, SI, 'Asignado', NO, 'Su clínica'],
      ['Cancelar una solicitud pendiente', NO, NO, NO, SI, 'Las suyas, antes de la hora'],
      ['Cancelar una cita confirmada (antes de la hora; el cliente también) o marcar inasistencia (desde la hora; no el cliente)', NO, SI, 'Asignado', 'Cancela', 'Mapa de transiciones'],
      ['Iniciar la consulta o la videollamada y completar la cita', NO, NO, 'Asignado', NO, 'Su cita'],
      ['Listar pacientes y buscar un cliente por correo exacto', NO, SI, SI, NO, 'Su clínica'],
      ['Registrar y corregir la historia clínica', NO, NO, 'Asignado', NO, 'Su cita'],
      ['Leer la historia y el historial de una mascota', NO, SI, SI, 'Solo completadas', 'Dueño o clínica'],
    ],
    origen: 'rutas de backend/src/modules (authorize) y x-roles del spec OpenAPI. SA = SUPER_ADMIN, AC = ADMIN_CLINICA, VET = VETERINARIO, CLI = CLIENTE; «Asignado» = el veterinario de la cita.',
  }),

  h2('Aislamiento entre clínicas y privacidad de los pacientes'),
  ...lista([
    '**El tenant sale del usuario autenticado**, recargado de la BD, nunca del cuerpo ni de la URL: `tenantScope` fija `req.tenantId` y los servicios lo reciben como primer parámetro obligatorio, así que todas las consultas filtran por clínica. Lo ajeno responde **404, no 403** (no revela que existe); el 403 se reserva para un rol sin permiso.',
    '**La historia clínica es privada**: el super administrador nunca la lee (403), el cliente solo ve la de las citas completadas y el enlace de la videollamada solo se muestra al cliente con la cita en curso.',
    '**Datos mínimos del paciente para el personal**: el correo del cliente se muestra enmascarado (`a***@correo.com`) y nunca su teléfono; localizarlo exige su correo **exacto** (`GET /pacientes/buscar`), sin búsqueda por fragmentos, y la interfaz pide confirmación.',
  ]),

  h2('Validación de entradas y protección del servidor'),
  ...lista([
    `**Zod en la frontera**: \`validate\` aplica un esquema a cuerpo, parámetros y query; los esquemas usan \`.strict()\` (rechazan campos desconocidos) y los identificadores, fechas, longitudes y rangos tienen límites explícitos. El cuerpo JSON se limita a ${r.jsonLimite} (413 \`PAYLOAD_DEMASIADO_GRANDE\`), \`X-Powered-By\` está desactivada y los errores 500 son genéricos (el detalle técnico solo en desarrollo).`,
    '**CORS configurable**: `CORS_ORIGIN` admite varios orígenes separados por coma (protege también el socket); la API usa `Authorization: Bearer`, no cookies, y expone `Retry-After` y `X-Request-Id`.',
    `**Límites del asistente**: ${r.chatMaxCaracteres} caracteres por mensaje, ${r.chatMaxMensajes} mensajes por usuario y minuto (REST y socket compartidos, 429 \`DEMASIADOS_MENSAJES\`), ${r.chatMaxSockets} conexiones por usuario y paquetes de 4 KB; el texto del bot se muestra siempre como texto plano.`,
  ]),

  h2('Cabeceras de seguridad (helmet)'),
  ...lista([
    '**`helmet` con CSP estricta**: la API solo responde JSON (y el logo), así que la política global es `default-src \'none\'` con `frame-ancestors`, `base-uri` y `form-action` en `\'none\'`, más las cabeceras por defecto de helmet (HSTS, `X-Content-Type-Options`…). Swagger UI recibe una CSP más laxa **solo bajo `/api/docs`**. El logo fija sus propias cabeceras: `default-src \'none\'; sandbox`, `nosniff`, `Content-Disposition: inline` y `Cross-Origin-Resource-Policy: cross-origin`.',
    '**nginx** (Docker) añade `X-Content-Type-Options`, `X-Frame-Options: DENY` y `Referrer-Policy`. **La aplicación web servida por nginx sigue sin CSP**: los colores de marca, el logotipo externo y Jitsi la complican.',
  ]),

  h2('Límite de intentos fallidos'),
  parrafo(
    `El inicio de sesión, el registro y el cambio de contraseña cuentan los intentos **fallidos** en una ventana fija: ${r.loginMaxIntentos} en ${r.loginVentanaMin} minutos por IP y correo en el login, el triple en el registro y ${r.loginMaxIntentos} por IP y usuario en el cambio de contraseña (si no, un token robado permitiría adivinar la actual). ` +
      'Superado el cupo responde 429 `DEMASIADOS_INTENTOS` con `Retry-After`, sin ejecutar el controlador ni revelar si el correo existe. El intento se reserva **antes** de ejecutar (100 peticiones en paralelo no lo esquivan mientras bcrypt tarda) y se devuelve si la respuesta es correcta. ' +
      'La IP sale de `req.ip`, que depende de `TRUST_PROXY` (1 salto detrás de nginx o Render; `false` sin proxy, para que nadie falsee `X-Forwarded-For`).'
  ),

  h2('Registros (logs) sin datos sensibles'),
  parrafo(
    'La API escribe con **pino** un registro JSON por petición (método, ruta sin query, IP, estado, duración y un `X-Request-Id` que también se devuelve). ' +
      'Nunca se escriben cuerpos ni cabeceras, y un censor sustituye por `[REDACTADO]` toda clave sensible (contraseña, token, `Authorization`, cookie, secretos) y los textos con forma de JWT, de `Bearer …` o de credenciales en una URL. ' +
      'Los 5xx se registran como error y los 4xx esperados como aviso; el nivel se fija con `LOG_LEVEL`.'
  ),

  h2('Subida segura de archivos'),
  ...lista([
    `**Un archivo, en memoria y acotado**: \`multer\` admite un solo archivo (campo \`logo\`, \`imagen\` de producto o \`foto\` de adopción) de hasta ${r.logoMaxMiB} MiB, sin otros campos, y solo se procesa **después** de \`authenticate\`, \`authorize\` y \`tenantScope\`.`,
    '**El tipo se decide por el contenido**: los primeros bytes (~magic bytes~) deben ser de un PNG, un JPEG o un WebP; SVG (puede llevar scripts), GIF o texto se rechazan con 415 y se ignoran el nombre y el tipo declarados.',
    '**Nombres y rutas no controlados por el usuario**: la clave se genera en el servidor (`logos/<uuid>.<ext>` y equivalentes para productos y adopción) y se valida con una expresión regular exacta; el driver local comprueba que el archivo quede dentro de su carpeta (anti ~path traversal~).',
  ]),

  h2('Lo que no hay'),
  parrafo(
    'La ' + refTabla('seguridad-limites') + ' enumera lo que **no** está implementado o no se ha podido verificar, para no sobrestimar la seguridad.',
    { keepNext: true }
  ),
  ...tabla({
    clave: 'seguridad-limites',
    titulo: 'Controles de seguridad ausentes o no verificados.',
    fuente: 8,
    columnas: [
      { t: 'Control', w: 26 },
      { t: 'Estado', w: 74 },
    ],
    filas: [
      ['Segundo factor (2FA)', 'No existe: el acceso depende solo de la contraseña, y tampoco hay recuperación de contraseña por correo.'],
      ['Límites en la memoria del proceso', 'El límite de intentos y el del chat viven en la memoria de la API: se reinician con ella y no se comparten entre réplicas. **No hay un límite general de peticiones** en el resto de rutas REST, ni tope de solicitudes de reserva por cliente (riesgo de spam; los pedidos pendientes y las solicitudes de adopción sí tienen tope por cliente, bajo candado). `TRUST_PROXY` no se ha comprobado detrás de Render.'],
      ['Re-codificación de imágenes', 'Ni el logo ni las imágenes de productos y mascotas se re-codifican ni se recortan: se valida por sus primeros bytes y se sirve con CSP `sandbox` y `nosniff`, pero un archivo políglota sigue almacenándose tal cual.'],
      ['CSP de la aplicación web', 'La API tiene CSP; el HTML y el JavaScript que sirve nginx **no**. Con el token en `localStorage`, un XSS permitiría robarlo.'],
      ['Revocación de tokens', 'Sin refresh token ni lista de revocación: tras cambiar la contraseña, los JWT ya emitidos valen hasta que expiran (desactivar al usuario sí corta su acceso al instante).'],
      ['Cifrado en reposo e HTTPS', 'La historia clínica, los logos y las imágenes no van cifrados en la base de datos. TLS lo aporta la plataforma (Render); el `docker-compose.yml` sirve por HTTP.'],
    ],
    origen: 'backend/src/app.js, backend/src/middlewares, frontend/nginx.conf, backend/README.md (Alcance y límites actuales) y docs/DESPLIEGUE.md.',
  }),
];
