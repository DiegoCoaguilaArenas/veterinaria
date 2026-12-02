# PLAN_TIENDA_ADOPCION — Tienda por clínica y Adopción de mascotas (diseño de Opus, 2026-11-24)

Estado: **PLAN APROBADO por el usuario el 2026-11-24 (decisiones D1–D10 cerradas). Fase 0 terminada; todavía no se ha escrito código de la aplicación. Siguiente: Fase 1.**
Alcance: (A) tienda por clínica, (B) adopción con fotos, (C) mejoras pequeñas opcionales. Entorno LOCAL; sin despliegue ni `git push`.

## 0. Decisiones (valor por defecto propuesto; las marcadas «?» se confirman con el usuario)

| # | Decisión | Valor por defecto | Estado |
|---|---|---|---|
| D1 | Tienda sin pasarela: pedido para **recoger y pagar en la clínica**, con campo informativo «método de pago preferido» (EFECTIVO, YAPE_PLIN, TARJETA_EN_TIENDA; opcional; no procesa pagos) | **Confirmada** | ✅ |
| D2 | Fotos por producto / por mascota en adopción | 1 / 4 | ✅ Confirmada |
| D3 | Tamaño máximo por imagen | 1 MiB (igual que el logo); PNG, JPG, WebP; SVG y GIF rechazados | ✅ Confirmada |
| D4 | Quién publica adopciones | `ADMIN_CLINICA` **y** `VETERINARIO` (el veterinario conoce la salud del animal) | ✅ Confirmada |
| D5 | Sesión para pedir / solicitar adopción | Sí (ver catálogo, animales y detalle es público) | ✅ Confirmada |
| D6 | Tienda: rol `VETERINARIO` | Solo lectura (GET de productos y pedidos); no gestiona | ✅ Confirmada |
| D7 | Mejoras de la sección C | **C2, C3 y C4 aprobadas**; C1 (paginar listados antiguos) y C6 no se implementan; C5 (vacunación) queda para un plan aparte | ✅ Confirmada |
| D8 | Ruta pública de productos | `/public/clinicas/:clinicaId/productos` (no `:slug`): igual que `servicios`, `veterinarios` y `logo`; el frontend ya tiene `clinica.id` | ✅ aprobada con el plan |
| D9 | Edición de producto | `PATCH` parcial (no `PUT` que reemplaza, que ya causó la trampa de `etiqueta` en servicios) | ✅ aprobada con el plan |
| D10 | Carrito | Estado en React (contexto por clínica) + `sessionStorage` por clínica; **nada** en el servidor | ✅ aprobada con el plan |

Datos que se **conservan como en las solicitudes de reserva**: lo PENDIENTE no reserva nada; la decisión del personal es manual; «En conflicto» se calcula y no rechaza solo; contador por sondeo cada 60 s; `leidoEn` para la marca «Nuevo»; `useConfirmacion` en acciones con efecto.

## 1. Hallazgos del código que condicionan el diseño

- `fakePrisma` **no soporta**: `skip`/`take`, `contains`, `increment`/`decrement`, `createMany`, `upsert`, `update`, relaciones **a-muchos** (ni `include` ni `_count`), ni `delete` salvo `clinicaEspecialidad` y `archivo`. Consecuencias: (a) los ítems del pedido y las fotos se consultan en **su propia tabla** y se componen en el servicio (como `historias`); (b) se usa `deleteMany`/`updateMany`; (c) la Fase 1 extiende el fake con `skip`, `take`, `contains` (con `mode:'insensitive'`) y `increment`/`decrement`, más los 6 modelos nuevos con unicidad, FK Restrict y enums. Una vez ampliado, `tests/unit/fakePrisma.test.js` lo cubre.
- `src/storage/claves.js` solo admite la carpeta `logos` (`CARPETAS`, `CLAVE_RE`). Hay que añadir `productos` y `adopciones` (`^(logos|productos|adopciones)/<uuid>.(png|jpg|webp)$`); sigue sin poder escaparse de la carpeta raíz.
- `middlewares/subirArchivo.js` solo tiene `subirLogo()` (campo `logo`, mensaje «1 MB» fijo). Se generaliza a `subirImagen(campo)` y `subirLogo = () => subirImagen('logo')` para no romper sus tests.
- `detectarTipoImagen` vive en `clinicas/clinica.rules.js` y las cabeceras defensivas en `clinica.controller.obtenerLogo`. Se extraen a `src/storage/imagen.js` y `src/utils/enviarImagen.js` (el módulo de clínicas los reexporta/usa; sus pruebas siguen pasando).
- `STORAGE_DRIVER=bd` en Docker: cada foto es una fila `BYTEA` ≤ 1 MiB. Con 4 fotos por mascota y 1 por producto el volumen es asumible para el alcance del proyecto; se sirven con `Cache-Control: immutable` y `?v=`. Al borrar producto, foto o mascota se borra el archivo (sin bloquear si falla).
- El `seed` de Docker usa `STORAGE_DRIVER=bd` (variable común `x-api-env`), así que el seed puede guardar imágenes con `obtenerAlmacen()`.
- No hay paginación en ningún listado. Las listas nuevas (productos, pedidos, adopciones, solicitudes) nacen **paginadas** (`pagina`, `limite`; respuesta `meta:{total,pagina,limite,paginas}`), lo que obliga a extender el fake (arriba).
- `nginx` ya admite 2 MB en `/api/`: una foto de 1 MiB cabe. Las fotos se suben **de una en una** (un archivo por petición), igual que el logo.
- Conteos actuales: 53 operaciones, 10 públicas, 8 entidades, 6 enumeraciones, 2 migraciones, Postman 387 requests / 19 carpetas.

## 2. Modelo de datos (una sola migración `tienda_adopcion`)

```prisma
enum CategoriaProducto { ALIMENTO ACCESORIO HIGIENE MEDICAMENTO_VENTA_LIBRE OTRO }   // @@map("categoria_producto")
enum EstadoPedido { PENDIENTE CONFIRMADO LISTO ENTREGADO CANCELADO RECHAZADO }        // @@map("estado_pedido")
enum EstadoAdopcion { DISPONIBLE EN_PROCESO ADOPTADA }                                // @@map("estado_adopcion")
enum MetodoPagoPedido { EFECTIVO YAPE_PLIN TARJETA_EN_TIENDA }                       // @@map("metodo_pago_pedido")
enum SexoAdopcion { MACHO HEMBRA }                                                    // @@map("sexo_adopcion")
enum TamanoAdopcion { PEQUENO MEDIANO GRANDE }                                        // @@map("tamano_adopcion")
enum EstadoSolicitudAdopcion { PENDIENTE APROBADA RECHAZADA CANCELADA }               // @@map("estado_solicitud_adopcion")
```

### Tienda
```prisma
model Producto {
  id, clinicaId (FK Restrict), nombre VarChar(100), descripcion VarChar(1000)?,
  precio Decimal(10,2), stock Int @default(0), categoria CategoriaProducto @default(OTRO),
  imagenClave VarChar(120)? @map("imagen_clave"), activo Boolean @default(true), createdAt, updatedAt
  @@unique([clinicaId, nombre]) @@index([clinicaId, activo, categoria]) @@map("productos")
}
model Pedido {
  id, clinicaId (FK), clienteId (FK Usuario), estado EstadoPedido @default(PENDIENTE),
  total Decimal(10,2), metodoPago MetodoPagoPedido? (informativo), notaCliente VarChar(500)?, motivoRechazo VarChar(500)?, motivoCancelacion VarChar(500)?,
  leidoEn Timestamptz?, respondidoEn Timestamptz?, createdAt, updatedAt
  @@index([clinicaId, estado, createdAt]) @@index([clienteId, createdAt]) @@map("pedidos")
}
model PedidoItem {
  id, pedidoId (FK), productoId (FK Restrict), cantidad Int,
  precioUnitario Decimal(10,2),            // copiado al crear: conserva el historial aunque cambie el precio
  nombreProducto VarChar(100)              // instantánea del nombre (el producto puede renombrarse)
  @@index([pedidoId]) @@index([productoId]) @@map("pedido_items")
}
```
SQL manual en la migración (comentado como en el esquema actual): `CHECK (stock >= 0)`, `CHECK (precio >= 0)`, `CHECK (cantidad > 0)`. El `CHECK (stock >= 0)` es la última barrera contra vender de más. `tests/db` crea el esquema con `db push` (no ejecuta ese SQL): se verifica aparte con `migrate deploy`, como la migración anterior.

### Adopción
```prisma
model MascotaAdopcion {
  id, clinicaId (FK), nombre VarChar(80), especie VarChar(20),     // PERRO|GATO|CONEJO|AVE|OTRO (lista blanca en constants/especies.js)
  raza VarChar(80)?, sexo SexoAdopcion, edadMeses Int (0–360), tamano TamanoAdopcion,
  descripcion VarChar(2000), estadoSalud VarChar(500)?, vacunado Boolean, esterilizado Boolean, caracter VarChar(500)?,
  estado EstadoAdopcion @default(DISPONIBLE), adoptadaEn Timestamptz?, createdAt, updatedAt
  @@index([clinicaId, estado]) @@index([estado, especie]) @@map("mascotas_adopcion")
}
model FotoAdopcion {
  id, mascotaAdopcionId (FK), clave VarChar(120), orden Int, createdAt     // orden 0 = portada
  @@index([mascotaAdopcionId, orden]) @@map("fotos_adopcion")
}
model SolicitudAdopcion {
  id, mascotaAdopcionId (FK), clienteId (FK Usuario), mensaje VarChar(1000), telefonoContacto VarChar(30)?,
  estado EstadoSolicitudAdopcion @default(PENDIENTE), motivoRechazo VarChar(500)?,
  leidaEn Timestamptz?, respondidaEn Timestamptz?, createdAt, updatedAt
  @@index([mascotaAdopcionId, estado]) @@index([clienteId, createdAt]) @@map("solicitudes_adopcion")
}
```
- **Se añade `CANCELADA`** a las solicitudes (el cliente «cancela una PENDIENTE»: sin ese estado no hay dónde dejarlo).
- «**En conflicto**» no es columna: se calcula (solicitud `PENDIENTE` cuya mascota ya está `ADOPTADA`), como `marcarConflictos` en las reservas.
- La clínica de una solicitud sale de `mascotaAdopcion.clinicaId` (filtro por relación a-uno, soportado por el fake). Sin denormalizar.
- Con la mejora C4 (aprobada) se añade `FavoritoClinica { id, clienteId, clinicaId, createdAt; @@unique([clienteId, clinicaId]) }` (nace en la misma migración).
- Totales tras la migración: **14 entidades** (+6; **15 con favoritos, que sí entran**), **13 enumeraciones** (+7), 3 migraciones.

## 3. Roles y permisos

| Recurso | Público | CLIENTE | VETERINARIO | ADMIN_CLINICA |
|---|---|---|---|---|
| Catálogo de productos (activos, clínica ACTIVA) | ver | ver | ver (panel, solo lectura) | CRUD + imagen |
| Pedidos | — | crear, ver y cancelar **los suyos** (PENDIENTE) | solo lectura, de su clínica (D6) | ver, marcar leído, confirmar, rechazar, listo, entregar, cancelar |
| Mascotas en adopción (DISPONIBLE y EN_PROCESO) | ver lista y detalle | ver | CRUD + fotos (D4) | CRUD + fotos |
| Solicitudes de adopción | — | crear, ver y cancelar **las suyas** | bandeja, marcar leída, aprobar, rechazar (D4) | ídem |

`ADOPTADA` desaparece del público y se conserva en el panel. Todo recurso de otra clínica o de otro cliente responde **404**. `clinicaId` sale del token (personal) o de la fila del producto/mascota (cliente); **nunca del body**.

**Privacidad:** el público ve la mascota y la clínica. El nombre, el correo y el teléfono de contacto del cliente solo los ve el personal **de esa clínica** (en pedidos y solicitudes); nunca salen de un endpoint público. En el listado de pedidos del cliente solo ve lo suyo.

## 4. Reglas de negocio

### Tienda
1. Crear pedido (`POST /pedidos`, CLIENTE): 1–20 ítems distintos `{productoId, cantidad 1–20}`, `notaCliente` ≤ 500. Cada producto debe estar **activo** y su clínica **ACTIVA**; todos de **una sola clínica** (la clínica se deduce de los productos): otro caso → 422 `PEDIDO_MULTICLINICA` / 422 `PRODUCTO_NO_DISPONIBLE`. Se comprueba `cantidad ≤ stock` (409 `STOCK_INSUFICIENTE`, informativo: **no** se descuenta). Límite anti-spam: máx. **5 pedidos PENDIENTE** por cliente (409 `LIMITE_PEDIDOS_PENDIENTES`).
2. **El total lo calcula el servidor** en céntimos enteros (`pedido.rules.calcularTotal`); `precioUnitario` y `nombreProducto` se copian del producto al crear. El cliente no envía precios ni totales (`.strict()`).
3. Máquina de estados de pedidos:

| Transición | Quién | Condición / efecto |
|---|---|---|
| PENDIENTE → CONFIRMADO | ADMIN | **revalida el stock en transacción** y lo descuenta; si no alcanza, 409 `STOCK_INSUFICIENTE` (el pedido sigue PENDIENTE) |
| PENDIENTE → RECHAZADO | ADMIN | `motivoRechazo` obligatorio (5–500) |
| PENDIENTE → CANCELADO | CLIENTE (suyo) | solo PENDIENTE; no toca stock |
| CONFIRMADO → LISTO | ADMIN | — |
| LISTO → ENTREGADO | ADMIN | estado final |
| CONFIRMADO / LISTO → CANCELADO | ADMIN | `motivoCancelacion` obligatorio (5–500); **devuelve el stock** en la misma transacción |

   Finales: ENTREGADO, CANCELADO, RECHAZADO. Cualquier otra transición → 409 `TRANSICION_INVALIDA` (mismo código que citas, si se reutiliza; se verifica en F2).
4. **Concurrencia al confirmar** (mismo criterio que aceptar una solicitud de reserva): lectura fuera de la transacción (404/403/409) → dentro de `$transaction`: `pg_advisory_xact_lock(hashtextextended(clinicaId,0))` → releer ítems y productos → por cada ítem `producto.updateMany({where:{id, clinicaId, stock:{gte:cantidad}}, data:{stock: stockLeído − cantidad}})`; `count 0` ⇒ 409 `STOCK_INSUFICIENTE` y se revierte todo → `pedido.updateMany({where:{id, clinicaId, estado:'PENDIENTE'}})`; `count 0` ⇒ 409 `CONFLICTO_ESTADO`. El candado por clínica serializa confirmaciones y cancelaciones; el `CHECK (stock >= 0)` es la defensa final.
5. Producto: `DELETE` solo si nunca se pidió (FK Restrict); si tiene pedidos → 409 `PRODUCTO_CON_PEDIDOS` («desactívalo»). Desactivarlo lo oculta del público sin afectar pedidos existentes.
6. Pedido PENDIENTE no vence solo (ver C2).

### Adopción
1. Una mascota `DISPONIBLE` o `EN_PROCESO` recibe **varias** solicitudes; decide el personal.
2. **Aprobar** (PENDIENTE → APROBADA): en transacción con `pg_advisory_xact_lock(hashtextextended(mascotaAdopcionId,0))` → `mascotaAdopcion.updateMany({where:{id, clinicaId, estado:{in:[DISPONIBLE,EN_PROCESO]}}, data:{estado:ADOPTADA, adoptadaEn}})`; `count 0` ⇒ 409 `MASCOTA_NO_DISPONIBLE` → `solicitud.updateMany({where:{id, estado:'PENDIENTE'}})`; `count 0` ⇒ 409 `CONFLICTO_ESTADO`. Las demás PENDIENTE **no se rechazan solas**: la bandeja las marca «En conflicto» y el personal las rechaza con motivo (o se quedan como historial).
3. Rechazar: `motivoRechazo` de 5 a 500. Cancelar: solo el cliente y solo PENDIENTE.
4. Un cliente no puede tener **dos PENDIENTE** para la misma mascota: 409 `SOLICITUD_ADOPCION_DUPLICADA` (comprobada dentro de una transacción con el mismo candado por mascota; índice único parcial opcional como defensa extra). Sobre mascota ADOPTADA → 409 `MASCOTA_NO_DISPONIBLE`. Límite anti-spam: máx. 5 solicitudes PENDIENTE por cliente (409 `LIMITE_SOLICITUDES_PENDIENTES`).
5. `estado` de la mascota editable por el personal solo entre DISPONIBLE ↔ EN_PROCESO (p. ej. «hay una visita agendada»); `ADOPTADA` **solo** al aprobar. No hay reversión de ADOPTADA en v1 (el diálogo de aprobar lo advierte; ver riesgos).
6. Fotos: máx. D2 por mascota (409 `LIMITE_FOTOS`, comprobado bajo candado); `orden` 0 = portada; borrar renumera; `PUT .../fotos/orden` recibe la lista completa de ids (portada = primero). Borrar mascota solo si no tiene solicitudes (409 `MASCOTA_CON_SOLICITUDES`); si las tiene, queda `ADOPTADA` o activa y se conserva. Borrar la mascota borra sus fotos y archivos.
7. Listado público: solo mascotas `DISPONIBLE` y `EN_PROCESO` de clínicas ACTIVAS; filtros `especie`, `tamano`, `sexo`, `clinicaId`, `lat`/`lng` (ordena por cercanía con Haversine, reutilizando `clinica.rules`); orden por defecto: más recientes. La respuesta no incluye datos de clientes.

## 5. Endpoints (prefijo `/api`)

**Tienda — 14 operaciones** (2 públicas)

| Método y ruta | Roles | Notas |
|---|---|---|
| GET `/public/clinicas/:clinicaId/productos` | Público | `q`, `categoria`, `pagina`, `limite`; solo activos y con clínica ACTIVA; devuelve `imagenUrl` (`…/imagen?v=`) |
| GET `/public/clinicas/:clinicaId/productos/:id/imagen` | Público | binario, cabeceras defensivas del logo |
| GET `/productos` | ADMIN, VET | `q`, `categoria`, `activo`, `bajoStock`, paginado |
| POST `/productos` | ADMIN | `nombre`, `descripcion?`, `precio`, `stock`, `categoria` |
| PATCH `/productos/:id` | ADMIN | parcial, al menos un campo |
| DELETE `/productos/:id` | ADMIN | 409 si tiene pedidos |
| POST `/productos/:id/imagen` | ADMIN | multipart, campo `imagen`; reemplaza la anterior |
| DELETE `/productos/:id/imagen` | ADMIN | idempotente |
| POST `/pedidos` | CLIENTE | ver §4; `metodoPago?` informativo |
| GET `/pedidos` | CLIENTE (suyos), ADMIN/VET (clínica) | `estado`, paginado; una operación por rol (como `GET /citas`); el personal ve datos de contacto del cliente |
| GET `/pedidos/resumen` | ADMIN, VET | `{pendientes, noLeidos}`. **Antes de `/:id`** |
| GET `/pedidos/:id` | CLIENTE (suyo), ADMIN/VET | con ítems |
| PATCH `/pedidos/:id/leido` | ADMIN | idempotente |
| PATCH `/pedidos/:id/estado` | CLIENTE (cancelar), ADMIN | `{estado, motivoRechazo?, motivoCancelacion?}` (`superRefine`) |

**Adopción — 16 operaciones** (3 públicas)

| Método y ruta | Roles | Notas |
|---|---|---|
| GET `/public/adopciones` | Público | filtros §4.7, paginado; portada incluida |
| GET `/public/adopciones/:id` | Público | con fotos ordenadas; 404 si ADOPTADA o clínica suspendida |
| GET `/public/adopciones/:id/fotos/:fotoId` | Público | binario |
| GET `/adopciones` | ADMIN, VET | todas (incl. ADOPTADA), `estado`, paginado, con contadores de solicitudes pendientes |
| POST `/adopciones` | ADMIN, VET | ficha completa |
| GET `/adopciones/:id` | ADMIN, VET | con fotos |
| PATCH `/adopciones/:id` | ADMIN, VET | parcial; `estado` solo DISPONIBLE ↔ EN_PROCESO |
| DELETE `/adopciones/:id` | ADMIN, VET | 409 si tiene solicitudes |
| POST `/adopciones/:id/fotos` | ADMIN, VET | multipart, campo `foto` |
| DELETE `/adopciones/:id/fotos/:fotoId` | ADMIN, VET | — |
| PUT `/adopciones/:id/fotos/orden` | ADMIN, VET | `{fotoIds:[…]}` completo, sin duplicados |
| POST `/adopciones/:id/solicitudes` | CLIENTE | `{mensaje 10–1000, telefonoContacto?}` |
| GET `/solicitudes-adopcion` | CLIENTE (suyas), ADMIN/VET (bandeja) | `estado`, paginado; la bandeja trae `leida`, `enConflicto` y el contacto del cliente |
| GET `/solicitudes-adopcion/resumen` | ADMIN, VET | `{pendientes, noLeidas}`. Antes de `/:id` |
| PATCH `/solicitudes-adopcion/:id/leida` | ADMIN, VET | idempotente |
| PATCH `/solicitudes-adopcion/:id/estado` | CLIENTE (cancelar), ADMIN, VET | `{estado: APROBADA\|RECHAZADA\|CANCELADA, motivoRechazo?}` |

Total previsto: **53 + 14 + 16 = 83 operaciones, +3 de favoritos (C4) = 86**, **15 públicas** (los favoritos son del CLIENTE). Cada una exige: Zod `.strict()` → spec OpenAPI (`docs/openapi/rutas/{productos,pedidos,adopciones,solicitudesAdopcion}.js`, `componentes.js`, `ejemplos.js`, `OPERACIONES_PUBLICAS`) → catálogo de errores (`errores.js`: `STOCK_INSUFICIENTE`, `PEDIDO_MULTICLINICA`, `PRODUCTO_NO_DISPONIBLE`, `LIMITE_PEDIDOS_PENDIENTES`, `PRODUCTO_CON_PEDIDOS`, `PRODUCTO_NO_ENCONTRADO`, `PEDIDO_NO_ENCONTRADO`, `MASCOTA_ADOPCION_NO_ENCONTRADA`, `SOLICITUD_ADOPCION_NO_ENCONTRADA`, `MASCOTA_NO_DISPONIBLE`, `SOLICITUD_ADOPCION_DUPLICADA`, `LIMITE_SOLICITUDES_PENDIENTES`, `LIMITE_FOTOS`, `FOTO_NO_ENCONTRADA`, `MASCOTA_CON_SOLICITUDES`, `IMAGEN_NO_ENCONTRADA`) → tests de integración y de paridad → requests de Postman (`generar-coleccion.js` → `postman:build` → `postman:test`). Slugs reservados: sin cambios (las rutas nuevas cuelgan de `/public/adopciones`, `/productos`, `/pedidos`, `/adopciones`, `/solicitudes-adopcion`).

## 6. Estructura del backend (no se rompe la arquitectura)

```
src/modules/productos/        producto.{routes,controller,service,rules,schema}.js
src/modules/pedidos/          pedido.{routes,controller,service,rules,schema}.js
src/modules/adopciones/       adopcion.{routes,controller,service,rules,schema}.js     (mascotas + fotos)
src/modules/solicitudesAdopcion/ solicitudAdopcion.{routes,controller,service,rules,schema}.js
src/constants/{estados,especies,categorias}.js    (+ estados de pedido y adopción)
src/storage/{claves,imagen}.js  src/utils/{enviarImagen,paginacion}.js  middlewares/subirArchivo.js (subirImagen)
```
- `routes → controller → service → rules`, controladores sin Prisma, servicios sin `req/res`, reglas puras (`calcularTotal`, `puedeTransicionar`, `marcarConflictos`, `puedeOrdenarFotos`, etc.).
- `routes/index.js`: montar `/productos`, `/pedidos`, `/adopciones/:id/solicitudes` (antes de `/adopciones`), `/adopciones`, `/solicitudes-adopcion`, `/public/clinicas/:clinicaId/productos` (antes de `/public/clinicas`) y `/public/adopciones`.
- `utils/paginacion.js`: `paginar(query)` → `{skip, take, pagina, limite}` y `metaPaginacion(total, pagina, limite)`; esquema Zod común (`pagina` ≥ 1, `limite` 1–50, por defecto 12).
- Imágenes: tipo por magic bytes (`detectarTipoImagen`), `originalname`/`mimetype` ignorados, 413 por tamaño, 415 por tipo, `ARCHIVO_REQUERIDO` sin archivo, claves `productos/<uuid>.ext` y `adopciones/<uuid>.ext`, reemplazo = guardar nuevo → actualizar BD → borrar anterior sin bloquear, cabeceras `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Content-Disposition: inline`, `Cache-Control: public, max-age=31536000, immutable`, `Cross-Origin-Resource-Policy: cross-origin`.
- Pedidos y solicitudes serializan el contacto del cliente **solo** para el personal; el serializador público no incluye ninguna clave de cliente.

## 7. Frontend

Reglas: las páginas no llaman a Axios (todo en `src/services/`), mobile-first (revisar a 375 px), estados de **carga, éxito, error y vacío** en cada pantalla, `useConfirmacion` donde hay efecto.

**Servicios nuevos:** `productoService`, `pedidoService`, `adopcionService`, `solicitudAdopcionService` (y `favoritoService` si se aprueba). Precios con `utils/formato.precio` (S/ ya existe).

**Público**
- **Ficha de la clínica con pestañas «Información · Tienda · Adopción»**, como rutas anidadas de `ClinicaLayout` (`/c/:slug`, `/c/:slug/tienda`, `/c/:slug/adopcion`: enlazables y con botón Atrás). Las tres plantillas (`FichaClasica`, `FichaEditorial`, `FichaMosaico`) reciben la pestaña activa y renderizan `PestanasClinica` + el contenido con una `variante` visual propia: CLASICA = lista/tarjetas sobrias; EDITORIAL = tarjetas grandes con imagen y titular serif; MOSAICO = rejilla densa tipo bento. Componentes compartidos `components/tienda/*` y `components/adopcion/*` con 3 variantes de tarjeta.
- **Tienda:** buscador + chips de categoría, tarjeta de producto (imagen, precio, stock «Últimas unidades»/«Agotado»), botón «Agregar», `CarritoProvider` (contexto por clínica + `sessionStorage`; revalida precios/stock al cargar), panel/cajón «Tu pedido» con cantidades, total (aviso «El total se confirma en la clínica; pagas al recoger»), nota y «Enviar pedido» → sin sesión redirige a `/login?volver=…` (el guard ya lo soporta) → confirmación (`useConfirmacion`, con resumen) → éxito con código corto y enlace a «Mis pedidos». Errores 409 (stock) muestran qué producto falló y recargan el catálogo.
- **Página «Adopción» `/adopcion`** (en `PublicLayout`, con enlace en la cabecera): tarjetas con portada, filtros (especie, tamaño, sexo, clínica, «cerca de mí» con `useGeolocalizacion`), paginación, estado vacío; **detalle `/adopcion/:id`** con galería (miniaturas táctiles, teclado), ficha de datos (edad legible «2 años 3 meses», vacunado/esterilizado, salud, carácter), datos de la clínica con enlace a su ficha, y «Quiero adoptar» → formulario (mensaje, teléfono opcional; aviso de uso de datos) → `useConfirmacion` → éxito. EN_PROCESO se muestra con etiqueta «En proceso de adopción» (sigue aceptando solicitudes).

**Cliente (`/cuenta`)**: `pedidos` («Mis pedidos»: estado con color y texto, motivo de rechazo/cancelación, detalle con ítems, cancelar PENDIENTE con confirmación) y `adopciones` («Mis solicitudes de adopción»: estado, motivo, cancelar). Enlaces en `ClienteLayout`.

**Panel (`/panel`)**: `productos` (CRUD con `ProductoForm`, subida con vista previa y validación previa de tipo/tamaño, alta/baja con confirmación, indicador de stock bajo; VET en solo lectura), `pedidos` (bandeja con contador, filtros por estado, marca «Nuevo», confirmar/rechazar/listo/entregar/cancelar con `useConfirmacion`; VET en solo lectura), `adopciones` (lista con estado y nº de solicitudes pendientes + `AdopcionForm`), `solicitudes-adopcion` (bandeja con «Nueva» y «En conflicto», aprobar con advertencia de efecto, rechazar con motivo). **`GaleriaUploader`**: carga de varias imágenes (de una en una, con progreso y error por foto), vista previa (`createObjectURL` liberada), **reordenar con botones ↑ ↓ (apto para móvil)**, «Hacer portada», eliminar con confirmación, límite visible «2 de 4», validación previa de tipo y tamaño (solo UX; el servidor revalida por bytes). El menú del panel crece a ~12 enlaces: se agrupa en secciones (Reservas · Tienda · Adopción · Clínica) con encabezados; los contadores (`SolicitudesProvider`) se generalizan a un `BandejasProvider` que sondea cada 60 s **solo** los resúmenes permitidos por el rol, con pausa si `document.hidden`.

## 8. Datos de prueba (seed)

- Por clínica: **6 productos** (Patitas Felices y Wasi Mascotas, catálogos distintos, categorías variadas, uno agotado y uno inactivo) y **4 mascotas en adopción** (perro, gato, conejo…, una `EN_PROCESO`, una `ADOPTADA`), más 1 pedido y 1 solicitud demo para `cliente@vetsaas.test`.
- **Imágenes generadas, no copiadas:** `backend/prisma/imagenes-demo.js` genera PNG pequeños (< 20 KB) con `zlib` (degradados y siluetas simples, sin dependencias nuevas y libres de derechos) y los guarda con `obtenerAlmacen()`; idempotente (no vuelve a subir si el producto/mascota ya tiene imagen). Si prefieres fotos reales libres de derechos (p. ej. Wikimedia Commons con licencia compatible), habrá que descargarlas tú o autorizarme la descarga archivo por archivo.
- Espejos obligatorios: `postman/servidor-prueba.js`, `tests/unit/seed.test.js`, `tests/unit/postman.coleccion.test.js`, `tests/db/limpiarBd.js` (vaciar tablas nuevas y respetar el orden de FK).

## 9. Otras mejoras (sección C) — **aprobadas: C2, C3 y C4**

| Id | Mejora | Esfuerzo | Recomendación |
|---|---|---|---|
| C1 (**no aprobada**) | **Paginación** en listados antiguos (citas de la clínica, pacientes, servicios, veterinarios, mascotas) reutilizando `utils/paginacion.js` | M (toca contrato de varios endpoints y sus tests/frontend) | Recomendada, **pero solo la infraestructura**: las listas nuevas ya nacen paginadas; migrar las antiguas es opcional |
| C2 ✅ | **Cierre de vencidos sin tarea programada**: pedidos PENDIENTE > 7 días y solicitudes de adopción PENDIENTE > 30 días se marcan «Vencido» en la bandeja (calculado, como `vencida` en citas) y el personal las cierra con un botón; sin cron | S | Recomendada |
| C3 ✅ | **Adopción aprobada → «Mis mascotas»**: al aprobar, se crea automáticamente la `Mascota` del cliente (nombre, especie, raza, fecha de nacimiento aproximada) para que ya pueda reservar citas | S | Recomendada (cierra el ciclo del producto) |
| C4 ✅ | **Favoritos de clínicas** (`FavoritoClinica`; 3 operaciones; corazón en la tarjeta y la ficha; «Mis favoritos») | M | Opcional |
| C5 (**plan aparte**) | **Calendario de vacunación** (nuevo modelo `Vacunacion`, registro por el veterinario en la historia, recordatorio visible al dueño) | L (modelo + privacidad entre clínicas) | **Posponer**: merece su propio plan |
| C6 (no aprobada) | **Alertas de stock bajo** en el panel (umbral por producto) | S | Opcional; el filtro `bajoStock` ya va incluido |

## 10. Fases (una a la vez; al cerrar cada una se corren las pruebas del lado afectado)

| Fase | Contenido | Pruebas al cerrar |
|---|---|---|
| **1** | `schema.prisma` + migración única (con `CHECK`s) + constantes + seed e imágenes demo + extensión de `fakePrisma` (modelos, `skip/take`, `contains`, `increment/decrement`) + `servidor-prueba.js` + `limpiarBd.js` + `claves.js`/`imagen.js`/`subirImagen` (con sus pruebas) | `prisma validate`, `npm test` (cobertura y paridad), `migrate deploy` en BD de prueba (**con tu consentimiento**) |
| **2** | Backend Tienda (productos, imagen, pedidos, estados, stock, contadores) + OpenAPI + errores + Postman | `npm test`, `lint`, `postman:build`/`postman:test` |
| **3** | Backend Adopción (mascotas, fotos, solicitudes, aprobar con candado, públicos) + OpenAPI + errores + Postman | ídem |
| **4** | Frontend Tienda (pestañas en 3 plantillas, carrito, panel Productos/Pedidos, Mis pedidos) | `test:run`, `lint`, `build` |
| **5** | Frontend Adopción (página pública, galería, `GaleriaUploader`, panel, bandeja, Mis solicitudes) | ídem |
| **6** | C2 (vencidos), C3 (adopción → Mis mascotas) y C4 (favoritos; si el modelo `FavoritoClinica` ya viaja en la migración de la Fase 1, aquí solo va la API y la interfaz) | según la mejora |
| **7** | Verificación integral: `npm test` + cobertura, `lint`, `postman:test`, `test:run`, `build`, **prueba manual en Docker (8080)** del flujo completo, subida real de imágenes desde el navegador y revisión a 375 px; `tests/db` solo con `DATABASE_URL_TEST` (**pido consentimiento antes**: vacía la base); informe (`docs/informe/datos.js`, una sola vez), README y CLAUDE.md | todo |

Tests nuevos relevantes: unitarios de reglas (`pedido.rules`, `adopcion.rules`, `solicitudAdopcion.rules`, `paginacion`, `imagen`), integración con el fake (pedidos por rol, aislamiento 404, stock, aprobar, duplicado, fotos, subida con `.attach`, cabeceras al servir imágenes), paridad con el spec (`docs.contrato`), `tests/db` (`pedidos.confirmar.concurrencia.db.test.js`: dos pedidos que compiten por el último stock → exactamente un 200 y un 409; `adopcion.aprobar.concurrencia.db.test.js`: dos aprobaciones simultáneas → un 200 y un 409; `storage.bd` con las carpetas nuevas), frontend (carrito, tarjetas, galería, bandejas, 3 plantillas con pestañas).

## 11. Riesgos y qué no se cubre

- **Volumen de imágenes en PostgreSQL** (`bd`): acotado por D2/D3; sin recorte ni redimensionado. El respaldo con `pg_dump` crece.
- **Revalidar stock** depende de un candado por clínica: serializa confirmaciones (volumen bajo, aceptable); verificado solo en PostgreSQL real con `tests/db`. El fake serializa transacciones por diseño y **no** prueba la concurrencia real.
- **`db push` no aplica los `CHECK`**: se comprueban aparte con `migrate deploy`.
- **Precio congelado al crear**: si la clínica sube el precio antes de confirmar, el pedido conserva el precio visto por el cliente (decisión de historial; el personal puede rechazar).
- **Sin pasarela, sin envío, sin correo ni push**: la comunicación es solo por estado en la app y sondeo de 60 s; el teléfono de contacto sirve para coordinar fuera.
- **ADOPTADA sin reversión** en v1: un error al aprobar no se deshace desde la UI (mitigado con confirmación explícita). Reabrir sería una mejora aparte.
- **Spam**: límites de 5 PENDIENTE por cliente en pedidos y en solicitudes de adopción; sin captcha ni límite por IP más allá del existente.
- **Datos personales**: contacto del cliente visible solo para el personal de esa clínica; el seed usa solo cuentas demo.
- **Menú del panel largo**: mitigado con secciones; se revisa a 375 px.
- **Alcance de fakePrisma**: ampliar el fake es parte de la Fase 1; si una consulta real de Prisma no la soporta el fake, la prueba lanza (no devuelve datos erróneos).
- **No cubre**: pagos, envíos, cupones, inventario por lotes, favoritos de productos, chat entre adoptante y clínica, recorte de imágenes, notificaciones externas, despliegue en Render/Neon.
- **No verificable aquí hasta la Fase 7**: carga real de imágenes desde el navegador, maquetación a 375 px de las pantallas nuevas, concurrencia en PostgreSQL real, `docker compose` con la migración nueva.

## 12. Detalles pendientes de afinar al programar (no bloquean la aprobación)

- **C2 (umbrales):** 7 días para pedidos y 30 para solicitudes de adopción son valores iniciales; viven en constantes de `rules` (fáciles de cambiar). Cerrar un vencido = pedido → CANCELADO con motivo automático «Sin respuesta de la clínica» y solicitud → RECHAZADA con motivo «Sin respuesta»; ambos con confirmación.
- **C3 (mascota del cliente):** se crea con el nombre, la especie (PERRO → «Perro», etc.), la raza y una `fechaNacimiento` aproximada (hoy − `edadMeses`); dentro de la misma transacción de aprobar; si el cliente ya tiene una mascota con ese nombre y especie, no se duplica.
- **C4 (favoritos):** `POST /favoritos/:clinicaId` (idempotente), `DELETE /favoritos/:clinicaId`, `GET /favoritos`; solo clínicas ACTIVAS; sin límite duro (tope de 100 en el listado).
- **Pestañas de la ficha:** si la clínica no tiene productos activos o mascotas visibles, la pestaña se muestra igual con el estado vacío (no se oculta, para no confundir con un error).

## 13. Registro de avance

### Fase 1 — HECHA (2026-11-24)
- **Esquema y migración:** `schema.prisma` (7 modelos, 7 enumeraciones) y UNA migración `20261124120000_tienda_adopcion` (SQL generado con `prisma migrate diff` + los `CHECK` manuales de stock, precio, cantidad y edad). `prisma validate` y `prisma generate` correctos. **La migración NO se ha aplicado a una PostgreSQL real** (no hay PostgreSQL local ni Docker en marcha en esta sesión): falta `migrate deploy` en una base desechable.
- **Constantes:** `constants/tienda.js` (estados, categorías, métodos de pago, límites) y `constants/especies.js`.
- **Imágenes compartidas:** `storage/claves.js` admite `logos`, `productos` y `adopciones`; `storage/imagen.js` (`detectarTipoImagen`, `versionDeClave`), `utils/enviarImagen.js` (cabeceras defensivas) y `subirImagen(campo)` con `subirImagenProducto` (`imagen`) y `subirFotoAdopcion` (`foto`); el logo usa lo mismo y sus pruebas siguen pasando.
- **fakePrisma:** 7 modelos nuevos, `skip`/`take`, `contains`/`startsWith`/`endsWith`, `increment`/`decrement`; fábricas nuevas (`crearProducto`, `crearPedido`, `crearMascotaAdopcion`, `crearFotoAdopcion`, `crearSolicitudAdopcion`, `crearFavoritoClinica`).
- **Seed:** `prisma/datos-tienda-adopcion.js` (datos compartidos con el servidor de prueba), `prisma/imagenes-demo.js` (PNG generados por código, ~3 KB) y `seed.js`: 13 productos, 8 mascotas en adopción con 15 fotos, 1 pedido PENDIENTE, 1 solicitud y 1 favorito. `postman/servidor-prueba.js` y `tests/db/limpiarBd.js` actualizados.
- **Cifras tras la Fase 1:** backend 55 suites / 6503 pruebas (antes 52 / 6369), cobertura 100 % sentencias, 99,74 % ramas, 100 % funciones y líneas, lint 0, Newman 387/387 sin fallos. Sin endpoints nuevos: siguen 53 operaciones.

### Fase 2 — Backend de Tienda: HECHA (2026-11-24)
- **Módulos:** `productos/` y `pedidos/` (`routes → controller → service → rules`, Zod `.strict()`), más `utils/paginacion.js` y `utils/archivos.js`. Rutas montadas en `routes/index.js` (`/productos`, `/pedidos` y el catálogo público bajo `/public/clinicas/:clinicaId/productos`, antes de `/public/clinicas`).
- **14 operaciones nuevas** (total 67; públicas 12; paths 50): productos (listar, crear, `PATCH` parcial, eliminar, subir y quitar imagen), catálogo público (listado y imagen) y pedidos (crear, listar, resumen, obtener, marcar leído, cambiar estado).
- **Desviaciones respecto al plan (informadas):**
  - `GET /pedidos/resumen` es **solo `ADMIN_CLINICA`** (el veterinario consulta pedidos pero no tiene insignia: no puede marcarlos como leídos y el contador nunca bajaría).
  - `TRANSICION_INVALIDA` se reutiliza con **422** (igual que citas), no 409.
  - El contador de pedidos vencidos (C2) **no** se incluye todavía: llega en la Fase 6.
  - Los ítems de un pedido se devuelven ordenados por nombre (no hay columna de orden y `createdAt` coincide dentro de la transacción).
- **Reglas implementadas:** total en céntimos calculado por el servidor, precio y nombre copiados al crear, una sola clínica por pedido, máx. 5 pedidos PENDIENTE por cliente (candado por cliente), confirmar revalida y descuenta el stock bajo candado por clínica (`pg_advisory_xact_lock` con clave `pedidos:<clinicaId>`) y cancelar un confirmado/listo lo devuelve; el contacto del cliente solo sale para el personal de esa clínica.
- **Errores nuevos** (catálogo, spec y código): `PRODUCTO_NO_ENCONTRADO`, `PRODUCTO_DUPLICADO`, `PRODUCTO_CON_PEDIDOS`, `IMAGEN_NO_ENCONTRADA`, `PEDIDO_NO_ENCONTRADO`, `PRODUCTO_NO_DISPONIBLE`, `PEDIDO_MULTICLINICA`, `STOCK_INSUFICIENTE`, `LIMITE_PEDIDOS_PENDIENTES`.
- **Spec:** `rutas/{productos,pedidos}.js`, `componentesTienda.js`, `ejemplosTienda.js`, tags «Productos» y «Pedidos». Los tests de paridad con Zod se ampliaron para comparar objetos anidados (las líneas del pedido).
- **Postman:** carpeta `18 Tienda: productos y pedidos` (72 requests: CRUD, imágenes multipart, catálogo público, pedidos, estados, stock y limpieza que la hace repetible).
- **Cifras tras la Fase 2:** backend 58 suites / 7172 pruebas, cobertura 100 % sentencias, 99,7 % ramas, 100 % funciones y líneas, lint 0; Newman 459/459 sin fallos.
- **NO verificado:** la concurrencia real (candados de PostgreSQL) de confirmar pedidos; el fake solo serializa. Hace falta `tests/db` con un test de dos pedidos compitiendo por el último stock (se escribe en la Fase 7, con tu consentimiento para vaciar la base de pruebas).

### Fase 3 — Backend de Adopción: HECHA (2026-11-24)
- **Módulos:** `adopciones/` (mascotas, fotos y catálogo público) y `solicitudesAdopcion/` (`routes → controller → service → rules`, Zod `.strict()`), más `adopciones/adopcion.bloqueos.js` (candados). Rutas montadas en `routes/index.js`: `/adopciones/:id/solicitudes` (antes de `/adopciones`), `/adopciones`, `/solicitudes-adopcion` y `/public/adopciones`.
- **16 operaciones nuevas** (total 83; públicas 15; paths 63): panel (listar, crear, obtener, `PATCH`, eliminar), fotos (subir una, reordenar/elegir portada, eliminar), catálogo público (listado con filtros y orden por cercanía, detalle y foto binaria) y solicitudes (crear, listar por rol, resumen, marcar leída, cambiar estado).
- **Reglas implementadas:**
  - Publican `ADMIN_CLINICA` y `VETERINARIO` (D4). `estado` solo alterna DISPONIBLE ↔ EN_PROCESO; ADOPTADA únicamente al aprobar. Una mascota ya ADOPTADA no cambia de estado (409), pero sus datos se pueden corregir.
  - Fotos: máx. 4 por mascota bajo candado (409 `LIMITE_FOTOS`), tipo por bytes, 1 MiB, orden 0 = portada, borrar renumera, `PUT .../fotos/orden` exige la lista completa (400 con `fotoIds` si no coincide) y un fallo al registrar borra el archivo (sin huérfanos).
  - Solicitudes: varias por mascota abierta, sin duplicadas PENDIENTE del mismo cliente (409), máx. 5 pendientes por cliente, solo mascotas abiertas de clínicas activas (409 `MASCOTA_NO_DISPONIBLE` si ya está ADOPTADA).
  - **Aprobar** toma el candado de la mascota (`adopcion:<id>`): solo una gana (la otra recibe 409) y las demás PENDIENTE **no se rechazan solas**: salen `enConflicto` (calculado) en la bandeja. Rechazar exige motivo (5–500) y también vale para las «en conflicto». El cliente cancela solo la suya mientras está PENDIENTE.
  - Privacidad: el público ve mascota y clínica (con su teléfono, ya público); el correo y el teléfono del adoptante solo salen para el personal de la clínica de la mascota.
- **Desviaciones respecto al plan (informadas):**
  - `GET /public/adopciones/:id/fotos/:fotoId` sirve las fotos de una mascota en **cualquier estado** (si su clínica está activa), porque el panel muestra también las ADOPTADAS y una etiqueta `<img>` no envía el token. El detalle público y el listado siguen ocultando las ADOPTADAS.
  - El veterinario también tiene la insignia de solicitudes de adopción (`GET /solicitudes-adopcion/resumen`), a diferencia del de pedidos (D4: ambos atienden la bandeja).
  - Con `lat` y `lng` el listado público se ordena y pagina en memoria (sin ubicación pagina en la BD).
- **Errores nuevos:** `MASCOTA_ADOPCION_NO_ENCONTRADA`, `SOLICITUD_ADOPCION_NO_ENCONTRADA`, `FOTO_NO_ENCONTRADA`, `MASCOTA_NO_DISPONIBLE`, `SOLICITUD_ADOPCION_DUPLICADA`, `LIMITE_SOLICITUDES_PENDIENTES`, `LIMITE_FOTOS`, `MASCOTA_CON_SOLICITUDES`.
- **Spec y Postman:** `rutas/{adopciones,solicitudesAdopcion}.js`, `componentesAdopcion.js`, `ejemplosAdopcion.js`, tags «Adopciones» y «Solicitudes de adopción»; carpeta `19 Adopción: mascotas, fotos y solicitudes` (82 requests; las mascotas acaban ADOPTADAS o eliminadas y toda solicitud en estado final, así que se puede repetir).
- **Cifras tras la Fase 3:** backend 61 suites / 7854 pruebas, cobertura 100 % líneas y funciones (99,97 % sentencias, 99,6 % ramas), lint 0; Newman 541/541 sin fallos; API 83 operaciones.
- **NO verificado:** la concurrencia real (candados de PostgreSQL) al aprobar dos solicitudes a la vez, al subir fotos simultáneas y al crear solicitudes duplicadas: el fake serializa las transacciones. Hace falta `tests/db` (Fase 7, con tu consentimiento para vaciar la base de pruebas).

### Fase 4 — Frontend de Tienda: HECHA (2026-11-24)
- **Servicios** (`src/services/`): `productoService.js` y `pedidoService.js` (las páginas no llaman a Axios). La subida de imagen es multipart con un solo campo `imagen`.
- **Lógica pura** (`src/utils/`): `carrito.js` (tope 20 por línea y 20 líneas, total en céntimos, `sincronizar` con el catálogo vigente, payload solo con producto y cantidad), `pedidos.js` (estados, acciones por rol, mensajes de error, `urlDeImagen` que solo acepta rutas internas) e `imagenes.js` (validación previa y mensajes de error, reutilizable en la Fase 5).
- **Tienda pública** `/c/:slug/tienda`: pestañas «Información / Tienda» (`PestanasClinica`, son rutas, no `role="tab"`; «Adopción» llegará en la Fase 5), `FichaTienda` con el encabezado de cada plantilla (CLASICA/EDITORIAL/MOSAICO) y `TiendaClinica` (búsqueda con retardo de 350 ms, chips de categoría, catálogo paginado, barra fija «Ver pedido»). `CarritoProvider` guarda el carrito por clínica en `sessionStorage` (lectura validada) y `CarritoPanel` es una hoja inferior con cantidades, método de pago informativo y nota. Enviar pide confirmación (teléfono enmascarado) y, ante `STOCK_INSUFICIENTE` o `PRODUCTO_NO_DISPONIBLE`, corrige el carrito y recarga el catálogo. Sin sesión: invita a entrar y el carrito se conserva al volver.
- **Cliente:** `/cuenta/pedidos` («Mis pedidos»: filtro por estado, paginación, motivo de rechazo o cancelación y cancelar solo los PENDIENTES con confirmación). La barra inferior móvil pasa a 5 ítems (Buscar, Mis citas, Mascotas, Pedidos, Salir).
- **Panel:** `/panel/productos` (lista con imagen, filtros, interruptor visible/oculto, alta y edición con PATCH parcial, imagen con vista previa y «quitar/conservar»; si el producto se crea pero la imagen falla, el formulario sigue abierto y reintentar NO crea un duplicado; eliminar con confirmación y, si hay pedidos, se sugiere ocultarlo) y `/panel/pedidos` (por defecto PENDIENTES; confirmar pide confirmación porque descuenta stock; rechazar y cancelar piden motivo de 5 a 500; al abrir un pedido nuevo el administrador lo marca leído). El veterinario solo consulta (D6): sin botones y sin insignia.
- **Menú del panel agrupado** en Inicio · Reservas · Tienda · Clínica, con insignia «Pedidos» (solo ADMIN_CLINICA) y región `aria-live` que anuncia solo cuando el número sube. El sondeo común se extrajo a `hooks/useResumenSondeado.js` (pausa con la pestaña oculta, una consulta a la vez); `SolicitudesProvider` lo reutiliza sin cambiar su API y `PedidosProvider` lo usa para pedidos.
- **Pruebas nuevas:** servicios, `carrito`, `pedidos`, `imagenes`, `CarritoProvider`, `PedidosProvider`, `InsigniaPedidos`, `PestanasClinica`, `FichaTienda`, `TarjetaProducto`, `TiendaClinica`, `CarritoPanel`, `PedidoTarjeta`, `MotivoDialog`, `ProductoList` (incluye `ProductoForm` y `ImagenSelector`), `MisPedidos`, `Pedidos` y `Productos`; se actualizaron `AppRouter`, `StaffLayout` y `ClienteLayout` (menú y rutas nuevas).
- **Cifras tras la Fase 4:** frontend 110 archivos / 1795 pruebas verdes, lint 0, `npm run build` correcto.
- **Revisado en navegador a 375 px** (`dev:fake` + API simulada en 3100, cuentas demo): tienda y búsqueda, agregar, panel del pedido, inicio de sesión con el carrito conservado, confirmación con teléfono enmascarado, pedido enviado, «Mis pedidos», barra inferior de 5 ítems, bandeja de pedidos del admin (marca leído, confirmar y el stock baja de 20 a 19), lista y formulario de productos y menú lateral agrupado con la insignia «Pedidos».
- **NO verificado:** la subida de imagen de producto desde el navegador real (el selector de archivos no se puede accionar desde la automatización; solo cubierto por pruebas con `File` simulado y por Newman/supertest en el backend); rechazar y cancelar con motivo, editar y eliminar productos y las plantillas EDITORIAL y MOSAICO de la tienda en el navegador (solo en pruebas); la maquetación a 375 px de los estados de error, vacío y paginación; la contra-verificación con PostgreSQL real, Docker y el flujo completo contra la API real (todo se hizo con la API simulada). Una prueba de `AppRouter` falló una vez al correr toda la suite en paralelo por el límite de 1 s de `findBy` al cargar un chunk perezoso y pasó al repetirla: es intermitente, no un fallo de la lógica.
- **Observaciones:** el botón flotante del asistente de chat queda sobre el borde inferior derecho de las listas en móvil (comportamiento previo, no se tocó). Los filtros de Productos se apilan en una columna a 375 px y ocupan bastante alto; es aceptable, pero se podría compactar.

### Fase 5 — Frontend de Adopción: HECHA (2026-11-26)
- **Servicios** (`src/services/`): `adopcionService.js` (catálogo público, gestión del personal y fotos; la subida es multipart con un solo campo `foto`) y `solicitudAdopcionService.js` (solicitar, listar, resumen, marcar leída y cambiar estado).
- **Lógica pura** `src/utils/adopcion.js`: catálogos (especie, sexo, tamaño), estados, `edadLegible` («2 años y 3 meses»), `distanciaLegible`, `accionesDeSolicitud` por rol (ADMIN y VETERINARIO aprueban o rechazan, D4; una solicitud «en conflicto» solo se rechaza; el cliente solo cancela la suya pendiente), mensajes de error y orden de fotos (`moverFoto`, `conPortada`). La validación previa de imágenes reutiliza `utils/imagenes.js` de la Fase 4.
- **Público:** `/adopcion` (en `PublicLayout`, con enlace «Adopción» en la cabecera) con filtros de especie, tamaño y sexo, «Cerca de mí» (la ubicación solo se pide al pulsar el botón y ordena por distancia) y paginación; `/adopcion/:id` con galería (flechas, miniaturas y teclado ← →), ficha de datos, salud y carácter, clínica con enlace a su ficha y «Quiero adoptar». Y la pestaña **«Adopción»** de la ficha de cada clínica (`/c/:slug/adopcion`, con las tres plantillas): `PestanasClinica` pasó a 3 pestañas y el encabezado compartido se extrajo a `EncabezadoPestana`.
- **Solicitar adopción:** sin sesión el botón lleva a iniciar sesión y vuelve a la mascota; solo CLIENTE solicita. El formulario (mensaje de 10 a 1000 y teléfono opcional) pide un resumen de confirmación (correo y teléfono enmascarados) antes de enviar y explica para qué se usan los datos.
- **Cliente:** `/cuenta/adopciones` («Mis solicitudes de adopción»: estado, motivo del rechazo, filtro, paginación y cancelar solo las PENDIENTES con confirmación). La barra inferior móvil pasa a **6 ítems** (Buscar, Mis citas, Mascotas, Pedidos, Adopción, Salir).
- **Panel** (ADMIN_CLINICA y VETERINARIO): `/panel/adopciones` (lista con portada, estado, fotos y solicitudes pendientes; filtros; publicar y editar con PATCH parcial; «Marcar en proceso/disponible»; eliminar con confirmación y, si hay solicitudes, se explica que se conserva el historial) y `/panel/solicitudes-adopcion` (por defecto PENDIENTES; marca leída al abrir; aprobar advierte que la mascota pasa a Adoptada y no se revierte; rechazar pide motivo de 5 a 500; una «en conflicto» solo se rechaza). `AdopcionForm`: al publicar la ficha queda abierto en modo edición para agregar fotos (necesitan el id) y reintentar no crea un duplicado; una mascota ADOPTADA tiene el estado bloqueado.
- **`GaleriaUploader`:** hasta 4 fotos («2 de 4»), varias a la vez pero **subidas de una en una** con vista previa, progreso y error por foto (una que falla no frena las demás), reordenar con botones ← → (aptos para móvil), «Portada» y eliminar con confirmación (pintada fuera del Modal). Validación previa solo por comodidad: el servidor revalida por los bytes.
- **Menú del panel:** nuevo grupo «Adopción» (Mascotas · Solicitudes de adopción) con insignia y región `aria-live` (`SolicitudesAdopcionProvider` reutiliza `useResumenSondeado`); a diferencia de «Pedidos», el veterinario también tiene insignia porque atiende la bandeja.
- **Cabecera pública a 375 px:** al añadir «Adopción» la cabecera desbordaba 19 px; se compactó (relleno menor y «Entrar» en móvil, con `aria-label` «Iniciar sesión») y ya no hay desborde.
- **Pruebas nuevas** (17 archivos): servicios, `adopcion` (utils), `TarjetaAdopcion`/`FotoMascota`/insignias, `GaleriaAdopcion`, `CatalogoAdopcion` (filtros y geolocalización simulada), `SolicitudAdopcionForm`, `SolicitudAdopcionTarjeta`, `GaleriaUploader`, `AdopcionList` (incluye `AdopcionForm`), `SolicitudesAdopcionProvider`, `InsigniaAdopcion`, `FichaAdopcion`, `Adopcion`, `DetalleAdopcion`, `MisSolicitudesAdopcion` y `SolicitudesAdopcion`; se actualizaron `AppRouter`, `StaffLayout`, `ClienteLayout` y `PestanasClinica`.
- **Cifras tras la Fase 5:** frontend 126 archivos / 2033 pruebas verdes, lint 0, `npm run build` correcto.
- **Revisado en navegador a 375 px** (`dev:fake` + API simulada en 3100, cuentas demo): catálogo y filtros, detalle, inicio de sesión que vuelve a la mascota, formulario y confirmación con datos enmascarados, solicitud enviada, «Mis solicitudes», barra inferior de 6 ítems, bandeja del admin de Wasi (marca leída, aprobar con advertencia), lista de mascotas con «1 solicitud pendiente», formulario de edición con la galería y la pestaña «Adopción» de la clínica (plantilla EDITORIAL).
- **NO verificado:** la subida de fotos desde el navegador real (el selector de archivos no se acciona desde la automatización; solo pruebas con `File` simulados y Newman en el backend); «Cerca de mí» con la geolocalización real del navegador (en pruebas está simulada); rechazar con motivo, publicar, reordenar y eliminar fotos y la cancelación del cliente en el navegador (solo en pruebas); las plantillas CLASICA y MOSAICO de la pestaña «Adopción»; los estados de error, vacío y paginación a 375 px; el comportamiento de la bandeja con dos solicitudes compitiendo por la misma mascota en PostgreSQL real; Docker y la API real (todo con la API simulada).
- **Observaciones:** el botón flotante del chat vuelve a quedar sobre el borde inferior derecho de las listas en móvil (comportamiento previo). El ítem «Adopción» de la cuenta del cliente lleva a «Mis solicitudes de adopción» (el catálogo público se abre desde el enlace «Adopción» de la cabecera pública y desde el vacío de esa pantalla). «C3» (aprobar crea la mascota en «Mis mascotas») y «C2» (vencidos) son de la Fase 6.

### Fase 6 — Mejoras C2, C3 y C4: HECHA (2026-11-26)
- **C3 — Aprobar una adopción crea la Mascota del adoptante.** En la misma transacción de aprobar (candado de la mascota incluido) se crea `Mascota` del cliente con el nombre, la especie legible («PERRO» → «Perro», como las que registra el cliente), la raza y una `fechaNacimiento` aproximada (hoy − `edadMeses`, en UTC y solo fecha; si el día no existe en el mes resultante usa el último). Si el cliente ya tiene una con ese nombre y especie, no se duplica; rechazar, cancelar o perder la carrera (409) no crean nada. El texto de una solicitud aprobada le avisa al cliente de que ya la tiene en «Mis mascotas».
- **C2 — «Vencidos» sin tarea programada.** `vencido` (pedidos PENDIENTE de más de 7 días) y `vencida` (solicitudes de adopción PENDIENTE de más de 30) son datos **calculados** que solo recibe el personal (el cliente no); los plazos viven en `constants/tienda.js`. Los resúmenes de la insignia traen `vencidos` y `vencidas`. Las bandejas muestran la marca «Vencido/Vencida», un aviso con el número y la acción **«Cerrar sin respuesta»** (con confirmación), que es un rechazo normal con el motivo automático «Sin respuesta de la clínica».
  - **Desviación respecto al plan (informada):** el plan decía que un pedido vencido pasa a CANCELADO; como la clínica no puede cancelar un PENDIENTE (solo confirmar o rechazar), se cierra como **RECHAZADO** con ese motivo. No hay endpoints nuevos para esto: usa `PATCH /pedidos/:id/estado` y `PATCH /solicitudes-adopcion/:id/estado`.
- **C4 — Favoritos de clínicas** (3 operaciones nuevas: total **86**; públicas 15; restringidas 64; paths 65): `GET /favoritos` (las clínicas ACTIVAS del cliente, más reciente primero, tope 100 sin paginación, forma pública de la clínica), `POST /favoritos/:clinicaId` (idempotente, también ante dos peticiones a la vez; 404 si la clínica no existe o está suspendida) y `DELETE /favoritos/:clinicaId` (idempotente; también quita el de una clínica ya suspendida). Solo el CLIENTE; el cliente sale siempre del token. Módulo `favoritos/` (`routes → controller → service → schema`). Sin migración: el modelo ya viajaba en la de la Fase 1.
- **Frontend de favoritos:** `FavoritosProvider` (global; carga la lista una vez solo para el CLIENTE; `alternar` es optimista, se revierte si falla, ignora un segundo clic en curso y avisa con un toast), `BotonFavorito` (interruptor accesible de 44 px con `aria-pressed`, corazón relleno o vacío; solo se pinta para el cliente), corazón en la tarjeta de clínica del buscador y en la cabecera de la ficha (todas las pestañas), y la página `/cuenta/favoritos` («Mis favoritas»: cargando, error, vacío, lista; quitar la saca al instante). En móvil el acceso es un icono de corazón en la cabecera de la cuenta (la barra inferior se queda en 6); desde `md`, en la barra superior. El ítem «Adopción» pasó a un icono distinto (`HeartHandshake`) para no confundirlo con el corazón de favoritas.
- **OpenAPI y errores:** tag «Favoritos», `rutas/favoritos.js`, parámetro `FavoritoClinicaId`, `vencido`/`vencida` en `Pedido`/`SolicitudAdopcion` (solo vista del personal), `vencidos`/`vencidas` en los dos resúmenes y ejemplos actualizados; el error `CLINICA_NO_ENCONTRADA` ya existía (sin códigos nuevos). Contadores de paridad: 83 → 86 operaciones.
- **Postman:** carpeta nueva `20 Favoritos y vencidos` (22 requests: marcar, idempotencia, 404, 400, 401, 403, quitar y limpieza; marcas calculadas de vencido en resúmenes y bandejas, y que el cliente no las recibe) y 2 requests nuevos al final de la carpeta 19 (la adopción aprobada ya es una mascota del cliente y se elimina para poder repetir). El vencimiento real (7 y 30 días) solo se prueba en Jest porque Newman no puede retroceder fechas.
- **Pruebas nuevas:** backend `vencidos.rules` (reglas puras, bordes de plazo y de fecha), `favoritos` (22), bloques de vencidas y de la mascota del adoptante en `pedidos` y `solicitudesAdopcion`, contrato de las 3 operaciones y los contadores en `openapi`/`docs`/`docs.contrato`/`postman`; frontend `favoritoService`, `FavoritosProvider`, `BotonFavorito`, `MisFavoritos`, el corazón en `ClinicaCard` y `ClinicaLayout`, el enlace en `ClienteLayout`, las acciones de cierre en `utils/pedidos` y `utils/adopcion`, las marcas en `PedidoTarjeta`/`SolicitudAdopcionTarjeta`, el flujo de cerrar en `Pedidos`/`SolicitudesAdopcion` y los vencidos en los dos proveedores.
- **Cifras tras la Fase 6:** backend 63 suites / 7977 pruebas, 100 % sentencias, funciones y líneas (99,54 % ramas), lint 0, Newman **565/565** sin fallos, API 86 operaciones; frontend 130 archivos / 2106 pruebas verdes, lint 0, `npm run build` correcto.
- **Revisado en navegador a 375 px** (`dev:fake` + API simulada): corazón de la cabecera de la ficha (marcado desde el seed, quitar con aviso, guardar otra clínica), «Mis favoritas» y el icono de la cabecera de la cuenta; aprobar la solicitud de Canela como administrador de Wasi y verla en «Mis mascotas» del cliente (Perro · Mestiza, con fecha de nacimiento aproximada).
- **NO verificado:** la marca «Vencido/Vencida», el aviso y «Cerrar sin respuesta» **en el navegador** (la API simulada no trae registros antiguos; solo en pruebas de Jest/Vitest); el corazón de las tarjetas del buscador en el navegador (el buscador no lista sin ubicación; solo en pruebas); la migración y los candados con PostgreSQL real, Docker y la API real. Tampoco se probó la creación simultánea de dos favoritos iguales en una base real (en las pruebas el 409 `P2002` se simula).
- **Observaciones:** no se sembraron pedidos ni solicitudes antiguos en el seed para no alterar las cifras del seed ni de los tests; los «vencidos» aparecerán solos cuando pasen los plazos. El cliente demo ya trae a Patitas como favorita (viene del seed).

### Fase 7 — Verificación integral y documentación: HECHA (2026-11-26)
- **Verificado con PostgreSQL real** (PostgreSQL 16 desechable `vetsaas_test`, con consentimiento explícito del usuario para vaciarla): `tests/db` = 7 suites / 59 pruebas en verde. Nuevas: `tienda.concurrencia` (4: última unidad de stock con dos confirmaciones simultáneas, 5 pedidos para 2 unidades, doble cancelación que devuelve el stock una vez, tope de 5 pedidos pendientes), `adopcion.concurrencia` (4: doble aprobación → 200 + 409 `MASCOTA_NO_DISPONIBLE` y solo el ganador recibe la `Mascota`, misma solicitud aprobada dos veces, 3 solicitudes simultáneas del mismo cliente, 6 fotos simultáneas → 4) y `tienda.restricciones` (20: CHECK, únicos y claves foráneas). También se verificaron la migración (`migrate deploy`, sin diferencias con el esquema), el seed idempotente y la concurrencia de favoritos.
- **Docker compose** (puerto 8080): actualización sobre datos existentes; Newman **565/565** sin fallos contra la API real; en el navegador, subida de imágenes de producto y de fotos de adopción, comprobación de las plantillas, rechazo con motivo y flujo de vencidos.
- **Suites:** backend 63 suites / 7977 pruebas (100 % líneas, 99,54 % ramas); frontend 130 archivos / 2106 pruebas; 86 operaciones, 65 rutas, 70 códigos de error.
- **Documentación regenerada una vez:** `datos.js`/`datos2.js`, nueva figura 3 (ER de la tienda, adopción y favoritos; el despliegue pasa a figura 4), secciones 2, 4, 5 (RF-64 a RF-85, RNF-21 a RNF-24), 6 a 13 y 14 del informe técnico (≈46–47 páginas en Word frente a 40: el crecimiento viene de 33 operaciones y 7 entidades nuevas), READMEs, `docs/DESPLIEGUE.md` y `CLAUDE.md`. `Sesion02_Propuesta_Diseno_Clinipet.docx` no se tocó.
- **NO verificado:** despliegue en Render/Neon; ejecución real del workflow de GitHub Actions; subida del LOGO desde el navegador real (las imágenes de productos y mascotas sí); mutaciones manuales sobre los módulos nuevos; maquetación a 375 px de todas las pantallas; flujo de reserva completo del cliente en el navegador; documento del Hito 1 (`npm run hito1`) no regenerado en esta fase.
