FROM node:22-alpine AS build
WORKDIR /app

ENV NODE_ENV=development
ENV NPM_CONFIG_PRODUCTION=false

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
# Archivos estáticos sin hash (sprite LPC y créditos): Vite los copia a dist/
COPY public ./public
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production

COPY --from=build /app/dist ./dist
COPY server.mjs package.json ./

EXPOSE 3001
CMD ["node", "server.mjs"]
