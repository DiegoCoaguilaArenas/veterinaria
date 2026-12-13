import api, { unwrap, unwrapConMeta } from './api';

/*
 * Endpoints de Clínica: tenant y marca blanca, buscador público y administración del super admin.
 * Contrato: backend/src/docs/openapi/rutas/{clinicas,publico}.js.
 *
 * Formas
 * ------
 * ClinicaPublica (público, cercanas, búsqueda; sin estado, coordenadas ni fechas salvo `cercanas`):
 *   { id, nombre, slug, direccion, telefono, logoUrl, logoArchivoUrl, plantilla, colorPrimario, colorSecundario }
 *   - `logoUrl`: URL http(s) externa o null. `logoArchivoUrl`: ruta RELATIVA a la API del logo subido
 *     (`/public/clinicas/<id>/logo?v=<8 car.>`) o null. Para pintar el logo usa `logoDeClinica(clinica)` de
 *     `utils/tema.js` (da prioridad al subido y resuelve la URL absoluta).
 *   - `plantilla`: 'CLASICA' | 'EDITORIAL' | 'MOSAICO' (ver `utils/plantillas.js`).
 * ClinicaFicha (`obtenerClinicaPorSlug`): ClinicaPublica + `especialidades: string[]` (claves de etiqueta).
 * ClinicaMia (`obtenerMiClinica`, `actualizarMarca`, `subirLogo`, `eliminarLogo`): clínica completa (estado,
 *   latitud, longitud, createdAt, updatedAt) + `especialidades: string[]`.
 * Etiqueta (`listarEtiquetas`): { clave, nombre, icono } (icono = nombre de lucide-react de la lista blanca).
 * ClinicaBusqueda (`buscarClinicas`): ClinicaPublica + { distanciaKm: number|null, relevancia: number,
 *   coincidencias: [{ tipo: 'ESPECIALIDAD'|'SERVICIO', etiqueta, texto, servicio?: { id, nombre } }] }.
 */

/** Público (sin token): clínica ACTIVA por slug (ClinicaFicha: incluye `especialidades`). Lo usan visitantes y clientes. */
export const obtenerClinicaPorSlug = (slug, config = {}) =>
  api.get(`/public/clinicas/${encodeURIComponent(slug)}`, config).then(unwrap);

/** Staff (ADMIN_CLINICA / VETERINARIO): la clínica del JWT (ClinicaMia), sin enviar ningún id. */
export const obtenerMiClinica = (config = {}) => api.get('/clinicas/mia', config).then(unwrap);

/**
 * ADMIN_CLINICA: PUT PARCIAL (lo omitido no cambia; `null` borra telefono y logoUrl; mínimo un campo).
 * payload: { nombre?, direccion?, telefono?, logoUrl?, colorPrimario?, colorSecundario?, plantilla? }
 *   - colores `#RRGGBB`; `plantilla`: 'CLASICA' | 'EDITORIAL' | 'MOSAICO'.
 *   - Un `logoUrl` no nulo BORRA el logo subido (son excluyentes); `logoUrl: null` solo quita la URL.
 * Devuelve la ClinicaMia actualizada.
 */
export const actualizarMarca = (payload) => api.put('/clinicas/mia/marca', payload).then(unwrap);

/**
 * ADMIN_CLINICA: sube (o reemplaza) el logo como `multipart/form-data` con UN campo `logo`.
 * NO se fija `Content-Type`: el navegador/Axios añaden `multipart/form-data` con su `boundary`.
 * @param {File|Blob} archivo  PNG, JPEG o WebP de hasta 1 MiB (el servidor valida por el contenido, no por la extensión)
 * @param {{ onUploadProgress?: (evento: { loaded: number, total?: number, progress?: number }) => void, signal?: AbortSignal }} [opciones]
 * Errores: 400 ARCHIVO_REQUERIDO, 413 ARCHIVO_DEMASIADO_GRANDE, 415 TIPO_ARCHIVO_NO_PERMITIDO.
 * @returns {Promise<object>} ClinicaMia con `logoArchivoUrl` informado y `logoUrl: null`
 */
export const subirLogo = (archivo, { onUploadProgress, signal } = {}) => {
  const formulario = new FormData();
  formulario.append('logo', archivo);
  return api.post('/clinicas/mia/logo', formulario, { onUploadProgress, signal }).then(unwrap);
};

/**
 * ADMIN_CLINICA: quita el logo SUBIDO (idempotente: 200 aunque no tuviera). No toca `logoUrl`.
 * @returns {Promise<object>} ClinicaMia con `logoArchivoUrl: null`
 */
export const eliminarLogo = () => api.delete('/clinicas/mia/logo').then(unwrap);

/**
 * ADMIN_CLINICA: REEMPLAZA el conjunto completo de especialidades (0 a 5 claves del catálogo, sin repetir;
 * `[]` las quita todas).
 * @param {string[]} etiquetas  claves de `listarEtiquetas()`
 * @returns {Promise<string[]>} las claves resultantes, en el orden del catálogo
 */
export const actualizarEspecialidades = (etiquetas) =>
  api.put('/clinicas/mia/especialidades', { etiquetas }).then(unwrap);

/**
 * Buscador público por cercanía: { lat, lng, radioKm?, icono? } -> { data: clínicas con `distanciaKm`,
 * meta: { total, radioKm, limite } }.
 */
export const buscarClinicasCercanas = (params, config = {}) =>
  api.get('/public/clinicas/cercanas', { ...config, params }).then(unwrapConMeta);

/**
 * Buscador público «por necesidad» (sin token). Hace falta `q` con texto o `etiquetas`; si no, 400.
 * @param {{ q?: string, etiquetas?: string[]|string, lat?: number, lng?: number, radioKm?: number }} [filtros]
 *   - `q`: texto libre («mi perro se rasca mucho»), hasta 200 caracteres; vacío no se envía.
 *   - `etiquetas`: claves de `listarEtiquetas()` (chips), máx. 5 sin repetir; se envían como CSV
 *     (`DERMATOLOGIA,CIRUGIA`). Acepta un arreglo o ya un CSV; vacío no se envía.
 *   - `lat` y `lng` van JUNTOS (opcionales): solo se envían si vienen los dos; `radioKm` (1 a 50) solo con ubicación.
 * @returns {Promise<{ data: object[], meta: { total: number, limite: number,
 *   interpretacion: { clave: string, nombre: string }[], sinInterpretacion: boolean } }>}
 *   `data`: ClinicaBusqueda[] ordenadas por relevancia. Si no se entendió ninguna necesidad NO es un error:
 *   `data: []` y `meta.sinInterpretacion: true`. Es una sugerencia de especialidad, no un diagnóstico.
 */
export const buscarClinicas = ({ q, etiquetas, lat, lng, radioKm } = {}, config = {}) => {
  const params = {};
  const texto = typeof q === 'string' ? q.trim() : '';
  if (texto) params.q = texto;
  const csv = (Array.isArray(etiquetas) ? etiquetas.join(',') : (etiquetas ?? '')).trim();
  if (csv) params.etiquetas = csv;
  if (lat != null && lng != null) {
    params.lat = lat;
    params.lng = lng;
    if (radioKm != null) params.radioKm = radioKm;
  }
  return api.get('/public/clinicas/buscar', { ...config, params }).then(unwrapConMeta);
};

/** Público: catálogo cerrado de etiquetas (chips del buscador, especialidades, etiqueta de servicio) -> [{ clave, nombre, icono }]. */
export const listarEtiquetas = (config = {}) => api.get('/public/etiquetas', config).then(unwrap);

/** Público: clínicas ACTIVAS, por nombre, paginadas (inicio y directorio). params: { pagina, limite } -> { data: ClinicaPublica[], meta }. */
export const listarClinicasPublicas = (params = {}, config = {}) =>
  api.get('/public/clinicas', { ...config, params }).then(unwrapConMeta);

/** Público: veterinarios activos de una clínica activa -> [{ id, nombre }]. */
export const listarVeterinariosPublicos = (clinicaId, config = {}) =>
  api.get(`/public/clinicas/${clinicaId}/veterinarios`, config).then(unwrap);

/**
 * Público: ficha informativa de una clínica ACTIVA -> { descripcion, sitioWeb, facebook, instagram, horarioTexto } (cada uno string | null).
 * El SUPER_ADMIN usa la versión de administración (también clínicas suspendidas) y la guarda con `guardarFichaInformativa`.
 */
export const obtenerFichaInformativa = (clinicaId, config = {}) =>
  api.get(`/public/clinicas/${clinicaId}/ficha-informativa`, config).then(unwrap);
export const obtenerFichaInformativaAdmin = (clinicaId, config = {}) =>
  api.get(`/clinicas/${clinicaId}/ficha-informativa`, config).then(unwrap);

/** SUPER_ADMIN: REEMPLAZA la ficha completa (lo que no se envía queda en null; "" también lo vacía). Textos planos y enlaces http(s). */
export const guardarFichaInformativa = (clinicaId, ficha) =>
  api.put(`/clinicas/${clinicaId}/ficha-informativa`, ficha).then(unwrap);

/** Público: clínicas del inicio — las fijadas a mano que sigan activas (en su orden) o, sin ninguna, las primeras por nombre. params: { limite }. */
export const listarClinicasDestacadas = (params = {}, config = {}) =>
  api.get('/public/clinicas/destacadas', { ...config, params }).then(unwrap);

/** Público: ranking de popularidad -> [{ clinica: ClinicaPublica, promedio, total }] (solo clínicas activas con reseñas). params: { limite }. */
export const listarClinicasPopulares = (params = {}, config = {}) =>
  api.get('/public/clinicas/populares', { ...config, params }).then(unwrap);

/** SUPER_ADMIN: todas las clínicas, `params.estado` = 'ACTIVA' | 'SUSPENDIDA' -> { data, meta: { total } }. */
export const listarClinicas = (params = {}, config = {}) =>
  api.get('/clinicas', { ...config, params }).then(unwrapConMeta);

/**
 * SUPER_ADMIN: crea la clínica y su administrador inicial -> { clinica, admin }.
 * payload: { nombre, slug?, direccion, telefono?, latitud, longitud, logoUrl?, colorPrimario?,
 *            colorSecundario?, adminNombre, adminEmail, adminPassword, adminTelefono? }.
 * Errores: 409 SLUG_DUPLICADO / EMAIL_DUPLICADO, 422 SLUG_RESERVADO.
 */
export const crearClinica = (payload) => api.post('/clinicas', payload).then(unwrap);

/** SUPER_ADMIN: suspende o reactiva. `estado` = 'ACTIVA' | 'SUSPENDIDA'. */
export const cambiarEstadoClinica = (id, estado) => api.patch(`/clinicas/${id}/estado`, { estado }).then(unwrap);
