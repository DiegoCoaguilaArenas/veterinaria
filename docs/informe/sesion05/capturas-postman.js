'use strict';

// Capturas que toma una persona (app de Postman y consola). Cada una se guarda como sesion05/capturas/<id>.png.
module.exports = [
  { id: 'p01', peticion: 'Colección importada', titulo: 'Colección «Clinipet - Sesión 5» importada en Postman, con sus carpetas y peticiones (dos recortes de la barra lateral, uno junto al otro).' },
  { id: 'p02', peticion: '01 Registrar un producto', titulo: 'Registrar: `POST /api/productos` (Body → raw → JSON) responde 201 con el producto guardado.' },
  { id: 'p03', peticion: '02 Listar productos', titulo: 'Listar: `GET /api/productos` responde 200 con los productos de la base de datos.' },
  { id: 'p04', peticion: '03 Consultar un producto', titulo: 'Consultar: `GET /api/productos/:id` responde 200.' },
  { id: 'p05', peticion: '04 Actualizar completamente (PUT)', titulo: 'Actualizar: `PUT /api/productos/:id` responde 200 con los datos nuevos.' },
  { id: 'p06', peticion: '06 Eliminar el producto', titulo: 'Eliminar: `DELETE /api/productos/:id` responde 204.' },
  { id: 'p07', peticion: '09 Consultarlo ANTES de reiniciar', titulo: 'Prueba de persistencia, antes: el producto registrado se consulta antes de detener el servidor.' },
  { id: 'p08', peticion: 'Consola: detener y volver a iniciar', titulo: 'Prueba de persistencia, reinicio: en la consola se detiene el servidor (Ctrl+C) y se vuelve a ejecutar `npm run dev`.' },
  { id: 'p09', peticion: '10 Consultarlo DESPUÉS de reiniciar', titulo: 'Prueba de persistencia, después: el mismo producto sigue registrado tras el reinicio.' },
  { id: 'p10', peticion: '11 Categoría inexistente', titulo: 'Integridad: no se puede registrar un producto con una categoría que no existe (400).' },
  { id: 'p11', peticion: '12 Nombre repetido', titulo: 'Integridad: no se repite el nombre de un producto en la misma clínica (409).' },
  { id: 'p12', peticion: '16 Eliminar un producto con pedidos', titulo: 'Integridad referencial: un producto con pedidos no se puede eliminar (409 `PRODUCTO_CON_PEDIDOS`).' },
  { id: 'p13', peticion: 'Collection Runner (toda la colección)', titulo: 'Collection Runner sobre las 20 peticiones: 39 pruebas aprobadas, 0 fallidas y 0 errores (se muestran las primeras peticiones).' },
];
