'use strict';

/**
 * generar-coleccion-s4.js — colección de Postman de la Sesión 4 (CRUD y errores), corta y numerada para tomar capturas.
 * Salida: sesion04/postman/Clinipet-Sesion4.postman_collection.json y su entorno. Uso (desde docs/informe/):
 *   node sesion04/generar-coleccion-s4.js
 * Usa las cuentas de demostración del seed (desarrollo). El recurso principal es `servicios`; el segundo, `mascotas`.
 */

const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'postman');
const INEXISTENTE = '00000000-0000-4000-8000-000000000000'; // UUID válido que no corresponde a ningún registro

const prueba = (estado, extra = []) => [
  `pm.test('Responde ${estado}', function () { pm.response.to.have.status(${estado}); });`,
  ...(estado === 204 ? [] : ["pm.test('Devuelve JSON', function () { pm.response.to.be.json; });"]),
  ...extra,
];
const guardar = (variable, expresion) => [`pm.environment.set('${variable}', ${expresion});`];

function peticion(nombre, metodo, ruta, { token = 'token', cuerpo, estado, extra = [], descripcion } = {}) {
  const url = `{{baseUrl}}${ruta}`;
  const header = [];
  if (cuerpo) header.push({ key: 'Content-Type', value: 'application/json' });
  return {
    name: nombre,
    event: [{ listen: 'test', script: { type: 'text/javascript', exec: prueba(estado, extra) } }],
    request: {
      method: metodo,
      header,
      auth: token ? { type: 'bearer', bearer: [{ key: 'token', value: `{{${token}}}`, type: 'string' }] } : { type: 'noauth' },
      url,
      description: descripcion,
      ...(cuerpo ? { body: { mode: 'raw', raw: JSON.stringify(cuerpo, null, 2).replace('"__nombre__"', '"Control dental {{$timestamp}}"'), options: { raw: { language: 'json' } } } } : {}),
    },
  };
}

const login = (nombre, correo, variable) =>
  peticion(nombre, 'POST', '/auth/login', {
    token: null,
    cuerpo: { email: correo, password: '{{password}}' },
    estado: 200,
    extra: guardar(variable, 'pm.response.json().data.token'),
    descripcion: `Inicia sesión y guarda el token en la variable ${variable}.`,
  });

const servicio = { nombre: '__nombre__', descripcion: 'Revisión de dientes y encías.', nombreIcono: 'Stethoscope', etiqueta: 'ODONTOLOGIA', duracionMin: 30, precio: 55 };
const servicioNuevo = { nombre: 'Control dental completo {{$timestamp}}', descripcion: 'Revisión y limpieza.', nombreIcono: 'Stethoscope', etiqueta: 'ODONTOLOGIA', duracionMin: 45, precio: 70 };

const coleccion = {
  info: {
    name: 'Clinipet - Sesión 4 (CRUD y errores)',
    description: 'Peticiones numeradas para las evidencias de la Sesión 4. Ejecutar en orden (o con el Collection Runner) con el entorno «Clinipet - Sesión 4».',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  item: [
    {
      name: '0. Sesión',
      item: [login('00 Iniciar sesión (administrador)', 'admin.patitas@vetsaas.test', 'token')],
    },
    {
      name: '1. CRUD de servicios',
      item: [
        peticion('01 Listar servicios', 'GET', '/servicios', { estado: 200 }),
        peticion('02 Registrar un servicio', 'POST', '/servicios', { cuerpo: servicio, estado: 201, extra: guardar('servicioId', 'pm.response.json().data.id') }),
        peticion('03 Consultar el servicio creado', 'GET', '/servicios/{{servicioId}}', { estado: 200 }),
        peticion('04 Actualizar completamente (PUT)', 'PUT', '/servicios/{{servicioId}}', { cuerpo: servicioNuevo, estado: 200 }),
        peticion('05 Actualizar parcialmente (PATCH: estado)', 'PATCH', '/servicios/{{servicioId}}/estado', { cuerpo: { activo: false }, estado: 200 }),
        peticion('06 Eliminar el servicio', 'DELETE', '/servicios/{{servicioId}}', { estado: 204 }),
        peticion('07 Consultar el servicio eliminado', 'GET', '/servicios/{{servicioId}}', { estado: 404 }),
      ],
    },
    {
      name: '2. Errores controlados',
      item: [
        peticion('08 Consultar un servicio inexistente', 'GET', `/servicios/${INEXISTENTE}`, { estado: 404 }),
        peticion('09 Registrar sin nombre', 'POST', '/servicios', { cuerpo: { nombreIcono: 'Syringe', precio: 40 }, estado: 400 }),
        peticion('10 Registrar con precio negativo', 'POST', '/servicios', { cuerpo: { nombre: 'Servicio de prueba', nombreIcono: 'Syringe', precio: -5 }, estado: 400 }),
        peticion('11 Actualizar un servicio inexistente', 'PUT', `/servicios/${INEXISTENTE}`, { cuerpo: servicioNuevo, estado: 404 }),
        peticion('12 Eliminar un servicio inexistente', 'DELETE', `/servicios/${INEXISTENTE}`, { estado: 404 }),
        peticion('13 Registrar un nombre repetido', 'POST', '/servicios', { cuerpo: { nombre: 'Consulta general', nombreIcono: 'Stethoscope' }, estado: 409 }),
        peticion('14 Listar sin iniciar sesión', 'GET', '/servicios', { token: null, estado: 401 }),
        login('15 Iniciar sesión (veterinario)', 'vet1.patitas@vetsaas.test', 'tokenVet'),
        peticion('16 El veterinario no puede registrar', 'POST', '/servicios', { token: 'tokenVet', cuerpo: { nombre: 'No permitido', nombreIcono: 'Syringe' }, estado: 403 }),
      ],
    },
    {
      name: '3. Segundo recurso: mascotas',
      item: [
        login('17 Iniciar sesión (cliente)', 'cliente@vetsaas.test', 'tokenCliente'),
        peticion('18 Registrar una mascota', 'POST', '/mascotas', { token: 'tokenCliente', cuerpo: { nombre: 'Michi', especie: 'Gato', raza: 'Siamés' }, estado: 201, extra: guardar('mascotaId', 'pm.response.json().data.id') }),
        peticion('19 Listar mis mascotas', 'GET', '/mascotas', { token: 'tokenCliente', estado: 200 }),
        peticion('20 Consultar la mascota creada', 'GET', '/mascotas/{{mascotaId}}', { token: 'tokenCliente', estado: 200 }),
        peticion('21 Actualizar la mascota', 'PUT', '/mascotas/{{mascotaId}}', { token: 'tokenCliente', cuerpo: { nombre: 'Michi', especie: 'Gato', raza: 'Persa' }, estado: 200 }),
        peticion('22 Eliminar la mascota', 'DELETE', '/mascotas/{{mascotaId}}', { token: 'tokenCliente', estado: 204 }),
      ],
    },
  ],
};

const entorno = {
  name: 'Clinipet - Sesión 4',
  values: [
    { key: 'baseUrl', value: 'http://localhost:3000/api', enabled: true },
    { key: 'password', value: 'Demo1234', enabled: true },
    ...['token', 'tokenVet', 'tokenCliente', 'servicioId', 'mascotaId'].map((key) => ({ key, value: '', enabled: true })),
  ],
  _postman_variable_scope: 'environment',
};

fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, 'Clinipet-Sesion4.postman_collection.json'), JSON.stringify(coleccion, null, 2));
fs.writeFileSync(path.join(DIR, 'Clinipet-Sesion4.postman_environment.json'), JSON.stringify(entorno, null, 2));
console.log('peticiones:', coleccion.item.reduce((n, f) => n + f.item.length, 0));
