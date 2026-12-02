'use strict';

/**
 * Ejecuta la colección Postman con Newman contra el servidor de prueba (servidor-prueba.js: la API
 * real sobre un Prisma falso en memoria). No necesita PostgreSQL, .env ni la API en el puerto 3000.
 *
 *   npm run postman:test                      una pasada completa
 *   npm run postman:test -- --repetir=3       repite 3 veces la pasada sobre el MISMO servidor (comprueba que
 *                                             la colección es idempotente: el estado que dejó la pasada
 *                                             anterior —mascotas, clínicas suspendidas, citas— no la rompe)
 *   npm run postman:test -- --pausa=65        espera 65 s entre pasadas (cada minuto la colección usa otro
 *                                             bloque horario para sus citas: así se prueba otro bloque)
 *   npm run postman:test -- --puerto=3200     otro puerto (por defecto 3100)
 *
 * Antes de las pasadas ejecuta la prueba del chat en tiempo real (probar-chat.js, Socket.io) sobre el
 * mismo servidor, con el estado todavía limpio; si el chat falla, el resultado global es "HAY FALLOS".
 * Usa 5 mensajes del cupo del cliente del seed; la carpeta 14 de la colección usa a otro usuario
 * (el cliente que registra la pasada), así que --repetir no agota el cupo de 20 mensajes por minuto.
 *
 * Criterio de aceptación de CADA pasada (código de salida 1 si no se cumple): 0 fallos, requests
 * ejecutados = TOTAL_REQUESTS y ninguno saltado (un salto avisa con "SALTADO ..." en la consola de
 * Newman y significa que a un request le faltaba un dato previo). Ya no hay pasada "sin mascotaId":
 * la colección obtiene la mascota sola (GET /mascotas, carpeta 01).
 */

const fs = require('fs');
const path = require('path');
const newman = require('newman');
const { iniciar, PUERTO_POR_DEFECTO } = require('./servidor-prueba');
const { probarChat } = require('./probar-chat');
const { TOTAL_REQUESTS, ARCHIVO_COLECCION, ARCHIVO_ENTORNO } = require('./generar-coleccion');
const { asegurarFixtures } = require('./lib/fixtures');

// La carpeta 17 sube archivos (multipart): sus rutas son relativas a `backend` (postman/fixtures/...).
const DIRECTORIO_TRABAJO = path.resolve(__dirname, '..');

function leerOpcion(nombre, porDefecto) {
  const arg = process.argv.find((a) => a.startsWith(`--${nombre}=`));
  return arg ? arg.slice(nombre.length + 3) : porDefecto;
}

const cargar = (archivo) => JSON.parse(fs.readFileSync(archivo, 'utf8'));

/** Una pasada de Newman. Devuelve { fallos, ejecutados, saltados }. */
function pasada({ etiqueta, baseUrl }) {
  console.log(`\n=== ${etiqueta} ===`);
  const saltados = [];
  return new Promise((resolve, reject) => {
    newman
      .run({
        collection: cargar(ARCHIVO_COLECCION), // copia nueva en cada pasada (los scripts mutan variables)
        environment: cargar(ARCHIVO_ENTORNO),
        envVar: [{ key: 'baseUrl', value: baseUrl }],
        reporters: ['cli'],
        timeoutRequest: 10000,
        workingDir: DIRECTORIO_TRABAJO, // para resolver los `src` de los formdata de la carpeta 17
        insecureFileRead: true,
      })
      .on('console', (_err, args) => {
        const texto = (args.messages || []).join(' ');
        if (texto.startsWith('SALTADO')) saltados.push(texto);
      })
      .once('done', (err, resumen) => {
        if (err) return reject(err);
        return resolve({
          fallos: resumen.run.failures.length,
          ejecutados: resumen.run.stats.requests.total,
          saltados,
        });
      });
  });
}

function evaluar(etiqueta, resultado) {
  const problemas = [];
  if (resultado.fallos !== 0) problemas.push(`${resultado.fallos} fallo(s) (se esperaban 0)`);
  if (resultado.ejecutados !== TOTAL_REQUESTS) {
    problemas.push(`${resultado.ejecutados} requests ejecutados (se esperaban ${TOTAL_REQUESTS})`);
  }
  if (resultado.saltados.length > 0) problemas.push(`${resultado.saltados.length} request(s) saltado(s)`);
  const estado = problemas.length === 0 ? 'OK' : `FALLA: ${problemas.join('; ')}`;
  console.log(
    `>> ${etiqueta}: ${resultado.ejecutados}/${TOTAL_REQUESTS} requests ejecutados, ${resultado.saltados.length} saltado(s), ${resultado.fallos} fallo(s) -> ${estado}`
  );
  if (resultado.saltados.length > 0) {
    const muestra = resultado.saltados.slice(0, 5).map((t) => `     ${t}`);
    console.log(`   Avisos de requests saltados (primeros ${muestra.length}):\n${muestra.join('\n')}`);
  }
  return problemas.length === 0;
}

async function main() {
  const puerto = Number(leerOpcion('puerto', PUERTO_POR_DEFECTO));
  const repeticiones = Math.max(1, Number(leerOpcion('repetir', 1)) || 1);
  const pausaSeg = Math.max(0, Number(leerOpcion('pausa', 0)) || 0);
  asegurarFixtures(); // archivos de prueba del multipart (logo.png, logo-grande.png...)
  const servidor = await iniciar({ puerto });
  console.log(`Servidor de prueba (Prisma en memoria) en ${servidor.url}`);

  let todoOk = true;
  try {
    // El chat va ANTES de Newman: la colección crea y suspende clínicas, y el fake aún está recién sembrado.
    const chat = await probarChat({ urlBase: servidor.urlBase });
    todoOk = chat.ok && todoOk;

    for (let i = 1; i <= repeticiones; i += 1) {
      if (i > 1 && pausaSeg > 0) {
        console.log(`\nEsperando ${pausaSeg} s antes de la siguiente pasada...`);
        await new Promise((r) => setTimeout(r, pausaSeg * 1000));
      }
      const etiqueta = repeticiones > 1 ? `Pasada ${i}/${repeticiones}` : 'Pasada completa';
      const resultado = await pasada({ etiqueta, baseUrl: servidor.url });
      todoOk = evaluar(etiqueta, resultado) && todoOk;
    }
  } finally {
    await servidor.cerrar();
  }

  console.log(todoOk ? '\nColección Postman y chat: todo en verde.' : '\nColección Postman o chat: HAY FALLOS.');
  process.exitCode = todoOk ? 0 : 1;
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Error ejecutando Newman:', err);
    process.exitCode = 1;
  });
}
