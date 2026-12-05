FROM node:22-alpine AS build
WORKDIR /app

ENV NODE_ENV=development
ENV NPM_CONFIG_PRODUCTION=false

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY index.html profesor.html tsconfig.json vite.config.ts ./
COPY src ./src
# Archivos estáticos sin hash (sprite LPC y créditos): Vite los copia a dist/
COPY public ./public
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production

# Solo dependencias de producción (pg para la base de datos de Railway)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist
COPY server.mjs ./
COPY server ./server

EXPOSE 3001
CMD ["node", "server.mjs"]
