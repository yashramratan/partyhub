# Stage 1: Build client and server from npm workspaces root
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
RUN npm ci

COPY client/ ./client/
COPY server/ ./server/
RUN npm run build:client && npm run build:server

# Stage 2: Lightweight production runtime
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3050
ENV CLIENT_DIST=/app/client/dist

COPY package.json package-lock.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
RUN npm ci --workspace=server --omit=dev && npm cache clean --force

COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/server/src/content ./server/dist/content
COPY --from=builder /app/client/dist ./client/dist

WORKDIR /app/server
EXPOSE 3050

HEALTHCHECK --interval=30s --timeout=4s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3050/api/health >/dev/null || exit 1

CMD ["node", "dist/index.js"]
