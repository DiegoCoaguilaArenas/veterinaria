'use strict';

/**
 * generar-coleccion-s5.js — colección de Postman de la Sesión 5 (CRUD persistente de productos, persistencia tras
 * reiniciar e integridad referencial). Salida en sesion05/postman/. Uso (desde la raíz del proyecto):
 *   node docs/informe/sesion05/generar-coleccion-s5.js
 * Usa las cuentas de demostración del seed. La prueba de integridad deja en la base un producto inactivo con un pedido
 * cancelado (un producto con pedidos no se puede borrar: es justo lo que se demuestra).
 */

const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'postman');

const prueba = (estado, extra = []) => [
  `pm.test('Responde ${estado}', function () { pm.response.to.have.status(${estado}); });`,
  ...(estado === 204 ? [] : ["pm.test('Devuelve JSON', function () { pm.response.to.be.json; });"]),
  ...extra,
];
const guardar = (variable, expresion) => `pm.environment.set('${variable}', ${expresion});`;

function peticion(nombre, metodo, ruta, { token = 'token', cuerpo, estado, extra = [], descripcion } = {}) {
  return {
    name: nombre,
    event: [{ listen: 'test', script: { type: 'text/javascript', exec: prueba(estado, extra) } }],
    request: {
      method: metodo,
      header: cuerpo ? [{ key: 'Content-Type', value: 'application/json' }] : [],
      auth: token ? { type: 'bearer', bearer: [{ key: 'token', value: `{{${token}}}`, type: 'string' }] } : { type: 'noauth' },
      url: `{{baseUrl}}${ruta}`,
      description: descripcion,
      ...(cuerpo ? { body: { mode: 'raw', raw: JSON.stringify(cuerpo, null, 2), options: { raw: { language: 'json' } } } } : {}),
    },
  };
}

const login = (nombre, correo, variable) =>
  peticion(nombre, 'POST', '/auth/login', {
    token: null,
    cuerpo: { email: correo, password: '{{password}}' },
    estado: 200,
    extra: [guardar(variable, 'pm.response.json().data.token')],
  });

const producto = (nombre, over = {}) => ({ nombre, descripcion: 'Collar con banda reflectante.', precio: 25.5, stock: 12, categoria: 'ACCESORIO', activo: true, ...over });

const coleccion = {
  info: {
    name: 'Clinipet - Sesión 5 (persistencia)',
    description: 'Ejecutar en orden con el entorno «Clinipet - Sesión 5». Entre la 09 y la 10 se reinicia el servidor.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  item: [
    { name: '0. Sesión', item: [login('00 Iniciar sesión (administrador)', 'admin.patitas@vetsaas.test', 'token')] },
    {
      name: '1. CRUD persistente de productos',
      item: [
        peticion('01 Registrar un producto', 'POST', '/productos', {
          cuerpo: producto('Collar reflectante {{$timestamp}}'),
          estado: 201,
          extra: [guardar('productoId', 'pm.response.json().data.id')],
        }),
        peticion('02 Listar productos', 'GET', '/productos?q=Collar', { estado: 200 }),
        peticion('03 Consultar un producto', 'GET', '/productos/{{productoId}}', { estado: 200 }),
        peticion('04 Actualizar completamente (PUT)', 'PUT', '/productos/{{productoId}}', {
          cuerpo: producto('Collar reflectante premium {{$timestamp}}', { precio: 32, stock: 20 }),
          estado: 200,
        }),
        peticion('05 Actualizar parcialmente (PATCH)', 'PATCH', '/productos/{{productoId}}', { cuerpo: { stock: 18 }, estado: 200 }),
        peticion('06 Eliminar el producto', 'DELETE', '/productos/{{productoId}}', { estado: 204 }),
        peticion('07 Consultar el producto eliminado', 'GET', '/productos/{{productoId}}', { estado: 404 }),
      ],
    },
    {
      name: '2. Persistencia tras reiniciar',
      item: [
        peticion('08 Registrar el producto que debe persistir', 'POST', '/productos', {
          cuerpo: producto('Producto persistente {{$timestamp}}'),
          estado: 201,
          extra: [guardar('persistenteId', 'pm.response.json().data.id'), guardar('persistenteNombre', 'pm.response.json().data.nombre')],
        }),
        peticion('09 Consultarlo ANTES de reiniciar', 'GET', '/productos/{{persistenteId}}', { estado: 200 }),
        peticion('10 Consultarlo DESPUÉS de reiniciar', 'GET', '/productos/{{persistenteId}}', {
          estado: 200,
          extra: ["pm.test('Es el mismo producto', function () { pm.expect(pm.response.json().data.nombre).to.eql(pm.environment.get('persistenteNombre')); });"],
          descripcion: 'Antes de enviar: detén el servidor (Ctrl+C) y vuelve a ejecutar npm run dev.',
        }),
      ],
    },
    {
      name: '3. Integridad referencial',
      item: [
        peticion('11 Categoría inexistente', 'POST', '/productos', { cuerpo: producto('Producto sin categoría válida', { categoria: 'NO_EXISTE' }), estado: 400 }),
        peticion('12 Nombre repetido', 'POST', '/productos', { cuerpo: producto('{{persistenteNombre}}'), estado: 409 }),
        login('13 Iniciar sesión (cliente)', 'cliente@vetsaas.test', 'tokenCliente'),
        peticion('14 Registrar un producto para pedirlo', 'POST', '/productos', {
          cuerpo: producto('Producto con pedido {{$timestamp}}'),
          estado: 201,
          extra: [guardar('conPedidoId', 'pm.response.json().data.id')],
        }),
        peticion('15 El cliente lo pide', 'POST', '/pedidos', {
          token: 'tokenCliente',
          cuerpo: { items: [{ productoId: '{{conPedidoId}}', cantidad: 1 }] },
          estado: 201,
          extra: [guardar('pedidoId', 'pm.response.json().data.id')],
        }),
        peticion('16 Eliminar un producto con pedidos', 'DELETE', '/productos/{{conPedidoId}}', { estado: 409 }),
        peticion('17 El cliente cancela el pedido', 'PATCH', '/pedidos/{{pedidoId}}/estado', { token: 'tokenCliente', cuerpo: { estado: 'CANCELADO' }, estado: 200 }),
        peticion('18 Desactivar el producto con historial', 'PATCH', '/productos/{{conPedidoId}}', { cuerpo: { activo: false }, estado: 200 }),
        peticion('19 Limpiar: eliminar el producto persistente', 'DELETE', '/productos/{{persistenteId}}', { estado: 204 }),
      ],
    },
  ],
};

const entorno = {
  name: 'Clinipet - Sesión 5',
  values: [
    { key: 'baseUrl', value: 'http://localhost:3000/api', enabled: true },
    { key: 'password', value: 'Demo1234', enabled: true },
    ...['token', 'tokenCliente', 'productoId', 'persistenteId', 'persistenteNombre', 'conPedidoId', 'pedidoId'].map((key) => ({ key, value: '', enabled: true })),
  ],
  _postman_variable_scope: 'environment',
};

fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, 'Clinipet-Sesion5.postman_collection.json'), JSON.stringify(coleccion, null, 2));
fs.writeFileSync(path.join(DIR, 'Clinipet-Sesion5.postman_environment.json'), JSON.stringify(entorno, null, 2));
console.log('peticiones:', coleccion.item.reduce((n, f) => n + f.item.length, 0));
