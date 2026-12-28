# syntax=docker/dockerfile:1.7
# One image: builds the React app, then runs the API which also serves it.
# Stateless (sessions in MongoDB, photos in Supabase), so scale by adding replicas.

# ---- web build ----------------------------------------------------------------
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- api dependencies (production only) ----------------------------------------
FROM node:22-alpine AS deps
WORKDIR /api
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---- runtime ------------------------------------------------------------------
FROM node:22-alpine
ENV NODE_ENV=production PORT=3001
WORKDIR /app
RUN apk add --no-cache tini
COPY --from=deps /api/node_modules ./node_modules
COPY backend/package.json ./
COPY backend/src ./src
COPY backend/scripts ./scripts
COPY --from=web /web/dist ./public
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s CMD wget -qO- http://127.0.0.1:3001/healthz || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "src/server.js"]
