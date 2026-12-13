'use strict';

const { Router } = require('express');
const authRoutes = require('../modules/auth/auth.routes');
const clinicaRoutes = require('../modules/clinicas/clinica.routes');
const clinicaPublicRoutes = require('../modules/clinicas/clinica.public.routes');
const veterinarioRoutes = require('../modules/veterinarios/veterinario.routes');
const mascotaRoutes = require('../modules/mascotas/mascota.routes');
const servicioRoutes = require('../modules/servicios/servicio.routes');
const citaRoutes = require('../modules/citas/cita.routes');
const historiaRoutes = require('../modules/historias/historia.routes');
const chatbotRoutes = require('../modules/chatbot/chatbot.routes');
const pacienteRoutes = require('../modules/pacientes/paciente.routes');
const productoRoutes = require('../modules/productos/producto.routes');
const pedidoRoutes = require('../modules/pedidos/pedido.routes');
const adopcionRoutes = require('../modules/adopciones/adopcion.routes');
const solicitudAdopcionRoutes = require('../modules/solicitudesAdopcion/solicitudAdopcion.routes');
const favoritoRoutes = require('../modules/favoritos/favorito.routes');
const disponibilidadRoutes = require('../modules/disponibilidad/disponibilidad.routes');
const recomendacionRoutes = require('../modules/recomendaciones/recomendacion.routes');
const fichaRoutes = require('../modules/fichaInformativa/ficha.routes');
const inicioRoutes = require('../modules/inicio/inicio.routes');
const resenaRoutes = require('../modules/resenas/resena.routes');
const plataformaRoutes = require('../modules/plataforma/plataforma.routes');

const router = Router();

// El orden importa: los montajes más específicos (/mascotas/:id/historial, /citas/:id/historia)
// van ANTES de los generales (/mascotas, /citas).
router.use('/auth', authRoutes);
// Más específico antes que el general: /clinicas/:id/ficha-informativa.
router.use('/clinicas/:id/ficha-informativa', fichaRoutes);
router.use('/clinicas', clinicaRoutes);
router.use('/veterinarios', veterinarioRoutes);
router.use('/servicios', servicioRoutes);
router.use('/mascotas/:id/historial', historiaRoutes.mascotaRouter);
router.use('/mascotas', mascotaRoutes);
router.use('/citas/:id/historia', historiaRoutes);
router.use('/citas', citaRoutes);
router.use('/pacientes', pacienteRoutes);
router.use('/productos', productoRoutes);
router.use('/pedidos', pedidoRoutes);
// El montaje más específico (/adopciones/:id/solicitudes) va ANTES que el general (/adopciones).
router.use('/adopciones/:id/solicitudes', solicitudAdopcionRoutes.porMascotaRouter);
router.use('/adopciones', adopcionRoutes);
router.use('/solicitudes-adopcion', solicitudAdopcionRoutes);
router.use('/favoritos', favoritoRoutes);
router.use('/disponibilidad', disponibilidadRoutes);
router.use('/recomendaciones', recomendacionRoutes);
router.use('/resenas', resenaRoutes);
router.use('/plataforma', plataformaRoutes);
router.use('/banners', inicioRoutes.bannersRouter);
router.use('/destacados/clinicas', inicioRoutes.destacadosRouter);

// Público (sin autenticación): catálogo de servicios activos de una clínica, búsqueda de clínicas y etiquetas.
// El orden importa: los montajes más específicos (/:clinicaId/servicios y /:clinicaId/productos) van antes que /public/clinicas.
// Listados generales de toda la plataforma (consejos y tienda): rutas sin clínica.
router.use('/public/recomendaciones', recomendacionRoutes.generalRouter);
router.use('/public/productos', productoRoutes.generalRouter);
router.use('/public/clinicas/:clinicaId/servicios', servicioRoutes.publicRouter);
router.use('/public/clinicas/:clinicaId/productos', productoRoutes.publicRouter);
router.use('/public/clinicas/:clinicaId/recomendaciones', recomendacionRoutes.publicRouter);
router.use('/public/clinicas/:clinicaId/ficha-informativa', fichaRoutes.publicRouter);
router.use('/public/clinicas/:clinicaId/resenas', resenaRoutes.publicRouter);
// Solo atiende '/:id/disponibilidad'; '/:clinicaId/veterinarios' (la lista) sigue en clinicaPublicRoutes.
router.use('/public/clinicas/:clinicaId/veterinarios', disponibilidadRoutes.publicRouter);
// «destacadas» es una ruta fija: va ANTES que /public/clinicas/:slug.
router.use('/public/clinicas/destacadas', inicioRoutes.publicDestacadasRouter);
router.use('/public/clinicas/populares', resenaRoutes.popularesRouter);
router.use('/public/banners', inicioRoutes.publicBannersRouter);
router.use('/public/invitaciones', plataformaRoutes.publicRouter);
router.use('/public/clinicas', clinicaPublicRoutes);
router.use('/public/etiquetas', clinicaPublicRoutes.etiquetasRouter);
router.use('/public/adopciones', adopcionRoutes.publicRouter);

// Asistente (chatbot): protegido, para todos los roles. El chat en tiempo real (Socket.io, namespace /chat)
// cuelga del servidor HTTP (server.js), no de este router.
router.use('/chatbot', chatbotRoutes);

module.exports = router;
