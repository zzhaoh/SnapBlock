FROM node:22-bookworm-slim AS build
WORKDIR /build
RUN corepack enable && corepack prepare pnpm@10.33.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY protocol.lock.json ./
COPY scripts ./scripts
COPY packages ./packages
COPY apps/web ./apps/web
COPY apps/desktop/package.json ./apps/desktop/package.json
COPY apps/desktop/src ./apps/desktop/src
RUN pnpm install --frozen-lockfile --filter @snapblock/web... --filter @snapblock/desktop
RUN pnpm --filter @snapblock/web... -r build

FROM nginx:1.28-alpine
ENV BACKEND_URL=http://host.docker.internal:8000
COPY --from=build /build/apps/web/dist /usr/share/nginx/html
COPY deploy/default.conf.template /etc/nginx/templates/default.conf.template
