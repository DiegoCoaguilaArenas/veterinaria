'use strict';

// Sección 1 — Presentación, objetivos, API REST, recursos y diseño de endpoints.

const { h1, h2, parrafo, lista, tabla, caja, codigo, nota, refTabla } = require('../../util');
const { ev, d, desde, peticion, recorte, reiniciarFiguras } = require('../datos04');

reiniciarFiguras(); // las secciones se cargan dos veces (ensayo y real)

const fecha = new Date(ev.fecha).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Lima' });

const RECURSOS = [
  ['auth', '`/api/auth`', 'Registro de clientes, inicio de sesión, perfil y cambio de contraseña.'],
  ['clinicas', '`/api/clinicas`', 'Clínicas (inquilinos): marca, logo, especialidades, alta y suspensión.'],
  ['veterinarios', '`/api/veterinarios`', 'Equipo veterinario de la clínica.'],
  ['servicios', '`/api/servicios`', 'Catálogo de servicios de cada clínica. **Recurso principal de este documento.**'],
  ['mascotas', '`/api/mascotas`', 'Mascotas de los clientes. **Segundo recurso con CRUD.**'],
  ['citas', '`/api/citas`', 'Solicitudes de reserva y citas, con sus estados.'],
  ['historia clínica', '`/api/citas/:id/historia`', 'Registro clínico de cada cita e historial de la mascota.'],
  ['pacientes', '`/api/pacientes`', 'Mascotas atendidas por la clínica.'],
  ['productos', '`/api/productos`', 'Productos de la tienda de cada clínica.'],
  ['pedidos', '`/api/pedidos`', 'Pedidos de la tienda (pago y recojo en la clínica).'],
  ['adopciones', '`/api/adopciones` y `/api/solicitudes-adopcion`', 'Mascotas en adopción y solicitudes.'],
  ['favoritos', '`/api/favoritos`', 'Clínicas favoritas del cliente.'],
  ['disponibilidad', '`/api/disponibilidad`', 'Horario de atención de cada veterinario.'],
  ['recomendaciones', '`/api/recomendaciones`', 'Consejos por especie escritos por el personal.'],
  ['chatbot', '`/api/chatbot`', 'Asistente de preguntas frecuentes.'],
];

const crear = peticion('02');

module.exports = [
  h1('Presentación'),
  parrafo(
    'Este documento corresponde a la **Sesión 4: diseño de API REST, recursos, endpoints y operaciones CRUD**, de la asignatura *Plataformas para el Desarrollo de Aplicaciones* (Unidad III, proyecto integrador). ' +
      'La guía usa como ejemplo un sistema de inventario y ventas; aquí se aplica a **Clinipet**, la plataforma SaaS multi-clínica de gestión de citas veterinarias del equipo.'
  ),
  parrafo(
    `La API de Clinipet ya está implementada con Node.js y Express y ofrece ${d.openapi.operaciones} operaciones documentadas en OpenAPI. El documento muestra su diseño (recursos y matriz de endpoints), el CRUD completo de un recurso principal (**servicios**) y de un segundo recurso (**mascotas**), la organización en rutas, controladores y servicios, y las pruebas.`
  ),
  ...caja(
    'Cómo se obtuvo la evidencia',
    [
      `Las respuestas y los códigos que se citan son **resultados reales** de ejecutar la colección de la sesión con Newman (el motor de Postman por consola) el ${fecha}: ${ev.totales.peticiones} peticiones, ${ev.totales.aserciones} comprobaciones, ${ev.totales.fallidas} fallos. Se ejecutó contra la API en su modo de prueba, con **almacenamiento en memoria** y las mismas rutas, controladores y servicios que usa en producción.`,
      'Además, el equipo ejecutó la misma colección en la **aplicación de Postman** contra el backend arrancado con `npm run dev` y su base de datos PostgreSQL local (3 de diciembre de 2026): el Collection Runner informó **44 pruebas aprobadas y 0 fallidas**. De ahí salen las capturas de Postman.',
      'La matriz de endpoints se genera a partir de la especificación OpenAPI que publica la propia API.',
    ],
    'info'
  ),

  h1('Objetivos'),
  parrafo('**Objetivo general.** Diseñar e implementar una API REST con Node.js y Express, definiendo recursos, endpoints y operaciones CRUD, con una estructura modular de rutas, controladores y servicios.', { keepNext: true }),
  ...tabla({
    clave: 'objetivos',
    titulo: 'Objetivos específicos de la sesión y su cumplimiento.',
    fuente: 8.5,
    columnas: [
      { t: 'N.º', w: 5 },
      { t: 'Objetivo específico (guía)', w: 40 },
      { t: 'Cómo se cumple en Clinipet', w: 55 },
    ],
    filas: [
      ['1', 'Comprender los principios de una API REST.', 'Sección «Introducción a las APIs REST».'],
      ['2', 'Identificar los recursos de la aplicación.', 'Sección «Recursos de la API».'],
      ['3', 'Diseñar endpoints con convenciones REST.', 'Matriz completa de endpoints (anexo).'],
      ['4', 'Aplicar GET, POST, PUT, PATCH y DELETE.', 'CRUD de `servicios`, que usa los cinco métodos.'],
      ['5', 'Implementar operaciones CRUD con Express.', 'CRUD de `servicios` y de `mascotas`.'],
      ['6', 'Separar rutas, controladores y servicios.', 'Sección «Arquitectura interna».'],
      ['7', 'Usar parámetros de ruta, de consulta y cuerpos.', 'Sección «Diseño de endpoints y métodos HTTP».'],
      ['8', 'Aplicar códigos de estado y JSON consistentes.', 'Sección «Códigos de estado HTTP».'],
      ['9', 'Probar los endpoints con Postman.', 'Colección de la sesión y sección «Pruebas».'],
    ],
  }),

  h1('Introducción a las APIs REST'),
  parrafo('Una API permite que distintos componentes de software se comuniquen. REST es un estilo de arquitectura que expone **recursos** identificados por URL y los opera mediante HTTP. En Clinipet el cliente es la aplicación React (y Postman durante las pruebas) y el servidor es la API en Express.'),
  ...tabla({
    clave: 'rest',
    titulo: 'Características de REST y cómo las cumple Clinipet.',
    fuente: 8.5,
    columnas: [
      { t: 'Característica', w: 28 },
      { t: 'En Clinipet', w: 72 },
    ],
    negritaPrimera: true,
    filas: [
      ['Cliente-servidor', 'React (puerto 5173) y la API (puerto 3000) son aplicaciones separadas; la web solo consume la API.'],
      ['Comunicación HTTP', 'Todas las operaciones son peticiones HTTP; el chat usa además Socket.io, fuera de la API REST.'],
      ['Recursos identificados por URL', 'Nombres en plural bajo `/api`: `/api/servicios`, `/api/mascotas`, `/api/citas`.'],
      ['Métodos HTTP', 'GET consulta, POST crea, PUT reemplaza, PATCH modifica una parte y DELETE elimina.'],
      ['Representaciones JSON', 'Respuestas con la misma forma: `success`, `data`, `message`; los errores llevan `error.code`.'],
      ['Sin estado (stateless)', 'El servidor no guarda sesión: cada petición protegida envía su token JWT en `Authorization: Bearer`.'],
    ],
  }),
  parrafo('El recorrido de una solicitud es: 1) React envía la petición; 2) Express la recibe y la dirige a su ruta; 3) los middlewares comprueban la sesión, el rol y los datos; 4) el controlador llama al servicio; 5) el servicio consulta o modifica los datos; 6) la API responde en JSON y React muestra el resultado.'),

  h1('Recursos de la API'),
  parrafo(`Los recursos corresponden a las entidades del modelo de datos del proyecto (${d.bd.modelos} entidades). La ${refTabla('recursos')} los resume; cada uno tiene su módulo en \`backend/src/modules/\`.`, { keepNext: true }),
  ...tabla({
    clave: 'recursos',
    titulo: 'Recursos expuestos por la API de Clinipet.',
    fuente: 8.5,
    columnas: [
      { t: 'Recurso', w: 20 },
      { t: 'URL base', w: 30 },
      { t: 'Descripción', w: 50 },
    ],
    negritaPrimera: true,
    filas: RECURSOS,
  }),
  nota('Además existen rutas públicas sin sesión bajo `/api/public/...` (por ejemplo, el catálogo de servicios de una clínica) y `GET /api/health`.'),

  h1('Diseño de endpoints y métodos HTTP'),
  parrafo(`La guía ejemplifica los métodos con \`/api/products\`. La ${refTabla('crud')} muestra su equivalente real en el recurso principal, \`servicios\`.`, { keepNext: true }),
  ...tabla({
    clave: 'crud',
    titulo: 'Endpoints del recurso principal (servicios) frente al ejemplo de la guía.',
    fuente: 8.5,
    columnas: [
      { t: 'Método', w: 10 },
      { t: 'Guía', w: 24 },
      { t: 'Clinipet', w: 30 },
      { t: 'Operación', w: 36 },
    ],
    filas: [
      ['GET', '`/api/products`', '`/api/servicios`', 'Listar los servicios de la clínica del usuario.'],
      ['GET', '`/api/products/:id`', '`/api/servicios/:id`', 'Consultar un servicio.'],
      ['POST', '`/api/products`', '`/api/servicios`', 'Registrar un servicio (solo administrador).'],
      ['PUT', '`/api/products/:id`', '`/api/servicios/:id`', 'Reemplazar un servicio.'],
      ['PATCH', '`/api/products/:id`', '`/api/servicios/:id/estado`', 'Activar o desactivar (modificación parcial).'],
      ['DELETE', '`/api/products/:id`', '`/api/servicios/:id`', 'Eliminar un servicio sin citas asociadas.'],
    ],
  }),

  h2('Parámetros de ruta, de consulta y cuerpo'),
  parrafo('**Parámetro de ruta:** identifica un recurso concreto. En `/api/servicios/:id` el identificador es un UUID. El proyecto lo valida antes de usarlo, y el controlador lo lee ya validado:', { keepNext: true }),
  ...codigo(desde('backend/src/modules/servicios/servicio.controller.js', 'const obtener = asyncHandler', 4)),
  parrafo('**Parámetro de consulta:** filtra el listado. `GET /api/servicios?activo=true` devuelve solo los activos; su validación es:', { keepNext: true }),
  ...codigo(desde('backend/src/modules/servicios/servicio.schema.js', 'const listarServiciosQuerySchema', 6)),
  parrafo('**Cuerpo de la solicitud:** datos para crear o actualizar. Este es el cuerpo real de la petición «02 Registrar un servicio»:', { keepNext: true }),
  ...codigo(recorte(crear.envio, 12)),
  nota('`{{$timestamp}}` es una variable de Postman que evita nombres repetidos al volver a ejecutar la colección.'),
];
