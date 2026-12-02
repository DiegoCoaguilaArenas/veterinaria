'use strict';

// Sección 4 — Arquitectura (existente y propuesta).

const { h1, h2, parrafo, lista, tabla, estado, figura2, refFig, refTabla } = require('../util2');
const { rutaPng } = require('../figuras2');

const PRO = estado('Propuesto');

module.exports = [
  h1('Arquitectura'),

  h2('Capas existentes'),
  parrafo(
    'VetSaaS es una arquitectura **cliente-servidor desacoplada**: una SPA React 18 (Vite, Tailwind), una API REST con Node.js y Express 4, Prisma 6 y PostgreSQL. ' +
      'El backend se organiza en 8 módulos (`auth`, `clinicas`, `veterinarios`, `servicios`, `mascotas`, `citas`, `historias` y `chatbot`) con la misma cadena:',
    { keepNext: true, despues: 60 }
  ),
  ...lista([
    '**routes → controller → service → rules**, más `schema` (Zod `.strict()`): las rutas declaran método y middlewares; el controlador solo traduce HTTP; el servicio concentra reglas y acceso a datos; las reglas son funciones puras.',
    'Rutas y controladores no tocan Prisma; servicios y reglas no usan `req`, `res` ni Express; en el frontend las páginas no llaman a Axios, todo pasa por `src/services/`. Middlewares: `authenticate`, `authorize`, `tenantScope`, `validate` y `errorHandler` (sobre de respuesta único).',
  ]),

  h2('Componentes nuevos propuestos'),
  parrafo(
    `La ${refFig('arquitectura')} muestra en verde lo que se añade sin romper las capas existentes; la ${refTabla('componentes')} describe cada componente.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'componentes',
    titulo: 'Componentes nuevos propuestos.',
    fuente: 8,
    columnas: [
      { t: 'Componente', w: 21 },
      { t: 'Ubicación', w: 25 },
      { t: 'Responsabilidad', w: 43 },
      { t: 'Estado', w: 11, a: 'centro' },
    ],
    negritaPrimera: true,
    filas: [
      ['Módulo `pacientes`', '`backend/src/modules/pacientes/`', 'Listar los pacientes de la clínica (correo enmascarado) y buscar un cliente por correo exacto.', PRO],
      ['`storage`', '`backend/src/storage/`', 'Interfaz `guardar`, `leer`, `eliminar` por clave con drivers `local`, `bd` y `memoria` (`STORAGE_DRIVER`).', PRO],
      ['Middleware `subirArchivo`', '`backend/src/middlewares/`', 'Recibe el archivo con multer en memoria, aplica los límites y traduce sus errores a `AppError` (413 y 415).', PRO],
      ['Etiquetas y búsqueda', '`constants/etiquetas.js`, `clinicas/busqueda.rules.js`', 'Catálogo cerrado de etiquetas con raíces y frases; interpretación de la necesidad como función pura.', PRO],
      ['Reglas de cita', '`citas/cita.rules.js`', '`entraEnBloqueo`, `marcarConflictos`, `estadoInicialPorRol`, `enmascararEmail` y `ESTADOS_VIGENTES`.', PRO],
      ['Sondeo de solicitudes', '`frontend/src/context/SolicitudesProvider.jsx`', 'Consulta `/citas/solicitudes/resumen` cada 60 s, pausa con la pestaña oculta y alimenta la insignia del menú.', PRO],
    ],
  }),

  ...figura2({
    clave: 'arquitectura',
    archivo: rutaPng('arquitectura-propuesta'),
    titulo: 'Arquitectura propuesta: lo existente (borde gris) y los componentes nuevos (verde). Estado: Propuesto.',
    alt: 'Arquitectura con navegador React, API Express con módulos nuevos, almacenamiento con drivers, Prisma, PostgreSQL y disco',
    origen: 'elaboración propia a partir del código actual y de docs/PLAN_MEJORAS.md.',
  }),
  h2('Decisiones arquitectónicas propuestas'),
  ...tabla({
    clave: 'decisiones',
    titulo: 'Decisiones de arquitectura de la propuesta, su motivo y la alternativa descartada.',
    fuente: 8,
    columnas: [
      { t: 'Decisión', w: 24 },
      { t: 'Motivo y alternativa descartada', w: 76 },
    ],
    negritaPrimera: true,
    filas: [
      [
        'Sondeo cada 60 s en lugar de Socket.io',
        'No requiere estado en memoria del servidor (RNF-16) y funciona con varias instancias; el chat ya tiene esa limitación (RNF-13). La consulta de resumen es ligera y se pausa con la pestaña oculta. Coste: hasta 60 s de retraso. Descartado: Socket.io, correo y notificaciones push.',
      ],
      [
        'Búsqueda determinista sin LLM',
        'Un diccionario de sinónimos da el mismo resultado para el mismo texto, se prueba con casos, no envía el texto del usuario a terceros ni tiene costo externo (RNF-17) y reutiliza `tokenizar` y `coincideRaiz` del asistente; la interfaz avisa de que es una sugerencia, no un diagnóstico. Descartado: IA generativa y búsqueda difusa.',
      ],
      [
        'La solicitud PENDIENTE no ocupa horario',
        'Decisión cerrada del equipo: varios clientes pueden pedir el mismo hueco y el veterinario decide; la revalidación con candado al aceptar evita la doble reserva. Descartado: bloquear el hueco desde la solicitud.',
      ],
    ],
  }),

  h2('Multi-tenancy y seguridad'),
  ...lista([
    '**Tenant desde el token y la BD, nunca del cuerpo:** `clinicaId` sale del usuario autenticado y los esquemas `.strict()` rechazan un `clinicaId` en el cuerpo; los endpoints nuevos (`/clinicas/mia/*`, `/citas/solicitudes`, `/pacientes`) usan el tenant del usuario.',
    '**Un recurso de otra clínica o de otro dueño responde 404, no 403**, para no revelar que existe; `GET /pacientes` solo devuelve clientes con citas en la clínica.',
    '**Archivos validados por magic bytes:** PNG (`89504E470D0A1A0A`), JPEG (`FFD8FF`) y WebP (`RIFF....WEBP`); **SVG y GIF se rechazan** (415) y se ignoran el nombre y el MIME declarados. La clave (`logos/<uuid>.<ext>`) la genera el servidor y se valida contra la raíz con `path.resolve`.',
    '**Al servir el logotipo:** `nosniff`, `Content-Security-Policy: default-src \'none\'; sandbox`, `Content-Disposition: inline` y caché larga con URL versionada (`?v=`). **Privacidad:** el listado de pacientes enmascara el correo y la búsqueda exacta no devuelve teléfono.',
  ]),
];
