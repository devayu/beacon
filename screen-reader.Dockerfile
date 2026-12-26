# Orca, driven by Guidepup, reading pages in Chromium on a virtual screen.
# Apart from the other workers: Guidepup needs Node 24 and Debian 13.
FROM node:24-trixie-slim
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers GUIDEPUP_SCREEN_READERS_PATH=/opt/guidepup
RUN npm install --global pnpm@9.0.0 @guidepup/setup@0.30.0 && guidepup setup --ci \
    && apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl openbox fonts-liberation procps tini \
    && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json .npmrc ./
COPY packages/ packages/
COPY apps/scanner-engine/package.json apps/scanner-engine/
RUN pnpm --filter "scanner-engine..." --filter beacon install --frozen-lockfile \
    && pnpm --filter scanner-engine exec playwright install --with-deps --no-shell chromium && rm -rf /var/lib/apt/lists/*
# Which Orca to install comes from the Guidepup version in the lockfile. Guidepup only
# lists it for Linux 7, but the same build runs on 6, so list it for the kernel we're on.
RUN cd apps/scanner-engine \
    && sed -i "s/\"platformVersion\": \"7\"/\"platformVersion\": \"$(uname -r | cut -d. -f1)\"/" node_modules/@guidepup/guidepup/manifest.json \
    && guidepup install orca && chmod -R a+rwX /opt/guidepup
COPY apps/scanner-engine/tsconfig.json apps/scanner-engine/screen-reader.sh apps/scanner-engine/
COPY apps/scanner-engine/src/ apps/scanner-engine/src/
RUN pnpm exec turbo run build --filter=scanner-engine
ENV NODE_ENV=production
USER node
WORKDIR /app/apps/scanner-engine
# Orca and Chromium leave children behind when they're restarted, so something has to reap them.
ENTRYPOINT ["tini","--","./screen-reader.sh"]
CMD ["build/screen-reader/index.js"]
