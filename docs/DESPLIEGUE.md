# Guía de despliegue de Clinipet

Esta guía explica cómo poner Clinipet en marcha con **Docker Compose** (local o en un servidor propio) y en **Render** (nube, sin Docker), con **Neon** como alternativa para la base de datos, y describe la integración continua (GitHub Actions). Es el complemento operativo del [`README.md`](../README.md) de la raíz.

> **Estado en una línea:** las imágenes Docker y el Compose están **construidos y probados en local**; Render y Neon **no se han probado**; el flujo de GitHub Actions **sí se ejecuta en GitHub** y ha salido en verde.

## Contenido

1. [Visión general y qué está verificado](#1-visión-general-y-qué-está-verificado)
2. [Docker local paso a paso](#2-docker-local-paso-a-paso)
3. [Render paso a paso](#3-render-paso-a-paso)
4. [Alternativa: base de datos en Neon](#4-alternativa-base-de-datos-en-neon)
5. [CORS y WebSocket entre dominios](#5-cors-y-websocket-entre-dominios)
6. [Solución de problemas](#6-solución-de-problemas)
7. [Checklist post-despliegue](#7-checklist-post-despliegue)
8. [Seguridad en producción](#8-seguridad-en-producción)
9. [Límites conocidos](#9-límites-conocidos)
10. [Integración continua (GitHub Actions)](#10-integración-continua-github-actions)

---

## 1. Visión general y qué está verificado

### Arquitectura de despliegue

| Opción | Piezas | Cómo se comunican |
|---|---|---|
| **Docker Compose** (`docker-compose.yml`) | `db` (PostgreSQL 16), `api` (Node 22 + Prisma + Socket.io) y `web` (nginx con la SPA). El servicio opcional `seed` (perfil `seed`) carga datos de demostración | Solo `web` publica un puerto (`WEB_PORT`, por defecto 8080). nginx sirve la SPA y hace *proxy* de `/api/` y `/socket.io/` hacia `http://api:3000`: **un único origen, sin CORS**. El frontend se compila con `VITE_API_URL=/api` |
| **Render** (`render.yaml`) | Base de datos `vetsaas-db`, servicio web `vetsaas-api` (Node) y sitio estático `vetsaas-web` | **Dominios distintos**: el navegador llama a la API en otro dominio, así que `CORS_ORIGIN` debe coincidir con la URL del sitio estático |

La API aplica las migraciones de Prisma (`prisma migrate deploy`) **cada vez que arranca**, tanto en Docker como en Render.

### Qué está verificado y qué NO

> **Importante.** Las imágenes Docker y el `docker-compose.yml` se **construyeron y probaron en local** (Docker Desktop, 2026-11-21). El despliegue en **Render y Neon NO se ha probado**: `render.yaml` está escrito y revisado, pero hasta que tú ejecutes esos pasos no hay evidencia de que funcione de punta a punta. El workflow de **GitHub Actions sí se ejecutó** (2026-12-01): dos ejecuciones, con los cinco trabajos en verde (lint y Jest, `tests/db` con PostgreSQL real, Newman y chat, frontend e imágenes Docker). El [checklist de la sección 7](#7-checklist-post-despliegue) sirve para comprobarlo.

| Aspecto | Estado |
|---|---|
| Aplicación: 68 suites de Jest (8469 tests, cobertura 100 % de líneas y funciones, 99,97 % de sentencias y 99,4 % de ramas), 142 archivos de Vitest (2288 tests), lint de ambos lados en 0 avisos, Newman 628 requests sin fallos y `chat:test` 10/10 | Verificado **sin base de datos**, con un Prisma falso en memoria |
| Colección Postman completa (628 requests) contra el compose con PostgreSQL real | **Probado en local** (2026-12-04): 0 fallos, sobre una base vacía con el seed |
| Suite `tests/db` (9 suites, 80 tests: concurrencia de reservas, solicitudes, pedidos, adopciones y guardado de horarios, restricciones y driver `bd`) | **Ejecutada contra una PostgreSQL 16 real y desechable, en verde** (en local; el job `backend-db` de CI la repite en GitHub, también en verde) |
| **Construcción de las imágenes** (`backend/Dockerfile`, `frontend/Dockerfile`) y `docker compose up --build -d` | **Probado en local**: `db`, `api` y `web` quedan *healthy*; la imagen del frontend se compila en **Debian** (en Alpine fallaba el *parser* de Rollup con «Code is nested too deeply») |
| nginx (`frontend/nginx.conf`) con *proxy* de `/api/` y `/socket.io/` y `client_max_body_size 2m` | **Probado en local** en el puerto 8080 (la web, la API y el chat por el mismo origen) |
| `prisma migrate deploy` contra un PostgreSQL real | **Probado en local**: la migración `tienda_adopcion` (2026-11-26) sobre una base **con datos**, y `horarios_veterinario` y `recomendaciones` (escritas a mano) aplicadas con `migrate deploy` en la base local de desarrollo y validadas por `tests/db` el 2026-11-27. Ninguna se ha aplicado en un servicio gestionado (Neon): hazlo con `prisma migrate deploy` y ejecuta `tests/db` contra una base desechable antes de desplegar |
| Logo subido con `STORAGE_DRIVER=bd` | **Probado en local**: el logo persiste tras reiniciar el contenedor `api` (solo con `curl`/Newman; **no** desde un navegador real) |
| Límite de intentos de login (429 `DEMASIADOS_INTENTOS`) a través de nginx | **Probado en local** con `TRUST_PROXY=1` |
| Compilación del frontend (`VITE_API_URL=/api npm run build`) sin referencias a `localhost:3000` en `dist/` | Verificable sin Docker |
| Sintaxis de `docker-compose.yml` y `render.yaml` | Verificable con un analizador YAML (y `docker compose config` en tu máquina) |
| **Despliegue en Render y en Neon** (incluido `TRUST_PROXY=1` detrás del balanceador de Render) | **NO probado** |
| **Ejecución de GitHub Actions** (`.github/workflows/ci.yml`) | **Ejecutado en GitHub** (desde el 2026-12-01), con los cinco trabajos en verde en la última ejecución con código |
| Horarios, recomendaciones, reserva del cliente y pestaña «Consejos» en el navegador | **Probado a mano en local** (`npm run dev`, 2026-11-27) |
| Maquetación a 375 px de todas las pantallas y subida de logo en un navegador real | **NO probado** (a 375 px solo se revisaron algunas pantallas) |
| Cabecera CSP en el sitio web (SPA), copias de seguridad automáticas, varias instancias de la API | No implementado / no probado |

Si algo falla en tu primera ejecución, la sección [Solución de problemas](#6-solución-de-problemas) cubre los casos más probables.

---

## 2. Docker local paso a paso

### Requisitos

- **Docker Desktop** (o Docker Engine) con **Compose v2**: debe funcionar `docker compose version` (con espacio, no `docker-compose`).
- Los puertos del host que uses libres (por defecto el **8080**).
- Todos los comandos se ejecutan **desde la raíz del repositorio** (`vetsaas/`).

### Preparar las variables

Copia la plantilla (el archivo `.env` de la raíz lo lee Docker Compose y **no se sube a GitHub**):

```bash
cp .env.docker.example .env            # PowerShell: Copy-Item .env.docker.example .env
```

Genera un `JWT_SECRET` aleatorio:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Si no tienes Node en la máquina, en Linux, macOS o Git Bash sirve:

```bash
openssl rand -base64 48
```

Abre `.env` y edita al menos:

| Variable | Qué poner |
|---|---|
| `JWT_SECRET` | El valor generado (pégalo **sin comillas**). Compose no arranca si está vacío |
| `POSTGRES_PASSWORD` | Una contraseña propia. Usa solo letras y números: se inserta tal cual en la `DATABASE_URL` y un `@`, `/`, `:` o `#` la rompería |
| `WEB_PORT` | Solo si el 8080 está ocupado (y entonces ajusta también `CORS_ORIGIN=http://localhost:<WEB_PORT>`) |
| `DOCS_ENABLED` | Déjalo en `false`, salvo en una demo local donde quieras Swagger (ver [Seguridad](#8-seguridad-en-producción)) |

Las demás variables de la plantilla tienen valores por defecto razonables. Las que más importan en un despliegue:

| Variable | Valor en Docker / Render | Para qué sirve |
|---|---|---|
| `STORAGE_DRIVER` | `bd` | Dónde se guardan los **logos**, las imágenes de **productos** y las fotos de **adopción** que suben las clínicas. Con `bd` el archivo vive en la tabla `archivos` de PostgreSQL, así que **sobrevive a reiniciar o recrear el contenedor** de la API sin depender de ningún volumen. El disco de un contenedor (y el de un servicio gratuito de Render) es efímero: con `local` los logos se perderían. El volumen `uploads` de `docker-compose.yml` **solo se usa con `STORAGE_DRIVER=local`** (carpeta `/app/uploads`) |
| `TRUST_PROXY` | `1` | De dónde sale la IP del cliente (`req.ip`), que usa el **límite de intentos fallidos de login**. La API está detrás de **un** proxy (el nginx del servicio `web` en Compose; el balanceador de Render): con `1` se toma la IP que ese proxy añadió a `X-Forwarded-For`. Con `false`, todos los clientes compartirían la IP del proxy (y un solo usuario con muchos fallos bloquearía a todos); con `true` un atacante podría falsear su IP con esa cabecera. **No lo cambies** si la API solo es accesible a través de nginx. En un servidor con otra topología (p. ej. un CDN delante), súbelo al número de saltos. Nota: con Docker Desktop, las peticiones desde tu propio equipo pueden llegar a nginx con la IP de la pasarela de Docker; no es un fallo de la configuración |
| `LOGIN_MAX_INTENTOS`, `LOGIN_VENTANA_MS` | `5`, `900000` | Intentos **fallidos** de login por IP y correo en la ventana (15 min). Superados: 429 `DEMASIADOS_INTENTOS` con `Retry-After`. El registro admite el triple |
| `LOG_LEVEL` | `info` | Nivel de los registros JSON de la API (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`). Nunca incluyen contraseñas ni tokens |
| `DOCS_ENABLED` | `false` | Swagger apagado (ver [Seguridad](#8-seguridad-en-producción)) |

**Si cambias `STORAGE_DRIVER` de `local` a `bd`** en un despliegue que ya tenía logos en disco, muévelos a la base de datos (lee cada archivo de `/app/uploads`, lo escribe en `archivos` con la misma clave y se puede repetir; no borra los de disco):

```bash
docker compose exec api npm run prisma:migrar-logos
```

**Límites de tamaño de las subidas.** El logo, las imágenes de producto y las fotos de adopción admiten hasta **1 MiB** cada una (la API responde 413 `ARCHIVO_DEMASIADO_GRANDE` si lo supera) y nginx deja pasar hasta **2 MB** en `/api/` (`client_max_body_size 2m`): el valor por defecto de nginx (1 MB) cortaría con un 413 *de nginx* un archivo de justo 1 MiB, por su sobre `multipart`, antes de que llegue a la API. Si ves un 413 con una página HTML de nginx en lugar del JSON de la API, el cuerpo supera esos 2 MB. El cuerpo JSON de las demás peticiones está limitado a 100 kb por la API.

Valida el archivo antes de construir (muestra la configuración ya resuelta y falla si falta `JWT_SECRET`):

```bash
docker compose config
```

### Construir y levantar

```bash
docker compose up --build -d
```

La primera vez descarga las imágenes base y compila la SPA, así que tarda unos minutos. Comprueba el estado:

```bash
docker compose ps
```

Los tres servicios (`db`, `api` y `web`) deben quedar en estado **healthy** (así quedaron en la prueba local del 2026-11-21: la API aplicó las migraciones sobre una base con datos, y web, API y chat respondieron por el puerto 8080). `api` espera a que `db` esté sano y `web` a que lo esté `api`. Si alguno queda `unhealthy` o reinicia, mira sus logs ([Ver logs](#ver-logs)).

### Seed opcional (solo demo)

El seed carga 2 clínicas, su personal, servicios, un cliente y su mascota. **Úsalo solo en desarrollo o para una demostración.**

> **Advertencia.** El seed **publica contraseñas de desarrollo** (todas las cuentas usan `Demo1234`, escritas en el repositorio) y **las restablece en cada ejecución**: si alguien cambió la contraseña de una de esas cuentas y vuelves a ejecutar el seed, vuelve a ser `Demo1234`. **No lo ejecutes en un entorno real**; allí crea solo tu superadministrador con `crear-superadmin` (siguiente apartado).

Ejecútalo **después** de que `api` esté `healthy` (la API crea las tablas al arrancar):

```bash
docker compose --profile seed run --rm seed
```

Al terminar imprime la lista de cuentas creadas (ver [usuarios de prueba](../README.md#usuarios-de-prueba)).

### Crear el primer SUPER_ADMIN real

Para un entorno real no uses el seed: crea un único superadministrador con tu propio correo y contraseña. El script `backend/prisma/crear-superadmin.js` crea el usuario si no existe (rol `SUPER_ADMIN`, sin clínica); si ya existe como `SUPER_ADMIN` **no hace nada** (no restablece su contraseña) y si el correo pertenece a otro rol falla con un mensaje. **Nunca imprime la contraseña.** La contraseña debe tener entre 8 y 72 caracteres.

Bash (Linux, macOS, Git Bash):

```bash
docker compose exec \
  -e SUPERADMIN_EMAIL="tu-correo@ejemplo.com" \
  -e SUPERADMIN_PASSWORD="UnaClaveLargaYPropia" \
  -e SUPERADMIN_NOMBRE="Tu Nombre" \
  api node prisma/crear-superadmin.js
```

PowerShell:

```powershell
docker compose exec `
  -e SUPERADMIN_EMAIL="tu-correo@ejemplo.com" `
  -e SUPERADMIN_PASSWORD="UnaClaveLargaYPropia" `
  -e SUPERADMIN_NOMBRE="Tu Nombre" `
  api node prisma/crear-superadmin.js
```

`SUPERADMIN_NOMBRE` es opcional (por defecto «Super Administrador»). El correo se guarda en minúsculas. Docker Compose **no lee** las variables `SUPERADMIN_*` del `.env` (en la plantilla solo están comentadas como recordatorio): se pasan con `-e` al ejecutar el script, de modo que la contraseña no queda escrita en ningún archivo (sí queda en el historial de tu terminal: bórralo si es una máquina compartida). Si todo va bien imprime «SUPER_ADMIN creado correctamente.»; si ya existía, «El SUPER_ADMIN ya existía: no se modificó nada».

Desde el repositorio, sin Docker (con `backend/.env` apuntando a tu base de datos), el equivalente es `npm run prisma:superadmin` dentro de `backend/`.

### Abrir la aplicación

Abre <http://localhost:8080> (o el puerto de `WEB_PORT`). Con el seed puedes entrar con `cliente@vetsaas.test` / `Demo1234` (ver la tabla de usuarios del README); sin seed, entra con el superadministrador que acabas de crear y da de alta una clínica desde `/superadmin/clinicas`.

### Ver logs

```bash
docker compose logs -f api            # logs de la API; Ctrl+C para salir (no la detiene)
```

```bash
docker compose logs api | grep -i migrat      # PowerShell: docker compose logs api | Select-String migrat
```

En el arranque de `api` debe aparecer la salida de `prisma migrate deploy` (por ejemplo «Applying migration ...» la primera vez y «No pending migrations to apply» las siguientes) seguida de `API Clinipet escuchando en ...`. Otros servicios: `docker compose logs db`, `docker compose logs web`.

### Apagar y persistencia de datos

```bash
docker compose down
```

Detiene y elimina los contenedores y la red, pero **conserva los datos**: la base de datos vive en el volumen con nombre `pgdata` (y, con el `STORAGE_DRIVER=bd` por defecto, **los logos subidos también están en esa base**, en la tabla `archivos`). Al volver a ejecutar `docker compose up -d` los datos siguen ahí.

```bash
docker compose down -v      # ¡PELIGRO! borra también los volúmenes pgdata y uploads: se pierden TODOS los datos (y los logos)
```

**No uses `-v`** salvo que quieras empezar de cero a propósito. Otras formas de perder datos: `docker volume rm`, `docker system prune --volumes` o borrar el volumen desde Docker Desktop.

> **Cambiar `POSTGRES_PASSWORD` con el volumen ya creado no cambia la contraseña real de la base de datos** (PostgreSQL solo la fija al inicializar el volumen). Si la cambias en `.env` después, la API fallará al autenticarse: o vuelves al valor anterior, o cambias la contraseña dentro de PostgreSQL (`ALTER USER`), o borras el volumen (perdiendo los datos).

### Actualizar a una nueva versión

1. Haz una copia de seguridad (ver más abajo).
2. Obtén el código nuevo (`git pull` o copia los archivos).
3. Reconstruye y recrea los contenedores:

```bash
docker compose up --build -d
```

La API aplicará al arrancar las migraciones nuevas que haya (por ejemplo, `solicitudes_busqueda_logo`, que añade las solicitudes de reserva, las especialidades, la plantilla y los logos). Los datos del volumen se conservan. Comprueba `docker compose ps` y los logs de `api`.

### Copia de seguridad con `pg_dump`

Copia de seguridad en formato comprimido de `pg_dump`, **generada dentro del contenedor y copiada al host** (así funciona igual en Bash y en PowerShell: la redirección `>` de PowerShell 5.1 corrompe los archivos binarios):

```bash
docker compose exec db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/vetsaas.dump'
```

```bash
docker compose cp db:/tmp/vetsaas.dump ./vetsaas-copia.dump
```

Guarda `vetsaas-copia.dump` fuera del repositorio (contiene datos reales y hashes de contraseñas; el `.gitignore` no lo ignora). Para restaurar en una base vacía o existente:

```bash
docker compose cp ./vetsaas-copia.dump db:/tmp/vetsaas.dump
```

```bash
docker compose exec db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists /tmp/vetsaas.dump'
```

Con `STORAGE_DRIVER=bd` la copia de `pg_dump` incluye también los logos (tabla `archivos`). Con `STORAGE_DRIVER=local` los logos están en el volumen `uploads` y **no** entran en el `pg_dump`: cópialos aparte. Programa la copia con la frecuencia que necesites: **Clinipet no hace copias automáticas**.

---

## 3. Render paso a paso

Render despliega el proyecto con un único archivo, `render.yaml` (en la raíz), llamado *Blueprint*. Crea tres recursos:

| Recurso | Nombre | Qué es |
|---|---|---|
| Base de datos | `vetsaas-db` | PostgreSQL 16 (plan gratuito) |
| Servicio web | `vetsaas-api` | Node 22, `rootDir: backend`, arranque con `npm run start:prod` (aplica migraciones y arranca la API), *health check* en `/api/health` |
| Sitio estático | `vetsaas-web` | `rootDir: frontend`, compila con `npm run build` y publica `dist/`, con reescritura `/*` → `/index.html` (SPA) |

> Los nombres de los menús de Render pueden cambiar con el tiempo; la guía describe la intención de cada paso. **Este despliegue no fue probado por el equipo de desarrollo** (ver [sección 1](#1-visión-general-y-qué-está-verificado)).

### 3.1. Subir el proyecto a GitHub

Render lee el repositorio de GitHub. Sigue los pasos de [«Cómo subir el proyecto a GitHub»](../README.md#cómo-subir-el-proyecto-a-github) del README y **comprueba con `git status` que ningún `.env` se sube**. `render.yaml`, `backend/prisma/migrations/` y las plantillas `.env.example` deben estar en el repositorio.

### 3.2. Crear el Blueprint

1. Entra en <https://dashboard.render.com> con tu cuenta (créala si no la tienes).
2. **New → Blueprint**, conecta tu cuenta de GitHub, elige el repositorio y la rama `main`.
3. Render lee `render.yaml` y muestra los tres recursos. Te pedirá el valor de las variables marcadas `sync: false`: **`CORS_ORIGIN`** (en `vetsaas-api`) y **`VITE_API_URL`** (en `vetsaas-web`). En este momento aún no conoces las URLs definitivas: pon valores **provisionales** (los corregirás en el paso 3.3):
   - `CORS_ORIGIN` → `https://vetsaas-web.onrender.com`
   - `VITE_API_URL` → `https://vetsaas-api.onrender.com/api`
4. Confirma con **Apply** / **Deploy Blueprint**. Render crea la base de datos y empieza a construir. Es normal que el sitio estático arranque apuntando a una API que aún no existe en esa URL provisional: se corrige en el paso 3.3.

`JWT_SECRET` no lo escribes tú: el Blueprint lo genera (`generateValue: true`) y `DATABASE_URL` se toma de `vetsaas-db` (`fromDatabase`). El Blueprint ya fija además `STORAGE_DRIVER=bd` (el disco del plan gratuito es efímero), `TRUST_PROXY=1` (el balanceador de Render es un salto de proxy), `LOGIN_MAX_INTENTOS=5`, `LOGIN_VENTANA_MS=900000`, `LOG_LEVEL=info` y `DOCS_ENABLED=false`. **Nada de esto se ha probado en Render**: en particular, comprueba que el límite de intentos distingue a clientes distintos (`TRUST_PROXY`); si todos compartieran contador, sube el número de saltos.

### 3.3. Orden de configuración: API, frontend y CORS

El orden importa porque cada lado necesita la URL del otro:

1. **La API primero.** Espera a que `vetsaas-api` termine el despliegue (estado *Live*). En sus logs debe verse la salida de `prisma migrate deploy` y `API Clinipet escuchando en ...`. Copia su URL pública (algo como `https://vetsaas-api.onrender.com`; **si el nombre ya estaba ocupado, Render añade un sufijo**, así que usa la URL real que muestra el panel). Compruébala:

   ```bash
   curl https://vetsaas-api.onrender.com/api/health      # PowerShell: curl.exe ...
   ```

   La primera petición puede tardar ~50 s (arranque en frío, ver [límites](#límites-del-plan-gratuito-de-render)).

2. **El frontend con la URL de la API.** En `vetsaas-web` → *Environment*, pon `VITE_API_URL` = URL real de la API **terminada en `/api`** (por ejemplo `https://vetsaas-api.onrender.com/api`). **`VITE_API_URL` se incrusta en el momento de compilar**: tras cambiarla hay que **volver a desplegar** el sitio estático (*Manual Deploy → Clear build cache & deploy*), no basta con reiniciar. Copia la URL pública del sitio (por ejemplo `https://vetsaas-web.onrender.com`).

3. **`CORS_ORIGIN` en la API.** En `vetsaas-api` → *Environment*, pon `CORS_ORIGIN` = la URL **exacta** del sitio estático: `https://` incluido y **sin barra final** (`https://vetsaas-web.onrender.com`, no `https://vetsaas-web.onrender.com/`). Si el sitio tendrá más de un origen, sepáralos con comas.

4. **Redespliega la API** (al guardar la variable Render suele redesplegar solo; si no, *Manual Deploy → Deploy latest commit*).

Después ejecuta el [checklist](#7-checklist-post-despliegue). Si el navegador muestra errores de CORS o el chat queda en «Modo de respaldo», ve a la [sección 5](#5-cors-y-websocket-entre-dominios).

### 3.4. Migraciones

No tienes que hacer nada: el comando de arranque (`npm run start:prod`) ejecuta `prisma migrate deploy` antes de iniciar la API, así que las tablas se crean en el primer despliegue y las migraciones nuevas se aplican en los siguientes. (Se hace en el arranque porque el plan gratuito de Render no ofrece *pre-deploy command*.) Es seguro con **una sola instancia**; con varias réplicas habría carrera ([sección 9](#9-límites-conocidos)).

### 3.5. Seed de demostración (desde tu ordenador)

El Shell de Render es de pago, así que el seed de demostración se ejecuta **desde tu máquina contra la base de datos de Render**. Hazlo **solo en una demo**: publica las contraseñas `Demo1234` y las restablece en cada ejecución (ver la advertencia de la [sección 2](#seed-opcional-solo-demo)). Para un uso real, crea solo el superadministrador (siguiente apartado).

1. En el panel de `vetsaas-db` copia la **External Database URL** (la *Internal* solo sirve dentro de Render). Si no termina en `?sslmode=require`, añádelo: `postgresql://usuario:clave@host.oregon-postgres.render.com/vetsaas?sslmode=require`.
2. La API ya debe haber arrancado al menos una vez (para que existan las tablas).
3. En tu máquina, dentro de `backend/` (con `npm ci` ya ejecutado):

Bash:

```bash
cd backend
DATABASE_URL="<External Database URL>" npm run prisma:seed
```

PowerShell:

```powershell
cd backend
$env:DATABASE_URL = "<External Database URL>"
npm run prisma:seed
Remove-Item Env:DATABASE_URL        # vuelve a usar tu base local
```

(`dotenv` no sobrescribe una variable que ya está definida en el proceso, así que esta `DATABASE_URL` prevalece sobre la de tu `backend/.env`.)

### 3.6. Crear el superadministrador en Render

Igual que el seed, desde tu máquina y con la URL externa:

Bash:

```bash
cd backend
DATABASE_URL="<External Database URL>" \
SUPERADMIN_EMAIL="tu-correo@ejemplo.com" \
SUPERADMIN_PASSWORD="UnaClaveLargaYPropia" \
npm run prisma:superadmin
```

PowerShell:

```powershell
cd backend
$env:DATABASE_URL = "<External Database URL>"
$env:SUPERADMIN_EMAIL = "tu-correo@ejemplo.com"
$env:SUPERADMIN_PASSWORD = "UnaClaveLargaYPropia"
npm run prisma:superadmin
Remove-Item Env:DATABASE_URL, Env:SUPERADMIN_EMAIL, Env:SUPERADMIN_PASSWORD
```

### Límites del plan gratuito de Render

| Límite | Efecto y qué hacer |
|---|---|
| **La API se duerme** tras ~15 min sin tráfico y el **arranque en frío tarda ~50 s** | El cliente HTTP del frontend (Axios) tiene un **timeout de 15 s**: la primera petición tras el sueño puede fallar con «tiempo agotado». **Antes de una demo, «despierta» la API** abriendo `https://<tu-api>.onrender.com/api/health` y espera la respuesta; luego recarga la aplicación |
| **Los WebSocket se cortan** al dormirse la API | El chat pasa a «Reconectando…» y, tras varios intentos, al «Modo de respaldo» (REST). Al despertar la API, el botón **Reconectar** del chat restablece el tiempo real |
| **La base de datos gratuita caduca a los 30 días** de su creación | Pasado ese plazo Render la elimina (verifica el plazo vigente en la página de planes de Render, que puede cambiar). Haz copias (`pg_dump` con la URL externa) o usa **Neon** ([sección 4](#4-alternativa-base-de-datos-en-neon)) |
| Horas gratuitas mensuales y recursos limitados | Suficiente para una demo, no para producción |

---

## 4. Alternativa: base de datos en Neon

Neon ofrece un PostgreSQL gratuito sin la caducidad de 30 días de la base gratuita de Render (revisa sus condiciones vigentes). Para usarlo con Render:

1. Crea una cuenta y un proyecto en Neon (versión de PostgreSQL 16 recomendada, misma que la imagen de Compose) y copia la cadena de conexión.
2. Usa la cadena **directa** (la que **no** lleva `-pooler` en el nombre del servidor): `prisma migrate deploy` usa candados de sesión de PostgreSQL que no funcionan a través de un *pooler* en modo transacción. Debe terminar en `?sslmode=require`:

   ```
   postgresql://usuario:clave@ep-xxxxxx.region.aws.neon.tech/neondb?sslmode=require
   ```

3. En `render.yaml`, en la variable `DATABASE_URL` del servicio `vetsaas-api`, **sustituye** el bloque `fromDatabase` por `sync: false` (Render te pedirá el valor) y **elimina el bloque `databases` / `vetsaas-db`** para que Render no cree una base gratuita que no usarás:

   ```yaml
   # antes
   - key: DATABASE_URL
     fromDatabase:
       name: vetsaas-db
       property: connectionString

   # después
   - key: DATABASE_URL
     sync: false
   ```

   (Alternativa sin tocar el YAML: déjalo como está y, tras el despliegue, sobrescribe `DATABASE_URL` en *Environment* de `vetsaas-api` con la cadena de Neon; la base de Render quedará sin usar.)
4. Pega la cadena de Neon como valor de `DATABASE_URL` y despliega. Para el seed o el superadministrador, usa esa misma cadena como `DATABASE_URL` en tu máquina (apartados 3.5 y 3.6).

La API no requiere ningún cambio de código: Prisma entiende `sslmode=require` en la URL.

---

## 5. CORS y WebSocket entre dominios

En Docker Compose, nginx publica la SPA, `/api/` y `/socket.io/` bajo el mismo origen y **CORS no interviene**. En Render (y en cualquier despliegue con la API en otro dominio) es **el punto de fallo n.º 1**:

- `CORS_ORIGIN` de la API debe ser **exactamente** el origen del frontend: mismo esquema (`https`), mismo host y puerto, **sin barra final**, sin ruta. Admite varios orígenes separados por comas; `*` permite cualquiera (no recomendado).
- El **mismo** valor protege la API REST y el WebSocket del chat (namespace `/chat`; el *handshake* usa la ruta `/socket.io`).
- El frontend deduce la URL del socket del origen de `VITE_API_URL` (sin `/api`) más `/chat`, así que `VITE_API_URL` correcta también arregla el chat.

### Qué síntomas da una mala configuración

| Síntoma | Causa probable |
|---|---|
| En la consola del navegador: «has been blocked by CORS policy: No 'Access-Control-Allow-Origin' header...» y las pantallas muestran error de red o quedan en «Cargando» | `CORS_ORIGIN` no coincide con la URL del frontend (barra final, `http` en lugar de `https`, otro subdominio, dominio de *preview*) |
| El chat muestra `connect_error` con el mensaje **«xhr poll error»** | Mismo problema de CORS en el *handshake* de Socket.io, o `VITE_API_URL` apunta a una API incorrecta o dormida |
| El widget del asistente queda en **«Modo de respaldo»** (o «Reconectando…» primero) | El socket no se pudo establecer (CORS, API dormida o proxy sin WebSocket) y el chat usa el respaldo REST. Si **además** el respaldo falla, los mensajes dan error porque la REST también está bloqueada por CORS |
| Todo funciona tras unos segundos y luego vuelve a fallar | API dormida (plan gratuito de Render): ver [límites](#límites-del-plan-gratuito-de-render) |

### Cómo comprobarlo

Pide la API simulando el origen del frontend y mira la cabecera de respuesta (Bash; en PowerShell usa `curl.exe`):

```bash
curl -i -H "Origin: https://vetsaas-web.onrender.com" https://vetsaas-api.onrender.com/api/health
```

La respuesta debe incluir `access-control-allow-origin: https://vetsaas-web.onrender.com`. Si no aparece, `CORS_ORIGIN` no coincide. Después de corregirlo, **redespliega la API** y recarga el frontend con la caché limpia (`Ctrl+F5`).

En un proxy propio (no el nginx incluido), recuerda reenviar `Upgrade` y `Connection: upgrade` en `/socket.io/`.

---

## 6. Solución de problemas

| Problema | Causa y solución |
|---|---|
| **`connect_error` / «xhr poll error» en el chat** | Ver la [sección 5](#5-cors-y-websocket-entre-dominios). En Docker: confirma que `api` está `healthy` (`docker compose ps`) y que accedes por el puerto de `WEB_PORT` (no directamente a la API, que no publica puerto) |
| **502 Bad Gateway de nginx** (Docker) | La API no responde: está caída, reiniciándose o aún arrancando. `docker compose ps` y `docker compose logs api` (suele ser `JWT_SECRET` inválido, `DATABASE_URL` incorrecta o una migración fallida). Si la API se recreó y nginx sigue dando 502, nginx guardó la IP antigua: `docker compose restart web` |
| **`P1001: Can't reach database server`** | La API no alcanza PostgreSQL. Docker: `db` debe estar `healthy` (`docker compose ps`); la URL usa el host `db` y la construye Compose, no la tuya. Render: usa `fromDatabase` (URL interna) o, desde tu máquina, la **External** con `?sslmode=require`; la base gratuita puede haber caducado. Neon: cadena con `sslmode=require` |
| **`P1000: Authentication failed`** | Contraseña incorrecta. Docker: cambiaste `POSTGRES_PASSWORD` con el volumen ya creado (ver [persistencia](#apagar-y-persistencia-de-datos)), o contiene caracteres especiales (`@ / : #`) que rompen la URL: usa solo letras y números |
| **Migraciones fallidas** (`P3009`, `P3018`, «migration failed to apply») | Lee el error completo en `docker compose logs api` (o en los logs de Render). Si es una base de pruebas **sin datos que importen**, empieza de cero: en Docker `docker compose down -v` (**borra todo**) y vuelve a levantar; en Render, borra y recrea la base. Con datos reales **no borres**: corrige la causa y, si una migración quedó marcada como fallida, usa `npx prisma migrate resolve` (documentación de Prisma) tras revisar el estado |
| **«JWT_SECRET debe tener al menos 16 caracteres»** (o `Define JWT_SECRET en .env` al hacer `docker compose up`) | Falta o es demasiado corto. Genera uno de 64 caracteres con el comando de la [sección 2](#preparar-las-variables) y ponlo en `.env` (Docker) o en *Environment* de `vetsaas-api` (Render, donde se genera solo). Tras cambiarlo, los tokens de las sesiones abiertas dejan de valer |
| **«Configuración de entorno inválida»** | La API lista qué variable falla (por ejemplo `CHAT_ZONA_HORARIA` no IANA o `CORS_ORIGIN` vacío). Corrígela y reinicia |
| **Puerto ocupado** (`port is already allocated` / `address already in use`) | Otro programa usa el 8080: cambia `WEB_PORT` en `.env` (y `CORS_ORIGIN` a `http://localhost:<nuevo puerto>`) y ejecuta `docker compose up -d` |
| **Pantalla en blanco o 404 al recargar una ruta profunda** (por ejemplo `/panel/agenda`) | Falta el *fallback* de la SPA. Docker: nginx debe tener `try_files $uri $uri/ /index.html` (viene en `frontend/nginx.conf`; recompila con `docker compose up --build -d`). Render: en `vetsaas-web` → *Redirects/Rewrites* debe existir la regla `/*` → `/index.html` de tipo **Rewrite** (viene en `render.yaml`; Render no lee `_redirects`). Si la pantalla sigue en blanco, abre la consola del navegador: suele ser `VITE_API_URL` mal puesta o una caché antigua (`Ctrl+F5`) |
| **«tiempo agotado» o error de red al iniciar sesión en Render** | La API estaba dormida (arranque en frío ~50 s frente al timeout de 15 s de Axios). Abre `/api/health` de la API, espera la respuesta y reintenta |
| **El seed falla con «relation ... does not exist»** | Las tablas aún no existen: espera a que `api` esté `healthy` (aplica las migraciones al arrancar) y repite |
| **La imagen no compila** (`docker compose up --build` falla) | Copia el error exacto (`docker compose build api` o `docker compose build web` por separado) y revisa `backend/Dockerfile` / `frontend/Dockerfile`. Si se te ocurre cambiar la imagen base del frontend a Alpine: **falla** (el *parser* de Rollup da «Code is nested too deeply» con musl); se usa `node:22-bookworm-slim` (Debian) |
| **429 `DEMASIADOS_INTENTOS`** («Demasiados intentos fallidos…») al iniciar sesión, registrarse o cambiar la contraseña | Se superó el límite de intentos **fallidos** (por defecto 5 por IP y correo cada 15 min). Espera lo que indique la cabecera `Retry-After` (hasta 15 min) o, si el contador es tuyo y es un entorno de pruebas, reinicia la API (`docker compose restart api`: el contador vive en memoria). Si lo provoca una prueba automática (p. ej. la colección Postman contra tu API real), sube `LOGIN_MAX_INTENTOS` en `.env` y recrea la API. Si **todos** los usuarios se bloquean a la vez, `TRUST_PROXY` está mal (la API ve siempre la IP del proxy): debe ser `1` detrás del nginx de Compose o de Render |
| **413 al subir el logo** | Hay dos 413 distintos. Un JSON `{"error":{"code":"ARCHIVO_DEMASIADO_GRANDE"}}` viene de la API: el archivo pesa más de **1 MiB**; reduce la imagen. Una página HTML de **nginx** («413 Request Entity Too Large») significa que el cuerpo supera los **2 MB** de `client_max_body_size` en `frontend/nginx.conf`. Con otro proxy delante (Caddy, Traefik...), revisa también su límite de cuerpo. Un 415 `TIPO_ARCHIVO_NO_PERMITIDO` es otra cosa: solo se admiten PNG, JPG y WebP (se detectan por su contenido, no por la extensión) |
| **El logo desaparece tras reiniciar o redesplegar** | Con `STORAGE_DRIVER=local` y sin volumen (o en Render, con disco efímero) el archivo se pierde. Usa `STORAGE_DRIVER=bd` (por defecto en Compose y en `render.yaml`) y, si ya tenías logos en disco, `docker compose exec api npm run prisma:migrar-logos` |

---

## 7. Checklist post-despliegue

Marca cada punto. Sustituye `BASE` por la URL de la aplicación (Docker: `http://localhost:8080`; Render: la URL de la API para los puntos de API y la del sitio para los de interfaz). En PowerShell usa `curl.exe` (no `curl`).

**1. La API responde (health 200):**

```bash
curl -i http://localhost:8080/api/health
```

Debe dar `HTTP/1.1 200` y un JSON con `"status":"ok"`. En Render: `curl -i https://<tu-api>.onrender.com/api/health`.

**2. La documentación Swagger está apagada (404):**

```bash
curl -i http://localhost:8080/api/docs
```

Debe dar `404` (`DOCS_ENABLED=false`). Si ves la interfaz de Swagger, desactívala antes de exponer el sistema.

**3. Inicio de sesión de cada rol.** Con el seed cargado (solo demo), entra en la interfaz y en la API con cada rol: `superadmin@vetsaas.test` → `/superadmin/clinicas`; `admin.patitas@vetsaas.test` y `vet1.patitas@vetsaas.test` → `/panel/agenda`; `cliente@vetsaas.test` → `/cuenta/citas` (contraseña `Demo1234`). Por API, en Bash:

```bash
curl -s -X POST http://localhost:8080/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"cliente@vetsaas.test","password":"Demo1234"}'
```

Debe responder `"success":true` y un `data.token`. En PowerShell:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:8080/api/auth/login -ContentType "application/json" -Body '{"email":"cliente@vetsaas.test","password":"Demo1234"}'
```

Sin seed (entorno real), comprueba el login del superadministrador que creaste con `crear-superadmin` y, tras dar de alta una clínica, el de su administrador.

**4. Listado de servicios y reserva.** Como cliente, abre `/`, busca una clínica (permite ubicación manual), entra en la ficha (se ve el catálogo de servicios con la marca de la clínica) y completa una reserva en `/c/patitas-felices/reservar` con Firulais. Comprueba que aparece en `/cuenta/citas` y, como `admin.patitas@vetsaas.test`, en `/panel/agenda`. (Una cita debe empezar dentro de más de 15 minutos y como máximo en 90 días.) Por API: `curl -s http://localhost:8080/api/public/clinicas/patitas-felices` debe devolver la clínica.

**5. Chat conectado.** Con la sesión iniciada, abre el botón flotante «Asistente»: la insignia debe decir **«Conectado»** (no «Modo de respaldo» ni «Reconectando…»). Pregunta «¿Qué servicios ofrecen?». En las herramientas del navegador (Network → WS) debe verse una conexión WebSocket a `/socket.io/`.

**6. Recarga de ruta profunda.** Entra como administrador y, estando en `/panel/agenda`, pulsa **F5**: debe volver a cargar la agenda, sin 404 ni pantalla en blanco. Por línea de comandos:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/panel/agenda
```

Debe imprimir `200` (nginx devuelve `index.html`). En Render, usa la URL del sitio estático.

**7. Migraciones aplicadas.** En los logs de la API aparece `prisma migrate deploy`:

```bash
docker compose logs api | grep -i migrat
```

**8. Persistencia tras `docker compose down` (Docker).** Crea algún dato (por ejemplo una mascota), apaga **sin `-v`** y vuelve a levantar:

```bash
docker compose down
```

```bash
docker compose up -d
```

Inicia sesión de nuevo: el dato sigue ahí. Además, `docker compose ps` debe volver a mostrar `healthy` en los tres servicios.

**9. (Solo Render) CORS y arranque en frío.** Con la API despierta, el chat debe quedar «Conectado»; deja pasar 15 min sin tráfico y comprueba que, tras despertarla con `/api/health`, la aplicación vuelve a funcionar.

**10. El logo sobrevive a un reinicio (Docker, `STORAGE_DRIVER=bd`).** Como administrador (`admin.patitas@vetsaas.test` con el seed), sube un logo (PNG, JPG o WebP de hasta 1 MiB) en `/panel/marca`, reinicia la API y recarga: el logo debe seguir viéndose.

```bash
docker compose restart api
```

(Por API, `GET /api/public/clinicas/<clinicaId>/logo` debe seguir respondiendo la imagen con 200.)

**11. El límite de intentos responde 429 (opcional).** Seis logins fallidos seguidos con el mismo correo deben dar cinco 401 y un 429 (el sexto). Usa un correo que no exista, para no bloquear una cuenta real; el contador vive en memoria y se reinicia con la API:

```bash
for i in 1 2 3 4 5 6; do curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:8080/api/auth/login -H "Content-Type: application/json" -d '{"email":"nadie@ejemplo.com","password":"incorrecta1"}'; done
```

Si todos los intentos dan 401, `LOGIN_MAX_INTENTOS` es alto; si recibes 429 con usuarios distintos desde equipos distintos, revisa `TRUST_PROXY`.

Si todos los puntos pasan, el despliegue está verificado **por ti**: anota la fecha y las URLs en el informe.

---

## 8. Seguridad en producción

- **Secretos.** Ningún `.env` se sube al repositorio. Usa un `JWT_SECRET` largo y aleatorio (el generador de este documento produce 64 caracteres) y una `POSTGRES_PASSWORD` propia. Si un secreto se filtró (por ejemplo, se subió un `.env` a GitHub), **cámbialo**: todos los JWT emitidos con el anterior dejan de valer.
- **Swagger apagado.** Mantén `DOCS_ENABLED=false` (el valor por defecto en Compose, en `render.yaml` y con `NODE_ENV=production`). Los ejemplos de la documentación incluyen las credenciales del seed de desarrollo; actívala solo en una demo local.
- **No ejecutes el seed en un entorno real** (publica contraseñas y las restablece en cada ejecución). Crea el primer `SUPER_ADMIN` con `crear-superadmin` y las clínicas desde la propia aplicación.
- **Cambia las contraseñas.** Si cargaste el seed para una demo, cambia o elimina esas cuentas antes de exponer el sistema. Los clientes, administradores y veterinarios cambian su contraseña en la interfaz (`/cuenta/password` y `/panel/password`). El **superadministrador no tiene pantalla de cambio de contraseña**: puede hacerlo por API con su token (Bash):

  ```bash
  curl -s -X PATCH https://<tu-api>/api/auth/password \
    -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
    -d '{"passwordActual":"<la actual>","passwordNueva":"<la nueva, de 8 a 72 caracteres>"}'
  ```

  Recuerda que los tokens ya emitidos siguen siendo válidos hasta que expiran (`JWT_EXPIRES_IN`, 8 h por defecto): no hay forma de revocarlos salvo cambiar `JWT_SECRET` (cierra todas las sesiones) o desactivar al usuario.
- **HTTPS.** Render sirve la API y el sitio estático por HTTPS. El Docker Compose del repositorio sirve por **HTTP** (pensado para local): si lo expones en un servidor público, ponlo detrás de un proxy con TLS (Caddy, Traefik, nginx con certificados, un balanceador de la nube) que reenvíe `Upgrade` en `/socket.io/`; no se incluye esa configuración. Sin HTTPS, contraseñas y tokens viajan en claro.
- **Base de datos.** En Compose, PostgreSQL **no publica puertos** (solo la ve `api` dentro de la red de Docker); mantenlo así. En Render, usa la URL interna para la API y la externa solo desde tu máquina cuando la necesites.
- **Cabeceras y CSP.** La **API** usa `helmet` y envía una CSP estricta (`default-src 'none'`); el logo se sirve con `nosniff`, CSP `sandbox` y `Cross-Origin-Resource-Policy` propias. El **sitio web (la SPA)** **no tiene** cabecera `Content-Security-Policy`: es una **limitación conocida** (los colores de marca, el `logoUrl` externo de cada clínica y Jitsi la complican). Cabeceras de la SPA: nginx (Docker) envía `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` y `Referrer-Policy`; el sitio estático de Render (`render.yaml`) solo añade `X-Content-Type-Options: nosniff`. El token de sesión vive en `localStorage`, por lo que una vulnerabilidad XSS lo expondría; el frontend pinta todo texto como texto plano para evitarlas.
- **Límite de intentos fallidos.** Login, registro (el triple) y cambio de contraseña tienen límite por IP y correo (`LOGIN_MAX_INTENTOS`, `LOGIN_VENTANA_MS`): 429 `DEMASIADOS_INTENTOS`. Depende de `TRUST_PROXY` (ver [sección 2](#preparar-las-variables)) y vive en memoria (por instancia). Es una defensa básica, no un WAF: si la exposición es pública, añade además limitación de tasa en el proxy.
- **Registros.** La API escribe una línea JSON por petición (`LOG_LEVEL`) con un `X-Request-Id`; las contraseñas, los tokens, `Authorization` y las cookies se censuran siempre. Aun así, trata los logs como datos internos.
- **Subida de logos.** Solo PNG, JPG y WebP de hasta 1 MiB, validados por su contenido (no por la extensión ni el `Content-Type`); SVG y GIF se rechazan. Solo el administrador de la clínica puede subir el de su clínica.
- **Copias de seguridad.** No son automáticas: programa `pg_dump` (sección 2) o usa las del proveedor.

---

## 9. Límites conocidos

- **Una sola instancia de la API.** El límite de mensajes del chat, el de intentos fallidos de login y el conteo de conexiones por usuario son **por proceso** (en memoria, sin Redis): con varias instancias el límite efectivo se multiplica y los sockets no se comparten (haría falta un adaptador de Redis y sesiones fijas).
- **Carrera de migraciones.** `prisma migrate deploy` se ejecuta en el arranque de cada instancia: con varias réplicas arrancando a la vez podrían competir. Con una instancia (lo previsto) es aceptable; para escalar, mueve las migraciones a un paso previo (*pre-deploy command* en un plan de pago de Render, o un servicio de migración aparte en Compose).
- **Plan gratuito de Render:** arranque en frío (~50 s), sueño a los ~15 min, WebSocket cortados al dormirse y base de datos gratuita que caduca (30 días): adecuado para demostrar, no para operar.
- **Logos en la base de datos:** cada logo (hasta 1 MiB) ocupa espacio en PostgreSQL y viaja en el `pg_dump`. Es aceptable para un logo por clínica; si hiciera falta almacenar muchos archivos, habría que añadir un driver de almacenamiento de objetos (el contrato de `backend/src/storage` lo permite sin tocar los servicios).
- **Lo no probado:** el despliegue en Render y Neon (incluido `TRUST_PROXY=1` detrás del balanceador de Render), la subida de un logo desde un navegador real y la maquetación a 375 px de todas las pantallas. Hasta ejecutarlo, ese comportamiento solo está respaldado por la revisión del código y por pruebas automáticas (con un Prisma falso o, en `tests/db`, contra una PostgreSQL local desechable).
- **Sin CSP en la SPA, sin copias automáticas, sin recuperación de contraseña por correo.**

---

## 10. Integración continua (GitHub Actions)

El flujo `.github/workflows/ci.yml` se ejecuta en cada `push` y `pull request` (una ejecución nueva de la misma rama cancela la anterior) con Node 22. **No usa secretos reales**: las claves que aparecen en el archivo son valores de prueba que solo existen durante la ejecución. **Este flujo ya se ejecutó en GitHub** (2026-12-01): dos ejecuciones, con los cinco trabajos en verde (lint y Jest, `tests/db` con PostgreSQL real, Newman y chat, frontend e imágenes Docker), a la primera. Más adelante una ejecución falló por una carrera en un test del frontend (corregida el 2026-12-04) y las siguientes volvieron a salir en verde. El badge de CI del README muestra el resultado de la última ejecución.

| Job | Qué hace |
|---|---|
| `backend` | `npm ci`, `prisma generate`, `prisma validate`, `npm run lint` y `npm run test:cov` (los umbrales de cobertura hacen fallar el job si bajan). Sin base de datos |
| `backend-db` | Levanta un servicio `postgres:16` con la base `vetsaas_test` y ejecuta `npm run test:integration` con `DATABASE_URL_TEST` (la suite `tests/db`: 9 suites, 80 tests). **La suite vacía esa base**: aquí es la desechable del servicio de CI; nunca apuntes `DATABASE_URL_TEST` a una base con datos reales |
| `backend-newman` | `npm run postman:build` y `npm run postman:test` (la colección de 628 requests con Newman sobre el servidor de prueba, más el chat) |
| `frontend` | `npm ci`, `npm run lint`, `npm run test:run` y `npm run build` |
| `docker-build` | `docker compose build` (solo **compila** las imágenes `api` y `web`, sin publicarlas ni ejecutarlas), con `JWT_SECRET` y `POSTGRES_*` de prueba |

Para reproducirlo en local, ejecuta los mismos comandos (p. ej. `cd backend && npm run lint && npm run test:cov`). Si un job falla en GitHub y en local no, compara la versión de Node (22) y que `npm ci` use los `package-lock.json` versionados.
