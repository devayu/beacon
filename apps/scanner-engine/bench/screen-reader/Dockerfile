# Orca, driven by Guidepup, with Playwright's Chromium on a virtual screen.
FROM node:24-trixie-slim
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers GUIDEPUP_SCREEN_READERS_PATH=/opt/guidepup
WORKDIR /app
RUN npm init -y >/dev/null \
    && npm install @guidepup/guidepup@0.41.1 @guidepup/setup@0.30.0 playwright@1.55 \
    && npx @guidepup/setup setup --ci \
    && npx playwright install --with-deps --no-shell chromium \
    && apt-get install -y -qq --no-install-recommends openbox fonts-liberation procps \
    && npx @guidepup/setup install orca \
    && chmod -R a+rwX /opt/guidepup
USER node
