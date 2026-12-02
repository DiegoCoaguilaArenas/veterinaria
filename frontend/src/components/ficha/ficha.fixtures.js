// Datos de prueba compartidos por los tests de las plantillas de la ficha (no se importan en producción).

export const CLINICA = {
  id: 'clinica-1',
  nombre: 'Patitas Felices',
  slug: 'patitas-felices',
  direccion: 'Av. Primavera 123, Lima',
  telefono: '+51 987 654 321',
  logoUrl: null,
  logoArchivoUrl: null,
  plantilla: 'CLASICA',
  especialidades: ['DERMATOLOGIA', 'CIRUGIA'],
  colorPrimario: '#0F766E',
  colorSecundario: '#F59E0B',
};

export const ETIQUETAS = [
  { clave: 'CONSULTA_GENERAL', nombre: 'Consulta general', icono: 'Stethoscope' },
  { clave: 'DERMATOLOGIA', nombre: 'Dermatología', icono: 'Microscope' },
  { clave: 'CIRUGIA', nombre: 'Cirugía', icono: 'Scissors' },
];

export const SERVICIOS = [
  {
    id: 's1',
    nombre: 'Control anual',
    descripcion: 'Revisión completa de salud',
    nombreIcono: 'Stethoscope',
    etiqueta: 'CONSULTA_GENERAL',
    duracionMin: 30,
    precio: 60,
    activo: true,
  },
  { id: 's2', nombre: 'Teleconsulta', descripcion: null, nombreIcono: 'Video', etiqueta: null, duracionMin: 90, precio: null, activo: true },
  {
    id: 's3',
    nombre: 'Esterilización',
    descripcion: 'Cirugía programada con control posterior',
    nombreIcono: 'Scissors',
    etiqueta: 'CIRUGIA',
    duracionMin: 120,
    precio: 250.5,
    activo: true,
  },
  { id: 's4', nombre: 'Servicio oculto', descripcion: null, nombreIcono: 'Bath', etiqueta: null, duracionMin: 30, precio: 10, activo: false },
];

export const errorApi = (status, code, message) => ({
  response: { status, data: { success: false, message, error: { code } } },
});
