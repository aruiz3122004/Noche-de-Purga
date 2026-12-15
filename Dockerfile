FROM oven/bun:1-alpine AS base
WORKDIR /app

# Instalar dependencias con lockfile único de Bun
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production=false

# Copiar código fuente y compilar dist/
COPY . .
RUN bun run build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/health || exit 1

CMD ["bun", "run", "start"]
