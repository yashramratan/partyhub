# Stage 1: Build React/Vite frontend
FROM node:22-alpine AS client-builder
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# Stage 2: Build Node/TypeScript backend
FROM node:22-alpine AS server-builder
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci
COPY server/ ./
RUN npm run build

# Stage 3: Lightweight production runtime
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3050
ENV CLIENT_DIST=/app/client/dist

COPY --from=server-builder /app/server/package*.json ./server/
WORKDIR /app/server
RUN npm ci --omit=dev

COPY --from=server-builder /app/server/dist ./dist
COPY --from=server-builder /app/server/src/content ./dist/content
COPY --from=client-builder /app/client/dist /app/client/dist

EXPOSE 3050

HEALTHCHECK --interval=30s --timeout=4s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3050/api/health >/dev/null || exit 1

CMD ["node", "dist/index.js"]
