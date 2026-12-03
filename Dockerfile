# syntax=docker/dockerfile:1
# rabbit-ui image – docs/configuration.md#docker.

# The build runs on the builder's own platform: the result is plain JavaScript (no native
# modules), so the same files serve every target architecture without emulation.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /src
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY packages/ui/package.json packages/ui/
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile
COPY packages packages
COPY apps apps
RUN pnpm build \
  && pnpm --filter @rabbit-ui/server deploy --prod --legacy /out \
  && cp -r packages/ui/dist /out/public

FROM node:22-alpine
ENV NODE_ENV=production \
  RABBIT_UI_HOST=0.0.0.0
WORKDIR /app
COPY --from=build --chown=root:root /out /app
# The application files stay owned by root; the process runs as the image's unprivileged user.
USER node
EXPOSE 15680
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -q -O /dev/null "http://127.0.0.1:${RABBIT_UI_PORT:-15680}/healthz" || exit 1
ENTRYPOINT ["node", "dist/main.js"]
