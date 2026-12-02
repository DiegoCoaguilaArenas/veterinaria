# syntax=docker/dockerfile:1
# API de Clinipet: Node 22 (LTS) sobre Debian slim (glibc: Prisma detecta el motor sin binaryTargets).

# ---------------------------------------------------------------------------
# Etapa deps: dependencias de producción + cliente de Prisma generado.
# `prisma` (CLI) está en dependencies porque `migrate deploy` se ejecuta al arrancar.
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS deps
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY prisma ./prisma
RUN npx prisma generate

# ---------------------------------------------------------------------------
# Etapa final: solo lo necesario para ejecutar, con un usuario sin privilegios.
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node src ./src
# Carpeta de subidas del driver `local` (STORAGE_DRIVER=local): creada ANTES de `USER node` y con dueño `node`,
# para que el volumen `uploads` de docker-compose herede el permiso. Con STORAGE_DRIVER=bd (valor por defecto en
# docker-compose) los logos viven en PostgreSQL y esta carpeta queda vacía.
RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Aplica las migraciones pendientes y arranca la API; `exec` deja a node como PID 1 para recibir SIGTERM.
CMD ["sh", "-c", "npx prisma migrate deploy && exec node src/server.js"]
