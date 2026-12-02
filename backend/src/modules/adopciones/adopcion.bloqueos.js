'use strict';

// Candados de PostgreSQL por transacción (se liberan solos al terminar). `SELECT 1 FROM ...` evita el error de Prisma
// al deserializar el tipo `void` de la función. La clave lleva un prefijo para no compartir candado con otros módulos.
//
//  - por mascota: serializa subir/borrar/reordenar fotos (tope de fotos), crear solicitudes (duplicadas), aprobar una
//    solicitud (solo UNA gana) y borrar la mascota;
//  - por cliente: serializa el conteo de sus solicitudes pendientes y la creación de la nueva.
//
// Si una transacción toma los dos, SIEMPRE en este orden (mascota y luego cliente) para no provocar un bloqueo mutuo.

const bloquearMascota = (tx, mascotaId) =>
  tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`adopcion:${mascotaId}`}, 0))`;

const bloquearClienteAdopciones = (tx, clienteId) =>
  tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`adopcion-cliente:${clienteId}`}, 0))`;

module.exports = { bloquearMascota, bloquearClienteAdopciones };
