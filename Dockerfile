FROM node:22-bookworm-slim
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* && npm install --global pnpm@9.0.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json .npmrc ./
COPY packages/ packages/
COPY apps/scanner-engine/package.json apps/scanner-engine/
COPY apps/ai-engine/package.json apps/ai-engine/
ARG BEACON_WORKER=scanner-engine
RUN case "$BEACON_WORKER" in scanner-engine|ai-engine) ;; *) exit 1 ;; esac \
    && pnpm --filter "$BEACON_WORKER..." --filter beacon install --frozen-lockfile
RUN if [ "$BEACON_WORKER" = "scanner-engine" ]; then \
    pnpm --filter scanner-engine exec playwright install --with-deps chromium --only-shell && rm -rf /var/lib/apt/lists/*; fi
COPY apps/ai-engine/src/ apps/ai-engine/src/
COPY apps/scanner-engine/src/ apps/scanner-engine/src/
COPY apps/ai-engine/tsconfig.json apps/ai-engine/
COPY apps/scanner-engine/tsconfig.json apps/scanner-engine/
RUN pnpm exec turbo run build --filter="$BEACON_WORKER" && mkdir -p apps/scanner-engine/accessibility-reports \
    && chown node:node apps/scanner-engine/accessibility-reports
ENV NODE_ENV=production
USER node
WORKDIR /app/apps/${BEACON_WORKER}
CMD ["node","build/index.js"]
