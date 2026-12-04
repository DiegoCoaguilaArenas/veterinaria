# Capturas de Postman — Sesión 5

> **Estado:** las 13 capturas (`p01.png` a `p13.png`) ya están (2026-12-04). Lo de abajo sirve para repetirlas.

El documento `docs/informe/Sesion05_Base_de_Datos_Prisma_Clinipet.docx` tiene un recuadro por cada captura que falta. Se guardan en esta carpeta como `p01.png` … `p13.png` (o se pegan en el chat y las guarda el asistente). Las de Prisma Studio (`studio-*.png`) ya están.

## Preparar

1. En CMD, desde `backend`: `npm run dev`. La base debe tener el seed (`npm run prisma:seed`).
2. En Postman: **Import** y elegir los dos `.json` de `docs/informe/sesion05/postman/`.
3. Arriba a la derecha, elegir el entorno **Clinipet - Sesión 5** (es otro distinto del de la Sesión 4).

Ejecutar las peticiones **en orden**, con **Send** una sola vez cada una. En las que envían datos, abrir la pestaña **Body**.

| Archivo | Qué capturar | Debe responder |
|---|---|---|
| `p01.png` | La colección importada con sus carpetas desplegadas | — |
| `p02.png` | 01 Registrar un producto (**Body**) | 201 |
| `p03.png` | 02 Listar productos | 200 |
| `p04.png` | 03 Consultar un producto | 200 |
| `p05.png` | 04 Actualizar completamente (**Body**) | 200 |
| `p06.png` | 06 Eliminar el producto (ejecutar antes la 05) | 204 |
| `p07.png` | 09 Consultarlo ANTES de reiniciar (ejecutar antes 07 y 08) | 200 |
| `p08.png` | La consola CMD: pulsar `Ctrl+C` en el servidor y volver a escribir `npm run dev` | — |
| `p09.png` | 10 Consultarlo DESPUÉS de reiniciar | 200 |
| `p10.png` | 11 Categoría inexistente (**Body**) | 400 |
| `p11.png` | 12 Nombre repetido (**Body**) | 409 |
| `p12.png` | 16 Eliminar un producto con pedidos (ejecutar antes 13, 14 y 15) | 409 |
| `p13.png` | Ejecutar 17, 18 y 19; luego **Collection Runner** de toda la colección, con el resumen | pruebas aprobadas |

La respuesta del inicio de sesión contiene un token: no hace falta capturarla.

## Notas

- La prueba de integridad (14 a 18) deja en la base un producto **inactivo** con un pedido **cancelado**: un producto con pedidos no se puede borrar, que es justo lo que se demuestra. Cada ejecución del Runner añade otro.
- Para regenerar el documento: en `docs/informe`, `npm run sesion05`.
