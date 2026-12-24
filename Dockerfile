# ==============================================================================
# Multi-stage Production Dockerfile for Angular 21 SSR Application
# Compatible with Linux (x86_64 / aarch64) - Ubuntu Linode VPS & local Docker
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Builder
# ------------------------------------------------------------------------------
FROM node:22-bookworm-slim AS builder

WORKDIR /app

# Copy dependency manifests first for maximum Docker layer caching
COPY package.json package-lock.json ./

# Install full dependencies (including devDependencies required for compilation)
RUN npm install --legacy-peer-deps

# Copy application source files and build configurations (explicit allowlist of public assets)
COPY angular.json tsconfig.json tsconfig.app.json .postcssrc.json ./
COPY scripts ./scripts
COPY src ./src
COPY public/favicon.ico public/robots.txt public/sitemap.xml public/site.webmanifest ./public/

# Allocate up to 4GB of heap to ensure smooth AOT compilation on constrained servers
ENV NODE_OPTIONS="--max-old-space-size=4096"

# Build production client browser bundles and Node Express SSR server bundle
RUN npm run build

# ------------------------------------------------------------------------------
# Stage 2: Production Runner
# ------------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runner

WORKDIR /app

# Create unprivileged system user for hardened production execution
RUN groupadd --system --gid 10001 nodejs && \
    useradd --system --uid 10001 --gid nodejs nodejs

# Set production environment flags (simulated payments always disabled in production)
ENV NODE_ENV=production \
    PORT=3000 \
    FULFILLMENT_STORE_PATH=/app/data/fulfillment-store.json \
    ENABLE_DEV_SIMULATED_PAYMENTS=false

# Install ONLY production runtime dependencies (omits build-only devDependencies)
COPY package.json package-lock.json ./
RUN npm install --legacy-peer-deps --omit=dev --ignore-scripts && \
    npm cache clean --force

# Copy pre-compiled SSR artifacts from builder stage with proper ownership
COPY --from=builder --chown=nodejs:nodejs /app/dist ./dist

# Create writable persistent storage directory for anonymous payment fulfillment & aggregate metrics
RUN mkdir -p /app/data && chown -R nodejs:nodejs /app/data

# Drop root privileges
USER nodejs

# Persistent storage mount point for anonymous fulfillment records
VOLUME ["/app/data"]

# Expose internal SSR HTTP port
EXPOSE 3000

# Built-in Node.js fetch health check (zero extra dependencies required)
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/clinpgx/status').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Start the compiled Angular SSR Node.js server
CMD ["node", "dist/pharmacogenomic-safety-engine/server/server.mjs"]