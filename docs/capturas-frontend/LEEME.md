# Capturas del frontend de Clinipet

Capturas de **todas las pantallas** de la aplicación, para quien vaya a rediseñar el frontend. Cada pantalla está en dos tamaños:

- `escritorio/`: 1440 px de ancho.
- `movil/`: 390 px de ancho (móvil).

Son imágenes de **página completa** (hasta 6000 px de alto). Las rutas son las del navegador (`http://localhost:5173` + ruta).

## Datos de las capturas

Están hechas con la **API simulada** del proyecto (datos de ejemplo en memoria): clínica «Veterinaria Patitas Felices» (plantilla CLASICA) y «Wasi Mascotas» (EDITORIAL). La plantilla MOSAICO se capturó cambiando temporalmente la plantilla de Patitas Felices (la API simulada vive en memoria, no se tocó ninguna base real). Hay citas, solicitudes, recomendaciones y horarios de ejemplo cargados, pero algunas pantallas pueden verse con pocos datos.

## Para trabajar sobre el código

- Código del frontend: `frontend/src/` (React 18, Vite, Tailwind 3.4, React Router 6). Las páginas están en `frontend/src/pages/`, los componentes en `frontend/src/components/` y los layouts en `frontend/src/layouts/`.
- Las páginas **no llaman a Axios**: todo pasa por `frontend/src/services/`. No cambies esa capa si solo rediseñas.
- Estilos: Tailwind (`frontend/tailwind.config.js`) y `frontend/src/index.css`.
- Para verlo en local con datos de ejemplo, sin base de datos: en `backend` ejecuta `npm run postman:fake` y en `frontend` `npm run dev:fake`. Cuentas de demostración (contraseña `Demo1234`): `cliente@vetsaas.test`, `admin.patitas@vetsaas.test`, `vet1.patitas@vetsaas.test`, `superadmin@vetsaas.test`.
- Antes de entregar cambios: `npm run test:run`, `npm run lint` y `npm run build` en `frontend` (hay 2288 pruebas; algunas dependen de textos y roles accesibles, así que si cambias etiquetas hay que actualizarlas).

## Cómo repetir las capturas

Las herramientas están en `docs/capturas-frontend/herramientas/`. Se ejecutan desde la **raíz** del proyecto y necesitan Chrome en `C:\Program Files\Google\Chrome\Application\chrome.exe`.

1. `cd backend && npm run postman:fake` (API simulada, puerto 3100) y, en otra terminal, `cd frontend && npm run dev:fake` (puerto 5173).
2. `node docs/capturas-frontend/herramientas/sembrar-datos-fake.js` (recomendaciones, horarios y solicitudes) y `node docs/capturas-frontend/herramientas/sembrar-citas-fake.js` (citas; cambia sus fechas por fechas futuras).
3. `node docs/capturas-frontend/herramientas/capturar-pantallas.js` (borra y recrea las carpetas de capturas).
4. `node docs/capturas-frontend/herramientas/generar-leeme.js` (regenera este archivo).

Los datos de la API simulada viven en memoria: al reiniciarla hay que volver a cargarlos.

## Visitante sin sesión

| Pantalla | Ruta | Código | Escritorio | Móvil |
|---|---|---|---|---|
| Buscador de clínicas (inicio) | `/` | `frontend/src/pages/publico/BuscadorClinicas.jsx` | [ver](publico/escritorio/01-buscador.png) | [ver](publico/movil/01-buscador.png) |
| Catálogo público de adopción | `/adopcion` | `frontend/src/pages/publico/Adopcion.jsx` | [ver](publico/escritorio/02-adopcion-catalogo.png) | [ver](publico/movil/02-adopcion-catalogo.png) |
| Detalle de una mascota en adopción | `/adopcion/33589acf-ac32-4cb2-9e14-cff0b3c629d9` | `frontend/src/pages/publico/DetalleAdopcion.jsx` | [ver](publico/escritorio/03-adopcion-detalle.png) | [ver](publico/movil/03-adopcion-detalle.png) |
| Inicio de sesión | `/login` | `frontend/src/pages/auth/Login.jsx` | [ver](publico/escritorio/04-login.png) | [ver](publico/movil/04-login.png) |
| Registro de cliente | `/registro` | `frontend/src/pages/auth/Registro.jsx` | [ver](publico/escritorio/05-registro.png) | [ver](publico/movil/05-registro.png) |
| Ficha pública, plantilla CLASICA (info) | `/c/patitas-felices` | `frontend/src/components/ficha/FichaClasica.jsx` | [ver](publico/escritorio/06-ficha-clasica-info.png) | [ver](publico/movil/06-ficha-clasica-info.png) |
| Ficha pública, plantilla CLASICA (tienda) | `/c/patitas-felices/tienda` | `frontend/src/components/ficha/FichaClasica.jsx` | [ver](publico/escritorio/07-ficha-clasica-tienda.png) | [ver](publico/movil/07-ficha-clasica-tienda.png) |
| Ficha pública, plantilla CLASICA (adopcion) | `/c/patitas-felices/adopcion` | `frontend/src/components/ficha/FichaClasica.jsx` | [ver](publico/escritorio/08-ficha-clasica-adopcion.png) | [ver](publico/movil/08-ficha-clasica-adopcion.png) |
| Ficha pública, plantilla CLASICA (consejos) | `/c/patitas-felices/consejos` | `frontend/src/components/ficha/FichaClasica.jsx` | [ver](publico/escritorio/09-ficha-clasica-consejos.png) | [ver](publico/movil/09-ficha-clasica-consejos.png) |
| Ficha pública, plantilla EDITORIAL (info) | `/c/wasi-mascotas` | `frontend/src/components/ficha/FichaEditorial.jsx` | [ver](publico/escritorio/10-ficha-editorial-info.png) | [ver](publico/movil/10-ficha-editorial-info.png) |
| Ficha pública, plantilla EDITORIAL (tienda) | `/c/wasi-mascotas/tienda` | `frontend/src/components/ficha/FichaEditorial.jsx` | [ver](publico/escritorio/11-ficha-editorial-tienda.png) | [ver](publico/movil/11-ficha-editorial-tienda.png) |
| Ficha pública, plantilla EDITORIAL (adopcion) | `/c/wasi-mascotas/adopcion` | `frontend/src/components/ficha/FichaEditorial.jsx` | [ver](publico/escritorio/12-ficha-editorial-adopcion.png) | [ver](publico/movil/12-ficha-editorial-adopcion.png) |
| Ficha pública, plantilla EDITORIAL (consejos) | `/c/wasi-mascotas/consejos` | `frontend/src/components/ficha/FichaEditorial.jsx` | [ver](publico/escritorio/13-ficha-editorial-consejos.png) | [ver](publico/movil/13-ficha-editorial-consejos.png) |
| Error 404 | `/esta-ruta-no-existe` | `frontend/src/pages/errores/NoEncontrado.jsx` | [ver](publico/escritorio/14-no-encontrado.png) | [ver](publico/movil/14-no-encontrado.png) |
| Ficha pública, plantilla MOSAICO (info) | `/c/patitas-felices` | `frontend/src/components/ficha/FichaMosaico.jsx` | [ver](publico/escritorio/21-ficha-mosaico-info.png) | [ver](publico/movil/21-ficha-mosaico-info.png) |
| Ficha pública, plantilla MOSAICO (tienda) | `/c/patitas-felices/tienda` | `frontend/src/components/ficha/FichaMosaico.jsx` | [ver](publico/escritorio/22-ficha-mosaico-tienda.png) | [ver](publico/movil/22-ficha-mosaico-tienda.png) |
| Ficha pública, plantilla MOSAICO (adopcion) | `/c/patitas-felices/adopcion` | `frontend/src/components/ficha/FichaMosaico.jsx` | [ver](publico/escritorio/23-ficha-mosaico-adopcion.png) | [ver](publico/movil/23-ficha-mosaico-adopcion.png) |
| Ficha pública, plantilla MOSAICO (consejos) | `/c/patitas-felices/consejos` | `frontend/src/components/ficha/FichaMosaico.jsx` | [ver](publico/escritorio/24-ficha-mosaico-consejos.png) | [ver](publico/movil/24-ficha-mosaico-consejos.png) |

## Cliente (dueño de mascota)

| Pantalla | Ruta | Código | Escritorio | Móvil |
|---|---|---|---|---|
| Asistente de reserva de cita (paso 1 de 6) | `/c/patitas-felices/reservar` | `frontend/src/pages/cliente/ReservaWizard.jsx` | [ver](cliente/escritorio/01-reservar.png) | [ver](cliente/movil/01-reservar.png) |
| Mis citas | `/cuenta/citas` | `frontend/src/pages/cliente/MisCitas.jsx` | [ver](cliente/escritorio/02-mis-citas.png) | [ver](cliente/movil/02-mis-citas.png) |
| Mis mascotas | `/cuenta/mascotas` | `frontend/src/pages/cliente/MisMascotas.jsx` | [ver](cliente/escritorio/03-mis-mascotas.png) | [ver](cliente/movil/03-mis-mascotas.png) |
| Historial clínico de una mascota | `/cuenta/mascotas/d1ed28b5-65dc-4fe5-9f03-9b87365fa3ae/historial` | `frontend/src/pages/cliente/HistorialMascota.jsx` | [ver](cliente/escritorio/04-historial-mascota.png) | [ver](cliente/movil/04-historial-mascota.png) |
| Mis pedidos de la tienda | `/cuenta/pedidos` | `frontend/src/pages/cliente/MisPedidos.jsx` | [ver](cliente/escritorio/05-mis-pedidos.png) | [ver](cliente/movil/05-mis-pedidos.png) |
| Mis solicitudes de adopción | `/cuenta/adopciones` | `frontend/src/pages/cliente/MisSolicitudesAdopcion.jsx` | [ver](cliente/escritorio/06-mis-solicitudes-adopcion.png) | [ver](cliente/movil/06-mis-solicitudes-adopcion.png) |
| Clínicas favoritas | `/cuenta/favoritos` | `frontend/src/pages/cliente/MisFavoritos.jsx` | [ver](cliente/escritorio/07-favoritos.png) | [ver](cliente/movil/07-favoritos.png) |
| Cambiar contraseña | `/cuenta/password` | `frontend/src/pages/comun/CambiarPassword.jsx` | [ver](cliente/escritorio/08-cambiar-password.png) | [ver](cliente/movil/08-cambiar-password.png) |

## Administrador de clínica

| Pantalla | Ruta | Código | Escritorio | Móvil |
|---|---|---|---|---|
| Inicio del panel | `/panel` | `frontend/src/pages/staff/Dashboard.jsx` | [ver](admin/escritorio/01-dashboard.png) | [ver](admin/movil/01-dashboard.png) |
| Agenda (calendario) | `/panel/agenda` | `frontend/src/pages/staff/Agenda.jsx` | [ver](admin/escritorio/02-agenda.png) | [ver](admin/movil/02-agenda.png) |
| Horario de atención | `/panel/horario` | `frontend/src/pages/staff/Horario.jsx` | [ver](admin/escritorio/03-horario.png) | [ver](admin/movil/03-horario.png) |
| Recomendaciones por especie | `/panel/recomendaciones` | `frontend/src/pages/staff/Recomendaciones.jsx` | [ver](admin/escritorio/04-recomendaciones.png) | [ver](admin/movil/04-recomendaciones.png) |
| Solicitudes de cita | `/panel/solicitudes` | `frontend/src/pages/staff/Solicitudes.jsx` | [ver](admin/escritorio/05-solicitudes-cita.png) | [ver](admin/movil/05-solicitudes-cita.png) |
| Citas de la clínica | `/panel/citas` | `frontend/src/pages/staff/CitasClinica.jsx` | [ver](admin/escritorio/06-citas.png) | [ver](admin/movil/06-citas.png) |
| Servicios | `/panel/servicios` | `frontend/src/pages/staff/Servicios.jsx` | [ver](admin/escritorio/07-servicios.png) | [ver](admin/movil/07-servicios.png) |
| Productos de la tienda | `/panel/productos` | `frontend/src/pages/staff/Productos.jsx` | [ver](admin/escritorio/08-productos.png) | [ver](admin/movil/08-productos.png) |
| Pedidos de la tienda | `/panel/pedidos` | `frontend/src/pages/staff/Pedidos.jsx` | [ver](admin/escritorio/09-pedidos.png) | [ver](admin/movil/09-pedidos.png) |
| Mascotas en adopción | `/panel/adopciones` | `frontend/src/pages/staff/Adopciones.jsx` | [ver](admin/escritorio/10-adopciones.png) | [ver](admin/movil/10-adopciones.png) |
| Solicitudes de adopción | `/panel/solicitudes-adopcion` | `frontend/src/pages/staff/SolicitudesAdopcion.jsx` | [ver](admin/escritorio/11-solicitudes-adopcion.png) | [ver](admin/movil/11-solicitudes-adopcion.png) |
| Equipo de la clínica | `/panel/equipo` | `frontend/src/pages/staff/Equipo.jsx` | [ver](admin/escritorio/12-equipo.png) | [ver](admin/movil/12-equipo.png) |
| Marca de la clínica (logo, colores, plantilla) | `/panel/marca` | `frontend/src/pages/staff/Marca.jsx` | [ver](admin/escritorio/13-marca.png) | [ver](admin/movil/13-marca.png) |
| Cambiar contraseña | `/panel/password` | `frontend/src/pages/comun/CambiarPassword.jsx` | [ver](admin/escritorio/14-cambiar-password.png) | [ver](admin/movil/14-cambiar-password.png) |

## Veterinario

| Pantalla | Ruta | Código | Escritorio | Móvil |
|---|---|---|---|---|
| Inicio del panel | `/panel` | `frontend/src/pages/staff/Dashboard.jsx` | [ver](veterinario/escritorio/01-dashboard.png) | [ver](veterinario/movil/01-dashboard.png) |
| Agenda (calendario) | `/panel/agenda` | `frontend/src/pages/staff/Agenda.jsx` | [ver](veterinario/escritorio/02-agenda.png) | [ver](veterinario/movil/02-agenda.png) |
| Horario de atención | `/panel/horario` | `frontend/src/pages/staff/Horario.jsx` | [ver](veterinario/escritorio/03-horario.png) | [ver](veterinario/movil/03-horario.png) |
| Recomendaciones por especie | `/panel/recomendaciones` | `frontend/src/pages/staff/Recomendaciones.jsx` | [ver](veterinario/escritorio/04-recomendaciones.png) | [ver](veterinario/movil/04-recomendaciones.png) |
| Solicitudes de cita | `/panel/solicitudes` | `frontend/src/pages/staff/Solicitudes.jsx` | [ver](veterinario/escritorio/05-solicitudes-cita.png) | [ver](veterinario/movil/05-solicitudes-cita.png) |

## Super administrador

| Pantalla | Ruta | Código | Escritorio | Móvil |
|---|---|---|---|---|
| Clínicas de la plataforma | `/superadmin/clinicas` | `frontend/src/pages/superadmin/Clinicas.jsx` | [ver](superadmin/escritorio/01-clinicas.png) | [ver](superadmin/movil/01-clinicas.png) |

