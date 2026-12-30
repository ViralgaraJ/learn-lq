# ─── Base ──────────────────────────────────────────────────────────────────
# Node 24: on Node 20 every rendered page leaked its web streams under load until the heap ran
# out and the server crashed (load test, 2026-12-30). Node 24 releases them.
FROM node:24-alpine AS base
WORKDIR /app
RUN apk add --no-cache libc6-compat

# ─── Dependencies ────────────────────────────────────────────────────────────
FROM base AS deps
COPY package.json package-lock.json ./
# Prisma is an unused transitive dep here; skip its schema-less postinstall.
ENV PRISMA_SKIP_POSTINSTALL_GENERATE=true
RUN npm ci --ignore-scripts

# ─── Builder ─────────────────────────────────────────────────────────────────
FROM base AS builder
# NEXT_PUBLIC_* must be present at BUILD time (Next inlines them into the client bundle).
ARG NEXT_PUBLIC_API_URL=http://localhost:8080
ARG NEXT_PUBLIC_USE_BACKEND=false
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_USE_BACKEND=${NEXT_PUBLIC_USE_BACKEND}
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ─── Development (optional: `docker compose ... --target development`) ─────────
FROM base AS development
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev"]

# ─── Runtime (standalone) ────────────────────────────────────────────────────
FROM base AS production
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
