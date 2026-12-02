/*
 * Ayudas compartidas por las pruebas de las recomendaciones por especie (datos de ejemplo con la forma real del backend).
 */

/** RecomendacionPublica (ficha pública): sin autor, sin estado y sin clínica. */
export const consejo = (id, extras = {}) => ({
  id,
  especie: 'PERRO',
  especieNombre: 'Perro',
  categoria: 'CUIDADO',
  categoriaNombre: 'Cuidado',
  titulo: `Consejo ${id}`,
  contenido: `Texto del consejo ${id}.`,
  updatedAt: '2026-11-28T10:00:00.000Z',
  ...extras,
});

/** Recomendacion (vista del personal), por defecto escrita por el usuario que consulta. */
export const recomendacion = (id, extras = {}) => ({
  ...consejo(id),
  activa: true,
  autor: { id: 'usuario-veterinario', nombre: 'Dra. Ríos' },
  esMia: true,
  puedeModificar: true,
  createdAt: '2026-11-28T09:00:00.000Z',
  ...extras,
});
