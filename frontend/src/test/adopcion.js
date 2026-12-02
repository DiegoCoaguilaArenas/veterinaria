/*
 * Datos de ejemplo de la adopción con la forma real del backend (las pruebas de tienda están en `./tienda.js`).
 */

const CLINICA = { id: 'clinica-1', nombre: 'Patitas Felices', slug: 'patitas-felices', direccion: 'Av. Larco 1150, Miraflores' };

export const urlFoto = (mascotaId, fotoId) => `/public/adopciones/${mascotaId}/fotos/${fotoId}?v=abcd1234`;

export const foto = (mascotaId, n) => ({ id: `${mascotaId}-f${n}`, orden: n - 1, url: urlFoto(mascotaId, `${mascotaId}-f${n}`) });

/** TarjetaAdopcion (listado público). */
export const tarjeta = (id, extras = {}) => ({
  id,
  nombre: `Mascota ${id}`,
  especie: 'PERRO',
  especieNombre: 'Perro',
  raza: 'Mestizo',
  sexo: 'MACHO',
  edadMeses: 30,
  tamano: 'MEDIANO',
  vacunado: true,
  esterilizado: false,
  estado: 'DISPONIBLE',
  portadaUrl: urlFoto(id, `${id}-f1`),
  clinica: CLINICA,
  ...extras,
});

/** DetalleAdopcion (público). */
export const detalle = (id, extras = {}) => ({
  ...tarjeta(id),
  descripcion: 'Llegó de la calle y es muy cariñoso con todos.',
  estadoSalud: 'Control veterinario al día',
  caracter: 'Tranquilo, se lleva bien con niños',
  createdAt: '2026-11-20T10:00:00.000Z',
  fotos: [foto(id, 1), foto(id, 2)],
  clinica: { ...CLINICA, telefono: '+51 999 111 222' },
  ...extras,
});

/** MascotaAdopcion (vista del personal). */
export const mascotaPersonal = (id, extras = {}) => ({
  id,
  clinicaId: 'clinica-1',
  nombre: `Mascota ${id}`,
  especie: 'PERRO',
  especieNombre: 'Perro',
  raza: 'Mestizo',
  sexo: 'MACHO',
  edadMeses: 30,
  tamano: 'MEDIANO',
  vacunado: true,
  esterilizado: false,
  estado: 'DISPONIBLE',
  descripcion: 'Llegó de la calle y es muy cariñoso con todos.',
  estadoSalud: null,
  caracter: null,
  adoptadaEn: null,
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  fotos: [foto(id, 1)],
  portadaUrl: urlFoto(id, `${id}-f1`),
  solicitudesPendientes: 0,
  ...extras,
});

/** SolicitudAdopcion como la recibe el CLIENTE; con `personal: true`, como la recibe el personal. */
export function solicitud(id, extras = {}, { personal = false } = {}) {
  return {
    id,
    estado: 'PENDIENTE',
    mensaje: 'Tengo experiencia con perros y un patio grande.',
    telefonoContacto: '999 000 111',
    motivoRechazo: null,
    respondidaEn: null,
    createdAt: '2026-11-21T15:30:00.000Z',
    updatedAt: '2026-11-21T15:30:00.000Z',
    mascota: {
      id: `m-${id}`,
      nombre: `Firulais ${id}`,
      especie: 'PERRO',
      especieNombre: 'Perro',
      estado: 'DISPONIBLE',
      portadaUrl: urlFoto(`m-${id}`, `m-${id}-f1`),
      clinica: { id: 'clinica-1', nombre: 'Patitas Felices', slug: 'patitas-felices' },
    },
    ...(personal
      ? { leida: false, enConflicto: false, cliente: { id: 'u-cli', nombre: 'Rosa Cliente', email: 'rosa@vetsaas.test', telefono: '999 111 222' } }
      : {}),
    ...extras,
  };
}
