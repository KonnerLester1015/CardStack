FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS base
WORKDIR /app
COPY package.json package-lock.json ./

FROM base AS production
RUN npm ci --ignore-scripts --omit=dev --no-audit --no-fund

FROM --platform=$BUILDPLATFORM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY apps ./apps
COPY packages ./packages
COPY tsconfig*.json vite.config.ts ./
RUN npm run build

FROM base AS runtime
LABEL org.opencontainers.image.title="CardStack" \
  org.opencontainers.image.description="Every gift card. One place. A private, self-hosted household inventory." \
  org.opencontainers.image.source="https://github.com/KonnerLester1015/CardStack" \
  org.opencontainers.image.licenses="MIT"
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 DATA_DIR=/app/data
COPY --from=production /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY migrations ./migrations
COPY LICENSE THIRD_PARTY.md ./
COPY docs/licenses.txt ./docs/licenses.txt
# The app only needs node. Package managers add unused code that vulnerability scans flag.
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-* /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
RUN mkdir -m 700 data && chown node:node data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=2s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","dist/apps/server/src/main.js"]
