import api, { unwrap, unwrapConMeta } from './api';

/*
 * Pacientes de la clínica (solo ADMIN_CLINICA y VETERINARIO; el resto recibe 403).
 * Contrato: backend/src/docs/openapi/rutas/pacientes.js.
 * Un «paciente» es un CLIENTE con al menos una cita en la clínica. El personal solo ve de él lo
 * necesario para programarle una cita: NUNCA su teléfono ni su correo completo.
 *
 * Formas:
 *   MascotaDePaciente: { id, nombre, especie }        // `id` es el `mascotaId` de POST /citas
 *   Paciente:          { id, nombre, emailEnmascarado, mascotas: MascotaDePaciente[] }   // listarPacientes
 *   PacienteEncontrado:{ id, nombre, mascotas: MascotaDePaciente[] }                     // buscarPacientePorEmail
 */

/**
 * Pacientes de TODA la clínica (no solo del veterinario que consulta), por nombre, máx. 100.
 * @param {{ q?: string }} [filtros]  `q`: texto del nombre (sin distinguir mayúsculas ni tildes), hasta 80 caracteres.
 *   Un `q` vacío o de solo espacios no se envía.
 * @returns {Promise<{ data: object[], meta: { total: number, limite: number } }>} data: Paciente[]
 */
export const listarPacientes = ({ q } = {}, config = {}) => {
  const params = {};
  const texto = typeof q === 'string' ? q.trim() : '';
  if (texto) params.q = texto;
  return api.get('/pacientes', { ...config, params }).then(unwrapConMeta);
};

/**
 * Busca un cliente ACTIVO por su correo EXACTO (se recorta; el servidor lo pasa a minúsculas). Sirve para
 * programar la primera cita a alguien que aún no tiene ninguna en la clínica.
 * Es una acción sobre datos personales: confirma con el usuario antes de llamarla (`useConfirmacion`).
 * Errores: 404 PACIENTE_NO_ENCONTRADO (no hay un cliente activo con ese correo), 400 VALIDATION_ERROR (correo inválido).
 * @returns {Promise<{ id: string, nombre: string, mascotas: object[] }>} PacienteEncontrado
 */
export const buscarPacientePorEmail = (email, config = {}) =>
  api.get('/pacientes/buscar', { ...config, params: { email: String(email ?? '').trim() } }).then(unwrap);
