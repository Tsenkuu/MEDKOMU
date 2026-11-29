FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package*.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci
FROM deps AS build
COPY backend backend
RUN npm run build -w backend
FROM deps AS production-deps
RUN npm prune --omit=dev
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=build /app/backend ./backend
RUN mkdir -p /app/data/media && chown -R node:node /app/data
USER node
WORKDIR /app/backend
EXPOSE 2315
CMD ["node", "dist/server.js"]
