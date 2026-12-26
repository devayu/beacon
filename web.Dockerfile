# The Next.js app, for hosts other than Vercel. The workers use Dockerfile.
FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* && npm install --global pnpm@9.0.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json .npmrc ./
COPY packages/ packages/
COPY apps/web/package.json apps/web/
RUN pnpm --filter "web..." --filter beacon install --frozen-lockfile
COPY apps/web/ apps/web/
ENV NEXT_TELEMETRY_DISABLED=1
# Placeholders for the build only. Real values are given to the container when it starts.
RUN NODE_ENV=production DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build \
    BETTER_AUTH_SECRET=build-only-placeholder-not-a-real-secret BETTER_AUTH_URL=https://beacon.offspace.studio \
    pnpm exec turbo run build --filter=web && chown -R node:node apps/web/.next
ENV NODE_ENV=production
USER node
WORKDIR /app/apps/web
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=4 \
    CMD ["node","-e","fetch('http://127.0.0.1:3000/sign-in').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node_modules/.bin/next","start","--hostname","0.0.0.0","--port","3000"]
