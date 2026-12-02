# syntax=docker/dockerfile:1
# Frontend de Clinipet: compilación con Vite y servido con nginx (que también hace de proxy a la API).

# ---------------------------------------------------------------------------
# Etapa build: genera la SPA estática. La URL de la API se fija en tiempo de compilación.
# Con "/api" el navegador llama al mismo origen y nginx reenvía a la API (sin CORS).
# ---------------------------------------------------------------------------
# Debian (glibc) y no Alpine (musl): con musl el parser de Rollup falla con "Code is nested too deeply".
FROM node:22-bookworm-slim AS build
ARG VITE_API_URL=/api
ENV VITE_API_URL=$VITE_API_URL
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---------------------------------------------------------------------------
# Etapa final: nginx con la SPA y la configuración de proxy.
# ---------------------------------------------------------------------------
FROM nginx:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
