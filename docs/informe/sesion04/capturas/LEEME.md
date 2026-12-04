# Capturas de Postman — Sesión 4

> **Estado:** las 15 capturas (`p01.png` a `p15.png`) ya están (2026-12-03). Lo de abajo sirve para repetirlas.

El documento `docs/informe/Sesion04_Diseno_API_REST_Clinipet.docx` tiene un recuadro por cada captura que falta. Guarda cada imagen en **esta carpeta** con el nombre indicado, en formato **PNG**, y regenera el documento: la imagen sustituye al recuadro.

## 1. Preparar

1. Instala Postman desde su web oficial (postman.com/downloads). Si te pide una cuenta, créala tú; el Collection Runner la necesita.
2. Arranca la API con tu base de datos (con el seed cargado). En CMD, desde `backend`:
   - `npm run prisma:seed` (solo si hace falta; es repetible)
   - `npm run dev`
   - Si no tienes la base disponible: usa `npm run postman:fake` y, en el entorno de Postman, cambia `baseUrl` a `http://localhost:3100/api`.
3. En Postman: **Import** y elige los dos archivos de `docs/informe/sesion04/postman/`.
4. Arriba a la derecha, selecciona el entorno **Clinipet - Sesión 4**.

## 2. Ejecutar y capturar

Ejecuta las peticiones **en orden** (la 00 guarda el token y la 02 el identificador del servicio creado). En cada captura deben verse el método, la URL, el cuerpo enviado (si lo hay), el **código de estado** y la respuesta. La pestaña **Tests / Test Results** muestra las comprobaciones aprobadas.

Para capturar: `Windows + Shift + S`, recorta la ventana y guarda como PNG.

| Archivo | Qué capturar |
|---|---|
| `p01.png` | La colección importada, con sus carpetas y peticiones, y el entorno seleccionado |
| `p02.png` | 00 Iniciar sesión (administrador): 200 |
| `p03.png` | 01 Listar servicios: 200 |
| `p04.png` | 02 Registrar un servicio: 201, con **Body → raw → JSON** visible |
| `p05.png` | 03 Consultar el servicio creado: 200 |
| `p06.png` | 04 Actualizar completamente (PUT): 200 |
| `p07.png` | 05 Actualizar parcialmente (PATCH): 200 |
| `p08.png` | 06 Eliminar el servicio: 204 |
| `p09.png` | 08 Consultar un servicio inexistente: 404 |
| `p10.png` | 09 Registrar sin nombre: 400 |
| `p11.png` | 10 Registrar con precio negativo: 400 |
| `p12.png` | 11 Actualizar un servicio inexistente: 404 |
| `p13.png` | 12 Eliminar un servicio inexistente: 404 |
| `p14.png` | 17 (iniciar sesión cliente) y 18 Registrar una mascota: 201 |
| `p15.png` | **Collection Runner** con toda la colección: 23 peticiones y las pruebas aprobadas |

La **token** que muestre la respuesta del inicio de sesión es de una cuenta de demostración local, pero si prefieres, recorta la captura para que no se vea completo.

## 3. Regenerar el documento

En `docs/informe`:

```
npm run sesion04
```

(o pásame las imágenes y lo hago yo). Los recuadros de las capturas que aún falten se mantienen.

## Notas

- Los nombres de servicio llevan `{{$timestamp}}` para que puedas repetir la colección sin choques.
- Las peticiones 13 y 16 esperan 409 y 403: usan el servicio «Consulta general» del seed y la cuenta del veterinario.
- Los códigos y respuestas citados en el documento salen de `evidencias.json`, que se genera con `recoger-evidencias-s4.js`.
