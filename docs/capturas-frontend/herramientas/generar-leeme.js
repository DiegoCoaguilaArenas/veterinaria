'use strict';

/**
 * generar-leeme.js — genera docs/capturas-frontend/LEEME.md a partir de _indice.json (que deja capturar-pantallas.js) y lo borra.
 * Se ejecuta desde la RAÍZ del proyecto, después de capturar-pantallas.js.
 */

// Genera docs/capturas-frontend/LEEME.md a partir de _indice.json.
const fs = require('fs');
const path = require('path');
const dir = path.resolve('docs/capturas-frontend');
const indice = JSON.parse(fs.readFileSync(path.join(dir, '_indice.json'), 'utf8'));

const P = 'frontend/src/pages/';
const F = 'frontend/src/components/ficha/';
const fuente = {
  buscador: [P + 'publico/BuscadorClinicas.jsx', 'Buscador de clínicas (inicio)'],
  'adopcion-catalogo': [P + 'publico/Adopcion.jsx', 'Catálogo público de adopción'],
  'adopcion-detalle': [P + 'publico/DetalleAdopcion.jsx', 'Detalle de una mascota en adopción'],
  login: [P + 'auth/Login.jsx', 'Inicio de sesión'],
  registro: [P + 'auth/Registro.jsx', 'Registro de cliente'],
  'ficha-clasica': [F + 'FichaClasica.jsx', 'Ficha pública, plantilla CLASICA'],
  'ficha-editorial': [F + 'FichaEditorial.jsx', 'Ficha pública, plantilla EDITORIAL'],
  'ficha-mosaico': [F + 'FichaMosaico.jsx', 'Ficha pública, plantilla MOSAICO'],
  'no-encontrado': [P + 'errores/NoEncontrado.jsx', 'Error 404'],
  reservar: [P + 'cliente/ReservaWizard.jsx', 'Asistente de reserva de cita (paso 1 de 6)'],
  'mis-citas': [P + 'cliente/MisCitas.jsx', 'Mis citas'],
  'mis-mascotas': [P + 'cliente/MisMascotas.jsx', 'Mis mascotas'],
  'historial-mascota': [P + 'cliente/HistorialMascota.jsx', 'Historial clínico de una mascota'],
  'mis-pedidos': [P + 'cliente/MisPedidos.jsx', 'Mis pedidos de la tienda'],
  'mis-solicitudes-adopcion': [P + 'cliente/MisSolicitudesAdopcion.jsx', 'Mis solicitudes de adopción'],
  favoritos: [P + 'cliente/MisFavoritos.jsx', 'Clínicas favoritas'],
  'cambiar-password': [P + 'comun/CambiarPassword.jsx', 'Cambiar contraseña'],
  dashboard: [P + 'staff/Dashboard.jsx', 'Inicio del panel'],
  agenda: [P + 'staff/Agenda.jsx', 'Agenda (calendario)'],
  horario: [P + 'staff/Horario.jsx', 'Horario de atención'],
  recomendaciones: [P + 'staff/Recomendaciones.jsx', 'Recomendaciones por especie'],
  'solicitudes-cita': [P + 'staff/Solicitudes.jsx', 'Solicitudes de cita'],
  citas: [P + 'staff/CitasClinica.jsx', 'Citas de la clínica'],
  servicios: [P + 'staff/Servicios.jsx', 'Servicios'],
  productos: [P + 'staff/Productos.jsx', 'Productos de la tienda'],
  pedidos: [P + 'staff/Pedidos.jsx', 'Pedidos de la tienda'],
  adopciones: [P + 'staff/Adopciones.jsx', 'Mascotas en adopción'],
  'solicitudes-adopcion': [P + 'staff/SolicitudesAdopcion.jsx', 'Solicitudes de adopción'],
  equipo: [P + 'staff/Equipo.jsx', 'Equipo de la clínica'],
  marca: [P + 'staff/Marca.jsx', 'Marca de la clínica (logo, colores, plantilla)'],
  clinicas: [P + 'superadmin/Clinicas.jsx', 'Clínicas de la plataforma'],
};

const roles = {
  publico: 'Visitante sin sesión',
  cliente: 'Cliente (dueño de mascota)',
  admin: 'Administrador de clínica',
  veterinario: 'Veterinario',
  superadmin: 'Super administrador',
};

let md = `# Capturas del frontend de Clinipet

Capturas de **todas las pantallas** de la aplicación, para quien vaya a rediseñar el frontend. Cada pantalla está en dos tamaños:

- \`escritorio/\`: 1440 px de ancho.
- \`movil/\`: 390 px de ancho (móvil).

Son imágenes de **página completa** (hasta 6000 px de alto). Las rutas son las del navegador (\`http://localhost:5173\` + ruta).

## Datos de las capturas

Están hechas con la **API simulada** del proyecto (datos de ejemplo en memoria): clínica «Veterinaria Patitas Felices» (plantilla CLASICA) y «Wasi Mascotas» (EDITORIAL). La plantilla MOSAICO se capturó cambiando temporalmente la plantilla de Patitas Felices (la API simulada vive en memoria, no se tocó ninguna base real). Hay citas, solicitudes, recomendaciones y horarios de ejemplo cargados, pero algunas pantallas pueden verse con pocos datos.

## Para trabajar sobre el código

- Código del frontend: \`frontend/src/\` (React 18, Vite, Tailwind 3.4, React Router 6). Las páginas están en \`frontend/src/pages/\`, los componentes en \`frontend/src/components/\` y los layouts en \`frontend/src/layouts/\`.
- Las páginas **no llaman a Axios**: todo pasa por \`frontend/src/services/\`. No cambies esa capa si solo rediseñas.
- Estilos: Tailwind (\`frontend/tailwind.config.js\`) y \`frontend/src/index.css\`.
- Para verlo en local con datos de ejemplo, sin base de datos: en \`backend\` ejecuta \`npm run postman:fake\` y en \`frontend\` \`npm run dev:fake\`. Cuentas de demostración (contraseña \`Demo1234\`): \`cliente@vetsaas.test\`, \`admin.patitas@vetsaas.test\`, \`vet1.patitas@vetsaas.test\`, \`superadmin@vetsaas.test\`.
- Antes de entregar cambios: \`npm run test:run\`, \`npm run lint\` y \`npm run build\` en \`frontend\` (hay 2288 pruebas; algunas dependen de textos y roles accesibles, así que si cambias etiquetas hay que actualizarlas).

`;

md += "## Cómo repetir las capturas\n\nLas herramientas están en `docs/capturas-frontend/herramientas/`. Se ejecutan desde la **raíz** del proyecto y necesitan Chrome en `C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe`.\n\n1. `cd backend && npm run postman:fake` (API simulada, puerto 3100) y, en otra terminal, `cd frontend && npm run dev:fake` (puerto 5173).\n2. `node docs/capturas-frontend/herramientas/sembrar-datos-fake.js` (recomendaciones, horarios y solicitudes) y `node docs/capturas-frontend/herramientas/sembrar-citas-fake.js` (citas; cambia sus fechas por fechas futuras).\n3. `node docs/capturas-frontend/herramientas/capturar-pantallas.js` (borra y recrea las carpetas de capturas).\n4. `node docs/capturas-frontend/herramientas/generar-leeme.js` (regenera este archivo).\n\nLos datos de la API simulada viven en memoria: al reiniciarla hay que volver a cargarlos.\n\n";

function clave(nombreArchivo) {
  const n = nombreArchivo.replace(/^\d+-/, '').replace(/\.png$/, '');
  if (n.startsWith('ficha-')) return n.replace(/-(info|tienda|adopcion|consejos)$/, '');
  return n;
}

for (const rol of Object.keys(roles)) {
  const filas = indice.filter((i) => i.rol === rol && i.vista === 'escritorio');
  if (!filas.length) continue;
  md += `## ${roles[rol]}\n\n| Pantalla | Ruta | Código | Escritorio | Móvil |\n|---|---|---|---|---|\n`;
  for (const f of filas) {
    const nombre = f.archivo.split('/').pop();
    const k = clave(nombre);
    const [src, titulo] = fuente[k] || ['', k];
    const pestana = /^ficha-/.test(k) ? ` (${nombre.replace(/^\d+-ficha-[a-z]+-/, '').replace('.png', '')})` : '';
    const movil = f.archivo.replace('/escritorio/', '/movil/');
    md += `| ${titulo}${pestana} | \`${f.ruta}\` | \`${src}\` | [ver](${f.archivo}) | [ver](${movil}) |\n`;
  }
  md += '\n';
}

fs.writeFileSync(path.join(dir, 'LEEME.md'), md);
fs.unlinkSync(path.join(dir, '_indice.json'));
console.log('ok', md.split('\n').length, 'líneas');
