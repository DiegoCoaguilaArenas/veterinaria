'use strict';

// Capturas que toma una persona en la APP de Postman. Cada una se guarda como sesion04/capturas/<id>.png; al regenerar
// el documento, la imagen sustituye al recuadro. Las usan el Word y capturas/LEEME.md.
module.exports = [
  { id: 'p01', peticion: 'Colección importada', titulo: 'Colección «Clinipet - Sesión 4» importada en Postman, con sus 4 carpetas y 23 peticiones (dos recortes de la barra lateral, uno junto al otro).' },
  { id: 'p02', peticion: '00 Iniciar sesión (administrador)', titulo: 'Inicio de sesión del administrador: respuesta 200 con el token (tapado a propósito en la imagen).' },
  { id: 'p03', peticion: '01 Listar servicios', titulo: 'Prueba 1, listar: `GET /api/servicios` responde 200 con el listado.' },
  { id: 'p04', peticion: '02 Registrar un servicio', titulo: 'Prueba 3, registrar: `POST /api/servicios` con Body → raw → JSON responde 201.' },
  { id: 'p05', peticion: '03 Consultar el servicio creado', titulo: 'Prueba 2, consultar: `GET /api/servicios/:id` responde 200 (tomada en una primera ejecución, por eso su identificador difiere del de las demás).' },
  { id: 'p06', peticion: '04 Actualizar completamente (PUT)', titulo: 'Prueba 4, actualizar: `PUT /api/servicios/:id` responde 200 con los datos nuevos.' },
  { id: 'p07', peticion: '05 Actualizar parcialmente (PATCH: estado)', titulo: 'Actualización parcial: `PATCH /api/servicios/:id/estado` responde 200.' },
  { id: 'p08', peticion: '06 Eliminar el servicio', titulo: 'Prueba 5, eliminar: `DELETE /api/servicios/:id` responde 204 sin contenido.' },
  { id: 'p09', peticion: '08 Consultar un servicio inexistente', titulo: 'Prueba 6, error: consultar un servicio inexistente responde 404.' },
  { id: 'p10', peticion: '09 Registrar sin nombre', titulo: 'Prueba 6, error: registrar sin nombre responde 400.' },
  { id: 'p11', peticion: '10 Registrar con precio negativo', titulo: 'Prueba 6, error: registrar con precio negativo responde 400.' },
  { id: 'p12', peticion: '11 Actualizar un servicio inexistente', titulo: 'Prueba 6, error: actualizar un servicio inexistente responde 404.' },
  { id: 'p13', peticion: '12 Eliminar un servicio inexistente', titulo: 'Prueba 6, error: eliminar un servicio inexistente responde 404.' },
  { id: 'p14', peticion: '18 Registrar una mascota', titulo: 'Segundo recurso: `POST /api/mascotas` como cliente responde 201.' },
  { id: 'p15', peticion: 'Collection Runner (toda la colección)', titulo: 'Collection Runner sobre las 23 peticiones: 44 pruebas aprobadas, 0 fallidas y 0 errores (se muestran las últimas peticiones).' },
];
