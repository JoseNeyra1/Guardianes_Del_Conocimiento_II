FROM node:22-alpine AS build
WORKDIR /app

ENV NODE_ENV=development
ENV NPM_CONFIG_PRODUCTION=false

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY index.html profesor.html admin.html tsconfig.json vite.config.ts vite.server.config.ts vite.dataHash.mjs ./
COPY src ./src
# Archivos estáticos sin hash (sprite LPC y créditos): Vite los copia a dist/
COPY public ./public
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production

# Solo dependencias de producción: pg para la base de datos de Railway y ws (v0.12.2).
# v0.7.4: Phaser pasó a devDependencies (solo se usa al compilar), ~146 MB menos.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist
# v0.12.2: protocolo + simulación compilados para el servidor de partidas
COPY --from=build /app/dist-server ./dist-server
COPY server.mjs ./
COPY server ./server
# v0.26.0: para crear la primera cuenta de admin dentro del contenedor
COPY tools/createAdmin.mjs ./tools/createAdmin.mjs

# v0.7.4: sin permisos de root dentro del contenedor
USER node

EXPOSE 3001
# Railway usa su propio healthcheck; este sirve para `docker run` y otras plataformas.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3001}/health" > /dev/null || exit 1
# server.mjs atiende SIGTERM/SIGINT para cerrar ordenadamente aunque sea el PID 1
CMD ["node", "server.mjs"]
