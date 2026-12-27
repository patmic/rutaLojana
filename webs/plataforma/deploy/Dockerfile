FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG PUBLIC_BASE_DOMAIN=example.com
ENV PUBLIC_BASE_DOMAIN=$PUBLIC_BASE_DOMAIN
RUN npm test && npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ARG PUBLIC_BASE_DOMAIN=example.com
ENV PUBLIC_BASE_DOMAIN=$PUBLIC_BASE_DOMAIN
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321 DATA_DIR=/data
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/deploy/staff-links.mjs ./
COPY --from=build /app/src/data/tenants ./tenants
# Accounts are made from the command line with the same code the server uses (deploy/agency-user.mjs).
COPY --from=build /app/deploy/agency-user.mjs ./deploy/
COPY --from=build /app/src/server/saas ./src/server/saas
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
CMD ["node", "dist/server/entry.mjs"]
