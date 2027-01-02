# syntax=docker/dockerfile:1
# Contexto: raíz del monorepo
FROM node:22-alpine AS build
RUN npm install -g pnpm@12.31.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN pnpm fetch
COPY packages ./packages
COPY tsconfig.base.json turbo.json ./
COPY apps/admin-onboarding ./apps/admin-onboarding
RUN pnpm install --offline --frozen-lockfile --filter "@localidad/admin-onboarding..." \
  && pnpm --filter @localidad/admin-onboarding build

FROM nginx:alpine
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 docker/nginx/40-runtime-config.sh /docker-entrypoint.d/40-runtime-config.sh
COPY --from=build /repo/apps/admin-onboarding/dist /usr/share/nginx/html
